// Draws a course-region map on the labeled Allen brain map, in the browser.
// The label grid is numbered in released-region order (62 ids); values come indexed by
// the regions the site shows, so every lookup goes through display_index (DX / b.dix).
// Replaces committed map images for the new datasets: one outline image plus
// one label grid serve every dataset, gene and drug.
// SPDX-License-Identifier: MIT
import { DATA } from './site.js';

let base = null;
async function loadBase() {
  if (base) return base;
  base = (async () => {
    const lk = await (await fetch(DATA + 'region_pixel_lookup.json')).json();
    const { width: W, height: H } = lk;
    const label = new Uint8Array(W * H);
    let p = 0;
    for (const row of lk.rle_rows) {
      for (let i = 0; i < row.length; i += 2) { label.fill(row[i], p, p + row[i + 1]); p += row[i + 1]; }
    }
    const img = new Image();
    img.src = DATA + 'blank_brain_map.png';
    await img.decode();
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    const outline = ctx.getImageData(0, 0, W, H).data;
    // the outline image carries small registration marks in its corners; drop them
    for (const [x0, y0] of [[0, 0], [W - 72, 0], [0, H - 72], [W - 72, H - 72]])
      for (let y = y0; y < y0 + 72; y++) for (let x = x0; x < x0 + 72; x++) { const j = (y * W + x) * 4; outline[j] = outline[j + 1] = outline[j + 2] = 255; }
    // The lateral view draws the insula as an open patch that the label grid leaves unlabeled (255);
    // fill that patch with the insula label so it is colored, as on the 2026 map images.
    const ins = lk.names.indexOf('insula') + 1;
    const seed = 277 * W + 270;
    if (ins > 0 && label[seed] === 255) {
      const stack = [seed];
      while (stack.length) {
        const i = stack.pop();
        if (label[i] !== 255 || outline[i * 4] < 170) continue;
        label[i] = ins;
        const x = i % W;
        if (x > 0) stack.push(i - 1); if (x < W - 1) stack.push(i + 1);
        if (i >= W) stack.push(i - W); if (i < W * (H - 1)) stack.push(i + W);
      }
    }
    // dix maps a label id (1..62, in released-region order) to its position in the region
    // list the site shows; several ids share a position where regions are shown as one.
    const dix = lk.display_index || lk.names.map((_, i) => i);
    return { W, H, label, outline, names: lk.display_names || lk.names, dix };
  })();
  return base;
}

// Color scales. Across the site red means more and blue means less:
// - diverging (blue–white–red, RdBu reversed) for signed values, with white at 0;
// - sequential (white to dark red, the red half of the same scale) for values that are never negative,
//   so blue only ever means "below zero". Both read for people with color-vision deficiencies,
//   and low values stay light so region outlines show.
const SCALES = {
  diverging: ['#2166ac', '#4393c3', '#92c5de', '#d1e5f0', '#f7f7f7', '#fddbc7', '#f4a582', '#d6604d', '#b2182b'],
  sequential: ['#f7f7f7', '#fddbc7', '#f4a582', '#d6604d', '#b2182b', '#67001f'],
};
/** The scale a map is actually drawn with: a map with any negative value is signed, so it gets the diverging scale centered on 0. */
export function scaleFor(values, scale = 'sequential') {
  return scale === 'sequential' && values.some(v => v != null && !Number.isNaN(v) && v < 0) ? 'diverging' : scale;
}
// The seed region of a connectivity map (its own connection is not measured). Violet keeps it
// clear of both scales and of the gray used for regions with no data, and it is outlined as well,
// so it does not depend on color vision.
export const SEED_COLOR = '#9d4edd';
function hex(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
export function colorFor(t, scale = 'sequential') {
  const stops = SCALES[scale].map(hex);
  t = Math.max(0, Math.min(1, t));
  const x = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
  return stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f));
}
export function gradientCSS(scale = 'sequential') { return `linear-gradient(90deg, ${SCALES[scale].join(', ')})`; }

