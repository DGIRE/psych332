// PSYCH 332 site shell: navigation bar, search and footer.
// Works on every page, including ported pages that carry their own styles:
// the bar lives in a shadow root, so page CSS cannot change it.
// SPDX-License-Identifier: MIT

export const ROOT = new URL('../../', import.meta.url).href;
export const RELEASE = 'v2027.3';
export const DATA = ROOT + 'data/release/' + RELEASE + '/';

// Links into the 3D brain viewer (data/brain-3d/). in3D: a map of any dataset, with outlines of any course regions.
const REGION_3D = { 'cingulate gyrus frontal part': 'cingulate-gyrus-frontal-part', 'cingulate gyrus parietal part': 'cingulate-gyrus-parietal-part', 'cingulate gyrus retrosplenial part': 'cingulate-gyrus-retrosplenial-part',
  'septal nuclei': 'septal-nucleus', 'transverse gyri': 'transverse-gyri', 'cerebellar nuclei': 'dentate-nucleus,interposed-nucleus,fastigial-nucleus',
  // no outline of their own in the viewer:
  'basal part of pons': '', 'inferior occipital gyrus': '', 'superior occipital gyrus': '', 'mesencephalon': '', 'paraterminal gyrus': '', 'posterior orbital gyrus': '', 'substantia innominata': '', 'superior rostral gyrus': '' };
export const outline3D = names => names.map(n => REGION_3D[n] ?? n.replace(/ /g, '-')).filter(Boolean).join(',');
const map3D = (ds, name) => ds === 'functions' ? { f: name } : ds === 'receptors' ? { f: 'pet.' + name } : { g: ds + '~' + name };
export function in3D(maps, regions = []) {   // maps: [[dataset, map name], ...]; at most one of them may be a region map (anything but functions and receptors)
  const q = { f: maps.map(m => map3D(...m).f).filter(Boolean).join(','), g: maps.map(m => map3D(...m).g).find(Boolean) || '', r: outline3D(regions) };
  return ROOT + 'data/brain-3d/?' + Object.entries(q).filter(([k, v]) => v || k === 'f').map(([k, v]) => k + '=' + encodeURIComponent(v).replace(/%2C/g, ',').replace(/%7E/g, '~')).join('&') + (maps.length ? '' : '&t=regions');
}

const SECTIONS = [
  ['this-week/', 'This Week'],
  ['lessons/', 'Lessons'],
  ['quizzes/', 'Quizzes'],
  ['labs/', 'Labs'],
  ['data/', 'Data'],
  ['data/brain-3d/', '3D Brain'],
  ['reports/', 'Reports'],
  ['info/', 'Course info'],
  ['learn/', 'Learn'],
];

const NAV_CSS = `
:host { display: block; position: sticky; top: 0; z-index: 100; font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
nav { background: rgba(10, 24, 39, 0.96); border-bottom: 1px solid rgba(255,255,255,0.14); backdrop-filter: blur(6px); }
.inner { max-width: 1180px; margin: 0 auto; display: flex; align-items: center; gap: 4px 6px; padding: 6px 16px; flex-wrap: wrap; }
a { color: #dbe7f3; text-decoration: none; font-size: 15px; padding: 6px 10px; border-radius: 6px; line-height: 1.2; }
a:hover { background: rgba(255,255,255,0.08); color: #fff; }
a[aria-current="page"] { background: rgba(7,121,190,0.35); color: #fff; }
.brand { font-weight: 700; color: #fff; margin-right: 8px; }
.brand small { font-weight: 500; color: #9fb8d1; margin-left: 6px; }
.spacer { flex: 1; }
button { font: inherit; font-size: 14px; background: transparent; color: #dbe7f3; border: 1px solid rgba(255,255,255,0.25); border-radius: 6px; padding: 5px 10px; cursor: pointer; }
button:hover { background: rgba(255,255,255,0.08); }
:focus-visible { outline: 3px solid #ffd166; outline-offset: 2px; }
.menu { display: none; }
.links { display: flex; flex-wrap: wrap; gap: 2px; }
@media (max-width: 860px) {
  .menu { display: inline-block; }
  .links { display: none; width: 100%; flex-direction: column; }
  .links.open { display: flex; }
}
dialog { width: min(640px, 92vw); border: 1px solid rgba(255,255,255,0.2); border-radius: 12px; background: #0f2236; color: #e8eef5; padding: 16px; }
dialog::backdrop { background: rgba(0,0,0,0.55); }
input { width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; padding: 10px 12px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.25); background: #0b1a29; color: #fff; }
ul { list-style: none; padding: 0; margin: 10px 0 0; max-height: 55vh; overflow-y: auto; }
li a { display: block; padding: 8px 10px; }
li small { display: block; color: #9fb8d1; font-size: 13px; }
.hint { color: #9fb8d1; font-size: 13px; margin-top: 8px; }
`;

