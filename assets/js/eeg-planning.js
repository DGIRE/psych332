// Planning your EEG: set-up time estimator, contact assessment map and coverage optimizer.
// Data: labs/eeg-planning/planning.json (contact positions, the demo assessment, optimizer weights, validation),
// computed from the course's EEG demo recordings with MNE-Python. The optimizer below mirrors
// the Python version used to validate it (same terms, same order of operations, same result).
/* global Plotly */

const $ = (id) => document.getElementById(id);
const in3D = (list) => `../../data/brain-3d/?e=${list.join(',')}`; // the same contacts on the head, in the 3D brain viewer
const SVGNS = 'http://www.w3.org/2000/svg';
let D;

/* ---------------- optimizer (mirror of opt.py) ---------------- */
export function hungarian(cost) {
  const n = cost.length; const INF = Infinity;
  const u = new Array(n + 1).fill(0); const v = new Array(n + 1).fill(0);
  const p = new Array(n + 1).fill(0); const way = new Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i; let j0 = 0; const minv = new Array(n + 1).fill(INF); const used = new Array(n + 1).fill(false);
    for (;;) {
      used[j0] = true; const i0 = p[j0]; let delta = INF; let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (!used[j]) {
          const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      }
      j0 = j1;
      if (p[j0] === 0) break;
    }
    for (;;) { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; if (j0 === 0) break; }
  }
  const assign = new Array(n).fill(0);
  for (let j = 1; j <= n; j++) assign[p[j] - 1] = j - 1;
  let total = 0;
  for (let i = 0; i < n; i++) total += cost[i][assign[i]];
  return [total, assign];
}

function dist(d, a, b) {
  const pa = d.pos3[a]; const pb = d.pos3[b];
  return Math.sqrt((pa[0] - pb[0]) ** 2 + (pa[1] - pb[1]) ** 2 + (pa[2] - pb[2]) ** 2);
}

function contactCost(d, c, useDemo) {
  const W = d.weights; const m = d.contacts[c];
  let q = W.artifact * m.artifact + W.reference * m.ref_near;
  if (useDemo) q += W.fault * m.fault;
  return q;
}

export function components(d, R, S, useDemo) {
  const W = d.weights; const lam = d.spacing_cm; const n = S.length;
  const M = R.map((r) => S.map((s) => dist(d, r, s)));
  let target = 0;
  for (let i = 0; i < R.length; i++) {
    const dmin = Math.min(...M[i]);
    target += W.target * (dmin / lam) ** 2 + (dmin > W.far_cm ? W.far : 0);
  }
  for (let j = 0; j < S.length; j++) {
    let dmin = Infinity;
    for (let i = 0; i < R.length; i++) if (M[i][j] < dmin) dmin = M[i][j];
    target += W.stay * (dmin / lam) ** 2 + (dmin > W.far_cm ? W.far : 0);
  }
  const assign = hungarian(M)[1];
  let quality = 0;
  for (const s of S) quality += contactCost(d, s, useDemo);
  let bridge = 0;
  if (useDemo) for (const [a, b] of d.bridged) if (S.includes(a) && S.includes(b)) bridge += W.bridge;
  let close = 0; const near = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dd = dist(d, S[i], S[j]);
      if (dd < W.close_cm) close += W.close * (1 - dd / W.close_cm) ** 2;
      if (dd < W.neighbor_cm) { near[i] += 1; near[j] += 1; }
    }
  }
  let isolated = 0;
  for (const k of near) if (k < 2) isolated += W.isolated * (2 - k);
  let mx = 0; let my = 0; let mz = 0;
  for (const s of S) { const p = d.pos3[s]; mx += p[0]; my += p[1]; mz += p[2]; }
  mx /= n; my /= n; mz /= n;
  const c0 = d.center_all;
  const off = ((mx - c0[0]) ** 2 + (my - c0[1]) ** 2 + (mz - c0[2]) ** 2) / d.radius_cm ** 2;
  const balance = W.balance * n * off;
  const parts = { target, quality, bridge, close, isolated, balance };
  let total = 0;
  for (const k of ['target', 'quality', 'bridge', 'close', 'isolated', 'balance']) total += parts[k];
  parts.total = total;
  return [parts, assign];
}

