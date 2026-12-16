// SPDX-License-Identifier: MIT
// Recordings from the Human SpikerBox: reading, cleaning, triggering and classifying signals.
// Used by the EKG, EOG and EKG-versus-EOG lab analysis pages. Everything runs in the browser;
// files are read locally and never uploaded anywhere.
//
// File formats
//  - Older Spike Recorder: a .wav recording plus an events file (…-events.txt) with lines
//    "marker, time in seconds" and comment lines starting with #.
//  - Spike Recorder 4.x: one .nwb (HDF5) file. The signal is an ElectricalSeries under
//    /acquisition (time x channels, with conversion, offset and per-channel conversion to volts,
//    a starting_time with a rate, or timestamps). Slow channels may be in a second series at a
//    lower rate. Markers are rows of an events table under /events (timestamp, event_type with a
//    meanings table, annotation, deleted). Older NWB files with an AnnotationSeries are read too.
//    The NWB reader (h5wasm, NIST) is loaded only when a .nwb file is opened.

const ROOT = new URL('../../', import.meta.url).href;

// ---------------------------------------------------------------- random numbers
export function rng(seed = 1) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function randn(r) { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

// ---------------------------------------------------------------- reading files
function parseWAV(buf) {
  const v = new DataView(buf);
  const tag = o => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (v.byteLength < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('This .wav file is not a WAV recording.');
  let p = 12, fmt = null, data = null;
  while (p + 8 <= v.byteLength) {
    const id = tag(p), size = v.getUint32(p + 4, true);
    if (id === 'fmt ') fmt = { format: v.getUint16(p + 8, true), ch: v.getUint16(p + 10, true), fs: v.getUint32(p + 12, true), bits: v.getUint16(p + 22, true) };
    if (id === 'data') data = { off: p + 8, size: Math.min(size, v.byteLength - p - 8) };
    p += 8 + size + (size % 2);
  }
  if (!fmt || !data) throw new Error('The .wav file has no audio data.');
  const bps = fmt.bits / 8, n = Math.floor(data.size / (bps * fmt.ch));
  const ch = Array.from({ length: fmt.ch }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) for (let c = 0; c < fmt.ch; c++) {
    const o = data.off + (i * fmt.ch + c) * bps; let x;
    if (fmt.format === 3 && bps === 4) x = v.getFloat32(o, true);
    else if (bps === 2) x = v.getInt16(o, true) / 32768;
    else if (bps === 1) x = (v.getUint8(o) - 128) / 128;
    else if (bps === 4) x = v.getInt32(o, true) / 2147483648;
    else { const b = v.getUint8(o) | (v.getUint8(o + 1) << 8) | (v.getInt8(o + 2) << 16); x = b / 8388608; }
    ch[c][i] = x;
  }
  return { fs: fmt.fs, channels: ch.map((d, c) => ({ name: `Channel ${c + 1}`, fs: fmt.fs, t0: 0, data: d, unit: 'a.u.' })) };
}
/** Spike Recorder events file: "# comment" lines, then "marker,<tab>time" lines. */
export function parseEvents(text) {
  return text.split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('#'))
    .map(l => l.split(/[,\t;]+/).map(x => x.trim()).filter(Boolean)).filter(p => p.length >= 2 && Number.isFinite(parseFloat(p[1])))
    .map(p => ({ t: parseFloat(p[1]), label: p[0] })).sort((a, b) => a.t - b.t);
}

let H5 = null;
async function h5() {
  if (!H5) { const m = await import(ROOT + 'assets/vendor/h5wasm-0.11.1/hdf5_hl.js'); const lib = m.default || m; const Module = await lib.ready; H5 = { File: lib.File || m.File, FS: Module.FS || m.FS }; }
  return H5;
}
const num = v => typeof v === 'bigint' ? Number(v) : v;
function attr(o, k) { try { const a = o.attrs && o.attrs[k]; return a ? a.value : undefined; } catch { return undefined; } }
function first(v) { if (v == null) return v; if (typeof v === 'number' || typeof v === 'bigint') return num(v); if (v.length != null) return num(v[0]); return v; }
const text = v => (v == null ? '' : typeof v === 'string' ? v : v instanceof Uint8Array ? new TextDecoder().decode(v) : String(v)).replace(/\0+$/, '');
function keys(g) { try { return g.keys(); } catch { return []; } }
function isDataset(o) { return o && o.shape !== undefined && typeof o.keys !== 'function'; }

async function parseNWB(buf, fname) {
  const lib = await h5();
  const path = '/tmp_' + Math.random().toString(36).slice(2) + '.nwb';
  lib.FS.writeFile(path, new Uint8Array(buf));
  const f = new lib.File(path, 'r'), notes = [], channels = [], events = [];
  try {
    if (!keys(f).includes('acquisition')) throw new Error('This .nwb file has no /acquisition group, so it holds no recorded signal.');
    let labelsCol = null;
    try { const L = f.get('general/extracellular_ephys/electrodes/label'); if (L) labelsCol = Array.from(L.value, text); } catch { }
    for (const k of keys(f.get('acquisition'))) {
      const g = f.get('acquisition/' + k), type = text(attr(g, 'neurodata_type')), ks = keys(g);
      if (!ks.includes('data')) continue;
      const ds = g.get('data');
      if (!isDataset(ds)) continue;
      const shape = ds.shape || [], dtype = String(ds.dtype || '');
      const numeric = !/S|O|^str|vlen/i.test(dtype) && !(ds.metadata && ds.metadata.vlen) && !(ds.metadata && ds.metadata.type === 3);
      // events kept as a series: strings or a few timestamps
      if (/AnnotationSeries|Events|LabeledEvents|IntervalSeries/i.test(type) || !numeric || (ks.includes('timestamps') && shape[0] < 5000 && !/ElectricalSeries/.test(type))) {
        if (ks.includes('timestamps')) {
          const ts = Array.from(g.get('timestamps').value, num), lab = Array.from(ds.value || [], v => text(typeof v === 'bigint' ? Number(v) : v));
          ts.forEach((t, i) => events.push({ t, label: lab[i] != null && lab[i] !== '' ? lab[i] : k }));
          notes.push(`Markers read from /acquisition/${k} (${ts.length}).`);
        }
        continue;
      }
      if (!shape.length || shape[0] < 16) continue;
      let fs, t0;
      if (ks.includes('starting_time')) { const st = g.get('starting_time'); fs = num(attr(st, 'rate')); t0 = first(st.value) || 0; }
      else if (ks.includes('timestamps')) {
        const tsd = g.get('timestamps'), m = Math.min(shape[0], 4001), ts = Array.from(tsd.slice ? tsd.slice([[0, m]]) : tsd.value.slice(0, m), num);
        const d = ts.slice(1).map((x, i) => x - ts[i]).sort((a, b) => a - b); fs = 1 / d[Math.floor(d.length / 2)]; t0 = ts[0];
        if (d[d.length - 1] > 1.5 * d[0] + 1e-9) notes.push(`${k}: timestamps are not perfectly regular; the median spacing was used.`);
      } else { notes.push(`${k}: no sampling rate or timestamps, skipped.`); continue; }
      if (!(fs > 0)) { notes.push(`${k}: unreadable sampling rate, skipped.`); continue; }
      fs = Math.round(fs * 1e4) / 1e4;
      const conv = num(attr(ds, 'conversion') ?? 1), off = num(attr(ds, 'offset') ?? 0), unit = text(attr(ds, 'unit') || '');
      let cc = null; if (ks.includes('channel_conversion')) cc = Array.from(g.get('channel_conversion').value, num);
      let rows = null; if (ks.includes('electrodes')) { try { rows = Array.from(g.get('electrodes').value, num); } catch { } }
      const raw = ds.value, n = shape[0], nc = shape.length > 1 ? shape[1] : 1;
      const toMicro = /^volt/i.test(unit) ? 1e6 : 1;
      for (let c = 0; c < nc; c++) {
        const out = new Float32Array(n), scale = conv * (cc ? cc[c] : 1);
        for (let i = 0; i < n; i++) out[i] = (num(raw[i * nc + c]) * scale + off) * toMicro;
        const lab = rows && labelsCol && labelsCol[rows[c]] ? labelsCol[rows[c]] : `Channel ${c + 1}`;
        channels.push({ name: lab, series: k, fs, t0, data: out, unit: toMicro === 1e6 ? 'µV' : (unit || 'a.u.') });
      }
      notes.push(`${k}: ${nc} channel${nc > 1 ? 's' : ''}, ${n.toLocaleString()} samples at ${+fs.toFixed(2)} Hz${type ? ` (${type})` : ''}.`);
    }
    // NWB 2.9 events tables under /events
    if (keys(f).includes('events')) for (const k of keys(f.get('events'))) {
      const tb = f.get('events/' + k), ks = keys(tb);
      if (!ks.includes('timestamp')) continue;
      const ts = Array.from(tb.get('timestamp').value, num), n = ts.length;
      const code = ks.includes('event_type') ? Array.from(tb.get('event_type').value, num) : null;
      const ann = ks.includes('annotation') ? Array.from(tb.get('annotation').value, text) : null;
      const del = ks.includes('deleted') ? Array.from(tb.get('deleted').value, num) : null;
      const mean = {};
      try { const mt = tb.get('meanings_tables/event_type_meanings'); if (mt) { const vals = Array.from(mt.get('value').value, num), names = Array.from(mt.get('meaning').value, text); vals.forEach((v, i) => mean[v] = names[i]); } } catch { }
      let kept = 0;
      for (let i = 0; i < n; i++) { if (del && del[i]) continue; events.push({ t: ts[i], label: (ann && ann[i]) || (code ? (mean[code[i]] || String(code[i])) : k) }); kept++; }
      notes.push(`Markers: ${kept} from the events table "${k}".`);
    }
  } finally { try { f.close(); } catch { } try { lib.FS.unlink(path); } catch { } }
  if (!channels.length) throw new Error('No recorded signal was found in this .nwb file. ' + notes.join(' '));
  return { channels, events: events.sort((a, b) => a.t - b.t), notes };
}

/**
 * Read a recording from the files a student picked: one .nwb, or a .wav with an optional events .txt.
 * Returns { name, format, channels: [{name, fs, t0, data, unit}], events: [{t, label}] (times on the
 * recording's own clock, in seconds), notes: [strings] }.
 */
export async function readRecording(fileList) {
  const files = Array.from(fileList || []);
  const nwb = files.find(f => /\.nwb$/i.test(f.name)), wav = files.find(f => /\.wav$/i.test(f.name));
  if (nwb) { const r = await parseNWB(await nwb.arrayBuffer(), nwb.name); return { name: nwb.name, format: 'NWB (Spike Recorder 4)', ...r }; }
  if (!wav) throw new Error('Choose a .nwb file, or a .wav file together with its events .txt file.');
  const r = parseWAV(await wav.arrayBuffer()), notes = [`${r.channels.length} channel${r.channels.length > 1 ? 's' : ''} at ${r.fs} Hz, ${(r.channels[0].data.length / r.fs).toFixed(1)} s. Values are in the sound card's units (full scale = 1).`];
  const txts = files.filter(f => /\.txt$/i.test(f.name) && !/_log\.txt$/i.test(f.name));
  const evf = txts.find(f => /events/i.test(f.name)) || txts[0];
  let events = [];
  if (evf) { events = parseEvents(await evf.text()); notes.push(`${events.length} markers from ${evf.name}.`); }
  else notes.push('No events file was chosen, so there are no markers.');
  return { name: wav.name, format: 'WAV + events (Spike Recorder, older versions)', channels: r.channels, events, notes };
}

// ---------------------------------------------------------------- signal processing
function biquad(type, f0, fs, Q = Math.SQRT1_2) {
  const w = 2 * Math.PI * f0 / fs, c = Math.cos(w), s = Math.sin(w), al = s / (2 * Q); let b;
  if (type === 'lp') b = [(1 - c) / 2, 1 - c, (1 - c) / 2];
  else if (type === 'hp') b = [(1 + c) / 2, -(1 + c), (1 + c) / 2];
  else b = [1, -2 * c, 1]; // notch
  const a0 = 1 + al, a = [-2 * c, 1 - al];
  return [b[0] / a0, b[1] / a0, b[2] / a0, a[0] / a0, a[1] / a0];
}
function run(x, [b0, b1, b2, a1, a2]) { const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const x0 = x[0] || 0; x1 = x2 = x0; y1 = y2 = (b0 + b1 + b2) / (1 + a1 + a2) * x0 || 0; for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; }
function filtfilt(x, coef) { return run(run(x, coef).reverse(), coef).reverse(); }
/** Zero-phase filtering: { hp, lp (Hz), notch: true for 60/120/180 Hz }. */
export function clean(x, fs, { hp = 0, lp = 0, notch = false } = {}) {
  let y = x;
  if (hp > 0) y = filtfilt(y, biquad('hp', hp, fs));
  if (lp > 0 && lp < fs / 2) y = filtfilt(filtfilt(y, biquad('lp', lp, fs)), biquad('lp', lp, fs));
  if (notch) for (const h of [60, 120, 180]) if (h < fs / 2 - 1) y = filtfilt(y, biquad('notch', h, fs, 12));
  return y === x ? Float32Array.from(x) : y;
}
/** Downsample to at most `target` Hz (anti-aliased), keeping an integer factor. */
export function toRate(ch, target) {
  const q = Math.floor(ch.fs / target);
  if (q < 2) return { ...ch, data: Float32Array.from(ch.data) };
  const y = filtfilt(filtfilt(ch.data, biquad('lp', 0.4 * ch.fs / q, ch.fs)), biquad('lp', 0.4 * ch.fs / q, ch.fs));
  const out = new Float32Array(Math.floor(y.length / q)); for (let i = 0; i < out.length; i++) out[i] = y[i * q];
  return { ...ch, fs: ch.fs / q, data: out };
}
export const mean = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s / a.length; };
export const sd = a => { const m = mean(a); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - m) ** 2; return Math.sqrt(s / Math.max(1, a.length - 1)); };
export function median(a) { const s = Array.from(a).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; }
export function quantile(a, q) { const s = Array.from(a).sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))]; }
export function nextPow2(n) { let p = 1; while (p < n) p <<= 1; return p; }
export function fft(re, im, inv = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = 2 * Math.PI / len * (inv ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
/** Autocorrelation for lags 0..maxLag (samples), normalized so lag 0 = 1. */
export function acf(x, maxLag) {
  const n = x.length, m = mean(x), N = nextPow2(2 * n), re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < n; i++) re[i] = x[i] - m;
  fft(re, im); for (let i = 0; i < N; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; } fft(re, im, true);
  const out = new Float64Array(Math.min(maxLag, n - 1) + 1); for (let k = 0; k < out.length; k++) out[k] = re[k] / re[0];
  return out;
}
/** Cross-correlation r(x(t), y(t+lag)) for lags -maxLag..maxLag (samples). */
export function xcorr(x, y, maxLag) {
  const n = Math.min(x.length, y.length), mx = mean(x), my = mean(y), N = nextPow2(2 * n);
  const ar = new Float64Array(N), ai = new Float64Array(N), br = new Float64Array(N), bi = new Float64Array(N);
  for (let i = 0; i < n; i++) { ar[i] = x[i] - mx; br[i] = y[i] - my; }
  fft(ar, ai); fft(br, bi);
  for (let i = 0; i < N; i++) { const r = ar[i] * br[i] + ai[i] * bi[i], im = ar[i] * bi[i] - ai[i] * br[i]; ar[i] = r; ai[i] = im; }
  fft(ar, ai, true);
  let sx = 0, sy = 0; for (let i = 0; i < n; i++) { sx += (x[i] - mx) ** 2; sy += (y[i] - my) ** 2; } const den = Math.sqrt(sx * sy);
  const lags = [], r = []; for (let k = -maxLag; k <= maxLag; k++) { lags.push(k); r.push(ar[(k + N) % N] / den); }
  return { lags, r };
}
/** Welch power spectrum: Hann windows of segSec seconds, 50% overlap. Returns { f, p } (power per Hz). */
export function welch(x, fs, segSec = 4) {
  const L = Math.min(nextPow2(Math.round(segSec * fs)), nextPow2(x.length) / 2 | 0 || 8), step = L / 2, w = new Float64Array(L);
  let wss = 0; for (let i = 0; i < L; i++) { w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (L - 1)); wss += w[i] * w[i]; }
  const p = new Float64Array(L / 2 + 1); let k = 0;
  for (let s = 0; s + L <= x.length; s += step) {
    const re = new Float64Array(L), im = new Float64Array(L); let m = 0; for (let i = 0; i < L; i++) m += x[s + i]; m /= L;
    for (let i = 0; i < L; i++) re[i] = (x[s + i] - m) * w[i]; fft(re, im);
    for (let i = 0; i <= L / 2; i++) p[i] += (re[i] * re[i] + im[i] * im[i]) * (i === 0 || i === L / 2 ? 1 : 2) / (fs * wss);
    k++;
  }
  for (let i = 0; i < p.length; i++) p[i] /= Math.max(1, k);
  return { f: Array.from(p, (_, i) => i * fs / L), p: Array.from(p) };
}
/** Integrated autocorrelation time (samples): 1 + 2·sum of the ACF up to its first zero crossing. */
export function tauInt(r) { let s = 1; for (let k = 1; k < r.length && r[k] > 0; k++) s += 2 * r[k]; return s; }
/** First lag (samples) where the ACF falls below 1/e. */
export function decorr(r) { for (let k = 1; k < r.length; k++) if (r[k] < 1 / Math.E) return k; return r.length; }

