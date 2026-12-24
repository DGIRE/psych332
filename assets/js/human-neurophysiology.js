// Human Neurophysiology (data/human-neurophysiology/): scalp EEG and intracranial EEG recorded at the same moment, from
// OpenNeuro ds004752. Left: the head with this participant's contacts. Below: trace, spectrum and spectrogram of each chosen
// contact, all for the same stretch of time. Coordinates are MNI millimeters: x < 0 left, y > 0 front, z > 0 up.
// Data: tools/build_human_neurophysiology.py; head and brain surfaces: data/brain-3d/ (tools/build_brain3d.py).
// SPDX-License-Identifier: MIT
import * as THREE from '../vendor/three-0.160.1/three.module.min.js';
import { fft, notchAt } from './biosignal.js';

THREE.ColorManagement.enabled = false;
const DATA = new URL('../../data/human-neurophysiology/', import.meta.url).href, HEAD = new URL('../../data/brain-3d/', import.meta.url).href;
const $ = id => document.getElementById(id), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SITE_COLORS = ['#ffd23f', '#4cc9f0', '#ff7bac', '#9be564', '#ff9f45', '#c7a6ff'], MAX = SITE_COLORS.length, SEC = 8;
const PHASES = [['Fixation', 0, 1, '#51677f'], ['Letters on screen', 1, 3, '#2f7fb8'], ['Hold in memory', 3, 6, '#7a56b8'], ['Probe and answer', 6, 8, '#b0663a']];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------------ files
async function bytes(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const b = new Uint8Array(await r.arrayBuffer()); if (b[0] !== 0x1f || b[1] !== 0x8b) return b;
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
const cache = new Map();
const once = (url, make = b => b) => { if (!cache.has(url)) cache.set(url, bytes(url).then(make).catch(e => { cache.delete(url); throw e; })); return cache.get(url); };

let I, S = { p: null, trial: null, win: [0, SEC], sites: [], ref: false, hum: false, same: true, overlay: false, avg: false, many: true, lesson: null };
const contact = id => S.p.contacts.find(c => c.id === id), isEEG = c => c.kind === 'eeg', fsOf = c => isEEG(c) ? S.p.fsEEG : S.p.fsIEEG;

/** One trial: contact id -> Float32Array in microvolts, as recorded. */
function unpack(p, b) {
  const h = b.length / 2, out = {}; let k = 0;
  for (const c of p.contacts) {
    const n = SEC * (isEEG(c) ? p.fsEEG : p.fsIEEG), x = new Float32Array(n), u = I.step[isEEG(c) ? 'eeg' : 'ieeg']; let q = 0;
    for (let i = 0; i < n; i++, k++) { q = ((q + (b[k] | (b[h + k] << 8))) << 16) >> 16; x[i] = q * u; }
    out[c.id] = x;
  }
  return out;
}
const loadTrial = (p, n) => once(`${DATA}${p.id}_trial-${String(n).padStart(2, '0')}.bin.gz`, b => ({ raw: unpack(p, b), refs: {}, done: {} }));
const loadAverage = p => once(`${DATA}${p.id}_average.bin.gz`);

/** What is subtracted by "Subtract the reference": the two ears for the scalp, the median contact for the inside. */
function reference(T, eeg) {
  const k = eeg ? 'eeg' : 'in'; if (T.refs[k]) return T.refs[k];
  const list = eeg ? ['A1', 'A2'] : S.p.contacts.filter(c => !isEEG(c) && !c.ref).map(c => c.id), n = T.raw[list[0]].length, y = new Float32Array(n), v = new Float32Array(list.length);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < list.length; j++) v[j] = T.raw[list[j]][i];
    if (eeg) y[i] = (v[0] + v[1]) / 2; else { v.sort(); y[i] = v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2; }
  }
  return T.refs[k] = y;
}
function signal(T, c) {
  const key = c.id + (S.ref ? 'r' : '') + (S.hum ? 'h' : ''); if (T.done[key]) return T.done[key];
  let x = T.raw[c.id];
  if (S.ref) { const r = reference(T, isEEG(c)); x = x.map((v, i) => v - r[i]); }
  if (S.hum) { let m = 0; for (const v of x) m += v; m /= x.length; x = Float32Array.from(notchAt(x.map(v => v - m), fsOf(c), [50, 100, 150], 12), v => v + m); }
  return T.done[key] = x;
}

// ------------------------------------------------------------------ analysis
const pow2 = n => { let p = 1; while (p < n) p <<= 1; return p; };
/** Power spectral density (uV^2/Hz) of the stretch: Hann windows of 1 s (2 s when it is longer than 4 s), half overlapping, averaged. */
function spectrum(x, fs, a, b) {
  const s = x.subarray(Math.round(a * fs), Math.round(b * fs)), L = Math.min(s.length, Math.round((b - a > 4 ? 2 : 1) * fs)), hop = Math.max(1, L >> 1), N = pow2(Math.max(L, 2 * fs)) * (L < fs ? 2 : 1), P = new Float64Array(N / 2 + 1); let n = 0, w2 = 0;
  const w = Float64Array.from({ length: L }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (L - 1))); for (const v of w) w2 += v * v;
  for (let o = 0; o + L <= s.length; o += hop) {
    const re = new Float64Array(N), im = new Float64Array(N); let m = 0; for (let i = 0; i < L; i++) m += s[o + i]; m /= L;
    for (let i = 0; i < L; i++) re[i] = (s[o + i] - m) * w[i]; fft(re, im); n++;
    for (let i = 0; i < P.length; i++) P[i] += (re[i] * re[i] + im[i] * im[i]) * 2 / (fs * w2);
  }
  return { f: i => i * fs / N, p: P.map(v => v / n), lo: Math.max(1, fs / L), hi: fs >= 500 ? 200 : .45 * fs };
}
const TF = { n: 44, lo: 3, hi: 150, cols: 320 }, TFREQ = Array.from({ length: TF.n }, (_, i) => TF.lo * (TF.hi / TF.lo) ** (i / (TF.n - 1)));
/** Power (dB of uV^2/Hz) at 44 frequencies and 320 times of the whole trial, with wavelets of 5 to 10 cycles. */
function spectrogram(T, c) {
  const key = 'tf' + c.id + (S.ref ? 'r' : '') + (S.hum ? 'h' : ''); if (T.done[key]) return T.done[key];
  const x = signal(T, c), fs = fsOf(c), n = x.length, pad = Math.round(fs * .5), N = pow2(n + 2 * pad), re = new Float64Array(N), im = new Float64Array(N), out = new Float32Array(TF.n * TF.cols).fill(NaN); let m = 0; for (const v of x) m += v; m /= n;
  for (let i = -pad; i < n + pad; i++) re[(i + N) % N] = x[i < 0 ? -i : i >= n ? 2 * n - 2 - i : i] - m; fft(re, im);   // mirrored at the ends
  for (let k = 0; k < TF.n; k++) {
    const f = TFREQ[k]; if (f > .45 * fs) break; const cyc = f < 20 ? 5 : 5 + 5 * Math.min(1, (f - 20) / 80), s = f / cyc, r = new Float64Array(N), q = new Float64Array(N); let g2 = 0;
    for (let i = 1; i < N / 2; i++) { const d = (i * fs / N - f) / s; if (d * d > 40) continue; const g = 2 * Math.exp(-.5 * d * d); g2 += g * g; r[i] = re[i] * g; q[i] = im[i] * g; }
    fft(r, q, true); const e = g2 * fs / N / 2;                                                                                                                   // bandwidth of this wavelet, Hz: power -> density
    for (let j = 0; j < TF.cols; j++) { const i0 = Math.floor(j * n / TF.cols), i1 = Math.floor((j + 1) * n / TF.cols); let p = 0; for (let i = i0; i < i1; i++) p += r[i] * r[i] + q[i] * q[i]; out[k * TF.cols + j] = 10 * Math.log10(p / (i1 - i0) / 2 / (e / 2) + 1e-6); }
  }
  return T.done[key] = out;
}

