// Compare two maps: any map from any dataset (or any gene in the repository)
// against any other, over the regions both cover.
// SPDX-License-Identifier: MIT
import { ROOT } from './site.js';
import { loadIndex, loadDataset, repoGene, loadRepoIndex, loadAllRepoShards, spearman, pearson, paired, corrP,
  loadSpatialNulls, loadDistances, spatialLookup, effectiveN, loadDuplicateGroups, collapseGroups, collapsePair,
  rng, shuffle, isCortex, downloadCSV, escapeHTML, fmt, fmtP } from './data.js';
import { mapWidget } from './brainmap.js';
import { itemsFor, makePicker } from './catalog.js';

const app = document.getElementById('compare');
const index = await loadIndex();
const params = new URLSearchParams(location.search);
const usable = index.datasets.filter(d => d.id !== 'regions');

app.innerHTML = `
  <div class="grid-2">
    ${['a', 'b'].map(s => `<div class="panel"><h2>Map ${s.toUpperCase()}</h2>
      <div class="controls">
        <div><label for="ds-${s}">Dataset</label><select id="ds-${s}">${usable.map(d => `<option value="${d.id}">${escapeHTML(d.title)}</option>`).join('')}</select></div>
      </div>
      <div class="controls"><div id="pick-${s}" style="display:contents"></div>
        <div class="repo-${s}" hidden><label for="gene-${s}">Or any gene (20,736)</label><span style="display:flex;gap:6px"><input id="gene-${s}" type="search" list="glist-${s}" autocomplete="off" placeholder="e.g. GRIA2" style="width:130px"><datalist id="glist-${s}"></datalist><button class="secondary" id="geneBtn-${s}">Show</button></span></div>
      </div><div id="mapview-${s}"></div></div>`).join('')}
  </div>
  <div class="panel">
    <div class="controls">
      <div><label for="set">Regions</label><select id="set">
        <option value="all">All regions both maps cover</option><option value="cortex">Cortex only</option><option value="sub">Outside the cortex only</option></select></div>
      <div><label for="method">Correlation</label><select id="method"><option value="spearman">Spearman ρ (ranks; recommended)</option><option value="pearson">Pearson r</option></select></div>
      <button id="csv" class="secondary">Download paired values (CSV)</button>
      <button id="link" class="secondary">Copy link to this comparison</button>
    </div>
    <p class="status" id="status" role="status"></p>
    <div class="grid-2">
      <div><div id="scatter" class="plot" style="min-height:460px"></div></div>
      <div id="stats"></div>
    </div>
  </div>
  <div class="panel" id="chance">
    <h2>Is this correlation unusual?</h2>
    <p class="muted">Brain maps are smooth: neighbouring regions have similar values, so two unrelated maps often correlate by chance. A p-value assumes each region is independent, which they are not. Two checks help:</p>
    <ol class="muted small">
      <li><strong>Genome rank.</strong> Correlate map B with every gene in the Allen repository over the same regions, and count the genes map A beats in its own direction: a positive correlation is compared with how many genes it is higher than, a negative one with how many it is more negative than. Beating 95% of genes means the link stands out from what any smooth gene map would give.</li>
      <li><strong>Shuffled regions.</strong> Shuffle map A across regions 5,000 times. This ignores smoothness, so it is optimistic; treat it as a lower bound on how surprising the result is.</li>
    </ol>
    <div class="controls"><div><label for="pool">Genes to compare against</label><select id="pool"><option value="stable">Well-measured genes (stability ≥ 0.5, detected ≥ 50%)</option><option value="all">All 20,736 genes</option></select></div>
      <button id="genome">Run genome rank</button><button id="perm" class="secondary">Run shuffled-regions test</button></div>
    <p class="status" id="nullStatus" role="status"></p>
    <div id="nullPlot" class="plot" style="min-height:0"></div>
    <p class="small muted">A spatial null that keeps each map’s smoothness (spin or variogram tests) needs region coordinates, which are not in this release; it is planned for a later release. The pilot analyses in the downloads used one.</p>
  </div>`;

const st = app.querySelector('#status');
const side = { a: { ds: null, name: null, values: null }, b: { ds: null, name: null, values: null } };
const pickers = {};
for (const s of ['a', 'b']) pickers[s] = makePicker(app.querySelector('#pick-' + s), { id: 'map-' + s, label: 'Map', onChange: async n => { if (await setMap(s, n)) analyse(); } });
const widgets = { a: mapWidget(app.querySelector('#mapview-a'), { regions: index.regions }), b: mapWidget(app.querySelector('#mapview-b'), { regions: index.regions }) };

