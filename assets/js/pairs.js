// Dataset against dataset: plots that set one whole dataset against another, shown on the
// pages of both datasets. Each panel is a <div data-pair="..."> on a dataset page:
//   dti-fc        DTI wiring against functional connectivity (wiring and connectivity pages)
//   gene-pet      gene expression against PET (genes and receptors pages)
//   pet-disorder  PET against disorder maps (receptors and disorders pages)
//   drug-pet      drug target maps against PET (drugs and receptors pages)
// SPDX-License-Identifier: MIT
//
// Statistics are those of the Compare page: regions that share a measurement are merged to
// one point, Spearman's rho, and a spatial p-value from the 200 spatially matched random maps
// shipped with the release. Only random maps generated over (almost exactly) the regions
// compared are used, each map's where it has them, and the larger p-value is reported.
// Correlations involving a DTI seed map have distance from the seed removed when asked.
import { DATA } from './site.js';
import { loadIndex, loadDataset, repoGene, loadDuplicateGroups, collapseGroups, collapsePair, loadDistances,
  spearman, corrAdjusted, surrogatesOver, surrogateP, unitDistances, effectiveNUnits, corrP,
  downloadCSV, escapeHTML, fmt, fmtP } from './data.js';
import { petInfo, petGene } from './catalog.js';