// ------------------------------------------------------------------ plots
const FONT = '12px system-ui, "Segoe UI", Roboto, sans-serif', INK = '#e6eef7', DIM = '#9fb2c6', GRID = 'rgba(255,255,255,.10)';
const nice = v => { const e = 10 ** Math.floor(Math.log10(v)), m = v / e; return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * e; };
const VIR = ['#440154', '#472d7b', '#3b528b', '#2c728e', '#21918c', '#28ae80', '#5ec962', '#addc30', '#fde725'], RB = ['#2166ac', '#67a9cf', '#d1e5f0', '#f7f7f7', '#fddbc7', '#ef8a62', '#b2182b'];
const ramp = c => { const o = new Uint8Array(768), q = c.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))); for (let i = 0; i < 256; i++) { const t = i / 255 * (q.length - 1), k = Math.min(q.length - 2, Math.floor(t)); for (let j = 0; j < 3; j++) o[i * 3 + j] = q[k][j] + (q[k + 1][j] - q[k][j]) * (t - k); } return o; };
const LUT = { v: ramp(VIR), r: ramp(RB) };
function canvas(el, h) {
  const w = Math.max(280, el.parentElement.clientWidth), d = Math.min(2, devicePixelRatio || 1); el.style.height = h + 'px'; el.width = Math.round(w * d); el.height = Math.round(h * d);
  const g = el.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); g.font = FONT; g.textBaseline = 'middle'; return [g, w, h];
}
const LEFT = 66, RIGHT = 12;
const tx = w => t => LEFT + (t - S.win[0]) / (S.win[1] - S.win[0]) * (w - LEFT - RIGHT);
function timeAxis(g, w, y0, y1, label = true) {
  const X = tx(w), L = S.win[1] - S.win[0], st = L > 5 ? 1 : L > 2 ? .5 : L > .9 ? .2 : L > .4 ? .1 : .05;
  g.textAlign = 'center'; for (let t = Math.ceil(S.win[0] / st - 1e-6) * st; t <= S.win[1] + 1e-6; t += st) { g.strokeStyle = GRID; g.lineWidth = 1; g.beginPath(); g.moveTo(X(t), y0); g.lineTo(X(t), y1); g.stroke(); if (label) { g.fillStyle = DIM; g.fillText(+t.toFixed(2), clamp(X(t), LEFT + 4, w - RIGHT - 6), y1 + 11); } }
  for (const [, a] of PHASES.slice(1)) if (a > S.win[0] && a < S.win[1]) { g.strokeStyle = 'rgba(255,255,255,.55)'; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(a), y0); g.lineTo(X(a), y1); g.stroke(); g.setLineDash([]); }
}
let T = null, AV = null, layout = {}, cursor = null, busy = 0;
const stretch = (c, x) => x.subarray(Math.round(S.win[0] * fsOf(c)), Math.round(S.win[1] * fsOf(c)) + 1);
const mid = s => { let a = Infinity, b = -Infinity; for (const v of s) { if (v < a) a = v; if (v > b) b = v; } return [(a + b) / 2, b - a]; };
const uV = v => v >= 100 ? Math.round(v) : v >= 10 ? v.toFixed(0) : v.toFixed(1);