/** Threshold-triggered acquisition: where x crosses thr in the chosen direction, aligned to the local extreme. */
export function thresholdTriggers(x, fs, thr, { polarity = 1, refractory = 0.25, align = 0.06 } = {}) {
  const out = [], ref = Math.round(refractory * fs), win = Math.round(align * fs); let last = -Infinity;
  for (let i = 1; i < x.length; i++) {
    const a = polarity * x[i - 1], b = polarity * x[i];
    if (a < polarity * thr && b >= polarity * thr && i - last > ref) {
      let best = i; for (let j = i; j < Math.min(x.length, i + win); j++) if (polarity * x[j] > polarity * x[best]) best = j;
      out.push(best); last = best; i = best;
    }
  }
  return out;
}
/** Cut windows [-pre, +post] seconds around each sample index; drops windows that run off the edges. */
export function epochs(x, fs, idx, pre, post) {
  const a = Math.round(pre * fs), b = Math.round(post * fs), kept = [], data = [];
  for (const i of idx) { if (i - a < 0 || i + b >= x.length) continue; data.push(x.slice(i - a, i + b + 1)); kept.push(i); }
  return { data, idx: kept, t: Array.from({ length: a + b + 1 }, (_, k) => (k - a) / fs) };
}
export function avgSE(rows) {
  const n = rows.length, m = rows[0].length, mu = new Float64Array(m), se = new Float64Array(m);
  for (const r of rows) for (let k = 0; k < m; k++) mu[k] += r[k] / n;
  for (const r of rows) for (let k = 0; k < m; k++) se[k] += (r[k] - mu[k]) ** 2;
  for (let k = 0; k < m; k++) se[k] = Math.sqrt(se[k] / Math.max(1, n - 1)) / Math.sqrt(n);
  return { mu: Array.from(mu), se: Array.from(se) };
}
export function resampleRow(row, m) { const out = new Float64Array(m), n = row.length; for (let k = 0; k < m; k++) { const x = k * (n - 1) / (m - 1), i = Math.floor(x), f = x - i; out[k] = i + 1 < n ? row[i] * (1 - f) + row[i + 1] * f : row[n - 1]; } return out; }
export function pearson(a, b) { const n = Math.min(a.length, b.length); let ma = 0, mb = 0; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n; let s = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { const u = a[i] - ma, v = b[i] - mb; s += u * v; sa += u * u; sb += v * v; } return s / Math.sqrt(sa * sb); }
export function corrP(r, n) { if (!(n > 3) || !Number.isFinite(r)) return NaN; const t = Math.abs(r) * Math.sqrt((n - 2) / Math.max(1e-12, 1 - r * r)); return 2 * (1 - normCdf(t)); }
export function normCdf(z) { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; }

