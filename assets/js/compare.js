// Compare two maps: any map from any dataset (or any gene in the repository)
// against any other, over the regions both cover.
// SPDX-License-Identifier: MIT
//
// Statistics follow the correlation-adequacy audit of 14 December 2026
// (Reports/Background Reading/comprehensive/MATH/CORRELATION ADEQUACY):
//  - the p-value shown is a spatial one: from 200 spatially matched random maps of each map,
//    shipped with the release and generated over the regions compared (and the release's
//    1,000-surrogate test for course genes against fMRI, PET and disorder maps over all
//    regions); the largest of the available tests is reported, and an effective-sample-size
//    approximation is used only when no surrogates fit;
//  - the effective sample size is computed on merged units, one point per measurement;
//  - DTI wiring maps have distance from the seed removed before correlating;
//  - pairings built from the same data (genes and drug maps; rhythm bands with each other)
//    are not offered, and identical maps are listed once.
import { ROOT, in3D } from './site.js';
import { loadIndex, loadDataset, repoGene, loadRepoIndex, loadAllRepoShards, spearman, pearson, paired, corrP,
  loadSpatialNulls, loadDistances, spatialLookup, loadDuplicateGroups, collapseGroups, collapsePair,
  unitDistances, effectiveNUnits, smallestDetectable, corrAdjusted, surrogatesFor, surrogatesOver, surrogateP, notOffered, mapUnit,
  rng, shuffle, isCortex, downloadCSV, escapeHTML, fmt, fmtP } from './data.js';
import { mapWidget } from './brainmap.js';
import { itemsFor, makePicker, seedName } from './catalog.js';

const app = document.getElementById('compare');
const index = await loadIndex();
const params = new URLSearchParams(location.search);
const usable = index.datasets.filter(d => d.id !== 'regions');
const titleOf = id => (usable.find(d => d.id === id) || {}).title || id;
const N = index.regions.length;
const [dupes, dist] = await Promise.all([loadDuplicateGroups(), loadDistances()]);
const M = dist.M;

app.innerHTML = `
  <div class="grid-2">
    ${['a', 'b'].map(s => `<div class="panel"><h2>Map ${s.toUpperCase()}</h2>
      <div class="controls">
        <div><label for="ds-${s}">Dataset</label><select id="ds-${s}">${usable.map(d => `<option value="${d.id}">${escapeHTML(d.title)}</option>`).join('')}</select></div>
      </div>
      ${s === 'b' ? '<p class="small muted" id="notOfferedNote"></p>' : ''}
      <div class="controls"><div id="pick-${s}" style="display:contents"></div>
        <div class="repo-${s}" hidden><label for="gene-${s}">Or any gene (20,736)</label><span style="display:flex;gap:6px"><input id="gene-${s}" type="search" list="glist-${s}" autocomplete="off" placeholder="e.g. GRIA2" style="width:130px"><datalist id="glist-${s}"></datalist><button class="secondary" id="geneBtn-${s}">Show</button></span></div>
      </div>${s === 'b' ? `
      <div class="controls best-b"><div><span class="small muted" style="display:block;margin-bottom:4px">Jump to the map in this list that correlates most strongly with map A, or see how map A correlates with all of them</span>
        <span style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="secondary" id="bestPos">Strongest positive</button>
          <button type="button" class="secondary" id="bestNeg">Strongest negative</button></span>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-start;margin-top:6px">
          <button type="button" class="secondary" id="allCorr" aria-pressed="false" aria-controls="allCorrBox">All Correlations</button>
          <div id="allCorrBox" style="display:none;flex:1 1 200px;max-width:320px;min-width:0">
            <div id="allCorrPlot" class="plot" style="width:100%;height:160px;min-height:0"></div>
            <p class="small muted" id="allCorrNote" style="margin:2px 0 0;line-height:1.35"></p></div></div></div></div>
      <p class="small muted" id="bestNote" role="status"></p>` : ''}<div id="mapview-${s}"></div></div>`).join('')}
  </div>
  <div class="panel" id="notOffered">
    <h2>Comparisons that are not offered</h2>
    <p class="small">Some pairs of datasets cannot be chosen, because their maps are built from the same data and would agree by construction, whatever the brain does:</p>
    <ul class="small">
      <li><strong>Genes against drug, drug-class or antipsychotic maps, and any of those three against each other.</strong> Each drug map is the average expression of the drug’s target genes, taken from the same gene maps; drug classes average drug maps, and antipsychotic maps weight target genes by affinity. A drug against one of its own target genes compares a map with itself (86 drug maps are a single gene’s map), and two drugs that share a target correlate at a median |ρ| of 0.69 against 0.22 for two that do not. The drug maps can still be compared with PET, fMRI, disorder, rhythm and connectivity maps, which are measured independently.</li>
      <li><strong>Rhythm bands against each other.</strong> A region&rsquo;s five rhythm values are scaled to add up to 1, so a region high in one band must be lower in the others; that alone pushes the bands apart. Rhythms against every other dataset are offered, including as centered log-ratios.</li>
    </ul>
    <p class="small muted">Two other adjustments are made rather than blocking: DTI wiring maps are mostly a picture of distance from the seed region, so their correlations are computed with that distance removed; and drug maps that are identical, because the drugs share a target list, are listed once.</p>
  </div>
  <div class="panel">
    <div class="controls">
      <div><label for="set">Regions</label><select id="set">
        <option value="all">All regions both maps cover</option><option value="cortex">Cortex only</option><option value="sub">Outside the cortex only</option></select></div>
      <div><label for="method">Correlation</label><select id="method"><option value="spearman">Spearman ρ (ranks; recommended)</option><option value="pearson">Pearson r</option></select></div>
      <button id="csv" class="secondary">Download paired values (CSV)</button>
      <button id="link" class="secondary">Copy link to this comparison</button>
    </div>
    <p class="small" id="b3Links"></p>
    <p class="status" id="status" role="status"></p>
    <div class="grid-2">
      <div><div id="scatter" class="plot" style="min-height:460px"></div></div>
      <div id="stats"></div>
    </div>
  </div>
  <div class="panel" id="chance">
    <h2>Is this correlation unusual?</h2>
    <p class="muted">Brain maps are smooth: neighboring regions have similar values, so two unrelated maps often correlate by chance. The p-value in the summary already allows for this: it asks how often spatially matched random versions of a map, with the same values and the same smoothness, correlate as strongly with the other map. Where both maps have random versions generated over the regions compared, both are tested and the larger p-value is reported. Two further checks help:</p>
    <ol class="muted small">
      <li><strong>Genome rank.</strong> Correlate map B with every gene in the Allen repository over the same regions, and count the genes map A beats in its own direction: a positive correlation is compared with how many genes it is higher than, a negative one with how many it is more negative than. Beating 95% of genes means the link stands out from what any smooth gene map would give.</li>
      <li><strong>Shuffled regions.</strong> Shuffle map A across regions 5,000 times. This ignores smoothness, so its p-value is too small: it shows the most surprising the result could look, not evidence that it is surprising.</li>
    </ol>
    <p class="muted small">Genome rank needs gene expression as map A or map B; for other comparisons its button is switched off.</p>
    <div class="controls"><div><label for="pool">Genes to compare against</label><select id="pool"><option value="stable">Well-measured genes (stability ≥ 0.5, detected ≥ 50%)</option><option value="all">All 20,736 genes</option></select></div>
      <button id="genome">Run genome rank</button><button id="perm" class="secondary">Run shuffled-regions test</button></div>
    <p class="status" id="nullStatus" role="status"></p>
    <div id="nullPlot" class="plot" style="min-height:0"></div>
    <h3 id="spatial-null">The spatially matched random maps behind the p-value</h3>
    <p class="muted small">Each random map keeps one map’s values and smoothness but is unrelated to the other map. The histogram shows how strongly each of them correlates with the other map, computed exactly as the summary computes the real correlation; the yellow line is the real one. Bars in orange are at least as strong as the real correlation, in either direction.</p>
    <p class="status" id="spatialStatus" role="status"></p>
    <div id="spatialPlot" class="plot" style="min-height:0"></div>
  </div>`;