function drawTraces(sites) {
  const rows = S.overlay ? 1 : sites.length, rh = S.overlay ? 260 : clamp(380 / rows, 84, 150), h = 16 + rows * rh + 24, [g, w] = canvas($('hn-traces'), h), X = tx(w);
  const d = sites.map(c => { const x = signal(T, c), [m, r] = mid(stretch(c, x)); return { c, x, m, r }; }), big = Math.max(1, ...d.map(q => q.r));
  timeAxis(g, w, 16, 16 + rows * rh); layout.tr = { h, y0: 16, y1: 16 + rows * rh, d };
  g.textAlign = 'left'; g.fillStyle = DIM; for (const [n, a, b] of PHASES) { const l = Math.max(a, S.win[0]), r = Math.min(b, S.win[1]); if (r > l && X(r) - X(l) > g.measureText(n).width + 8) g.fillText(n, X(l) + 4, 7); }
  d.forEach((q, i) => {
    const y = 16 + (S.overlay ? 0 : i) * rh + rh / 2, full = S.same || S.overlay ? big : q.r || 1, k = rh * .86 / full, x = q.x, fs = fsOf(q.c), i0 = Math.max(0, Math.floor(S.win[0] * fs)), i1 = Math.min(x.length - 1, Math.ceil(S.win[1] * fs)); q.k = k; q.y = y;
    if (!S.overlay && i) { g.strokeStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.moveTo(0, y - rh / 2); g.lineTo(w, y - rh / 2); g.stroke(); }
    g.save(); g.beginPath(); g.rect(LEFT, 0, w - LEFT - RIGHT, h); g.clip(); g.strokeStyle = q.c.color; g.lineWidth = 1.4; g.lineJoin = 'round'; g.beginPath();
    for (let j = i0; j <= i1; j++) { const px = X(j / fs), py = y - (x[j] - q.m) * k; j === i0 ? g.moveTo(px, py) : g.lineTo(px, py); } g.stroke(); g.restore();
    if (!S.overlay || !i) {   // scale bar
      const b = nice(full * .5), bh = b * k; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(LEFT - 8, y - bh / 2); g.lineTo(LEFT - 8, y + bh / 2); g.stroke(); g.fillStyle = INK; g.textAlign = 'right'; g.fillText(b < 1 ? b.toFixed(1) : b, LEFT - 13, y - 7); g.fillText('µV', LEFT - 13, y + 7);
    }
    if (!S.overlay) { g.textAlign = 'left'; g.font = '600 12.5px system-ui, "Segoe UI", sans-serif'; const s = title(q.c), wd = g.measureText(s).width; g.fillStyle = 'rgba(11,24,39,.78)'; g.fillRect(LEFT + 4, y - rh / 2 + 4, wd + 10, 17); g.fillStyle = q.c.color; g.fillText(s, LEFT + 9, y - rh / 2 + 13); g.font = FONT; }
  });
  $('hn-sizes').innerHTML = d.map(q => `<span><i style="background:${q.c.color}"></i>${esc(title(q.c))}: <b>${uV(q.r)} µV</b></span>`).join('') + (d.length > 1 && Math.min(...d.map(q => q.r)) > 0 ? `<span class="muted">largest ÷ smallest: ${(big / Math.min(...d.map(q => q.r))).toFixed(1)}</span>` : '');
}
const title = c => (isEEG(c) ? c.id + ' (scalp)' : c.id);
function drawSpectra(sites) {
  const h = 270, [g, w] = canvas($('hn-fft'), h), y0 = 10, y1 = h - 34, sp = sites.map(c => ({ c, ...spectrum(signal(T, c), fsOf(c), ...S.win) })), lo = Math.min(...sp.map(s => s.lo)), hi = Math.max(...sp.map(s => s.hi)); let a = Infinity, b = -Infinity;
  for (const s of sp) for (let i = 1; i < s.p.length; i++) { const f = s.f(i); if (f < s.lo * .99 || f > s.hi) continue; const v = Math.log10(s.p[i] + 1e-6); a = Math.min(a, v); b = Math.max(b, v); }
  a = Math.max(a, b - 7); a = Math.floor(a * 2) / 2; b = Math.ceil(b * 2) / 2; const X = f => LEFT + Math.log(f / lo) / Math.log(hi / lo) * (w - LEFT - RIGHT), Y = v => y1 - (v - a) / (b - a || 1) * (y1 - y0);
  g.textAlign = 'center'; for (const f of [1, 2, 4, 8, 13, 30, 50, 100, 200]) if (f >= lo * .99 && f <= hi) { g.strokeStyle = GRID; g.beginPath(); g.moveTo(X(f), y0); g.lineTo(X(f), y1); g.stroke(); g.fillStyle = DIM; g.fillText(f, X(f), y1 + 11); } g.fillText('Frequency (Hz)', (LEFT + w) / 2, y1 + 26);
  g.textAlign = 'right'; const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶' }; for (let v = Math.ceil(a); v <= b; v++) { g.strokeStyle = GRID; g.beginPath(); g.moveTo(LEFT, Y(v)); g.lineTo(w - RIGHT, Y(v)); g.stroke(); g.fillStyle = DIM; g.fillText('10' + String(v).split('').map(q => SUP[q]).join(''), LEFT - 6, Y(v)); }
  g.save(); g.translate(12, (y0 + y1) / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText('Power (µV²/Hz)', 0, 0); g.restore();
  g.save(); g.beginPath(); g.rect(LEFT, y0, w - LEFT - RIGHT, y1 - y0); g.clip();
  for (const s of sp) { g.strokeStyle = s.c.color; g.lineWidth = 1.8; g.beginPath(); let first = true; for (let i = 1; i < s.p.length; i++) { const f = s.f(i); if (f < s.lo * .99 || f > s.hi) continue; const q = [X(f), Y(Math.log10(s.p[i] + 1e-6))]; first ? g.moveTo(...q) : g.lineTo(...q); first = false; } g.stroke(); } g.restore();
  layout.ff = { sp, lo, hi, w, y0, y1 };
}
function drawMaps(sites) {
  const n = sites.length, rh = clamp(400 / n, 96, 170), gap = 8, h = n * (rh + gap) + 22, [g, w] = canvas($('hn-tf'), h), iw = Math.round(w - LEFT - RIGHT), avg = S.avg && AV, maps = sites.map(c => {
    if (!avg) return { c, z: spectrogram(T, c), nf: TF.n, nt: TF.cols, f: TFREQ };
    const k = c.i, nf = I.freqs.length, z = new Float32Array(nf * 80); for (let i = 0; i < z.length; i++) { const v = AV[k * z.length + i]; z[i] = v ? (v - 128) / 40 : NaN; } return { c, z, nf, nt: 80, f: I.freqs };
  });
  let range = null; const lim = z => { const [t0, t1] = S.win, v = []; for (let k = 0; k < z.nf; k++) for (let j = Math.floor(t0 / SEC * z.nt); j < Math.ceil(t1 / SEC * z.nt); j++) if (Number.isFinite(z.z[k * z.nt + j])) v.push(z.z[k * z.nt + j]); v.sort((a, b) => a - b); return [v[Math.floor(v.length * .03)], v[Math.floor(v.length * .995)]]; };
  if (avg) range = [-2, 2]; else if (S.same) { const r = maps.map(lim); range = [Math.min(...r.map(q => q[0])), Math.max(...r.map(q => q[1]))]; range[0] = Math.max(range[0], range[1] - 50); }
  layout.tf = { rh, gap, h, maps };
  maps.forEach((m, i) => {
    const y = 4 + i * (rh + gap), [lo, hi] = range || lim(m), im = g.createImageData(iw, Math.round(rh)), L = avg ? LUT.r : LUT.v, H = im.height, lf = m.f.map(Math.log), a = lf[0], b = lf[m.nf - 1];
    for (let r = 0; r < H; r++) { const q = (b - (b - a) * r / (H - 1) - a) / (b - a) * (m.nf - 1), k = clamp(Math.floor(q), 0, m.nf - 2), u = q - k; for (let c = 0; c < iw; c++) {
      const t = (S.win[0] + (S.win[1] - S.win[0]) * (c + .5) / iw) / SEC * m.nt - .5, j = clamp(Math.floor(t), 0, m.nt - 2), v = clamp(t - j, 0, 1), z = (m.z[k * m.nt + j] * (1 - v) + m.z[k * m.nt + j + 1] * v) * (1 - u) + (m.z[(k + 1) * m.nt + j] * (1 - v) + m.z[(k + 1) * m.nt + j + 1] * v) * u, o = (r * iw + c) * 4;
      if (Number.isFinite(z)) { const s = clamp(Math.round((z - lo) / (hi - lo) * 255), 0, 255) * 3; im.data[o] = L[s]; im.data[o + 1] = L[s + 1]; im.data[o + 2] = L[s + 2]; im.data[o + 3] = 255; } } }
    const t = document.createElement('canvas'); t.width = iw; t.height = H; t.getContext('2d').putImageData(im, 0, 0); g.drawImage(t, LEFT, y, iw, rh);
    const Y = f => y + rh * (1 - (Math.log(f) - a) / (b - a)); g.fillStyle = DIM; g.textAlign = 'right'; for (const f of rh > 110 ? [4, 8, 13, 30, 60, 100] : [4, 13, 30, 100]) g.fillText(f + ' Hz', LEFT - 6, Y(f)); g.strokeStyle = 'rgba(255,255,255,.35)'; g.strokeRect(LEFT + .5, y + .5, iw - 1, rh - 1);
    g.textAlign = 'left'; g.font = '600 12.5px system-ui, "Segoe UI", sans-serif'; const s = title(m.c) + (S.same || avg ? '' : `   ${Math.round(lo)} to ${Math.round(hi)} dB`), wd = g.measureText(s).width; g.fillStyle = 'rgba(11,24,39,.82)'; g.fillRect(LEFT + 4, y + 4, wd + 10, 18); g.fillStyle = m.c.color; g.fillText(s, LEFT + 9, y + 13); g.font = FONT;
  });
  timeAxis(g, w, h - 22, h - 20); const X = tx(w); for (const [, a] of PHASES.slice(1)) if (a > S.win[0] && a < S.win[1]) { g.strokeStyle = 'rgba(255,255,255,.75)'; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(a), 4); g.lineTo(X(a), h - 24); g.stroke(); g.setLineDash([]); }
  const grad = `linear-gradient(90deg, ${(avg ? RB : VIR).join(',')})`; $('hn-key').innerHTML = avg ? `<span>¼ of fixation</span><i style="background:${grad}"></i><span>4 × fixation (${S.p.nAverage} trials)</span>` : range ? `<span>${Math.round(range[0])}</span><i style="background:${grad}"></i><span>${Math.round(range[1])} dB (µV²/Hz)</span>` : `<span>low</span><i style="background:${grad}"></i><span>high (own scale for each)</span>`;
}
function readout() {
  for (const l of document.querySelectorAll('.hn-line')) l.hidden = true; const el = $('hn-read'); if (!cursor || !layout.tr) { el.textContent = ' '; return; }
  if (cursor.f) { const q = layout.ff; el.innerHTML = `<b>${cursor.f < 10 ? cursor.f.toFixed(1) : Math.round(cursor.f)} Hz</b> ` + q.sp.map(s => { let i = 1; while (s.f(i) < cursor.f && i < s.p.length - 1) i++; return cursor.f > s.hi ? '' : `<span style="color:${s.c.color}">${esc(s.c.id)} ${s.p[i] >= 10 ? Math.round(s.p[i]) : s.p[i].toPrecision(2)} µV²/Hz</span>`; }).join(' '); }
  else {
    for (const id of ['hn-traces', 'hn-tf']) { const cv = $(id), l = cv.parentElement.querySelector('.hn-line'); l.hidden = false; l.style.left = tx(cv.clientWidth)(cursor.t) + 'px'; }
    const ph = PHASES.find(p => cursor.t >= p[1] && cursor.t < p[2]) || PHASES[3]; el.innerHTML = `<b>${cursor.t.toFixed(3)} s</b> <span class="muted">${ph[0].toLowerCase()}</span> ` + layout.tr.d.map(q => `<span style="color:${q.c.color}">${esc(q.c.id)} ${(q.x[Math.min(q.x.length - 1, Math.round(cursor.t * fsOf(q.c)))]).toFixed(1).replace('-', '−')} µV</span>`).join(' ');
  }
}
/** The chosen contacts, each with its place in the files (i) and its color. */
const chosen = () => S.sites.map(id => { const i = S.p.contacts.findIndex(c => c.id === id); return { ...S.p.contacts[i], i, color: S.colors[id] }; });
let raf = 0;
function draw() {
  cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
    drawTimeline(); const s = chosen(); $('hn-plots').hidden = !s.length; $('hn-empty').hidden = !!s.length;
    if (s.length && T) { drawTraces(s); drawSpectra(s); drawMaps(s); readout(); }
  });
}

