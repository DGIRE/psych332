// Shared helpers for the interactive lessons: small SVG charts, random numbers, spectra,
// statistics and course brain maps. Everything runs in the browser.
// SPDX-License-Identifier: MIT
import { drawMap, gradientCSS } from '../assets/js/brainmap.js';
import { ranks, pearson, corrP } from '../assets/js/data.js';
export { ranks, pearson, corrP };

// ---------- DOM and SVG ----------
export const NS = 'http://www.w3.org/2000/svg';
export const $ = id => document.getElementById(id);
export const el = (t, a = {}) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); return n; };
export const txt = (x, y, s, o = {}) => { const n = el('text', Object.assign({ x, y, fill: o.fill || '#9fb8ce', 'font-size': o.size || 12, 'text-anchor': o.anchor || 'start', 'font-family': 'Inter,sans-serif', 'font-weight': o.weight || 400 }, o.extra || {})); n.textContent = s; return n; };
export const clear = s => { while (s.firstChild) s.removeChild(s.firstChild); return s; };
export const AX = 'rgba(160,190,220,.35)';
export const fin = v => v != null && Number.isFinite(v);
export const f2 = (v, d = 2) => fin(v) ? (v < 0 ? '−' : '') + Math.abs(v).toFixed(d) : '—';
export const fp = p => !fin(p) ? '—' : p < 0.001 ? '< 0.001' : p.toFixed(3);
export const COL = { blue: '#4e9ad8', orange: '#e2793f', yellow: '#ffd47a', green: '#9ae08a', sky: '#6fc3ff', pink: '#f0a0c8', text: '#cfe2f3', muted: '#9fb8ce' };

/** Axes with ticks. Returns scale functions. opt: x0,x1,y0,y1 (data), L,R,T,B,W,H (px), xlab, ylab, xt, yt (tick arrays), fx, fy (formatters). */
export function axes(svg, o) {
  const { x0, x1, y0, y1, L = 54, R = 14, T = 16, B = 44, W = 700, H = 300 } = o;
  const xs = x => L + (x - x0) / (x1 - x0) * (W - L - R), ys = y => T + (y1 - y) / (y1 - y0) * (H - T - B);
  svg.appendChild(el('line', { x1: L, y1: H - B, x2: W - R, y2: H - B, stroke: AX })); svg.appendChild(el('line', { x1: L, y1: T, x2: L, y2: H - B, stroke: AX }));
  for (const v of o.xt || []) svg.appendChild(txt(xs(v), H - B + 15, (o.fx || String)(v), { anchor: 'middle', size: 10.5 }));
  for (const v of o.yt || []) svg.appendChild(txt(L - 6, ys(v) + 4, (o.fy || String)(v), { anchor: 'end', size: 10.5 }));
  if (o.xlab) svg.appendChild(txt((L + W - R) / 2, H - 8, o.xlab, { anchor: 'middle', size: 11.5 }));
  if (o.ylab) svg.appendChild(txt(14, (T + H - B) / 2, o.ylab, { anchor: 'middle', size: 11.5, extra: { transform: `rotate(-90 14 ${(T + H - B) / 2})` } }));
  if (o.zero && y0 < 0 && y1 > 0) svg.appendChild(el('line', { x1: L, y1: ys(0), x2: W - R, y2: ys(0), stroke: AX, 'stroke-dasharray': '4 4' }));
  return { xs, ys, L, R, T, B, W, H };
}
export function path(svg, xs, ys, X, Y, stroke, w = 1.5, extra = {}) {
  let d = ''; for (let i = 0; i < X.length; i++) if (fin(X[i]) && fin(Y[i])) d += (d ? 'L' : 'M') + xs(X[i]).toFixed(1) + ' ' + ys(Y[i]).toFixed(1);
  svg.appendChild(el('path', Object.assign({ d, fill: 'none', stroke, 'stroke-width': w }, extra)));
}
export function legend(svg, x, y, items) { items.forEach(([lab, c, kind], i) => { if (kind === 'dot') svg.appendChild(el('circle', { cx: x + 8, cy: y + i * 18 - 4, r: 4.5, fill: c })); else svg.appendChild(el('line', { x1: x, y1: y + i * 18 - 4, x2: x + 18, y2: y + i * 18 - 4, stroke: c, 'stroke-width': 2.5 })); svg.appendChild(txt(x + 24, y + i * 18, lab, { size: 11, fill: COL.text })); }); }
/** Histogram of values with an optional observed line. */
export function hist(svg, vals, o) {
  const { lo, hi, nb = 30, color = COL.blue, obs = null, W = 340, H = 260, L = 40, R = 12, T = 26, B = 42 } = o;
  const a = axes(svg, { x0: lo, x1: hi, y0: 0, y1: 1, L, R, T, B, W, H, xt: o.xt || [lo, (lo + hi) / 2, hi], fx: o.fx, xlab: o.xlab });
  const cnt = new Array(nb).fill(0); vals.forEach(v => { if (fin(v)) cnt[Math.max(0, Math.min(nb - 1, Math.floor((v - lo) / (hi - lo) * nb)))]++; });
  const mx = Math.max(...cnt, 1), bw = (W - L - R) / nb;
  cnt.forEach((c, i) => svg.appendChild(el('rect', { x: L + i * bw, y: a.ys(c / mx), width: Math.max(bw - 1, 0.5), height: H - B - a.ys(c / mx), fill: color, opacity: 0.8 })));
  if (fin(obs)) svg.appendChild(el('line', { x1: a.xs(obs), y1: T, x2: a.xs(obs), y2: H - B, stroke: COL.yellow, 'stroke-width': 2.2 }));
  if (o.title) svg.appendChild(txt(L, 14, o.title, { size: 11, fill: COL.text }));
  return a;
}