export function optimize(d, request, locked = [], useDemo = true, maxSteps = 60) {
  const names = d.names;
  const R = names.filter((c) => request.includes(c));
  let S = R.slice();
  let cur = components(d, R, S, useDemo)[0];
  const steps = [];
  for (let it = 0; it < maxSteps; it++) {
    let best = null;
    for (const s of S.filter((c) => !locked.includes(c))) {
      for (const c of names) {
        if (S.includes(c)) continue;
        const T0 = S.map((x) => (x === s ? c : x));
        const T = names.filter((x) => T0.includes(x));
        const parts = components(d, R, T, useDemo)[0];
        const dd = parts.total - cur.total;
        if (best === null || dd < best[0] - 1e-12) best = [dd, s, c, T, parts];
      }
    }
    if (best === null || best[0] >= -1e-9) break;
    steps.push({ out: best[1], in: best[2], before: cur, after: best[4] });
    S = best[3]; cur = best[4];
  }
  const [parts, assign] = components(d, R, S, useDemo);
  const match = {};
  R.forEach((r, i) => { match[r] = S[assign[i]]; });
  return { montage: S, steps, parts, start: components(d, R, R, useDemo)[0], match };
}

/* ---------------- drawing ---------------- */
const W2 = 520; const H2 = 530; const CX = W2 / 2; const CY = 268; let SC = 118; // SC is fitted to the data in init()
const xy = (c) => { const p = D.pos2[c]; return [CX + SC * p[0], CY - SC * p[1]]; };
// pos2 = azimuthal projection of the template positions (x toward the right ear, y toward the nose): nose up, left on the left.

function el(tag, attrs, parent) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

function headOutline(svg) {
  const r = SC * Math.PI / 2;
  el('circle', { cx: CX, cy: CY, r, fill: 'none', stroke: '#6f8397', 'stroke-width': 1.5 }, svg);
  el('path', { d: `M ${CX - 16} ${CY - r + 2} L ${CX} ${CY - r - 18} L ${CX + 16} ${CY - r + 2}`, fill: 'none', stroke: '#6f8397', 'stroke-width': 1.5 }, svg);
  el('ellipse', { cx: CX - r - 7, cy: CY, rx: 7, ry: 22, fill: 'none', stroke: '#6f8397', 'stroke-width': 1.5 }, svg);
  el('ellipse', { cx: CX + r + 7, cy: CY, rx: 7, ry: 22, fill: 'none', stroke: '#6f8397', 'stroke-width': 1.5 }, svg);
  const t = el('text', { x: CX, y: H2 - 6, 'text-anchor': 'middle', fill: '#9fb2c4', 'font-size': 11 }, svg); t.textContent = 'seen from above, nose up';
  const [rx, ry] = [CX + SC * D.ref_pos2[0], CY - SC * D.ref_pos2[1]];
  el('rect', { x: rx - 4, y: ry - 4, width: 8, height: 8, fill: '#ffffff', stroke: '#0b1a29', transform: `rotate(45 ${rx} ${ry})` }, svg);
  el('title', {}, svg.lastChild).textContent = 'REF: the reference electrode, between Cz and CPz';
}

const STATE = {}; // contact -> 0 off, 1 requested, 2 required
const COL = { off: '#1d3449', req: '#3aa0e6', lock: '#f2c14e', rec: '#5cc98a', drop: '#ff8a7a' };

