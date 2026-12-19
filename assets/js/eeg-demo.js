// EEG demo data analysis: runs the steps of Baseline_vs_Experiment_EEG.ipynb in the browser
// on values precomputed with the same MNE code (data/eeg-demo/eeg_demo.json).
/* global Plotly */

const $ = (id) => document.getElementById(id);
const FONT = { color: '#dbe7f3' };
const BG = { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: FONT };
const GRID = 'rgba(255,255,255,0.12)';
const COL = { test2: '#9fb8ce', test3: '#f2c14e' };
const CFG = { displaylogo: false, responsive: true };
const NO_REJECT = 510; // slider value meaning "no rejection"
// matplotlib RdBu_r
const RDBU_R = [[0, '#053061'], [0.125, '#2166ac'], [0.25, '#4393c3'], [0.375, '#92c5de'], [0.5, '#f7f7f7'],
  [0.625, '#f4a582'], [0.75, '#d6604d'], [0.875, '#b2182b'], [1, '#67001f']];
const ALIAS = { F11: 'F9', F12: 'F10', FT11: 'FT9', FT12: 'FT10' };
const EDGE = ['F11', 'F12', 'FT11', 'FT12', 'F7', 'F8', 'T8', 'P7', 'P8'];
const MID = ['Fz', 'FCz', 'Cz', 'CPz', 'Pz'];

function bytes(b64) {
  const s = atob(b64); const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u.buffer;
}
const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const sgn = (v, d = 1) => (Number.isFinite(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d) : '–');

let D, NCH, NB, NF, FREQS, REC = {}, TOPO;

function decode(json) {
  D = json; NCH = D.channels.length; NB = D.bands.length; NF = D.freqs.n;
  FREQS = Array.from({ length: NF }, (_, i) => D.freqs.start + i * D.freqs.step);
  const [lo, hi] = D.log_range; const k = (hi - lo) / 65535;
  const unq = (u16) => Float64Array.from(u16, (q) => 10 ** (lo + q * k));
  for (const [name, r] of Object.entries(D.recordings)) {
    REC[name] = {
      label: r.label, n: r.n_windows, ptp: r.ptp_max, worst: r.ptp_worst,
      bp: unq(new Uint16Array(bytes(r.band_power_q))), // windows x channels x bands
      spec: unq(new Uint16Array(bytes(r.spec_mean_q))), // windows x freqs (channel mean)
      chanSpec: r.spec_channels_default, // channels x freqs at the default threshold
    };
  }
  const t = D.topomap;
  TOPO = { res: t.res, ext: t.extent, pix: new Uint16Array(bytes(t.pixels)), w: new Int16Array(bytes(t.weights_q)), scale: t.weight_scale,
    outlines: t.outlines, sensors: t.sensors, clip: t.clip };
}

const keepMask = (name, thr) => REC[name].ptp.map((p) => thr >= NO_REJECT || p <= thr);

// band power per channel (channels x bands), mean over kept windows
function bandPower(name, keep) {
  const r = REC[name]; const out = Array.from({ length: NCH }, () => new Float64Array(NB)); let n = 0;
  for (let w = 0; w < r.n; w++) {
    if (!keep[w]) continue; n++;
    const base = w * NCH * NB;
    for (let c = 0; c < NCH; c++) for (let b = 0; b < NB; b++) out[c][b] += r.bp[base + c * NB + b];
  }
  for (const row of out) for (let b = 0; b < NB; b++) row[b] = n ? row[b] / n : NaN;
  return out;
}
function meanSpec(name, keep) {
  const r = REC[name]; const out = new Float64Array(NF); let n = 0;
  for (let w = 0; w < r.n; w++) { if (!keep[w]) continue; n++; for (let f = 0; f < NF; f++) out[f] += r.spec[w * NF + f]; }
  return Array.from(out, (v) => (n ? v / n : NaN));
}
const meanOver = (pw, idx, b) => idx.reduce((s, c) => s + pw[c][b], 0) / idx.length;
const pct = (a, b) => 100 * (b - a) / a;