// ---------- random numbers ----------
export function rng(seed = 332) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const randn = r => { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
export function shuffled(a, r) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

// ---------- signals ----------
export function fft(re, im, inv = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) { const ang = 2 * Math.PI / len * (inv ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang), h = len >> 1;
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let j = 0; j < h; j++) { const a = i + j, b = a + h, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; const nc = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nc; } } }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
export const nextPow2 = n => { let p = 1; while (p < n) p <<= 1; return p; };
/** Welch power spectrum (Hann windows, 50% overlap). */
export function welch(x, fs, winSec = 2) {
  const w = Math.min(nextPow2(Math.round(winSec * fs)), nextPow2(x.length) >> 1 || 2), han = Float64Array.from({ length: w }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (w - 1)));
  let hs = 0; for (const h of han) hs += h * h;
  const P = new Float64Array(w / 2 + 1), re = new Float64Array(w), im = new Float64Array(w); let n = 0;
  for (let s = 0; s + w <= x.length; s += w >> 1) { let m = 0; for (let i = 0; i < w; i++) m += x[s + i]; m /= w; for (let i = 0; i < w; i++) { re[i] = (x[s + i] - m) * han[i]; im[i] = 0; } fft(re, im); for (let k = 0; k <= w / 2; k++) P[k] += (re[k] ** 2 + im[k] ** 2) / hs / fs; n++; }
  for (let k = 0; k <= w / 2; k++) P[k] /= Math.max(n, 1);
  return { f: Array.from(P, (_, k) => k * fs / w), P };
}
/** Random-phase noise with amplitude spectrum ampFn(f), unit SD. */
export function shapedNoise(n, fs, ampFn, r) {
  const NP = nextPow2(n), re = new Float64Array(NP), im = new Float64Array(NP);
  for (let k = 1; k < NP / 2; k++) { const a = ampFn(k * fs / NP); if (!(a > 0)) continue; const ph = 2 * Math.PI * r(), g = a * Math.sqrt(-2 * Math.log(r() || 1e-12)); re[k] = g * Math.cos(ph); im[k] = g * Math.sin(ph); re[NP - k] = re[k]; im[NP - k] = -im[k]; }
  fft(re, im, true); const out = new Float64Array(n); for (let i = 0; i < n; i++) out[i] = re[i];
  const m = out.reduce((a, b) => a + b, 0) / n; let s = 0; for (const v of out) s += (v - m) ** 2; s = Math.sqrt(s / n) || 1; for (let i = 0; i < n; i++) out[i] = (out[i] - m) / s; return out;
}
/** Zero-phase band filter by FFT mask; returns { re (filtered), env (Hilbert envelope) }. */
export function bandEnvelope(x, fs, f1, f2) {
  const NP = nextPow2(x.length), re = new Float64Array(NP), im = new Float64Array(NP); for (let i = 0; i < x.length; i++) re[i] = x[i];
  fft(re, im); for (let k = 0; k < NP; k++) { const f = k * fs / NP; const keep = k > 0 && k < NP / 2 && f >= f1 && f <= f2; re[k] = keep ? 2 * re[k] : 0; im[k] = keep ? 2 * im[k] : 0; }
  fft(re, im, true); const env = new Float64Array(x.length), filt = new Float64Array(x.length); for (let i = 0; i < x.length; i++) { filt[i] = re[i]; env[i] = Math.hypot(re[i], im[i]); } return { filt, env };
}