const Plotly = () => window.Plotly;
const LAYOUT = { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' }, margin: { l: 60, r: 15, t: 40, b: 50 } };
const AX = { gridcolor: 'rgba(255,255,255,0.1)', zerolinecolor: 'rgba(255,255,255,0.25)' };
const CFG = { displaylogo: false, responsive: true };
const COL = { main: '#3aa0e6', raw: '#9fb8d1', fc: '#f2c14e', gray: '#8a97a6', sig: '#e8743b' };
const yieldUI = () => new Promise(r => setTimeout(r, 0));

// ---------- shared data and statistics ----------
let ctxP = null;
function context() {
  if (!ctxP) ctxP = (async () => {
    const index = await loadIndex();
    const [dupes, dist] = await Promise.all([loadDuplicateGroups(), loadDistances()]);
    return { index, N: index.regions.length, dupes, M: dist.M, groups: {} };
  })();
  return ctxP;
}
const dsCache = {};
const ds = id => dsCache[id] || (dsCache[id] = loadDataset(id));
function groupsFor(C, a, b) {
  const k = a + '|' + b;
  return C.groups[k] || (C.groups[k] = collapseGroups(C.dupes, C.N, a, b));
}
const unitLabel = (C, g) => g.map(i => C.index.regions[i]).join(' + ');

/** Correlation as the Compare page computes it; seeds: region indices whose distance is removed. */
function unitsCorr(C, x, y, dsA, dsB, seeds = []) {
  const col = collapsePair(x, y, groupsFor(C, dsA, dsB));
  if (col.xs.length < 5) return null;
  if (!seeds.length) return { ...col, r: spearman(col.xs, col.ys), px: col.xs, py: col.ys, covs: [] };
  const covs = seeds.map(sd => col.groups.map(g => g.reduce((t, i) => t + C.M[sd][i], 0) / g.length));
  const adj = corrAdjusted(col.xs, col.ys, covs, 'spearman');
  return { ...col, r: adj.r, rRaw: spearman(col.xs, col.ys), px: adj.rx, py: adj.ry, covs };
}
/**
 * Spatial p from the shipped random versions of each map that has them over the regions
 * compared; the larger p is returned, so the result does not depend on which map is which.
 * a, b: { ds, name } for the x and y maps.
 */
async function spatialP(C, x, y, dsA, dsB, seeds, a, b, res) {
  const used = new Set(res.groups.flat()), out = [];
  for (const [w, M, vals] of [['x', a, x], ['y', b, y]]) {
    const sur = await surrogatesOver(M.ds, M.name, vals, used, 'all');
    if (!sur) continue;
    const nulls = [];
    for (let s = 0; s < sur.n; s++) {
      const v = sur.get(s);
      const q = w === 'x' ? unitsCorr(C, v, y, dsA, dsB, seeds) : unitsCorr(C, x, v, dsA, dsB, seeds);
      nulls.push(q ? q.r : NaN);
    }
    const ok = nulls.filter(Number.isFinite);
    out.push({ p: surrogateP(res.r, nulls), n: ok.length, strong: ok.filter(v => Math.abs(v) >= Math.abs(res.r) - 1e-12).length, side: w, tests: 0 });
  }
  if (!out.length) return { p: NaN, n: 0, strong: 0, tests: 0 };
  const t = out.reduce((p, q) => (q.p > p.p ? q : p)); t.tests = out.length;
  return t;
}
// Which random maps the p-value came from, in words.
const spText = (t, xName, yName) => !t.tests ? 'no spatially matched random maps over these regions' : t.tests > 1
  ? `the larger of two tests, one with ${t.n} spatially matched random versions of each map (each generated over the regions compared)`
  : `${t.n} spatially matched random versions of the ${t.side === 'x' ? xName : yName}, generated over the regions compared`;
const pShow = t => !Number.isFinite(t.p) ? '—' : t.strong === 0 ? '< ' + (1 / (t.n + 1)).toFixed(3) : fmtP(t.p);
const pEq = t => { const s = pShow(t); return /^[<—]/.test(s) ? 'p ' + s : 'p = ' + s; };
const zscore = v => { const ok = v.filter(x => x != null && Number.isFinite(x)); const m = ok.reduce((a, b) => a + b, 0) / ok.length;
  const sd = Math.sqrt(ok.reduce((a, b) => a + (b - m) ** 2, 0) / ok.length) || 1; return v.map(x => x == null || !Number.isFinite(x) ? null : (x - m) / sd); };

// ---------- small UI helpers ----------
function tabs(el, views, onPick) {
  el.innerHTML = views.map(([id, label]) => `<button role="tab" class="secondary pair-tab" data-v="${id}">${escapeHTML(label)}</button>`).join('');
  const set = v => el.querySelectorAll('.pair-tab').forEach(b => { const on = b.dataset.v === v; b.classList.toggle('secondary', !on); b.setAttribute('aria-selected', on); });
  el.querySelectorAll('.pair-tab').forEach(b => b.addEventListener('click', () => { set(b.dataset.v); onPick(b.dataset.v); }));
  return set;
}
const select = (id, label, opts, value) => `<div><label for="${id}">${escapeHTML(label)}</label><select id="${id}">${opts.map(([v, t]) =>
  `<option value="${escapeHTML(v)}"${v === value ? ' selected' : ''}>${escapeHTML(t)}</option>`).join('')}</select></div>`;
function shell(el, title, intro) {
  el.classList.add('panel');
  el.innerHTML = `<h2>${title}</h2><p class="muted">${intro}</p>
    <div class="controls" role="tablist"></div><div class="controls pair-pick"></div>
    <p class="status" role="status"></p><div class="pair-plots"></div><p class="small muted pair-note"></p>`;
  return { tabs: el.querySelector('[role=tablist]'), pick: el.querySelector('.pair-pick'), st: el.querySelector('.status'),
    plots: el.querySelector('.pair-plots'), note: el.querySelector('.pair-note') };
}
const FIG = '<div class="pair-fig"><p class="small pair-cap" style="margin:6px 0 0"></p><div class="plot"></div></div>';
function plotDivs(U, n, { wide = 0 } = {}) {
  U.plots.innerHTML = n === 1 ? (wide ? `<div style="overflow-x:auto"><div class="plot" style="min-width:${wide}px"></div></div>` : FIG) : `<div class="grid-2">${FIG.repeat(n)}</div>`;
  return [...U.plots.querySelectorAll('.plot')];
}
const narrow = div => (div.clientWidth || window.innerWidth) < 600;
const short = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;
function csvButton(U, filename, header, rows) {
  const b = document.createElement('button'); b.className = 'secondary'; b.textContent = 'Download these results (CSV)';
  b.addEventListener('click', () => downloadCSV(filename, header, rows));
  U.note.appendChild(document.createElement('br')); U.note.appendChild(b);
}

/** Scatter of merged units; hollow: optional per-unit flags drawn as open circles. */
function scatter(div, res, C, { xTitle, yTitle, title, hollow, hollowName, solidName }) {
  const lab = res.groups.map(g => unitLabel(C, g));
  const pts = (keep, name, symbol) => {
    const ii = res.px.map((_, k) => k).filter(keep);
    return { type: 'scatter', mode: 'markers', name, showlegend: !!hollow, x: ii.map(k => res.px[k]), y: ii.map(k => res.py[k]), text: ii.map(k => lab[k]),
      marker: { size: 9, color: COL.main, symbol, line: { width: 1.5, color: symbol === 'circle-open' ? COL.main : '#0b1a29' } },
      hovertemplate: '%{text}<br>x %{x:.3g}<br>y %{y:.3g}<extra></extra>' };
  };
  const traces = hollow ? [pts(k => !hollow[k], solidName, 'circle'), pts(k => hollow[k], hollowName, 'circle-open')] : [pts(() => true, '', 'circle')];
  const cap = div.parentElement && div.parentElement.querySelector('.pair-cap');
  if (cap) cap.textContent = title || '';
  Plotly().react(div, traces, { ...LAYOUT, height: 380, margin: { ...LAYOUT.margin, t: 20, b: hollow ? 80 : 50 },
    legend: { orientation: 'h', y: -0.22, font: { size: 11 } },
    xaxis: { ...AX, title: { text: xTitle, font: { size: 12 } } }, yaxis: { ...AX, title: { text: yTitle, font: { size: 12 } } } }, CFG);
}

/** Horizontal dot plot of one or two rho values per row; filled when p < 0.05. Click calls onPick(row key). */
function dotPlot(div, rows, series, { xTitle, onPick }) {
  const order = rows.slice().sort((a, b) => a[series[0].key] - b[series[0].key]);
  const nar = narrow(div), lab = r => nar ? short(r.label, 22) : r.label;
  const traces = series.map(s => ({
    type: 'scatter', mode: 'markers', name: s.name, y: order.map(lab), x: order.map(r => r[s.key]), customdata: order.map(r => r.id),
    text: order.map(r => `${r.label}<br>${s.name}: ρ = ${fmt(r[s.key], 2)}, ${pEq(r[s.pKey])}`),
    marker: { size: 10, color: s.color, symbol: order.map(r => r[s.pKey].p < 0.05 ? 'circle' : 'circle-open'), line: { width: 1.5, color: s.color } },
    hovertemplate: '%{text}<extra></extra>' }));
  Plotly().react(div, traces, { ...LAYOUT, height: Math.max(320, 110 + 17 * rows.length), margin: { l: nar ? 120 : 210, r: 10, t: 20, b: 85 },
    legend: { orientation: 'h', x: 0, y: 0, yref: 'container', yanchor: 'bottom', font: { size: 11 } },
    xaxis: { ...AX, title: { text: nar ? 'Spearman ρ' : xTitle, font: { size: nar ? 11 : 12 } }, range: [-1, 1], zeroline: true, tickvals: [-1, -0.5, 0, 0.5, 1] },
    yaxis: { ...AX, automargin: true, tickfont: { size: nar ? 9 : 11 } } }, CFG);
  if (onPick) div.on('plotly_click', ev => ev.points[0] && onPick(ev.points[0].customdata));
}

/** Heatmap of rho with the value printed and a star where p < 0.05. Click calls onPick(rowKey, colKey). */
function heatmap(div, rowKeys, rowLabels, colKeys, colLabels, cell, { onPick, diagonal }) {
  const z = rowKeys.map(r => colKeys.map(c => cell[r][c].r));
  const txt = rowKeys.map(r => colKeys.map(c => { const v = cell[r][c]; return Number.isFinite(v.r) ? fmt(v.r, 2).replace(/^(-?)0\./, '$1.') + (v.t.p < 0.05 ? '*' : '') : ''; }));
  const shapes = diagonal ? rowKeys.map((_, i) => ({ type: 'rect', x0: i - 0.5, x1: i + 0.5, y0: i - 0.5, y1: i + 0.5, line: { color: '#f2c14e', width: 2 } })) : [];
  Plotly().react(div, [{ type: 'heatmap', z, x: colLabels, y: rowLabels, text: txt, texttemplate: '%{text}', textfont: { size: 10 },
    customdata: rowKeys.map(r => colKeys.map(c => [r, c])), zmin: -1, zmax: 1, zmid: 0, colorscale: 'RdBu',
    colorbar: { title: { text: 'ρ', side: 'right' }, tickvals: [-1, -0.5, 0, 0.5, 1], len: 0.8 },
    hovertemplate: '%{y} against %{x}<br>ρ = %{z:.2f}<extra></extra>', xgap: 1, ygap: 1 }],
  { ...LAYOUT, height: 90 + 26 * rowKeys.length, margin: { l: 210, r: 20, t: 20, b: 120 }, shapes,
    xaxis: { tickangle: -40, tickfont: { size: 11 }, automargin: true, type: 'category' }, yaxis: { autorange: 'reversed', tickfont: { size: 11 }, automargin: true, type: 'category' } }, CFG);
  if (onPick) div.on('plotly_click', ev => { const d = ev.points[0] && ev.points[0].customdata; if (d) onPick(d[0], d[1]); });
}

// ---------- PET helpers ----------
let coverageP = null;
function petCoverage() {   // tracer -> 60-region fraction of each region inside the PET volume
  if (!coverageP) coverageP = (async () => {
    const C = await context();
    try {
      const [txt, prov] = await Promise.all(['receptors/pet_tracer_coverage.csv', 'receptors/extraction_provenance.csv'].map(async f => (await fetch(DATA + f)).text()));
      // Regions with no clean mask keep their point-sampled values; coverage does not apply to them.
      const pointSampled = new Set(prov.trim().split(/\r?\n/).slice(1).map(l => l.split(',')).filter(c => c[1] === 'pet' && /^point-sampled/.test(c[2] || '')).map(c => c[0]));
      const lines = txt.trim().split(/\r?\n/), head = lines[0].split(',');
      const out = {}; head.slice(1).forEach(h => { out[h] = new Array(C.N).fill(null); });
      for (const ln of lines.slice(1)) {
        const cells = ln.split(','); const i = C.index.regions.indexOf(cells[0]);
        if (i >= 0 && !pointSampled.has(cells[0])) head.slice(1).forEach((h, k) => { out[h][i] = +cells[k + 1]; });
      }
      return out;
    } catch { return {}; }
  })();
  return coverageP;
}
const lowCover = (cov, res) => cov ? res.groups.map(g => { const v = g.map(i => cov[i]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length < 0.25 : false; }) : null;
const petLabel = k => { const i = petInfo(k); return i ? i.protein : k; };
async function geneValues(sym) {   // a course gene from the genes dataset, otherwise from the full repository
  const g = await ds('genes');
  if (g.maps[sym]) return { values: g.maps[sym], course: true };
  const r = await repoGene(sym);
  return r ? { values: r.values, course: false } : null;
}

// =====================================================================================
// DTI wiring against functional connectivity
// =====================================================================================
async function mountDtiFc(el) {
  const U = shell(el, 'DTI wiring against functional connectivity',
    'Do regions that are wired together (DTI tractography) also fluctuate together at rest (functional connectivity)? Both datasets measure the same 43 seed regions against the same targets, so every seed can be compared. Tractography finds nearby regions far more often than distant ones, so part of any agreement can be shared distance; the seed-by-seed plots show the correlation with and without distance from the seed removed, and the distance-decay view shows how each kind of connection changes with distance.');
  const C = await context();
  const [W, F] = await Promise.all([ds('wiring'), ds('connectivity')]);
  const seeds = Object.keys(W.maps).filter(s => F.maps[s]).sort();
  const seedIdx = s => C.index.regions.indexOf(s);
  const params = new URLSearchParams(location.search);
  let seed = seeds.includes(params.get('map')) ? params.get('map') : (seeds.includes('hippocampus') ? 'hippocampus' : seeds[0]);
  let overview = null, view = 'one';

  async function pairFor(s, adjusted) {
    const x = W.maps[s], y = F.maps[s], sd = adjusted ? [seedIdx(s)] : [];
    const res = unitsCorr(C, x, y, 'wiring', 'connectivity', sd);
    const t = await spatialP(C, x, y, 'wiring', 'connectivity', sd, { ds: 'wiring', name: s }, { ds: 'connectivity', name: s }, res);
    return { res, t };
  }
  async function showOne() {
    U.pick.innerHTML = select('dtifcSeed', 'Seed region', seeds.map(s => [s, s]), seed);
    U.pick.querySelector('select').addEventListener('change', e => { seed = e.target.value; showOne(); });
    U.st.textContent = 'Testing against spatially matched random maps…'; await yieldUI();
    const [raw, adj] = await Promise.all([pairFor(seed, false), pairFor(seed, true)]);
    const [d1, d2] = plotDivs(U, 2);
    scatter(d1, raw.res, C, { title: `Raw: ρ = ${fmt(raw.res.r, 2)}, ${pEq(raw.t)}, n = ${raw.res.xs.length}`,
      xTitle: `DTI connection strength from ${seed}`, yTitle: `functional connectivity with ${seed}` });
    scatter(d2, adj.res, C, { title: `Distance from the seed removed: ρ = ${fmt(adj.res.r, 2)}, ${pEq(adj.t)}`,
      xTitle: 'DTI, distance removed (rank residual)', yTitle: 'FC, distance removed (rank residual)' });
    U.st.textContent = '';
    U.note.innerHTML = `Each point is a target region (regions that share one measurement are merged). p-values come from ${spText(raw.t, 'DTI map', 'FC map')}, put through the same calculation. Right: the ranks of both maps after the part predicted by distance from ${escapeHTML(seed)} is taken out (a partial correlation). <a href="../compare/?a=wiring:${encodeURIComponent(seed)}&b=connectivity:${encodeURIComponent(seed)}">Open this pair on the Compare page</a>.`;
  }
  async function computeOverview() {
    if (overview) return overview;
    const rows = [];
    for (let k = 0; k < seeds.length; k++) {
      U.st.textContent = `Testing seed ${k + 1} of ${seeds.length} against spatially matched random maps…`; await yieldUI();
      const s = seeds[k], raw = await pairFor(s, false), adj = await pairFor(s, true);
      rows.push({ id: s, label: s, raw: raw.res.r, tRaw: raw.t, adj: adj.res.r, tAdj: adj.t, n: raw.res.xs.length });
    }
    return (overview = rows);
  }
  async function showAll() {
    U.pick.innerHTML = '';
    const rows = await computeOverview();
    const [d] = plotDivs(U, 1);
    dotPlot(d, rows, [{ key: 'raw', pKey: 'tRaw', name: 'raw', color: COL.raw }, { key: 'adj', pKey: 'tAdj', name: 'distance from the seed removed', color: COL.main }],
      { xTitle: 'Spearman ρ, DTI against FC from the same seed', onPick: s => { seed = s; setTab('one'); view = 'one'; showOne(); } });
    U.st.textContent = '';
    const nr = rows.filter(r => r.tRaw.p < 0.05).length, na = rows.filter(r => r.tAdj.p < 0.05).length;
    U.note.innerHTML = `Filled dots: p < 0.05 (the larger of the tests with each map's spatially matched random versions); hollow: not. ${nr} of ${rows.length} seeds pass raw and ${na} with distance removed; with ${rows.length} seeds tested, about ${Math.round(rows.length * 0.05)} would pass by chance in each column. Click a dot to open that seed.`;
    csvButton(U, 'dti_vs_fc_by_seed.csv', ['seed', 'rho_raw', 'p_raw', 'rho_distance_removed', 'p_distance_removed', 'n_units'],
      rows.map(r => [r.id, r.raw.toFixed(4), pShow(r.tRaw), r.adj.toFixed(4), pShow(r.tAdj), r.n]));
  }
  function showHub() {
    U.pick.innerHTML = '';
    const mean = v => { const ok = v.filter(x => x != null && Number.isFinite(x)); return ok.reduce((a, b) => a + b, 0) / ok.length; };
    const x = new Array(C.N).fill(null), y = new Array(C.N).fill(null);
    for (const s of seeds) { const i = seedIdx(s); x[i] = mean(W.maps[s]); y[i] = mean(F.maps[s]); }
    const res = unitsCorr(C, x, y, 'wiring', 'connectivity');
    const nEff = effectiveNUnits(res.xs, res.ys, unitDistances(C.M, res.groups));
    const p = corrP(res.r, Math.max(3, Math.round(nEff)));
    const [d] = plotDivs(U, 1);
    scatter(d, res, C, { title: `ρ = ${fmt(res.r, 2)}, p ≈ ${fmtP(p)} (approximate), n = ${res.xs.length}`,
      xTitle: 'mean DTI connection strength to the other regions', yTitle: 'mean functional connectivity with the other regions' });
    U.st.textContent = '';
    U.note.innerHTML = `One point per seed region: how strongly it is wired to, and how strongly it fluctuates with, the rest of the brain on average ("hubness"). The release has no spatially matched random versions of these summary maps, so the p-value is approximate: it uses the number of independent observations the regions are worth (about ${Math.round(nEff)} of ${res.xs.length}), not the region count. DTI strength also depends on a region's size and position, which this does not remove.`;
  }
  function showDecay() {
    U.pick.innerHTML = '';
    const dist = [], dti = [], fc = [], lab = [];
    for (const s of seeds) {
      const i = seedIdx(s);
      for (let j = 0; j < C.N; j++) {
        if (j === i) continue;
        const a = W.maps[s][j], b = F.maps[s][j];
        if (a == null || b == null) continue;
        dist.push(C.M[i][j]); dti.push(a); fc.push(b); lab.push(`${s} → ${C.index.regions[j]}`);
      }
    }
    const order = dist.map((_, k) => k).sort((a, b) => dist[a] - dist[b]), NB = 10, mx = [], my1 = [], my2 = [];
    const med = a => { const s = a.slice().sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
    for (let b = 0; b < NB; b++) {
      const ii = order.slice(Math.floor(b * order.length / NB), Math.floor((b + 1) * order.length / NB));
      mx.push(med(ii.map(k => dist[k]))); my1.push(med(ii.map(k => dti[k]))); my2.push(med(ii.map(k => fc[k])));
    }
    const r1 = spearman(dist, dti), r2 = spearman(dist, fc);
    const [d] = plotDivs(U, 1);
    Plotly().react(d, [
      { type: 'scattergl', mode: 'markers', name: 'DTI, each seed–target pair', x: dist, y: dti, text: lab, marker: { size: 4, color: COL.main, opacity: 0.25 }, hovertemplate: '%{text}<br>%{x:.0f} mm, DTI %{y:.2f}<extra></extra>' },
      { type: 'scattergl', mode: 'markers', name: 'FC, each seed–target pair', x: dist, y: fc, yaxis: 'y2', text: lab, marker: { size: 4, color: COL.fc, opacity: 0.25 }, hovertemplate: '%{text}<br>%{x:.0f} mm, FC %{y:.2f}<extra></extra>' },
      { type: 'scatter', mode: 'lines+markers', name: `DTI median by distance (ρ with distance ${fmt(r1, 2)})`, x: mx, y: my1, line: { color: COL.main, width: 3 }, marker: { size: 7 } },
      { type: 'scatter', mode: 'lines+markers', name: `FC median by distance (ρ with distance ${fmt(r2, 2)})`, x: mx, y: my2, yaxis: 'y2', line: { color: COL.fc, width: 3 }, marker: { size: 7 } }],
    { ...LAYOUT, height: 430, margin: { l: 60, r: 60, t: 20, b: 110 }, legend: { orientation: 'h', y: -0.2, font: { size: 11 } },
      xaxis: { ...AX, title: { text: 'distance between the two regions (mm)', font: { size: 12 } } },
      yaxis: { ...AX, title: { text: 'DTI connection strength', font: { size: 12, color: COL.main } } },
      yaxis2: { ...AX, overlaying: 'y', side: 'right', showgrid: false, title: { text: 'functional connectivity', font: { size: 12, color: COL.fc } } } }, CFG);
    U.st.textContent = '';
    const say = (r, what) => Math.abs(r) < 0.1 ? `${what} barely changes with distance (ρ = ${fmt(r, 2)})` : `${what} ${r < 0 ? 'weakens' : 'strengthens'} with distance (ρ = ${fmt(r, 2)})`;
    U.note.innerHTML = `Every seed–target pair (${dist.length}), with the median in ten distance bins. ${say(r1, 'DTI connection strength')}; ${say(r2, 'functional connectivity')}. Removing distance therefore mostly changes the DTI side of the seed-by-seed comparison. No p-value is given: the pairs share regions, so they are not independent observations.`;
  }
  const views = { one: showOne, all: showAll, hub: showHub, decay: showDecay };
  const setTab = tabs(U.tabs, [['one', 'One seed'], ['all', 'All 43 seeds'], ['hub', 'Region hubness'], ['decay', 'Distance decay']], v => { view = v; run(); });
  async function run() { try { await views[view](); } catch (e) { U.st.textContent = 'Could not draw this plot: ' + e.message; console.error(e); } }
  setTab('one'); await run();
}

// =====================================================================================
// Gene expression against PET
// =====================================================================================
async function mountGenePet(el) {
  const U = shell(el, 'Gene expression against PET',
    'Each PET map measures where a receptor or transporter protein is; the gene map shows where the messenger RNA that makes it is. Where the two agree, the gene map can stand in for the protein. For targets built from several subunits the first-listed gene is used (GABA-A: GABRA1; α4β2: CHRNA4; NMDA: GRIN1), as elsewhere on the site.');
  const C = await context();
  const P = await ds('receptors');
  const cov = await petCoverage();
  const pets = Object.keys(P.maps).sort((a, b) => petLabel(a).localeCompare(petLabel(b)));
  const params = new URLSearchParams(location.search);
  let pet = pets.includes(params.get('map')) ? params.get('map') : (pets.includes('5HT2a_cimbi_hc29_beliveau') ? '5HT2a_cimbi_hc29_beliveau' : pets[0]);
  let view = 'one', overview = null, matrix = null;

  async function pair(petKey, sym) {
    const g = await geneValues(sym);
    if (!g) return null;
    const x = g.values, y = P.maps[petKey];
    const res = unitsCorr(C, x, y, 'genes', 'receptors');
    const t = await spatialP(C, x, y, 'genes', 'receptors', [], { ds: 'genes', name: sym }, { ds: 'receptors', name: petKey }, res);
    return { res, t, course: g.course };
  }
  async function showOne() {
    U.pick.innerHTML = select('gpPet', 'PET map', pets.map(k => [k, `${petLabel(k)} — ${petGene(k)}`]), pet);
    U.pick.querySelector('select').addEventListener('change', e => { pet = e.target.value; showOne(); });
    const sym = petGene(pet);
    U.st.textContent = 'Testing against spatially matched random maps…'; await yieldUI();
    const r = await pair(pet, sym);
    const [d] = plotDivs(U, 1);
    scatter(d, r.res, C, { title: `${petLabel(pet)} against ${sym}: ρ = ${fmt(r.res.r, 2)}, ${pEq(r.t)}, n = ${r.res.xs.length}`,
      xTitle: `${sym} expression (z)`, yTitle: `${petLabel(pet)} density (tracer units)`,
      hollow: lowCover(cov[pet], r.res), solidName: 'PET volume covers at least a quarter of the region', hollowName: 'PET volume covers less than a quarter of the region' });
    U.st.textContent = '';
    U.note.innerHTML = `Each point is a region (regions sharing one measurement are merged). The p-value comes from ${spText(r.t, 'gene map', 'PET map')}. Hollow points are regions the tracer's PET volume barely reaches (less than a quarter of the region mask, from pet_tracer_coverage.csv), so their values rest on a small part of the region.${r.course ? '' : ` ${sym} is not one of the 150 course genes; its map comes from the full Allen repository.`} <a href="../compare/?a=genes:${encodeURIComponent(sym)}&b=receptors:${encodeURIComponent(pet)}">Open this pair on the Compare page</a>.`;
  }
  async function showAll() {
    U.pick.innerHTML = '';
    if (!overview) {
      overview = [];
      for (let k = 0; k < pets.length; k++) {
        U.st.textContent = `Testing ${k + 1} of ${pets.length}…`; await yieldUI();
        const r = await pair(pets[k], petGene(pets[k]));
        if (r) overview.push({ id: pets[k], label: `${petLabel(pets[k])} — ${petGene(pets[k])}`, rho: r.res.r, t: r.t, n: r.res.xs.length });
      }
    }
    const [d] = plotDivs(U, 1);
    dotPlot(d, overview, [{ key: 'rho', pKey: 't', name: 'PET against its own gene', color: COL.main }],
      { xTitle: 'Spearman ρ, PET map against its gene', onPick: k => { pet = k; setTab('one'); view = 'one'; showOne(); } });
    U.st.textContent = '';
    U.note.innerHTML = `Filled dots: p < 0.05 (the larger of the tests with each map's spatially matched random versions); hollow: not. ${overview.filter(r => r.t.p < 0.05).length} of ${overview.length} pass; about one would pass by chance. All regions; the release's own table (pilot-analyses/mrna_vs_pet_spearman.csv) also tests the 39 neocortical regions alone, where several fall away. Click a dot to open that receptor.`;
    csvButton(U, 'gene_vs_pet.csv', ['pet_map', 'gene', 'rho', 'p_spatial', 'n_units'], overview.map(r => [r.id, petGene(r.id), r.rho.toFixed(4), pShow(r.t), r.n]));
  }
  async function showMatrix() {
    U.pick.innerHTML = '';
    if (!matrix) {
      const genes = pets.map(petGene), cell = {}, vals = {};
      for (const g of genes) vals[g] = (await geneValues(g)).values;
      for (let a = 0; a < pets.length; a++) {
        U.st.textContent = `Testing PET map ${a + 1} of ${pets.length} against all ${genes.length} genes…`; await yieldUI();
        cell[pets[a]] = {};
        for (const g of genes) {
          const res = unitsCorr(C, vals[g], P.maps[pets[a]], 'genes', 'receptors');
          cell[pets[a]][g] = { r: res.r, t: await spatialP(C, vals[g], P.maps[pets[a]], 'genes', 'receptors', [], { ds: 'genes', name: g }, { ds: 'receptors', name: pets[a] }, res) };
        }
      }
      matrix = { genes, cell };
    }
    const [d] = plotDivs(U, 1, { wide: 760 });
    heatmap(d, pets, pets.map(petLabel), matrix.genes, matrix.genes, matrix.cell, { diagonal: true,
      onPick: (k, g) => { if (g === petGene(k)) { pet = k; setTab('one'); view = 'one'; showOne(); } } });
    U.st.textContent = '';
    const diag = pets.map(k => matrix.cell[k][petGene(k)].r), best = pets.filter(k => { const row = matrix.cell[k], own = Math.abs(row[petGene(k)].r); return matrix.genes.every(g => Math.abs(row[g].r) <= own + 1e-12); }).length;
    U.note.innerHTML = `Every PET map (rows) against every receptor gene (columns); the outlined diagonal is each PET map against its own gene. * p < 0.05 (the larger of the tests with each map's spatially matched random versions). A gene that truly stands in for its protein should match its own PET map better than the others do: here the own gene is the strongest in its row for ${best} of ${pets.length} PET maps (median ρ on the diagonal ${fmt(diag.slice().sort((a, b) => a - b)[Math.floor(diag.length / 2)], 2)}). Many maps share the broad cortex-against-subcortex pattern, so strong off-diagonal values are common. Click a diagonal cell to open that pair.`;
    const rows = []; for (const k of pets) for (const g of matrix.genes) rows.push([k, g, matrix.cell[k][g].r.toFixed(4), pShow(matrix.cell[k][g].t), g === petGene(k) ? 'own gene' : '']);
    csvButton(U, 'pet_by_gene_matrix.csv', ['pet_map', 'gene', 'rho', 'p_spatial', 'match'], rows);
  }
  const views = { one: showOne, all: showAll, matrix: showMatrix };
  const setTab = tabs(U.tabs, [['one', 'One PET map'], ['all', 'All 18 PET and SPECT maps'], ['matrix', 'Every PET map against every receptor gene']], v => { view = v; run(); });
  async function run() { try { await views[view](); } catch (e) { U.st.textContent = 'Could not draw this plot: ' + e.message; console.error(e); } }
  setTab('one'); await run();
}

// =====================================================================================
// PET against disorder maps
// =====================================================================================
async function mountPetDisorder(el) {
  const U = shell(el, 'PET against disorder maps',
    'Do disorders change the cortex most where a receptor or transporter is dense? The disorder maps are case-control effect sizes from the ENIGMA consortium, which cover 36 of the course regions; each PET map is compared over the regions both cover.');
  const C = await context();
  const [P, D] = await Promise.all([ds('receptors'), ds('disorders')]);
  const cov = await petCoverage();
  const pets = Object.keys(P.maps).sort((a, b) => petLabel(a).localeCompare(petLabel(b))), dis = Object.keys(D.maps);
  let pet = pets.includes('D2_flb457_hc55_sandiego') ? 'D2_flb457_hc55_sandiego' : pets[0], dz = dis.includes('Schizophrenia') ? 'Schizophrenia' : dis[0];
  let view = 'one', matrix = null;

  async function pair(k, d) {
    const x = P.maps[k], y = D.maps[d];
    const res = unitsCorr(C, x, y, 'receptors', 'disorders');
    return { res, t: await spatialP(C, x, y, 'receptors', 'disorders', [], { ds: 'receptors', name: k }, { ds: 'disorders', name: d }, res) };
  }
  async function showOne() {
    U.pick.innerHTML = select('pdPet', 'PET map', pets.map(k => [k, petLabel(k)]), pet) + select('pdDis', 'Disorder', dis.map(d => [d, d]), dz);
    U.pick.querySelector('#pdPet').addEventListener('change', e => { pet = e.target.value; showOne(); });
    U.pick.querySelector('#pdDis').addEventListener('change', e => { dz = e.target.value; showOne(); });
    U.st.textContent = 'Testing against spatially matched random maps…'; await yieldUI();
    const r = await pair(pet, dz);
    const [d] = plotDivs(U, 1);
    scatter(d, r.res, C, { title: `${petLabel(pet)} against ${dz}: ρ = ${fmt(r.res.r, 2)}, ${pEq(r.t)}, n = ${r.res.xs.length}`,
      xTitle: `${petLabel(pet)} density (tracer units)`, yTitle: `${dz}: case-control effect size`,
      hollow: lowCover(cov[pet], r.res), solidName: 'PET volume covers at least a quarter of the region', hollowName: 'PET volume covers less than a quarter of the region' });
    U.st.textContent = '';
    U.note.innerHTML = `The p-value comes from ${spText(r.t, 'PET map', escapeHTML(dz) + ' map')}. Hollow points: regions the PET volume barely reaches. <a href="../compare/?a=receptors:${encodeURIComponent(pet)}&b=disorders:${encodeURIComponent(dz)}">Open this pair on the Compare page</a>.`;
  }
  async function showMatrix() {
    U.pick.innerHTML = '';
    if (!matrix) {
      matrix = {};
      for (let a = 0; a < pets.length; a++) {
        U.st.textContent = `Testing PET map ${a + 1} of ${pets.length} against all ${dis.length} disorders…`; await yieldUI();
        matrix[pets[a]] = {};
        for (const d of dis) { const r = await pair(pets[a], d); matrix[pets[a]][d] = { r: r.res.r, t: r.t }; }
      }
    }
    const [d] = plotDivs(U, 1, { wide: 640 });
    heatmap(d, pets, pets.map(petLabel), dis, dis, matrix, { onPick: (k, x) => { pet = k; dz = x; setTab('one'); view = 'one'; showOne(); } });
    U.st.textContent = '';
    const n = pets.length * dis.length, sig = pets.reduce((s, k) => s + dis.filter(x => matrix[k][x].t.p < 0.05).length, 0);
    U.note.innerHTML = `* p < 0.05 (the larger of the tests with each map's spatially matched random versions). ${sig} of ${n} pairs pass; about ${Math.round(n * 0.05)} would pass by chance, so read a single star with care. Click a cell to open that pair.`;
    const rows = []; for (const k of pets) for (const x of dis) rows.push([k, x, matrix[k][x].r.toFixed(4), pShow(matrix[k][x].t)]);
    csvButton(U, 'pet_vs_disorders.csv', ['pet_map', 'disorder', 'rho', 'p_spatial'], rows);
  }
  const views = { one: showOne, matrix: showMatrix };
  const setTab = tabs(U.tabs, [['one', 'One pair'], ['matrix', 'Every PET map against every disorder']], v => { view = v; run(); });
  async function run() { try { await views[view](); } catch (e) { U.st.textContent = 'Could not draw this plot: ' + e.message; console.error(e); } }
  setTab('one'); await run();
}

// =====================================================================================
// Drug target maps against PET
// =====================================================================================
async function mountDrugPet(el) {
  const U = shell(el, 'Drug target maps against PET',
    'A drug target map is the average of its target genes’ expression maps: where the RNA is made, not where the drug binds. For drugs that act on a protein with a PET map, the PET map is a direct measurement to check it against.');
  const C = await context();
  const [P, Dr] = await Promise.all([ds('receptors'), ds('drugs')]);
  const cov = await petCoverage();
  const info = Dr.map_info || {};
  const targets = d => ((info[d] && info[d].targets) || '').split(';').map(s => s.trim()).filter(Boolean);
  const pets = Object.keys(P.maps).sort((a, b) => petLabel(a).localeCompare(petLabel(b)));
  const drugsFor = k => { const gs = petInfo(k) ? petInfo(k).genes : []; return Object.keys(Dr.maps).filter(d => targets(d).some(t => gs.includes(t))).sort(); };
  const withDrugs = pets.filter(k => drugsFor(k).length);
  let pet = withDrugs.includes('D2_flb457_hc55_sandiego') ? 'D2_flb457_hc55_sandiego' : withDrugs[0], drug = null, view = 'one', overview = null;

  async function pair(k, d) {
    const x = Dr.maps[d], y = P.maps[k];
    const res = unitsCorr(C, x, y, 'drugs', 'receptors');
    return { res, t: await spatialP(C, x, y, 'drugs', 'receptors', [], { ds: 'drugs', name: d }, { ds: 'receptors', name: k }, res) };
  }
  const dname = d => d.charAt(0) + d.slice(1).toLowerCase();
  async function showOne() {
    const list = drugsFor(pet);
    if (!list.includes(drug)) drug = list.includes('HALOPERIDOL') ? 'HALOPERIDOL' : list[0];
    U.pick.innerHTML = select('dpPet', 'PET map', withDrugs.map(k => [k, `${petLabel(k)} (${drugsFor(k).length} drugs)`]), pet) +
      select('dpDrug', 'Drug acting on it', list.map(d => [d, `${dname(d)} — ${targets(d).length} target gene${targets(d).length === 1 ? '' : 's'}`]), drug);
    U.pick.querySelector('#dpPet').addEventListener('change', e => { pet = e.target.value; showOne(); });
    U.pick.querySelector('#dpDrug').addEventListener('change', e => { drug = e.target.value; showOne(); });
    U.st.textContent = 'Testing against spatially matched random maps…'; await yieldUI();
    const r = await pair(pet, drug);
    const [d] = plotDivs(U, 1);
    scatter(d, r.res, C, { title: `${dname(drug)} map against ${petLabel(pet)}: ρ = ${fmt(r.res.r, 2)}, ${pEq(r.t)}, n = ${r.res.xs.length}`,
      xTitle: `${dname(drug)}: mean target-gene expression (z)`, yTitle: `${petLabel(pet)} density (tracer units)`,
      hollow: lowCover(cov[pet], r.res), solidName: 'PET volume covers at least a quarter of the region', hollowName: 'PET volume covers less than a quarter of the region' });
    U.st.textContent = '';
    const tg = targets(drug);
    U.note.innerHTML = `Target genes averaged for ${escapeHTML(dname(drug))}: ${escapeHTML(tg.join(', '))}.${tg.length === 1 ? ' With a single target, the drug map is that gene’s map, so this repeats the gene-against-PET comparison.' : ''} The p-value comes from ${spText(r.t, 'drug map', 'PET map')}. Hollow points: regions the PET volume barely reaches. <a href="../compare/?a=drugs:${encodeURIComponent(drug)}&b=receptors:${encodeURIComponent(pet)}">Open this pair on the Compare page</a>.`;
  }
  async function showAll() {
    U.pick.innerHTML = '';
    if (!overview) {
      overview = [];
      for (let a = 0; a < withDrugs.length; a++) {
        U.st.textContent = `Testing the drugs for PET map ${a + 1} of ${withDrugs.length}…`; await yieldUI();
        for (const d of drugsFor(withDrugs[a])) { const r = await pair(withDrugs[a], d); overview.push({ pet: withDrugs[a], drug: d, rho: r.res.r, t: r.t, k: targets(d).length }); }
      }
    }
    const [d] = plotDivs(U, 1), nar = narrow(d);
    const cats = withDrugs.map(k => nar ? short(petLabel(k), 22) : petLabel(k)), jit = (s => () => ((s = (s * 9301 + 49297) % 233280) / 233280 - 0.5) * 0.5)(7);
    const tr = (keep, name, symbol) => { const o = overview.filter(keep); return { type: 'scatter', mode: 'markers', name, x: o.map(r => r.rho),
      y: o.map(r => withDrugs.indexOf(r.pet) + jit()), customdata: o.map(r => [r.pet, r.drug]),
      text: o.map(r => `${dname(r.drug)} (${r.k} target gene${r.k === 1 ? '' : 's'}) against ${petLabel(r.pet)}<br>ρ = ${fmt(r.rho, 2)}, ${pEq(r.t)}`),
      marker: { size: 8, color: COL.main, symbol, opacity: 0.85, line: { width: 1.2, color: COL.main } }, hovertemplate: '%{text}<extra></extra>' }; };
    Plotly().react(d, [tr(r => r.t.p < 0.05, 'p < 0.05', 'circle'), tr(r => !(r.t.p < 0.05), 'not significant', 'circle-open')],
      { ...LAYOUT, height: 130 + 34 * withDrugs.length, margin: { l: nar ? 120 : 230, r: 10, t: 20, b: 85 }, legend: { orientation: 'h', x: 0, y: 0, yref: 'container', yanchor: 'bottom' },
        xaxis: { ...AX, range: [-1, 1], title: { text: nar ? 'Spearman ρ' : 'Spearman ρ, drug target map against the PET map', font: { size: nar ? 11 : 12 } } },
        yaxis: { ...AX, tickvals: withDrugs.map((_, i) => i), ticktext: cats, autorange: 'reversed', tickfont: { size: nar ? 9 : 11 } } }, CFG);
    d.on('plotly_click', ev => { const c = ev.points[0] && ev.points[0].customdata; if (c) { pet = c[0]; drug = c[1]; setTab('one'); view = 'one'; showOne(); } });
    U.st.textContent = '';
    U.note.innerHTML = `One point per drug whose curated targets include the PET map's protein (${overview.length} pairs). p: the larger of the tests with each map's spatially matched random versions. Drugs with many targets average many genes, so their maps drift from any one receptor; drugs with one target repeat the gene-against-PET comparison. Click a point to open it.`;
    csvButton(U, 'drug_maps_vs_pet.csv', ['pet_map', 'drug', 'n_target_genes', 'rho', 'p_spatial'], overview.map(r => [r.pet, r.drug, r.k, r.rho.toFixed(4), pShow(r.t)]));
  }
  const views = { one: showOne, all: showAll };
  const setTab = tabs(U.tabs, [['one', 'One drug'], ['all', 'Every drug against its PET map']], v => { view = v; run(); });
  async function run() { try { await views[view](); } catch (e) { U.st.textContent = 'Could not draw this plot: ' + e.message; console.error(e); } }
  setTab('one'); await run();
}

const MOUNT = { 'dti-fc': mountDtiFc, 'gene-pet': mountGenePet, 'pet-disorder': mountPetDisorder, 'drug-pet': mountDrugPet };
for (const el of document.querySelectorAll('[data-pair]')) {
  const f = MOUNT[el.dataset.pair];
  if (f) f(el).then(() => {
    // A link to #dti-fc and the like lands before the map above it has drawn; go there again once it has.
    if (location.hash === '#' + el.id) setTimeout(() => el.scrollIntoView({ block: 'start' }), 600);
  }).catch(err => { el.innerHTML = `<p class="status error">Could not load this comparison: ${escapeHTML(err.message)}</p>`; console.error(err); });
}