/* ---------- Step 1: traces ---------- */
function drawTrace(stage) {
  const T = D.trace; const n = Math.round((T.t1 - T.t0) * T.fs);
  const arr = new Int16Array(bytes(T.stages[stage]));
  const t = Array.from({ length: n }, (_, i) => T.t0 + i / T.fs);
  const GAP = 200; const traces = [];
  T.channels.forEach((ch, i) => {
    const off = -i * GAP; const excluded = !D.channels.includes(ch);
    const missing = arr[i * n] === T.missing;
    const y = missing ? [] : Array.from(arr.subarray(i * n, (i + 1) * n), (q) => q * T.scale + off);
    traces.push({ x: missing ? [] : t, y, type: 'scattergl', mode: 'lines', name: ch, hoverinfo: 'skip', showlegend: false,
      line: { width: 1, color: excluded ? 'rgba(170,180,190,0.55)' : '#cfe0f0' } });
  });
  const shapes = []; const ann = [];
  for (const w of T.windows) {
    if (w.kept) continue;
    shapes.push({ type: 'rect', xref: 'x', yref: 'paper', x0: w.start, x1: w.start + D.window_sec, y0: 0, y1: 1, fillcolor: 'rgba(255,90,70,0.13)', line: { width: 0 }, layer: 'below' });
    ann.push({ x: w.start + D.window_sec / 2, yref: 'paper', y: 1.0, yanchor: 'bottom', showarrow: false, text: `dropped: ${w.worst} ${Math.round(w.ptp_max)} µV`, font: { size: 10, color: '#ff8a7a' } });
  }
  const labels = T.channels.map((ch) => (D.channels.includes(ch) ? ch : `${ch} (left out)`));
  if (stage === 'reref') T.channels.forEach((ch, i) => { if (!D.channels.includes(ch)) labels[i] = `${ch} (removed)`; });
  Plotly.react('trace', traces, { ...BG, height: 480, margin: { l: 105, r: 10, t: 28, b: 45 }, shapes, annotations: ann,
    xaxis: { title: 'time in the experiment recording (s)', gridcolor: GRID, range: [T.t0, T.t1] },
    yaxis: { tickvals: T.channels.map((_, i) => -i * GAP), ticktext: labels, range: [-(T.channels.length - 0.4) * GAP, 0.6 * GAP], gridcolor: GRID, zeroline: false, fixedrange: true } }, CFG);
}

/* ---------- Step 2: rejection ---------- */
function drawPtp(thr) {
  const traces = Object.entries(REC).map(([name, r]) => ({ x: r.ptp.map((_, i) => i * D.window_sec), y: r.ptp, type: 'scattergl', mode: 'markers', name: r.label,
    marker: { size: 4, color: COL[name] }, hovertemplate: `${r.label}<br>%{x} s: %{y:.0f} µV<extra></extra>` }));
  const shapes = thr < NO_REJECT ? [{ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: thr, y1: thr, line: { color: '#ff8a7a', dash: 'dash', width: 1.5 } }] : [];
  Plotly.react('ptp', traces, { ...BG, height: 300, margin: { l: 60, r: 10, t: 10, b: 45 }, shapes, legend: { orientation: 'h', y: 1.12 },
    xaxis: { title: 'window start (s)', gridcolor: GRID }, yaxis: { title: 'max peak to peak (µV)', type: 'log', gridcolor: GRID } }, CFG);
}
function drawWorst(keeps) {
  const traces = Object.entries(REC).map(([name, r]) => {
    const counts = new Array(NCH).fill(0);
    r.worst.forEach((c, w) => { if (!keeps[name][w]) counts[c]++; });
    return { x: D.channels, y: counts, type: 'bar', name: r.label, marker: { color: COL[name] } };
  });
  Plotly.react('worst', traces, { ...BG, height: 300, barmode: 'group', margin: { l: 50, r: 10, t: 10, b: 60 }, legend: { orientation: 'h', y: 1.12 },
    xaxis: { tickangle: -60, tickfont: { size: 10 } }, yaxis: { title: 'dropped windows', gridcolor: GRID, rangemode: 'tozero' } }, CFG);
}

/* ---------- Step 3: spectrum ---------- */
function drawSpec(keeps) {
  const sel = $('chSel').value; const traces = [];
  for (const [name, r] of Object.entries(REC)) {
    const y = sel === 'all' ? meanSpec(name, keeps[name]) : r.chanSpec[+sel];
    traces.push({ x: FREQS, y, type: 'scatter', mode: 'lines', name: `${r.label} (${name})`, line: { color: COL[name], width: 2 },
      hovertemplate: `${r.label}<br>%{x} Hz: %{y:.3g} µV²/Hz<extra></extra>` });
  }
  const shapes = D.bands.map(([, lo]) => ({ type: 'line', xref: 'x', yref: 'paper', x0: lo, x1: lo, y0: 0, y1: 1, line: { color: 'rgba(255,255,255,0.25)', dash: 'dot', width: 1 } }));
  const ann = D.bands.map(([b, lo, hi]) => ({ x: (lo + hi) / 2, yref: 'paper', y: 1, yanchor: 'bottom', showarrow: false, text: b, font: { size: 11, color: '#a9bfd6' } }));
  const title = sel === 'all' ? 'Average of all 27 channels' : `${D.channels[+sel]} (default 150 µV threshold)`;
  Plotly.react('spec', traces, { ...BG, height: 360, margin: { l: 70, r: 10, t: 40, b: 45 }, shapes, annotations: ann, legend: { x: 0.98, xanchor: 'right', y: 0.98 },
    title: { text: title, font: { size: 13 }, x: 0.01, xanchor: 'left', y: 0.995, yanchor: 'top' },
    xaxis: { title: 'frequency (Hz)', gridcolor: GRID, range: [1, 45] }, yaxis: { title: 'power (µV²/Hz, log scale)', type: 'log', gridcolor: GRID, exponentformat: 'power' } }, CFG);
}