// ---------- statistics ----------
export const mean = a => { let s = 0, n = 0; for (const v of a) if (fin(v)) { s += v; n++; } return n ? s / n : NaN; };
export const sd = a => { const m = mean(a); let s = 0, n = 0; for (const v of a) if (fin(v)) { s += (v - m) ** 2; n++; } return Math.sqrt(s / Math.max(1, n - 1)); };
export const spearman = (x, y) => pearson(ranks(x), ranks(y));
export function quantile(a, q) { const s = a.filter(fin).sort((x, y) => x - y); return s.length ? s[Math.floor(q * (s.length - 1))] : NaN; }
export function pFromNull(stat, nulls) { const ok = nulls.filter(fin); return (1 + ok.filter(v => Math.abs(v) >= Math.abs(stat) - 1e-12).length) / (ok.length + 1); }
/** Benjamini–Hochberg adjusted p-values. */
export function bh(ps) { const n = ps.length, o = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]), q = new Array(n); let m = 1; for (let k = n - 1; k >= 0; k--) { m = Math.min(m, o[k][0] * n / (k + 1)); q[o[k][1]] = m; } return q; }
const erf = x => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
export const normCdf = z => 0.5 * (1 + erf(z / Math.SQRT2));
function gammaP(a, x) { if (x <= 0) return 0; if (x < a + 1) { let s = 1 / a, t = s; for (let n = 1; n < 300; n++) { t *= x / (a + n); s += t; if (t < s * 1e-12) break; } return s * Math.exp(-x + a * Math.log(x) - lgam(a)); } let b = x + 1 - a, c = 1e300, d = 1 / b, h = d; for (let i = 1; i < 300; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-12) break; } return 1 - Math.exp(-x + a * Math.log(x) - lgam(a)) * h; }
function lgam(z) { const g = 7, p = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]; if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgam(1 - z); z -= 1; let x = p[0]; for (let i = 1; i < g + 2; i++) x += p[i] / (z + i); const t = z + g + 0.5; return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x); }
export const chi2P = (x, df) => 1 - gammaP(df / 2, x / 2);
/** Wilcoxon signed-rank test, normal approximation with tie correction. Returns { W, z, p }. */
export function wilcoxon(d) {
  const nz = d.filter(v => fin(v) && v !== 0), n = nz.length; if (n < 3) return { W: NaN, z: NaN, p: NaN };
  const r = ranks(nz.map(Math.abs)); let Wp = 0; nz.forEach((v, i) => { if (v > 0) Wp += r[i]; });
  const mu = n * (n + 1) / 4, s = Math.sqrt(n * (n + 1) * (2 * n + 1) / 24), z = (Wp - mu) / s; return { W: Wp, z, p: 2 * (1 - normCdf(Math.abs(z))) };
}
/** Friedman test on rows = participants, columns = conditions. */
export function friedman(M) { const n = M.length, k = M[0].length; const R = new Array(k).fill(0); for (const row of M) ranks(row).forEach((v, j) => R[j] += v); const Q = 12 / (n * k * (k + 1)) * R.reduce((s, v) => s + v * v, 0) - 3 * n * (k + 1); return { Q, df: k - 1, p: chi2P(Q, k - 1), meanRanks: R.map(v => v / n) }; }

