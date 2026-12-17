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
// The ordinary p-value assumes the 60 regions are 60 independent observations, which they are
// not: neighboring regions carry similar values in every dataset here, so it is too small. The
// pages test against variogram-matched surrogate maps instead: the release's 1,000-surrogate
// tests for genes against fMRI, PET and disorder maps, and 200 shipped surrogates of every map
// (surrogatesFor / surrogatesOver below). Where no surrogates fit the regions compared, an
// effective sample size is computed from the two maps' correlograms (Clifford, Richardson &
// Hemon 1989) and the p-value recomputed on it.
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

// ---------- Correlation adequacy fixes (14 December 2026) ----------
// See Reports/.../MATH/CORRELATION ADEQUACY for the audit behind each of these.

// Correlogram-implied correlation matrix for values on any set of points with a given
// distance matrix (the effectiveN above is this on region subsets).
function correlogramFromD(v, Dsub) {
  const n = v.length, NB = 12, pairs = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push(Dsub[i][j]);
  const sorted = pairs.slice().sort((p, q) => p - q), edges = [];
  for (let b = 0; b <= NB; b++) edges.push(sorted[Math.min(sorted.length - 1, Math.round(b * (sorted.length - 1) / NB))]);
  edges[NB] += 1e-9;
  const r = ranks(v), mu = mean(r);
  const sd = Math.sqrt(r.reduce((s, x) => s + (x - mu) * (x - mu), 0) / r.length) || 1;
  const z = r.map(x => (x - mu) / sd);
  const c = new Float64Array(NB), cnt = new Int32Array(NB);
  const binOf = (d) => { for (let b = 0; b < NB; b++) if (d >= edges[b] && d < edges[b + 1]) return b; return -1; };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const b = binOf(Dsub[i][j]); if (b >= 0) { c[b] += z[i] * z[j]; cnt[b]++; } }
  for (let b = 0; b < NB; b++) c[b] = cnt[b] >= 3 ? Math.max(-0.99, Math.min(0.99, c[b] / cnt[b])) : 0;
  return { c, cnt, binOf };
}
/** Distance between merged units: the mean distance between their member regions. */
export function unitDistances(M, groups) {
  const k = groups.length, Du = Array.from({ length: k }, () => new Float64Array(k));
  for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) {
    let s = 0, n = 0;
    for (const i of groups[a]) for (const j of groups[b]) { s += M[i][j]; n++; }
    Du[a][b] = Du[b][a] = s / n;
  }
  return Du;
}
/** Clifford-Dutilleul effective sample size computed on merged units (one point per measurement). */
export function effectiveNUnits(xs, ys, Du) {
  const n = xs.length;
  if (!(n > 4)) return n;
  const A = correlogramFromD(xs, Du), B = correlogramFromD(ys, Du);
  let tr = n;
  for (let b = 0; b < 12; b++) tr += 2 * A.cnt[b] * A.c[b] * B.c[b];
  if (!(tr > 0)) return n;
  return Math.max(2, Math.min(n, 1 + (n * n) / tr));
}
/** The smallest |r| that reaches two-sided p < alpha with n independent observations. */
export function smallestDetectable(n, alpha = 0.05) {
  if (!(n > 3)) return NaN;
  let lo = 0, hi = 0.9999;
  for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (corrP(m, n) > alpha) lo = m; else hi = m; }
  return hi;
}

// Least-squares residuals of v on an intercept plus covariates (1 or 2 of them here).
function residualize(v, covs) {
  const n = v.length, k = covs.length + 1;
  const X = Array.from({ length: n }, (_, i) => [1, ...covs.map(c => c[i])]);
  const XtX = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => X.reduce((s, r) => s + r[a] * r[b], 0)));
  const Xty = Array.from({ length: k }, (_, a) => X.reduce((s, r, i) => s + r[a] * v[i], 0));
  // Gaussian elimination with partial pivoting
  const Mx = XtX.map((r, i) => [...r, Xty[i]]);
  for (let c = 0; c < k; c++) {
    let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(Mx[r][c]) > Math.abs(Mx[p][c])) p = r;
    [Mx[c], Mx[p]] = [Mx[p], Mx[c]];
    if (Math.abs(Mx[c][c]) < 1e-12) continue;
    for (let r = 0; r < k; r++) if (r !== c) { const f = Mx[r][c] / Mx[c][c]; for (let q = c; q <= k; q++) Mx[r][q] -= f * Mx[c][q]; }
  }
  const beta = Mx.map((r, i) => Math.abs(r[i]) < 1e-12 ? 0 : r[k] / r[i]);
  return v.map((y, i) => y - X[i].reduce((s, x, j) => s + x * beta[j], 0));
}
/**
 * Correlation of xs and ys with covariates removed (for DTI seed maps: distance from the
 * seed). Spearman: ranks of everything, then Pearson of the residuals. Returns the
 * residuals too, so a permutation or surrogate test can reuse them.
 */