// ------------------------------------------------------------------ the timeline of the trial
function drawTimeline() {
  const [g, w, h] = canvas($('hn-time'), 46), X = t => 2 + t / SEC * (w - 4), tr = S.trial;
  for (const [n, a, b, c] of PHASES) { g.fillStyle = c; g.globalAlpha = .75; g.fillRect(X(a), 4, X(b) - X(a) - 1, 24); g.globalAlpha = 1; g.fillStyle = '#fff'; g.textAlign = 'center'; if (g.measureText(n).width < X(b) - X(a) - 6) g.fillText(n, X((a + b) / 2), 16); }
  g.fillStyle = DIM; for (let t = 0; t <= SEC; t++) { g.textAlign = t ? t === SEC ? 'right' : 'center' : 'left'; g.fillText(t + (t === SEC ? ' s' : ''), X(t), 38); }
  if (tr && 6 + tr.rt < SEC) { const x = X(6 + tr.rt); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x, 28); g.lineTo(x - 5, 21); g.lineTo(x + 5, 21); g.fill(); }
  g.fillStyle = 'rgba(6,14,24,.62)'; g.fillRect(X(0), 2, X(S.win[0]) - X(0), 28); g.fillRect(X(S.win[1]), 2, X(SEC) - X(S.win[1]), 28); g.strokeStyle = '#ffd23f'; g.lineWidth = 2.5; g.strokeRect(X(S.win[0]), 2.5, X(S.win[1]) - X(S.win[0]), 27);
  $('hn-from').value = S.win[0].toFixed(2); $('hn-to').value = S.win[1].toFixed(2);
}
function setWin(a, b, keep) { a = clamp(a, 0, SEC - .2); b = clamp(b, a + .2, SEC); S.win = [+a.toFixed(3), +b.toFixed(3)]; if (!keep) leaveLesson(); draw(); }
function timelineEvents() {
  const el = $('hn-time'); let d = null; const at = e => clamp((e.clientX - el.getBoundingClientRect().left - 2) / (el.clientWidth - 4) * SEC, 0, SEC);
  el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); const t = at(e), tol = 9 / el.clientWidth * SEC, [a, b] = S.win; d = Math.abs(t - a) < tol && (a > 0 || t > a) ? { m: 'a' } : Math.abs(t - b) < tol ? { m: 'b' } : t > a && t < b && b - a < SEC - .01 ? { m: 'move', o: t - a, l: b - a } : { m: 'new', s: t }; });
  el.addEventListener('pointermove', e => { if (!d) return; const t = at(e), [a, b] = S.win; if (d.m === 'a') setWin(Math.min(t, b - .2), b); else if (d.m === 'b') setWin(a, Math.max(t, a + .2)); else if (d.m === 'move') { const s = clamp(t - d.o, 0, SEC - d.l); setWin(s, s + d.l); } else if (Math.abs(t - d.s) > .1) setWin(Math.min(t, d.s), Math.max(t, d.s)); });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, () => { d = null; });
  el.addEventListener('dblclick', () => setWin(0, SEC));
  el.addEventListener('keydown', e => { const k = { ArrowLeft: -.1, ArrowRight: .1 }[e.key]; if (!k) return; e.preventDefault(); const l = S.win[1] - S.win[0]; if (e.shiftKey) setWin(S.win[0], S.win[1] + k); else { const s = clamp(S.win[0] + k, 0, SEC - l); setWin(s, s + l); } });
  for (const id of ['hn-from', 'hn-to']) $(id).addEventListener('change', () => setWin(+$('hn-from').value || 0, +$('hn-to').value || SEC));
}