class Psych332Nav extends HTMLElement {
  connectedCallback() {
    const root = this.attachShadow({ mode: 'open' });
    const here = location.href;
    const links = SECTIONS.map(([path, label]) => {
      const href = ROOT + path;
      const current = here.startsWith(href) && !(path === 'data/' && here.startsWith(ROOT + 'data/brain-3d/')) ? ' aria-current="page"' : '';
      return `<a href="${href}"${current}>${label}</a>`;
    }).join('');
    root.innerHTML = `<style>${NAV_CSS}</style>
      <nav aria-label="Site">
        <div class="inner">
          <a class="brand" href="${ROOT}">PSYCH 332<small>Neurobehavioral Lab</small></a>
          <button class="menu" aria-expanded="false" aria-controls="links">Menu</button>
          <div class="links" id="links">${links}</div>
          <span class="spacer"></span>
          <button class="search" aria-haspopup="dialog">Search <span aria-hidden="true">(/)</span></button>
        </div>
      </nav>
      <dialog aria-label="Search the site">
        <input type="search" placeholder="Search pages, datasets, genes, labs…" aria-label="Search">
        <ul role="list"></ul>
        <p class="hint">Enter opens the first result. Esc closes.</p>
      </dialog>`;
    const menu = root.querySelector('.menu');
    const linkBox = root.querySelector('.links');
    menu.addEventListener('click', () => {
      const open = linkBox.classList.toggle('open');
      menu.setAttribute('aria-expanded', String(open));
    });
    const dlg = root.querySelector('dialog');
    const input = root.querySelector('input');
    const list = root.querySelector('ul');
    let index = null;
    const open = async () => {
      dlg.showModal();
      input.focus();
      if (!index) {
        try { index = await (await fetch(ROOT + 'search.json')).json(); }
        catch { index = []; }
      }
      render();
    };
    const render = () => {
      const q = input.value.trim().toLowerCase();
      const words = q.split(/\s+/).filter(Boolean);
      const hits = (index || []).map(item => {
        const hay = (item.title + ' ' + (item.keywords || '') + ' ' + (item.section || '')).toLowerCase();
        let score = 0;
        for (const w of words) { if (!hay.includes(w)) return null; score += item.title.toLowerCase().includes(w) ? 2 : 1; }
        return { item, score };
      }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 30);
      list.innerHTML = hits.map(({ item }) =>
        `<li><a href="${ROOT + item.url}">${item.title}<small>${item.section || ''}</small></a></li>`).join('')
        || (q ? '<li><small>No matches.</small></li>' : '');
    };
    input.addEventListener('input', render);
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { const a = list.querySelector('a'); if (a) location.href = a.href; }
    });
    root.querySelector('.search').addEventListener('click', open);
    document.addEventListener('keydown', e => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (e.key === '/' && !['input', 'textarea', 'select'].includes(tag) && !e.target.isContentEditable) { e.preventDefault(); open(); }
    });
  }
}
if (!customElements.get('psych332-nav')) customElements.define('psych332-nav', Psych332Nav);

