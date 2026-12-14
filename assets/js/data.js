// Data access and statistics shared by every data page.
// All datasets use the 60 course regions in metadata.json order.
// SPDX-License-Identifier: MIT
import { DATA } from './site.js';

const cache = new Map();
async function getJSON(url) {
  if (!cache.has(url)) {
    cache.set(url, fetch(url).then(r => {
      if (!r.ok) throw new Error(`Could not load ${url.replace(DATA, '')} (HTTP ${r.status})`);
      return r.json();
    }));
  }
  return cache.get(url);
}

export async function loadIndex() { return getJSON(DATA + 'datasets.json'); }

export async function loadDataset(id) {
  const index = await loadIndex();
  const entry = index.datasets.find(d => d.id === id);
  if (!entry) throw new Error('Unknown dataset ' + id);
  const ds = await getJSON(DATA + entry.json);
  return { ...entry, ...ds, entry };
}

// ---------- Gene repository (20,736 genes, sharded by first letter) ----------
let repoIndex = null;
export async function loadRepoIndex() {
  if (!repoIndex) {
    const idx = await getJSON(DATA + 'gene-repository/index.json');
    const lookup = new Map();
    for (const e of idx.genes) lookup.set(e[0].toUpperCase(), e);
    repoIndex = { ...idx, lookup };
  }
  return repoIndex;
}
export async function repoGene(symbol) {
  const idx = await loadRepoIndex();
  const e = idx.lookup.get(String(symbol).trim().toUpperCase());
  if (!e) return null;
  const shard = await getJSON(DATA + 'gene-repository/genes_' + e[4] + '.json');
  const vals = shard[e[0]];
  if (!vals) return null;
  const index = await loadIndex();
  const byName = new Map(idx.regions.map((r, i) => [r, vals[i] * (idx.scale || 0.001)]));
  return { symbol: e[0], name: e[1], stability: e[2], detected: e[3],
           values: index.regions.map(r => byName.has(r) ? byName.get(r) : null) };
}
export async function loadAllRepoShards(onProgress) {
  const idx = await loadRepoIndex();
  const shards = [...new Set(idx.genes.map(e => e[4]))];
  let done = 0;
  const out = await Promise.all(shards.map(async s => {
    const d = await getJSON(DATA + 'gene-repository/genes_' + s + '.json');
    done += 1; if (onProgress) onProgress(done, shards.length);
    return d;
  }));
  const index = await loadIndex();
  const pos = index.regions.map(r => idx.regions.indexOf(r));
  const genes = [];
  for (const e of idx.genes) {
    const shard = out[shards.indexOf(e[4])];
    const v = shard && shard[e[0]];
    if (v) genes.push({ symbol: e[0], stability: e[2], detected: e[3], values: pos.map(p => p < 0 ? null : v[p] * idx.scale) });
  }
  return genes;
}