// ------------------------------------------------------------------ the head
const VERT = 'attribute float aFold; varying float vF; varying vec3 vN, vP; void main() { vF = aFold; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }';
const SHELL = 'uniform vec3 uColor, uCam; uniform float uAlpha; varying float vF; varying vec3 vN, vP; void main() { vec3 n = normalize(vN), e = normalize(uCam - vP); float d = abs(dot(n, e)), s = uAlpha * uAlpha * uAlpha; vec3 c = uColor * (.42 + .62 * d) * (1. - .55 * vF) + vec3(.10) * pow(max(dot(n, normalize(e + vec3(.2, .1, .5))), 0.), 24.); gl_FragColor = vec4(c, clamp(mix(uAlpha * mix(2.2, .55, sqrt(d)) * (1. + .8 * vF), 1., s), 0., 1.)); }';
const EYE = 'uniform vec3 uCam, uCenter; uniform float uAlpha; varying vec3 vP; void main() { vec3 n = normalize(vP - uCenter), e = normalize(uCam - vP); float f = n.y; vec3 c = mix(vec3(1.), vec3(.33, .2, .11), smoothstep(.885, .895, f)); c = mix(c, vec3(.02), smoothstep(.975, .981, f)); gl_FragColor = vec4(c * (.45 + .6 * max(dot(n, e), 0.)) + vec3(.35) * pow(max(dot(n, normalize(e + vec3(.2, .1, .4))), 0.), 60.), uAlpha); }';
const PARTS = { scalp: ['Skin', '#e8b697', .2, true], muscles: ['Muscles and jaw', null, 1, false], skull: ['Bone', '#e9e0c8', .4, false], eyes: ['Eyes', null, 1, true], brain: ['Brain', '#f0ddd0', .5, true], hippocampus: ['Hippocampus', '#ff9d3c', .8, true] };
/** aFold: 0 on the crowns of the folds to 1 deep in the grooves, so that the brain's surface reads as folded. */
function addFolds(g) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, ix = g.index.array, nv = p.length / 3, w = new Float32Array(nv); let f = new Float32Array(nv);
  const each = fn => { for (let i = 0; i < ix.length; i += 3) for (let e = 0; e < 3; e++) fn(ix[i + e], ix[i + (e + 1) % 3]); };
  each((a, b) => { const dx = p[b * 3] - p[a * 3], dy = p[b * 3 + 1] - p[a * 3 + 1], dz = p[b * 3 + 2] - p[a * 3 + 2], l = Math.hypot(dx, dy, dz) || 1; f[a] += (dx * n[a * 3] + dy * n[a * 3 + 1] + dz * n[a * 3 + 2]) / l; f[b] -= (dx * n[b * 3] + dy * n[b * 3 + 1] + dz * n[b * 3 + 2]) / l; w[a]++; w[b]++; });
  for (let i = 0; i < nv; i++) f[i] /= w[i] || 1;
  for (let k = 0; k < 4; k++) { const o = f.slice(); w.fill(1); each((a, b) => { o[a] += f[b]; o[b] += f[a]; w[a]++; w[b]++; }); f = o.map((v, i) => v / w[i]); }
  const q = f.slice().sort(), a = q[Math.floor(nv * .35)], b = q[Math.floor(nv * .95)]; g.setAttribute('aFold', new THREE.BufferAttribute(f.map(v => clamp((v - a) / (b - a), 0, 1)), 1)); return g;
}
class Head {
  constructor(cv) {
    this.cv = cv; this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: true }); this.r.setClearColor(0x0b1827); this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(24, 1, 10, 4000); this.cam.up.set(0, 0, 1);
    this.uCam = { value: new THREE.Vector3() }; this.parts = {}; this.az = 150; this.el = 12; this.dist = 640; this.target = new THREE.Vector3(0, -14, -4); this.contacts = new THREE.Group(); this.marks = new THREE.Group(); this.scene.add(this.contacts, this.marks); this.hidden = new Set(); this.tags = new Map();
    this.state = Object.fromEntries(Object.entries(PARTS).map(([k, v]) => [k, { on: v[3], alpha: v[2] }]));
    new ResizeObserver(() => this.invalidate()).observe(cv.parentElement); this.events();
  }
  geometry(b, at, nv, nf, lift = 0) {
    const M = this.index, pos = new Float32Array(nv * 3), idx = new Uint32Array(nf * 3), np = nv * 3, nt = nf * 3, t0 = at + np * 2;
    for (let c = 0; c < 3; c++) { let q = 0; for (let i = 0; i < nv; i++) { const k = at + c * nv + i; q += (b[k] | (b[np + k] << 8)) << 16 >> 16; pos[i * 3 + c] = q * M.meshScale + M.meshOrigin[c]; } }
    const i32 = k => b[t0 + k] | (b[t0 + nt + k] << 8) | (b[t0 + 2 * nt + k] << 16) | (b[t0 + 3 * nt + k] << 24);
    for (let i = 0, a = 0; i < nf; i++) { a += i32(i); idx[i * 3] = a; idx[i * 3 + 1] = a + i32(nf + i); idx[i * 3 + 2] = a + i32(2 * nf + i); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); if (lift) g.translate(0, 0, -lift); g.computeVertexNormals(); return g;
  }
  shell(id, g, color, order, ownDepth = true) {
    const u = { uColor: { value: new THREE.Color(color) }, uAlpha: { value: 1 }, uCam: this.uCam }, m = o => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: SHELL, uniforms: u, transparent: true, ...o });
    const a = new THREE.Mesh(g, m({ colorWrite: false })), b = new THREE.Mesh(g, m({ depthWrite: false, depthFunc: THREE.LessEqualDepth })); a.renderOrder = order; b.renderOrder = order + 1; const q = new THREE.Group(); q.add(a, b); this.scene.add(q);
    (this.parts[id] ||= { groups: [], us: [] }).groups.push(q); this.parts[id].us.push(u); this.style(id);
  }
  style(id) { const p = this.parts[id], s = this.state[id]; if (!p) return; for (const g of p.groups) g.visible = s.on && s.alpha > .02; for (const u of p.us) u.uAlpha.value = s.alpha; this.invalidate(); }
  async load() {
    const [ix, ly] = await Promise.all(['index.json', 'layers.json'].map(f => fetch(HEAD + f).then(r => r.json()))); this.index = ix; const m = id => once(`${HEAD}${id}.mesh.gz`);
    this.shell('brain', addFolds(this.geometry(await m('brain'), 0, ix.brain.vertices, ix.brain.triangles)), PARTS.brain[1], 20); $('hn-loading').hidden = true;
    for (const [x, y, z, r] of ix.eyes) { const u = { uCenter: { value: new THREE.Vector3(x, y, z) }, uAlpha: { value: 1 }, uCam: this.uCam }, e = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: EYE, uniforms: u, transparent: true })); e.position.set(x, y, z); e.renderOrder = 15; this.scene.add(e); (this.parts.eyes ||= { groups: [], us: [] }).groups.push(e); this.parts.eyes.us.push(u); } this.style('eyes');
    this.shell('scalp', this.geometry(await m('scalp'), 0, ix.scalp.vertices, ix.scalp.triangles), PARTS.scalp[1], 40);
    const deep = await m('deep'), h = ly.regions.find(r => r.name === 'hippocampus'); for (const q of h.parts) this.shell('hippocampus', this.geometry(deep, q.at, q.v, q.t), PARTS.hippocampus[1], 10);
  }
  async need(id) {   // bone and muscles load when first asked for
    if (this.parts[id] || !this.index) return; const ix = this.index;
    if (id === 'skull') { const b = await once(`${HEAD}skull.mesh.gz`); if (!this.parts.skull) this.shell('skull', this.geometry(b, 0, ix.skull.vertices, ix.skull.triangles), PARTS.skull[1], 30); }
    if (id === 'muscles') { const b = await once(`${HEAD}muscles.mesh.gz`); if (this.parts.muscles) return; for (const x of ix.muscles) for (const q of x.parts) this.shell('muscles', this.geometry(b, q.at, q.v, q.t, ix.lift), x.color, 34); this.shell('muscles', this.geometry(b, ix.jaw.at, ix.jaw.v, ix.jaw.t, ix.lift), '#d8ccb0', 33); }
  }
  setContacts(p) {
    this.p = p; this.contacts.clear(); this.items = []; const disc = new THREE.CylinderGeometry(4.6, 5.2, 2.6, 28).rotateX(Math.PI / 2), ball = new THREE.SphereGeometry(1, 20, 14);
    for (const c of p.contacts) {
      if (!c.at) continue; const e = isEEG(c), color = e ? c.bad ? '#6d7a88' : '#24b3ff' : p.groups.find(g => g.id === c.group).color, m = new THREE.Mesh(e ? disc : ball, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: SHELL, uniforms: { uColor: { value: new THREE.Color(color) }, uAlpha: { value: 1 }, uCam: this.uCam } }));
      m.position.set(...c.at); if (e) { const o = new THREE.Vector3(...c.out); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), o); m.position.addScaledVector(o, 1.6); } else m.scale.setScalar(c.kind === 'depth' ? 1.7 : 2.7); this.contacts.add(m); this.items.push({ c, m, base: color });
    }
    // a thin line along each depth electrode and strip
    for (const g of p.groups) if (g.kind !== 'grid') { const q = p.contacts.filter(c => c.group === g.id && c.at).map(c => new THREE.Vector3(...c.at)); if (q.length > 1) { const l = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 40, g.kind === 'depth' ? .55 : 1.1, 8), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: SHELL, uniforms: { uColor: { value: new THREE.Color(g.color).multiplyScalar(.6) }, uAlpha: { value: 1 }, uCam: this.uCam } })); l.userData.group = g.id; this.contacts.add(l); } }
    this.filter(); this.mark();
  }
  filter() { for (const i of this.items) i.m.visible = !this.hidden.has(isEEG(i.c) ? 'eeg' : i.c.group) || S.sites.includes(i.c.id); for (const l of this.contacts.children) if (l.userData.group) l.visible = !this.hidden.has(l.userData.group); this.invalidate(); }
  tag(text, color) {
    const k = text + color; if (this.tags.has(k)) return this.tags.get(k); const c = document.createElement('canvas'), g = c.getContext('2d'); g.font = '600 34px system-ui, "Segoe UI", sans-serif'; c.width = Math.ceil(g.measureText(text).width) + 26; c.height = 50; g.font = '600 34px system-ui, "Segoe UI", sans-serif';
    g.fillStyle = 'rgba(6,14,24,.86)'; g.beginPath(); g.roundRect(1, 1, c.width - 2, 48, 12); g.fill(); g.strokeStyle = color; g.lineWidth = 3; g.stroke(); g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, 13, 27); const t = new THREE.CanvasTexture(c); t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; const o = { t, w: c.width, h: 50 }; this.tags.set(k, o); return o;
  }
  /** The chosen contacts glow in the color of their traces. */
  mark() {
    this.marks.clear(); if (!this.glowTex) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 2, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.22, 'rgba(255,255,255,.5)'); r.addColorStop(.5, 'rgba(255,255,255,.16)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); this.glowTex = new THREE.CanvasTexture(c); }
    for (const i of this.items) {
      const on = S.sites.includes(i.c.id), col = on ? S.colors[i.c.id] : i.base; i.m.material.uniforms.uColor.value.set(col); if (!isEEG(i.c)) i.m.scale.setScalar((i.c.kind === 'depth' ? 1.7 : 2.7) * (on ? 1.5 : 1)); if (!on) continue;
      const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: new THREE.Color(col), blending: THREE.AdditiveBlending, depthTest: false, transparent: true })); g.position.copy(i.m.position); g.scale.setScalar(isEEG(i.c) ? 36 : 22); g.renderOrder = 100;
      const t = this.tag(i.c.id, col), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.t, depthTest: false, transparent: true, sizeAttenuation: false })); s.position.copy(i.m.position); s.center.set(.5, -.75); s.userData.tag = t; s.renderOrder = 110; this.marks.add(g, s);
    }
    this.filter();
  }
  invalidate() { if (this.q) return; this.q = requestAnimationFrame(() => { this.q = 0; this.render(); }); }
  aim() { const a = this.az * Math.PI / 180, e = this.el * Math.PI / 180; this.cam.position.set(Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)).multiplyScalar(this.dist * Math.max(1, 1.15 / this.cam.aspect)).add(this.target); this.cam.lookAt(this.target); this.uCam.value.copy(this.cam.position); }
  render() {
    const w = this.cv.parentElement.clientWidth, h = this.cv.parentElement.clientHeight; if (!w || !h) return; const d = Math.min(2, devicePixelRatio || 1); this.r.setPixelRatio(d); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.aim(); this.cam.updateMatrixWorld();
    const k = 2 * Math.tan(this.cam.fov * Math.PI / 360) / h; for (const s of this.marks.children) if (s.userData.tag) s.scale.set(s.userData.tag.w * .5 * k, s.userData.tag.h * .5 * k, 1); this.spread(w, h); this.r.render(this.scene, this.cam);
  }
  /** Names of neighboring contacts are stacked upward so that none covers another. */
  spread(w, h) {
    const v = new THREE.Vector3(), done = []; const tags = this.marks.children.filter(s => s.userData.tag).map(s => { v.copy(s.position).project(this.cam); return { s, x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, hw: s.userData.tag.w / 4 + 1 }; }).sort((a, b) => b.y - a.y);
    for (const t of tags) { let y = t.y - 31; for (let again = true; again;) { again = false; for (const d of done) if (Math.abs(d.x - t.x) < d.hw + t.hw && Math.abs(d.y - y) < 26) { y = d.y - 26.5; again = true; } } done.push({ ...t, y }); t.s.center.y = .5 - (t.y - y) / 25; }
  }
  pick(x, y) {
    const w = this.cv.clientWidth, h = this.cv.clientHeight, v = new THREE.Vector3(); let best = null; for (const i of this.items || []) { if (!i.m.visible) continue; v.copy(i.m.position); const dep = v.distanceTo(this.cam.position); v.project(this.cam); const d = Math.hypot((v.x + 1) / 2 * w - x, (1 - v.y) / 2 * h - y); if (d < 16) { const s = d + dep * .06; if (!best || s < best.s) best = { s, i }; } } return best && best.i.c;
  }
  events() {
    const cv = this.cv, P = new Map(); let moved = 0, pinch = 0; const xy = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; pinch = 0; });
    cv.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) { const c = this.pick(...xy(e)); cv.style.cursor = c ? 'pointer' : 'grab'; $('hn-hover').innerHTML = c ? describe(c) : ' '; return; }
      const o = P.get(e.pointerId), dx = e.clientX - o[0], dy = e.clientY - o[1]; P.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
      if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.zoom(pinch / d); pinch = d; return; }
      if (e.shiftKey || e.buttons === 2) { const r = new THREE.Vector3().setFromMatrixColumn(this.cam.matrixWorld, 0), u = new THREE.Vector3().setFromMatrixColumn(this.cam.matrixWorld, 1), k = this.dist * .00075; this.target.addScaledVector(r, -dx * k).addScaledVector(u, dy * k); } else { this.az -= dx * .4; this.el = clamp(this.el + dy * .4, -89.9, 89.9); } this.invalidate();
    });
    cv.addEventListener('pointerup', e => { const one = P.size === 1; P.delete(e.pointerId); if (one && moved < 5) { const c = this.pick(...xy(e)); if (c) toggle(c.id); } }); cv.addEventListener('pointercancel', e => P.delete(e.pointerId)); cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(clamp(e.deltaY, -80, 80) * .0016)); }, { passive: false });
    cv.addEventListener('keydown', e => { const k = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[e.key]; if (k) { this.az += k[0]; this.el = clamp(this.el + k[1], -89.9, 89.9); } else if (e.key === '+' || e.key === '=') this.zoom(.88); else if (e.key === '-') this.zoom(1.14); else return; e.preventDefault(); this.invalidate(); });
  }
  zoom(k) { this.dist = clamp(this.dist * k, 170, 1400); this.invalidate(); }
  go(az, el, dist = this.dist, target) {
    const a0 = this.az, e0 = this.el, d0 = this.dist, t0 = this.target.clone(), t1 = target ? new THREE.Vector3(...target) : t0; let da = ((az - a0) % 360 + 540) % 360 - 180; if (reduced) { this.az = az; this.el = el; this.dist = dist; this.target.copy(t1); return this.invalidate(); }
    const s = performance.now(); clearInterval(this.fly); const step = () => { const u = clamp((performance.now() - s) / 550, 0, 1), k = u * u * (3 - 2 * u); this.az = a0 + da * k; this.el = e0 + (el - e0) * k; this.dist = d0 + (dist - d0) * k; this.target.lerpVectors(t0, t1, k); this.invalidate(); if (u < 1) requestAnimationFrame(step); }; step();
  }
}
let head;
const VIEWS = { Left: [180, 4], Right: [0, 4], Front: [90, 4], Back: [-90, 8], Top: [-90, 89.9], Below: [90, -89.9] };

