// One template for every dataset page: pick a map, see it on the brain,
// ranked, as a distribution and as a table; download it; send it to Compare.
// Usage: <div id="app" data-datasets="drugs,drug-classes,antipsychotics"></div>
// SPDX-License-Identifier: MIT
import { ROOT, DATA, RELEASE, in3D } from './site.js';
import { loadIndex, loadDataset, loadRepoIndex, repoGene, downloadCSV, escapeHTML, fmt, mapUnit } from './data.js';
import { mapWidget, drawMap } from './brainmap.js';
import { itemsFor, makePicker, petGene, petForGene, petInfo, seedName } from './catalog.js';

const GROUP_COLORS = {};
const PALETTE = ['#3aa0e6', '#f2c14e', '#5cc98a', '#ff8a7a', '#b084ff', '#4dd0c8', '#ffb36b', '#9fb8d1', '#e57cc5', '#c3d96b', '#7aa2ff', '#d9a066'];
function groupColor(g) { if (!(g in GROUP_COLORS)) GROUP_COLORS[g] = PALETTE[Object.keys(GROUP_COLORS).length % PALETTE.length]; return GROUP_COLORS[g]; }
const LICENSE_TEXT = {
  'LicenseRef-Allen-Institute-Terms-of-Use': 'Allen Institute Terms of Use (noncommercial use with citation)',
  'ODbL-1.0': 'Open Database License 1.0',
  'CC-BY-NC-SA-4.0': 'CC BY-NC-SA 4.0',
  'CC-BY-SA-4.0': 'CC BY-SA 4.0',
  'LicenseRef-HCP-Open-Access-Data-Use-Terms': 'WU-Minn HCP Open Access Data Use Terms (register at ConnectomeDB before reuse)',
  'LicenseRef-ENIGMA-permission-requested': 'No data license stated; permission requested from the ENIGMA Toolbox team',
  'LicenseRef-see-rhythms-README': 'See the Rhythm Explorer README (Taylor et al., 2022 data)',
};
const BADGE = { ported: '<span class="badge ported">Ported</span>', new: '<span class="badge new">New</span>',
  'report-only': '<span class="badge report">Report only</span>', 'module-2': '<span class="badge m2">Module 2</span>' };
const EXPLORER = { genes: 'gene', functions: 'func', wiring: 'dti' };
// Connectivity maps are seeded by a region: that region has no value (nothing is measured
// between a region and itself), so it is shown in violet rather than the gray used for no data.
const SEEDED = new Set(['wiring', 'connectivity']);