// ---------- course brain maps ----------
const tip = (() => { const t = document.createElement('div'); t.className = 'maptip'; document.body.appendChild(t); return t; })();
export function mapPanel(boxId) {
  const box = $(boxId); box.innerHTML = '<canvas role="img"></canvas><div class="maplegend"><span class="lo"></span><span class="bar"></span><span class="hi"></span><span class="unit"></span></div>';
  return { box, canvas: box.querySelector('canvas') };
}
let OFF = null;
/** Draw a 60-region map. opt: scale, vmin, vmax, seed, ring (region outlined), unit, names, onClick, fmt. */
export async function paint(panel, values, o = {}) {
  const scale = o.scale || 'diverging', fmt = o.fmt || (v => Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2)), names = o.names || [];
  const vals = values.map(v => fin(v) ? v : null);
  const r = await drawMap(panel.canvas, vals, { scale, vmin: o.vmin, vmax: o.vmax, seed: o.seed ?? null, marked: o.marked,
    onHover: (k, ev) => { if (k == null) { tip.style.display = 'none'; return; } const v = values[k]; tip.textContent = `${names[k] || 'region ' + k}: ${k === o.seed ? 'seed' : fin(v) ? fmt(v) + (o.unit ? ' ' + o.unit : '') : 'no data'}`; tip.style.display = 'block'; tip.style.left = (ev.clientX + 14) + 'px'; tip.style.top = (ev.clientY + 10) + 'px'; },
    onClick: o.onClick });
  if (o.ring != null) {
    if (!OFF) { OFF = document.createElement('canvas'); OFF.getContext('2d', { willReadFrequently: true }); }
    await drawMap(OFF, vals, { scale, vmin: r.vmin, vmax: r.vmax, marked: new Set([].concat(o.ring)) });
    const a = panel.canvas.getContext('2d'), A = a.getImageData(0, 0, panel.canvas.width, panel.canvas.height), Bd = OFF.getContext('2d').getImageData(0, 0, OFF.width, OFF.height).data;
    for (let j = 0; j < A.data.length; j += 4) if (Bd[j] === 0 && Bd[j + 1] === 0 && Bd[j + 2] === 0 && A.data[j] + A.data[j + 1] + A.data[j + 2] > 0) { A.data[j] = A.data[j + 1] = A.data[j + 2] = 0; }
    a.putImageData(A, 0, 0);
  }
  panel.box.querySelector('.lo').textContent = fmt(r.vmin); panel.box.querySelector('.hi').textContent = fmt(r.vmax);
  panel.box.querySelector('.bar').style.background = gradientCSS(r.scale || scale);
  panel.box.querySelector('.unit').textContent = (o.unit || '') + (o.seed != null ? ' · violet: seed' : '') + ' · gray: no data';
  panel.canvas.setAttribute('aria-label', o.label || 'Brain map');
  return r;
}
/** Fill a <select> with options; exclude: names kept out (quiz items). */
export function fillSelect(id, names, def, exclude = []) { const ex = new Set(exclude); $(id).innerHTML = names.filter(n => !ex.has(n)).map(n => `<option>${n}</option>`).join(''); if (def) $(id).value = def; }
/** Mark the page ready (used by tests). */
export const ready = () => { document.body.dataset.ready = '1'; };
export function fail(e) { console.error(e); const n = document.createElement('p'); n.className = 'callout warn'; n.textContent = 'Could not load the course data: ' + e.message; document.querySelector('.hero').after(n); }
/** Map values as numbers, with null as NaN. */
export const num = a => a.map(x => x == null ? NaN : +x);
/** "= 0.012" or "< 0.001", for writing "p ${pq(p)}". */
export const pq = p => !fin(p) ? '= —' : p < 0.001 ? '< 0.001' : '= ' + p.toFixed(3);
/** Eigen-decomposition of a symmetric matrix (array of rows), Jacobi rotations. Returns { vals, vecs } sorted by value, vecs[k] = k-th eigenvector. */
export function eigSym(A0) {
  const n = A0.length, a = A0.map(r => Float64Array.from(r)), V = Array.from({ length: n }, (_, i) => { const r = new Float64Array(n); r[i] = 1; return r; });
  for (let sweep = 0; sweep < 80; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j]; if (off < 1e-20) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-15) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = V[k][p], y = V[k][q]; V[k][p] = c * x - s * y; V[k][q] = s * x + c * y; }
    }
  }
  const order = a.map((r, i) => [r[i], i]).sort((x, y) => y[0] - x[0]);
  return { vals: order.map(o => o[0]), vecs: order.map(o => Float64Array.from(V, row => row[o[1]])) };
}
/** PCA of rows (observations) by columns (variables), each column z-scored. Returns { scores[k][row], loadings[k][col], frac[k] }. */
export function pcaRows(X, nComp = 3) {
  const n = X.length, p = X[0].length, Z = X.map(r => r.slice());
  for (let j = 0; j < p; j++) { let m = 0; for (let i = 0; i < n; i++) m += Z[i][j]; m /= n; let s = 0; for (let i = 0; i < n; i++) s += (Z[i][j] - m) ** 2; s = Math.sqrt(s / n) || 1; for (let i = 0; i < n; i++) Z[i][j] = (Z[i][j] - m) / s; }
  const C = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => { let s = 0; for (let i = 0; i < n; i++) s += Z[i][a] * Z[i][b]; return s / n; }));
  const { vals, vecs } = eigSym(C), tot = vals.reduce((s, v) => s + Math.max(0, v), 0);
  const scores = vecs.slice(0, nComp).map(v => Z.map(r => r.reduce((s, x, j) => s + x * v[j], 0)));
  return { scores, loadings: vecs.slice(0, nComp).map(v => Array.from(v)), frac: vals.slice(0, nComp).map(v => v / tot), Z };
}
/** Average/complete/single-linkage hierarchical clustering on a distance matrix; returns labels (0..k-1) for k clusters and the merge list. */
export function hclust(Dm, k, linkage = 'average') {
  const n = Dm.length; let clusters = Array.from({ length: n }, (_, i) => [i]); const merges = [];
  const dist = (A, B) => { let best = linkage === 'single' ? Infinity : linkage === 'complete' ? -Infinity : 0; for (const i of A) for (const j of B) { const d = Dm[i][j]; if (linkage === 'single') best = Math.min(best, d); else if (linkage === 'complete') best = Math.max(best, d); else best += d; } return linkage === 'average' ? best / (A.length * B.length) : best; };
  while (clusters.length > 1) {
    let bi = 0, bj = 1, bd = Infinity;
    for (let i = 0; i < clusters.length; i++) for (let j = i + 1; j < clusters.length; j++) { const d = dist(clusters[i], clusters[j]); if (d < bd) { bd = d; bi = i; bj = j; } }
    merges.push({ a: clusters[bi], b: clusters[bj], h: bd }); clusters[bi] = clusters[bi].concat(clusters[bj]); clusters.splice(bj, 1);
    if (clusters.length === k) { var cut = clusters.map(c => c.slice()); }
  }
  const labels = new Array(n).fill(0); (cut || [Array.from({ length: n }, (_, i) => i)]).sort((x, y) => y.length - x.length).forEach((c, ci) => c.forEach(i => labels[i] = ci));
  return { labels, merges };
}
/** OLS residuals of y on an intercept plus columns. */
export function residualize(y, cols) {
  const n = y.length, k = cols.length + 1, X = y.map((_, i) => [1, ...cols.map(c => c[i])]);
  const A = Array.from({ length: k }, (_, a) => Array.from({ length: k + 1 }, (_, b) => b < k ? X.reduce((s, r) => s + r[a] * r[b], 0) : X.reduce((s, r, i) => s + r[a] * y[i], 0)));
  for (let c = 0; c < k; c++) { let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; for (let r = 0; r < k; r++) if (r !== c && Math.abs(A[c][c]) > 1e-12) { const f = A[r][c] / A[c][c]; for (let q = c; q <= k; q++) A[r][q] -= f * A[c][q]; } }
  const beta = A.map((r, i) => Math.abs(r[i]) < 1e-12 ? 0 : r[k] / r[i]);
  return y.map((v, i) => v - X[i].reduce((s, x, j) => s + x * beta[j], 0));
}
/** Ward clustering of row vectors (Lance–Williams on squared Euclidean distances); returns labels 0..k-1, largest cluster first. */
export function ward(X, k) {
  const n = X.length, d = Array.from({ length: n }, (_, i) => Float64Array.from({ length: n }, (_, j) => X[i].reduce((s, v, c) => s + (v - X[j][c]) ** 2, 0)));
  const size = new Array(n).fill(1), active = new Set([...Array(n).keys()]), members = Array.from({ length: n }, (_, i) => [i]);
  while (active.size > k) {
    let bi = -1, bj = -1, bd = Infinity; const act = [...active];
    for (let a = 0; a < act.length; a++) for (let b = a + 1; b < act.length; b++) if (d[act[a]][act[b]] < bd) { bd = d[act[a]][act[b]]; bi = act[a]; bj = act[b]; }
    for (const m of active) if (m !== bi && m !== bj) { const si = size[bi], sj = size[bj], sm = size[m]; d[bi][m] = d[m][bi] = ((si + sm) * d[bi][m] + (sj + sm) * d[bj][m] - sm * bd) / (si + sj + sm); }
    size[bi] += size[bj]; members[bi] = members[bi].concat(members[bj]); active.delete(bj);
  }
  const labels = new Array(n).fill(0); [...active].map(a => members[a]).sort((x, y) => y.length - x.length).forEach((c, ci) => c.forEach(i => labels[i] = ci));
  return labels;
}