// ------------------------------------------------------------------ choosing
function describe(c) {
  const g = isEEG(c) ? null : S.p.groups.find(q => q.id === c.group), at = c.at ? `MNI ${c.at.map(v => String(Math.round(v)).replace('-', '−')).join(', ')} mm` : 'position not given in the dataset';
  return `<b>${esc(c.id)}</b> ${isEEG(c) ? 'scalp EEG' + (c.id in OLD ? ` (now called ${OLD[c.id]})` : '') : esc(g.name)} · ${c.label ? esc(c.label) + ' · ' : ''}${at}${c.bad ? ' · <span class="hn-warn">poor contact in this session</span>' : ''}${c.ref ? ' · <span class="hn-warn">flat: the contact all the inside contacts were measured against</span>' : ''}`;
}
const OLD = { T3: 'T7', T4: 'T8', T5: 'P7', T6: 'P8' };
function assign() { const c = {}; for (const id of S.sites) if (S.colors?.[id]) c[id] = S.colors[id]; for (const id of S.sites) c[id] ||= SITE_COLORS.find(k => !Object.values(c).includes(k)); S.colors = c; }
function leaveLesson() { if (S.lesson) { S.lesson = null; paintLessons(); } }
function toggle(id) {
  if (S.sites.includes(id)) S.sites = S.sites.filter(s => s !== id); else if (!S.many) S.sites = [id]; else if (S.sites.length >= MAX) return note(`Up to ${MAX} sites at a time. Remove one first.`); else S.sites = [...S.sites, id];
  note(''); leaveLesson(); assign(); refresh();
}
const note = t => { $('hn-note').textContent = t; };
function refresh() { head?.mark(); paintSites(); paintPressed(); draw(); }
function paintPressed() { for (const b of document.querySelectorAll('[data-site]')) { const on = S.sites.includes(b.dataset.site); b.setAttribute('aria-pressed', on); b.style.setProperty('--c', on ? S.colors[b.dataset.site] : ''); } }
function paintSites() {
  $('hn-sites').innerHTML = S.sites.map(id => { const c = contact(id); return `<li><i style="background:${S.colors[id]}"></i><span>${describe(c)}</span><button type="button" data-off="${esc(id)}" aria-label="Remove ${esc(id)}">✕</button></li>`; }).join(''); $('hn-clear').hidden = !S.sites.length;
  const h = []; if (S.sites.some(s => contact(s).ref)) h.push(`${S.sites.find(s => contact(s).ref)} is flat because every contact inside was measured against it: a voltage is always a difference between two places.`);
  if (['sub-13', 'sub-01'].includes(S.p.id) && !S.ref && S.sites.some(s => isEEG(contact(s)))) h.push('In this participant the scalp traces share a large common signal and mains hum. Subtract the reference and remove the hum to see the brain’s part.'); $('hn-hint').textContent = h.join(' '); $('hn-hint').hidden = !h.length;
}
const chip = (c, t = c.id) => `<button type="button" class="hn-chip${c.bad || c.ref ? ' off' : ''}" data-site="${esc(c.id)}" aria-pressed="false" aria-label="${esc(c.id)}" title="${esc(c.id)}${c.bad ? ': poor contact in this session' : c.ref ? ': the reference, flat' : ''}">${esc(t)}</button>`;
function paintPeople() {
  const p = S.p; $('hn-about').innerHTML = ABOUT[p.id] + ` <span class="muted">Participant ${p.eLife} in the 2022 paper${p.boran ? `, subject ${p.boran} in the 2019 paper` : ''}.</span>`;
  const E = p.contacts.filter(isEEG), rows = [['Fp1', 'Fp2'], ['F7', 'F3', 'Fz', 'F4', 'F8'], ['T1', 'T3', 'C3', 'Cz', 'C4', 'T4', 'T2'], ['A1', 'T5', 'P3', 'Pz', 'P4', 'T6', 'A2'], ['O1', 'O2']];
  $('hn-eeg').innerHTML = `<div class="hn-gh"><label><input type="checkbox" data-hide="eeg" ${head.hidden.has('eeg') ? '' : 'checked'}><span class="hn-dot" style="background:#24b3ff"></span><b>Scalp EEG</b> <small>${E.length} contacts</small></label></div><div class="hn-map">${rows.map(r => `<div>${r.map(n => E.find(c => c.id === n)).filter(Boolean).map(c => chip(c)).join('')}</div>`).join('')}</div>`;
  $('hn-in').innerHTML = p.groups.map(g => { const C = p.contacts.filter(c => c.group === g.id); return `<div class="hn-g"><div class="hn-gh"><label><input type="checkbox" data-hide="${g.id}" ${head.hidden.has(g.id) ? '' : 'checked'}><span class="hn-dot" style="background:${g.color}"></span><b>${g.kind === 'grid' ? 'Grid' : esc(g.id.replace(/^m(?=[A-Z])/, ''))}</b> <small>${esc(g.name)}</small></label></div>` + (g.kind === 'grid' ? `<div class="hn-grid" role="group" aria-label="Grid, column A (front) to H (back), row 8 (top) to 1 (bottom)"><span></span>${'ABCDEFGH'.split('').map(l => `<span>${l}</span>`).join('')}${[8, 7, 6, 5, 4, 3, 2, 1].map(r => `<span>${r}</span>` + 'ABCDEFGH'.split('').map(l => chip(contact(`Grid ${l}${r}`), '●').replace('class=', `style="color:${g.color}" class=`)).join('')).join('')}</div><small class="muted">A is nearest the forehead, H the back of the head; row 8 is at the top.</small>` : `<div class="hn-row">${C.map(c => chip(c, c.id.match(/\d+$/)[0])).join('')}</div>`) + '</div>'; }).join('');
  $('hn-trial').innerHTML = p.trials.map(t => `<option value="${t.n}">Trial ${t.n}: ${t.load} letters, ${t.correct ? 'correct' : 'wrong'}, ${t.rt.toFixed(1)} s</option>`).join(''); paintPressed();
}
const ABOUT = {};
function paintLessons() { $('hn-lessons').innerHTML = I.lessons.map((l, i) => `<button type="button" data-lesson="${i}" aria-pressed="${S.lesson === l}"><b>${esc(l.title)}</b><small>${esc(l.short)}</small></button>`).join(''); const l = S.lesson; $('hn-lesson').hidden = !l; if (l) $('hn-lesson').innerHTML = `<h3>${esc(l.title)}</h3>${l.text.map(t => `<p>${t}</p>`).join('')}${l.ask ? `<p class="hn-ask"><b>Try it.</b> ${l.ask}</p>` : ''}`; }
async function setPerson(id, sites) {
  const p = I.participants.find(q => q.id === id) || I.participants[0]; const change = p !== S.p; S.p = p; $('hn-person').value = p.id; if (change) { head.hidden.clear(); S.sites = []; } if (sites) S.sites = sites.filter(s => p.contacts.some(c => c.id === s)).slice(0, MAX); assign(); if (change) { head.setContacts(p); paintPeople(); }
  if (change && !sites) await setTrial(p.trials[0].n);
}
async function setTrial(n) {
  const t = S.p.trials.find(q => q.n === n) || S.p.trials[0], k = ++busy; S.trial = t; $('hn-trial').value = t.n; $('hn-info').innerHTML = `<b>${t.load} letters</b> to remember. Probe ${t.probe ? `“${t.probe}”` : 'letter'} was ${t.match === 'IN' ? 'in' : 'not in'} the set. Answer: <b>${t.correct ? 'correct' : 'wrong'}</b>${6 + t.rt < SEC ? `, ${t.rt.toFixed(2)} s after the probe (▼)` : `, ${t.rt.toFixed(2)} s after the probe (after this recording ends)`}.`;
  T = null; $('hn-wait').hidden = false; try { const [q, a] = await Promise.all([loadTrial(S.p, t.n), S.avg ? loadAverage(S.p) : null]); if (k !== busy) return; T = q; if (a) AV = a; $('hn-wait').hidden = true; refresh(); } catch (e) { if (k === busy) $('hn-wait').textContent = 'The recording could not be loaded. Check the connection and choose the trial again.'; console.error(e); }
}
const flags = () => { for (const [id, k] of [['hn-ref', 'ref'], ['hn-hum', 'hum'], ['hn-same', 'same'], ['hn-over', 'overlay'], ['hn-many', 'many']]) $(id).checked = S[k]; for (const b of document.querySelectorAll('[data-tf]')) b.setAttribute('aria-pressed', (b.dataset.tf === 'avg') === S.avg); };
async function lesson(l) {
  S.lesson = l; Object.assign(S, { ref: false, hum: false, same: true, overlay: false, avg: false }, l.set || {}); S.many = true; S.win = [...l.win]; await setPerson(l.p, l.sites); S.lesson = l; for (const id of ['muscles', 'skull']) part(id, (l.show || []).includes(id)); head.go(l.view[0], l.view[1], l.view[2] || 640, [0, -14, -4]); paintLessons(); flags(); await setTrial(l.trial);
}
async function part(id, on) { const s = head.state[id]; s.on = on; const b = document.querySelector(`[data-part="${id}"]`); if (b) b.setAttribute('aria-pressed', on); if (on) await head.need(id); head.style(id); }
function address() { const q = new URLSearchParams(); q.set('p', S.p.id); q.set('trial', S.trial.n); q.set('from', S.win[0]); q.set('to', S.win[1]); q.set('sites', S.sites.join(',')); for (const k of ['ref', 'hum', 'avg', 'overlay']) if (S[k]) q.set(k, 1); if (!S.same) q.set('same', 0); return location.origin + location.pathname + '?' + q; }

