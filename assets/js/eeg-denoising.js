// Denoising the EEG demo: draws the results of the channel-preserving cleaning of the two demo
// recordings (data/eeg-denoising/eeg_denoising.json, computed with MNE 1.13, mne-icalabel, pyprep and meegkit).
/* global Plotly */

const $ = (id) => document.getElementById(id);
const FONT = { color: '#dbe7f3' };
const BG = { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: FONT };
const GRID = 'rgba(255,255,255,0.12)';
const CFG = { displaylogo: false, responsive: true };
const COND = { test2: { label: 'Baseline', color: '#9fb8ce' }, test3: { label: 'Phone task', color: '#f2c14e' } };
const VERS = {
  notebook: { label: 'Notebook (5 channels dropped)', color: '#9aa7b4', symbol: 'circle' },
  iclabel: { label: 'ICA, ICLabel labels only', color: '#b48ce0', symbol: 'diamond' },
  hybrid: { label: 'ICA, labels + checks', color: '#5fb6ff', symbol: 'square' },
  hybrid_csd: { label: 'ICA + checks + Laplacian', color: '#5cc98a', symbol: 'triangle-up' },
};
const BANDS = ['Delta', 'Theta', 'Alpha', 'Beta', 'Gamma'];
const GROUPS = {
  Posterior: 'O1 Oz O2 P3 Pz P4', Central: 'FCz C3 C4 CP3 CP4', 'Low frontal': 'F11 F12 FT11 FT12', 'Temporal edge': 'T8 P7 P8',
};
const LABEL_COL = { brain: '#5cc98a', 'eye blink': '#5fb6ff', 'muscle artifact': '#ff8a7a', other: '#9aa7b4', 'channel noise': '#f2c14e', 'heart beat': '#e07ab8', 'line noise': '#f2c14e' };
const sgn = (v) => (v == null ? '–' : (Math.round(v) === 0 ? '0' : (v > 0 ? '+' : '−') + Math.abs(Math.round(v))) + '%');
const log2pct = (v) => Math.log2(1 + v / 100);
const PCT_TICKS = [-75, -50, 0, 100, 300, 700];

let D;

function reasons(ic) {
  const r = [];
  if (D.exc.iclabel.includes(ic)) r.push('ICLabel label');
  if (D.exc.eog.includes(ic)) r.push('eye-channel correlation');
  if (D.exc.emg.includes(ic)) r.push('flat, high-frequency spectrum');
  return r;
}

/* ---------- contacts: electrical distance ---------- */
function drawBridges() {
  const ch = D.channels; const bridged = new Set(D.bridges.test3.flat().concat(D.bridges.test2.flat()));
  const traces = ['ed_rest', 'ed_task'].map((k, i) => ({
    x: ch, y: ch.map((c) => D.ed[k][c]), type: 'scatter', mode: 'markers', name: i ? 'Phone task' : 'Baseline',
    marker: { size: 9, color: i ? COND.test3.color : COND.test2.color, symbol: i ? 'diamond' : 'circle' },
    hovertemplate: `%{x}: %{y:.2f} µV²<extra>${i ? 'Phone task' : 'Baseline'}</extra>`,
  }));
  const ticktext = ch.map((c) => (bridged.has(c) ? `<span style="color:#ff8a7a"><b>${c}</b></span>` : c));
  Plotly.react('bridges', traces, { ...BG, height: 330, margin: { l: 70, r: 10, t: 10, b: 70 }, legend: { orientation: 'h', y: 1.12 },
    shapes: [{ type: 'rect', xref: 'paper', x0: 0, x1: 1, y0: 0.1, y1: 5, fillcolor: 'rgba(255,138,122,0.12)', line: { width: 0 }, layer: 'below' }],
    annotations: [{ xref: 'paper', x: 0.995, xanchor: 'right', y: Math.log10(2), text: 'bridged', showarrow: false, font: { color: '#ff8a7a', size: 11 } }],
    xaxis: { tickvals: ch, ticktext, tickangle: -60, tickfont: { size: 10 }, fixedrange: true },
    yaxis: { title: 'distance to closest contact (µV²)', type: 'log', gridcolor: GRID, range: [-0.7, 3], fixedrange: true, tickvals: [0.3, 1, 3, 10, 30, 100, 300, 1000], ticktext: ['0.3', '1', '3', '10', '30', '100', '300', '1000'] } }, CFG);
}