function drawInput() {
  const svg = $('pick-svg'); svg.innerHTML = '';
  svg.setAttribute('viewBox', `0 0 ${W2} ${H2}`);
  headOutline(svg);
  for (const c of D.names) {
    const [x, y] = xy(c); const s = STATE[c] || 0;
    const g = el('g', { class: 'contact', tabindex: 0, role: 'button', 'aria-pressed': s ? 'true' : 'false', 'aria-label': `${c}: ${['not chosen', 'chosen', 'chosen and required'][s]}` }, svg);
    el('circle', { cx: x, cy: y, r: 18, fill: s === 2 ? COL.lock : s === 1 ? COL.req : COL.off, stroke: s ? '#ffffff' : '#5d7387', 'stroke-width': s === 2 ? 3 : 1.2 }, g);
    const t = el('text', { x, y: y + 4, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 700, fill: s ? '#08131e' : '#c9d6e2', 'pointer-events': 'none' }, g); t.textContent = c;
    const ti = el('title', {}, g); ti.textContent = tooltip(c);
    const act = () => { STATE[c] = ((STATE[c] || 0) + 1) % 3; drawInput(); update(); };
    g.addEventListener('click', act);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
  }
}

function tooltip(c) {
  const m = D.contacts[c];
  const bits = [m.interpolated_full
    ? `${c}: interpolated in the demo; its three nearest working contacts lost ${Math.round(100 * m.artifact)}% of their 1–30 Hz signal to eye or muscle activity`
    : `${c}: ${Math.round(100 * m.artifact)}% of its 1–30 Hz signal was eye or muscle activity in the demo`];
  if (m.ref_near) bits.push(`${m.ref_cm.toFixed(1)} cm from the reference electrode`);
  if (m.fault_short) bits.push(`demo: ${m.fault_short}`);
  bits.push(`last impedance check ${m.impedance_kohm} kΩ`);
  return bits.join('\n');
}

