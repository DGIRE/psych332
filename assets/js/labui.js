// SPDX-License-Identifier: MIT
// Page pieces shared by the lab analysis pages: the recording loader, Plotly helpers in the site's
// dark style, and the shape-classification panel (PCA, UMAP, clustergram, cluster averages).
import * as B from './biosignal.js';

export const $ = id => document.getElementById(id);
export const PAL = ['#4e9ad8', '#e2793f', '#9ae08a', '#c9a0ff', '#ffd47a', '#f0a0c8', '#6fd3d3', '#b8b8b8'];
export const f2 = (v, d = 2) => Number.isFinite(v) ? v.toFixed(d) : '–';
export const pq = p => !Number.isFinite(p) ? '–' : p < 0.001 ? '< 0.001' : '= ' + p.toFixed(3);
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

// ---------------------------------------------------------------- Plotly in the site style
const AXIS = { gridcolor: 'rgba(160,190,220,0.12)', zerolinecolor: 'rgba(160,190,220,0.3)', linecolor: 'rgba(160,190,220,0.3)', tickfont: { size: 11 }, title: { font: { size: 12 } }, automargin: true };
export function plot(id, traces, layout = {}, config = {}) {
  const el = typeof id === 'string' ? $(id) : id;
  const L = { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(8,20,34,0.55)', font: { color: '#c8d8f0', family: '-apple-system, Segoe UI, Roboto, sans-serif', size: 12 },
    margin: { l: 58, r: 16, t: 30, b: 46 }, height: 300, hovermode: 'closest', showlegend: false, legend: { orientation: 'h', y: 1.12, x: 0, font: { size: 11 } }, ...layout };
  for (const k of Object.keys(L)) if (/^[xy]axis\d*$/.test(k)) L[k] = { ...AXIS, ...L[k], title: typeof L[k].title === 'string' ? { text: L[k].title, font: { size: 12 } } : L[k].title };
  if (!L.xaxis) L.xaxis = { ...AXIS }; if (!L.yaxis) L.yaxis = { ...AXIS };
  return Plotly.react(el, traces, L, { responsive: true, displaylogo: false, modeBarButtonsToRemove: ['lasso2d', 'select2d', 'autoScale2d', 'toggleSpikelines'], toImageButtonOptions: { format: 'png', scale: 2 }, ...config });
}
/** Min–max decimation of a long trace for display: keeps every peak visible. */
export function decimate(x, fs, t0 = 0, maxPts = 5000) {
  const n = x.length; if (n <= maxPts) return { t: Array.from({ length: n }, (_, i) => t0 + i / fs), y: Array.from(x) };
  const b = Math.ceil(n / (maxPts / 2)), t = [], y = [];
  for (let s = 0; s < n; s += b) { let lo = s, hi = s; for (let i = s; i < Math.min(n, s + b); i++) { if (x[i] < x[lo]) lo = i; if (x[i] > x[hi]) hi = i; } const [a, c] = lo < hi ? [lo, hi] : [hi, lo]; t.push(t0 + a / fs, t0 + c / fs); y.push(x[a], x[c]); }
  return { t, y };
}
export function line(t, y, color, name, width = 1.2, extra = {}) { return { type: t.length > 4000 ? 'scattergl' : 'scatter', mode: 'lines', x: t, y, name, line: { color, width }, hovertemplate: `%{x:.3f} s, %{y:.1f}<extra>${esc(name || '')}</extra>`, ...extra }; }
export function band(t, lo, hi, color) { return { type: 'scatter', mode: 'lines', x: [...t, ...t.slice().reverse()], y: [...hi, ...lo.slice().reverse()], fill: 'toself', fillcolor: color, line: { width: 0 }, hoverinfo: 'skip', showlegend: false }; }

// ---------------------------------------------------------------- the recording loader
/**
 * opts: { el, synthetic: [{ id, label, make() }], roles: [{ id, label, prefer: RegExp, index }],
 *         onReady(rec, chosen: { roleId: channel }) }
 * A channel is { name, fs, t0, data, unit }. The analysis window is applied before onReady.
 */