export async function mountDatasetPage(app) {
  const ids = app.dataset.datasets.split(',');
  const index = await loadIndex();
  const params = new URLSearchParams(location.search);
  let dsId = params.get('ds') && ids.includes(params.get('ds')) ? params.get('ds') : ids[0];
  const marked = new Set((params.get('mark') || '').split('|').filter(Boolean).map(n => index.regions.indexOf(n)).filter(i => i >= 0));

  app.innerHTML = `
    ${ids.length > 1 ? `<div class="controls" role="tablist" aria-label="Datasets on this page">${ids.map(id => {
      const e = index.datasets.find(d => d.id === id);
      return `<button role="tab" class="secondary ds-tab" data-id="${id}">${escapeHTML(e.title)}</button>`; }).join('')}</div>` : ''}
    <div class="panel">
      <div class="controls">
        <div id="picker" style="display:contents"></div>
        <div class="repo-box" hidden><label for="repoPick">Add any gene (20,736 in the Allen repository)</label>
          <span style="display:flex;gap:6px"><input id="repoPick" type="search" list="repoList" placeholder="e.g. PVALB" autocomplete="off"><datalist id="repoList"></datalist><button id="repoAdd" class="secondary">Show</button></span></div>
      </div>
      <p class="status" id="status" role="status"></p>
      <div class="controls no-print" id="rankBox" hidden>
        <label><input type="checkbox" id="rankToggle"> Show as ranks within this map</label>
        <span class="small muted">The 18 PET and SPECT maps use four different units and span five orders of magnitude, so a value
        means nothing outside its own map. Ranking makes two maps comparable by shape; the release keeps the raw values.</span>
      </div>
      <div id="map"></div>
      <div class="controls no-print">
        <button id="pngBtn" class="secondary">Download map (PNG)</button>
        <button id="csvBtn" class="secondary">Download this map (CSV)</button>
        <a id="b3Btn" class="button secondary" href="#">See it in 3D</a>
        <a id="cmpBtn" class="button secondary" href="#">Compare with another map</a>
        <a id="geneBtn" class="button secondary" href="#" hidden>Compare with its gene</a>
        <a id="expBtn" class="button secondary" href="#" hidden>Open in the Data Explorer</a>
        <button id="linkBtn" class="secondary">Copy link to this view</button>
        <button id="clearBtn" class="secondary" hidden>Clear marked regions</button>
      </div>
      <p class="small muted" id="markNote"></p>
    </div>
    <div class="panel" id="targetPanel" hidden>
      <h2>Target maps</h2>
      <p class="small muted" id="targetNote"></p>
      <div id="targetMaps"></div>
      <div class="controls no-print"><button id="moreTargets" class="secondary" hidden></button></div>
    </div>
    <div class="grid-2">
      <div class="panel"><h2>Ranked regions</h2><div id="bars" class="plot" style="min-height:900px"></div></div>
      <div>
        <div class="panel"><h2>Distribution</h2><div id="hist" class="plot"></div></div>
        <div class="panel" id="about"></div>
      </div>
    </div>
    <div class="panel"><h2>Values by region</h2>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Values by region"><table id="tbl"><caption></caption><thead></thead><tbody></tbody></table></div></div>`;

  const st = app.querySelector('#status');
  const widget = mapWidget(app.querySelector('#map'), { regions: index.regions, onClick: k => {
    marked.has(k) ? marked.delete(k) : marked.add(k); render(); } });
  let ds = null, mapName = null, extra = null, showAllTargets = false, targetJob = 0;
  const picker = makePicker(app.querySelector('#picker'), { id: 'mapPick', label: 'Map', onChange: n => { extra = null; selectMap(n); } });
  { const rt = app.querySelector('#rankToggle'); if (rt) rt.addEventListener('change', () => render()); }

  async function selectDataset(id, wantMap) {
    dsId = id;
    app.querySelectorAll('.ds-tab').forEach(b => { const on = b.dataset.id === id; b.setAttribute('aria-selected', on); b.classList.toggle('secondary', !on); });
    st.textContent = 'Loading…';
    ds = await loadDataset(id);
    const names = Object.keys(ds.maps);
    const first = wantMap && ds.maps[wantMap] ? wantMap : (app.dataset.default && ds.maps[app.dataset.default] ? app.dataset.default : names[0]);
    picker.setItems(itemsFor(ds, index), first);
    app.querySelector('.repo-box').hidden = !ds.repository;
    if (ds.repository) loadRepoIndex().then(r => {
      app.querySelector('#repoList').innerHTML = r.genes.slice(0, 0).map(() => '').join('');
      app.querySelector('#repoPick').addEventListener('input', ev => {
        const q = ev.target.value.trim().toUpperCase(); if (q.length < 2) return;
        const hits = r.genes.filter(e => e[0].startsWith(q)).slice(0, 40);
        app.querySelector('#repoList').innerHTML = hits.map(e => `<option value="${e[0]}">${escapeHTML(e[1])}</option>`).join('');
      });
    });
    const expl = EXPLORER[id];
    app.querySelector('#expBtn').hidden = !expl;
    extra = null;
    await selectMap(first);
    renderAbout();
  }
  function label(n) { const it = picker.item(n); return it ? (it.short || it.label) : (ds.map_labels && ds.map_labels[n]) || n; }
  async function selectMap(name) {
    mapName = name;
    showAllTargets = false;
    picker.set(name);
    st.textContent = '';
    await render();
  }
  // Decision G, December 2026: PET values are not comparable between maps, so the page can
  // show each map as ranks. The release keeps the raw values; the transform lives here.
  function asRanks(v) {
    const idx = v.map((x, i) => [x, i]).filter(([x]) => x != null && !Number.isNaN(x));
    idx.sort((a, b) => a[0] - b[0]);
    const out = v.map(() => null);
    for (let i = 0; i < idx.length;) {
      let j = i;
      while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
      const r = ((i + j) / 2 + 1) / idx.length * 100;
      for (let k = i; k <= j; k++) out[idx[k][1]] = Math.round(r * 10) / 10;
      i = j + 1;
    }
    return out;
  }
  function rankMode() { const c = app.querySelector('#rankToggle'); return !!(c && !c.disabled && c.checked); }
  function values() {
    const raw = extra && extra.symbol === mapName ? extra.values : ds.maps[mapName];
    return rankMode() && raw ? asRanks(raw) : raw;
  }
  async function render() {
    const v = values();
    if (!v) return;
    const seed = SEEDED.has(dsId) ? index.regions.indexOf(seedName(mapName)) : -1;
    const rb = app.querySelector('#rankBox');
    if (rb) rb.hidden = dsId !== 'receptors';
    await widget.update(v, { scale: ds.scale, label: label(mapName),
      unit: rankMode() ? 'percentile within this map' : mapUnit(ds, mapName), marked, seed: seed >= 0 ? seed : null });
    renderBars(v); renderHist(v); renderTable(v); renderInfo(); renderTargets();
    const q = new URLSearchParams(); if (ids.length > 1) q.set('ds', dsId); q.set('map', mapName);
    if (marked.size) q.set('mark', [...marked].map(i => index.regions[i]).join('|'));
    history.replaceState(null, '', '?' + q.toString() + location.hash);
    const b3 = app.querySelector('#b3Btn'), outlined = [...marked].map(i => index.regions[i]);
    b3.textContent = dsId === 'regions' ? (marked.size ? 'See the marked regions in 3D' : 'See the regions in 3D') : 'See this map in 3D';
    b3.href = in3D(dsId === 'regions' ? [] : [[dsId, mapName]], outlined);
    app.querySelector('#cmpBtn').href = ROOT + 'data/compare/?a=' + encodeURIComponent(dsId + ':' + mapName);
    const gene = dsId === 'receptors' ? petGene(mapName) : null;
    const gb = app.querySelector('#geneBtn'); gb.hidden = !gene;
    if (gene) { gb.textContent = `Compare with its gene (${gene})`; gb.href = ROOT + 'data/compare/?a=' + encodeURIComponent('receptors:' + mapName) + '&b=' + encodeURIComponent('genes:' + gene) + '#chance'; }
    const expl = EXPLORER[dsId];
    if (expl) app.querySelector('#expBtn').href = ROOT + 'data/explorer/?' + (expl === 'gene' ? 'gene=' : expl === 'func' ? 'func=' : 'region=') + encodeURIComponent(mapName);
    app.querySelector('#clearBtn').hidden = !marked.size;
    app.querySelector('#markNote').textContent = marked.size ? 'Marked: ' + [...marked].map(i => index.regions[i]).join(', ') : 'Click a region on the map (or a bar) to mark it.';
  }
  function renderInfo() {
    const info = ds.map_info && ds.map_info[mapName];
    let t = '';
    if (extra && extra.symbol === mapName) t = `${extra.symbol}${extra.name ? ' — ' + extra.name : ''} (from the gene repository). Stability ${fmt(extra.stability, 2)}, detected in ${Math.round(extra.detected * 100)}% of samples.${extra.stability < 0.2 || extra.detected < 0.5 ? ' Weak data: the pattern may be mostly noise.' : ''}`;
    else if (info && info.stability != null) t = `Stability across donors ${fmt(info.stability, 2)}; detected in ${Math.round(info.detected * 100)}% of samples.${info.stability < 0.2 || info.detected < 0.5 ? ' Weak data: the pattern may be mostly noise.' : ''}`;
    else if (info && info.top_targets) t = `Strongest targets within 100-fold of the best affinity: ${info.top_targets.split(';').join(', ')}${info.n_targets ? ` (of ${info.n_targets} in the weighting window)` : ''}.`;
    else if (info && info.targets) t = `Target genes averaged: ${info.targets}.` + (info.note ? (info.note.startsWith('Caution only') ? ' ' + info.note.replace('Caution only, map unchanged: ', 'Caution (the map is unchanged): ') : ` Course correction: ${info.note}.`) : '');
    if (ds.map_groups && ds.map_groups[mapName]) t = `${ds.map_groups[mapName]}. ` + t;
    if (SEEDED.has(dsId) && index.regions.includes(seedName(mapName))) t += ` ${seedName(mapName)} is the seed region, shown in violet: a region's connection with itself is not measured, so it has no value of its own.`;
    const it = picker.item(mapName); if (dsId === 'receptors' && it) t = `${it.category}: ${it.label}.`;
    st.textContent = t;
  }
  // ---------- Target maps: the gene the drug acts on, and the PET map of the protein ----------
  const TARGET_LIMIT = 6;
  const scratch = document.createElement('canvas');   // one full-size canvas, copied down into each thumbnail
  async function thumb(canvas, values, scale, wide = true) {
    const r = await drawMap(scratch, values, { scale });
    const W = wide ? 900 : 620, H = Math.round(scratch.height * W / scratch.width);   // smaller when a long target list is open, to keep memory down
    canvas.width = W; canvas.height = H;
    canvas.getContext('2d').drawImage(scratch, 0, 0, W, H);
    return r;
  }
  function targetList() {
    const info = (ds.map_info && ds.map_info[mapName]) || {};
    const raw = info.targets || info.top_targets || '';
    return { genes: raw.split(';').map(x => x.trim()).filter(Boolean), weighted: !info.targets && !!info.top_targets, n: info.n_targets };
  }
  function renderTargets() {
    const panel = app.querySelector('#targetPanel');
    const { genes, weighted, n } = targetList();
    panel.hidden = !genes.length || (extra && extra.symbol === mapName);
    if (panel.hidden) return;
    const job = ++targetJob;
    // Targets with a PET tracer first: mRNA against PET is the comparison the course asks for.
    const ordered = genes.slice().sort((a, b) => (petForGene(b).length ? 1 : 0) - (petForGene(a).length ? 1 : 0));
    const shown = showAllTargets ? ordered : ordered.slice(0, TARGET_LIMIT);
    const withPet = ordered.filter(g => petForGene(g).length).length;
    app.querySelector('#targetNote').innerHTML =
      (weighted ? `The ${genes.length} strongest targets of ${escapeHTML(label(mapName))}${n ? ` (of ${escapeHTML(n)} within 100-fold of its best affinity)` : ''}`
                : `${genes.length === 1 ? 'The target gene' : `The ${genes.length} target genes`} averaged into the map above`)
      + `: where each gene is made, from the Allen mRNA maps, and — for ${withPet === 0 ? 'none of them' : withPet === ordered.length ? 'all of them' : withPet + ' of them'} — where the protein itself binds a PET tracer in the living brain.`
      + (withPet ? ' mRNA and PET often disagree, most for presynaptic targets such as transporters: the message is made in the cell bodies and the protein sits where the axons end.' : '');
    const grid = app.querySelector('#targetMaps');
    grid.innerHTML = shown.map(g => {
      const keys = petForGene(g), pet = keys.length ? petInfo(keys[0]) : null;
      const cmp = ROOT + 'data/compare/?a=' + encodeURIComponent('genes:' + g) + (pet ? '&b=' + encodeURIComponent('receptors:' + keys[0]) : '');
      return `<div class="target-row" data-target="${escapeHTML(g)}">
        <h3>${escapeHTML(g)}${pet ? ` <span class="muted">— ${escapeHTML(pet.protein)}</span>` : ''}</h3>
        <div class="target-maps">
          <figure class="gene-side"><figcaption>${escapeHTML(g)} mRNA (Allen, z)</figcaption>
            <canvas class="gene-map" role="img" aria-label="Loading the ${escapeHTML(g)} expression map"></canvas>
            <p class="small muted range"></p></figure>
          ${pet ? `<figure class="pet-side"><figcaption>PET: ${escapeHTML(pet.protein)} (${escapeHTML(pet.source)})</figcaption>
            <canvas class="pet-map" role="img" aria-label="Loading the ${escapeHTML(pet.protein)} PET map"></canvas>
            <p class="small muted range"></p></figure>`
          : `<div class="target-none"><p class="small muted">No PET tracer map for this protein in the release. The 18 PET and SPECT maps cover the receptors and transporters with a published tracer atlas.</p></div>`}
        </div>
        <p class="target-links small"><a href="${ROOT}data/genes/?map=${encodeURIComponent(g)}">Open the ${escapeHTML(g)} gene page</a> · <a href="${in3D([...(pet ? [['receptors', keys[0]]] : []), ['genes', g]])}">See ${pet ? 'mRNA and PET' : 'it'} in 3D</a>${
          pet ? ` · <a href="${ROOT}data/receptors/?map=${encodeURIComponent(keys[0])}">Open the PET page</a> · <a href="${cmp}#chance">Compare mRNA with PET</a>` : ` · <a href="${cmp}">Compare this gene with another map</a>`}</p>
      </div>`;
    }).join('');
    const more = app.querySelector('#moreTargets');
    more.hidden = ordered.length <= TARGET_LIMIT;
    more.textContent = showAllTargets ? `Show the first ${TARGET_LIMIT} targets` : `Show all ${ordered.length} targets`;
    drawTargets(job, shown);
  }
  async function drawTargets(job, genes) {
    const genesDs = await loadDataset('genes');
    const petDs = genes.some(g => petForGene(g).length) ? await loadDataset('receptors') : null;
    for (const g of genes) {
      if (job !== targetJob) return;
      const row = app.querySelector(`.target-row[data-target="${CSS.escape(g)}"]`);
      if (!row) continue;
      let vals = genesDs.maps[g], source = '';
      if (!vals) { const r = await repoGene(g); if (r) { vals = r.values; source = ` · gene repository, stability ${fmt(r.stability, 2)}`; } }
      if (job !== targetJob) return;
      const gc = row.querySelector('canvas.gene-map');
      if (vals && gc) {
        const { vmin, vmax } = await thumb(gc, vals, genesDs.scale, genes.length <= TARGET_LIMIT);
        gc.setAttribute('aria-label', `Where ${g} messenger RNA is made across the brain`);
        row.querySelector('.gene-side .range').textContent = `${fmt(vmin, 2)} to ${fmt(vmax, 2)} ${genesDs.unit}${source}`;
      } else if (gc) {
        row.querySelector('.gene-side').innerHTML = `<figcaption>${g} mRNA</figcaption><p class="small muted">${g} is not in the Allen repository, so it has no expression map.</p>`;
      }
      const keys = petForGene(g);
      const pc = row.querySelector('canvas.pet-map');
      if (keys.length && pc && petDs) {
        if (job !== targetJob) return;
        const { vmin, vmax } = await thumb(pc, petDs.maps[keys[0]], petDs.scale, genes.length <= TARGET_LIMIT);
        pc.setAttribute('aria-label', `PET map of ${petInfo(keys[0]).protein} across the brain`);
        row.querySelector('.pet-side .range').textContent = `${fmt(vmin, 2)} to ${fmt(vmax, 2)} ${petDs.unit}`;
      }
    }
  }
  // Break a long axis title over two lines on a narrow screen, so it is not cut off at the plot's edge
  function wrapTitle(t, max) {
    t = String(t || '');
    if (t.length <= max) return t;
    const cut = t.lastIndexOf(' ', Math.min(t.length - 1, Math.round(t.length / 2) + 6));
    return cut > 0 ? t.slice(0, cut) + '<br>' + t.slice(cut + 1) : t;
  }
  const narrowPlot = id => { const el = document.getElementById(id); return !!el && el.clientWidth > 0 && el.clientWidth < 560; };
  function sortedRows(v) { return v.map((x, i) => [x, i]).filter(r => r[0] != null).sort((a, b) => b[0] - a[0]); }
  function renderBars(v) {
    const rows = sortedRows(v).reverse();
    const nb = narrowPlot('bars');
    window.Plotly.react('bars', [{ type: 'bar', orientation: 'h', x: rows.map(r => r[0]), y: rows.map(r => index.regions[r[1]]),
      marker: { color: rows.map(r => marked.has(r[1]) ? '#ffffff' : groupColor(index.groups[index.regions[r[1]]])), line: { color: rows.map(r => marked.has(r[1]) ? '#ffd166' : 'rgba(0,0,0,0)'), width: 2 } },
      hovertemplate: '%{y}: %{x:.3f}<extra></extra>' }],
      { margin: { l: nb ? 100 : 210, r: nb ? 12 : 20, t: 10, b: nb ? 60 : 40 }, height: Math.max(420, rows.length * (nb ? 28 : 15) + 60), paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
        font: { color: '#dbe7f3', size: 11 },
        xaxis: { title: nb ? wrapTitle(ds.unit, 24) : ds.unit, gridcolor: 'rgba(255,255,255,0.1)', zerolinecolor: '#999', nticks: nb ? 4 : undefined, tickangle: 0 },
        yaxis: { automargin: true, tickfont: { size: nb ? 10 : 11 },
                 // on a phone long names break over two lines, leaving the bars room to be read
                 ...(nb ? { tickmode: 'array', tickvals: rows.map(r => index.regions[r[1]]), ticktext: rows.map(r => wrapTitle(index.regions[r[1]], 16)) } : {}) } },
      { displaylogo: false, responsive: true });
    const el = document.getElementById('bars');
    el.removeAllListeners && el.removeAllListeners('plotly_click');
    el.on('plotly_click', e => { const k = index.regions.indexOf(e.points[0].y); if (k >= 0) { marked.has(k) ? marked.delete(k) : marked.add(k); render(); } });
  }
  function renderHist(v) {
    const vals = v.filter(x => x != null);
    window.Plotly.react('hist', [{ type: 'histogram', x: vals, marker: { color: '#3aa0e6' }, nbinsx: 20, hovertemplate: '%{x}: %{y} regions<extra></extra>' }],
      { margin: { l: 50, r: 10, t: 10, b: 45 }, height: 300, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' },
        // standoffs keep the first x label and the y axis's 0 apart in the corner
        xaxis: { title: narrowPlot('hist') ? wrapTitle(ds.unit, 34) : ds.unit, gridcolor: 'rgba(255,255,255,0.1)', ticklabelstandoff: 4 },
        yaxis: { title: 'regions', gridcolor: 'rgba(255,255,255,0.1)', ticklabelstandoff: 6 }, bargap: 0.05 },
      { displaylogo: false, responsive: true });
  }
  function renderTable(v) {
    const t = app.querySelector('#tbl');
    t.querySelector('caption').textContent = `${label(mapName)} in ${v.filter(x => x != null).length} regions, highest first (${ds.unit}). Gray regions on the map have no value.`;
    t.querySelector('thead').innerHTML = '<tr><th class="num">Rank</th><th>Region</th><th>Abbr.</th><th>Group</th><th class="num">Value</th></tr>';
    t.querySelector('tbody').innerHTML = sortedRows(v).map(([x, i], r) => `<tr${marked.has(i) ? ' style="background:rgba(255,209,102,0.15)"' : ''}><td class="num">${r + 1}</td><td>${escapeHTML(index.regions[i])}</td><td>${escapeHTML(index.abbr[index.regions[i]])}</td><td>${escapeHTML(index.groups[index.regions[i]])}</td><td class="num">${fmt(x, 3)}</td></tr>`).join('');
  }
  function renderAbout() {
    const e = ds.entry;
    app.querySelector('#about').innerHTML = `<h2>About this dataset ${BADGE[e.status] || ''}</h2>
      <p>${escapeHTML(e.what || '')}</p>
      ${e.caution ? `<p class="callout"><strong>Read with care.</strong> ${escapeHTML(e.caution)}</p>` : ''}
      <p class="small"><strong>Units:</strong> ${escapeHTML(e.unit)} · <strong>Maps:</strong> ${e.n_maps} · <strong>Regions with data:</strong> ${e.n_regions} of the 60 course regions</p>
      <p class="small"><strong>License:</strong> ${escapeHTML(LICENSE_TEXT[e.license] || e.license)}</p>
      <p class="small"><strong>Cite:</strong> ${escapeHTML(e.citation || '')}</p>
      <p class="small"><strong>Files:</strong> <a href="${DATA + e.source}">${escapeHTML(e.source)}</a> (source table) · <a href="${DATA + e.json}">${escapeHTML(e.json)}</a> · release ${RELEASE} · <a href="${ROOT}data/downloads/">all downloads</a></p>`;
  }

  app.querySelectorAll('.ds-tab').forEach(b => b.addEventListener('click', () => { delete app.dataset.default; selectDataset(b.dataset.id); }));
  app.querySelector('#repoAdd').addEventListener('click', async () => {
    const sym = app.querySelector('#repoPick').value.trim(); if (!sym) return;
    if (ds.maps[sym.toUpperCase()]) return selectMap(sym.toUpperCase());
    st.textContent = 'Loading ' + sym + '…';
    const g = await repoGene(sym);
    if (!g) { st.textContent = `${sym} is not in the Allen microarray set. Check the official gene symbol.`; return; }
    extra = g; mapName = g.symbol; picker.set(g.symbol); await render();
  });
  app.querySelector('#pngBtn').addEventListener('click', () => widget.exportPNG(`${dsId}_${mapName}.png`.replace(/[^\w.-]+/g, '_'), label(mapName)));
  app.querySelector('#csvBtn').addEventListener('click', () => downloadCSV(`${dsId}_${mapName}.csv`.replace(/[^\w.-]+/g, '_'), ['region', 'abbreviation', 'group', mapName],
    values().map((x, i) => [index.regions[i], index.abbr[index.regions[i]], index.groups[index.regions[i]], x])));
  app.querySelector('#linkBtn').addEventListener('click', async () => { try { await navigator.clipboard.writeText(location.href); st.textContent = 'Link copied.'; } catch { st.textContent = location.href; } });
  app.querySelector('#clearBtn').addEventListener('click', () => { marked.clear(); render(); });
  app.querySelector('#moreTargets').addEventListener('click', () => { showAllTargets = !showAllTargets; renderTargets(); });

  const wantMap = params.get('map') || params.get('gene');
  await selectDataset(dsId, wantMap);
  if (wantMap && !ds.maps[wantMap] && ds.repository) { app.querySelector('#repoPick').value = wantMap; app.querySelector('#repoAdd').click(); }
}

const app = document.getElementById('app');
if (app && app.dataset.datasets) mountDatasetPage(app).catch(err => { app.innerHTML = `<p class="status error">Could not load the data: ${escapeHTML(err.message)}</p>`; console.error(err); });