const st = app.querySelector('#status');
const side = { a: { ds: null, name: null, values: null }, b: { ds: null, name: null, values: null } };
const alias = { a: {}, b: {} };   // duplicate map name -> the name it is listed under
const pickers = {};
for (const s of ['a', 'b']) pickers[s] = makePicker(app.querySelector('#pick-' + s), { id: 'map-' + s, label: 'Map', onChange: async n => { if (await setMap(s, n)) analyze(); } });
const widgets = { a: mapWidget(app.querySelector('#mapview-a'), { regions: index.regions }), b: mapWidget(app.querySelector('#mapview-b'), { regions: index.regions }) };

// ---------- lists: identical maps once, z-scored rhythm copies hidden ----------
function listItems(s, ds) {
  let items = itemsFor(ds, index);
  if (ds.id === 'rhythms') items = items.filter(i => !/\(z across regions\)/.test(i.value));   // same ranks as the raw band
  const groups = new Map();
  for (const it of items) {
    const v = ds.maps[it.value];
    const key = v ? v.map(x => (x == null || Number.isNaN(x)) ? 'n' : (+x).toFixed(5)).join(',') : 'name:' + it.value;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it);
  }
  alias[s] = {};
  const out = [];
  for (const g of groups.values()) {
    g.sort((x, y) => x.label.localeCompare(y.label, 'en', { numeric: true }));
    const rep = g[0];
    if (g.length === 1) { out.push(rep); continue; }
    for (const o of g.slice(1)) alias[s][o.value] = rep.value;
    const others = g.slice(1).map(o => o.short || o.label);
    out.push({ ...rep, label: `${rep.label} (same map as ${others.length} other${others.length === 1 ? '' : 's'})`,
      note: 'same map: ' + others.slice(0, 4).join(', ') + (others.length > 4 ? ', …' : ''),
      search: [rep.search, ...g.slice(1).map(o => o.label + ' ' + o.search)].join(' ') });
  }
  return out;
}

// ---------- which datasets B may use, given A ----------
function refreshBOptions() {
  const aId = side.a.ds && side.a.ds.id;
  const sel = app.querySelector('#ds-b'), blocked = [];
  for (const o of sel.options) {
    const why = aId ? notOffered(aId, o.value) : null;
    o.disabled = !!why;
    o.textContent = titleOf(o.value) + (why ? ' — not offered with this map A' : '');
    if (why) blocked.push(titleOf(o.value));
  }
  const note = app.querySelector('#notOfferedNote');
  note.innerHTML = blocked.length
    ? `Not offered with ${escapeHTML(titleOf(aId))} as map A: ${blocked.map(escapeHTML).join('; ')}. <a href="#notOffered">Why</a>.`
    : '';
}
async function ensureBAllowed() {
  const bId = app.querySelector('#ds-b').value;
  if (!notOffered(side.a.ds.id, bId)) return false;
  const next = usable.find(d => !notOffered(side.a.ds.id, d.id));
  await setDataset('b', next.id);
  await setMap('b', firstName('b'));
  notice = `Map B moved to ${next.title}: ${titleOf(bId)} is not offered with ${side.a.ds.title} as map A, because ${notOffered(side.a.ds.id, bId)}.`;
  st.textContent = notice;
  return true;
}

async function setDataset(s, id) {
  app.querySelector('#ds-' + s).value = id;
  side[s].ds = await loadDataset(id);
  pickers[s].setItems(listItems(s, side[s].ds));
  app.querySelector('.repo-' + s).hidden = !side[s].ds.repository;
  if (s === 'a') refreshBOptions();
}
function firstName(s) { const it = pickers[s].shown()[0]; return it ? it.value : Object.keys(side[s].ds.maps)[0]; }
function mapLabel(s, name) { const it = pickers[s].item(name); return it ? (it.short || it.label) : name; }
async function setMap(s, name) {
  const ds = side[s].ds;
  if (alias[s][name]) name = alias[s][name];
  let vals = ds.maps[name];
  if (!vals) { const hit = Object.keys(ds.maps).find(k => k.toLowerCase() === String(name).toLowerCase()); if (hit) { name = alias[s][hit] || hit; vals = ds.maps[name]; } }
  if (!vals && ds.repository) { const g = await repoGene(name); if (g) { name = g.symbol; vals = g.values; } }
  if (!vals) { st.textContent = `No map called “${name}” in ${ds.title}.`; return false; }
  side[s].name = name; side[s].values = vals;
  pickers[s].set(name);
  // On a connectivity map the seed region has no value of its own; show it in violet, not as no data.
  const seed = seedOf(ds.id, name);
  await widgets[s].update(vals, { scale: ds.scale, label: mapLabel(s, name), unit: mapUnit(ds, name), seed: seed >= 0 ? seed : null });
  return true;
}
function seedOf(dsId, name) { return (dsId === 'wiring' || dsId === 'connectivity') ? index.regions.indexOf(seedName(name)) : -1; }

function keepFn() {
  const set = app.querySelector('#set').value;
  if (set === 'all') return () => true;
  return i => (set === 'cortex') === isCortex(index.groups[index.regions[i]]);
}
const method = () => app.querySelector('#method').value;
function corr(x, y) { return method() === 'pearson' ? pearson(x, y) : spearman(x, y); }