/** Value range for a map: symmetric around 0 for diverging scales. */
export function range(values, scale) {
  const v = values.filter(x => x != null && !Number.isNaN(x));
  if (!v.length) return [0, 1];
  if (scale === 'diverging') { const m = Math.max(...v.map(Math.abs)) || 1; return [-m, m]; }
  const lo = Math.min(...v), hi = Math.max(...v);
  return lo === hi ? [lo - 1, hi + 1] : [lo, hi];
}

/**
 * Draw `values` (62, in metadata order, null = no data) into `canvas`.
 * opts: { scale, vmin, vmax, marked: Set<regionIndex>, seed: regionIndex|null,
 *         onHover(regionIndex|null, ev), onClick(regionIndex) }
 */
export async function drawMap(canvas, values, opts = {}) {
  const b = await loadBase();
  const asked = opts.scale || 'sequential', scale = scaleFor(values, asked);
  let [vmin, vmax] = opts.vmin != null ? [opts.vmin, opts.vmax] : range(values, scale);
  if (scale !== asked) { const m = Math.max(Math.abs(vmin), Math.abs(vmax)) || 1; vmin = -m; vmax = m; } // keep white at 0
  canvas.width = b.W; canvas.height = b.H;
  const ctx = canvas.getContext('2d');
  const out = ctx.createImageData(b.W, b.H);
  const colors = values.map(v => v == null || Number.isNaN(v) ? [205, 205, 205] : colorFor((v - vmin) / (vmax - vmin || 1), scale));
  const marked = opts.marked || new Set();
  const seed = opts.seed == null ? -1 : opts.seed;
  const seedRGB = hex(SEED_COLOR);
  const o = b.outline, d = out.data, L = b.label, DX = b.dix;
  for (let i = 0, j = 0; i < L.length; i++, j += 4) {
    const g = o[j];
    const k = L[i];
    if (g < 170) { d[j] = d[j + 1] = d[j + 2] = g; }
    else if (k >= 1 && k <= 62 && DX[k - 1] >= 0) {
      const ri = DX[k - 1];
      const c = ri === seed ? seedRGB : colors[ri];
      if (marked.size && !marked.has(ri) && ri !== seed) { d[j] = (c[0] + 2 * 235) / 3; d[j + 1] = (c[1] + 2 * 235) / 3; d[j + 2] = (c[2] + 2 * 235) / 3; }
      else { d[j] = c[0]; d[j + 1] = c[1]; d[j + 2] = c[2]; }
    } else { d[j] = d[j + 1] = d[j + 2] = 255; }
    d[j + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  const ringed = new Set(marked); if (seed >= 0) ringed.add(seed);
  if (ringed.size) { // outline marked and seed regions in black, so neither depends on color alone
    ctx.fillStyle = '#000';
    for (let y = 1; y < b.H - 1; y++) for (let x = 1; x < b.W - 1; x++) {
      const k = L[y * b.W + x];
      if (k >= 1 && k <= 62 && DX[k - 1] >= 0 && ringed.has(DX[k - 1])) {
        const n = [L[y * b.W + x - 1], L[y * b.W + x + 1], L[(y - 1) * b.W + x], L[(y + 1) * b.W + x]];
        if (n.some(z => z !== k && z !== 255)) ctx.fillRect(x - 1, y - 1, 3, 3);
      }
    }
  }
  canvas._map = { values, vmin, vmax, scale, seed };
  if (!canvas._wired) {
    canvas._wired = true;
    const pick = ev => {
      const r = canvas.getBoundingClientRect();
      const x = Math.round((ev.clientX - r.left) * b.W / r.width), y = Math.round((ev.clientY - r.top) * b.H / r.height);
      return regionAt(b, x, y);
    };
    canvas.addEventListener('mousemove', ev => { const k = pick(ev); canvas.style.cursor = k != null ? 'pointer' : 'default'; canvas._onHover && canvas._onHover(k, ev); });
    canvas.addEventListener('mouseleave', ev => canvas._onHover && canvas._onHover(null, ev));
    canvas.addEventListener('click', ev => { const k = pick(ev); if (k != null && canvas._onClick) canvas._onClick(k, ev); });
  }
  canvas._onHover = opts.onHover; canvas._onClick = opts.onClick;
  return { vmin, vmax, scale };
}

function regionAt(b, x, y) {
  if (x < 0 || y < 0 || x >= b.W || y >= b.H) return null;
  const k = b.label[y * b.W + x];
  if (k >= 1 && k <= 62 && b.dix[k - 1] >= 0) return b.dix[k - 1];
  if (k === 255) {
    for (let r = 1; r <= 3; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= b.W || yy >= b.H) continue;
      const z = b.label[yy * b.W + xx]; if (z >= 1 && z <= 62 && b.dix[z - 1] >= 0) return b.dix[z - 1];
    }
  }
  return null;
}

/** A complete map widget: figure, legend, tooltip. Returns { update(values, opts) }. */
export function mapWidget(container, { regions, label = '', unit = '', scale = 'sequential', onClick } = {}) {
  container.innerHTML = `<figure class="map-figure">
      <canvas role="img" aria-label="Brain map"></canvas>
      <div class="map-legend"><span class="lo"></span><span class="bar"></span><span class="hi"></span><span class="unit"></span></div>
      <figcaption></figcaption></figure>`;
  const canvas = container.querySelector('canvas');
  let tip = document.querySelector('.map-tip');
  if (!tip) { tip = document.createElement('div'); tip.className = 'map-tip'; document.body.appendChild(tip); }
  let current = { values: [], scale, label, unit, seed: null };
  const fmtv = v => v == null || Number.isNaN(v) ? 'no data' : Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(3);
  async function update(values, o = {}) {
    current = { ...current, ...o, values };
    const { vmin, vmax } = await drawMap(canvas, values, {
      scale: current.scale, vmin: o.vmin, vmax: o.vmax, marked: o.marked, seed: current.seed,
      onHover: (k, ev) => {
        if (k == null) { tip.style.display = 'none'; return; }
        tip.textContent = `${regions[k]}: ${fmtv(current.values[k])}`;
        tip.style.display = 'block'; tip.style.left = (ev.clientX + 14) + 'px'; tip.style.top = (ev.clientY + 10) + 'px';
      },
      onClick: k => onClick && onClick(k),
    });
    container.querySelector('.lo').textContent = fmtv(vmin);
    container.querySelector('.hi').textContent = fmtv(vmax);
    container.querySelector('.bar').style.background = gradientCSS((canvas._map || {}).scale || current.scale);
    container.querySelector('.unit').textContent = current.unit || '';
    const shown = values.map((v, i) => [v, i]).filter(x => x[0] != null).sort((a, b) => b[0] - a[0]);
    const top = shown.slice(0, 3).map(([, i]) => regions[i]).join(', ');
    const bottom = shown.slice(-3).reverse().map(([, i]) => regions[i]).join(', ');
    canvas.setAttribute('aria-label', `Brain map of ${current.label}. Highest: ${top}. Lowest: ${bottom}. The full values are in the table below the map.`);
    const seedName = current.seed != null && current.seed >= 0 ? regions[current.seed] : null;
    container.querySelector('figcaption').textContent = current.label
      ? `${current.label}. Gray: no data.${seedName ? ` Violet: ${seedName}, the seed region — its connection with itself is not measured.` : ''} Hover for values; click a region to mark it.`
      : '';
  }
  function exportPNG(filename, caption) {
    const W = canvas.width, H = canvas.height, pad = 90;
    const c = document.createElement('canvas'); c.width = W; c.height = H + pad;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(canvas, 0, 0);
    const g = ctx.createLinearGradient(40, 0, 440, 0);
    SCALES[(canvas._map || {}).scale || current.scale].forEach((s, i, a) => g.addColorStop(i / (a.length - 1), s));
    ctx.fillStyle = g; ctx.fillRect(40, H + 14, 400, 18);
    ctx.fillStyle = '#000'; ctx.font = '22px Arial';
    const m = canvas._map || {};
    ctx.fillText(fmtv(m.vmin), 40, H + 58); ctx.fillText(fmtv(m.vmax), 400, H + 58);
    ctx.fillText(`${caption || current.label} (${current.unit})`, 470, H + 32);
    ctx.font = '16px Arial'; ctx.fillStyle = '#555';
    ctx.fillText('PSYCH 332 · data release v2027.2 · gray = no data', 470, H + 60);
    const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = filename; a.click();
  }
  return { update, exportPNG, canvas };
}
