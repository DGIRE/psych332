// Your EMG: load a recording, band-pass and notch filter it, compute the RMS
// envelope and the tension index (task / rest). Everything runs in the browser.
// SPDX-License-Identifier: MIT
import { downloadCSV, fmt, corrP } from './data.js';

const $ = id => document.getElementById(id);
const st = $('status');
let rec = null;      // { fs, channels: [Float32Array], name }
let proc = null;     // { t0, filtered, env, fs }
let lastResults = null;

// ---------- File reading ----------
function parseWAV(buf) {
  const v = new DataView(buf);
  const tag = (o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Not a WAV file.');
  let p = 12, fmtc = null, data = null;
  while (p + 8 <= v.byteLength) {
    const id = tag(p), size = v.getUint32(p + 4, true);
    if (id === 'fmt ') fmtc = { format: v.getUint16(p + 8, true), ch: v.getUint16(p + 10, true), fs: v.getUint32(p + 12, true), bits: v.getUint16(p + 22, true) };
    if (id === 'data') data = { off: p + 8, size: Math.min(size, v.byteLength - p - 8) };
    p += 8 + size + (size % 2);
  }
  if (!fmtc || !data) throw new Error('WAV file has no audio data.');
  const bps = fmtc.bits / 8, n = Math.floor(data.size / (bps * fmtc.ch));
  const chans = Array.from({ length: fmtc.ch }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) for (let c = 0; c < fmtc.ch; c++) {
    const o = data.off + (i * fmtc.ch + c) * bps;
    let x;
    if (fmtc.format === 3 && bps === 4) x = v.getFloat32(o, true);
    else if (bps === 2) x = v.getInt16(o, true) / 32768;
    else if (bps === 1) x = (v.getUint8(o) - 128) / 128;
    else if (bps === 4) x = v.getInt32(o, true) / 2147483648;
    else if (bps === 3) { let b = v.getUint8(o) | (v.getUint8(o + 1) << 8) | (v.getInt8(o + 2) << 16); x = b / 8388608; }
    chans[c][i] = x;
  }
  return { fs: fmtc.fs, channels: chans, unit: 'normalized units' };
}
function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/).filter(l => l.trim());
  const sep = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
  const head = lines[0].split(sep);
  const hasHead = head.some(h => Number.isNaN(parseFloat(h)));
  const rows = (hasHead ? lines.slice(1) : lines).map(l => l.split(sep).map(Number));
  if (rows.length < 10 || rows[0].length < 2) throw new Error('The CSV needs a time column (seconds) and at least one voltage column.');
  const t = rows.map(r => r[0]);
  const fs = Math.round((t.length - 1) / (t[t.length - 1] - t[0]));
  const channels = rows[0].slice(1).map((_, c) => Float32Array.from(rows, r => r[c + 1]));
  return { fs, channels, unit: hasHead ? head.slice(1).join(', ') : 'V' };
}