// ---------- Statistics ----------
export function ranks(a) {
  const idx = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]);
  const r = new Array(a.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k][1]] = avg;
    i = j + 1;
  }
  return r;
}
export function pearson(x, y) {
  const n = x.length; if (n < 3) return NaN;
  let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; }
  mx /= n; my /= n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
  return sxy / Math.sqrt(sxx * syy);
}
export function spearman(x, y) { return pearson(ranks(x), ranks(y)); }
/** Keep only regions where both maps have values (and, optionally, that pass a filter). */
export function paired(x, y, keep = () => true) {
  const xs = [], ys = [], idx = [];
  for (let i = 0; i < x.length; i++) {
    if (x[i] == null || y[i] == null || Number.isNaN(x[i]) || Number.isNaN(y[i]) || !keep(i)) continue;
    xs.push(x[i]); ys.push(y[i]); idx.push(i);
  }
  return { xs, ys, idx };
}
// Two-sided p for a correlation with n points (t distribution, n − 2 df)
export function corrP(r, n) {
  if (!(n > 2) || !Number.isFinite(r)) return NaN;
  if (Math.abs(r) >= 1) return 0;
  const t = Math.abs(r) * Math.sqrt((n - 2) / (1 - r * r));
  return 2 * (1 - studentT_cdf(t, n - 2));
}
function studentT_cdf(t, df) {
  const x = df / (df + t * t);
  return 1 - 0.5 * incBeta(x, df / 2, 0.5);
}
function incBeta(x, a, b) {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const lbeta = lgamma(a + b) - lgamma(a) - lgamma(b);
  const front = Math.exp(Math.log(x) * a + Math.log(1 - x) * b + lbeta) / a;
  if (x > (a + 1) / (a + b + 2)) return 1 - incBeta(1 - x, b, a);
  let f = 1, c = 1, d = 0;
  for (let i = 0; i <= 300; i++) {
    const m = i >> 1;
    let num;
    if (i === 0) num = 1;
    else if (i % 2 === 0) num = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    else num = -((a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 + num * d; if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d;
    c = 1 + num / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    const cd = c * d; f *= cd;
    if (Math.abs(1 - cd) < 1e-10) break;
  }
  return front * (f - 1);
}
function lgamma(z) {
  const g = 7, p = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  z -= 1; let x = p[0];
  for (let i = 1; i < g + 2; i++) x += p[i] / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}
export function mean(a) { const v = a.filter(x => x != null); return v.reduce((s, x) => s + x, 0) / v.length; }
export function fmt(x, d = 3) { return x == null || Number.isNaN(x) ? '—' : Number(x).toFixed(d); }
export function fmtP(p) { return Number.isNaN(p) ? '—' : p < 0.001 ? '< 0.001' : p.toFixed(3); }

// Seeded random numbers so a null distribution is the same each time it is run
export function rng(seed = 332) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function shuffle(a, rand) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

// ---------- Regions that share a measurement ----------
// Several course regions can draw on one source measurement: the dentate, fastigial and
// interposed nuclei share Allen samples, and several regions crosswalk to one ENIGMA or
// rhythm source region. Three regions carrying one measurement are one observation, not
// three, so they are averaged to a single point before any correlation, cluster, PCA or
// UMAP. The groups are built from the released maps themselves.

export async function loadDuplicateGroups() {
  try { return await getJSON(DATA + 'duplicate_regions.json'); }
  catch { return null; }
}

// Groups for one or two datasets, merged, plus a singleton for every other region.
export function collapseGroups(dupes, nRegions, ...datasetIds) {
  const raw = [];
  for (const id of datasetIds) {
    const g = dupes && dupes.groups && dupes.groups[id];
    if (g) for (const grp of g) raw.push(grp.slice());
  }
  const merged = [];
  for (const g of raw) {
    const hit = merged.filter(m => m.some(i => g.includes(i)));
    for (const h of hit) merged.splice(merged.indexOf(h), 1);
    const u = new Set(g);
    for (const h of hit) h.forEach(i => u.add(i));
    merged.push([...u].sort((a, b) => a - b));
  }
  const covered = new Set(merged.flat());
  for (let i = 0; i < nRegions; i++) if (!covered.has(i)) merged.push([i]);
  return merged.sort((a, b) => a[0] - b[0]);
}

// Average x over each group, keeping only groups where every map has a value.
export function collapsePair(x, y, groups) {
  const xs = [], ys = [], kept = [];
  for (const g of groups) {
    const xv = g.map(i => x[i]).filter(v => v != null && !Number.isNaN(v));
    const yv = g.map(i => y[i]).filter(v => v != null && !Number.isNaN(v));
    if (!xv.length || !yv.length) continue;
    xs.push(xv.reduce((s, v) => s + v, 0) / xv.length);
    ys.push(yv.reduce((s, v) => s + v, 0) / yv.length);
    kept.push(g);
  }
  return { xs, ys, groups: kept };
}

// ---------- Spatial autocorrelation ----------
// Two p-values are reported for every correlation between brain maps. The ordinary one
// assumes the 60 regions are 60 independent observations, which they are not: neighbouring
// regions carry similar values in every dataset here, so it is too small. Where the pair is
// one the release has already tested against variogram-matched surrogate maps, the exact
// result is used; otherwise an effective sample size is computed from the two maps'
// correlograms (Clifford, Richardson & Hemon 1989) and the p-value recomputed on it.
// See /learn/spatial-nulls/ and data/release/<REL>/spatial-nulls/README.md.

const NULL_FAMILY = { functions: 'fmri', receptors: 'pet', disorders: 'disorder' };

export async function loadSpatialNulls() {
  try { return await getJSON(DATA + 'spatial-nulls/gene_map_null_tests.json'); }
  catch { return null; }
}

let distCache = null;
export async function loadDistances() {
  if (distCache) return distCache;
  const d = await getJSON(DATA + 'region_distances.json');
  const n = d.regions.length, M = Array.from({ length: n }, () => new Float64Array(n));
  let k = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { M[i][j] = M[j][i] = d.upper[k++]; }
  distCache = { regions: d.regions, M };
  return distCache;
}

// The tested pair, when one side is a gene and the other an fMRI, PET or disorder map.
export function spatialLookup(nulls, a, b) {
  if (!nulls || !nulls.lookup) return null;
  const pick = (x, y) => (x.ds === 'genes' && NULL_FAMILY[y.ds]) ? [x.name, NULL_FAMILY[y.ds], y.name] : null;
  const k = pick(a, b) || pick(b, a);
  if (!k) return null;
  const e = nulls.lookup[k[0]] && nulls.lookup[k[0]][k[1]] && nulls.lookup[k[0]][k[1]][k[2]];
  return e ? { rho: e[0], pIndependent: e[1], pSpatial: e[2], n: e[3], nEffective: e[4] } : null;
}

// Correlation matrix implied by a map's own correlogram, in a dozen distance bins.
function correlogramMatrix(v, D, idx) {
  const n = idx.length, pairs = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push(D[idx[i]][idx[j]]);
  const sorted = pairs.slice().sort((p, q) => p - q), NB = 12, edges = [];
  for (let b = 0; b <= NB; b++) edges.push(sorted[Math.min(sorted.length - 1, Math.round(b * (sorted.length - 1) / NB))]);
  edges[NB] += 1e-9;
  const r = ranks(idx.map(i => v[i]));
  const mu = mean(r), sd = Math.sqrt(r.reduce((s, x) => s + (x - mu) * (x - mu), 0) / r.length) || 1;
  const z = r.map(x => (x - mu) / sd);
  const M = Array.from({ length: n }, (_, i) => { const row = new Float64Array(n); row[i] = 1; return row; });
  for (let b = 0; b < NB; b++) {
    let sum = 0, cnt = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const d = D[idx[i]][idx[j]];
      if (d >= edges[b] && d < edges[b + 1]) { sum += z[i] * z[j]; cnt++; }
    }
    if (cnt < 3) continue;
    const c = Math.max(-0.99, Math.min(0.99, sum / cnt));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const d = D[idx[i]][idx[j]];
      if (d >= edges[b] && d < edges[b + 1]) { M[i][j] = c; M[j][i] = c; }
    }
  }
  return M;
}

// Clifford-Dutilleul effective sample size for the correlation of two maps.
export function effectiveN(x, y, D, idx) {
  const n = idx.length;
  if (!(n > 4)) return n;
  const A = correlogramMatrix(x, D, idx), B = correlogramMatrix(y, D, idx);
  let tr = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) tr += A[i][j] * B[j][i];
  if (!(tr > 0)) return n;
  return Math.max(2, Math.min(n, 1 + (n * n) / tr));
}

// ---------- Region sets ----------
const CORTEX_GROUPS = new Set(['frontal lobe', 'parietal lobe', 'temporal lobe', 'occipital lobe', 'insula', 'cingulate gyrus', 'parahippocampal gyrus']);
export function isCortex(group) { return CORTEX_GROUPS.has(String(group).toLowerCase()); }

// ---------- CSV export ----------
export function downloadCSV(filename, header, rows) {
  const esc = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const text = [header, ...rows].map(r => r.map(esc).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function escapeHTML(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