// One correlation exactly as the page reports it: regions both maps cover (and pass the
// region filter), regions that share a measurement merged to one point, and for DTI wiring
// maps the distance from the seed removed. Used for the real maps and for every surrogate.
function pairStats(aVals, bVals, aDs, bDs, aName, bName, keep) {
  const p0 = paired(aVals, bVals, keep);
  const keepSet = new Set(p0.idx);
  const groups = collapseGroups(dupes, N, aDs, bDs).map(g => g.filter(i => keepSet.has(i))).filter(g => g.length);
  const col = collapsePair(aVals, bVals, groups);
  const seeds = [];
  if (aDs === 'wiring' && seedOf(aDs, aName) >= 0) seeds.push(seedOf(aDs, aName));
  if (bDs === 'wiring' && seedOf(bDs, bName) >= 0 && !seeds.includes(seedOf(bDs, bName))) seeds.push(seedOf(bDs, bName));
  const covs = seeds.map(sd => col.groups.map(g => g.reduce((t, i) => t + M[sd][i], 0) / g.length));
  if (!covs.length) return { xs: col.xs, ys: col.ys, groups: col.groups, idx0: p0.idx, r: corr(col.xs, col.ys), covs, px: col.xs, py: col.ys };
  const adj = corrAdjusted(col.xs, col.ys, covs, method());
  return { xs: col.xs, ys: col.ys, groups: col.groups, idx0: p0.idx, r: adj.r, rRaw: corr(col.xs, col.ys), covs, px: adj.rx, py: adj.ry };
}

// Random versions of each map generated over the regions this comparison uses (see
// surrogatesOver in data.js). Both maps are tested where both have them, and the larger
// p-value is reported, so the answer does not depend on which map is A. `used` is the Set of
// region indices in the comparison.
async function surrogateSides(used) {
  const set = app.querySelector('#set').value, out = [];
  for (const [w, M] of [['a', side.a], ['b', side.b]]) {
    const sur = await surrogatesOver(M.ds.id, M.name, M.values, used, set);
    if (sur) out.push({ which: w, sur });
  }
  return out;
}
const overText = sur => sur.which === 'cortex' ? ', generated over the cortex' : sur.which === 'sub' ? ', generated outside the cortex' : '';
// Why no random maps fit, for the note under the summary.
async function noSurrogateReason() {
  const A = side.a, B = side.b;
  const any = (await surrogatesFor(A.ds.id, A.name, A.values)) || (await surrogatesFor(B.ds.id, B.name, B.values));
  return any ? 'neither map has spatially matched random versions generated over just these regions (too few regions to model their smoothness)'
             : 'neither map has spatially matched random versions in the release (genes added from the full repository do not)';
}