async function setDataset(s, id) {
  app.querySelector('#ds-' + s).value = id;
  side[s].ds = await loadDataset(id);
  pickers[s].setItems(itemsFor(side[s].ds, index));
  app.querySelector('.repo-' + s).hidden = !side[s].ds.repository;
}
function mapLabel(s, name) { const it = pickers[s].item(name); return it ? (it.short || it.label) : name; }
async function setMap(s, name) {
  const ds = side[s].ds;
  let vals = ds.maps[name];
  if (!vals) { const hit = Object.keys(ds.maps).find(k => k.toLowerCase() === String(name).toLowerCase()); if (hit) { name = hit; vals = ds.maps[hit]; } }
  if (!vals && ds.repository) { const g = await repoGene(name); if (g) { name = g.symbol; vals = g.values; } }
  if (!vals) { st.textContent = `No map called “${name}” in ${ds.title}.`; return false; }
  side[s].name = name; side[s].values = vals;
  pickers[s].set(name);
  // On a connectivity map the seed region has no value of its own; show it in violet, not as no data.
  const seed = (ds.id === 'wiring' || ds.id === 'connectivity') ? index.regions.indexOf(name) : -1;
  await widgets[s].update(vals, { scale: ds.scale, label: mapLabel(s, name), unit: ds.unit, seed: seed >= 0 ? seed : null });
  return true;
}
function keepFn() {
  const set = app.querySelector('#set').value;
  if (set === 'all') return () => true;
  return i => (set === 'cortex') === isCortex(index.groups[index.regions[i]]);
}
function corr(x, y) { return app.querySelector('#method').value === 'pearson' ? pearson(x, y) : spearman(x, y); }
let current = null;
async function analyse() {
  const A = side.a, B = side.b;
  if (!A.values || !B.values) return;
  // Regions that carry one measurement between them are averaged to a single point first:
  // three regions sharing one Allen sample set are one observation, not three.
  const p0 = paired(A.values, B.values, keepFn());
  let p = p0, merged = 0;
  try {
    const dupes = await loadDuplicateGroups();
    const keep = new Set(p0.idx);
    const groups = collapseGroups(dupes, A.values.length, A.ds.id, B.ds.id)
      .map(g => g.filter(i => keep.has(i))).filter(g => g.length);
    const col = collapsePair(A.values, B.values, groups);
    merged = col.groups.reduce((s, g) => s + (g.length - 1), 0);
    p = { xs: col.xs, ys: col.ys, idx: col.groups.map(g => g[0]), groups: col.groups };
  } catch { p = p0; merged = 0; }
  const r = corr(p.xs, p.ys), n = p.xs.length;
  current = { ...p, r, n };
  const sym = app.querySelector('#method').value === 'pearson' ? 'r' : 'ρ';
  const groups = [...new Set(p.idx.map(i => index.groups[index.regions[i]]))];
  const traces = groups.map(g => {
    const ii = p.idx.map((i, k) => [i, k]).filter(([i]) => index.groups[index.regions[i]] === g);
    return { type: 'scatter', mode: 'markers', name: g, x: ii.map(([, k]) => p.xs[k]), y: ii.map(([, k]) => p.ys[k]), text: ii.map(([, k]) => (p.groups ? p.groups[k].map(j => index.regions[j]).join(' + ') : index.regions[p.idx[k]])),
      marker: { size: 9, line: { width: 1, color: '#0b1a29' } }, hovertemplate: '%{text}<br>A %{x:.3f}<br>B %{y:.3f}<extra></extra>' };
  });
  window.Plotly.react('scatter', traces, {
    height: 460, margin: { l: 60, r: 10, t: 30, b: 55 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' },
    title: { text: `${sym} = ${fmt(r, 2)}, n = ${n}`, font: { size: 15 } },
    xaxis: { title: `A: ${mapLabel('a', A.name)} (${A.ds.unit})`, gridcolor: 'rgba(255,255,255,0.1)' }, yaxis: { title: `B: ${mapLabel('b', B.name)} (${B.ds.unit})`, gridcolor: 'rgba(255,255,255,0.1)' },
    legend: { font: { size: 10 } } }, { displaylogo: false, responsive: true, toImageButtonOptions: { filename: `compare_${A.name}_${B.name}` } });
  const pval = corrP(r, n);
  const rho = spearman(p.xs, p.ys);
  // Both p-values, labelled by what they assume rather than by their method.
  let sp = null, spNote = '';
  try {
    const nulls = await loadSpatialNulls();
    sp = spatialLookup(nulls, { ds: A.ds.id, name: A.name }, { ds: B.ds.id, name: B.name });
    if (sp) {
      spNote = 'measured against 1,000 surrogate maps with the same spatial smoothness';
    } else {
      const { M } = await loadDistances();
      const idx = p0.idx || null;
      if (idx && idx.length > 4) {
        // effectiveN indexes the full 62-region arrays through idx
        const ne = effectiveN(A.values, B.values, M, idx);
        sp = { pSpatial: corrP(rho, Math.round(ne)), nEffective: ne, approx: true };
        spNote = 'approximate: the regions are worth about ' + ne.toFixed(0) +
                 ' independent observations, and the p-value is recomputed on that';
      }
    }
  } catch { sp = null; }
  // Decision F, December 2026: always show the other region set too. Restricting to cortex does
  // not systematically shrink a correlation; it can strengthen it or flip its sign, and that the
  // two answers differ is itself the result. Measured over 11,400 pairs: the median |rho| is
  // 0.222 over all regions and 0.220 over the 39 neocortical ones, but 53.5% of the pairs
  // reaching 0.5 over all regions fall below 0.5 inside cortex, and 23.4% change sign.
  let otherRow = '';
  try {
    const setNow = app.querySelector('#set').value;
    const otherKeep = setNow === 'cortex'
      ? (() => true)
      : (i => isCortex(index.groups[index.regions[i]]));
    const otherLabel = setNow === 'cortex' ? 'all regions' : 'the 39 neocortical regions only';
    const q0 = paired(A.values, B.values, otherKeep);
    if (q0.xs.length > 4) {
      const dupes = await loadDuplicateGroups();
      const keep2 = new Set(q0.idx);
      const g2 = collapseGroups(dupes, A.values.length, A.ds.id, B.ds.id)
        .map(g => g.filter(i => keep2.has(i))).filter(g => g.length);
      const c2 = collapsePair(A.values, B.values, g2);
      const r2 = corr(c2.xs, c2.ys);
      const flip = Math.sign(r2) !== Math.sign(r) ? ' <strong>(opposite sign)</strong>' : '';
      otherRow = `<tr><th>Same comparison over ${otherLabel}</th><td>${sym} = ${fmt(r2, 3)}, n = ${c2.xs.length}${flip}</td></tr>`;
    }
  } catch { otherRow = ''; }

  const spRow = sp
    ? `<tr><th>p (allowing for the fact that they are not)</th><td>${fmtP(sp.pSpatial)}${sp.approx ? ' <span class="small muted">approx.</span>' : ''}</td></tr>`
    : '';
  // How many independent observations the regions are worth, reported on every readout.
  let neRow = '';
  if (sp && Number.isFinite(sp.nEffective)) {
    neRow = `<tr><th>Independent observations they are worth</th><td>about ${sp.nEffective.toFixed(0)} of the ${n}`
      + `${sp.nEffective < n * 0.85 ? ', because neighbouring regions repeat each other' : ''}</td></tr>`;
  } else {
    try {
      const { M } = await loadDistances();
      const idx2 = p.idx || null;
      if (idx2 && idx2.length > 4) {
        const ne2 = effectiveN(A.values, B.values, M, idx2);
        neRow = `<tr><th>Independent observations they are worth</th><td>about ${ne2.toFixed(0)} of the ${n}</td></tr>`;
      }
    } catch { neRow = ''; }
  }
  app.querySelector('#stats').innerHTML = `<table><caption>Summary</caption><tbody>
    <tr><th>Map A</th><td>${escapeHTML(A.ds.title)}: ${escapeHTML(mapLabel('a', A.name))}</td></tr>
    <tr><th>Map B</th><td>${escapeHTML(B.ds.title)}: ${escapeHTML(mapLabel('b', B.name))}</td></tr>
    <tr><th>Regions used</th><td>${n} (${escapeHTML(app.querySelector('#set').selectedOptions[0].text.toLowerCase())})${merged ? `, after merging ${merged + (merged === 1 ? ' region that shares' : ' regions that share')} a measurement with another` : ''}</td></tr>
    <tr><th>Spearman ρ</th><td>${fmt(rho, 3)}</td></tr>
    <tr><th>Pearson r</th><td>${fmt(pearson(p.xs, p.ys), 3)}</td></tr>
    <tr><th>p (assuming the regions are independent)</th><td>${fmtP(pval)}</td></tr>
    ${spRow}${neRow}${otherRow}</tbody></table>
    <p class="small muted">The two p-values differ because the regions are not independent: neighbouring
    regions carry similar values, so the first one is too small.${spNote ? ' The second is ' + spNote + '.' : ''}
    Over the 11,400 gene-against-map pairs the release has tested, 41.2% are significant on the first
    and 22.6% on the second. <a href="../../learn/spatial-nulls/">Why this happens</a>.
    Some regions also share an atlas source in the DTI, connectivity, rhythm and disorder data, so they
    are not separate measurements; report n. Restricting to cortex is not a test that a correlation
    passes or fails: across the 11,400 pairs the typical strength is the same either way, but a quarter
    of pairs change sign, so when the two rows disagree the honest conclusion is that the data cannot
    tell you which answer is right.</p>`;
  st.textContent = '';
  const q = new URLSearchParams({ a: A.ds.id + ':' + A.name, b: B.ds.id + ':' + B.name });
  if (app.querySelector('#set').value !== 'all') q.set('set', app.querySelector('#set').value);
  history.replaceState(null, '', '?' + q + location.hash);
  app.querySelector('#nullStatus').textContent = ''; window.Plotly.purge('nullPlot');
}

let genome = null;
app.querySelector('#genome').addEventListener('click', async () => {
  if (!current) return;
  const ns = app.querySelector('#nullStatus');
  if (!genome) {
    ns.textContent = 'Loading the gene repository (about 7 MB, once)…';
    genome = await loadAllRepoShards((i, n) => { ns.textContent = `Loading the gene repository… ${i} of ${n} files`; });
  }
  const pool = app.querySelector('#pool').value === 'stable' ? genome.filter(g => g.stability >= 0.5 && g.detected >= 0.5) : genome;
  ns.textContent = `Correlating map B with ${pool.length.toLocaleString()} genes…`;
  await new Promise(r => setTimeout(r, 20));
  const keep = keepFn();
  const selfSym = side.a.ds.id === 'genes' ? String(side.a.name).toUpperCase() : null;
  const res = [];  // [correlation, symbol] for every gene with enough regions (map A's own gene left out)
  for (const g of pool) {
    if (g.symbol.toUpperCase() === selfSym) continue;
    const p = paired(g.values, side.b.values, keep);
    if (p.xs.length >= 5) res.push([corr(p.xs, p.ys), g.symbol]);
  }
  const rs = res.map(x => x[0]), n = rs.length, r = current.r;
  // One-sided, in the direction of map A's correlation: a positive r is compared with how many genes it is higher than;
  // a negative r with how many genes it is more negative than.
  const pos = r >= 0;
  const beaten = rs.filter(x => pos ? x < r : x > r).length;
  const pct = beaten / n * 100;
  const sorted = res.slice().sort((x, y) => y[0] - x[0]);
  const sym = app.querySelector('#method').value === 'pearson' ? 'r' : 'ρ';
  ns.innerHTML = `Map A’s correlation with map B (${sym} = ${fmt(r, 3)}) is <strong>${pos ? 'higher' : 'more negative'} than that of ${pct.toFixed(1)}%</strong> of ${n.toLocaleString()} genes ` +
    `(${beaten.toLocaleString()} genes${selfSym ? ', not counting ' + selfSym + ' itself' : ''}); ${(100 - pct).toFixed(1)}% are ${pos ? 'as high or higher' : 'as negative or more negative'}. ` +
    `Genes most positively correlated with map B: ${sorted.slice(0, 5).map(([v, g]) => `${g} (${fmt(v, 2)})`).join(', ')}; most negatively: ${sorted.slice(-3).reverse().map(([v, g]) => `${g} (${fmt(v, 2)})`).join(', ')}.`;
  // Two histograms on identical bins: genes map A beats (blue) and the rest (grey), so the blue share is the percentage above.
  // Bins are laid out so that map A's correlation falls exactly on a bin edge: no bar straddles the line.
  const lo = Math.min(...rs, r), hi = Math.max(...rs, r), size = (hi - lo) / 60 || 0.01;
  const bins = { start: r - (Math.floor((r - lo) / size) + 1) * size, end: hi + size, size };
  const beat = rs.filter(x => pos ? x < r : x > r), rest = rs.filter(x => pos ? x >= r : x <= r);
  window.Plotly.react('nullPlot', [
    { type: 'histogram', x: beat, xbins: bins, autobinx: false, marker: { color: '#3aa0e6' }, name: `${pos ? 'lower' : 'less negative'} than map A (${pct.toFixed(1)}%)` },
    { type: 'histogram', x: rest, xbins: bins, autobinx: false, marker: { color: '#8a97a6' }, name: `${pos ? 'as high or higher' : 'as negative or more negative'} (${(100 - pct).toFixed(1)}%)` }], {
    barmode: 'stack', height: 320, margin: { l: 55, r: 10, t: 10, b: 45 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' },
    legend: { orientation: 'h', y: 1.12 },
    xaxis: { title: 'correlation of each gene with map B', gridcolor: 'rgba(255,255,255,0.1)', zerolinecolor: '#999' }, yaxis: { title: 'genes', gridcolor: 'rgba(255,255,255,0.1)' },
    shapes: [{ type: 'line', x0: r, x1: r, yref: 'paper', y0: 0, y1: 1, line: { color: '#f2c14e', width: 3 } }],
    annotations: [{ x: r, yref: 'paper', y: 0.95, text: 'map A', showarrow: false, font: { color: '#f2c14e' }, xanchor: pos ? 'left' : 'right' }] }, { displaylogo: false, responsive: true });
  window.__genomeCheck = { n, beaten, pct, r };
});
app.querySelector('#perm').addEventListener('click', () => {
  if (!current) return;
  const rand = rng(332), N = 5000;
  let extreme = 0; const rs = [];
  for (let k = 0; k < N; k++) { const r = corr(shuffle(current.xs, rand), current.ys); rs.push(r); if (Math.abs(r) >= Math.abs(current.r)) extreme++; }
  app.querySelector('#nullStatus').innerHTML = `Shuffled regions: ${extreme} of ${N.toLocaleString()} shuffles gave a correlation at least as strong (p ≈ ${((extreme + 1) / (N + 1)).toFixed(4)}). This ignores smoothness, so the true chance level is higher.`;
  window.Plotly.react('nullPlot', [{ type: 'histogram', x: rs, nbinsx: 60, marker: { color: '#9fb8d1' } }], {
    height: 300, margin: { l: 55, r: 10, t: 10, b: 45 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' },
    xaxis: { title: 'correlation after shuffling regions', gridcolor: 'rgba(255,255,255,0.1)' }, yaxis: { title: 'shuffles', gridcolor: 'rgba(255,255,255,0.1)' },
    shapes: [{ type: 'line', x0: current.r, x1: current.r, yref: 'paper', y0: 0, y1: 1, line: { color: '#f2c14e', width: 3 } }] }, { displaylogo: false, responsive: true });
});

for (const s of ['a', 'b']) {
  app.querySelector('#ds-' + s).addEventListener('change', async e => { await setDataset(s, e.target.value); await setMap(s, Object.keys(side[s].ds.maps)[0]); analyse(); });
  const gi = app.querySelector('#gene-' + s);
  gi.addEventListener('input', async () => {
    const q = gi.value.trim().toUpperCase(); if (q.length < 2) return;
    const r = await loadRepoIndex();
    app.querySelector('#glist-' + s).innerHTML = r.genes.filter(e => e[0].startsWith(q)).slice(0, 40).map(e => `<option value="${e[0]}">${escapeHTML(e[1])}</option>`).join('');
  });
  const showGene = async () => { if (gi.value.trim() && await setMap(s, gi.value.trim())) analyse(); };
  app.querySelector('#geneBtn-' + s).addEventListener('click', showGene);
  gi.addEventListener('keydown', e => { if (e.key === 'Enter') showGene(); });
}
app.querySelector('#set').addEventListener('change', analyse);
app.querySelector('#method').addEventListener('change', analyse);
app.querySelector('#csv').addEventListener('click', () => {
  if (!current) return;
  downloadCSV(`compare_${side.a.name}_${side.b.name}.csv`.replace(/[^\w.-]+/g, '_'), ['region', 'group', 'A: ' + side.a.name, 'B: ' + side.b.name],
    current.idx.map((i, k) => [index.regions[i], index.groups[index.regions[i]], current.xs[k], current.ys[k]]));
});
app.querySelector('#link').addEventListener('click', async () => { try { await navigator.clipboard.writeText(location.href); st.textContent = 'Link copied.'; } catch { st.textContent = location.href; } });

const [aDs, aMap] = (params.get('a') || 'genes:PVALB').split(/:(.*)/s);
const [bDs, bMap] = (params.get('b') || 'functions:vision').split(/:(.*)/s);
if (params.get('set')) app.querySelector('#set').value = params.get('set');
await setDataset('a', usable.some(d => d.id === aDs) ? aDs : 'genes');
await setDataset('b', usable.some(d => d.id === bDs) ? bDs : 'functions');
await setMap('a', aMap || Object.keys(side.a.ds.maps)[0]) || await setMap('a', Object.keys(side.a.ds.maps)[0]);
await setMap('b', bMap || Object.keys(side.b.ds.maps)[0]) || await setMap('b', Object.keys(side.b.ds.maps)[0]);
analyse();
loadRepoIndex();
if (location.hash === '#chance') document.getElementById('chance').scrollIntoView();