// ---------------------------------------------------------------- shape classification
function eigSym(A) { // Jacobi; returns values sorted descending with vectors as columns
  const n = A.length, a = A.map(r => Float64Array.from(r)), V = Array.from({ length: n }, (_, i) => Float64Array.from({ length: n }, (_, j) => +(i === j)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] ** 2; if (off < 1e-18) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-14) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < n; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  const idx = Array.from({ length: n }, (_, i) => i).sort((i, j) => a[j][j] - a[i][i]);
  return { vals: idx.map(i => a[i][i]), vecs: idx.map(i => V.map(r => r[i])) };
}
/** PCA of rows (waveforms). Returns scores (n x k), loadings (k x d), explained fractions, column means. */
export function pca(X, k = 3) {
  const n = X.length, d = X[0].length, mu = new Float64Array(d);
  for (const r of X) for (let j = 0; j < d; j++) mu[j] += r[j] / n;
  const C = Array.from({ length: d }, () => new Float64Array(d));
  for (const r of X) for (let i = 0; i < d; i++) { const u = r[i] - mu[i]; if (!u) continue; const Ci = C[i]; for (let j = i; j < d; j++) Ci[j] += u * (r[j] - mu[j]); }
  for (let i = 0; i < d; i++) for (let j = i; j < d; j++) { C[i][j] /= Math.max(1, n - 1); C[j][i] = C[i][j]; }
  const { vals, vecs } = eigSym(C), tot = vals.reduce((s, v) => s + Math.max(0, v), 0) || 1;
  const L = vecs.slice(0, k);
  // sign convention: make each loading's largest-magnitude element positive
  L.forEach(v => { let m = 0; v.forEach(x => { if (Math.abs(x) > Math.abs(m)) m = x; }); if (m < 0) for (let j = 0; j < v.length; j++) v[j] = -v[j]; });
  const scores = X.map(r => L.map(v => { let s = 0; for (let j = 0; j < d; j++) s += (r[j] - mu[j]) * v[j]; return s; }));
  return { scores, loadings: L, explained: vals.slice(0, Math.max(k, 10)).map(v => Math.max(0, v) / tot), mu: Array.from(mu) };
}
/** 1 − Pearson r between rows. */
export function corrDist(X) { const n = X.length, Z = X.map(r => { const m = mean(r), s = sd(r) || 1; return Float64Array.from(r, v => (v - m) / s); }), D = Array.from({ length: n }, () => new Float64Array(n)), d = X[0].length; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { let s = 0; for (let k = 0; k < d; k++) s += Z[i][k] * Z[j][k]; D[i][j] = D[j][i] = 1 - s / (d - 1); } return D; }
export function euclidDist(X) { const n = X.length, D = Array.from({ length: n }, () => new Float64Array(n)); for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { let s = 0; for (let k = 0; k < X[i].length; k++) s += (X[i][k] - X[j][k]) ** 2; D[i][j] = D[j][i] = Math.sqrt(s); } return D; }
/** Average-linkage hierarchical clustering. Returns merges, leaf order, and cut(k) -> labels (0 = largest cluster). */
export function hclust(D) {
  const n = D.length, d = D.map(r => Float64Array.from(r)), size = new Array(n).fill(1), alive = new Set(Array.from({ length: n }, (_, i) => i));
  const node = Array.from({ length: n }, (_, i) => ({ leaf: i, h: 0 })), merges = [];
  while (alive.size > 1) {
    let bi = -1, bj = -1, bd = Infinity; const act = [...alive];
    for (let a = 0; a < act.length; a++) { const i = act[a], di = d[i]; for (let b = a + 1; b < act.length; b++) { const j = act[b]; if (di[j] < bd) { bd = di[j]; bi = i; bj = j; } } }
    for (const m of alive) if (m !== bi && m !== bj) { const v = (d[bi][m] * size[bi] + d[bj][m] * size[bj]) / (size[bi] + size[bj]); d[bi][m] = d[m][bi] = v; }
    node[bi] = { l: node[bi], r: node[bj], h: bd, n: size[bi] + size[bj] }; size[bi] += size[bj]; alive.delete(bj); merges.push(bd);
  }
  const root = node[[...alive][0]], order = [];
  (function walk(t) { if (t.leaf != null) order.push(t.leaf); else { walk(t.l); walk(t.r); } })(root);
  function cut(k) {
    let parts = [root]; while (parts.length < k) { parts.sort((a, b) => b.h - a.h); const t = parts.shift(); if (t.leaf != null) { parts.push(t); break; } parts.push(t.l, t.r); }
    const groups = parts.map(t => { const s = []; (function w(u) { if (u.leaf != null) s.push(u.leaf); else { w(u.l); w(u.r); } })(t); return s; }).sort((a, b) => b.length - a.length);
    const lab = new Array(n); groups.forEach((g, ci) => g.forEach(i => lab[i] = ci)); return lab;
  }
  // dendrogram line segments in leaf-order coordinates
  function segments() {
    const pos = new Map(order.map((l, i) => [l, i])), segs = [];
    (function w(t) { if (t.leaf != null) return { x: pos.get(t.leaf), h: 0 }; const a = w(t.l), b = w(t.r); segs.push([a.x, a.h, a.x, t.h], [b.x, b.h, b.x, t.h], [a.x, t.h, b.x, t.h]); return { x: (a.x + b.x) / 2, h: t.h }; })(root);
    return segs;
  }
  return { order, cut, segments, height: root.h };
}
/** Mean silhouette width of labels on distance matrix D. */
export function silhouette(D, lab) {
  const n = D.length, K = Math.max(...lab) + 1; if (K < 2) return 0; let s = 0;
  for (let i = 0; i < n; i++) {
    const sum = new Float64Array(K), cnt = new Float64Array(K); for (let j = 0; j < n; j++) if (j !== i) { sum[lab[j]] += D[i][j]; cnt[lab[j]]++; }
    const a = cnt[lab[i]] ? sum[lab[i]] / cnt[lab[i]] : 0; let b = Infinity; for (let c = 0; c < K; c++) if (c !== lab[i] && cnt[c]) b = Math.min(b, sum[c] / cnt[c]);
    s += cnt[lab[i]] ? (b - a) / Math.max(a, b) : 0;
  }
  return s / n;
}
let UMAPLIB = null;
/** UMAP embedding (umap-js, loaded on first use). */
export async function umap(X, { seed = 1, nNeighbors = 15, minDist = 0.1 } = {}) {
  if (!UMAPLIB) UMAPLIB = await new Promise((res, rej) => { if (window.UMAP) return res(window.UMAP); const s = document.createElement('script'); s.src = ROOT + 'assets/vendor/umap-js-1.4.0.min.js'; s.onload = () => res(window.UMAP); s.onerror = () => rej(new Error('UMAP could not be loaded.')); document.head.appendChild(s); });
  const U = new UMAPLIB.UMAP({ nComponents: 2, nNeighbors: Math.max(2, Math.min(nNeighbors, X.length - 1)), minDist, random: rng(seed) });
  return U.fitAsync(X.map(r => Array.from(r)));
}
/** Pick up to max items evenly. */
export function thin(n, max) { if (n <= max) return Array.from({ length: n }, (_, i) => i); return Array.from({ length: max }, (_, i) => Math.round(i * (n - 1) / (max - 1))); }