let current = null;
let notice = '';   // a message for the student that the next analysis should keep on screen
const pEq = v => { const t = fmtP(v); return /^[<>≤]/.test(t) ? 'p ' + t : 'p = ' + t; };
async function analyze() {
  const bestNote = app.querySelector('#bestNote'); if (bestNote) bestNote.textContent = '';
  const A = side.a, B = side.b;
  if (!A.values || !B.values) return;
  if (notOffered(A.ds.id, B.ds.id)) { await ensureBAllowed(); }
  const keep = keepFn();
  const P = pairStats(A.values, B.values, A.ds.id, B.ds.id, A.name, B.name, keep);
  const n = P.xs.length, k = P.covs.length, adjusted = k > 0;
  const sym = method() === 'pearson' ? 'r' : 'ρ';
  if (n < 5) { st.textContent = 'These two maps share fewer than five regions in this region set, too few to correlate.'; return; }
  const merged = P.idx0.length - n;

  // Effective sample size on merged units (one point per measurement), on the maps actually correlated.
  const Du = unitDistances(M, P.groups);
  const nEff = effectiveNUnits(P.px, P.py, Du);
  const dfN = Math.max(3, Math.round(nEff) - k);
  const rDetect = smallestDetectable(dfN);
  const pIndependent = corrP(P.r, n - k);

  // The spatial p-value: every available test (the precomputed 1,000-surrogate test where it
  // applies to exactly this comparison, and the 200 shipped surrogates of each map generated over
  // these regions), reporting the largest; the effective-sample-size approximation if none.
  let p = NaN, pLabel = '', pNote = '', pText = null;
  const setNow = app.querySelector('#set').value;
  if (setNow === 'all' && !adjusted && method() === 'spearman') {
    try {
      const sp = spatialLookup(await loadSpatialNulls(), { ds: A.ds.id, name: A.name }, { ds: B.ds.id, name: B.name });
      if (sp) { p = sp.pSpatial; pLabel = '1,000 spatially matched random maps'; }
    } catch { /* fall through */ }
  }
  // The shipped random maps, run through the same pipeline, for each map that has them over
  // these regions. The summary reports the largest of the available tests (including the
  // precomputed 1,000-map test where it applies); the histogram shows the maps behind it.
  st.textContent = 'Testing against spatially matched random maps…';
  await new Promise(r => setTimeout(r, 0));
  const tests = [];
  for (const ss of await surrogateSides(new Set(P.groups.flat()))) {
    const nulls = [];
    for (let s = 0; s < ss.sur.n; s++) {
      const v = ss.sur.get(s);
      const q = ss.which === 'a' ? pairStats(v, B.values, A.ds.id, B.ds.id, A.name, B.name, keep)
                                 : pairStats(A.values, v, A.ds.id, B.ds.id, A.name, B.name, keep);
      nulls.push(q.r);
    }
    const strong = nulls.filter(v => Number.isFinite(v) && Math.abs(v) >= Math.abs(P.r) - 1e-12).length;
    tests.push({ kind: 'sur', which: ss.which, sur: ss.sur, nulls, nOk: nulls.filter(Number.isFinite).length, strong, p: surrogateP(P.r, nulls) });
  }
  if (Number.isFinite(p)) tests.push({ kind: 'pre', p });
  const noSurWhy = tests.some(t => t.kind === 'sur') ? '' : await noSurrogateReason();
  const describe = t => t.kind === 'pre' ? `1,000 precomputed random maps: ${pEq(t.p)}`
    : `random versions of map ${t.which.toUpperCase()}${overText(t.sur)}: ${t.strong === 0 ? 'p ≤ ' + (1 / (t.nOk + 1)).toFixed(3) : pEq(t.p)}`;
  const chosen = tests.filter(t => Number.isFinite(t.p)).reduce((a, b) => (!a || b.p > a.p ? b : a), null);
  const shownTest = chosen && chosen.kind === 'sur' ? chosen : tests.filter(t => t.kind === 'sur').sort((x, y) => y.p - x.p)[0] || null;
  const usePrecomputed = !!(chosen && chosen.kind === 'pre');
  if (chosen) {
    p = chosen.p;
    if (chosen.kind === 'pre') pLabel = '1,000 spatially matched random maps';
    else {
      pLabel = `${chosen.strong} of ${chosen.nOk} spatially matched random versions of map ${chosen.which.toUpperCase()}${overText(chosen.sur)} did as well`;
      if (chosen.strong === 0) { pText = '≤ ' + (1 / (chosen.nOk + 1)).toFixed(3); pLabel = `none of ${chosen.nOk} spatially matched random versions of map ${chosen.which.toUpperCase()}${overText(chosen.sur)} did as well`; }
    }
    const others = tests.filter(t => t !== chosen);
    if (others.length) pLabel += ` — the larger of ${tests.length} tests (${others.map(describe).join('; ')})`;
  } else {
    p = corrP(P.r, dfN);
    pLabel = 'approximate: from the effective number of independent regions';
    pNote = ` ${noSurWhy.charAt(0).toUpperCase() + noSurWhy.slice(1)}, so this p-value is an approximation.`;
  }
  current = { ...P, n, nEff, p, sym, adjusted, pFloor: !!pText };   // pFloor: p is only known to be below this value

  // Scatter: for DTI comparisons, the values after distance from the seed is removed, so the plot shows the correlation reported.
  const groupsUsed = [...new Set(P.groups.map(g => index.groups[index.regions[g[0]]]))];
  const traces = groupsUsed.map(gname => {
    const ii = P.groups.map((g, kk) => [g, kk]).filter(([g]) => index.groups[index.regions[g[0]]] === gname);
    return { type: 'scatter', mode: 'markers', name: gname, x: ii.map(([, kk]) => P.px[kk]), y: ii.map(([, kk]) => P.py[kk]),
      text: ii.map(([g]) => g.map(j => index.regions[j]).join(' + ')),
      marker: { size: 9, line: { width: 1, color: '#0b1a29' } }, hovertemplate: '%{text}<br>A %{x:.3f}<br>B %{y:.3f}<extra></extra>' };
  });
  const axisA = adjusted ? `A: ${mapLabel('a', A.name)}, distance from seed removed (${method() === 'pearson' ? 'residual' : 'rank residual'})` : `A: ${mapLabel('a', A.name)} (${A.ds.unit})`;
  const axisB = adjusted ? `B: ${mapLabel('b', B.name)}, distance from seed removed (${method() === 'pearson' ? 'residual' : 'rank residual'})` : `B: ${mapLabel('b', B.name)} (${B.ds.unit})`;
  // On a narrow screen the key goes under the plot, and long axis titles break over two lines
  const scEl = document.getElementById('scatter'), narrow = !!scEl && scEl.clientWidth > 0 && scEl.clientWidth < 600;
  const wrapT = (t, max) => { if (!narrow || t.length <= max) return t; const c = t.lastIndexOf(' ', Math.round(t.length / 2) + 6); return c > 0 ? t.slice(0, c) + '<br>' + t.slice(c + 1) : t; };
  window.Plotly.react('scatter', traces, {
    height: narrow ? 480 + 19 * traces.length : 460, margin: { l: 60, r: 10, t: 30, b: 55 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' },
    title: { text: `${sym} = ${fmt(P.r, 2)}${adjusted ? ' (distance from seed removed)' : ''}, n = ${n}`, font: { size: 15 } },
    xaxis: { title: wrapT(axisA, 30), gridcolor: 'rgba(255,255,255,0.1)' }, yaxis: { title: wrapT(axisB, 30), gridcolor: 'rgba(255,255,255,0.1)' },
    legend: narrow ? { font: { size: 10 }, orientation: 'h', x: 0, xanchor: 'left', y: -0.18, yanchor: 'top' } : { font: { size: 10 } } }, { displaylogo: false, responsive: true, toImageButtonOptions: { filename: `compare_${A.name}_${B.name}` } });

  // The same comparison over the other region set (decision F): restricting to cortex can strengthen or flip a correlation.
  let otherRow = '';
  try {
    const otherKeep = setNow === 'cortex' ? (() => true) : (i => isCortex(index.groups[index.regions[i]]));
    const otherLabel = setNow === 'cortex' ? 'all regions' : 'the 39 neocortical regions only';
    const Q = pairStats(A.values, B.values, A.ds.id, B.ds.id, A.name, B.name, otherKeep);
    if (Q.xs.length > 4) {
      const flip = Math.sign(Q.r) !== Math.sign(P.r) ? ' <strong>(opposite sign)</strong>' : '';
      otherRow = `<tr><th>Same comparison over ${otherLabel}</th><td>${sym} = ${fmt(Q.r, 3)}, n = ${Q.xs.length}${flip}</td></tr>`;
    }
  } catch { otherRow = ''; }

  const rName = method() === 'pearson' ? 'Pearson r' : 'Spearman ρ';
  app.querySelector('#stats').innerHTML = `<table><caption>Summary</caption><tbody>
    <tr><th>Map A</th><td>${escapeHTML(A.ds.title)}: ${escapeHTML(mapLabel('a', A.name))}</td></tr>
    <tr><th>Map B</th><td>${escapeHTML(B.ds.title)}: ${escapeHTML(mapLabel('b', B.name))}</td></tr>
    <tr><th>Regions used</th><td>${n} (${escapeHTML(app.querySelector('#set').selectedOptions[0].text.toLowerCase())})${merged ? `, after merging ${merged + (merged === 1 ? ' region that shares' : ' regions that share')} a measurement with another` : ''}</td></tr>
    <tr><th>${rName}${adjusted ? ', distance from the seed removed' : ''}</th><td><strong>${fmt(P.r, 3)}</strong></td></tr>
    ${adjusted ? `<tr><th>${rName} before removing distance</th><td>${fmt(P.rRaw, 3)}</td></tr>` : ''}
    <tr id="pRow"><th>${chosen ? 'Spatial p (report this)' : 'Approximate spatial p (report this, as approximate)'}</th><td><strong>${pText || fmtP(p)}</strong> <span class="small muted">${escapeHTML(pLabel)}</span></td></tr>
    <tr><th>Ordinary p (do not report)</th><td>${fmtP(pIndependent)} <span class="small muted">treats all ${n} regions as independent, so it is too small for smooth maps</span></td></tr>
    <tr><th>Independent observations the regions are worth</th><td>about ${nEff.toFixed(0)} of the ${n}${nEff < n * 0.85 ? ', because neighboring regions repeat each other' : ''}</td></tr>
    <tr><th>Smallest correlation these regions can tell from chance</th><td>±${fmt(rDetect, 2)}${Math.abs(P.r) < rDetect ? ' <span class="small muted">(this one is smaller, so it cannot be told from chance here)</span>' : ''}</td></tr>
    ${otherRow}</tbody></table>
    <p class="small muted">${adjusted ? 'Tractography finds nearby regions far more often than distant ones, so a DTI wiring map is largely a picture of distance from its seed. That distance is removed from both maps before correlating (a partial correlation), and the scatter plot shows what is left. ' : ''}A test that treats the ${n} regions as independent observations would give ${pEq(pIndependent)}. That is too small: neighboring regions carry similar values, so the regions are worth fewer observations than their number, and on spatially realistic maps that are unrelated that test calls about one in six significant instead of one in twenty.${pNote} Restricting to cortex is not a test that a correlation passes or fails: across the 11,400 gene-against-map pairs tested, the typical strength is the same either way, but a quarter change sign, so when the two rows disagree the data cannot tell you which answer is right. <a href="../../learn/spatial-nulls/">Why this happens</a>.</p>`;
  st.textContent = notice; notice = '';
  const q = new URLSearchParams({ a: A.ds.id + ':' + A.name, b: B.ds.id + ':' + B.name });
  if (setNow !== 'all') q.set('set', setNow);
  history.replaceState(null, '', '?' + q + location.hash);
  {   // the 3D viewer draws any number of voxel maps (fMRI, PET) but one region map at a time
    const a = [A.ds.id, A.name], b = [B.ds.id, B.name], voxel = m => ['functions', 'receptors'].includes(m[0]), to = (m, t) => `<a href="${in3D(m)}">${t}</a>`;
    app.querySelector('#b3Links').innerHTML = 'On a 3D brain: ' + [to([a], 'map A'), to([b], 'map B'), ...(voxel(a) || voxel(b) ? [to([a, b], 'both together')] : [])].join(' · ');
  }
  app.querySelector('#nullStatus').textContent = ''; window.Plotly.purge('nullPlot');
  const genomeBtn = app.querySelector('#genome'), why = genomeBlocked();
  genomeBtn.disabled = !!why; genomeBtn.title = why;
  drawSpatialNull(shownTest, shownTest ? shownTest.nulls : [], P.r, sym, adjusted, usePrecomputed, noSurWhy, shownTest && shownTest !== chosen && !usePrecomputed);
  drawAllCorr();
}

// Genome rank asks how map A's correlation with map B compares with every gene's, so it is
// offered only when gene expression is one of the two maps, and never against pharmacology.
function genomeBlocked() {
  const a = side.a.ds.id, b = side.b.ds.id;
  if (a !== 'genes' && b !== 'genes') return 'Genome rank needs gene expression as map A or map B.';
  const why = notOffered('genes', b);
  return why ? 'Not offered for this map B: ' + why : '';
}

// Histogram of the spatially matched random maps' correlations, with the real one marked.
function drawSpatialNull(ss, nulls, r, sym, adjusted, usePrecomputed, noSurWhy, notTheReported) {
  const ns = app.querySelector('#spatialStatus');
  const vals = nulls.filter(Number.isFinite);
  if (!ss || !vals.length) {
    window.Plotly.purge('spatialPlot');
    ns.textContent = `There is no histogram here: ${noSurWhy}. The p-value in the summary is an approximation from the effective number of independent regions.`;
    return;
  }
  const which = ss.which.toUpperCase(), n = vals.length;
  const strong = vals.filter(v => Math.abs(v) >= Math.abs(r) - 1e-12), weak = vals.filter(v => Math.abs(v) < Math.abs(r) - 1e-12);
  const med = vals.map(Math.abs).sort((x, y) => x - y)[Math.floor(n / 2)];
  ns.innerHTML = `<strong>${strong.length} of ${n}</strong> random versions of map ${which} correlate with map ${which === 'A' ? 'B' : 'A'} at least as strongly as the real pair (${sym} = ${fmt(r, 3)}); the typical one reaches |${sym}| = ${fmt(med, 2)}. These maps give p = (${strong.length} + 1) / (${n} + 1) = ${((strong.length + 1) / (n + 1)).toFixed(3)}${strong.length === 0 ? `, the smallest p that ${n} maps can give, so the summary reports p ≤ ${(1 / (n + 1)).toFixed(3)}` : ''}. ` +
    (usePrecomputed ? 'The p-value in the summary comes from 1,000 such maps computed for the release, the larger of the tests; these are 200 that ship with the site.'
      : notTheReported ? 'The summary reports a different test, the larger p-value.' : 'These are the maps the p-value in the summary is computed from (where both maps have random versions, the one giving the larger p-value).');
  // Bin edges fall exactly on -|r| and +|r|, so no bar mixes weaker and stronger maps.
  const lo = Math.min(...vals, r, -Math.abs(r)), hi = Math.max(...vals, r, Math.abs(r)), aim = (hi - lo) / 40 || 0.01, ar = Math.abs(r);
  const size = ar > 1e-9 ? 2 * ar / Math.max(1, Math.round(2 * ar / aim)) : aim;
  const start = (ar > 1e-9 ? -ar : lo) - Math.ceil(((ar > 1e-9 ? -ar : lo) - lo) / size + 1e-9) * size - size;
  const bins = { start, end: hi + size, size };
  window.Plotly.react('spatialPlot', [
    { type: 'histogram', x: weak, xbins: bins, autobinx: false, marker: { color: '#9fb8d1' }, name: `weaker than the real pair (${weak.length})` },
    { type: 'histogram', x: strong, xbins: bins, autobinx: false, marker: { color: '#e8743b' }, name: `at least as strong (${strong.length})` }], {
    barmode: 'stack', height: 330, margin: { l: 55, r: 10, t: 10, b: 80 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' },
    showlegend: true, legend: { orientation: 'h', x: 0, y: 0, yref: 'container', yanchor: 'bottom', traceorder: 'normal' },
    xaxis: { title: `correlation of each random map of ${which}${adjusted ? ', distance from the seed removed' : ''}`, gridcolor: 'rgba(255,255,255,0.1)', zerolinecolor: '#999' },
    yaxis: { title: 'random maps', gridcolor: 'rgba(255,255,255,0.1)' },
    shapes: [{ type: 'line', x0: r, x1: r, yref: 'paper', y0: 0, y1: 1, line: { color: '#f2c14e', width: 3 } }],
    annotations: [{ x: r, yref: 'paper', y: 0.95, text: 'real pair', showarrow: false, font: { color: '#f2c14e' }, xanchor: r >= 0 ? 'left' : 'right' }] }, { displaylogo: false, responsive: true });
  window.__spatialNullCheck = { n, strong: strong.length, r };
}

// ---------- genome rank ----------
let genome = null;
app.querySelector('#genome').addEventListener('click', async () => {
  if (!current) return;
  const ns = app.querySelector('#nullStatus');
  const why = genomeBlocked();
  if (why) { ns.textContent = why; return; }
  if (!genome) {
    ns.textContent = 'Loading the gene repository (about 7 MB, once)…';
    genome = await loadAllRepoShards((i, n) => { ns.textContent = `Loading the gene repository… ${i} of ${n} files`; });
  }
  const pool = app.querySelector('#pool').value === 'stable' ? genome.filter(g => g.stability >= 0.5 && g.detected >= 0.5) : genome;
  ns.textContent = `Correlating map B with ${pool.length.toLocaleString()} genes…`;
  await new Promise(r => setTimeout(r, 20));
  const keep = keepFn();
  const selfSym = side.a.ds.id === 'genes' ? String(side.a.name).toUpperCase() : null;
  // Each gene takes map A's place in exactly the pipeline the summary uses, including the
  // seed-distance adjustment when map A is a DTI seed map.
  const aSeed = side.a.ds.id === 'wiring' ? side.a.name : null;
  const res = [];
  for (const g of pool) {
    if (g.symbol.toUpperCase() === selfSym) continue;
    const q = aSeed ? pairStats(g.values, side.b.values, 'wiring', side.b.ds.id, aSeed, side.b.name, keep)
                    : pairStats(g.values, side.b.values, 'genes', side.b.ds.id, g.symbol, side.b.name, keep);
    if (q.xs.length >= 5 && Number.isFinite(q.r)) res.push([q.r, g.symbol]);
  }
  const rs = res.map(x => x[0]), n = rs.length, r = current.r;
  const pos = r >= 0;
  const beaten = rs.filter(x => pos ? x < r : x > r).length;
  const pct = beaten / n * 100;
  const sorted = res.slice().sort((x, y) => y[0] - x[0]);
  const sym = current.sym;
  ns.innerHTML = `Map A’s correlation with map B (${sym} = ${fmt(r, 3)}) is <strong>${pos ? 'higher' : 'more negative'} than that of ${pct.toFixed(1)}%</strong> of ${n.toLocaleString()} genes ` +
    `(${beaten.toLocaleString()} genes${selfSym ? ', not counting ' + selfSym + ' itself' : ''}); ${(100 - pct).toFixed(1)}% are ${pos ? 'as high or higher' : 'as negative or more negative'}. ` +
    `Genes most positively correlated with map B: ${sorted.slice(0, 5).map(([v, g]) => `${g} (${fmt(v, 2)})`).join(', ')}; most negatively: ${sorted.slice(-3).reverse().map(([v, g]) => `${g} (${fmt(v, 2)})`).join(', ')}.`;
  const lo = Math.min(...rs, r), hi = Math.max(...rs, r), size = (hi - lo) / 60 || 0.01;
  const bins = { start: r - (Math.floor((r - lo) / size) + 1) * size, end: hi + size, size };
  const beat = rs.filter(x => pos ? x < r : x > r), rest = rs.filter(x => pos ? x >= r : x <= r);
  window.Plotly.react('nullPlot', [
    { type: 'histogram', x: beat, xbins: bins, autobinx: false, marker: { color: '#3aa0e6' }, name: `${pos ? 'lower' : 'less negative'} than map A (${pct.toFixed(1)}%)` },
    { type: 'histogram', x: rest, xbins: bins, autobinx: false, marker: { color: '#8a97a6' }, name: `${pos ? 'as high or higher' : 'as negative or more negative'} (${(100 - pct).toFixed(1)}%)` }], {
    barmode: 'stack', height: 350, margin: { l: 55, r: 10, t: 10, b: 80 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' },
    legend: { orientation: 'h', x: 0, y: 0, yref: 'container', yanchor: 'bottom' },
    xaxis: { title: 'correlation of each gene with map B', gridcolor: 'rgba(255,255,255,0.1)', zerolinecolor: '#999' }, yaxis: { title: 'genes', gridcolor: 'rgba(255,255,255,0.1)' },
    shapes: [{ type: 'line', x0: r, x1: r, yref: 'paper', y0: 0, y1: 1, line: { color: '#f2c14e', width: 3 } }],
    annotations: [{ x: r, yref: 'paper', y: 0.95, text: 'map A', showarrow: false, font: { color: '#f2c14e' }, xanchor: pos ? 'left' : 'right' }] }, { displaylogo: false, responsive: true });
  window.__genomeCheck = { n, beaten, pct, r };
});
app.querySelector('#perm').addEventListener('click', () => {
  if (!current) return;
  const rand = rng(332), Nperm = 5000;
  // For DTI comparisons, shuffle what is correlated: the values with distance from the seed removed.
  const f = current.adjusted ? pearson : corr;
  let extreme = 0; const rs = [];
  for (let k = 0; k < Nperm; k++) { const r = f(shuffle(current.px, rand), current.py); rs.push(r); if (Math.abs(r) >= Math.abs(current.r)) extreme++; }
  app.querySelector('#nullStatus').innerHTML = `Shuffled regions: ${extreme} of ${Nperm.toLocaleString()} shuffles gave a correlation at least as strong (p ≈ ${((extreme + 1) / (Nperm + 1)).toFixed(4)}). This ignores smoothness, so the true chance level is higher; the p-value in the summary allows for it.`;
  window.Plotly.react('nullPlot', [{ type: 'histogram', x: rs, nbinsx: 60, marker: { color: '#9fb8d1' } }], {
    height: 300, margin: { l: 55, r: 10, t: 10, b: 45 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' },
    xaxis: { title: 'correlation after shuffling regions', gridcolor: 'rgba(255,255,255,0.1)' }, yaxis: { title: 'shuffles', gridcolor: 'rgba(255,255,255,0.1)' },
    shapes: [{ type: 'line', x0: current.r, x1: current.r, yref: 'paper', y0: 0, y1: 1, line: { color: '#f2c14e', width: 3 } }] }, { displaylogo: false, responsive: true });
});

// ---------- all correlations: map A against every map in map B's list ----------
// A small histogram beside the button: each map in the list (the chosen category, or the whole
// dataset) correlated with map A exactly as the summary computes it (same regions, same
// correlation, merged regions, distance removed for DTI wiring). The yellow line is the map
// shown as map B. Redrawn after every change while it is open.
let allCorrOn = false;
function drawAllCorr() {
  const box = app.querySelector('#allCorrBox'), note = app.querySelector('#allCorrNote');
  if (!allCorrOn || !side.a.values || !side.b.ds) return;
  const keep = keepFn(), A = side.a, bDs = side.b.ds;
  const pool = pickers.b.shown().filter(it => !sameAsA(it.value) && bDs.maps[it.value]);
  const rs = [];
  for (const it of pool) {
    const q = pairStats(A.values, bDs.maps[it.value], A.ds.id, bDs.id, A.name, it.value, keep);
    if (q.xs.length >= 5 && Number.isFinite(q.r)) rs.push(q.r);
  }
  const where = pickers.b.category ? `“${escapeHTML(pickers.b.category)}”` : escapeHTML(bDs.title.replace(/\s*\([^)]*\)\s*$/, ''));
  const sym = method() === 'pearson' ? 'r' : 'ρ';
  if (!rs.length) { window.Plotly.purge('allCorrPlot'); note.innerHTML = `No map in ${where} shares enough regions with map A to correlate.`; return; }
  const sorted = [...rs].sort((x, y) => x - y), med = sorted[Math.floor(sorted.length / 2)];
  const rB = current && Number.isFinite(current.r) ? current.r : null;
  const above = rB == null ? 0 : rs.filter(v => Math.abs(v) >= Math.abs(rB) - 1e-12).length;
  window.Plotly.react('allCorrPlot', [{ type: 'histogram', x: rs, xbins: { start: -1, end: 1, size: 0.1 }, marker: { color: '#5aa6dd' },
      hovertemplate: `${sym} %{x}: %{y} maps<extra></extra>` }], {
    height: 160, margin: { l: 30, r: 8, t: 6, b: 32 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3', size: 10 },
    bargap: 0.05, showlegend: false,
    xaxis: { range: [-1, 1], dtick: 0.5, title: { text: `${sym} with map A`, font: { size: 10 }, standoff: 2 }, gridcolor: 'rgba(255,255,255,0.08)', zeroline: true, zerolinecolor: '#999', ticklabelstandoff: 2 },
    yaxis: { gridcolor: 'rgba(255,255,255,0.08)', rangemode: 'tozero', ticklabelstandoff: 3 },
    shapes: rB == null ? [] : [{ type: 'line', x0: rB, x1: rB, yref: 'paper', y0: 0, y1: 1, line: { color: '#f2c14e', width: 2.5 } }]
  }, { displayModeBar: false, responsive: true });
  note.innerHTML = `${rs.length} map${rs.length === 1 ? '' : 's'} in ${where}; median ${sym} = ${fmt(med, 2)}.`
    + (rB == null ? '' : ` Yellow: map B (${sym} = ${fmt(rB, 2)}); ${above - 1 === 0 ? 'no other map in the list correlates as strongly' : `${above - 1} other${above - 1 === 1 ? ' map correlates' : ' maps correlate'} at least as strongly`}, in either direction.`)
    + ' Maps in one list share structure, so this spread is not a test of chance.';
}
app.querySelector('#allCorr').addEventListener('click', e => {
  allCorrOn = !allCorrOn;
  e.currentTarget.setAttribute('aria-pressed', String(allCorrOn));
  e.currentTarget.classList.toggle('secondary', !allCorrOn);
  app.querySelector('#allCorrBox').style.display = allCorrOn ? 'block' : 'none';
  if (allCorrOn) drawAllCorr(); else window.Plotly.purge('allCorrPlot');
});

// ---------- strongest positive or negative match for map A, allowing for the search ----------
const sameAsA = name => side.b.ds.id === side.a.ds.id && String(name).toUpperCase() === String(side.a.name).toUpperCase();
async function jumpB(sign) {
  const note = app.querySelector('#bestNote');
  if (!side.a.values || !side.b.ds) return;
  const pool = pickers.b.shown().filter(it => !sameAsA(it.value) && side.b.ds.maps[it.value]);
  const where = pickers.b.category ? `“${escapeHTML(pickers.b.category)}”` : escapeHTML(side.b.ds.title.replace(/\s*\([^)]*\)\s*$/, ''));
  if (!pool.length) { note.textContent = 'There is no other map in this list to choose from.'; return; }
  const keep = keepFn(), A = side.a, bDs = side.b.ds;
  const score = aVals => {
    let best = null;
    for (const it of pool) {
      const q = pairStats(aVals, bDs.maps[it.value], A.ds.id, bDs.id, A.name, it.value, keep);
      if (q.xs.length < 5 || !Number.isFinite(q.r)) continue;
      if (!best || sign * q.r > sign * best.r) best = { r: q.r, n: q.xs.length, name: it.value };
    }
    return best;
  };
  const best = score(A.values);
  if (!best) { note.textContent = 'None of the maps in this list shares enough regions with map A to correlate.'; return; }
  if (!(await setMap('b', best.name))) return;
  await analyze();
  const sym = current.sym, lbl = escapeHTML(mapLabel('b', best.name)), kind = sign > 0 ? 'positive' : 'negative';
  const wrongWay = sign > 0 ? best.r <= 0 : best.r >= 0;
  note.innerHTML = (wrongWay
      ? `No map in ${where} correlates ${kind}ly with map A; the closest is <strong>${lbl}</strong> (${sym} = ${fmt(best.r, 2)}).`
      : `<strong>${lbl}</strong>: ${sym} = ${fmt(best.r, 2)}, the strongest ${kind} of ${pool.length} map${pool.length === 1 ? '' : 's'} in ${where}.`)
    + (pool.length > 1 ? ' Checking how strong the best of this list looks by chance…' : '');
  if (pool.length < 2) return;
  await new Promise(r => setTimeout(r, 0));
  // Picking the largest of many correlations guarantees a large one. Repeat the whole search
  // with spatially matched random versions of map A (and, where every map in the list has
  // them, with each map in the list replaced by its own random version), and see how often
  // chance does as well. As for the summary, the larger of the two p-values is reported.
  const setNow = app.querySelector('#set').value;
  const sur = await surrogatesOver(A.ds.id, A.name, A.values, new Set(current.groups.flat()), setNow);
  const anySur = sur || await surrogatesFor(A.ds.id, A.name, A.values);
  const selTests = [];
  if (sur) {
    const bests = [];
    for (let s = 0; s < sur.n; s++) { const b = score(sur.get(s)); if (b) bests.push(sign * b.r); }
    selTests.push({ side: 'map A', bests });
  }
  const surB = {};
  for (const it of pool) {
    const q = pairStats(A.values, bDs.maps[it.value], A.ds.id, bDs.id, A.name, it.value, keep);
    if (q.xs.length < 5) continue;
    const sb = await surrogatesOver(bDs.id, it.value, bDs.maps[it.value], new Set(q.groups.flat()), setNow);
    if (!sb) { for (const k in surB) delete surB[k]; break; }
    surB[it.value] = sb;
  }
  const namesB = Object.keys(surB);
  if (namesB.length) {
    const nS = Math.min(...namesB.map(k => surB[k].n)), bests = [];
    for (let s = 0; s < nS; s++) {
      let b = -Infinity;
      for (const k of namesB) { const q = pairStats(A.values, surB[k].get(s), A.ds.id, bDs.id, A.name, k, keep); if (q.xs.length >= 5 && Number.isFinite(q.r)) b = Math.max(b, sign * q.r); }
      if (b > -Infinity) bests.push(b);
    }
    selTests.push({ side: 'the maps in the list', bests });
  }
  for (const t of selTests) {
    t.bests.sort((x, y) => x - y);
    t.med = t.bests[Math.floor(t.bests.length / 2)];
    t.atLeast = t.bests.filter(v => v >= sign * best.r - 1e-12).length;
    t.p = (1 + t.atLeast) / (t.bests.length + 1);
    t.val = t.atLeast === 0 ? '< ' + (1 / (t.bests.length + 1)).toFixed(3) : fmtP(t.p);
  }
  const whyNot = anySur ? 'map A has no spatially matched random versions generated over just these regions' : 'map A has no spatially matched random versions in the release (genes added from the full repository do not)';
  let tail, rowVal, rowLabel, pSel = NaN;
  if (selTests.length) {
    const t = selTests.reduce((a, b) => (b.p > a.p ? b : a));
    const other = selTests.find(x => x !== t);
    pSel = t.p; rowVal = t.val;
    rowLabel = `${t.atLeast === 0 ? 'none' : t.atLeast} of ${t.bests.length} searches with spatially matched random versions of ${t.side}, over the same ${pool.length} maps, found a ${kind} match as strong`
      + (other ? ` — the larger of 2 tests (random versions of ${other.side}: p ${other.atLeast === 0 ? other.val : '= ' + other.val})` : '');
    tail = ` Repeating the search with spatially matched random versions of ${t.side} finds a strongest ${kind} match of ${sym} = ${fmt(sign * t.med, 2)} on average (median of ${t.bests.length}), and one as strong as this in ${t.atLeast} of ${t.bests.length}: <strong>allowing for the search, ${t.atLeast === 0 ? 'p ' + rowVal : 'p = ' + rowVal}</strong>${other ? ` (with random versions of ${other.side} instead: p ${other.atLeast === 0 ? other.val : '= ' + other.val}; the larger is reported)` : ''}. The summary below gives this p-value under the ordinary one, which does not allow for the search.`;
  } else {
    const pPair = current.p;
    pSel = Number.isFinite(pPair) ? 1 - Math.pow(1 - pPair, pool.length) : NaN;
    // When the pair's own p-value sits at its floor (no random map did as well), it is an upper bound, and so is this.
    rowVal = /^</.test(fmtP(pSel)) ? fmtP(pSel) : (current.pFloor ? '≤ ' : '≈ ') + fmtP(pSel);
    rowLabel = `approximate: treats the ${pool.length} maps searched as independent (Šidák), because ${whyNot} and not every map in the list has them`;
    tail = ` ${whyNot.charAt(0).toUpperCase() + whyNot.slice(1)}, so the search is allowed for approximately, as if the ${pool.length} maps were independent: <strong>p ${rowVal}</strong>. The best of many looks strong partly by chance; the summary below gives this p-value under the ordinary one.`;
  }
  // The same p-value as a row of the summary table, right under the ordinary one. analyze()
  // rebuilds the table, so the row disappears as soon as the comparison changes.
  const pRow = app.querySelector('#pRow');
  if (pRow && Number.isFinite(pSel)) {
    const tr = document.createElement('tr');
    tr.id = 'pSearchRow';
    tr.innerHTML = `<th>p, allowing for picking the strongest of ${pool.length}</th><td><strong>${rowVal}</strong> <span class="small muted">${escapeHTML(rowLabel)}</span></td>`;
    pRow.after(tr);
  }
  note.innerHTML = note.innerHTML.replace(' Checking how strong the best of this list looks by chance…', '') + tail;
}
// a new category or search in map B's list changes the maps the histogram covers, even when map B stays
for (const ev of ['change', 'input']) app.querySelector('#pick-b').addEventListener(ev, () => setTimeout(drawAllCorr, 0));
app.querySelector('#bestPos').addEventListener('click', () => jumpB(1));
app.querySelector('#bestNeg').addEventListener('click', () => jumpB(-1));

for (const s of ['a', 'b']) {
  app.querySelector('#ds-' + s).addEventListener('change', async e => {
    await setDataset(s, e.target.value); await setMap(s, firstName(s));
    if (s === 'a') await ensureBAllowed();
    analyze();
  });
  const gi = app.querySelector('#gene-' + s);
  gi.addEventListener('input', async () => {
    const q = gi.value.trim().toUpperCase(); if (q.length < 2) return;
    const r = await loadRepoIndex();
    app.querySelector('#glist-' + s).innerHTML = r.genes.filter(e => e[0].startsWith(q)).slice(0, 40).map(e => `<option value="${e[0]}">${escapeHTML(e[1])}</option>`).join('');
  });
  const showGene = async () => { if (gi.value.trim() && await setMap(s, gi.value.trim())) analyze(); };
  app.querySelector('#geneBtn-' + s).addEventListener('click', showGene);
  gi.addEventListener('keydown', e => { if (e.key === 'Enter') showGene(); });
}
app.querySelector('#set').addEventListener('change', analyze);
app.querySelector('#method').addEventListener('change', analyze);
app.querySelector('#csv').addEventListener('click', () => {
  if (!current) return;
  const head = ['regions', 'group', 'A: ' + side.a.name, 'B: ' + side.b.name];
  if (current.adjusted) head.push('A, distance from seed removed', 'B, distance from seed removed');
  downloadCSV(`compare_${side.a.name}_${side.b.name}.csv`.replace(/[^\w.-]+/g, '_'), head,
    current.groups.map((g, k) => [g.map(i => index.regions[i]).join(' + '), index.groups[index.regions[g[0]]], current.xs[k], current.ys[k],
      ...(current.adjusted ? [current.px[k], current.py[k]] : [])]));
});
app.querySelector('#link').addEventListener('click', async () => { try { await navigator.clipboard.writeText(location.href); st.textContent = 'Link copied.'; } catch { st.textContent = location.href; } });

const [aDs, aMap] = (params.get('a') || 'genes:PVALB').split(/:(.*)/s);
const [bDs, bMap] = (params.get('b') || 'functions:vision').split(/:(.*)/s);
if (params.get('set')) app.querySelector('#set').value = params.get('set');
await setDataset('a', usable.some(d => d.id === aDs) ? aDs : 'genes');
await setDataset('b', usable.some(d => d.id === bDs) ? bDs : 'functions');
await setMap('a', aMap || firstName('a')) || await setMap('a', firstName('a'));
await setMap('b', bMap || firstName('b')) || await setMap('b', firstName('b'));
await ensureBAllowed();
analyze();
loadRepoIndex();
if (location.hash === '#chance') document.getElementById('chance').scrollIntoView();