export function corrAdjusted(xs, ys, covs, method = 'spearman') {
  const f = method === 'pearson' ? (a => a) : ranks;
  const rx = residualize(f(xs), covs.map(f)), ry = residualize(f(ys), covs.map(f));
  return { r: pearson(rx, ry), rx, ry };
}

// ---------- Shipped surrogate maps (exact spatial p-values for every pairing) ----------
let surIndex = null; const surBins = {};
export async function loadSurrogateIndex() {
  if (surIndex === null) { try { surIndex = await getJSON(DATA + 'spatial-nulls/surrogates/index.json'); } catch { surIndex = false; } }
  return surIndex || null;
}
/**
 * 200 spatially matched random versions of one map, rebuilt from its stored ranks.
 * which: 'all' (generated over every region the map covers), or 'cortex' / 'sub' (generated
 * over the map's cortical regions only, or its regions outside the cortex).
 * Returns { n, get(s), regions, which } where get(s) gives a 60-region array (NaN where the
 * surrogate has no value) and regions is the Set of region indices it was generated over;
 * or null when there are none (genes added from the 20,736-gene repository, maps too small
 * to model, or no such variant).
 */
export async function surrogatesFor(dsId, name, values, which = 'all') {
  const idx = await loadSurrogateIndex();
  const top = idx && idx.datasets[dsId];
  const d = top && (which === 'all' ? top : top.variants && top.variants[which]);
  const rep = d && d.maps[name];
  if (!rep) return null;
  const slot = d.slots[rep];
  if (!surBins[d.file]) surBins[d.file] = fetch(DATA + 'spatial-nulls/surrogates/' + d.file).then(r => r.ok ? r.arrayBuffer() : null).then(b => b && new Uint8Array(b));
  const bin = await surBins[d.file];
  if (!bin) return null;
  const units = slot.units, k = units.length;
  const uv = units.map(g => g.reduce((s, i) => s + values[i], 0) / g.length);
  if (uv.some(v => !Number.isFinite(v))) return null;
  const sorted = uv.slice().sort((a, b) => a - b);
  return {
    n: idx.surrogates, which, regions: new Set(units.flat()),
    get(s) {
      const out = new Float64Array(values.length).fill(NaN);
      const base = slot.offset + s * k;
      for (let u = 0; u < k; u++) { const v = sorted[bin[base + u]]; for (const i of units[u]) out[i] = v; }
      return out;
    },
  };
}
/**
 * Random maps fit for a comparison over the regions in `used`: generated over those regions,
 * give or take a tenth. Whole-brain random maps cut down to a smaller set (cortex only, or the
 * regions another map covers) keep the whole-brain smoothness, which is dominated by the
 * cortex-subcortex contrast, and give p-values that are too small. Tries the variant for the
 * region filter in use first, then the others. Returns the surrogates or null.
 */
export async function surrogatesOver(dsId, name, values, used, regionSet = 'all') {
  for (const w of [...new Set([regionSet, 'cortex', 'sub', 'all'])]) {
    const sur = await surrogatesFor(dsId, name, values, w);
    if (!sur) continue;
    let inside = 0; for (const i of used) if (sur.regions.has(i)) inside++;
    if (inside === used.size && used.size >= 0.9 * sur.regions.size) return sur;
  }
  return null;
}
/** Two-sided surrogate p-value: how often a matched random map does at least as well. */
export function surrogateP(stat, nullStats) {
  const ok = nullStats.filter(Number.isFinite);
  if (!ok.length || !Number.isFinite(stat)) return NaN;
  return (1 + ok.filter(v => Math.abs(v) >= Math.abs(stat) - 1e-12).length) / (ok.length + 1);
}

// ---------- Comparisons that are not offered ----------
// Drug, drug-class and antipsychotic maps are averages of gene-expression maps, so against
// genes, or against each other, they correlate through their shared target genes by
// construction. The five rhythm bands are shares of one total, so they are forced apart.
const PHARM_SETS = new Set(['drugs', 'drug-classes', 'antipsychotics']);
export function notOffered(a, b) {
  const pa = PHARM_SETS.has(a), pb = PHARM_SETS.has(b);
  if (pa && pb) return 'both are built from the same gene-expression maps (each drug map is the average of its target genes), so they correlate through shared target genes by construction';
  if ((pa && b === 'genes') || (pb && a === 'genes')) return 'drug maps are averages of gene-expression maps, so a drug against its own target genes compares a map with itself';
  if (a === 'rhythms' && b === 'rhythms') return 'the five band values of a region are scaled to add up to 1, so they are forced apart by construction';
  return null;
}

/** The unit to show for one map. Derived maps (z across regions, log-ratios, average removed) are not in the dataset's own unit. */
export function mapUnit(ds, name) {
  const n = String(name);
  if (n.endsWith('(z across regions)')) return 'z across regions';
  if (n.endsWith('(centered log-ratio)')) return 'log-ratio to the region\u2019s average band';
  if (n.endsWith('(average removed)')) return `${ds.unit}, minus the region\u2019s average over all seeds`;
  return ds.unit;
}