// ---------------------------------------------------------------- synthetic recordings
const gauss = (t, a, mu, w) => a * Math.exp(-0.5 * ((t - mu) / w) ** 2);
/** One beat (µV) at time t (s) from its R peak. kind: 'normal' | 'ectopic'. rr scales the QT interval. */
function beat(t, kind, rr) {
  if (kind === 'ectopic') return gauss(t, 1350, 0.005, 0.03) + gauss(t, -700, 0.06, 0.03) + gauss(t, -380, 0.28 * Math.sqrt(rr), 0.07);
  const q = Math.sqrt(rr);
  return gauss(t, 120, -0.19, 0.022) + gauss(t, -110, -0.032, 0.009) + gauss(t, 1000, 0, 0.011) + gauss(t, -260, 0.034, 0.011) + gauss(t, 290, 0.24 * q, 0.05);
}
/**
 * Synthetic EKG with known structure: respiratory sinus arrhythmia, beat-to-beat variability,
 * a few ectopic beats, baseline wander from breathing, muscle noise, mains, and two movement artifacts.
 * condition: 'rest' | 'stairs'. Returns a recording object plus truth for every beat and artifact.
 */
export function synthEKG({ condition = 'rest', dur = 90, fs = 1000, seed = 7 } = {}) {
  const r = rng(seed + (condition === 'stairs' ? 100 : 0)), n = Math.round(dur * fs), x = new Float32Array(n);
  const hr = condition === 'stairs' ? 112 : 68, rsa = condition === 'stairs' ? 0.012 : 0.06, resp = condition === 'stairs' ? 0.38 : 0.25;
  const beats = []; let t = 0.4, e = 0, pending = 0;
  while (t < dur - 0.5) {
    const base = 60 / hr; e = 0.75 * e + randn(r) * (condition === 'stairs' ? 0.008 : 0.025);
    let rr = base + rsa * Math.sin(2 * Math.PI * resp * t) + e, kind = 'normal';
    if (pending) { rr *= 1.3; pending = 0; }
    else if (beats.length > 5 && r() < 0.06) { kind = 'ectopic'; rr *= 0.68; pending = 1; }
    t += rr; if (t > dur - 0.5) break; beats.push({ t, kind, rr });
  }
  for (const b of beats) { const a = Math.round((b.t - 0.45) * fs), z = Math.round((b.t + 0.7) * fs); for (let i = Math.max(0, a); i < Math.min(n, z); i++) x[i] += beat(i / fs - b.t, b.kind, b.rr); }
  // breathing moves the baseline in cycles; the electrodes also settle and drift over tens of seconds
  let wander = 0, drift = 0; const burst = [[20, 22.5], [55, 57]], arts = [dur * 0.37, dur * 0.81];
  const aW = Math.exp(-1 / (2 * fs)), aD = Math.exp(-1 / (20 * fs)), sW = 25 * Math.sqrt(1 - aW * aW), sD = 90 * Math.sqrt(1 - aD * aD);
  for (let i = 0; i < n; i++) {
    const tt = i / fs; wander = aW * wander + randn(r) * sW; drift = aD * drift + randn(r) * sD;
    let v = 110 * Math.sin(2 * Math.PI * resp * tt) + wander + drift + 30 * Math.sin(2 * Math.PI * 60 * tt) + 18 * randn(r);
    if (burst.some(([a, b]) => tt > a && tt < b)) v += 70 * randn(r);
    x[i] += v;
  }
  const truth = beats.map(b => ({ t: b.t, kind: b.kind }));
  for (const a of arts) { const i0 = Math.round(a * fs); for (let k = 0; k < 0.09 * fs; k++) if (i0 + k < n) x[i0 + k] += 1500 * Math.exp(-k / (0.025 * fs)) * (k < 0.005 * fs ? k / (0.005 * fs) : 1); truth.push({ t: a + 0.004, kind: 'artifact' }); }
  truth.sort((p, q) => p.t - q.t);
  return { name: `Synthetic EKG (${condition === 'stairs' ? 'after climbing stairs' : 'at rest'})`, format: 'synthetic', synthetic: true,
    channels: [{ name: 'EKG', fs, t0: 0, data: x, unit: 'µV' }], events: [], truth, notes: [`${beats.length} beats at about ${hr} beats per minute, ${beats.filter(b => b.kind === 'ectopic').length} ectopic beats, two movement artifacts, ${dur} s at ${fs} Hz.`] };
}
const MARK = { left: '1', right: '2', up: '3', down: '4', blink: '5', center: '0', free: '9' };
export const EOG_MARKERS = { 1: 'look left', 2: 'look right', 3: 'look up', 4: 'look down', 5: 'blink', 0: 'back to center', 9: 'free viewing starts' };
/**
 * Synthetic two-channel EOG following the Lab 3 protocol: calibration with marked targets (left,
 * right, up, down, blink, back to center), then unmarked free viewing with spontaneous saccades and
 * blinks. Eye movements follow each marker after a variable reaction time. Includes slow electrode
 * drift, muscle noise and mains. Truth lists every movement and blink with its onset.
 */
