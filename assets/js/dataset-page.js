// One template for every dataset page: pick a map, see it on the brain,
// ranked, as a distribution and as a table; download it; send it to Compare.
// Usage: <div id="app" data-datasets="drugs,drug-classes,antipsychotics"></div>
// SPDX-License-Identifier: MIT
import { ROOT, DATA, RELEASE } from './site.js';
import { loadIndex, loadDataset, loadRepoIndex, repoGene, downloadCSV, escapeHTML, fmt } from './data.js';
import { mapWidget } from './brainmap.js';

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
        <div><label for="mapPick">Map</label>
          <input id="mapPick" type="search" list="mapList" autocomplete="off" style="min-width:300px">
          <datalist id="mapList"></datalist></div>
        <div><label for="groupPick">Show</label><select id="groupPick"></select></div>
        <div class="repo-box" hidden><label for="repoPick">Add any gene (20,736 in the Allen repository)</label>
          <span style="display:flex;gap:6px"><input id="repoPick" type="search" list="repoList" placeholder="e.g. PVALB" autocomplete="off"><datalist id="repoList"></datalist><button id="repoAdd" class="secondary">Show</button></span></div>
      </div>
      <p class="status" id="status" role="status"></p>
      <div id="map"></div>
      <div class="controls no-print">
        <button id="pngBtn" class="secondary">Download map (PNG)</button>
        <button id="csvBtn" class="secondary">Download this map (CSV)</button>
        <a id="cmpBtn" class="button secondary" href="#">Compare with another map</a>
        <a id="expBtn" class="button secondary" href="#" hidden>Open in the Data Explorer</a>
        <button id="linkBtn" class="secondary">Copy link to this view</button>
        <button id="clearBtn" class="secondary" hidden>Clear marked regions</button>
      </div>
      <p class="small muted" id="markNote"></p>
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
  let ds = null, mapName = null, extra = null;

  async function selectDataset(id, wantMap) {
    dsId = id;
    app.querySelectorAll('.ds-tab').forEach(b => { const on = b.dataset.id === id; b.setAttribute('aria-selected', on); b.classList.toggle('secondary', !on); });
    st.textContent = 'Loading…';
    ds = await loadDataset(id);
    const names = Object.keys(ds.maps);
    const groups = ds.map_groups ? [...new Set(Object.values(ds.map_groups).filter(Boolean))].sort() : [];
    const gp = app.querySelector('#groupPick');
    gp.innerHTML = `<option value="">All ${names.length} maps</option>` + groups.map(g => `<option>${escapeHTML(g)}</option>`).join('');
    gp.parentElement.hidden = !groups.length;
    fillList();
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
    await selectMap(wantMap && ds.maps[wantMap] ? wantMap : (app.dataset.default && ds.maps[app.dataset.default] ? app.dataset.default : names[0]));
    renderAbout();
  }
  function label(n) { return (ds.map_labels && ds.map_labels[n]) || n; }
  function fillList() {
    const g = app.querySelector('#groupPick').value;
    const names = Object.keys(ds.maps).filter(n => !g || (ds.map_groups && ds.map_groups[n] === g));
    app.querySelector('#mapList').innerHTML = names.map(n => `<option value="${escapeHTML(n)}">${escapeHTML(label(n) !== n ? label(n) : (ds.map_groups && ds.map_groups[n]) || '')}</option>`).join('');
  }
  async function selectMap(name) {
    mapName = name;
    app.querySelector('#mapPick').value = name;
    st.textContent = '';
    await render();
  }
  function values() { return extra && extra.symbol === mapName ? extra.values : ds.maps[mapName]; }
  async function render() {
    const v = values();
    if (!v) return;
    await widget.update(v, { scale: ds.scale, label: label(mapName), unit: ds.unit, marked });
    renderBars(v); renderHist(v); renderTable(v); renderInfo();
    const q = new URLSearchParams(); if (ids.length > 1) q.set('ds', dsId); q.set('map', mapName);
    if (marked.size) q.set('mark', [...marked].map(i => index.regions[i]).join('|'));
    history.replaceState(null, '', '?' + q.toString());
    app.querySelector('#cmpBtn').href = ROOT + 'data/compare/?a=' + encodeURIComponent(dsId + ':' + mapName);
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
    else if (info && info.targets) t = `Target genes averaged: ${info.targets}.`;
    if (ds.map_groups && ds.map_groups[mapName]) t = `${ds.map_groups[mapName]}. ` + t;
    st.textContent = t;
  }
  function sortedRows(v) { return v.map((x, i) => [x, i]).filter(r => r[0] != null).sort((a, b) => b[0] - a[0]); }
  function renderBars(v) {
    const rows = sortedRows(v).reverse();
    window.Plotly.react('bars', [{ type: 'bar', orientation: 'h', x: rows.map(r => r[0]), y: rows.map(r => index.regions[r[1]]),
      marker: { color: rows.map(r => marked.has(r[1]) ? '#ffffff' : groupColor(index.groups[index.regions[r[1]]])), line: { color: rows.map(r => marked.has(r[1]) ? '#ffd166' : 'rgba(0,0,0,0)'), width: 2 } },
      hovertemplate: '%{y}: %{x:.3f}<extra></extra>' }],
      { margin: { l: 210, r: 20, t: 10, b: 40 }, height: Math.max(420, rows.length * 15 + 60), paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
        font: { color: '#dbe7f3', size: 11 }, xaxis: { title: ds.unit, gridcolor: 'rgba(255,255,255,0.1)', zerolinecolor: '#999' }, yaxis: { automargin: true } },
      { displaylogo: false, responsive: true });
    const el = document.getElementById('bars');
    el.removeAllListeners && el.removeAllListeners('plotly_click');
    el.on('plotly_click', e => { const k = index.regions.indexOf(e.points[0].y); if (k >= 0) { marked.has(k) ? marked.delete(k) : marked.add(k); render(); } });
  }
  function renderHist(v) {
    const vals = v.filter(x => x != null);
    window.Plotly.react('hist', [{ type: 'histogram', x: vals, marker: { color: '#3aa0e6' }, nbinsx: 20, hovertemplate: '%{x}: %{y} regions<extra></extra>' }],
      { margin: { l: 50, r: 10, t: 10, b: 45 }, height: 300, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' },
        xaxis: { title: ds.unit, gridcolor: 'rgba(255,255,255,0.1)' }, yaxis: { title: 'regions', gridcolor: 'rgba(255,255,255,0.1)' }, bargap: 0.05 },
      { displaylogo: false, responsive: true });
  }
  function renderTable(v) {
    const t = app.querySelector('#tbl');
    t.querySelector('caption').textContent = `${label(mapName)} in ${v.filter(x => x != null).length} regions, highest first (${ds.unit}). Grey regions on the map have no value.`;
    t.querySelector('thead').innerHTML = '<tr><th class="num">Rank</th><th>Region</th><th>Abbr.</th><th>Group</th><th class="num">Value</th></tr>';
    t.querySelector('tbody').innerHTML = sortedRows(v).map(([x, i], r) => `<tr${marked.has(i) ? ' style="background:rgba(255,209,102,0.15)"' : ''}><td class="num">${r + 1}</td><td>${escapeHTML(index.regions[i])}</td><td>${escapeHTML(index.abbr[index.regions[i]])}</td><td>${escapeHTML(index.groups[index.regions[i]])}</td><td class="num">${fmt(x, 3)}</td></tr>`).join('');
  }
  function renderAbout() {
    const e = ds.entry;
    app.querySelector('#about').innerHTML = `<h2>About this dataset ${BADGE[e.status] || ''}</h2>
      <p>${escapeHTML(e.what || '')}</p>
      ${e.caution ? `<p class="callout"><strong>Read with care.</strong> ${escapeHTML(e.caution)}</p>` : ''}
      <p class="small"><strong>Units:</strong> ${escapeHTML(e.unit)} · <strong>Maps:</strong> ${e.n_maps} · <strong>Regions with data:</strong> ${e.n_regions} of 62</p>
      <p class="small"><strong>License:</strong> ${escapeHTML(LICENSE_TEXT[e.license] || e.license)}</p>
      <p class="small"><strong>Cite:</strong> ${escapeHTML(e.citation || '')}</p>
      <p class="small"><strong>Files:</strong> <a href="${DATA + e.source}">${escapeHTML(e.source)}</a> (source table) · <a href="${DATA + e.json}">${escapeHTML(e.json)}</a> · release ${RELEASE} · <a href="${ROOT}data/downloads/">all downloads</a></p>`;
  }

  app.querySelectorAll('.ds-tab').forEach(b => b.addEventListener('click', () => { delete app.dataset.default; selectDataset(b.dataset.id); }));
  app.querySelector('#groupPick').addEventListener('change', fillList);
  app.querySelector('#mapPick').addEventListener('change', e => { const n = e.target.value; if (ds.maps[n]) selectMap(n); else { const hit = Object.keys(ds.maps).find(k => k.toLowerCase() === n.toLowerCase() || label(k).toLowerCase() === n.toLowerCase()); if (hit) selectMap(hit); else st.textContent = `No map called “${n}” here.`; } });
  app.querySelector('#repoAdd').addEventListener('click', async () => {
    const sym = app.querySelector('#repoPick').value.trim(); if (!sym) return;
    if (ds.maps[sym.toUpperCase()]) return selectMap(sym.toUpperCase());
    st.textContent = 'Loading ' + sym + '…';
    const g = await repoGene(sym);
    if (!g) { st.textContent = `${sym} is not in the Allen microarray set. Check the official gene symbol.`; return; }
    extra = g; mapName = g.symbol; app.querySelector('#mapPick').value = g.symbol; await render();
  });
  app.querySelector('#pngBtn').addEventListener('click', () => widget.exportPNG(`${dsId}_${mapName}.png`.replace(/[^\w.-]+/g, '_'), label(mapName)));
  app.querySelector('#csvBtn').addEventListener('click', () => downloadCSV(`${dsId}_${mapName}.csv`.replace(/[^\w.-]+/g, '_'), ['region', 'abbreviation', 'group', mapName],
    values().map((x, i) => [index.regions[i], index.abbr[index.regions[i]], index.groups[index.regions[i]], x])));
  app.querySelector('#linkBtn').addEventListener('click', async () => { try { await navigator.clipboard.writeText(location.href); st.textContent = 'Link copied.'; } catch { st.textContent = location.href; } });
  app.querySelector('#clearBtn').addEventListener('click', () => { marked.clear(); render(); });

  const wantMap = params.get('map') || params.get('gene');
  await selectDataset(dsId, wantMap);
  if (wantMap && !ds.maps[wantMap] && ds.repository) { app.querySelector('#repoPick').value = wantMap; app.querySelector('#repoAdd').click(); }
}

const app = document.getElementById('app');
if (app && app.dataset.datasets) mountDatasetPage(app).catch(err => { app.innerHTML = `<p class="status error">Could not load the data: ${escapeHTML(err.message)}</p>`; console.error(err); });