// ---------- Filters (biquads, run forward and backward for zero phase) ----------
function biquad(type, f0, fs, Q = Math.SQRT1_2) {
  const w = 2 * Math.PI * f0 / fs, c = Math.cos(w), s = Math.sin(w), a = s / (2 * Q);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
  else if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
  else { b0 = 1; b1 = -2 * c; b2 = 1; }
  a0 = 1 + a; a1 = -2 * c; a2 = 1 - a;
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}
function run(x, [b0, b1, b2, a1, a2]) {
  const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
function filtfilt(x, coef) { return run(run(x, coef).reverse(), coef).reverse(); }

function processSignal() {
  if (!rec) return;
  const fs = rec.fs, x0 = rec.channels[+$('chan').value] || rec.channels[0];
  let lo = Math.max(0.5, +$('lo').value || 20), hi = Math.min(+$('hi').value || 450, 0.45 * fs);
  if (hi <= lo) hi = Math.min(0.45 * fs, lo * 4);
  let mean = 0; for (const v of x0) mean += v; mean /= x0.length;
  let x = Float32Array.from(x0, v => v - mean);
  x = filtfilt(x, biquad('hp', lo, fs)); x = filtfilt(x, biquad('hp', lo, fs));
  x = filtfilt(x, biquad('lp', hi, fs)); x = filtfilt(x, biquad('lp', hi, fs));
  const mains = +$('notch').value;
  if (mains) for (let h = mains; h < 0.48 * fs; h += mains) x = filtfilt(x, biquad('notch', h, fs, 30));
  const w = Math.max(1, Math.round((+$('win').value || 100) / 1000 * fs));
  const env = new Float32Array(x.length); let acc = 0;
  const sq = Float32Array.from(x, v => v * v);
  for (let i = 0; i < x.length; i++) { acc += sq[i]; if (i >= w) acc -= sq[i - w]; env[Math.max(0, i - (w >> 1))] = Math.sqrt(Math.max(0, acc) / Math.min(i + 1, w)); }
  for (let i = x.length - (w >> 1); i < x.length; i++) env[i] = env[x.length - (w >> 1) - 1] || 0;
  proc = { fs, filtered: x, env, raw: x0, lo, hi, mains };
  st.textContent = `${rec.name}: ${(x.length / fs).toFixed(1)} s at ${fs} Hz, ${rec.channels.length} channel(s). Band ${lo}–${Math.round(hi)} Hz${mains ? `, notch at ${mains} Hz and harmonics` : ''}. Nothing was uploaded.`;
  drawTrace(); drawSpectrum(); computeBlocks();
}

// ---------- Plots ----------
function decimate(arr, fs, maxPts = 6000) {
  const step = Math.max(1, Math.floor(arr.length / maxPts));
  const t = [], y = [];
  for (let i = 0; i < arr.length; i += step) {
    let mn = Infinity, mx = -Infinity, imn = i, imx = i;
    for (let j = i; j < Math.min(arr.length, i + step); j++) { if (arr[j] < mn) { mn = arr[j]; imn = j; } if (arr[j] > mx) { mx = arr[j]; imx = j; } }
    if (imn < imx) { t.push(imn / fs, imx / fs); y.push(mn, mx); } else { t.push(imx / fs, imn / fs); y.push(mx, mn); }
  }
  return { t, y };
}
const LAYOUT = { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' } };
function blockShapes() {
  return parseBlocks().map(b => ({ type: 'rect', xref: 'x', yref: 'paper', x0: b.start, x1: b.end, y0: 0, y1: 1, line: { width: 0 },
    fillcolor: isTask(b.kind) ? `rgba(242,193,78,${0.08 + 0.06 * (+b.kind.slice(-1) || 1)})` : b.kind === 'calibration' ? 'rgba(255,138,122,0.15)' : 'rgba(58,160,230,0.12)' }));
}
function drawTrace() {
  const a = decimate(proc.filtered, proc.fs), e = decimate(proc.env, proc.fs, 3000);
  window.Plotly.react('trace', [
    { x: a.t, y: a.y, type: 'scattergl', mode: 'lines', line: { color: 'rgba(200,210,225,0.55)', width: 1 }, name: 'EMG (filtered)' },
    { x: e.t, y: e.y, type: 'scattergl', mode: 'lines', line: { color: '#f2c14e', width: 2 }, name: 'RMS envelope' }],
    { ...LAYOUT, height: 380, margin: { l: 60, r: 10, t: 10, b: 45 }, xaxis: { title: 'time (s)', gridcolor: 'rgba(255,255,255,0.1)' },
      yaxis: { title: `amplitude (${rec.unit})`, gridcolor: 'rgba(255,255,255,0.1)' }, shapes: blockShapes(), legend: { orientation: 'h' } },
    { displaylogo: false, responsive: true, toImageButtonOptions: { filename: 'emg_trace' } });
}
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) { const ur = re[i + j], ui = im[i + j], vr = re[i + j + len / 2] * cr - im[i + j + len / 2] * ci, vi = re[i + j + len / 2] * ci + im[i + j + len / 2] * cr;
        re[i + j] = ur + vr; im[i + j] = ui + vi; re[i + j + len / 2] = ur - vr; im[i + j + len / 2] = ui - vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
  }
}
export function welch(x, fs, nfft = 4096) {
  nfft = Math.min(nfft, 1 << Math.floor(Math.log2(x.length)));
  const step = nfft / 2, win = Float64Array.from({ length: nfft }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (nfft - 1)));
  const psd = new Float64Array(nfft / 2 + 1); let segs = 0;
  for (let s = 0; s + nfft <= x.length; s += step) {
    const re = new Float64Array(nfft), im = new Float64Array(nfft);
    let m = 0; for (let i = 0; i < nfft; i++) m += x[s + i]; m /= nfft;
    for (let i = 0; i < nfft; i++) re[i] = (x[s + i] - m) * win[i];
    fft(re, im);
    for (let k = 0; k <= nfft / 2; k++) psd[k] += re[k] * re[k] + im[k] * im[k];
    segs++;
  }
  const f = Array.from({ length: nfft / 2 + 1 }, (_, k) => k * fs / nfft);
  return { f, p: Array.from(psd, v => v / Math.max(1, segs)) };
}
function drawSpectrum() {
  const raw = welch(proc.raw, proc.fs), fil = welch(proc.filtered, proc.fs);
  const keep = raw.f.map((f, i) => i).filter(i => raw.f[i] > 0 && raw.f[i] <= Math.min(proc.fs / 2, 600));
  window.Plotly.react('spec', [
    { x: keep.map(i => raw.f[i]), y: keep.map(i => raw.p[i]), type: 'scatter', mode: 'lines', name: 'raw', line: { color: '#9fb8d1' } },
    { x: keep.map(i => fil.f[i]), y: keep.map(i => fil.p[i]), type: 'scatter', mode: 'lines', name: 'filtered', line: { color: '#f2c14e' } }],
    { ...LAYOUT, height: 320, margin: { l: 60, r: 10, t: 10, b: 45 }, xaxis: { title: 'frequency (Hz)', gridcolor: 'rgba(255,255,255,0.1)' },
      yaxis: { title: 'power (log)', type: 'log', gridcolor: 'rgba(255,255,255,0.1)' }, legend: { orientation: 'h' } }, { displaylogo: false, responsive: true });
}