export function loader({ el, synthetic, roles, onReady, window: win = true }) {
  const box = $(el);
  box.innerHTML = `<div class="fig-title">The recording</div>
    <div class="controls"><label>Data <select class="srcSel">${synthetic.map(s => `<option value="${s.id}">${esc(s.label)}</option>`).join('')}<option value="file">My recording…</option></select></label>
    <label class="filebtn">Choose files<input type="file" class="fileIn" multiple accept=".wav,.txt,.nwb"></label></div>
    <p class="muted small">Older Spike Recorder: choose the <code>.wav</code> file and its <code>-events.txt</code> file together. Spike Recorder 4: choose the <code>.nwb</code> file. You can also drop files here. Files are read on your computer and never uploaded.</p>
    <div class="controls rolePick"></div>
    ${win ? '<div class="controls"><label>Analyze from <input type="number" class="tFrom" min="0" step="1" value="0" style="width:5.5em"> to <input type="number" class="tTo" min="0" step="1" style="width:5.5em"> s</label><button class="sec applyWin">Apply</button></div>' : ''}
    <div class="readout recInfo"></div>`;
  const q = s => box.querySelector(s), state = { rec: null };
  function chosen() { const out = {}; roles.forEach(r => { const s = q(`select[data-role="${r.id}"]`); out[r.id] = state.rec.channels[+(s ? s.value : 0)]; }); return out; }
  function windowed(ch) {
    if (!win) return ch;
    const a = Math.max(0, +q('.tFrom').value || 0), bRaw = +q('.tTo').value, dur = ch.data.length / ch.fs, b = bRaw > a ? Math.min(bRaw, dur) : dur;
    const i0 = Math.floor(a * ch.fs), i1 = Math.floor(b * ch.fs);
    return { ...ch, data: ch.data.subarray(i0, i1), t0: ch.t0 + a, offset: a };
  }
  async function fire() {
    const c = chosen(), w = {}; for (const k in c) w[k] = windowed(c[k]);
    q('.recInfo').innerHTML = info(state.rec) + `<br><span class="muted">Running the analyses…</span>`; await nextFrame();
    try { await onReady(state.rec, w); q('.recInfo').innerHTML = info(state.rec); }
    catch (e) { console.error(e); q('.recInfo').innerHTML = info(state.rec) + `<br><span style="color:#ffb09a">Could not analyze this recording: ${esc(e.message)}</span>`; }
  }
  function info(rec) {
    const ch = rec.channels.map(c => `${esc(c.name)} (${+c.fs.toFixed(2)} Hz, ${(c.data.length / c.fs).toFixed(1)} s)`).join('; ');
    const ev = rec.events.length ? `${rec.events.length} markers (${[...new Set(rec.events.map(e => e.label))].slice(0, 8).map(esc).join(', ')}${new Set(rec.events.map(e => e.label)).size > 8 ? ', …' : ''})` : 'no markers';
    return `<strong>${esc(rec.name)}</strong> · ${esc(rec.format)} · ${ch} · ${ev}.${rec.notes && rec.notes.length ? `<br><span class="muted">${rec.notes.map(esc).join(' ')}</span>` : ''}`;
  }
  function setRec(rec) {
    state.rec = rec;
    q('.rolePick').innerHTML = roles.map(r => {
      let def = rec.channels.findIndex(c => r.prefer && r.prefer.test(c.name)); if (def < 0) def = Math.min(r.index || 0, rec.channels.length - 1);
      return `<label>${esc(r.label)} <select data-role="${r.id}">${rec.channels.map((c, i) => `<option value="${i}" ${i === def ? 'selected' : ''}>${esc(c.name)}${c.series ? ' · ' + esc(c.series) : ''}</option>`).join('')}</select></label>`;
    }).join('');
    q('.rolePick').querySelectorAll('select').forEach(s => s.addEventListener('change', fire));
    if (win) { q('.tFrom').value = 0; q('.tTo').value = Math.floor(Math.min(...rec.channels.map(c => c.data.length / c.fs))); }
    fire();
  }
  async function fromFiles(files) {
    q('.recInfo').textContent = 'Reading…';
    try { const rec = await B.readRecording(files); q('.srcSel').value = 'file'; setRec(rec); }
    catch (e) { q('.recInfo').innerHTML = `<span style="color:#ffb09a">${esc(e.message)}</span>`; }
  }
  q('.srcSel').addEventListener('change', e => { const s = synthetic.find(x => x.id === e.target.value); if (s) setRec(s.make()); else q('.fileIn').click(); });
  q('.fileIn').addEventListener('change', e => { if (e.target.files.length) fromFiles(e.target.files); });
  if (win) q('.applyWin').addEventListener('click', fire);
  box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('drop'); });
  box.addEventListener('dragleave', () => box.classList.remove('drop'));
  box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('drop'); if (e.dataTransfer.files.length) fromFiles(e.dataTransfer.files); });
  setRec(synthetic[0].make());
  return { get rec() { return state.rec; }, refresh: fire };
}

