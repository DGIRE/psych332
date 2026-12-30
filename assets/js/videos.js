// Course videos: draws the arrows of the tree diagrams and plays a video in a dialog.
// Without this script the cards still link to the page of each video and name what to watch first.
// SPDX-License-Identifier: MIT
import { ROOT } from './site.js';

const V = JSON.parse(document.getElementById('videos').textContent);
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
const card = id => document.querySelector(`.v[data-v="${id}"]`);
const next = id => Object.keys(V).filter(k => V[k].pre.includes(id));

function draw(g) {
  g.querySelector('.lines')?.remove();
  const svg = el('svg', { class: 'lines', 'aria-hidden': 'true' }), o = g.getBoundingClientRect();
  const box = id => { const r = card(id).querySelector('a').getBoundingClientRect(); return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top, x: (r.left + r.right) / 2 - o.left, y: (r.top + r.bottom) / 2 - o.top }; };
  const phone = getComputedStyle(g).display === 'flex';
  for (const li of g.querySelectorAll('.v')) for (const p of V[li.dataset.v].pre) {
    const a = box(p), b = box(li.dataset.v), s = el('g', { 'data-a': p, 'data-b': li.dataset.v });
    let d, tip;
    if (phone) {   // down from the first card; around the left side when another card is in the way
      const c = [...g.querySelectorAll('.v')].map(n => n.dataset.v).filter(k => k !== p).map(box).some(q => q.t > a.t && q.b < b.t && q.l < a.l + 10);
      d = c ? `M${a.l} ${a.y}H${a.l - 9}V${b.y}H${b.l - 7}` : `M${a.l + 10} ${a.b}V${b.y}H${b.l - 7}`; tip = [b.l - 1, b.y, 'r'];
    }
    else if (Math.abs(a.t - b.t) < 5) { const y = Math.min(a.y, b.y) - 10; d = `M${a.r} ${y}H${b.l - 7}`; tip = [b.l - 1, y, 'r']; }
    else { const y = b.t - 22; d = `M${a.x} ${a.b}V${y}H${b.x}V${b.t - 7}`; tip = [b.x, b.t - 1, 'd']; }
    const [x, y, w] = tip;
    s.append(el('path', { d, 'stroke-linejoin': 'round' }), el('polygon', { points: w === 'd' ? `${x},${y} ${x - 6},${y - 10} ${x + 6},${y - 10}` : `${x},${y} ${x - 10},${y - 6} ${x - 10},${y + 6}` }));
    svg.append(s);
  }
  g.prepend(svg);
  if (g.hotId) hot(g, g.hotId);
}
const trees = [...document.querySelectorAll('.g')];
const all = () => trees.forEach(draw);
new ResizeObserver(all).observe(document.querySelector('main'));
document.fonts?.ready.then(all);

// Point at a video: its whole path of earlier videos lights up
const before = id => [id, ...V[id].pre.flatMap(before)];
function hot(g, id) {
  g.hotId = id;
  const on = new Set(id && V[id].pre.length ? before(id) : []);
  g.classList.toggle('hot', on.size > 0);
  g.querySelectorAll('.v').forEach(n => n.classList.toggle('on', on.has(n.dataset.v)));
  g.querySelectorAll('.lines g').forEach(n => { const k = on.has(n.dataset.a) && on.has(n.dataset.b); n.classList.toggle('on', k); if (k) n.parentNode.append(n); });
}
for (const g of trees) for (const li of g.querySelectorAll('.v')) {
  const a = li.querySelector('a');
  a.addEventListener('mouseenter', () => hot(g, li.dataset.v)); a.addEventListener('mouseleave', () => hot(g));
  a.addEventListener('focus', () => a.matches(':focus-visible') && hot(g, li.dataset.v)); a.addEventListener('blur', () => hot(g));
}

// Player
const dlg = document.getElementById('player'), $ = id => document.getElementById(id);
let opener = null;
function show(id, play = true) {
  const v = V[id], src = `${ROOT}assets/video/${id}`;
  $('pl-k').textContent = `${v.k} · ${v.d}`; $('pl-t').textContent = v.t; $('pl-w').textContent = v.w;
  const m = document.createElement('video');
  Object.assign(m, { controls: true, playsInline: true, preload: 'none', poster: `${src}.jpg` }); m.setAttribute('aria-label', v.t);
  const s = document.createElement('source'); s.src = `${src}.mp4`; s.type = 'video/mp4'; m.append(s);
  if (v.cc) { const t = document.createElement('track'); Object.assign(t, { kind: 'captions', src: `${src}.vtt`, srclang: 'en', label: 'English' }); m.append(t); }
  $('pl-v').replaceChildren(m);
  const row = (label, ids) => { const p = document.createElement('p'), b = document.createElement('b'); b.textContent = label; p.append(b); ids.forEach(i => { const n = document.createElement('button'); n.type = 'button'; n.className = 'secondary'; n.textContent = V[i].t; n.onclick = () => show(i); p.append(n); }); return p; };
  const rows = []; if (v.pre.length) rows.push(row('Watch first', v.pre)); if (next(id).length) rows.push(row('Watch next', next(id)));
  const p = document.createElement('p'), b = document.createElement('b'), a = document.createElement('a'); b.textContent = 'On this site'; a.href = ROOT + v.pg; a.textContent = v.pl; p.append(b, a); rows.push(p);
  $('pl-n').replaceChildren(...rows);
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  history.replaceState(null, '', `?v=${id}`);
  if (play) m.play().catch(() => {});
}
document.addEventListener('click', e => {
  const a = e.target.closest('.v a'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
  e.preventDefault(); opener = a; show(a.closest('.v').dataset.v);
});
$('pl-x').onclick = () => dlg.close();
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
dlg.addEventListener('close', () => { $('pl-v').replaceChildren(); history.replaceState(null, '', location.pathname); opener?.focus({ preventScroll: true }); });
const want = new URLSearchParams(location.search).get('v');
if (Object.hasOwn(V, want || '')) show(want, false);
