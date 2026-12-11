// Compare two maps: any map from any dataset (or any gene in the repository)
// against any other, over the regions both cover.
// SPDX-License-Identifier: MIT
import { ROOT } from './site.js';
import { loadIndex, loadDataset, repoGene, loadRepoIndex, loadAllRepoShards, spearman, pearson, paired, corrP,
  rng, shuffle, isCortex, downloadCSV, escapeHTML, fmt, fmtP } from './data.js';
import { mapWidget } from './brainmap.js';

const app = document.getElementById('compare');
const index = await loadIndex();
const params = new URLSearchParams(location.search);
const usable = index.datasets.filter(d => d.id !== 'regions');

app.innerHTML = `
  <div class="grid-2">
    ${['a', 'b'].map(s => `<div class="panel"><h2>Map ${s.toUpperCase()}</h2>
      <div class="controls">
        <div><label for="ds-${s}">Dataset</label><select id="ds-${s}">${usable.map(d => `<option value="${d.id}">${escapeHTML(d.title)}</option>`).join('')}</select></div>
        <div><label for="map-${s}">Map (type to search; for genes, any of 20,736)</label><input id="map-${s}" type="search" list="list-${s}" autocomplete="off" style="min-width:240px"><datalist id="list-${s}"></datalist></div>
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
  <div class="panel">
    <h2>Is this correlation unusual?</h2>
    <p class="muted">Brain maps are smooth: neighbouring regions have similar values, so two unrelated maps often correlate by chance. A p-value assumes each region is independent, which they are not. Two checks help:</p>
    <ol class="muted small">
      <li><strong>Genome rank.</strong> Correlate map B with every gene in the Allen repository over the same regions. If map A is a gene that beats 95% of all genes, the link stands out from what any smooth gene map would give.</li>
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
const widgets = { a: mapWidget(app.querySelector('#mapview-a'), { regions: index.regions }), b: mapWidget(app.querySelector('#mapview-b'), { regions: index.regions }) };