// ---------------------------------------------------------------- shape classification
/**
 * Classify waveforms by shape and show PCA, UMAP, a clustergram and the cluster averages.
 * opts: { el, items: [{ chans: [Float32Array per channel], known?: string }], t: [seconds],
 *         chanNames, unit, maxItems = 400, knownName = 'marker', kDefault, title }
 */
export function clusterPanel(el, opts) {
  const box = $(el), id = el + '_';
  box.innerHTML = `<div class="controls">
      <label>Groups (k) <input type="range" id="${id}k" min="1" max="8" value="${opts.kDefault || 3}"> <span id="${id}kL"></span></label>
      <label>Compare <select id="${id}norm"><option value="shape">shape only (each waveform scaled to the same size)</option><option value="raw">shape and size</option></select></label>
    </div>
    <div class="statrow" id="${id}stats"></div>
    <div class="two"><div><div class="maphead">PCA: each dot is one waveform</div><div id="${id}pca"></div></div><div><div class="maphead">UMAP</div><div id="${id}umap"></div></div></div>
    <div class="two"><div><div class="maphead">How much each principal component explains</div><div id="${id}scree"></div></div><div><div class="maphead">PC1 and PC2 as waveforms (what moves a dot along each axis)</div><div id="${id}load"></div></div></div>
    <div class="maphead">Clustergram: correlation between every pair of waveforms, ordered by the clustering tree</div><div id="${id}cg"></div>
    <div class="maphead">Average waveform of each group</div><div id="${id}avg"></div>
    <div class="tablewrap" id="${id}tab"></div>
    <div class="readout" id="${id}ro"></div>`;
  let st = null;
  const sel = B.thin(opts.items.length, opts.maxItems || 400), items = sel.map(i => opts.items[i]);
  const nc = items[0].chans.length, PTS = 50;
  function features(norm) {
    return items.map(it => { const parts = it.chans.map(c => B.resampleRow(c, PTS)); const f = new Float64Array(PTS * nc); parts.forEach((p, c) => { const m = B.mean(p); for (let k = 0; k < PTS; k++) f[c * PTS + k] = p[k] - m; });
      if (norm === 'shape') { let s = 0; for (const v of f) s += v * v; s = Math.sqrt(s) || 1; for (let k = 0; k < f.length; k++) f[k] /= s; } return f; });
  }
  async function compute() {
    const norm = $(id + 'norm').value, X = features(norm), D = norm === 'shape' ? B.corrDist(X) : B.euclidDist(X), H = B.hclust(D), P = B.pca(X, 2);
    const sil = [2, 3, 4, 5, 6].filter(k => k < X.length).map(k => [k, B.silhouette(D, H.cut(k))]); const best = sil.reduce((a, b) => b[1] > a[1] ? b : a, [1, -1]);
    st = { X, D, H, P, sil, best, norm, emb: null };
    draw();
    $(id + 'umap').innerHTML = '<p class="muted">Computing UMAP…</p>'; await nextFrame();
    try { const my = st; const emb = await B.umap(X, { seed: 3 }); if (my !== st) return; st.emb = emb; drawUmap(); } catch (e) { $(id + 'umap').innerHTML = `<p class="muted">UMAP could not run: ${esc(e.message)}</p>`; }
  }
  function labels() { const k = +$(id + 'k').value; return k <= 1 ? new Array(items.length).fill(0) : st.H.cut(k); }
  function hover(i) { const it = items[i]; return `#${sel[i] + 1}${it.known ? ' · ' + esc(it.known) : ''}${it.when != null ? ' · ' + it.when.toFixed(2) + ' s' : ''}`; }
  function scatter(xy, lab) {
    const K = Math.max(...lab) + 1, known = [...new Set(items.map(i => i.known).filter(Boolean))], SYM = ['circle', 'diamond', 'square', 'triangle-up', 'x', 'cross', 'star', 'triangle-down'];
    return Array.from({ length: K }, (_, c) => { const ix = lab.map((l, i) => l === c ? i : -1).filter(i => i >= 0);
      return { type: 'scatter', mode: 'markers', x: ix.map(i => xy[i][0]), y: ix.map(i => xy[i][1]), name: `group ${c + 1}`, text: ix.map(hover), hovertemplate: '%{text}<extra>group ' + (c + 1) + '</extra>',
        marker: { color: PAL[c % PAL.length], size: 8, opacity: 0.85, line: { width: 0.5, color: '#0b1a2a' }, symbol: known.length > 1 ? ix.map(i => SYM[known.indexOf(items[i].known) % SYM.length]) : 'circle' } }; });
  }
  function drawUmap() { if (!st || !st.emb) return; plot(id + 'umap', scatter(st.emb, labels()), { height: 320, xaxis: { title: 'UMAP 1', showticklabels: false }, yaxis: { title: 'UMAP 2', showticklabels: false } }); }
  function draw() {
    const lab = labels(), K = Math.max(...lab) + 1; $(id + 'kL').textContent = $(id + 'k').value;
    const known = [...new Set(items.map(i => i.known).filter(Boolean))];
    $(id + 'stats').innerHTML = `<div class="stat"><div class="big">${items.length}</div><div class="lab">waveforms${opts.items.length > items.length ? ` (an even sample of ${opts.items.length})` : ''}</div></div>
      <div class="stat"><div class="big">${(100 * (st.P.explained[0] + st.P.explained[1])).toFixed(0)}%</div><div class="lab">of the variation is on PC1 and PC2</div></div>
      <div class="stat"><div class="big">${st.best[0]}</div><div class="lab">groups fit best (silhouette ${f2(st.best[1])})</div></div>`;
    plot(id + 'pca', scatter(st.P.scores, lab), { height: 320, xaxis: { title: `PC1 (${(100 * st.P.explained[0]).toFixed(0)}%)` }, yaxis: { title: `PC2 (${(100 * st.P.explained[1]).toFixed(0)}%)` }, showlegend: known.length > 1 ? false : false });
    drawUmap();
    plot(id + 'scree', [{ type: 'bar', x: st.P.explained.map((_, i) => 'PC' + (i + 1)), y: st.P.explained.map(v => 100 * v), marker: { color: '#4e9ad8' }, hovertemplate: '%{x}: %{y:.1f}%<extra></extra>' }], { height: 260, yaxis: { title: '% of variation' } });
    const tt = Array.from({ length: PTS * nc }, (_, k) => opts.t[0] + (k % PTS) / (PTS - 1) * (opts.t[opts.t.length - 1] - opts.t[0]));
    const loadTr = []; st.P.loadings.forEach((v, j) => { for (let c = 0; c < nc; c++) loadTr.push(line(tt.slice(c * PTS, (c + 1) * PTS), Array.from(v.slice(c * PTS, (c + 1) * PTS)), j ? '#e2793f' : '#4e9ad8', `PC${j + 1}${nc > 1 ? ' · ' + opts.chanNames[c] : ''}`, 2, { line: { color: j ? '#e2793f' : '#4e9ad8', width: 2, dash: c ? 'dot' : 'solid' } })); });
    plot(id + 'load', loadTr, { height: 260, showlegend: true, xaxis: { title: 'time from trigger (s)' }, yaxis: { title: 'weight' } });
    // clustergram
    const ord = st.H.order, n = ord.length, Z = ord.map(i => ord.map(j => i === j ? 1 : (st.norm === 'shape' ? 1 - st.D[i][j] : B.pearson(st.X[i], st.X[j]))));
    const segs = st.H.segments(), dx = [], dy = []; segs.forEach(([x0, y0, x1, y1]) => { dx.push(x0, x1, null); dy.push(y0, y1, null); });
    plot(id + 'cg', [
      { type: 'heatmap', z: Z, x: ord.map((_, i) => i), y: ord.map((_, i) => i), colorscale: [[0, '#2166ac'], [0.25, '#92c5de'], [0.5, '#f7f7f7'], [0.75, '#f4a582'], [1, '#b2182b']], zmin: -1, zmax: 1, zmid: 0, text: ord.map(i => ord.map(j => hover(i) + ' vs ' + hover(j))), hovertemplate: '%{text}<br>r = %{z:.2f}<extra></extra>', colorbar: { title: { text: 'r', side: 'right' }, len: 0.7, y: 0.35, thickness: 10 } },
      { type: 'heatmap', z: [ord.map(i => lab[i])], x: ord.map((_, i) => i), y: [0], xaxis: 'x', yaxis: 'y3', colorscale: Array.from({ length: K }, (_, c) => [[c / Math.max(1, K), PAL[c]], [(c + 1) / Math.max(1, K), PAL[c]]]).flat(), zmin: -0.5, zmax: K - 0.5, showscale: false, hovertemplate: 'group %{z}<extra></extra>', text: [ord.map(i => lab[i] + 1)] },
      { type: 'scatter', mode: 'lines', x: dx, y: dy, xaxis: 'x', yaxis: 'y2', line: { color: '#9fb8ce', width: 1 }, hoverinfo: 'skip' }],
    { height: 520, margin: { l: 30, r: 16, t: 10, b: 30 }, xaxis: { showticklabels: false, range: [-0.5, n - 0.5], title: `waveforms in tree order (n = ${n})` }, yaxis: { domain: [0, 0.7], showticklabels: false, autorange: 'reversed', range: [n - 0.5, -0.5] },
      yaxis3: { domain: [0.705, 0.74], showticklabels: false, showgrid: false, zeroline: false }, yaxis2: { domain: [0.75, 1], showticklabels: false, showgrid: false, zeroline: false, title: 'tree' } });
    // cluster averages, one panel per channel
    const tr = []; for (let c = 0; c < nc; c++) for (let g = 0; g < K; g++) {
      const rows = items.filter((_, i) => lab[i] === g).map(it => it.chans[c]); if (!rows.length) continue; const { mu, se } = B.avgSE(rows), t = Array.from({ length: mu.length }, (_, k) => opts.t[0] + k * (opts.t[opts.t.length - 1] - opts.t[0]) / (mu.length - 1));
      tr.push({ ...band(t, mu.map((m, k) => m - se[k]), mu.map((m, k) => m + se[k]), PAL[g] + '44'), xaxis: c ? 'x' + (c + 1) : 'x', yaxis: c ? 'y' + (c + 1) : 'y' });
      tr.push({ ...line(t, mu, PAL[g], `group ${g + 1} (n = ${rows.length})`, 2), xaxis: c ? 'x' + (c + 1) : 'x', yaxis: c ? 'y' + (c + 1) : 'y', showlegend: c === 0 });
    }
    const lay = { height: 380, showlegend: true, legend: { orientation: 'h', y: -0.28, x: 0, font: { size: 11 } }, margin: { l: 58, r: 16, t: 16, b: 40 }, grid: nc > 1 ? { rows: 1, columns: nc, pattern: 'independent' } : undefined };
    for (let c = 0; c < nc; c++) { lay[c ? 'xaxis' + (c + 1) : 'xaxis'] = { title: `time (s) · ${opts.chanNames[c]}` }; lay[c ? 'yaxis' + (c + 1) : 'yaxis'] = { title: c ? '' : opts.unit }; }
    plot(id + 'avg', tr, lay);
    // table: groups against known labels
    if (known.length) {
      const head = `<tr><th>Group</th><th class="num">n</th>${known.map(k => `<th class="num">${esc(k)}</th>`).join('')}</tr>`;
      const rows = Array.from({ length: K }, (_, g) => { const ix = items.filter((_, i) => lab[i] === g); return `<tr><td><span style="color:${PAL[g]}">■</span> group ${g + 1}</td><td class="num">${ix.length}</td>${known.map(k => `<td class="num">${ix.filter(it => it.known === k).length || ''}</td>`).join('')}</tr>`; }).join('');
      $(id + 'tab').innerHTML = `<table><caption class="muted" style="caption-side:top;text-align:left">Groups found from shape alone, against the ${esc(opts.knownName || 'label')} of each waveform</caption>${head}${rows}</table>`;
    } else $(id + 'tab').innerHTML = '';
    $(id + 'ro').innerHTML = `Silhouette width for each number of groups (higher = groups that are tighter and further apart): ${st.sil.map(([k, s]) => `${k}: ${f2(s)}`).join(', ')}. Groups are cut from the clustering tree (average linkage on ${st.norm === 'shape' ? '1 − correlation, so only shape counts' : 'Euclidean distance, so size counts too'}).`;
  }
  $(id + 'k').addEventListener('input', () => { if (st) draw(); });
  $(id + 'norm').addEventListener('change', compute);
  compute();
  return { labels: () => labels(), items, sel };
}