/* ---------- Step 4: band power ---------- */
function drawBand(pb, pe, keeps) {
  const all = [...Array(NCH).keys()];
  const rows = D.bands.map(([b], j) => { const a = meanOver(pb, all, j); const e = meanOver(pe, all, j); return { b, a, e, c: pct(a, e) }; });
  $('tbl').querySelector('tbody').innerHTML = rows.map((r) => `<tr><td>${r.b}</td><td class="num">${fmt(r.a)}</td><td class="num">${fmt(r.e)}</td><td class="num">${sgn(r.c, 2)}</td></tr>`).join('');
  const kb = keeps.test2.filter(Boolean).length; const ke = keeps.test3.filter(Boolean).length;
  $('tblNote').textContent = `From ${kb} baseline and ${ke} experiment windows.`;
  Plotly.react('bars', [{ x: rows.map((r) => r.b), y: rows.map((r) => r.c), type: 'bar', marker: { color: rows.map((r) => (r.c > 0 ? '#d6604d' : '#4393c3')) },
    text: rows.map((r) => `${sgn(r.c, 0)}%`), textposition: 'outside', cliponaxis: false, hovertemplate: '%{x}: %{y:.1f}%<extra></extra>' }],
  { ...BG, height: 300, margin: { l: 60, r: 10, t: 30, b: 40 }, xaxis: { fixedrange: true },
    yaxis: { title: 'change from baseline (%)', gridcolor: GRID, zeroline: true, zerolinecolor: '#dbe7f3', fixedrange: true,
      range: [Math.min(0, ...rows.map((r) => r.c)) * 1.45 - 5, Math.max(0, ...rows.map((r) => r.c)) * 1.25 + 8] } }, CFG);
  return rows;
}

/* ---------- Step 5: scalp maps ---------- */
function topoGrid(values) {
  const R = TOPO.res; const z = Array.from({ length: R }, () => new Array(R).fill(null));
  for (let p = 0; p < TOPO.pix.length; p++) {
    let s = 0; const base = p * NCH;
    for (let c = 0; c < NCH; c++) s += TOPO.w[base + c] * values[c];
    const idx = TOPO.pix[p]; z[Math.floor(idx / R)][idx % R] = s / TOPO.scale;
  }
  return z;
}
// bilinear upsampling of the 64 x 64 grid, then a mask at MNE's clip circle, for a smooth edge
const UP = 160;
function upsample(z) {
  const R = TOPO.res; const [x0, x1, y0, y1] = TOPO.ext; const [cx, cy, cr] = TOPO.clip;
  const out = Array.from({ length: UP }, () => new Array(UP).fill(null));
  for (let i = 0; i < UP; i++) {
    const v = i * (R - 1) / (UP - 1); const r0 = Math.min(Math.floor(v), R - 2); const fy = v - r0;
    const y = y0 + (y1 - y0) * i / (UP - 1);
    for (let j = 0; j < UP; j++) {
      const x = x0 + (x1 - x0) * j / (UP - 1);
      if ((x - cx) ** 2 + (y - cy) ** 2 > cr * cr) continue;
      const u = j * (R - 1) / (UP - 1); const c0 = Math.min(Math.floor(u), R - 2); const fx = u - c0;
      out[i][j] = (1 - fy) * ((1 - fx) * z[r0][c0] + fx * z[r0][c0 + 1]) + fy * ((1 - fx) * z[r0 + 1][c0] + fx * z[r0 + 1][c0 + 1]);
    }
  }
  return out;
}
function drawTopos(pb, pe) {
  const [x0, x1, y0, y1] = TOPO.ext;
  const xs = Array.from({ length: UP }, (_, i) => x0 + (x1 - x0) * i / (UP - 1));
  const ys = Array.from({ length: UP }, (_, i) => y0 + (y1 - y0) * i / (UP - 1));
  const box = $('topos');
  if (!box.children.length) D.bands.forEach(([b]) => { const d = document.createElement('div'); d.id = `topo-${b}`; d.setAttribute('aria-label', `Scalp map of the ${b} change`); box.appendChild(d); });
  D.bands.forEach(([b], j) => {
    const vals = D.channels.map((_, c) => pct(pb[c][j], pe[c][j]));
    const lim = Math.max(...vals.map(Math.abs)) || 1;
    const traces = [{ type: 'heatmap', x: xs, y: ys, z: upsample(topoGrid(vals)), zmin: -lim, zmax: lim, colorscale: RDBU_R, hoverinfo: 'skip',
      colorbar: { orientation: 'h', thickness: 8, len: 0.85, y: -0.02, yanchor: 'top', ticksuffix: '%', tickfont: { size: 10 }, outlinewidth: 0, nticks: 5 } }];
    for (const line of TOPO.outlines) traces.push({ type: 'scatter', mode: 'lines', x: line.map((p) => p[0]), y: line.map((p) => p[1]), line: { color: '#dbe7f3', width: 1.5 }, hoverinfo: 'skip', showlegend: false });
    traces.push({ type: 'scatter', mode: 'markers', x: TOPO.sensors.map((p) => p[0]), y: TOPO.sensors.map((p) => p[1]), showlegend: false,
      marker: { size: 5, color: '#111', line: { color: '#fff', width: 0.8 } },
      text: D.channels.map((ch, c) => `${ch}${ALIAS[ch] ? ` (drawn at ${ALIAS[ch]})` : ''}: ${sgn(vals[c], 0)}%`), hovertemplate: '%{text}<extra></extra>' });
    const pad = 0.012;
    Plotly.react(`topo-${b}`, traces, { ...BG, height: 290, margin: { l: 4, r: 4, t: 26, b: 40 }, title: { text: b, font: { size: 14 }, y: 0.98 },
      xaxis: { visible: false, range: [x0 - pad, x1 + pad], fixedrange: true }, yaxis: { visible: false, range: [y0 - pad, y1 + 0.02], scaleanchor: 'x', fixedrange: true } },
    { ...CFG, toImageButtonOptions: { filename: `eeg_demo_topomap_${b}` } });
  });
}
function drawEdge(pb, pe) {
  const idx = (names) => names.map((n) => D.channels.indexOf(n));
  const ie = idx(EDGE); const im = idx(MID);
  $('edge').querySelector('tbody').innerHTML = D.bands.map(([b], j) =>
    `<tr><td>${b}</td><td class="num">${sgn(pct(meanOver(pb, ie, j), meanOver(pe, ie, j)), 0)}</td><td class="num">${sgn(pct(meanOver(pb, im, j), meanOver(pe, im, j)), 0)}</td></tr>`).join('');
}