/* ---------- ICA components ---------- */
function drawICs() {
  const ics = D.ics; const labels = [...new Set(ics.map((c) => c.label))];
  const traces = labels.map((lab) => {
    const sel = ics.filter((c) => c.label === lab);
    return { x: sel.map((c) => c.slope), y: sel.map((c) => c.hf), type: 'scatter', mode: 'markers+text', name: lab,
      text: sel.map((c) => (D.exc.hybrid.includes(c.ic) ? String(c.ic) : '')), textposition: 'top right', textfont: { size: 11, color: '#dbe7f3' },
      marker: { size: 10, color: LABEL_COL[lab] || '#ccc', line: { width: sel.map((c) => (D.exc.hybrid.includes(c.ic) ? 2.5 : 0)), color: '#ffffff' } },
      customdata: sel.map((c) => [c.ic, c.prob, reasons(c.ic).join(', ') || 'kept']),
      hovertemplate: 'Component %{customdata[0]}: %{fullData.name} (%{customdata[1]})<br>slope %{x:.2f}, share above 30 Hz %{y:.2f}<br>%{customdata[2]}<extra></extra>' };
  });
  Plotly.react('icScatter', traces, { ...BG, height: 360, margin: { l: 60, r: 10, t: 10, b: 50 }, legend: { orientation: 'h', y: 1.14 },
    shapes: [{ type: 'rect', x0: -0.5, x1: 0.4, y0: 0.35, y1: 0.8, fillcolor: 'rgba(255,138,122,0.10)', line: { color: 'rgba(255,138,122,0.6)', dash: 'dash', width: 1 } }],
    xaxis: { title: '20–80 Hz spectral slope (flatter →)', gridcolor: GRID, range: [-2.6, 0.4] },
    yaxis: { title: 'share of power above 30 Hz', gridcolor: GRID, range: [0, 0.8] } }, CFG);
  const top = [...ics].sort((a, b) => Math.max(b.rH, b.rV) - Math.max(a.rH, a.rV)).slice(0, 8).reverse();
  const names = top.map((c) => `IC${c.ic} (${c.label})`);
  Plotly.react('icEog', [
    { y: names, x: top.map((c) => c.rH), type: 'bar', orientation: 'h', name: 'HEOG', marker: { color: '#5fb6ff' } },
    { y: names, x: top.map((c) => c.rV), type: 'bar', orientation: 'h', name: 'VEOG', marker: { color: '#9fb8ce' } }],
  { ...BG, height: 360, barmode: 'group', margin: { l: 150, r: 10, t: 10, b: 50 }, legend: { orientation: 'h', y: 1.14 },
    shapes: [{ type: 'line', x0: 0.4, x1: 0.4, yref: 'paper', y0: 0, y1: 1, line: { color: '#ff8a7a', dash: 'dash', width: 1.5 } }],
    xaxis: { title: '|r| with eye channel (phone task)', gridcolor: GRID, range: [0, 1], fixedrange: true }, yaxis: { fixedrange: true } }, CFG);
  $('icTable').querySelector('tbody').innerHTML = ics.filter((c) => D.exc.hybrid.includes(c.ic)).map((c) =>
    `<tr><td>${c.ic}</td><td>${c.label} (${c.prob.toFixed(2)})</td><td>${c.top}</td><td class="num">${c.rH.toFixed(2)}</td><td class="num">${c.slope.toFixed(2)}</td><td class="num">${Math.round(100 * c.hf)}%</td><td>${reasons(c.ic).join('; ')}</td></tr>`).join('');
}