export function synthEOG({ dur = 210, fs = 500, seed = 11, ekg = null } = {}) {
  const r = rng(seed), n = Math.round(dur * fs), H = new Float32Array(n), V = new Float32Array(n), gH = 14, gV = 11;
  let ph = 0, pv = 0; const pos = [], events = [], truth = [];
  const moves = []; // {t0, dur, fromH, toH, fromV, toV}
  const plan = []; ['left', 'right', 'up', 'down', 'blink'].forEach(k => { for (let i = 0; i < 10; i++) plan.push(k); });
  for (let i = plan.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [plan[i], plan[j]] = [plan[j], plan[i]]; }
  const TGT = { left: [-15, 0], right: [15, 0], up: [0, 12], down: [0, -12] };
  let t = 3;
  for (const k of plan) {
    events.push({ t, label: MARK[k] });
    const lat = 0.22 + 0.06 * randn(r);
    if (k === 'blink') truth.push({ t: t + lat, kind: 'blink', marked: true, blink: true });
    else {
      const [h, v] = TGT[k]; moves.push({ t0: t + lat, h, v }); truth.push({ t: t + lat, kind: k, marked: true });
      events.push({ t: t + 1.6, label: MARK.center }); const l2 = 0.2 + 0.05 * randn(r); moves.push({ t0: t + 1.6 + l2, h: 0, v: 0 }); truth.push({ t: t + 1.6 + l2, kind: 'center', marked: true });
    }
    t += 2.5 + 0.4 * r();
  }
  const freeStart = t + 1; events.push({ t: freeStart, label: MARK.free }); t = freeStart + 0.5;
  let fh = 0, fv = 0;
  while (t < dur - 1.5) {
    if (r() < 0.13) truth.push({ t, kind: 'blink', marked: false, blink: true });
    else { fh = Math.max(-20, Math.min(20, fh + 14 * randn(r) * 0.8)); fv = Math.max(-14, Math.min(14, fv + 9 * randn(r) * 0.8)); moves.push({ t0: t, h: fh, v: fv }); truth.push({ t, kind: 'free saccade', marked: false }); }
    t += 0.45 + 1.1 * r();
  }
  moves.sort((a, b) => a.t0 - b.t0);
  // eye position: saccades with main-sequence duration and a small glissade
  let mi = 0, cur = { h: 0, v: 0 }, from = { h: 0, v: 0 }, active = null;
  for (let i = 0; i < n; i++) {
    const tt = i / fs;
    while (mi < moves.length && moves[mi].t0 <= tt) { from = { h: cur.h, v: cur.v }; const amp = Math.hypot(moves[mi].h - from.h, moves[mi].v - from.v); active = { ...moves[mi], d: 0.025 + 0.0025 * amp, from }; mi++; }
    if (active) { const u = (tt - active.t0) / active.d; const s = u >= 1 ? 1 + 0.05 * Math.exp(-(tt - active.t0 - active.d) / 0.02) * Math.sin((tt - active.t0 - active.d) / 0.02 * 3) : 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, u)); cur = { h: active.from.h + (active.h - active.from.h) * Math.min(1.05, s), v: active.from.v + (active.v - active.from.v) * Math.min(1.05, s) }; if (u > 4) { cur = { h: active.h, v: active.v }; active = null; } }
    H[i] = gH * cur.h; V[i] = gV * cur.v;
  }
  for (const b of truth.filter(q => q.blink)) { const i0 = Math.round(b.t * fs), A = 240 + 50 * randn(r); for (let k = 0; k < 0.45 * fs && i0 + k < n; k++) { const u = k / fs, s = (u / 0.09) ** 2 * Math.exp(2 - 2 * u / 0.09); V[i0 + k] += A * s; H[i0 + k] += 0.08 * A * s; } }
  let dh = 0, dv = 0;
  for (let i = 0; i < n; i++) {
    const tt = i / fs; dh = 0.9998 * dh + randn(r) * 0.35; dv = 0.9998 * dv + randn(r) * 0.35;
    const m = 12 * Math.sin(2 * Math.PI * 60 * tt);
    H[i] += dh + m + 6 * randn(r); V[i] += dv + 0.8 * m + 6 * randn(r);
    if (ekg) { H[i] += ekg[i] || 0; V[i] += 0.6 * (ekg[i] || 0); }
  }
  return { name: 'Synthetic EOG (Lab 3 protocol)', format: 'synthetic', synthetic: true,
    channels: [{ name: 'Horizontal EOG', fs, t0: 0, data: H, unit: 'µV' }, { name: 'Vertical EOG', fs, t0: 0, data: V, unit: 'µV' }],
    events: events.sort((a, b) => a.t - b.t), markerNames: EOG_MARKERS, truth: truth.sort((a, b) => a.t - b.t), freeStart,
    notes: [`Calibration with 40 marked eye movements and 10 marked blinks, then free viewing from ${freeStart.toFixed(0)} s with unmarked saccades and blinks; ${dur} s at ${fs} Hz.`] };
}
/** Synthetic simultaneous recording: channel 1 EKG (lead from the chest), channel 2 horizontal EOG that also picks up the heartbeat. */
export function synthBoth({ dur = 120, fs = 500, seed = 5 } = {}) {
  const ek = synthEKG({ dur, fs, seed });
  const leak = Float32Array.from(ek.channels[0].data, v => 0.04 * v);
  const eo = synthEOG({ dur, fs, seed: seed + 3, ekg: leak });
  return { name: 'Synthetic simultaneous EKG and EOG', format: 'synthetic', synthetic: true,
    channels: [ek.channels[0], eo.channels[0], eo.channels[1]], events: eo.events, markerNames: EOG_MARKERS, truth: ek.truth, eogTruth: eo.truth,
    notes: ['Channel 1 is the EKG; channels 2 and 3 are the EOG, which picks up 4% of the heartbeat through the body, as real head electrodes do.'] };
}