// ---------- Blocks and tension index ----------
const KIND = { '0': 'rest', '9': 'calibration', '1': 'load 1', '2': 'load 2', '3': 'load 3', rest: 'rest', task: 'task', cal: 'calibration', calibration: 'calibration', easy: 'load 1', medium: 'load 2', hard: 'load 3' };
function parseBlocks() {
  return $('blocks').value.split(/\n/).map(l => l.trim().split(/[\s,]+/)).filter(p => p.length >= 3)
    .map(([k, a, b]) => ({ kind: KIND[k.toLowerCase()] || (k.toLowerCase().startsWith('t') ? 'task' : 'rest'), start: +a, end: +b }))
    .filter(b => Number.isFinite(b.start) && Number.isFinite(b.end) && b.end > b.start);
}
const isTask = k => k === 'task' || k.startsWith('load');
// Spike Recorder events file: lines "marker, time (s)". Each marker starts a block that runs to the next marker.
function eventsToBlocks(text, duration) {
  const ev = text.split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('#'))
    .map(l => l.split(/[,\t;]+/).map(x => x.trim())).filter(p => p.length >= 2 && Number.isFinite(parseFloat(p[1])))
    .map(p => ({ key: p[0], t: parseFloat(p[1]) })).sort((a, b) => a.t - b.t);
  const lines = [];
  ev.forEach((e, i) => {
    if (!(e.key in KIND)) return;
    const end = i + 1 < ev.length ? ev[i + 1].t : duration;
    if (end > e.t) lines.push(`${e.key} ${e.t.toFixed(2)} ${end.toFixed(2)}`);
  });
  return lines.join('\n');
}
function welchT(a, b) {
  const m = x => x.reduce((s, v) => s + v, 0) / x.length;
  const v = (x, mm) => x.reduce((s, y) => s + (y - mm) ** 2, 0) / (x.length - 1);
  if (a.length < 2 || b.length < 2) return { t: NaN, df: NaN };
  const ma = m(a), mb = m(b), va = v(a, ma), vb = v(b, mb);
  const se = Math.sqrt(va / a.length + vb / b.length);
  const df = (va / a.length + vb / b.length) ** 2 / ((va / a.length) ** 2 / (a.length - 1) + (vb / b.length) ** 2 / (b.length - 1));
  return { t: (ma - mb) / se, df };
}
function computeBlocks() {
  if (!proc) return;
  const blocks = parseBlocks();
  const dur = proc.env.length / proc.fs;
  const rows = blocks.map(b => {
    const i0 = Math.max(0, Math.round(b.start * proc.fs)), i1 = Math.min(proc.env.length, Math.round(b.end * proc.fs));
    let s = 0; for (let i = i0; i < i1; i++) s += proc.env[i];
    return { ...b, mean: i1 > i0 ? s / (i1 - i0) : NaN, ok: i1 > i0 && b.end <= dur + 0.01 };
  });
  const task = rows.filter(r => isTask(r.kind) && r.ok).map(r => r.mean), rest = rows.filter(r => r.kind === 'rest' && r.ok).map(r => r.mean);
  const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
  const restMean = avg(rest);
  const ti = task.length && rest.length ? avg(task) / restMean : NaN;
  const dB = x => 20 * Math.log10(x);
  const { t, df } = welchT(task, rest);
  const p = Number.isFinite(t) ? corrP(t / Math.sqrt(t * t + df), df + 2) : NaN;
  const levels = [...new Set(rows.filter(r => isTask(r.kind) && r.ok).map(r => r.kind))].sort();
  const byLevel = levels.map(k => { const v = rows.filter(r => r.kind === k && r.ok).map(r => r.mean); return { k, n: v.length, mean: avg(v), ratio: avg(v) / restMean }; });
  lastResults = { rows, ti, t, df, p, restMean, byLevel };
  $('results').innerHTML = rows.length ? `
    <p><strong>Tension index: ${fmt(ti, 2)}</strong> (${fmt(dB(ti), 1)} dB relative to rest; mean task envelope ${fmt(avg(task), 4)} ÷ mean rest envelope ${fmt(restMean, 4)}; ${task.length} task and ${rest.length} rest blocks).
    ${Number.isFinite(t) ? `Task versus rest blocks: Welch t = ${fmt(t, 2)}, df = ${fmt(df, 1)}, ${p < 0.001 ? 'p < 0.001' : 'p = ' + fmt(p, 3)}.` : 'Mark at least two task and two rest blocks for a block-level test.'}</p>
    ${byLevel.length > 1 ? `<div class="table-wrap" tabindex="0" role="region" aria-label="Tension by load level"><table><caption>Tension by load level (dB relative to rest, 20·log10 of the envelope ratio)</caption><thead><tr><th>Condition</th><th class="num">Blocks</th><th class="num">Mean envelope</th><th class="num">Ratio to rest</th><th class="num">dB</th></tr></thead>
    <tbody>${byLevel.map(l => `<tr><td>${l.k}</td><td class="num">${l.n}</td><td class="num">${fmt(l.mean, 4)}</td><td class="num">${fmt(l.ratio, 2)}</td><td class="num">${fmt(dB(l.ratio), 1)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="table-wrap" tabindex="0" role="region" aria-label="Mean envelope per block"><table><caption>Mean envelope per block</caption><thead><tr><th>Block</th><th>Condition</th><th class="num">Start (s)</th><th class="num">End (s)</th><th class="num">Mean envelope</th><th class="num">dB vs rest</th></tr></thead>
    <tbody>${rows.map((r, i) => `<tr><td>${i + 1}</td><td>${r.kind}</td><td class="num">${r.start}</td><td class="num">${r.end}</td><td class="num">${r.ok ? fmt(r.mean, 4) : 'outside the recording'}</td><td class="num">${r.ok && rest.length ? fmt(dB(r.mean / restMean), 1) : '—'}</td></tr>`).join('')}</tbody></table></div>
    <p class="small muted">Calibration blocks (marker 9) are listed but not counted as task or rest. Blocks within one recording are not independent participants: for your report, compute one value per participant and day, then test across participants (Lab 9: Friedman test across load levels, Wilcoxon test for early versus late blocks).</p>`
    : '<p class="muted">Add blocks above, or load the Spike Recorder events file, then press Compute.</p>';
  if (window.Plotly && document.getElementById('trace').data) window.Plotly.relayout('trace', { shapes: blockShapes() });
}

// ---------- Inputs ----------
async function loadFile(file) {
  st.textContent = `Reading ${file.name}…`;
  try {
    const r = /\.wav$/i.test(file.name) ? parseWAV(await file.arrayBuffer()) : parseCSV(await file.text());
    rec = { ...r, name: file.name };
    $('chan').innerHTML = rec.channels.map((_, i) => `<option value="${i}">${i + 1}</option>`).join('');
    processSignal();
  } catch (err) { st.textContent = 'Could not read the file: ' + err.message; st.classList.add('error'); }
}
function demo() {
  const fs = 2000, dur = 60, n = fs * dur, x = new Float32Array(n);
  let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  for (let i = 0; i < n; i++) {
    const t = i / fs, task = Math.floor(t / 10) % 2 === 1;
    x[i] = (task ? 0.05 : 0.02) * rand() * 2 + 0.01 * Math.sin(2 * Math.PI * 60 * t) + 0.004 * Math.sin(2 * Math.PI * 120 * t);
  }
  rec = { fs, channels: [x], unit: 'mV (simulated)', name: 'sample (simulated brow EMG, task every other 10 s)' };
  $('chan').innerHTML = '<option value="0">1</option>';
  $('blocks').value = '0 0 10\n1 10 20\n0 20 30\n2 30 40\n0 40 50\n3 50 60';
  processSignal();
}
$('file').addEventListener('change', e => e.target.files[0] && loadFile(e.target.files[0]));
$('events').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  const dur = proc ? proc.env.length / proc.fs : Infinity;
  const txt = eventsToBlocks(await f.text(), dur);
  if (!txt) { st.textContent = 'No markers 0, 1, 2, 3 or 9 found in ' + f.name + '.'; return; }
  $('blocks').value = txt; computeBlocks(); if (proc) drawTrace();
});
['chan', 'lo', 'hi', 'notch', 'win'].forEach(id => $(id).addEventListener('change', processSignal));
$('calc').addEventListener('click', computeBlocks);
$('demo').addEventListener('click', demo);
$('csv').addEventListener('click', () => {
  if (!lastResults) return;
  downloadCSV('emg_tension_index.csv', ['file', 'block', 'condition', 'start_s', 'end_s', 'mean_envelope', 'db_vs_rest', 'band_lo_hz', 'band_hi_hz', 'notch_hz', 'window_ms', 'tension_index'],
    lastResults.rows.map((r, i) => [rec.name, i + 1, r.kind, r.start, r.end, r.mean, 20 * Math.log10(r.mean / lastResults.restMean), proc.lo, Math.round(proc.hi), proc.mains, +$('win').value, lastResults.ti]));
});