/* ---------- band change by version ---------- */
function drawVersions() {
  const g = $('grpSel').value;
  const traces = Object.entries(VERS).map(([v, s]) => ({
    x: BANDS, y: BANDS.map((b) => log2pct(D.versions[v].groups[g][b])), type: 'scatter', mode: 'markers', name: s.label,
    marker: { size: 12, color: s.color, symbol: s.symbol, line: { width: 1, color: '#0f1d2d' } },
    customdata: BANDS.map((b) => sgn(D.versions[v].groups[g][b])), hovertemplate: `${s.label}<br>%{x}: %{customdata}<extra></extra>`,
  }));
  Plotly.react('versions', traces, { ...BG, height: 360, margin: { l: 70, r: 10, t: 30, b: 40 }, scattermode: 'group', legend: { orientation: 'h', y: 1.16 },
    title: { text: `${g}: ${GROUPS[g]}`, font: { size: 13 }, x: 0.01, xanchor: 'left', y: 0.99 },
    xaxis: { fixedrange: true },
    yaxis: { title: 'change, task vs baseline', gridcolor: GRID, zeroline: true, zerolinecolor: '#dbe7f3', fixedrange: true,
      tickvals: PCT_TICKS.map(log2pct), ticktext: PCT_TICKS.map((t) => (t > 0 ? '+' : t < 0 ? '−' : '') + Math.abs(t) + '%'), range: [log2pct(-75), log2pct(450)] } }, CFG);
}

/* ---------- spectra before and after ---------- */
function drawSpectra() {
  const g = $('specSel').value; const traces = [];
  for (const k of ['test2', 'test3']) {
    traces.push({ x: D.freqs, y: D.spec.notebook[g][k], type: 'scatter', mode: 'lines', name: `${COND[k].label}, notebook`, line: { color: COND[k].color, width: 1.3, dash: 'dot' },
      hovertemplate: `${COND[k].label}, notebook<br>%{x} Hz: %{y:.3g} µV²/Hz<extra></extra>` });
    traces.push({ x: D.freqs, y: D.spec.hybrid[g][k], type: 'scatter', mode: 'lines', name: `${COND[k].label}, cleaned`, line: { color: COND[k].color, width: 2.4 },
      hovertemplate: `${COND[k].label}, cleaned<br>%{x} Hz: %{y:.3g} µV²/Hz<extra></extra>` });
  }
  const edges = [4, 8, 13, 30];
  Plotly.react('spectra', traces, { ...BG, height: 360, margin: { l: 70, r: 10, t: 30, b: 45 }, legend: { x: 0.99, xanchor: 'right', y: 0.99 },
    title: { text: `${g}: ${GROUPS[g]}`, font: { size: 13 }, x: 0.01, xanchor: 'left', y: 0.99 },
    shapes: edges.map((e) => ({ type: 'line', x0: e, x1: e, yref: 'paper', y0: 0, y1: 1, line: { color: 'rgba(255,255,255,0.25)', dash: 'dot', width: 1 } })),
    xaxis: { title: 'frequency (Hz)', gridcolor: GRID, range: [1, 45] },
    yaxis: { title: 'power (µV²/Hz, log scale)', type: 'log', gridcolor: GRID, range: [Math.log10(0.02), Math.log10(150)], tickvals: [0.03, 0.1, 0.3, 1, 3, 10, 30, 100], ticktext: ['0.03', '0.1', '0.3', '1', '3', '10', '30', '100'] } }, CFG);
}

/* ---------- per-channel change ---------- */
function drawChannels() {
  const b = $('chBand').value; const ch = D.channels;
  const traces = ['notebook', 'hybrid', 'hybrid_csd'].map((v) => ({
    x: ch, y: ch.map((c) => { const x = D.perch[v][b][c]; return x == null ? null : log2pct(x); }), type: 'bar', name: VERS[v].label, marker: { color: VERS[v].color },
    customdata: ch.map((c) => (D.perch[v][b][c] == null ? 'left out' : sgn(D.perch[v][b][c]))), hovertemplate: `${VERS[v].label}<br>%{x}: %{customdata}<extra></extra>`,
  }));
  const interp = new Set(D.interp);
  Plotly.react('channels', traces, { ...BG, height: 360, barmode: 'group', margin: { l: 70, r: 10, t: 10, b: 70 }, legend: { orientation: 'h', y: 1.14 },
    xaxis: { tickvals: ch, ticktext: ch.map((c) => (interp.has(c) ? `${c}*` : c)), tickangle: -60, tickfont: { size: 10 }, fixedrange: true },
    yaxis: { title: `${b} change, task vs baseline`, gridcolor: GRID, zeroline: true, zerolinecolor: '#dbe7f3', fixedrange: true,
      tickvals: PCT_TICKS.map(log2pct), ticktext: PCT_TICKS.map((t) => (t > 0 ? '+' : t < 0 ? '−' : '') + Math.abs(t) + '%'), range: [log2pct(-80), log2pct(900)] } }, CFG);
}