/* ---------- wiring ---------- */
let pending = 0;
function update() {
  const thr = +$('thr').value;
  $('thrVal').textContent = thr >= NO_REJECT ? 'no rejection' : `${thr} µV`;
  const keeps = { test2: keepMask('test2', thr), test3: keepMask('test3', thr) };
  const k2 = keeps.test2.filter(Boolean).length; const k3 = keeps.test3.filter(Boolean).length;
  $('keepOut').textContent = `Kept: baseline ${k2} of ${REC.test2.n} windows (${Math.round(100 * k2 / REC.test2.n)}%), experiment ${k3} of ${REC.test3.n} (${Math.round(100 * k3 / REC.test3.n)}%).`;
  drawPtp(thr); drawWorst(keeps); drawSpec(keeps);
  if (!k2 || !k3) {
    $('tbl').querySelector('tbody').innerHTML = '<tr><td colspan="4">No windows left in one of the recordings: raise the threshold.</td></tr>';
    $('tblNote').textContent = ''; return;
  }
  const pb = bandPower('test2', keeps.test2); const pe = bandPower('test3', keeps.test3);
  drawBand(pb, pe, keeps); drawTopos(pb, pe); drawEdge(pb, pe);
}
function schedule() { if (pending) return; pending = requestAnimationFrame(() => { pending = 0; update(); }); }

async function main() {
  try {
    const res = await fetch('eeg_demo.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    decode(await res.json());
  } catch (e) {
    $('status').textContent = `The demo data could not be loaded (${e.message}). Reload the page to try again.`;
    $('status').classList.add('error'); return;
  }
  $('status').textContent = 'Demo data loaded. Everything below is computed in this browser tab.';
  D.channels.forEach((ch, i) => { const o = document.createElement('option'); o.value = i; o.textContent = ch; $('chSel').appendChild(o); });
  document.querySelectorAll('input[name=stage]').forEach((el) => el.addEventListener('change', () => drawTrace(el.value)));
  $('thr').addEventListener('input', schedule);
  $('thrReset').addEventListener('click', () => { $('thr').value = D.reject_uv; update(); });
  $('chSel').addEventListener('change', () => { const thr = +$('thr').value; drawSpec({ test2: keepMask('test2', thr), test3: keepMask('test3', thr) }); });
  drawTrace('raw'); update();
}
main();