function drawResult(res, R, locked) {
  const svg = $('rec-svg'); svg.innerHTML = '';
  svg.setAttribute('viewBox', `0 0 ${W2} ${H2}`);
  headOutline(svg);
  const defs = el('defs', {}, svg);
  const mk = el('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
  el('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: '#f2c14e' }, mk);
  for (const [from, to] of Object.entries(res.match).filter(([a, b]) => a !== b)) {
    const [x1, y1] = xy(from); const [x2, y2] = xy(to);
    const L = Math.hypot(x2 - x1, y2 - y1); const ux = (x2 - x1) / L; const uy = (y2 - y1) / L;
    el('line', { x1: x1 + ux * 19, y1: y1 + uy * 19, x2: x2 - ux * 20, y2: y2 - uy * 20, stroke: '#f2c14e', 'stroke-width': 2.2, 'marker-end': 'url(#arrow)' }, svg);
  }
  const S = new Set(res.montage); const Rs = new Set(R);
  for (const c of D.names) {
    const [x, y] = xy(c); const inS = S.has(c); const dropped = Rs.has(c) && !inS; const added = inS && !Rs.has(c);
    const g = el('g', {}, svg);
    el('circle', { cx: x, cy: y, r: 18, fill: inS ? COL.rec : (dropped ? 'none' : COL.off), stroke: dropped ? COL.drop : (added ? '#ffffff' : (inS ? '#ffffff' : '#5d7387')), 'stroke-width': dropped || added ? 3 : 1.2, 'stroke-dasharray': dropped ? '4 3' : '' }, g);
    if (locked.includes(c)) el('circle', { cx: x, cy: y, r: 22, fill: 'none', stroke: COL.lock, 'stroke-width': 2 }, g);
    const t = el('text', { x, y: y + 4, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 700, fill: inS ? '#08131e' : (dropped ? COL.drop : '#c9d6e2') }, g); t.textContent = c;
    const ti = el('title', {}, g); ti.textContent = tooltip(c);
  }
}

/* ---------------- explanation ---------------- */
const pct = (v) => `${Math.round(100 * v)}%`;
const r1 = (v) => (Math.round(v * 10) / 10).toFixed(1);

function whyBad(c, useDemo) {
  const m = D.contacts[c]; const w = [];
  if (m.ref_near) w.push(`it sits ${r1(m.ref_cm)} cm from the reference electrode, so it records almost no signal of its own`);
  if (useDemo && m.fault >= 1) w.push(`it failed in the demo (${m.fault_short})`);
  else if (useDemo && m.fault > 0) w.push(`its impedance was above target in the demo (${m.impedance_kohm} kΩ)`);
  if (m.artifact >= 0.5) {
    const kind = m.eye > 0.6 ? 'eye movements and blinks' : (m.muscle > 0.2 ? 'muscle' : 'eye and muscle activity');
    w.push(m.interpolated_full ? `its nearest working neighbors lost ${pct(m.artifact)} of their signal to ${kind} in the demo` : `${pct(m.artifact)} of its signal was ${kind} in the demo`);
  }
  return w;
}

function explain(res, R, useDemo) {
  const ul = $('rec-why'); ul.innerHTML = '';
  if (!res.steps.length) {
    const li = document.createElement('li');
    li.textContent = 'Your montage is already the best of the montages the optimizer can reach by swapping one contact at a time. Keep it.';
    ul.appendChild(li);
  }
  for (const st of res.steps) {
    const li = document.createElement('li');
    const bad = whyBad(st.out, useDemo); const mIn = D.contacts[st.in];
    const dlt = {}; for (const k of ['target', 'quality', 'bridge', 'close', 'isolated', 'balance']) dlt[k] = st.after[k] - st.before[k];
    const extra = [];
    if (dlt.bridge < -1e-9) {
      const pair = D.bridged.find((p) => p.includes(st.out));
      extra.push(`it no longer records both contacts of the gel-bridged pair ${pair ? pair.join('–') : ''}, which in the demo gave one signal twice`);
    }
    if (dlt.close < -1e-9) extra.push('the contacts are less crowded, so two contacts no longer record nearly the same signal');
    if (dlt.isolated < -1e-9) extra.push('more contacts now have neighbors, so a contact that fails can be rebuilt from them');
    if (dlt.balance < -1e-9) extra.push('the contacts are spread more evenly over the head, which helps the average reference');
    li.innerHTML = `<strong>Drop ${st.out}, add ${st.in}.</strong> ` +
      (bad.length ? `${st.out} is a poor choice: ${bad.join('; ')}. ` : '') +
      `${st.in} ${mIn.interpolated_full ? `was interpolated in the demo (its neighbors lost ${pct(mIn.artifact)} of their signal to eye or muscle activity)` : `lost ${pct(mIn.artifact)} of its signal to eye or muscle activity in the demo`}${useDemo && mIn.fault ? ` and had a problem there (${mIn.fault_short})` : ''}.` +
      (extra.length ? ` In addition, ${extra.join('; ')}.` : '') +
      ` <span class="muted">Score ${r1(st.before.total)} → ${r1(st.after.total)}; coverage cost ${dlt.target >= 0 ? '+' : '−'}${r1(Math.abs(dlt.target))}.</span>`;
    ul.appendChild(li);
  }
  const warn = res.montage.filter((c) => whyBad(c, useDemo).length);
  const wl = $('rec-warn'); wl.innerHTML = '';
  for (const c of warn) {
    const li = document.createElement('li');
    li.innerHTML = `<strong>${c}</strong> is kept because nothing nearby covers its region at a lower cost, but ${whyBad(c, useDemo).join('; ')}. Gel it with extra care, check its impedance before every block, and plan to leave it out if it fails.`;
    wl.appendChild(li);
  }
  $('rec-warn-wrap').hidden = !warn.length;
}

/* ---------------- time model ---------------- */
function minutes(n) {
  const fixed = +$('t-fixed').value; const per = +$('t-per').value; const fix = +$('t-fix').value;
  const problems = n * fix / 100; // contacts that need a second round of gel
  return fixed + n * per / 60 + problems * 2;
}

function update() {
  const R = D.names.filter((c) => STATE[c]); const locked = D.names.filter((c) => STATE[c] === 2);
  $('pick-count').textContent = `${R.length} contact${R.length === 1 ? '' : 's'} chosen` + (locked.length ? ` (${locked.length} required)` : '');
  $('pick-3d').href = R.length ? in3D(R) : '../../data/brain-3d/?t=eeg'; $('pick-3d').textContent = R.length ? 'See these contacts on the head in 3D' : 'See all 32 contacts on the head in 3D';
  $('t-fixed-out').textContent = $('t-fixed').value; $('t-per-out').textContent = $('t-per').value; $('t-fix-out').textContent = $('t-fix').value;
  const tN = minutes(R.length); const t32 = minutes(32);
  $('time-out').innerHTML = R.length
    ? `Setting up ${R.length} contacts: about <strong>${Math.round(tN)} min</strong>, against about <strong>${Math.round(t32)} min</strong> for all 32 (saves about ${Math.round(t32 - tN)} min per participant).`
    : `All 32 contacts: about <strong>${Math.round(t32)} min</strong>. Choose contacts on the head to compare.`;
  drawTimeBars(R.length);
  const btn = $('rec-btn'); btn.disabled = R.length < 4 || R.length === 32;
  $('rec-hint').textContent = R.length < 4 ? 'Choose at least 4 contacts.' : (R.length === 32 ? 'With all 32 contacts there is nothing to swap.' : '');
}

function drawTimeBars(n) {
  const sizes = [8, 12, 16, 19, 24, 32]; if (n && !sizes.includes(n)) { sizes.push(n); sizes.sort((a, b) => a - b); }
  const y = sizes.map((s) => Math.round(minutes(s)));
  Plotly.react('time-plot', [{ x: sizes.map(String), y, type: 'bar', marker: { color: sizes.map((s) => (s === n ? '#3aa0e6' : '#5d7387')) },
    text: y.map((v) => `${v} min`), textposition: 'outside', hovertemplate: '%{x} contacts: %{y} min<extra></extra>' }],
  { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' }, height: 260, margin: { l: 50, r: 10, t: 10, b: 40 },
    xaxis: { title: 'contacts gelled', type: 'category', fixedrange: true }, yaxis: { title: 'set-up time (min)', gridcolor: 'rgba(255,255,255,0.12)', rangemode: 'tozero', fixedrange: true } },
  { displaylogo: false, responsive: true });
}

function recommend() {
  const R = D.names.filter((c) => STATE[c]); const locked = D.names.filter((c) => STATE[c] === 2);
  const useDemo = $('use-demo').checked;
  const res = optimize(D, R, locked, useDemo);
  drawResult(res, R, locked); explain(res, R, useDemo);
  $('rec-list').textContent = res.montage.join(', '); $('rec-3d').href = in3D(res.montage);
  const q = (S) => S.reduce((a, c) => a + D.contacts[c].artifact, 0) / S.length;
  $('rec-summary').innerHTML = `Mean share of signal lost to eye and muscle in the demo: <strong>${pct(q(R))}</strong> for your choice, <strong>${pct(q(res.montage))}</strong> for the recommendation. ` +
    `Contacts that failed in the demo or sit next to the reference: <strong>${R.filter((c) => D.contacts[c].fault >= 1 || D.contacts[c].ref_near).length}</strong> → <strong>${res.montage.filter((c) => D.contacts[c].fault >= 1 || D.contacts[c].ref_near).length}</strong>. ` +
    `Total score ${r1(res.start.total)} → ${r1(res.parts.total)} (lower is better).`;
  $('rec-out').hidden = false;
}

function preset(list) { for (const c of D.names) STATE[c] = list.includes(c) ? 1 : 0; drawInput(); update(); }

function drawAssessment() {
  const svg = $('assess-svg'); svg.setAttribute('viewBox', `0 0 ${W2} ${H2}`); headOutline(svg);
  const col = (v) => { const t = Math.min(1, v); const r = Math.round(92 + t * (255 - 92)); const g = Math.round(201 + t * (138 - 201)); const b = Math.round(138 + t * (122 - 138)); return `rgb(${r},${g},${b})`; };
  for (const c of D.names) {
    const [x, y] = xy(c); const m = D.contacts[c]; const g = el('g', {}, svg);
    el('circle', { cx: x, cy: y, r: 18, fill: col(m.artifact), stroke: m.fault >= 1 || m.ref_near ? '#ffffff' : '#0b1a29', 'stroke-width': m.fault >= 1 || m.ref_near ? 3 : 1, 'stroke-dasharray': m.fault >= 1 || m.ref_near ? '3 2' : '' }, g);
    const t = el('text', { x, y: y + 4, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 700, fill: '#08131e' }, g); t.textContent = c;
    const ti = el('title', {}, g); ti.textContent = tooltip(c);
  }
}

function drawValidation() {
  const V = D.validation; const names = Object.keys(V);
  const tb = $('val-body'); tb.innerHTML = '';
  for (const k of names) {
    const v = V[k]; const a = v.request_eval; const b = v.recommended_eval; const same = v.swaps.length === 0;
    const tr = document.createElement('tr');
    tr.innerHTML = `<th scope="row">${k}</th><td>${v.swaps.map((s) => `−${s[0]} +${s[1]}`).join(', ') || 'none'}</td>` +
      `<td class="num">${a.brain_bands_error.toFixed(2)}</td><td class="num">${same ? '–' : b.brain_bands_error.toFixed(2)}</td>` +
      `<td class="num">${a.Gamma.toFixed(2)}</td><td class="num">${same ? '–' : b.Gamma.toFixed(2)}</td>` +
      `<td>${a.interpolated.join(', ') || 'none'}</td><td>${same ? '–' : (b.interpolated.join(', ') || 'none')}</td>`;
    tb.appendChild(tr);
  }
  const n = (k) => V[k].request.length;
  const tr = (key, name, color, sym) => ({ x: names.map((k) => minutes(n(k))), y: names.map((k) => V[k][key].brain_bands_error), text: names, mode: 'markers', type: 'scatter', name,
    marker: { size: 11, color, symbol: sym }, hovertemplate: '%{text}<br>%{x:.0f} min set-up<br>error %{y:.2f}<extra>' + name + '</extra>' });
  Plotly.react('val-plot', [tr('request_eval', 'as requested', '#3aa0e6', 'circle'), tr('recommended_eval', 'recommended', '#5cc98a', 'diamond'),
    { x: [minutes(32)], y: [0], mode: 'markers', type: 'scatter', name: 'full cap (the reference)', marker: { size: 12, color: '#ffffff', symbol: 'star' }, hovertemplate: 'full cap<extra></extra>' }],
  { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' }, height: 340, margin: { l: 60, r: 10, t: 10, b: 50 }, legend: { orientation: 'h', y: 1.12 },
    xaxis: { title: 'estimated set-up time (min)', gridcolor: 'rgba(255,255,255,0.12)', fixedrange: true },
    yaxis: { title: 'error vs full cap (log2 units)', gridcolor: 'rgba(255,255,255,0.12)', rangemode: 'tozero', fixedrange: true } },
  { displaylogo: false, responsive: true });
}

async function init() {
  D = await (await fetch('planning.json')).json();
  SC = (W2 / 2 - 30) / Math.max(...D.names.map((c) => Math.hypot(D.pos2[c][0], D.pos2[c][1])));
  for (const id of ['t-fixed', 't-per', 't-fix']) $(id).addEventListener('input', () => { update(); drawValidation(); });
  $('rec-btn').addEventListener('click', recommend);
  $('use-demo').addEventListener('change', () => { if (!$('rec-out').hidden) recommend(); });
  $('clear-btn').addEventListener('click', () => preset([]));
  for (const b of document.querySelectorAll('[data-time]')) b.addEventListener('click', () => { const [f, p, r] = b.dataset.time.split(' '); $('t-fixed').value = f; $('t-per').value = p; $('t-fix').value = r; update(); drawValidation(); });
  for (const b of document.querySelectorAll('[data-preset]')) b.addEventListener('click', () => preset(b.dataset.preset.split(' ')));
  const asked = (new URLSearchParams(location.search).get('e') || '').split(/[ ,]+/).filter((c) => D.names.includes(c)); // a montage sent by the 3D brain viewer
  for (const c of asked) STATE[c] = 1;
  drawInput(); drawAssessment(); update(); drawValidation();
}

if (typeof document !== 'undefined') init().catch((e) => { const s = $('plan-status'); if (s) { s.textContent = `Could not load the planning data: ${e.message}`; s.classList.add('error'); } });