/* ---------- contact identity ---------- */
function drawIdentity() {
  const ch = D.channels; const interp = new Set(D.interp);
  const y = ch.map((c) => D.identity.var_kept_rest[c]);
  Plotly.react('identity', [{ x: ch, y, type: 'bar', marker: { color: ch.map((c) => (interp.has(c) ? 'rgba(170,180,190,0.5)' : y[ch.indexOf(c)] < 40 ? '#ff8a7a' : '#5fb6ff')) },
    customdata: ch.map((c) => D.identity.r_rest[c].toFixed(2)), hovertemplate: '%{x}: %{y:.0f}% of variance kept, r = %{customdata} with uncleaned<extra></extra>' }],
  { ...BG, height: 300, margin: { l: 70, r: 10, t: 10, b: 70 },
    xaxis: { tickvals: ch, ticktext: ch.map((c) => (interp.has(c) ? `${c}*` : c)), tickangle: -60, tickfont: { size: 10 }, fixedrange: true },
    yaxis: { title: '1–30 Hz variance kept (%)', gridcolor: GRID, range: [0, 105], fixedrange: true } }, CFG);
}

/* ---------- tables ---------- */
function fillTables() {
  const V = D.versions; const vs = ['notebook', 'iclabel', 'hybrid', 'hybrid_csd'];
  const row = (name, f) => `<tr><td>${name}</td>${vs.map((v) => `<td class="num">${f(v)}</td>`).join('')}</tr>`;
  const sensR = (v) => (D.sens[v] ? `${sgn(D.sens[v]['150'].gamma)} to ${sgn(D.sens[v].none.gamma)}` : '—');
  $('changeTable').querySelector('tbody').innerHTML = [
    row('Windows kept (baseline / task)', (v) => `${V[v].kept[0]} / ${V[v].kept[1]}`),
    row('ρ, low-frontal delta vs HEOG', (v) => V[v].rho.toFixed(2)),
    row('Low-frontal delta', (v) => sgn(V[v].groups['Low frontal'].Delta)),
    row('Posterior theta', (v) => sgn(V[v].groups.Posterior.Theta)),
    row('Posterior alpha', (v) => sgn(V[v].groups.Posterior.Alpha)),
    row('Central alpha', (v) => sgn(V[v].groups.Central.Alpha)),
    row('Central beta', (v) => sgn(V[v].groups.Central.Beta)),
    row('Posterior gamma', (v) => sgn(V[v].groups.Posterior.Gamma)),
    row('Central gamma', (v) => sgn(V[v].groups.Central.Gamma)),
    row('27-channel gamma, 150 µV to no rejection', sensR),
  ].join('');
  const F = D.filter; const ks = ['0.5', '1.0', '1.5'];
  const frow = (name, f) => `<tr><td>${name}</td>${ks.map((k) => `<td class="num">${f(F[k])}</td>`).join('')}</tr>`;
  $('filterTable').querySelector('tbody').innerHTML = [
    frow('Components removed (ICLabel + checks)', (x) => `${x.removed} (${x.n_label} + ${x.n_added})`),
    frow('Variance removed', (x) => `${x.var.toFixed(1)}%`),
    frow('Main eye component: ICLabel label', (x) => `${x.top.label} (${x.top.prob})`),
    frow('ρ, low-frontal delta vs HEOG', (x) => x.rho.toFixed(2)),
    frow('Posterior alpha', (x) => sgn(x.post_alpha)),
    frow('Central alpha, Laplacian', (x) => sgn(x.cen_alpha_csd)),
    frow('Posterior gamma', (x) => sgn(x.post_gamma)),
    frow('Low-frontal gamma', (x) => sgn(x.lf_gamma)),
  ].join('');
}

async function main() {
  const status = $('status');
  try {
    const res = await fetch('eeg_denoising.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    D = await res.json();
  } catch (e) {
    status.textContent = `Could not load the results (${e.message}).`; return;
  }
  status.textContent = '';
  status.hidden = true;
  drawBridges(); drawICs(); fillTables();
  for (const [id, fn] of [['grpSel', drawVersions], ['specSel', drawSpectra], ['chBand', drawChannels]]) {
    $(id).addEventListener('change', fn); fn();
  }
  drawIdentity();
}
main();