async function start() {
  try { I = await (await fetch(DATA + 'index.json')).json(); } catch { $('hn-loading').textContent = 'The recordings could not be loaded.'; return; }
  for (const p of I.participants) ABOUT[p.id] = p.about || ''; try { head = new Head($('hn-canvas')); } catch { $('hn-loading').textContent = 'This browser cannot draw in 3D. Choose contacts from the lists; everything else works.'; head = new Proxy({ hidden: new Set(), state: Object.fromEntries(Object.keys(PARTS).map(k => [k, {}])) }, { get: (o, k) => k in o ? o[k] : async () => {} }); }
  $('hn-person').innerHTML = I.participants.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
  $('hn-parts').innerHTML = Object.entries(PARTS).map(([k, v]) => `<div class="hn-part"><button type="button" data-part="${k}" aria-pressed="${v[3]}">${v[0]}</button><input type="range" min="5" max="100" value="${v[2] * 100}" data-alpha="${k}" aria-label="${v[0]} opacity"></div>`).join(''); $('hn-views').innerHTML = Object.keys(VIEWS).map(v => `<button type="button" data-view="${v}">${v}</button>`).join('');
  document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.site) toggle(d.site); else if (d.off) toggle(d.off); else if (d.lesson) lesson(I.lessons[+d.lesson]); else if (d.view) head.go(...VIEWS[d.view]); else if (d.part) part(d.part, b.getAttribute('aria-pressed') !== 'true'); else if (d.win) setWin(...d.win.split(',').map(Number)); else if (d.tf) { S.avg = d.tf === 'avg'; flags(); (S.avg ? loadAverage(S.p).then(a => { AV = a; }) : Promise.resolve()).then(draw); } });
  document.addEventListener('input', e => { const k = e.target.dataset?.alpha; if (k) { head.state[k].alpha = +e.target.value / 100; if (!head.state[k].on) part(k, true); else head.style(k); } });
  document.addEventListener('change', e => { const k = e.target.dataset?.hide; if (k) { e.target.checked ? head.hidden.delete(k) : head.hidden.add(k); head.filter(); } });
  $('hn-person').addEventListener('change', async e => { leaveLesson(); S.win = [0, SEC]; const p = I.participants.find(q => q.id === e.target.value); await setPerson(p.id, p.start.sites); if (p.start.view) head.go(...p.start.view); await setTrial(p.start.trial); });
  $('hn-trial').addEventListener('change', e => { leaveLesson(); setTrial(+e.target.value); }); $('hn-clear').addEventListener('click', () => { S.sites = []; leaveLesson(); assign(); refresh(); });
  for (const [id, k] of [['hn-ref', 'ref'], ['hn-hum', 'hum'], ['hn-same', 'same'], ['hn-over', 'overlay'], ['hn-many', 'many']]) $(id).addEventListener('change', e => { S[k] = e.target.checked; if (k === 'many' && !S.many && S.sites.length > 1) { S.sites = S.sites.slice(-1); assign(); } refresh(); });
  $('hn-link').addEventListener('click', async () => { try { await navigator.clipboard.writeText(address()); note('Link copied: it opens these sites, this trial and this stretch of time.'); } catch { note(address()); } });
  for (const id of ['hn-traces', 'hn-tf']) $(id).addEventListener('pointermove', e => { const w = $(id).clientWidth, x = e.offsetX; cursor = x < LEFT || x > w - RIGHT ? null : { t: S.win[0] + (x - LEFT) / (w - LEFT - RIGHT) * (S.win[1] - S.win[0]) }; readout(); });
  $('hn-fft').addEventListener('pointermove', e => { const q = layout.ff; if (!q) return; const u = (e.offsetX - LEFT) / (q.w - LEFT - RIGHT); cursor = u < 0 || u > 1 ? null : { f: q.lo * (q.hi / q.lo) ** u }; readout(); }); for (const id of ['hn-traces', 'hn-tf', 'hn-fft']) $(id).addEventListener('pointerleave', () => { cursor = null; readout(); });
  timelineEvents(); new ResizeObserver(() => { if (S.p) draw(); }).observe($('hn-plots').parentElement); paintLessons();
  const q = new URLSearchParams(location.search), L = I.lessons.find(l => l.id === q.get('m')); head.load().catch(e => { console.error(e); $('hn-loading').textContent = 'The head could not be loaded.'; });
  if (q.get('p')) { S.win = [clamp(+q.get('from') || 0, 0, SEC - .2), clamp(+q.get('to') || SEC, .2, SEC)]; for (const k of ['ref', 'hum', 'avg', 'overlay']) S[k] = q.get(k) === '1'; S.same = q.get('same') !== '0'; const p = I.participants.find(x => x.id === q.get('p')) || I.participants[0]; await setPerson(p.id, (q.get('sites') || p.start.sites.join(',')).split(',')); if (p.start.view) head.go(...p.start.view); flags(); await setTrial(+q.get('trial') || p.start.trial); }
  else await lesson(L || I.lessons[0]);
}
start();