function addFooter() {
  if (document.querySelector('footer.site-footer') || document.body.dataset.noFooter !== undefined) return;
  const f = document.createElement('footer');
  f.className = 'site-footer';
  f.setAttribute('style', 'max-width:1180px;margin:0 auto;padding:18px 20px 40px;font-size:13px;color:#8aa6c2;border-top:1px solid rgba(255,255,255,0.12);font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif');
  f.innerHTML = `PSYCH 332 Neurobehavioral Lab · University of Washington · Winter 2027 ·
    Data release <a style="color:#9fcbf0" href="${ROOT}data/downloads/">${RELEASE}</a> ·
    Code MIT, course text CC BY 4.0, data under each source's license (<a style="color:#9fcbf0" href="${ROOT}info/about/">about this site</a>) ·
    Official dates, grades and policies are in <a style="color:#9fcbf0" href="https://canvas.uw.edu/courses/1949072">Canvas</a>.`;
  document.body.appendChild(f);
}

// Lesson and tutorial figures are drawn as SVG or canvas with no text alternative. Give each one a
// label from its figure title and point to the written readout under it (2026-12 review, A6).
function labelFigures() {
  document.querySelectorAll('.fig').forEach(fig => {
    const title = fig.querySelector('.fig-title');
    const name = title ? title.textContent.replace(/\s+/g, ' ').trim() : 'Figure';
    const ro = fig.querySelector('.readout');
    if (ro && !ro.id) ro.id = 'ro-' + Math.random().toString(36).slice(2, 8);
    fig.querySelectorAll('svg, canvas').forEach(g => {
      if (g.closest('button, a, label') || g.hasAttribute('aria-label') || g.hasAttribute('aria-hidden')) return;
      if (g.tagName.toLowerCase() === 'svg' && g.parentElement && g.parentElement.closest('svg')) return;
      g.setAttribute('role', 'img');
      g.setAttribute('aria-label', name + (ro ? '. The text under the figure describes the result.' : ''));
      if (ro) g.setAttribute('aria-describedby', ro.id);
    });
  });
}

function addNav() {
  if (!document.querySelector('psych332-nav')) {
    const nav = document.createElement('psych332-nav');
    document.body.prepend(nav);
  }
  // Pages built without a <main> element: mark the page's content wrapper as the main landmark,
  // so screen-reader users can jump to it and the skip link has a target (2026-12 review, A4).
  if (!document.querySelector('main, [role="main"]')) {
    const wrap = document.querySelector('body > .container, body > .wrap, body > .page, body > #root, body > .app');
    if (wrap) { wrap.setAttribute('role', 'main'); if (!wrap.id) wrap.id = 'main'; if (!wrap.hasAttribute('tabindex')) wrap.setAttribute('tabindex', '-1'); }
  }
  if (!document.querySelector('.skip-link') && document.getElementById('main')) {
    const a = document.createElement('a');
    a.className = 'skip-link'; a.href = '#main'; a.textContent = 'Skip to content';
    a.setAttribute('style', 'position:absolute;left:-9999px');
    a.addEventListener('focus', () => a.setAttribute('style', 'position:absolute;left:8px;top:8px;z-index:1000;background:#ffd166;color:#000;padding:8px 12px'));
    a.addEventListener('blur', () => a.setAttribute('style', 'position:absolute;left:-9999px'));
    document.body.prepend(a);
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { addNav(); addFooter(); labelFigures(); });
else { addNav(); addFooter(); labelFigures(); }

// A link to a place on the page (for example data/functions/#video): open the <details> around it, and keep it
// in view while the maps above it load, until the reader scrolls, clicks or types (6 seconds at most).
function showTarget() {
  const el = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (!el) return;
  const box = el.closest('details:not([open])');
  if (box) { box.open = true; el.scrollIntoView(); }
  if (el.id !== 'video') return;
  const watch = new ResizeObserver(() => el.scrollIntoView());
  const stop = () => { watch.disconnect(); events.forEach(e => removeEventListener(e, stop)); };
  const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  events.forEach(e => addEventListener(e, stop, { passive: true }));
  watch.observe(document.body); setTimeout(stop, 6000);
}
showTarget(); addEventListener('hashchange', showTarget);