async function setDataset(s, id) {
  app.querySelector('#ds-' + s).value = id;
  side[s].ds = await loadDataset(id);
  const names = Object.keys(side[s].ds.maps);
  app.querySelector('#list-' + s).innerHTML = names.map(n => `<option value="${escapeHTML(n)}">${escapeHTML((side[s].ds.map_labels || {})[n] || '')}</option>`).join('');
}
async function setMap(s, name) {
  const ds = side[s].ds;
  let vals = ds.maps[name];
  if (!vals) { const hit = Object.keys(ds.maps).find(k => k.toLowerCase() === String(name).toLowerCase()); if (hit) { name = hit; vals = ds.maps[hit]; } }
  if (!vals && ds.repository) { const g = await repoGene(name); if (g) { name = g.symbol; vals = g.values; } }
  if (!vals) { st.textContent = `No map called “${name}” in ${ds.title}.`; return false; }
  side[s].name = name; side[s].values = vals;
  app.querySelector('#map-' + s).value = name;
  await widgets[s].update(vals, { scale: ds.scale, label: (ds.map_labels || {})[name] || name, unit: ds.unit });
  return true;
}
function keepFn() {
  const set = app.querySelector('#set').value;
  if (set === 'all') return () => true;
  return i => (set === 'cortex') === isCortex(index.groups[index.regions[i]]);
}
function corr(x, y) { return app.querySelector('#method').value === 'pearson' ? pearson(x, y) : spearman(x, y); }
let current = null;
function analyse() {
  const A = side.a, B = side.b;
  if (!A.values || !B.values) return;
  const p = paired(A.values, B.values, keepFn());
  const r = corr(p.xs, p.ys), n = p.xs.length;
  current = { ...p, r, n };
  const sym = app.querySelector('#method').value === 'pearson' ? 'r' : 'ρ';
  const groups = [...new Set(p.idx.map(i => index.groups[index.regions[i]]))];
  const traces = groups.map(g => {
    const ii = p.idx.map((i, k) => [i, k]).filter(([i]) => index.groups[index.regions[i]] === g);
    return { type: 'scatter', mode: 'markers', name: g, x: ii.map(([, k]) => p.xs[k]), y: ii.map(([, k]) => p.ys[k]), text: ii.map(([i]) => index.regions[i]),
      marker: { size: 9, line: { width: 1, color: '#0b1a29' } }, hovertemplate: '%{text}<br>A %{x:.3f}<br>B %{y:.3f}<extra></extra>' };
  });
  window.Plotly.react('scatter', traces, {
    height: 460, margin: { l: 60, r: 10, t: 30, b: 55 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' },
    title: { text: `${sym} = ${fmt(r, 2)}, n = ${n}`, font: { size: 15 } },
    xaxis: { title: `A: ${A.name} (${A.ds.unit})`, gridcolor: 'rgba(255,255,255,0.1)' }, yaxis: { title: `B: ${B.name} (${B.ds.unit})`, gridcolor: 'rgba(255,255,255,0.1)' },
    legend: { font: { size: 10 } } }, { displaylogo: false, responsive: true, toImageButtonOptions: { filename: `compare_${A.name}_${B.name}` } });
  const pval = corrP(r, n);
  app.querySelector('#stats').innerHTML = `<table><caption>Summary</caption><tbody>
    <tr><th>Map A</th><td>${escapeHTML(A.ds.title)}: ${escapeHTML(A.name)}</td></tr>
    <tr><th>Map B</th><td>${escapeHTML(B.ds.title)}: ${escapeHTML(B.name)}</td></tr>
    <tr><th>Regions used</th><td>${n} (${escapeHTML(app.querySelector('#set').selectedOptions[0].text.toLowerCase())})</td></tr>
    <tr><th>Spearman ρ</th><td>${fmt(spearman(p.xs, p.ys), 3)}</td></tr>
    <tr><th>Pearson r</th><td>${fmt(pearson(p.xs, p.ys), 3)}</td></tr>
    <tr><th>p (assumes independent regions)</th><td>${fmtP(pval)}</td></tr></tbody></table>
    <p class="small muted">Some regions share an atlas source in the DTI, connectivity, rhythm and disorder data, so they are not independent points. Report n and treat p as a rough guide.</p>`;
  st.textContent = '';
  const q = new URLSearchParams({ a: A.ds.id + ':' + A.name, b: B.ds.id + ':' + B.name });
  if (app.querySelector('#set').value !== 'all') q.set('set', app.querySelector('#set').value);
  history.replaceState(null, '', '?' + q);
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
  const rs = [];
  for (const g of pool) {
    const p = paired(g.values, side.b.values, keep);
    if (p.xs.length >= 5) rs.push(corr(p.xs, p.ys));
  }
  const ra = Math.abs(current.r);
  const weaker = rs.filter(x => Math.abs(x) < ra).length / rs.length * 100;
  const sorted = rs.slice().sort((a, b) => b - a);
  ns.innerHTML = `Map A’s correlation with map B (|${fmt(current.r, 3)}|) is stronger than that of <strong>${weaker.toFixed(1)}%</strong> of ${rs.length.toLocaleString()} genes. ` +
    `The genes that follow map B most closely: ${pool.length ? topGenes(pool, rs, sorted) : ''}.`;
  window.Plotly.react('nullPlot', [{ type: 'histogram', x: rs, nbinsx: 60, marker: { color: '#3aa0e6' }, name: 'genes' }], {
    height: 300, margin: { l: 55, r: 10, t: 10, b: 45 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' },
    xaxis: { title: 'correlation of each gene with map B', gridcolor: 'rgba(255,255,255,0.1)' }, yaxis: { title: 'genes', gridcolor: 'rgba(255,255,255,0.1)' },
    shapes: [{ type: 'line', x0: current.r, x1: current.r, yref: 'paper', y0: 0, y1: 1, line: { color: '#f2c14e', width: 3 } }],
    annotations: [{ x: current.r, yref: 'paper', y: 1, text: 'map A', showarrow: false, font: { color: '#f2c14e' }, yanchor: 'bottom' }] }, { displaylogo: false, responsive: true });
});
function topGenes(pool, rs) {
  const pairs = rs.map((r, i) => [r, pool[i].symbol]).sort((a, b) => b[0] - a[0]);
  return pairs.slice(0, 5).map(([r, s]) => `${s} (${fmt(r, 2)})`).join(', ') + '; most opposite: ' + pairs.slice(-3).reverse().map(([r, s]) => `${s} (${fmt(r, 2)})`).join(', ');
}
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
  app.querySelector('#map-' + s).addEventListener('change', async e => { if (await setMap(s, e.target.value)) analyse(); });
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
