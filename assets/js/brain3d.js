// 3D brain viewer (data/brain-3d/): the course datasets, brain regions, the head and the EEG contacts on one MNI152 brain.
//
// Two kinds of data layer:
//   voxel maps (fMRI, PET): up to 8 at once, drawn as volumes;
//   one region map (genes, drugs, rhythms, disorders, wiring, resting state): one value per course region, painted
//   on the brain surface, drawn as solids, or, for the course genes, as the tissue samples where they were taken.
//
// How it draws, back to front, only when something changes:
//   1. cross-sections and region surfaces go to an off-screen image with depth;
//   2. a ray through each pixel walks the fMRI volume up to that depth. Each stretch of a ray that stays above a
//      map's threshold becomes one layer, colored by the largest z along it, so opacity means what it says;
//   3. the brain surface goes on top, with the activity just beneath it painted on, then skull and scalp;
//   4. the EEG contacts on the near side come last (those on the far side belong to step 1).
// Up to 8 maps share two RGBA 3D textures, so 4 maps cost one texture read. While the view moves it draws
// fewer pixels and longer steps, then redraws sharply.
// Coordinates are MNI millimeters: x < 0 left, y > 0 front, z > 0 up. Data: tools/build_brain3d.py and
// tools/build_layers3d.py; region values come from the data release, like every other page.
// SPDX-License-Identifier: MIT
import * as THREE from '../vendor/three-0.160.1/three.module.min.js';
import { loadIndex, loadDataset, loadRepoIndex, repoGene } from './data.js';
import { SEED_COLOR } from './brainmap.js';

THREE.ColorManagement.enabled = false; // colors are given and drawn as sRGB, untouched
const BASE = new URL('../../data/brain-3d/', import.meta.url).href;
const MAX = 8;
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The first map is the site's own white-to-red scale; new layers take the next one in ADD_ORDER.
const COLORMAPS = {
  reds: ['White to red', ['#f7f7f7', '#fddbc7', '#f4a582', '#e0604a', '#c92a2f', '#a80f1f']],
  greens: ['White to green', ['#f4fbf2', '#c7ecc0', '#8bd58c', '#43b266', '#1a8f4a', '#056b33']],
  purples: ['White to purple', ['#faf5ff', '#e0ccf7', '#c39bee', '#a565e0', '#8338c9', '#6416a8']],
  oranges: ['White to orange', ['#fff8ee', '#fee0b6', '#fdc06f', '#fb9a2c', '#ec7a08', '#c75c00']],
  teals: ['White to teal', ['#f2fcfb', '#bdeee8', '#7adbd2', '#2fc0b8', '#0c9c98', '#03787a']],
  pinks: ['White to pink', ['#fff5fa', '#fccfe4', '#f99dc8', '#f060a6', '#d92b84', '#b00c66']],
  blues: ['White to blue', ['#f5f9ff', '#cfe1f7', '#93c2ee', '#4f9be0', '#2574c9', '#1255a6']],
  hot: ['Hot (red to yellow)', ['#8a0a00', '#c91a00', '#f24a00', '#ff8c00', '#ffd000', '#ffffb0']],
  cool: ['Cool (blue to cyan)', ['#1230a8', '#1857d6', '#1f86f0', '#27b6f5', '#5fe3f5', '#d2fdff']],
  viridis: ['Viridis', ['#440154', '#414487', '#2a788e', '#22a884', '#7ad151', '#fde725']],
  plasma: ['Plasma', ['#0d0887', '#6a00a8', '#b12a90', '#e16462', '#fca636', '#f0f921']],
};
const SIGNED = { // for values above and below zero: the middle color is always 0
  rdbu: ['Blue–white–red', ['#2166ac', '#4393c3', '#92c5de', '#d1e5f0', '#f7f7f7', '#fddbc7', '#f4a582', '#d6604d', '#b2182b']], // the 2D maps' own scale (brainmap.js)
  puor: ['Purple–white–orange', ['#542788', '#998ec3', '#d8daeb', '#f7f7f7', '#fee0b6', '#f1a340', '#b35806']],
  brbg: ['Teal–white–brown', ['#01665e', '#5ab4ac', '#c7eae5', '#f5f5f5', '#f6e8c3', '#d8b365', '#8c510a']],
  piyg: ['Green–white–pink', ['#4d9221', '#a1d76a', '#e6f5d0', '#f7f7f7', '#fde0ef', '#e9a3c9', '#c51b7d']],
  icefire: ['Cyan–black–yellow', ['#7de7f5', '#2a8fd0', '#1c3f73', '#14141c', '#7a2323', '#dd5b1f', '#ffd75e']],
};
Object.assign(COLORMAPS, SIGNED);
const cmaps = signed => Object.keys(COLORMAPS).filter(k => (k in SIGNED) === !!signed);
// The datasets, in the order of the menu. voxel = drawn from its own voxel maps; the others give one value per course region.
const cap = t => t[0].toUpperCase() + t.slice(1);
const SETS = {
  fmri: { menu: 'fMRI functions', voxel: true, page: 'functions/', about: 'Where studies about a topic report activity more often than other studies do (Neurosynth).', where: 'Placed voxel by voxel at the reported MNI coordinates.' },
  functions: { menu: 'fMRI functions, by region', page: 'functions/', about: 'The same functions with one score per region. Above 0: studies about the topic report the region more often than other studies do. Below 0: less often.', where: 'One value per course region.' },
  pet: { menu: 'Receptors and transporters (PET)', voxel: true, page: 'receptors/', about: 'Where a tracer binds to a receptor or transporter protein in living people.', where: 'Placed voxel by voxel from the published MNI maps.' },
  genes: { menu: 'Gene expression', page: 'genes/', about: 'How strongly a gene is expressed, above (+) or below (−) its average for that part of the brain.', where: 'Region averages, or the 3,702 tissue samples at their own MNI coordinates.' },
  drugs: { menu: 'Drug targets', page: 'drugs/', about: 'Average expression of the genes for a drug’s targets. Not where the drug itself goes.', where: 'One value per course region.' },
  'drug-classes': { menu: 'Drug classes', page: 'drugs/', about: 'Drug target maps averaged over each class of drugs.', where: 'One value per course region.' },
  antipsychotics: { menu: 'Antipsychotics, by affinity', page: 'drugs/', about: 'Target maps weighted by how strongly each antipsychotic binds each target.', where: 'One value per course region.' },
  rhythms: { menu: 'Brain rhythms (intracranial EEG)', page: 'rhythms/', about: 'Resting power in each frequency band, from contacts inside the brain.', where: 'One value per course region, averaged over the contacts there.' },
  disorders: { menu: 'Disorders (cortical thickness)', page: 'disorders/', about: 'Cortex thinner (−) or thicker (+) in people with a disorder than in controls.', where: 'One value per cortical region.' },
  wiring: { menu: 'Wiring from a seed region (DTI)', page: 'wiring/', about: 'How strongly each region is wired to the seed region, shown in violet.', where: 'One value per course region.', seed: true },
  connectivity: { menu: 'Resting-state connectivity', page: 'connectivity/', about: 'How closely each region’s slow fMRI signal follows the seed region’s, shown in violet.', where: 'One value per course region.', seed: true },
  ecog: { menu: 'Intracranial contacts (ECoG)', page: 'maze/', ecog: true, about: 'The 62 contacts inside the head of the patient who played the MAZE game: four strips on the brain and four depth electrodes in it, all on the right.', where: 'Placed from pictures of this patient’s own brain, fitted to this one.' },
};
const ADD_ORDER = ['reds', 'greens', 'purples', 'oranges', 'teals', 'pinks', 'blues', 'hot'];
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const gradient = c => `linear-gradient(90deg, ${COLORMAPS[c][1].join(', ')})`;
function colorAt(cmap, t) {
  const s = COLORMAPS[cmap][1], x = clamp(t, 0, 1) * (s.length - 1), i = Math.min(s.length - 2, Math.floor(x));
  const a = rgb(s[i]), b = rgb(s[i + 1]);
  return a.map((v, k) => v + (b[k] - v) * (x - i));
}

const VIEWS = { Left: [180, 0], Right: [0, 0], Front: [90, 0], Back: [-90, 0], Top: [-90, 89.9], Bottom: [90, -89.9] };
const HOME = { az: 152, el: 14, dist: 470, target: [0, -17, 8] };
const AXES = [['x', 'Left–right', -88, 88], ['y', 'Back–front', -120, 90], ['z', 'Bottom–top', -71, 102]];
const D = [79, 95, 79], LO = [-78, -112, -72], N = D[0] * D[1] * D[2]; // 2 mm grid of the maps; mm of its first voxel
const LAYERS = { // the shells, inside out, and the eyes
  brain: { name: 'Brain', color: '#e6d6c9', opacity: 0.3, visible: true },
  eyes: { name: 'Eyes', color: '#ffffff', opacity: 1, visible: false },
  skull: { name: 'Skull', color: '#e9e0c8', opacity: 0.35, visible: false },
  scalp: { name: 'Head (scalp)', color: '#d9a98c', opacity: 0.12, visible: false },
};

// ------------------------------------------------------------------ loading
async function bytes(path) {
  const r = await fetch(BASE + path);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  const b = new Uint8Array(await r.arrayBuffer());
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b; // a server that already unpacked it
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
const cache = new Map();
/** One request per file; a failed one can be tried again. */
function once(path, make = b => b) {
  if (!cache.has(path)) cache.set(path, bytes(path).then(make).catch(e => { cache.delete(path); throw e; }));
  return cache.get(path);
}

let index = null, layers = null; // index.json and layers.json
function meshGeometry(b, nv, nf) {
  const np = nv * 3, nt = nf * 3, pos = new Float32Array(np), idx = new Uint32Array(nt), t0 = np * 2;
  for (let c = 0; c < 3; c++) {
    let q = 0;
    for (let i = 0; i < nv; i++) {
      const k = c * nv + i;
      q += (b[k] | (b[np + k] << 8)) << 16 >> 16;
      pos[i * 3 + c] = q * index.meshScale + index.meshOrigin[c];
    }
  }
  const i32 = k => b[t0 + k] | (b[t0 + nt + k] << 8) | (b[t0 + 2 * nt + k] << 16) | (b[t0 + 3 * nt + k] << 24);
  for (let i = 0, a = 0; i < nf; i++) {
    a += i32(i);
    idx[i * 3] = a; idx[i * 3 + 1] = a + i32(nf + i); idx[i * 3 + 2] = a + i32(2 * nf + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  return g;
}
/** How deep each point sits in a fold (0 on a ridge, 1 in a groove), to darken the sulci. */
function addFolds(g) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, ix = g.index.array, nv = p.length / 3;
  let f = new Float32Array(nv);
  const w = new Float32Array(nv);
  for (let i = 0; i < ix.length; i += 3) for (let e = 0; e < 3; e++) {
    const a = ix[i + e], b = ix[i + (e + 1) % 3];
    const dx = p[b * 3] - p[a * 3], dy = p[b * 3 + 1] - p[a * 3 + 1], dz = p[b * 3 + 2] - p[a * 3 + 2], l = Math.hypot(dx, dy, dz) || 1;
    f[a] += (dx * n[a * 3] + dy * n[a * 3 + 1] + dz * n[a * 3 + 2]) / l; w[a]++;
    f[b] -= (dx * n[b * 3] + dy * n[b * 3 + 1] + dz * n[b * 3 + 2]) / l; w[b]++;
  }
  for (let i = 0; i < nv; i++) f[i] /= w[i] || 1;
  for (let s = 0; s < 3; s++) {
    const o = f.slice(); w.fill(1);
    for (let i = 0; i < ix.length; i += 3) for (let e = 0; e < 3; e++) { const a = ix[i + e], b = ix[i + (e + 1) % 3]; o[a] += f[b]; w[a]++; }
    for (let i = 0; i < nv; i++) o[i] /= w[i];
    f = o;
  }
  for (let i = 0; i < nv; i++) f[i] = clamp(0.35 + f[i] * 1.7, 0, 1);
  g.setAttribute('fold', new THREE.BufferAttribute(f, 1));
  return g;
}

// ------------------------------------------------------------------ shaders
const COMMON = /* glsl */`
precision highp float; precision highp sampler3D;
uniform sampler3D volA, volB;
uniform sampler2D lut;
uniform int uN;
uniform float uThr[8], uCap[8], uHi[8], uOp[8];   // a channel shows its values from uThr to uCap
uniform vec3 uCut, uCutSign, uCam;   // sign 0 = that plane does not cut
const vec3 LO = vec3(-78., -112., -72.), DIM = vec3(79., 95., 79.);
void values(vec3 p, out float v[8]) {
  vec3 q = (p - LO) * .5;
  for (int k = 0; k < 8; k++) v[k] = 0.;
  if (any(lessThan(q, vec3(-.5))) || any(greaterThan(q, DIM - .5))) return;
  q = (q + .5) / DIM;
  vec4 a = textureLod(volA, q, 0.);
  v[0] = a.r; v[1] = a.g; v[2] = a.b; v[3] = a.a;
  if (uN > 4) { a = textureLod(volB, q, 0.); v[4] = a.r; v[5] = a.g; v[6] = a.b; v[7] = a.a; }
}
bool shows(int k, float v) { return v >= uThr[k] && v <= uCap[k]; }
vec3 mapColor(int k, float v) {
  float t = clamp((v - uThr[k]) / max(uHi[k] - uThr[k], 1e-4), 0., 1.);
  return textureLod(lut, vec2((t * 255. + .5) / 256., (float(k) + .5) / 8.), 0.).rgb;
}
bool cutAway(vec3 p) {
  if (uCutSign == vec3(0.)) return false;
  vec3 s = (p - uCut) * uCutSign;
  return (uCutSign.x == 0. || s.x > .02) && (uCutSign.y == 0. || s.y > .02) && (uCutSign.z == 0. || s.z > .02);
}`;
const VERT = /* glsl */`
in float fold; in vec4 paint; out vec3 vP; out vec3 vN; out float vFold; out vec4 vPaint; invariant gl_Position;
void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = mat3(modelMatrix) * normal; vFold = fold; vPaint = paint;
  gl_Position = projectionMatrix * viewMatrix * w; }`;
const SLICE_FRAG = COMMON + /* glsl */`
uniform sampler3D anat, headVol, atlas; uniform sampler2D regionColors; uniform float uAnat, uHead, uAtlas; in vec3 vP; out vec4 o;
void main() {
  if (uAnat < .5) discard;
  vec3 q = (vP - LO + .5) / vec3(157., 189., 158.), h = (vP - vec3(-96., -134., -72.) + 1.) / vec3(196., 232., 180.);
  bool inBrain = all(greaterThan(q, vec3(0.))) && all(lessThan(q, vec3(1.)));
  float g = inBrain ? texture(anat, q).r * 2. : 0.;
  if (g < .12) { g = uHead > .5 && all(greaterThan(h, vec3(0.))) && all(lessThan(h, vec3(1.))) ? texture(headVol, h).r * 1.9 : 0.; if (g < .03) discard; }
  vec3 c = vec3(pow(g, 1.15));
  if (uAtlas > .5 && inBrain) { float id = texture(atlas, q).r * 255.; vec4 t = texelFetch(regionColors, ivec2(int(id + .5), 0), 0); c = mix(c, t.rgb * (.55 + .45 * g), t.a); }
  float v[8]; values(vP, v);
  for (int k = 0; k < uN; k++) if (shows(k, v[k])) c = mix(c, mapColor(k, v[k]), uOp[k]);
  o = vec4(c, 1.);
}`;
const REGION_FRAG = /* glsl */`
precision highp float; uniform vec3 uColor, uCam; uniform float uAlpha; in vec3 vP; in vec3 vN; out vec4 o;
void main() { vec3 n = normalize(vN), e = normalize(uCam - vP); float d = abs(dot(n, e));
  float l = .38 + .62 * d; vec3 c = uColor * l + vec3(.12) * pow(max(dot(n, normalize(e + vec3(.2, .1, .5))), 0.), 24.);
  o = vec4(c, mix(uAlpha * mix(1.25, .85, d), 1., uAlpha * uAlpha * uAlpha)); }`;
const VOLUME_FRAG = COMMON + /* glsl */`
uniform sampler2D tColor, tDepth; uniform mat4 uInv; uniform vec3 uMin, uMax; uniform float uStep; uniform bool uDraw;
in vec2 vUv; out vec4 o;
vec3 world(float z) { vec4 w = uInv * vec4(vUv * 2. - 1., z * 2. - 1., 1.); return w.xyz / w.w; }
float one(vec3 p, int k) { float v[8]; values(p, v); return v[k]; }
void main() {
  vec3 bg = texture(tColor, vUv).rgb;
  o = vec4(bg, 1.);
  if (!uDraw) return;
  vec3 dir = normalize(world(1.) - uCam);
  vec3 a = (uMin - uCam) / dir, b = (uMax - uCam) / dir, n3 = min(a, b), f3 = max(a, b);
  float t0 = max(max(n3.x, n3.y), max(n3.z, 0.)), t1 = min(min(f3.x, f3.y), f3.z);
  float z = texture(tDepth, vUv).r;
  if (z < 1.) t1 = min(t1, dot(world(z) - uCam, dir));
  if (t0 >= t1) return;
  vec3 col = vec3(0.); float left = 1.;
  float top[8], lit[8], v[8];
  for (int k = 0; k < 8; k++) { top[k] = 0.; lit[k] = 1.; }
  float t = t0;
  for (int i = 0; i < 420; i++) {
    bool end = t >= t1;
    vec3 p = uCam + dir * min(t, t1);
    values(p, v);
    bool cut = cutAway(p);
    for (int k = 0; k < uN; k++) {
      if (shows(k, v[k]) && !cut) {
        if (top[k] == 0.) {                      // entering: find the edge, light it by its slope
          float lo = max(t - uStep, t0), hi = min(t, t1);
          for (int j = 0; j < 4; j++) { float m = .5 * (lo + hi); if (shows(k, one(uCam + dir * m, k))) hi = m; else lo = m; }
          vec3 e = uCam + dir * hi; vec2 h = vec2(1.6, 0.);
          vec3 g = vec3(one(e + h.xyy, k) - one(e - h.xyy, k), one(e + h.yxy, k) - one(e - h.yxy, k), one(e + h.yyx, k) - one(e - h.yyx, k));
          float s = length(g);
          lit[k] = s > 1e-4 ? .5 + .55 * max(dot(g / s, dir), 0.) : .9;
        }
        top[k] = max(top[k], v[k]);
      }
      if (top[k] > 0. && (!shows(k, v[k]) || cut || end)) {
        col += left * uOp[k] * mapColor(k, top[k]) * lit[k]; left *= 1. - uOp[k]; top[k] = 0.;
      }
    }
    if (end || left < .02) break;
    t += uStep;
  }
  o = vec4(col + left * bg, 1.);
}`;
const SHELL_FRAG = COMMON + /* glsl */`
uniform sampler2D tDepth; uniform float uAlpha; uniform bool uPaint, uRegion; uniform vec3 uTint; in vec3 vP; in vec3 vN; in float vFold; in vec4 vPaint; out vec4 o;
void main() {
  if (gl_FragCoord.z > texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).r + 2e-5) discard;
  if (cutAway(vP)) discard;
  vec3 n = normalize(vN), e = normalize(uCam - vP); float d = max(dot(n, e), 0.);
  vec3 c = uTint * mix(vec3(1.), vec3(.52, .49, .5), vFold);
  float solid = uAlpha * uAlpha * uAlpha, a = mix(uAlpha * mix(2.2, .55, sqrt(d)), 1., solid);
  if (uRegion) { c = c * (1. - vPaint.a) + vPaint.rgb * mix(1., .74, vFold); a = max(a, vPaint.a); solid = max(solid, vPaint.a); }
  if (uPaint && uN > 0) {
    float m[8], v[8]; for (int k = 0; k < 8; k++) m[k] = 0.;
    for (int s = 0; s < 5; s++) { values(vP - n * float(s) * 1.6, v); for (int k = 0; k < uN; k++) if (v[k] <= uCap[k]) m[k] = max(m[k], v[k]); }
    for (int k = 0; k < uN; k++) c = mix(c, mapColor(k, m[k]), uOp[k] * smoothstep(uThr[k] - .012, uThr[k] + .006, m[k]));
  }
  c *= mix(.8 + .25 * d, .42 + .62 * d, solid);
  o = vec4(c, clamp(a, 0., 1.));
}`;

// Allen tissue samples: small balls, drawn as points
const DOT_VERT = /* glsl */`
in vec4 paint; uniform float uSize; out vec4 vPaint; out vec3 vP; void main() { vPaint = paint; vP = position; vec4 v = viewMatrix * vec4(position, 1.); gl_Position = paint.a > 0. ? projectionMatrix * v : vec4(2., 2., 2., 1.); gl_PointSize = uSize / -v.z; }`;
const DOT_FRAG = COMMON + /* glsl */`
in vec4 vPaint; in vec3 vP; out vec4 o; void main() { vec2 q = gl_PointCoord * 2. - 1.; float r = dot(q, q); if (r > 1. || cutAway(vP)) discard; float z = sqrt(1. - r); o = vec4(vPaint.rgb * (.45 + .6 * z), vPaint.a); }`;
// Muscles and the jaw: cut open with the head. uLit 1 = near the chosen contact, -1 = the others while one is chosen.
const MUSCLE_FRAG = COMMON + /* glsl */`
uniform vec3 uColor; uniform float uAlpha, uLit; in vec3 vP; in vec3 vN; out vec4 o;
void main() { if (cutAway(vP)) discard; vec3 n = normalize(vN), e = normalize(uCam - vP); if (dot(n, e) < 0.) n = -n;
  float d = dot(n, e), k = max(dot(n, normalize(e + vec3(0., 0., .7))), 0.); vec3 c = uColor;
  if (uLit < 0.) c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, .45) * .55;
  c = c * (.26 + .5 * d + .34 * k) + vec3(.16) * pow(k, 28.); if (uLit > 0.) c = c * 1.12 + vec3(.05, .04, 0.);
  o = vec4(c, uAlpha); }`;
const EYE_FRAG = /* glsl */`
precision highp float; uniform vec3 uColor, uCam, uCenter; uniform float uAlpha; in vec3 vP; in vec3 vN; out vec4 o;
void main() { vec3 n = normalize(vP - uCenter), e = normalize(uCam - vP); float f = n.y, d = max(dot(n, e), 0.);
  vec3 c = mix(uColor, vec3(.33, .2, .11), smoothstep(.885, .895, f)); c = mix(c, vec3(.02), smoothstep(.975, .981, f));
  o = vec4(c * (.45 + .6 * d) + vec3(.35) * pow(max(dot(n, normalize(e + vec3(.2, .1, .4))), 0.), 60.), uAlpha); }`;
// EEG contacts: discs, name tags of a fixed size on the screen, and the glow of the chosen one. uSide 1 = near side only, -1 = far side;
// the chosen contact is always drawn with the near ones, so it shows from any direction.
const DISC_VERT = /* glsl */`
in vec3 iAt, iOut; in float iId, iOn; uniform vec3 uCam; uniform float uSide, uPick; out vec3 vN; out vec3 vP; flat out float vPick, vOn;
void main() { vec3 a = normalize(abs(iOut.z) < .9 ? cross(iOut, vec3(0., 0., 1.)) : cross(iOut, vec3(1., 0., 0.))), b = cross(iOut, a);
  mat3 m = mat3(a, b, iOut); vPick = iId == uPick ? 1. : 0.; vOn = iOn; vP = iAt + m * (position * vec3(vec2(mix(.5, 1., max(iOn, vPick)) + .3 * vPick), 1.)); vN = m * normal;
  gl_Position = (vPick > .5 ? uSide : dot(iOut, uCam - iAt) * uSide) > 0. ? projectionMatrix * viewMatrix * vec4(vP, 1.) : vec4(2., 2., 2., 1.); }`;
const DISC_FRAG = /* glsl */`
precision highp float; uniform vec3 uColor, uCam; uniform float uAlpha; in vec3 vN; in vec3 vP; flat in float vPick, vOn; out vec4 o;
void main() { float d = abs(dot(normalize(vN), normalize(uCam - vP))); vec3 c = mix(mix(vec3(.42, .47, .52), uColor, vOn) * (.45 + .6 * d), vec3(1., .86, .3), vPick); o = vec4(c, max(uAlpha, vPick)); }`;
const TAG_VERT = /* glsl */`
in vec3 iAt, iOut; in float iId, iOn; uniform vec3 uCam; uniform float uSide, uPick; uniform vec2 uView; out vec2 vUv; flat out float vPick;
void main() { vPick = iId == uPick ? 1. : 0.; vec4 p = projectionMatrix * viewMatrix * vec4(iAt + iOut * 5., 1.);
  p.xy += position.xy * vec2(34., 17.) * (1. + .3 * vPick) / uView * 2. * p.w; p.z -= vPick * .002 * p.w;
  vUv = (vec2(mod(iId, 8.), 3. - floor(iId / 8.)) + uv) / vec2(8., 4.);
  gl_Position = max(iOn, vPick) < .5 ? vec4(2., 2., 2., 1.) : (vPick > .5 ? uSide : dot(iOut, uCam - iAt) * uSide) > 0. ? p : vec4(2., 2., 2., 1.); }`;
const TAG_FRAG = /* glsl */`
precision highp float; uniform sampler2D tags; uniform float uAlpha, uSide; in vec2 vUv; flat in float vPick; out vec4 o;
void main() { vec4 t = texture(tags, vUv); vec3 c = mix(mix(vec3(.02, .1, .17), vec3(1.), t.r), mix(vec3(1., .86, .3), vec3(.05), t.r), vPick);
  o = vec4(c, t.a * max(uSide > 0. ? sqrt(uAlpha) : .6 * sqrt(uAlpha), vPick)); if (o.a < .02) discard; }`;
// Intracranial contacts: numbered balls that always face the viewer, and a name at the end of each electrode.
const BALL_VERT = /* glsl */`
in vec3 iAt, iCol; in float iR, iNum, iId, iOn; uniform float uPick, uFront; out vec2 vQ; out vec3 vCol; flat out float vNum, vPick;
void main() { vPick = iId == uPick ? 1. : 0.; vQ = position.xy * 2.; vCol = iCol; vNum = iNum; float rad = mix(iR, max(iR * 1.35, 3.6), vPick);
  vec4 v = viewMatrix * vec4(iAt, 1.); v.xyz += vec3(vQ * rad, iR); gl_Position = iOn > .5 && vPick == uFront ? projectionMatrix * v : vec4(2., 2., 2., 1.); }`;
const BALL_FRAG = /* glsl */`
precision highp float; uniform sampler2D nums; in vec2 vQ; in vec3 vCol; flat in float vNum, vPick; out vec4 o;
void main() { float q = dot(vQ, vQ); if (q > 1.) discard; float z = sqrt(1. - q), f = fwidth(q);
  vec3 c = vCol * (.62 + .42 * z) + vec3(.22) * pow(max(dot(vec3(vQ, z), normalize(vec3(-.4, .6, .8))), 0.), 20.);
  vec2 uv = vQ * .5 + .5; float t = texture(nums, (vec2(mod(vNum - 1., 4.), 3. - floor((vNum - 1.) / 4.)) + clamp(uv, .02, .98)) / 4.).r, dark = step(dot(vCol, vec3(.3, .59, .11)), .4);
  c = mix(c, vec3(dark), t); float ring = smoothstep(.8 - f, .8 + f, q); c = mix(c, mix(vec3(.05), vec3(1., .93, .55), vPick), ring); o = vec4(c, 1.); }`;
const NAME_VERT = /* glsl */`
uniform vec3 uAt; uniform vec2 uView; out vec2 vUv; void main() { vUv = uv; vec4 p = projectionMatrix * viewMatrix * vec4(uAt, 1.); p.xy += position.xy * vec2(50., 19.) / uView * 2. * p.w; gl_Position = p; }`;
const NAME_FRAG = /* glsl */`
precision highp float; uniform sampler2D tag; in vec2 vUv; out vec4 o; void main() { o = texture(tag, vUv); if (o.a < .02) discard; }`;
const GLOW_VERT = /* glsl */`
uniform vec3 uAt; uniform vec2 uView; uniform float uSize; out vec2 vUv;
void main() { vUv = position.xy * 2.; vec4 v = viewMatrix * vec4(uAt, 1.); v.xy += position.xy * uSize; gl_Position = projectionMatrix * v; }`;
const GLOW_FRAG = /* glsl */`
precision highp float; in vec2 vUv; out vec4 o; void main() { float r = length(vUv); float g = pow(max(1. - r, 0.), 2.2); o = vec4(vec3(1., .8, .25) * g * 1.25, g * .5); }`;

// ------------------------------------------------------------------ the viewer
class Viewer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    this.r = new THREE.WebGLRenderer({ canvas, context: gl });
    this.r.autoClear = false;
    this.maps = []; this.regions = new Map(); this.slices = { x: null, y: null, z: null };
    this.cut = true; this.paint = true; this.mirror = false; this.bg = '#0b1827';
    this.az = HOME.az; this.el = HOME.el; this.dist = HOME.dist; this.target = new THREE.Vector3(...HOME.target);
    this.cam = new THREE.PerspectiveCamera(24, 1, 10, 4000); this.cam.up.set(0, 0, 1);
    this.scale = 1; this.moving = false; this.listeners = [];
    const tex3 = (data, dims, fmt) => {
      const t = new THREE.Data3DTexture(data, ...dims); t.format = fmt; t.type = THREE.UnsignedByteType;
      t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
    };
    this.tex3 = tex3;
    this.layers = Object.fromEntries(Object.entries(LAYERS).map(([k, v]) => [k, { id: k, ...v }]));
    this.eeg = { visible: true, tags: true, opacity: 1, color: '#24b3ff', pick: -1, set: null };   // set: the contacts of a chosen montage, or null for all
    this.ecog = { visible: false, tags: true, hidden: new Set(), list: null, all: [], pick: -1 };   // all: every contact, electrode by electrode
    this.headSlices = false;
    this.muscles = { visible: false, opacity: 1, hidden: new Set(), items: null, lit: null };   // lit: the ones near the chosen contact, or null
    this.packA = tex3(new Uint8Array(N * 4), D, THREE.RGBAFormat);
    this.packB = tex3(new Uint8Array(4), [1, 1, 1], THREE.RGBAFormat);
    this.lut = new THREE.DataTexture(new Uint8Array(256 * MAX * 4), 256, MAX); this.lut.minFilter = this.lut.magFilter = THREE.LinearFilter; this.lut.needsUpdate = true;
    this.shared = {
      volA: { value: this.packA }, volB: { value: this.packB }, lut: { value: this.lut }, uN: { value: 0 },
      uThr: { value: new Array(MAX).fill(1) }, uCap: { value: new Array(MAX).fill(2) }, uHi: { value: new Array(MAX).fill(1) }, uOp: { value: new Array(MAX).fill(0) },
      uCut: { value: new THREE.Vector3() }, uCutSign: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() },
    };
    this.rt = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    const mat = (vertexShader, fragmentShader, uniforms, opt = {}) =>
      new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: { ...this.shared, ...uniforms }, ...opt });
    this.mat = mat;
    this.inside = new THREE.Scene(); this.shells = {}; this.front = new THREE.Scene(); this.full = new THREE.Scene();
    this.anat = { value: null }; this.hasAnat = { value: 0 }; this.atlasTex = { value: null }; this.hasAtlas = { value: 0 }; this.regionU = { value: null }; this.headTex = { value: null }; this.hasHead = { value: 0 };
    this.planes = {};
    for (const [a] of AXES) {
      const g = new THREE.PlaneGeometry(1, 1), i = 'xyz'.indexOf(a), P = g.attributes.position;
      const lo = [-96, -134, -72], hi = [98, 98, 106], [u, w] = [0, 1, 2].filter(k => k !== i);
      for (let n = 0; n < 4; n++) { const c = [0, 0, 0]; c[u] = P.getX(n) < 0 ? lo[u] : hi[u]; c[w] = P.getY(n) < 0 ? lo[w] : hi[w]; P.setXYZ(n, ...c); }
      const m = new THREE.Mesh(g, mat(VERT, SLICE_FRAG, { anat: this.anat, uAnat: this.hasAnat, headVol: this.headTex, uHead: this.hasHead, atlas: this.atlasTex, uAtlas: this.hasAtlas, regionColors: this.regionU }, { side: THREE.DoubleSide }));
      m.visible = false; m.frustumCulled = false; this.planes[a] = m; this.inside.add(m);
    }
    this.vol = mat('out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', VOLUME_FRAG, {
      tColor: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture }, uInv: { value: new THREE.Matrix4() },
      uMin: { value: new THREE.Vector3() }, uMax: { value: new THREE.Vector3() }, uStep: { value: 1 }, uDraw: { value: false },
    }, { depthTest: false, depthWrite: false });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.vol); quad.frustumCulled = false; this.full.add(quad);
    this.view = { value: new THREE.Vector2(1, 1) };
    this.regionTex = new THREE.DataTexture(new Uint8Array(64 * 4), 64, 1); this.regionTex.needsUpdate = true; this.solids = []; this.layer = null; this.dots = null;
    this.ray = new THREE.Raycaster();
    new ResizeObserver(() => this.invalidate()).observe(canvas.parentElement);
    canvas.addEventListener('webglcontextrestored', () => this.invalidate());
  }

  /** The brain, skull or scalp surface. */
  setShell(id, g) {
    const u = { tDepth: { value: this.rt.depthTexture }, uAlpha: { value: 1 }, uPaint: { value: false }, uRegion: { value: false }, uTint: { value: new THREE.Vector3() } };
    const pre = this.mat(VERT, SHELL_FRAG, u, { colorWrite: false }), col = this.mat(VERT, SHELL_FRAG, u, { transparent: true, depthWrite: false });
    const a = new THREE.Mesh(g, pre), b = new THREE.Mesh(g, col), scene = new THREE.Scene(); a.renderOrder = 0; b.renderOrder = 1; scene.add(a, b);
    this.shells[id] = { scene, mesh: b, u }; this.invalidate();
  }
  setEyes(list) {
    this.eyeMats = list.map(([x, y, z, r]) => {
      const u = { uColor: { value: new THREE.Vector3() }, uAlpha: { value: 1 }, uCenter: { value: new THREE.Vector3(x, y, z) } }, m = this.mat(VERT, EYE_FRAG, u);
      const e = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28), m); e.position.set(x, y, z); e.updateMatrixWorld(); e.renderOrder = 3000; this.inside.add(e); m.userData.mesh = e; return m;
    });
  }
  /** The muscles, left and right, and the lower jaw that the chewing muscles pull on. */
  setMuscles(b) {
    if (this.muscles.items) return;
    const add = (q, i, color) => {
      const g = meshGeometry(b.subarray(q.at, q.at + q.v * 6 + q.t * 12), q.v, q.t); g.translate(0, 0, -index.lift); g.computeBoundingSphere();
      const u = { uColor: { value: new THREE.Vector3(...rgb(color).map(v => v / 255)) }, uAlpha: { value: 1 }, uLit: { value: 0 } }, m = this.mat(VERT, MUSCLE_FRAG, u, { side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(g, m); mesh.visible = false; this.inside.add(mesh); return { i, u, m, mesh, c: g.boundingSphere.center };
    };
    this.muscles.items = [...index.muscles.flatMap((x, i) => x.parts.map(q => add(q, i, x.color))), add(index.jaw, -1, '#d8ccb0')]; this.styleMuscles();
  }
  styleMuscles() {
    const M = this.muscles, glass = M.opacity < 0.995;
    for (const e of M.items || []) {
      e.mesh.visible = M.visible && M.opacity > 0.005 && (e.i >= 0 ? !M.hidden.has(e.i) : !M.hidden.has(0) || !M.hidden.has(1)); // the jaw comes with temporalis and masseter
      e.u.uAlpha.value = M.opacity; e.u.uLit.value = !M.lit || e.i < 0 ? 0 : M.lit.has(e.i) ? 1 : -1;
      if (e.m.transparent !== glass) { e.m.transparent = glass; e.m.depthWrite = !glass; e.m.needsUpdate = true; }
    }
    this.invalidate();
  }
  setContacts(list) {
    this.contacts = list.map((c, i) => ({ ...c, i, p: new THREE.Vector3(...c.at), n: new THREE.Vector3(...c.out), b: new THREE.Vector3(...c.brain) }));
    this.eegOn = new THREE.InstancedBufferAttribute(new Float32Array(list.length).fill(1), 1);
    const inst = g => { const o = new THREE.InstancedBufferGeometry(); o.index = g.index; for (const k in g.attributes) o.setAttribute(k, g.attributes[k]);
      o.setAttribute('iAt', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(c => c.at)), 3)); o.setAttribute('iOut', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(c => c.out)), 3));
      o.setAttribute('iId', new THREE.InstancedBufferAttribute(new Float32Array(list.map((c, i) => i)), 1)); o.setAttribute('iOn', this.eegOn); o.instanceCount = list.length; return o; };
    const disc = new THREE.CylinderGeometry(5.6, 6.4, 4, 28); disc.rotateX(Math.PI / 2); disc.translate(0, 0, 1.6);
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1024; c.height = 256; g.textAlign = 'center'; g.textBaseline = 'middle';
    list.forEach((e, i) => { // red channel = letters, alpha = tag
      const x = i % 8 * 128, y = Math.floor(i / 8) * 64; g.fillStyle = '#000'; g.beginPath(); g.roundRect(x + 5, y + 4, 118, 56, 20); g.fill();
      g.fillStyle = '#f00'; g.font = `700 ${e.name.length > 3 ? 40 : 44}px system-ui, -apple-system, "Segoe UI", Arial, sans-serif`; g.fillText(e.name, x + 64, y + 34); });
    const tags = new THREE.CanvasTexture(c); tags.generateMipmaps = true; tags.minFilter = THREE.LinearMipmapLinearFilter; tags.premultiplyAlpha = false;
    const U = this.eegU = { uColor: { value: new THREE.Vector3() }, uAlpha: { value: 1 }, uPick: { value: -1 }, uView: this.view, tags: { value: tags } };
    this.eegMesh = [1, -1].map(side => {
      const d = new THREE.Mesh(inst(disc), this.mat(DISC_VERT, DISC_FRAG, { ...U, uSide: { value: side } }, { transparent: true }));
      const t = new THREE.Mesh(inst(new THREE.PlaneGeometry(1, 1)), this.mat(TAG_VERT, TAG_FRAG, { ...U, uSide: { value: side } }, { transparent: true, depthWrite: false, depthTest: side < 0 }));
      d.frustumCulled = t.frustumCulled = false; d.renderOrder = side > 0 ? 10 : 3001; t.renderOrder = side > 0 ? 11 : 3002; (side > 0 ? this.front : this.inside).add(d, t); return [d, t];
    });
    const glow = size => { const u = { uAt: { value: new THREE.Vector3() }, uSize: { value: size }, uView: this.view };
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat(GLOW_VERT, GLOW_FRAG, u, { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
      m.frustumCulled = false; m.visible = false; this.front.add(m); return { m, u }; };
    this.glow = [glow(52), glow(20)]; this.glow[0].m.renderOrder = 5; this.glow[1].m.renderOrder = 6;
    this.stem = new THREE.Mesh(new THREE.CylinderGeometry(.7, .7, 1, 10), this.mat(VERT, 'precision highp float; in vec3 vP; out vec4 o; void main() { o = vec4(1., .86, .3, .85); }', {}, { transparent: true, depthTest: false, depthWrite: false }));
    this.stem.visible = false; this.stem.renderOrder = 7; this.stem.frustumCulled = false; this.front.add(this.stem);
  }
  setEcog(list) {
    const S = this.ecog; if (S.list) return; S.list = list; const col = h => rgb(h).map(v => v / 255);
    list.forEach((e, n) => e.contacts.forEach((c, k) => { const strip = e.kind === 'strip', p = new THREE.Vector3(...c.at), o = new THREE.Vector3(...c.out); S.all.push({ ...c, e: n, k, i: S.all.length, id: e.id + (k + 1), p, r: strip ? 3.3 : 2, q: strip ? p.clone().addScaledVector(o, 1.2) : p }); }));
    const quad = new THREE.PlaneGeometry(1, 1), f = (n, get) => new THREE.InstancedBufferAttribute(new Float32Array(S.all.flatMap(get)), n), g = new THREE.InstancedBufferGeometry();
    g.index = quad.index; for (const k in quad.attributes) g.setAttribute(k, quad.attributes[k]); g.instanceCount = S.all.length;
    g.setAttribute('iAt', f(3, c => c.q.toArray())); g.setAttribute('iCol', f(3, c => col(list[c.e].color))); g.setAttribute('iR', f(1, c => c.r)); g.setAttribute('iNum', f(1, c => c.k + 1)); g.setAttribute('iId', f(1, c => c.i));
    S.on = f(1, () => 1); g.setAttribute('iOn', S.on);
    const cv = document.createElement('canvas'), x = cv.getContext('2d'); cv.width = cv.height = 512; x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512); x.fillStyle = '#f00'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 76px system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
    for (let n = 0; n < 16; n++) x.fillText(n + 1, n % 4 * 128 + 64, Math.floor(n / 4) * 128 + 68);
    const nums = new THREE.CanvasTexture(cv); nums.minFilter = THREE.LinearMipmapLinearFilter; nums.anisotropy = 4; S.u = { uPick: { value: -1 }, nums: { value: nums } };
    S.balls = [0, 1].map(front => { const m = new THREE.Mesh(g, this.mat(BALL_VERT, BALL_FRAG, { ...S.u, uFront: { value: front } }, front ? { depthTest: false, transparent: true } : {})); m.frustumCulled = false; m.renderOrder = front ? 9 : 0; (front ? this.front : this.inside).add(m); return m; });
    S.parts = list.map((e, n) => { // the wire or strip the contacts sit on, and the name at its far end
      const c = S.all.filter(c => c.e === n), P = c.map(c => c.p), last = P[P.length - 1], end = last.clone().sub(P[P.length - 2]).normalize(), path = e.kind === 'depth' ? [P[0], last.clone().addScaledVector(end, 7)] : P;
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 40, e.kind === 'depth' ? 0.55 : 0.8, 8), this.mat(VERT, REGION_FRAG, { uColor: { value: new THREE.Vector3(...col(e.color)).multiplyScalar(0.75) }, uAlpha: { value: 1 } })); this.inside.add(tube);
      const t = document.createElement('canvas'), y = t.getContext('2d'); t.width = 200; t.height = 76; y.fillStyle = '#06111c'; y.beginPath(); y.roundRect(3, 3, 194, 70, 26); y.fill(); y.lineWidth = 6; y.strokeStyle = e.color; y.stroke(); y.fillStyle = '#fff'; y.font = '700 46px system-ui, -apple-system, "Segoe UI", Arial, sans-serif'; y.textAlign = 'center'; y.textBaseline = 'middle'; y.fillText(e.id, 100, 41);
      const tag = new THREE.CanvasTexture(t); tag.minFilter = THREE.LinearMipmapLinearFilter; tag.premultiplyAlpha = false;
      const at = e.kind === 'depth' ? /^RA|FD$/.test(e.id) ? P[0].clone().addScaledVector(end, e.id === 'RPFD' ? -19 : -9) : last.clone().addScaledVector(end, 12) : P[0].clone().add(P[0].clone().sub(P[1]).normalize().multiplyScalar(9)).add(new THREE.Vector3(...c[0].out).multiplyScalar(4));
      const name = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat(NAME_VERT, NAME_FRAG, { uAt: { value: at }, uView: this.view, tag: { value: tag } }, { transparent: true, depthTest: false, depthWrite: false })); name.frustumCulled = false; name.renderOrder = 12; this.front.add(name);
      return { tube, name };
    });
    S.glow = [40, 17].map((size, n) => { const u = { uAt: { value: new THREE.Vector3() }, uSize: { value: size }, uView: this.view }, m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat(GLOW_VERT, GLOW_FRAG, u, { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); m.frustumCulled = false; m.renderOrder = 8; this.front.add(m); return { m, u }; });
    this.styleEcog();
  }
  styleEcog() {
    const S = this.ecog; if (!S.list) return; const on = n => S.visible && !S.hidden.has(n), c = S.all[S.pick], lit = !!c && on(c.e);
    S.all.forEach(c => { S.on.array[c.i] = on(c.e) ? 1 : 0; }); S.on.needsUpdate = true; S.u.uPick.value = S.pick; S.balls.forEach(m => { m.visible = S.visible; });
    S.parts.forEach((p, n) => { p.tube.visible = on(n); p.name.visible = on(n) && S.tags; }); S.glow.forEach(g => { g.m.visible = lit; if (lit) g.u.uAt.value.copy(c.q); }); this.invalidate();
  }
  /** The intracranial contact under a point of the picture, or -1. */
  ecogAt(x, y) {
    const S = this.ecog; if (!S.visible || !S.list) return -1; const k = this.h / (2 * Math.tan(this.cam.fov * Math.PI / 360)); let best = -1, z = 1e9;
    for (const c of S.all) { if (S.hidden.has(c.e)) continue; const [a, b] = this.project(c.q), far = this.cam.position.distanceTo(c.q), rad = Math.max(c.r * k / far, 5) + 1; if (Math.hypot(a - x, b - y) < rad && far < z) { z = far; best = c.i; } }
    return best;
  }
  /** Show a montage: the contacts left out become small gray discs. null = all contacts. */
  montage(set) { this.eeg.set = set; this.contacts.forEach((c, i) => { this.eegOn.array[i] = !set || set.has(i) ? 1 : 0; }); this.eegOn.needsUpdate = true; this.invalidate(); }
  /** Make one contact glow (-1 = none), with a line to the nearest point of the brain. */
  choose(i) {
    this.eeg.pick = i; const c = this.contacts[i];
    if (c) {
      this.glow[0].u.uAt.value.copy(c.p); this.glow[1].u.uAt.value.copy(c.b);
      this.stem.position.copy(c.p).add(c.b).multiplyScalar(.5); this.stem.scale.set(1, c.p.distanceTo(c.b), 1);
      this.stem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.p.clone().sub(c.b).normalize()); this.stem.updateMatrixWorld();
    }
    this.invalidate();
  }

  /** Put the visible maps into the two textures. Called when maps are added, removed, hidden or shown. */
  repack() {
    const on = this.maps.filter(m => m.visible), n = N;
    this.active = on;
    // A map shown below 0 takes two channels: its values above 0, and those below 0 as sizes.
    const ch = this.channels = on.flatMap(m => isTwo(m) ? [{ m, d: m.data, max: m.max, s: 1 }, { m, d: m.neg, max: -m.low, s: -1 }] : [{ m, d: m.data, max: m.max, s: 0 }]);
    if (ch.length > 4 && this.packB.image.data.length === 4) {
      this.packB.dispose(); this.packB = this.tex3(new Uint8Array(n * 4), D, THREE.RGBAFormat); this.shared.volB.value = this.packB;
    }
    [this.packA, this.packB].forEach((t, s) => {
      const d = t.image.data; if (d.length === 4) return;
      for (let c = 0; c < 4; c++) { const v = ch[s * 4 + c]?.d; for (let i = 0, j = c; i < n; i++, j += 4) d[j] = v ? v[i] : 0; }
      t.needsUpdate = true;
    });
    this.restyle();
  }

  /** Thresholds, opacity and colormaps. */
  restyle() {
    const S = this.shared, on = this.channels || [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    S.uN.value = on.length;
    on.forEach(({ m, d, max, s }, k) => {
      const from = m.thr < 0 ? m.near : m.thr, thr = Math.max(from / max, 0.004); S.uThr.value[k] = thr; S.uHi.value[k] = Math.max(m.hi / max, thr + 1e-3); S.uOp.value[k] = m.opacity;
      S.uCap.value[k] = s < 0 && m.thr > m.low + m.step / 2 ? -m.thr / max : 2;
      for (let i = 0; i < 256; i++) { const u = i / 255, c = colorAt(m.cmap, s ? 0.5 + s * (from + u * (m.hi - from)) / m.hi / 2 : u), j = (k * 256 + i) * 4; this.lut.image.data.set([c[0], c[1], c[2], 255], j); }
      const B = (m.boxes ||= {})[s < 0 ? 'low' : 'high'] ||= {}; if (B.at !== from) { B.box = extent(d, from / max * 255); B.at = from; }
      for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], B.box[0][a]); hi[a] = Math.max(hi[a], B.box[1][a]); }
    });
    this.lut.needsUpdate = true;
    this.vol.uniforms.uMin.value.set(...lo); this.vol.uniforms.uMax.value.set(...hi);
    this.hasVolume = on.length > 0 && hi[0] > lo[0];
    this.invalidate();
  }

  addRegion(r, g) {
    const u = { uColor: { value: new THREE.Vector3() }, uAlpha: { value: 1 } };
    const m = this.mat(VERT, REGION_FRAG, u, {});
    const left = new THREE.Mesh(g, m), right = new THREE.Mesh(g, m); right.scale.x = -1; right.updateMatrixWorld();
    this.inside.add(left, right);
    this.regions.set(r.id, { r, u, m, left, right }); this.styleRegion(r);
  }
  styleRegion(r) {
    const e = this.regions.get(r.id); if (!e) return;
    e.u.uColor.value.set(...rgb(r.color).map(v => v / 255)); e.u.uAlpha.value = r.opacity;
    const glass = r.opacity < 0.995;
    if (e.m.transparent !== glass) { e.m.transparent = glass; e.m.depthWrite = !glass; e.m.needsUpdate = true; }
    e.left.visible = r.visible; e.right.visible = r.visible && this.mirror && !r.midline;
    this.invalidate();
  }
  // ---- the region map
  /** Solids of the course regions, one or two parts each; kept once loaded. */
  addSolids(file, b) {
    layers.regions.forEach((g, i) => { if (g.file !== file) return; for (const p of g.parts) {
      const u = { uColor: { value: new THREE.Vector3() }, uAlpha: { value: 1 } }, m = this.mat(VERT, REGION_FRAG, u, {});
      const mesh = new THREE.Mesh(meshGeometry(b.subarray(p.at, p.at + p.v * 6 + p.t * 12), p.v, p.t), m); mesh.visible = false; this.inside.add(mesh); this.solids.push({ i, file, mesh, u, m, c: p.c });
    } });
  }
  setSamples(xyz) {
    const n = xyz.length / 3, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(xyz, 3)); g.setAttribute('paint', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
    this.dots = new THREE.Points(g, this.mat(DOT_VERT, DOT_FRAG, { uSize: { value: 1 } }, {})); this.dots.frustumCulled = false; this.dots.visible = false; this.inside.add(this.dots);
  }
  /** Color of one value: [r, g, b, a] from 0 to 1, or null where the map has nothing to show. */
  shade(v, L = this.layer) {
    if (v === null || v === undefined || v < L.from || L.signed && Math.abs(v) < L.thr) return null;
    return colorAt(L.cmap, L.signed ? 0.5 + v / L.hi / 2 : (v - L.lo) / (L.hi - L.lo)).map(c => c / 255);
  }
  styleLayer() {
    const L = this.layer && this.layer.visible ? this.layer : null, surf = this.shells.brain, tab = this.regionTex.image.data; tab.fill(0);
    const col = L ? L.values.map((v, i) => i === L.seed ? rgb(SEED_COLOR).map(c => c / 255) : this.shade(v)) : [];
    if (L) col.forEach((c, i) => { if (c) tab.set([c[0] * 255, c[1] * 255, c[2] * 255, L.opacity * 255], (i + 1) * 4); });
    this.regionTex.needsUpdate = true; this.regionU.value = this.regionTex; this.hasAtlas.value = L && this.atlasData ? 1 : 0;
    this.painted = false;
    if (surf && this.surfaceIds) {
      const g = surf.mesh.geometry, n = this.surfaceIds.length; if (!g.attributes.paint) g.setAttribute('paint', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
      if (L && L.style === 'surface') {
        const p = g.attributes.paint.array, a = L.opacity;
        for (let i = 0, j = 0; i < n; i++, j += 4) { const c = this.surfaceIds[i] && col[this.surfaceIds[i] - 1]; if (c) { p[j] = c[0] * a; p[j + 1] = c[1] * a; p[j + 2] = c[2] * a; p[j + 3] = a; } else p[j] = p[j + 1] = p[j + 2] = p[j + 3] = 0; }
        g.attributes.paint.needsUpdate = true; this.painted = true;
      }
    }
    for (const e of this.solids) {
      const c = L && L.style !== 'samples' && (L.style === 'solid' || e.file === 'deep') ? col[e.i] : null; e.mesh.visible = !!c; if (!c) continue;
      e.u.uColor.value.set(...c); e.u.uAlpha.value = L.opacity; const glass = L.opacity < 0.995; if (e.m.transparent !== glass) { e.m.transparent = glass; e.m.depthWrite = !glass; e.m.needsUpdate = true; }
    }
    if (this.dots) {
      this.dots.visible = !!(L && L.style === 'samples' && L.samples);
      if (this.dots.visible) { const p = this.dots.geometry.attributes.paint.array, m = this.dots.material; L.samples.forEach((v, i) => { const c = this.shade(v); c ? p.set([...c, L.opacity], i * 4) : p.fill(0, i * 4, i * 4 + 4); }); this.dots.geometry.attributes.paint.needsUpdate = true; const glass = L.opacity < 0.995; if (m.transparent !== glass) { m.transparent = glass; m.depthWrite = !glass; m.needsUpdate = true; } }
    }
    this.invalidate();
  }
  async needAtlas() { if (this.atlasData) return; const b = await once('atlas.vol.gz'); if (this.atlasData) return; this.atlasData = b; const t = this.tex3(b, [157, 189, 158], THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; this.atlasTex.value = t; this.styleLayer(); }
  /** Course region (0-59) at a point, or the nearest within 5 mm; -1 = none. */
  regionAt(p) {
    if (!this.atlasData) return -1; let best = -1, d = 26; const c = [p.x + 78, p.y + 112, p.z + 72].map(Math.round);
    for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) for (let e = -5; e <= 5; e++) { const q = a * a + b * b + e * e; if (q >= d) continue; const i = c[0] + a, j = c[1] + b, k = c[2] + e; if (i < 0 || j < 0 || k < 0 || i > 156 || j > 188 || k > 157) continue; const l = this.atlasData[(k * 189 + j) * 157 + i]; if (l) { best = l - 1; d = q; } }
    return best;
  }
  removeRegion(id) { const e = this.regions.get(id); if (e) { this.inside.remove(e.left, e.right); e.m.dispose(); this.regions.delete(id); this.invalidate(); } }

  place() {
    const a = this.az * Math.PI / 180, e = this.el * Math.PI / 180;
    this.cam.position.set(Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)).multiplyScalar(this.dist).add(this.target);
    this.cam.lookAt(this.target); this.cam.updateMatrixWorld();
    this.shared.uCam.value.copy(this.cam.position);
    const s = [0, 0, 0], c = [0, 0, 0];
    AXES.forEach(([k], i) => { if (this.slices[k] !== null) { c[i] = this.slices[k]; if (this.cut) s[i] = Math.sign(this.cam.position.getComponent(i) - c[i]) || 1; } });
    this.shared.uCut.value.set(...c); this.shared.uCutSign.value.set(...s);
  }

  /** Something is moving: draw lightly now, sharply once it stops. */
  move() { this.moving = true; clearTimeout(this.rest); this.rest = setTimeout(() => { this.moving = false; this.last = 0; this.invalidate(); }, 180); this.invalidate(); }
  invalidate() { if (!this.queued) { this.queued = true; requestAnimationFrame(t => { this.queued = false; this.tune(t); this.draw(); }); } }
  tune(t) { // keep dragging smooth on slower computers by drawing fewer pixels
    if (this.moving && this.last) { const d = t - this.last; if (d < 400) { this.pace = this.pace ? this.pace * 0.7 + d * 0.3 : d; this.scale = clamp(this.scale * (this.pace > 34 ? 0.88 : this.pace < 21 ? 1.05 : 1), 0.4, 1); } }
    this.last = this.moving ? t : 0;
  }

  draw(still = 0) {
    const box = this.canvas.parentElement.getBoundingClientRect(), w = Math.max(2, Math.round(box.width)), h = Math.max(2, Math.round(box.height));
    const dpr = window.devicePixelRatio || 1;
    const px = still || (this.moving ? Math.min(dpr, 1.25) * this.scale : this.scale < 0.55 ? Math.max(1, Math.min(dpr, 1.25)) : clamp(dpr * 1.35, 1.35, 2));
    if (this.w !== w || this.h !== h || this.px !== px) {
      this.w = w; this.h = h; this.px = px;
      this.r.setPixelRatio(px); this.r.setSize(w, h, false);
      this.rt.setSize(this.canvas.width, this.canvas.height);
    }
    this.cam.aspect = w / h; this.cam.fov = w / h < 1.1 ? 2 * Math.atan(Math.tan(12 * Math.PI / 180) * 1.1 / (w / h)) * 180 / Math.PI : 24;
    this.cam.updateProjectionMatrix(); this.place();
    for (const [k] of AXES) { const i = 'xyz'.indexOf(k), p = this.planes[k]; p.visible = this.slices[k] !== null; if (p.visible) { p.position.setComponent(i, this.slices[k]); p.updateMatrixWorld(); } }
    for (const e of this.solids) if (e.mesh.visible) e.mesh.renderOrder = 2000 - Math.hypot(this.cam.position.x - e.c[0], this.cam.position.y - e.c[1], this.cam.position.z - e.c[2]);
    for (const e of this.muscles.items || []) if (e.mesh.visible) e.mesh.renderOrder = 2000 - e.c.distanceTo(this.cam.position);
    for (const { r, left, right } of this.regions.values()) { // see-through regions: farthest first
      const [x, y, z] = r.center, c = this.cam.position, far = x => 2000 - Math.hypot(c.x - x, c.y - y, c.z - z);
      left.renderOrder = far(x); right.renderOrder = far(-x);
    }
    this.view.value.set(w, h);
    for (const m of this.eyeMats || []) {
      const a = this.op('eyes'); m.uniforms.uAlpha.value = a; m.uniforms.uColor.value.set(...rgb(this.layers.eyes.color).map(v => v / 255)); m.userData.mesh.visible = a > 0.005;
      if (m.transparent !== a < 0.995) { m.transparent = a < 0.995; m.depthWrite = !m.transparent; m.needsUpdate = true; }
    }
    if (this.contacts) {
      const e = this.eeg, on = e.visible && e.pick >= 0, hide = this.op('scalp') > 0.9 && !this.anyCut();
      this.eegU.uAlpha.value = e.opacity; this.eegU.uPick.value = e.pick; this.eegU.uColor.value.set(...rgb(e.color).map(v => v / 255));
      this.eegMesh.forEach(([d, t], far) => { d.visible = e.visible && !(far && hide); t.visible = d.visible && e.tags; d.material.depthWrite = e.opacity > 0.995; });
      this.glow.forEach(g => { g.m.visible = on; }); this.stem.visible = on;
    }
    this.hasHead.value = this.headData && this.headSlices ? 1 : 0;
    this.r.setRenderTarget(this.rt); this.r.setClearColor(this.bg, 1); this.r.clear(); this.r.render(this.inside, this.cam);
    this.r.setRenderTarget(null); this.r.clear();
    const u = this.vol.uniforms;
    u.uInv.value.copy(this.cam.projectionMatrix).invert().premultiply(this.cam.matrixWorld);
    u.uStep.value = this.moving ? 2.2 : 1; u.uDraw.value = this.hasVolume && (this.op('brain') < 0.995 && this.op('scalp') < 0.995 || this.anyCut());
    if (this.dots) this.dots.material.uniforms.uSize.value = this.canvas.height / Math.tan(this.cam.fov * Math.PI / 360) * 1.7;
    this.r.render(this.full, this.cam);
    for (const id of ['brain', 'skull', 'scalp']) {
      const s = this.shells[id], a = this.op(id); if (!s || (a < 0.005 && !(id === 'brain' && this.painted))) continue;
      s.u.uAlpha.value = a; s.u.uTint.value.set(...rgb(this.layers[id].color).map(v => v / 255)); s.u.uPaint.value = id === 'brain' && this.paint; s.u.uRegion.value = id === 'brain' && this.painted === true;
      this.r.render(s.scene, this.cam);
      if (a < 0.995) this.r.clearDepth(); // a see-through layer hides nothing outside it
    }
    if (this.contacts && (this.eeg.visible || this.ecog.visible)) { this.r.clearDepth(); this.r.render(this.front, this.cam); }
    this.listeners.forEach(f => f());
  }
  op(id) { const l = this.layers[id]; return l.visible ? l.opacity : 0; }
  anyCut() { return this.cut && AXES.some(([k]) => this.slices[k] !== null); }
  cutAway(p) { if (!this.anyCut()) return false; const c = this.shared.uCut.value, s = this.shared.uCutSign.value; return [0, 1, 2].every(i => s.getComponent(i) === 0 || (p.getComponent(i) - c.getComponent(i)) * s.getComponent(i) > 0.02); }

  /** What is under a point of the picture (x, y from -1 to 1): the first thing a viewer would say they see there. */
  pick(x, y) {
    this.place(); this.ray.setFromCamera(new THREE.Vector2(x, y), this.cam);
    const { origin: o, direction: d } = this.ray.ray, hits = [], at = t => o.clone().addScaledVector(d, t);
    for (const e of this.regions.values()) for (const m of [e.left, e.right]) if (m.visible && e.r.opacity > 0.05) { const h = this.ray.intersectObject(m)[0]; if (h) hits.push({ t: h.distance, p: h.point, kind: 'region' }); }
    for (const m of this.eyeMats || []) if (m.userData.mesh.visible && this.op('eyes') > 0.3) { const h = this.ray.intersectObject(m.userData.mesh)[0]; if (h) hits.push({ t: h.distance, p: h.point, kind: 'eye' }); }
    for (const e of this.solids) if (e.mesh.visible && this.layer.opacity > 0.05) { const h = this.ray.intersectObject(e.mesh)[0]; if (h) hits.push({ t: h.distance, p: h.point, kind: 'solid', region: e.i }); }
    for (const e of this.muscles.items || []) if (e.mesh.visible && this.muscles.opacity > 0.05) { const h = this.ray.intersectObject(e.mesh).find(h => !this.cutAway(h.point)); if (h) hits.push({ t: h.distance, p: h.point, kind: 'muscle', muscle: e.i }); }
    AXES.forEach(([k], i) => {
      if (this.slices[k] === null || !this.anatData) return;
      const t = (this.slices[k] - o.getComponent(i)) / d.getComponent(i), p = at(t);
      if (t > 0 && this.anatAt(p) > 14) hits.push({ t, p, kind: 'slice' });
    });
    for (const id of ['brain', 'skull', 'scalp']) {
      const s = this.shells[id]; if (!s || this.op(id) < (id === 'brain' ? this.painted ? 0 : 0.05 : 0.7)) continue; // look through a thin skull or scalp
      const h = this.ray.intersectObject(s.mesh).find(h => !this.cutAway(h.point));
      if (h) { const i = id === 'brain' && this.painted ? this.surfaceIds[h.face.a] - 1 : -1; hits.push({ t: h.distance, p: h.point, n: h.face.normal, kind: id === 'brain' ? 'surface' : id, region: i, paint: i >= 0 && this.regionTex.image.data[(i + 1) * 4 + 3] > 0 }); }
    }
    if (this.hasVolume) {
      const near = Math.min(...hits.filter(h => h.kind !== 'surface').map(h => h.t), 1e9);
      const b = new THREE.Box3(this.vol.uniforms.uMin.value, this.vol.uniforms.uMax.value), s = this.ray.ray.intersectBox(b, new THREE.Vector3());
      if (s) {
        let top = null, m = null;
        for (let t = b.containsPoint(o) ? 0 : s.distanceTo(o); t < near; t += 0.5) {
          const p = at(t); if (!b.containsPoint(p.clone().clamp(b.min, b.max)) || p.distanceTo(p.clone().clamp(b.min, b.max)) > 1) break;
          const out = this.cutAway(p);
          m ||= !out && this.active.find(a => a.opacity > 0.05 && showsZ(a, a.z(p)));
          if (m) { const z = out ? 0 : m.z(p); if (out || !showsZ(m, z)) break; if (!top || Math.abs(z) > Math.abs(top.z)) top = { t: top ? top.t : t, z, p, kind: 'activity' }; }
        }
        if (top) hits.push(top);
      }
    }
    hits.sort((a, b) => a.t - b.t);
    const solid = hits[0];
    if (solid && solid.kind === 'surface' && !solid.paint && this.op('brain') < 0.7) return hits[1] || solid; // look through the glass
    return solid || null;
  }
  anatAt(p) { const i = Math.round(p.x + 78), j = Math.round(p.y + 112), k = Math.round(p.z + 72); return i < 0 || j < 0 || k < 0 || i > 156 || j > 188 || k > 157 ? 0 : this.anatData[(k * 189 + j) * 157 + i]; }
  async needAnatomy() {
    if (this.anatData) return;
    const b = await once('anatomy.vol.gz');
    if (this.anatData) return;
    const d = new Uint8Array(b.length); // stored as differences along x
    for (let s = 0; s < b.length; s += 157) for (let i = 0, v = 0; i < 157; i++) { v = (v + b[s + i]) & 255; d[s + i] = v; }
    this.anatData = d; this.anat.value = this.tex3(d, [157, 189, 158], THREE.RedFormat); this.hasAnat.value = 1; this.invalidate();
  }
  async needHead() {
    if (this.headData) return;
    const b = await once('head.vol.gz'), [w, h, n] = index.head.dims, d = new Uint8Array(b.length);
    for (let s = 0; s < b.length; s += w) for (let i = 0, v = 0; i < w; i++) { v = (v + b[s + i]) & 255; d[s + i] = v; }
    this.headData = d; this.headTex.value = this.tex3(d, [w, h, n], THREE.RedFormat); this.invalidate();
  }
  /** The contact under a point of the picture (CSS pixels), if any: the nearest disc or tag. */
  contactAt(x, y) {
    if (!this.contacts || !this.eeg.visible) return -1;
    const far = this.op('scalp') < 0.7 || this.anyCut(); let best = -1, d = 1e9;
    for (const c of this.contacts) {
      const near = c.n.dot(this.cam.position.clone().sub(c.p)) > 0; if (!near && !far) continue;
      const [a, b] = this.project(c.p.clone().addScaledVector(c.n, 4)), dx = Math.abs(a - x), dy = Math.abs(b - y);
      const e = Math.hypot(dx, dy) + (near ? 0 : 6); if (dx < 18 && dy < 14 && e < d) { d = e; best = c.i; }
    }
    return best;
  }
  /** The tissue sample under a point of the picture, or -1. */
  dotAt(x, y) {
    if (!this.dots || !this.dots.visible) return -1; const p = this.dots.geometry.attributes.position.array, a = this.dots.geometry.attributes.paint.array, v = new THREE.Vector3(); let best = -1, z = 9;
    for (let i = 0; i < p.length / 3; i++) { if (!a[i * 4 + 3]) continue; v.fromArray(p, i * 3); if (this.cutAway(v)) continue; const [b, c] = this.project(v); if (Math.hypot(b - x, c - y) > 6) continue; const d = v.project(this.cam).z; if (d < z) { z = d; best = i; } }
    return best;
  }
  project(p) { const v = p.clone().project(this.cam); return [(v.x + 1) / 2 * this.w, (1 - v.y) / 2 * this.h]; }
}

/** Box (mm) around the voxels at or above a level. */
function extent(d, level) {
  let x0 = 99, x1 = -1, y0 = 99, y1 = -1, z0 = 99, z1 = -1, n = 0;
  for (let z = 0; z < D[2]; z++) for (let y = 0; y < D[1]; y++) for (let x = 0; x < D[0]; x++, n++) if (d[n] >= level) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  return x1 < 0 ? [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]] : [[x0 * 2 - 80, y0 * 2 - 114, Math.max(z0 * 2 - 74, -73)], [x1 * 2 - 76, y1 * 2 - 110, z1 * 2 - 70]];
}
/** z of a map at a point, between voxels. */
function sample(d, max, p) {
  const x = (p.x + 78) / 2, y = (p.y + 112) / 2, z = (p.z + 72) / 2, i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  let s = 0;
  for (let c = 0; c < 8; c++) {
    const a = clamp(i + (c & 1), 0, 78), b = clamp(j + (c >> 1 & 1), 0, 94), e = clamp(k + (c >> 2), 0, 78);
    s += d[(e * 95 + b) * 79 + a] * (c & 1 ? x - i : 1 - x + i) * (c >> 1 & 1 ? y - j : 1 - y + j) * (c >> 2 ? z - k : 1 - z + k);
  }
  return s / 255 * max;
}

/** Is this map shown below 0 as well? */
const isTwo = m => m.thr < 0 && !!m.neg;
const showsZ = (m, z) => z >= m.thr && (m.thr >= 0 || Math.abs(z) >= Math.max(m.near, 0.02));
/** Color of a value of a voxel map. With values below 0, the middle of the scale is 0, as on the 2D maps. */
const colorZ = (m, z) => colorAt(m.cmap, isTwo(m) ? 0.5 + z / m.hi / 2 : (z - m.thr) / (m.hi - m.thr));

// ------------------------------------------------------------------ the page
let view, labels = null, marker = null;
const fmt = n => String(n).replace('-', '−');
const mm = p => ['x', 'y', 'z'].map(k => `${k} ${fmt(Math.round(p[k]))}`).join(', ');
const status = (t, bad) => { const s = $('b3-status'); s.textContent = t; s.classList.toggle('error', !!bad); };
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const failed = e => { console.warn(e); status('That file could not be loaded. Check your connection and try again.', true); };

const voxelMaps = () => [...index.fmri.maps, ...layers.fmri].sort((a, b) => a.name.localeCompare(b.name));
/** PET maps are kept at 3 mm: bring one onto the 2 mm grid, inside the brain. */
function fromPet(b, mask) {
  const [w, h, n] = layers.petGrid, d = new Uint8Array(b.length), out = new Uint8Array(N);
  for (let s = 0; s < b.length; s += w) for (let i = 0, v = 0; i < w; i++) { v = (v + b[s + i]) & 255; d[s + i] = v; }
  for (let k = 0, m = 0; k < D[2]; k++) { const z = Math.min(k * 2 / 3, n - 1.001), k0 = z | 0, fz = z - k0;
    for (let j = 0; j < D[1]; j++) { const y = Math.min(j * 2 / 3, h - 1.001), j0 = y | 0, fy = y - j0;
      for (let i = 0; i < D[0]; i++, m++) { if (!(mask[m >> 3] & (128 >> (m & 7)))) continue;
        const x = Math.min(i * 2 / 3, w - 1.001), i0 = x | 0, fx = x - i0, q = (k0 * h + j0) * w + i0, l = o => d[q + o] * (1 - fx) + d[q + o + 1] * fx;
        out[m] = 2 * ((l(0) * (1 - fy) + l(w) * fy) * (1 - fz) + (l(w * h) * (1 - fy) + l(w * h + w) * fy) * fz); } } }
  return out;
}
const three = v => v >= 100 ? Math.round(v).toString() : v >= 10 ? v.toFixed(1) : v >= 1 ? v.toFixed(2) : v.toFixed(3);
async function addMap(key, o = {}) {
  const pet = key.startsWith('pet.'), id = pet ? key.slice(4) : key, info = pet ? layers.pet.find(m => m.id === id) : voxelMaps().find(m => m.id === id);
  if (!info || view.maps.some(m => m.id === key)) return;
  if (room() < 1) { status(`Up to ${MAX} voxel maps can be shown at once. Remove one first.`, true); return; }
  const used = new Set(view.maps.map(m => m.cmap)), kind = pet ? { pet, min: 0, step: info.max / 200, say: three, thr: info.mid, top: info.hi } : { pet, min: 1, step: 0.1, say: v => v.toFixed(1), thr: 3, top: Math.round(info.max * 7.5) / 10 };
  const low = pet ? 0 : layers.fmriLow[id] || 0;
  const m = { ...info, ...kind, id: key, visible: true, opacity: o.opacity ?? 0.85, thr: clamp(o.thr ?? kind.thr, low || kind.min, info.max - 2 * kind.step), near: clamp(o.near ?? kind.thr, kind.min, info.max / 2), low, neg: null, hi: kind.top, cmap: cmaps(false).includes(o.cmap) ? o.cmap : ADD_ORDER.find(c => !used.has(c)) || 'reds', other: 'rdbu', data: null };
  if (m.thr < 0 && room() < 2) m.thr = m.near;
  if (m.thr < 0) [m.cmap, m.other] = [o.cmap in SIGNED ? o.cmap : 'rdbu', m.cmap];
  m.hi = Math.max(m.hi, m.thr + kind.step);
  m.z = p => sample(m.data, m.max, p) - (isTwo(m) ? sample(m.neg, -m.low, p) : 0);
  view.maps.push(m); chips();
  try { m.data = pet ? fromPet(await once(`pet/${id}.vol.gz`), await once('mask.vol.gz')) : await once(`fmri/${id}.vol.gz`); if (m.thr < 0) m.neg = await once(`fmri/${id}.low.vol.gz`); } catch (e) { view.maps = view.maps.filter(x => x !== m); chips(); failed(e); return; }
  if (!view.maps.includes(m)) return;
  view.repackReady(); mapCard(m); status('');
}
/** Channels left: a map shown below 0 uses two of the eight. */
const room = () => MAX - view.maps.reduce((n, m) => n + (m.thr < 0 ? 2 : 1), 0);
/** The threshold of a voxel map. Crossing 0 brings in the values below 0, with a scale centered on 0. */
async function setThreshold(m, v, redraw) {
  if (v < 0 && m.thr >= 0 && room() < 1) { status('Remove a map first: a map shown below 0 takes two of the eight places.', true); return false; }
  const cross = (v < 0) !== (m.thr < 0); m.thr = v;
  if (!cross) { view.restyle(); redraw(); return true; }
  [m.cmap, m.other] = [m.other, m.cmap];
  if (v < 0 && !m.neg) { try { m.neg = await once(`fmri/${m.id}.low.vol.gz`); } catch (e) { m.thr = m.near; [m.cmap, m.other] = [m.other, m.cmap]; failed(e); redraw(true); return false; } if (!view.maps.includes(m)) return true; }
  view.repackReady(); redraw(true); return true;
}
function removeMap(m) { view.maps = view.maps.filter(x => x !== m); $('card-f-' + m.id)?.remove(); view.repackReady(); chips(); }

// ---- the region map
const drugName = (set, n) => set === 'functions' ? voxelMaps().find(m => m.id === n)?.name || cap(n) : set === 'drugs' || set === 'antipsychotics' ? n.toLowerCase().replace(/(^|[ -])[a-z]/g, c => c.toUpperCase()) : n; // the release has them in capitals
const favorite = {}; // colormap last chosen for each dataset, kept while the page is open
let release = null, asked = 0;
async function showLayer(set, name, o = {}) {
  const turnId = ++asked;
  try {
    release ||= await loadIndex(); const ds = await loadDataset(set);
    let values = ds.maps[name], extra = null;
    if (!values && set === 'genes') { status('Looking up the gene…'); extra = await repoGene(name); if (!extra) { status(`No gene called “${name}” in the Allen data.`, true); return; } name = extra.symbol; values = extra.values; }
    if (!values) return;
    const got = await Promise.all([once('surface.gz'), once('atlas.vol.gz'), once('deep.mesh.gz')]); if (turnId !== asked) return;
    view.surfaceIds = got[0]; if (!view.solids.length) view.addSolids('deep', got[2]); await view.needAtlas();
    const v = values.filter(x => x !== null && x !== undefined), signed = v.some(x => x < 0), lo = Math.min(...v), top = Math.max(...v.map(Math.abs)), key = set + (signed ? '±' : '');
    const label = SETS[set].seed ? `${set === 'wiring' ? 'Wiring from' : 'Resting state,'} ${name.replace(' (average removed)', '')}` : ds.map_labels?.[name] || (set === 'rhythms' ? cap(name) : drugName(set, name));
    const seed = SETS[set].seed ? release.regions.indexOf(name.replace(' (average removed)', '')) : -1;
    view.layer = { set, name, label, note: / \(average removed\)$/.test(name) ? 'average removed' : set === 'functions' ? 'by region' : '', values, signed, lo, top, seed, unit: ds.unit, info: ds.map_info?.[name], extra, key, step: top / 200, samples: null, visible: true, style: 'surface', opacity: o.opacity ?? 1,
      cmap: cmaps(signed).includes(o.cmap) ? o.cmap : favorite[key] || (signed ? 'rdbu' : 'reds'), from: o.from ?? lo, auto: o.thr === undefined, thr: o.thr ?? (signed ? top * 0.25 : lo), hi: o.hi ?? top }; // near-zero cortex would hide the deep structures
    if (o.style) await setStyle(o.style, true); if (turnId !== asked) return;
    view.styleLayer(); layerPanel(); status('');
  } catch (e) { failed(e); }
}
async function setStyle(style, quiet) {
  const L = view.layer; if (!L) return;
  try {
    if (style === 'solid' && !view.solids.some(e => e.file === 'cortex')) view.addSolids('cortex', await once('cortex.mesh.gz'));
    if (style === 'samples') {
      const g = layers.genes.names.indexOf(L.name); if (L.set !== 'genes' || g < 0) style = 'surface';
      else {
        const n = layers.genes.samples; if (!view.dots) { const q = await once('genes/samples.gz'), i = new Int16Array(q.buffer, q.byteOffset, n * 3), x = new Float32Array(n * 3); for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) x[k * 3 + c] = i[c * n + k] / 10; if (!view.dots) view.setSamples(x); }
        const b = await once(`genes/${Math.floor(g / 10)}.gz`); L.samples = Array.from(new Int8Array(b.buffer, b.byteOffset + (g % 10) * n, n), v => v / layers.genes.scale);
      }
    }
  } catch (e) { failed(e); return; }
  if (L !== view.layer) return;
  if ((style === 'samples') !== (L.style === 'samples') && L.set === 'genes') { L.hi = style === 'samples' ? 2.5 : L.top; L.thr = style === 'samples' ? 0.5 : L.top * 0.25; L.from = style === 'samples' ? -4.2 : L.lo; L.auto = true; }
  L.style = style; if (!quiet) { view.styleLayer(); layerPanel(); }
}
function clearLayer() { asked++; view.layer = null; view.styleLayer(); layerPanel(); }
const sayValue = (L, v) => v === null || v === undefined ? 'no data' : fmt(three2(v));
const three2 = v => Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2);

function layerPanel() {
  const box = $('b3-layer'), L = view.layer; box.innerHTML = ''; chips(); legend(); if (!L) return;
  const S = SETS[L.set], c = document.createElement('div'); c.className = 'b3-card'; box.append(c);
  cardHead(c, L.label + (L.note ? ` (${L.note})` : ''), '', L, clearLayer); c.classList.toggle('off', !L.visible); c.querySelector('.b3-eye input').checked = L.visible;
  const bar = document.createElement('div'); bar.className = 'b3-bar'; const redraw = () => { bar.innerHTML = `<span>${L.signed ? fmt('-' + three2(L.hi)) : three2(L.lo)}</span><i style="background:${gradient(L.cmap)}"></i><span>${three2(L.hi)}</span>`; legend(); }; redraw();
  const seg = document.createElement('div'); seg.className = 'b3-seg'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Draw as');
  seg.innerHTML = [['surface', 'On the brain'], ['solid', 'As solids'], ...(L.set === 'genes' && layers.genes.names.includes(L.name) ? [['samples', 'Tissue samples']] : [])].map(([k, t]) => `<button type="button" data-style="${k}" aria-pressed="${L.style === k}">${t}</button>`).join('');
  seg.addEventListener('click', e => { const k = e.target.dataset.style; if (k && k !== L.style) setStyle(k); });
  const dots = L.style === 'samples', max = dots ? 4 : L.top, low = L.signed ? 0 : L.lo, step = (max - low) / 200;
  const bottom = dots ? -4 : L.lo, most = dots ? 4 : Math.max(...L.values.filter(v => v !== null && v !== undefined)), all = v => v <= bottom + 1e-9;
  const hi = slider('Full color at', low + step, max, step, L.hi, v => three2(v), v => { L.hi = Math.max(v, low + step); view.styleLayer(); redraw(); });
  c.append(bar, seg, colorSelect(L.cmap, cmaps(L.signed), k => { L.cmap = favorite[L.key] = k; view.styleLayer(); redraw(); }),
    slider('Opacity', 5, 100, 1, L.opacity * 100, pct, v => { L.opacity = v / 100; view.styleLayer(); }),
    slider('Threshold', bottom, most - step, step, L.signed ? Math.max(L.from, bottom) : L.thr, v => fmt(three2(v)), v => { if (L.signed) L.from = all(v) ? -Infinity : v; else L.thr = L.from = v; if (L.signed && L.auto) { L.auto = false; L.thr = 0; near.set(0); } view.styleLayer(); }));   // the first look hides values near 0; moving the threshold ends that
  const near = slider('Hide near 0, ±', 0, max - step, step, L.thr, v => three2(v), v => { L.thr = v; L.auto = false; view.styleLayer(); });
  if (L.signed) c.append(near);
  const more = document.createElement('details'); more.innerHTML = '<summary>Values and source</summary>'; more.append(hi);
  const rows = L.values.map((v, i) => [release.regions[i], v, i]).filter(x => x[1] !== null && x[1] !== undefined).sort((a, b) => b[1] - a[1]), t = document.createElement('div'); t.className = 'b3-peaks';
  const row = ([n, v, i]) => `<tr><td>${layers.regions[i].parts.length ? `<button type="button" class="b3-go" data-i="${i}">${esc(cap(n))}</button>` : `${esc(cap(n))} <span class="muted">(not drawn)</span>`}</td><td class="num">${fmt(three2(v))}</td></tr>`;
  t.innerHTML = `<div class="b3-scroll"><table><caption>${rows.length} regions, highest first (${esc(L.unit)})</caption><thead><tr><th>Region</th><th class="num">Value</th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div>
    ${L.set === 'drugs' && L.info?.targets ? `<p class="small">Target genes: ${esc(L.info.targets.replace(/;/g, ', '))}.</p>` : ''}${L.set === 'antipsychotics' && L.info?.top_targets ? `<p class="small">Strongest targets: ${esc(L.info.top_targets.replace(/;/g, ', '))}.</p>` : ''}
    ${L.style === 'samples' ? '<p class="small">Each ball is one tissue sample from six donors. Four of the six gave the left half of the brain only, so the right side is sparse.</p>' : ''}
    ${(e => e.caution ? `<p class="small">${esc(e.caution)}</p>` : '')(release.datasets.find(d => d.id === L.set))}<p class="small"><a href="../${S.page}?map=${encodeURIComponent(L.name)}">Open this map on its own page</a></p>`;
  t.addEventListener('click', e => { const b = e.target.closest('.b3-go'); if (b) { const ps = layers.regions[b.dataset.i].parts, q = ps.find(p => p.c[0] < 0) || ps[0]; goTo(q.c, +b.dataset.i); } });
  more.append(t); c.append(more);
}
function colorSelect(now, keys, on) {
  const sel = document.createElement('label'); sel.className = 'b3-slide';
  sel.innerHTML = `<span>Colormap</span><select>${keys.map(k => `<option value="${k}"${k === now ? ' selected' : ''}>${COLORMAPS[k][0]}</option>`).join('')}</select>`;
  sel.querySelector('select').addEventListener('change', e => on(e.target.value)); return sel;
}

async function addRegion(id, o = {}) {
  const info = index.regions.find(r => r.id === id);
  if (!info || shownRegions.has(id)) return;
  const r = { ...info, visible: true, opacity: o.opacity ?? 0.6 };
  shownRegions.set(id, r); chips();
  let g;
  try { g = await once(`regions/${id}.mesh.gz`, b => meshGeometry(b, info.vertices, info.triangles)); } catch (e) { shownRegions.delete(id); chips(); failed(e); return; }
  if (shownRegions.get(id) !== r) return;
  view.addRegion(r, g); regionCard(r); status('');
}
const shownRegions = new Map();
function removeRegion(id) { shownRegions.delete(id); view.removeRegion(id); $('card-r-' + id)?.remove(); chips(); }

function chips() {
  const L = view.layer;
  document.querySelectorAll('[data-map]').forEach(b => b.setAttribute('aria-pressed', view.maps.some(m => m.id === b.dataset.map)));
  document.querySelectorAll('[data-layer]').forEach(b => b.setAttribute('aria-pressed', !!L && L.set === openSet && L.name === b.dataset.layer));
  document.querySelectorAll('[data-region]').forEach(b => b.setAttribute('aria-pressed', shownRegions.has(b.dataset.region)));
  const n = view.maps.length + (L ? 1 : 0); $('b3-shown').hidden = !n; $('b3-shown').querySelector('span').textContent = `Showing ${n} ${n === 1 ? 'map' : 'maps'}`;
  $('b3-rcount').textContent = shownRegions.size ? `${shownRegions.size} shown` : ''; $('b3-rclear').hidden = !shownRegions.size;
}

// ---- the data menu
let openSet = 'fmri';
async function openData(set) {
  openSet = set; $('b3-set').value = set; const S = SETS[set], list = $('b3-list'), find = $('b3-find');
  $('b3-about').innerHTML = `${S.about} <span class="muted">${S.where}</span> <a href="../${S.page}">About these data</a>`;
  find.value = ''; let groups; list.classList.toggle('all', !!S.ecog);
  if (S.ecog) { find.parentElement.hidden = true; ecogList(); if (!view.ecog.visible) showEcog(true, true); return; }
  if (set === 'fmri') groups = [['', voxelMaps().map(m => [m.id, m.name])]];
  else if (set === 'pet') { const fam = m => /Serotonin|Dopamine/.exec(m.what)?.[0] || (/cholin/.test(m.what) ? 'Acetylcholine' : /GABA|Glut/.test(m.what) ? 'GABA and glutamate' : 'Others'); groups = [...new Set(layers.pet.map(fam))].map(g => [g, layers.pet.filter(m => fam(m) === g).map(m => ['pet.' + m.id, m.name])]); }
  else {
    let ds; try { ds = await loadDataset(set); } catch (e) { failed(e); return; } if (openSet !== set) return;
    const names = Object.keys(ds.maps), by = ds.map_groups, item = n => [n, SETS[set].seed ? cap(n.replace(' (average removed)', '')) : ds.map_labels?.[n] || (set === 'rhythms' ? cap(n.replace(/ \(.*/, '')) : drugName(set, n))];
    if (by) groups = [...new Set(names.map(n => by[n]))].map(g => [g, names.filter(n => by[n] === g).sort().map(item)]);
    else if (set === 'rhythms') groups = [['Power', names.filter(n => !n.includes('('))], ['Compared with other regions (z)', names.filter(n => n.includes('z across'))], ['Share of the total (log-ratio)', names.filter(n => n.includes('log-ratio'))]].map(([g, l]) => [g, l.map(item)]);
    else if (set === 'connectivity') groups = [['Seed region', names.filter(n => !n.includes('(average'))], ['Seed region, average of all seeds removed', names.filter(n => n.includes('(average'))]].map(([g, l]) => [g, l.map(item)]);
    else groups = [[S.seed ? 'Seed region' : '', names.map(item)]];
  }
  const attr = S.voxel ? 'data-map' : 'data-layer', count = groups.reduce((n, g) => n + g[1].length, 0);
  list.innerHTML = groups.map(([g, l]) => `<div class="b3-group">${g ? `<h4>${esc(g)}</h4>` : ''}${l.map(([k, t]) => `<button type="button" class="b3-chip" ${attr}="${esc(k)}" aria-pressed="false">${esc(t)}</button>`).join('')}</div>`).join('');
  find.parentElement.hidden = count < 20; find.placeholder = set === 'genes' ? 'Find a gene, or press Enter for any' : `Find in ${count}`; list.scrollTop = 0; chips();
}
function filterList() {
  const q = $('b3-find').value.trim().toLowerCase();
  $('b3-list').querySelectorAll('.b3-group').forEach(g => { let n = 0; g.querySelectorAll('.b3-chip').forEach(b => { b.hidden = !!q && !b.textContent.toLowerCase().includes(q); n += !b.hidden; }); g.hidden = !n; });
}
/** Load what a gene search needs only when someone searches. */
async function findEnter() { const q = $('b3-find').value.trim(); if (!q) return; if (openSet === 'genes') { status('Looking up the gene…'); try { await loadRepoIndex(); } catch (e) { failed(e); return; } showLayer('genes', q.toUpperCase() in (await loadDataset('genes')).maps ? q.toUpperCase() : q); return; } [...$('b3-list').querySelectorAll('.b3-chip')].find(b => !b.hidden && !b.parentElement.hidden)?.click(); }
function tab(id) { document.querySelectorAll('[role=tab]').forEach(b => { const on = b.dataset.tab === id; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; $('b3-t-' + b.dataset.tab).hidden = !on; }); $('b3-side').scrollTop = 0; }
/** Buttons on the picture: the head, the skull, the contacts, a cut through the middle. */
function quick() {
  const on = { head: view.op('scalp') > 0, skull: view.op('skull') > 0, eeg: view.eeg.visible, muscles: view.muscles.visible, ecog: view.ecog.visible, cut: AXES.some(([k]) => view.slices[k] !== null) };
  document.querySelectorAll('[data-quick]').forEach(b => { const p = String(on[b.dataset.quick]); if (b.getAttribute('aria-pressed') !== p) b.setAttribute('aria-pressed', p); });
}

function slider(label, min, max, step, value, unit, on) {
  const l = document.createElement('label'); l.className = 'b3-slide';
  l.innerHTML = `<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${value}"><output></output>`;
  const i = l.querySelector('input'), out = l.querySelector('output'), show = () => { out.textContent = unit(+i.value); i.setAttribute('aria-valuetext', out.textContent); };
  i.addEventListener('input', () => { show(); on(+i.value); view.move(); }); show(); l.set = v => { i.value = v; show(); };
  return l;
}
const pct = v => Math.round(v) + '%';

function cardHead(card, name, swatch, item, off) {
  const h = document.createElement('div'); h.className = 'b3-head';
  h.innerHTML = `<label class="b3-eye"><input type="checkbox" checked aria-label="Show ${esc(name)}"></label>${swatch}<strong>${esc(name)}</strong><button type="button" class="b3-x" aria-label="Remove ${esc(name)}">✕</button>`;
  h.querySelector('.b3-eye input').addEventListener('change', e => { item.visible = e.target.checked; card.classList.toggle('off', !item.visible); item.values ? (view.styleLayer(), legend()) : item.data ? view.repackReady() : view.styleRegion(item); });
  h.querySelector('.b3-x').addEventListener('click', off); card.append(h); return h;
}
function mapCard(m) {
  const c = document.createElement('div'); c.className = 'b3-card'; c.id = 'card-f-' + m.id;
  cardHead(c, m.pet ? `${m.name} (PET)` : m.name, '', m, () => removeMap(m));
  const bar = document.createElement('div'); bar.className = 'b3-bar';
  const u = m.pet ? '' : 'z ', say = v => u + fmt(m.say(v)), redraw = swap => { if (swap) { const n = pick(); sel.replaceWith(n); sel = n; near.hidden = m.thr >= 0; } bar.innerHTML = `<span>${isTwo(m) ? u + fmt('-' + m.say(m.hi)) : say(m.thr)}</span><i style="background:${gradient(m.cmap)}"></i><span>${m.say(m.hi)}${m.hi < m.max - m.step / 2 ? '+' : ''}</span>`; legend(); };
  const pick = () => colorSelect(m.cmap, cmaps(m.thr < 0), k => { m.cmap = k; view.restyle(); redraw(); }); let sel = pick();
  const near = slider('Hide near 0, ±', m.min, Math.round(m.max * 5) / 10, m.step, m.near, say, v => { m.near = v; if (m.hi < v + m.step) { m.hi = v + m.step; hi.set(m.hi); } view.restyle(); redraw(); }); near.hidden = m.thr >= 0;
  const hi = slider('Full color at', m.min + m.step, m.max, m.step, m.hi, say, v => { m.hi = Math.max(v, (m.thr < 0 ? m.near : m.thr) + m.step); view.restyle(); redraw(); });
  const thr = slider('Threshold', m.low ? Math.floor(m.low * 10) / 10 : m.min, Math.floor((m.max - 2 * m.step) / m.step) * m.step, m.step, m.thr, say, async v => {
    if (m.hi < v + m.step) { m.hi = v + m.step; hi.set(m.hi); }
    if (!await setThreshold(m, v, redraw)) thr.set(m.thr);
  });
  const more = document.createElement('details');
  more.innerHTML = `<summary>${m.pet ? 'Scale and source' : 'Strongest points and source'}</summary>`;
  more.append(hi);
  const t = document.createElement('div'); t.className = 'b3-peaks';
  if (m.pet) t.innerHTML = `<p class="small">${esc(m.what)}, measured with ${esc(m.tracer)} in ${m.n} healthy adults (${esc(m.who)} and colleagues). Values are in this map’s own units, so compare places within a map, not maps with each other.${m.cover < 0.8 ? ' The published map leaves out part of the brain, mostly white matter or deep structures.' : ''}</p><p class="small"><a href="../receptors/?map=${m.id.slice(4)}">Open this map on its own page</a></p>`;
  else t.innerHTML = `<table><caption>Click a row’s button to go there. Regions within 6 mm (10 mm where no outline covers the point), nearest first; right-side names use the mirrored left outlines.</caption><thead><tr><th>MNI x, y, z</th><th class="num">z</th><th>Near</th></tr></thead><tbody>${m.peaks.map((p, i) =>
    `<tr><td><button type="button" class="b3-go" data-i="${i}">${p.slice(0, 3).map(fmt).join(', ')}</button></td><td class="num">${p[3]}</td><td>${p[4].length ? (Math.abs(p[0]) <= 3 ? '' : p[0] < 0 ? 'Left: ' : 'Right: ') + p[4].map(n => esc(lower(index.regions[n].name))).join('; ') : 'no course region'}</td></tr>`).join('')}</tbody></table>
    <p class="small">${m.studies ? `Neurosynth term “${esc(m.name.toLowerCase())}”, ${m.studies.toLocaleString('en-US')} studies.` : `Neurosynth term “${esc(m.name.toLowerCase())}”.`} <a href="${m.url}" rel="noopener">Neurosynth page</a></p>`;
  t.addEventListener('click', e => { const b = e.target.closest('.b3-go'); if (b) goTo(m.peaks[b.dataset.i]); });
  more.append(t);
  c.append(bar, sel,
    slider('Opacity', 0, 100, 1, m.opacity * 100, pct, v => { m.opacity = v / 100; view.restyle(); }),
    thr, near);
  if (!m.pet && !m.low) { const w = document.createElement('p'); w.className = 'small'; w.innerHTML = 'No place in this map is reported significantly less often than in other studies, so nothing lies below 0. Scores below 0 for whole regions: choose “fMRI functions, by region”.'; more.append(w); }
  if (m.kept < 0.9) { const w = document.createElement('p'); w.className = 'b3-warn'; w.textContent = `${Math.round((1 - m.kept) * 100)}% of this map’s signal lies outside the base brain and is not shown.`; c.append(w); }
  c.append(more); $('b3-maps').prepend(c); redraw();
}
const lower = s => s[0].toLowerCase() + s.slice(1);
function regionCard(r) {
  const c = document.createElement('div'); c.className = 'b3-card'; c.id = 'card-r-' + r.id;
  const h = cardHead(c, r.name, `<input type="color" value="${r.color}" aria-label="Color of ${esc(r.name)}">`, r, () => removeRegion(r.id));
  h.querySelector('input[type=color]').addEventListener('input', e => { r.color = e.target.value; view.styleRegion(r); });
  c.append(slider('Opacity', 5, 100, 1, r.opacity * 100, pct, v => { r.opacity = v / 100; view.styleRegion(r); }));
  if (r.marker) { const w = document.createElement('p'); w.className = 'b3-warn'; w.textContent = 'A sphere marking the approximate position, not a traced outline.'; c.append(w); }
  $('b3-regions').append(c);
}

/** One row for a layer of the head: show, color, opacity. */
function layerCard(l, load) {
  const c = document.createElement('div'); c.className = 'b3-card' + (l.visible ? '' : ' off');
  c.innerHTML = `<div class="b3-head"><label class="b3-eye"><input type="checkbox"${l.visible ? ' checked' : ''} aria-label="Show ${esc(l.name)}"></label><input type="color" value="${l.color}" aria-label="Color of ${esc(l.name)}"><strong>${esc(l.name)}</strong></div>`;
  const [box, col] = c.querySelectorAll('input');
  const show = on => { l.visible = on; box.checked = on; c.classList.toggle('off', !on); if (on) load?.(); view.invalidate(); };
  box.addEventListener('change', () => show(box.checked)); col.addEventListener('input', () => { l.color = col.value; view.invalidate(); });
  c.append(slider('Opacity', 0, 100, 1, l.opacity * 100, pct, v => { l.opacity = v / 100; if (!l.visible) show(true); }));
  return c;
}
const loadShell = id => once(id + '.mesh.gz', b => meshGeometry(b, index[id].vertices, index[id].triangles)).then(g => { if (!view.shells[id]) view.setShell(id, g); }).catch(failed);

// Starting sets, the same as on Planning your EEG (labs/eeg-planning/).
export const MONTAGES = { '8: midline and back': 'Fz Cz Pz Oz O1 O2 T7 T8', '12: frontal to parietal': 'Fp1 Fp2 Fz Cz CPz Pz F3 F4 C3 C4 P3 P4', '16: whole head': 'Fp1 Fp2 F7 F8 F3 F4 Fz T7 T8 C3 C4 Cz P7 P8 Pz Oz',
  '18: the course’s contact groups': 'O1 Oz O2 P3 Pz P4 FCz C3 C4 CP3 CP4 T8 P7 P8 F11 F12 FT11 FT12', '19: classic 10-20': 'Fp1 Fp2 F7 F3 Fz F4 F8 T7 C3 Cz C4 T8 P7 P3 Pz P4 P8 O1 O2' };
const names = () => view.contacts.filter(c => !view.eeg.set || view.eeg.set.has(c.i)).map(c => c.name);
/** Show a montage (contact names, or null for the full cap) and say which brain lies nearest to it. */
function showMontage(list) {
  let set = list && new Set(view.contacts.filter(c => list.includes(c.name)).map(c => c.i)); if (set && set.size === view.contacts.length) set = null;
  view.montage(set); const on = names(), key = Object.keys(MONTAGES).find(k => MONTAGES[k].split(' ').sort().join() === [...on].sort().join()), sel = $('b3-montage');
  sel.innerHTML = `<option value="">All 32 contacts</option>${Object.keys(MONTAGES).map(k => `<option>${k}</option>`).join('')}${set && !key ? `<option value="own">Your own: ${on.length} contact${on.length === 1 ? '' : 's'}</option>` : ''}`; sel.value = set ? key || 'own' : '';
  document.querySelectorAll('[data-contact]').forEach(b => b.classList.toggle('off', !!set && !set.has(+b.dataset.contact)));
  const by = new Map(); for (const c of view.contacts) if (on.includes(c.name)) for (const n of c.near) (by.get(n) || by.set(n, []).get(n)).push(c.name);
  $('b3-under').innerHTML = [...by].sort((a, b) => a[0] - b[0]).map(([n, l]) => { const r = index.regions[n]; return `<li><button type="button" class="b3-chip" data-region="${r.id}" aria-pressed="${shownRegions.has(r.id)}"><i style="background:${r.color}"></i>${esc(r.name)}</button> <small>${l.join(', ')}</small></li>`; }).join('');
  const mus = new Map(), eyes = []; for (const c of view.contacts) if (on.includes(c.name)) { const n = noiseOf(c.i); n.close.forEach(([m]) => (mus.get(m) || mus.set(m, []).get(m)).push(c.name)); if (n.eye <= EYE) eyes.push(c.name); }
  $('b3-noisy').innerHTML = (eyes.length ? `<li>${eyeChip()} <small>${eyes.join(', ')}</small></li>` : '') + [...mus].sort((a, b) => a[0] - b[0]).map(([m, l]) => `<li>${muscleChip(m)} <small>${l.join(', ')}</small></li>`).join('') || '<li><small>No muscle or eye close to these contacts.</small></li>';
  $('b3-plan').href = `../../labs/eeg-planning/${set ? `?e=${on.join(',')}` : ''}#optimizer`;
}
function toggleInMontage(i) { const n = view.contacts[i].name, on = names(); showMontage(on.includes(n) ? on.filter(x => x !== n) : [...on, n]); chooseContact(i); }

// ---- muscles and eyes as noise sources
const NEAR = 30, EYE = 80, EYE_FAR = 125; // mm: "close" for a muscle and for the eyes, and how far blinks are still worth a warning
/** Muscles near a contact: every one within 30 mm; where there are fewer than two, the next nearest within 75 mm as well. */
function noiseOf(i) { const n = index.noise[i], close = n.muscles.filter(([, d]) => d <= NEAR); return { eye: n.eye, close, far: n.muscles.filter(([, d]) => d > NEAR).slice(0, Math.max(0, 2 - close.length)) }; }
const eyesOn = () => view.op('eyes') > 0.005, muscleOn = m => view.muscles.visible && !view.muscles.hidden.has(m);
const muscleChip = m => `<button type="button" class="b3-chip" data-muscle="${m}" aria-pressed="${muscleOn(m)}"><i style="background:${index.muscles[m].color}"></i>${esc(index.muscles[m].name)}</button>`;
const eyeChip = () => `<button type="button" class="b3-chip" data-eyes aria-pressed="${eyesOn()}"><i style="background:#fff"></i>Eyes</button>`;
function noiseList(i) {
  const { eye, close, far } = noiseOf(i), row = ([m, d]) => [d, `<li>${muscleChip(m)} <small>${d} mm: ${index.muscles[m].when}</small></li>`];
  const rows = [...close, ...far].map(row); if (eye <= EYE_FAR) rows.push([eye, `<li>${eyeChip()} <small>${eye} mm: blinking, looking around${eye <= EYE ? '' : ' (weaker this far away)'}</small></li>`]);
  return `<h4>Possible noise sources</h4><ul class="b3-noise">${close.length ? '' : `<li><small>No muscle within ${NEAR} mm. Strong muscle activity can still spread this far.</small></li>`}${rows.sort((a, b) => a[0] - b[0]).map(x => x[1]).join('')}</ul>`;
}
/** Bring the buttons and the drawing in line with what is switched on. */
function syncMuscles() {
  const M = view.muscles, pick = view.eeg.pick; M.lit = pick >= 0 ? new Set(noiseOf(pick).close.map(([m]) => m)) : null; if (M.lit && !M.lit.size) M.lit = null;
  document.querySelectorAll('[data-muscle]').forEach(b => b.setAttribute('aria-pressed', muscleOn(+b.dataset.muscle))); document.querySelectorAll('[data-eyes]').forEach(b => b.setAttribute('aria-pressed', eyesOn()));
  $('b3-mus-show').checked = M.visible; view.styleMuscles(); legend();
}
const wide = () => { if (view.dist < 700) { view.dist = 720; view.target.set(0, -17, -24); view.move(); } }; // room for the jaw and neck
async function showMuscles(on) {
  const M = view.muscles; M.visible = on; if (on && M.hidden.size === index.muscles.length) M.hidden.clear(); syncMuscles(); if (!on) return;
  wide(); if (!M.items) { status('Loading the muscles (0.3 MB, once)…'); try { view.setMuscles(await once('muscles.mesh.gz')); status(''); } catch (e) { M.visible = false; syncMuscles(); failed(e); } }
}
function toggleMuscle(m) {
  const M = view.muscles;
  if (!M.visible) { if (view.eeg.pick < 0) { M.hidden = new Set(index.muscles.keys()); } M.hidden.delete(m); showMuscles(true); return; } // from a contact's card: all, with its own ones lit
  M.hidden.has(m) ? M.hidden.delete(m) : M.hidden.add(m); if (M.hidden.size === index.muscles.length) { M.visible = false; M.hidden.clear(); } syncMuscles();
}

// ---- intracranial contacts (ECoG)
const regionName = i => layers.regions[i].name.replace(/^(cingulate gyrus) (\w+)( part)$/, '$1, $2$3');
/** Where a contact is, in words. Strips lie on the brain; a depth contact more than 1.5 mm from gray matter is called white matter. */
function ecogPlace(c) {
  const say = c.near.map(([r]) => `the ${regionName(r)}`), list = say.length > 1 ? say.slice(0, -1).join(', ') + ' and ' + say.at(-1) : say[0];
  if (view.ecog.list[c.e].kind === 'strip') return say.length > 1 ? `On the surface, over the border of ${list}` : `On the surface, over ${list}`;
  return c.near[0][1] <= 1.5 ? `In ${say[0]}${say.length > 1 ? `, next to ${say.slice(1).join(' and ')}` : ''}` : `In or near white matter; closest gray matter: ${c.near.map(([r, d]) => `${regionName(r)} (${Math.round(d)} mm)`).join(', ')}`;
}
function ecogCard() {
  const S = view.ecog, c = S.all[S.pick], card = $('b3-ecard'); if (!card) return; card.hidden = !c; if (!c) { card.innerHTML = ''; return; }
  const e = S.list[c.e], n = e.contacts.length, maps = (view.active || []).map(m => `${esc(m.name)} ${m.pet ? '' : 'z '}${m.say(m.z(c.p))}`), val = regionValue({ p: c.p, region: -1 });
  const chip = c.near.map(([r]) => index.regions.find(x => x.name.toLowerCase().replace(/[^a-z]/g, '') === layers.regions[r].name.replace(/[^a-z]/g, ''))).filter(Boolean);
  card.innerHTML = `<div class="b3-head"><i class="b3-ecdot" style="background:${e.color}"></i><strong>${c.id}</strong><button type="button" class="b3-x" aria-label="Stop highlighting ${c.id}">✕</button></div>
    <p>Contact ${c.k + 1} of ${n} on the ${e.name}${e.kind === 'depth' ? c.k === 0 ? ', at its deepest end' : c.k === n - 1 ? ', at its outer end' : '' : ''}.</p>
    <p><strong>${ecogPlace(c)}.</strong><br>${mm(c.p)} mm.</p>
    ${chip.length ? `<p>Outline: ${chip.map(x => `<button type="button" class="b3-chip" data-region="${x.id}" aria-pressed="${shownRegions.has(x.id)}"><i style="background:${x.color}"></i>${esc(x.name)}</button>`).join(' ')}</p>` : ''}
    ${maps.length || val ? `<p>Maps here: ${maps.join('; ')} ${val}</p>` : ''}
    ${c.flag ? `<p class="b3-warn">In this patient’s recording: ${esc(c.flag)}.</p>` : ''}
    <p class="small muted">Estimated from pictures, so allow about 1 cm.</p>`;
}
function syncEcog() {
  const S = view.ecog; view.styleEcog(); ecogCard(); legend();
  document.querySelectorAll('[data-ec]').forEach(b => { b.checked = S.visible && !S.hidden.has(+b.dataset.ec); b.closest('.b3-ec').classList.toggle('off', !b.checked); });
  document.querySelectorAll('[data-ecc]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.ecc === S.pick)); const a = $('b3-ec-tags'); if (a) a.checked = S.tags;
}
async function showEcog(on, face) {
  const S = view.ecog; S.visible = on; if (!on) S.pick = -1; else if (S.list && S.hidden.size === S.list.length) S.hidden.clear();
  if (on && !S.list) { try { const l = await (await fetch(BASE + 'ecog.json')).json(); view.setEcog(l); } catch (e) { S.visible = false; failed(e); return; } if (openSet === 'ecog') ecogList(); }
  if (on && face && Math.cos(view.az * Math.PI / 180) < 0.2) turn(28, 6); syncEcog(); // they are all on the right
}
function ecogList() {
  const S = view.ecog, box = $('b3-list'); if (!S.list) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="b3-card" id="b3-ecard" aria-live="polite" hidden></div><div class="b3-row"><label class="b3-check"><input type="checkbox" id="b3-ec-tags"> Names</label><span><button type="button" class="b3-all" data-ec-all="1">Show all</button> <button type="button" class="b3-all" data-ec-all="">Hide all</button></span></div>` +
    S.list.map((e, n) => `<div class="b3-ec"><label><input type="checkbox" data-ec="${n}"><i class="b3-ecdot" style="background:${e.color}"></i><strong>${e.id}</strong> <small>${e.name.replace(' electrode', '')}</small></label><div>${S.all.filter(c => c.e === n).map(c => `<button type="button" class="b3-chip" data-ecc="${c.i}" aria-pressed="false" aria-label="${c.id}">${c.k + 1}</button>`).join('')}</div></div>`).join('');
  syncEcog();
}
function chooseEcog(i) {
  const S = view.ecog, c = S.all[i]; S.pick = c ? i : -1;
  if (c) { S.visible = true; S.hidden.delete(c.e); if (view.eeg.pick >= 0) chooseContact(-1); if (openSet !== 'ecog') openData('ecog'); tab('data'); marker = null; placeMarker();
    $('b3-readout').innerHTML = `<strong>${c.id}</strong>, ${mm(c.p)} mm. ${ecogPlace(c)}.`; }
  syncEcog(); if (c) $('b3-side').scrollTop = 0;
}

function chooseContact(i, look) {
  if (i >= 0 && view.ecog.pick >= 0) { view.ecog.pick = -1; syncEcog(); }
  view.choose(i); const c = view.contacts[i], card = $('b3-contact');
  document.querySelectorAll('[data-contact]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.contact === i));
  card.hidden = !c; if (!c) { card.innerHTML = ''; syncMuscles(); return; }
  if (!view.eeg.visible) $('b3-eeg-show').click();
  marker = null; placeMarker();
  const p = c.p, text = `${c.name}: MNI ${mm(p)} mm`;
  card.innerHTML = `<div class="b3-head"><strong>${c.name}</strong><button type="button" class="b3-x" aria-label="Stop highlighting ${c.name}">✕</button></div>
    <p>On the scalp at ${mm(p)} mm. The nearest brain surface is <strong>${Math.round(c.gap)} mm</strong> away${c.near.length ? ', near:' : '.'}</p>
    ${c.near.map(n => { const r = index.regions[n]; return `<button type="button" class="b3-chip" data-region="${r.id}" aria-pressed="${shownRegions.has(r.id)}"><i style="background:${r.color}"></i>${esc(r.name)}</button>`; }).join(' ')}
    ${noiseList(i)}
    <p><button type="button" class="b3-all" data-use="${c.i}">${names().includes(c.name) ? 'Leave out of the montage' : 'Add to the montage'}</button></p>
    ${c.cap ? `<p class="b3-warn">Placed from the cap’s own layout, not from 10-20 head measurements, so allow about 1 cm.${/^FT1/.test(c.name) ? ' The head scan ends here; the real site is about 1 cm lower.' : ''}</p>` : ''}`;
  $('b3-readout').innerHTML = `<strong>${text}</strong>, ${Math.round(c.gap)} mm from the nearest brain surface. Possible noise: ${[...noiseOf(i).close.map(([m]) => lower(index.muscles[m].name)), ...(noiseOf(i).eye <= EYE ? ['eyes'] : [])].join(', ') || 'no muscle or eye close by'}.`;
  syncMuscles();
  if (look) { const n = c.n; turn(Math.hypot(n.x, n.y) > 0.25 ? Math.atan2(n.y, n.x) * 180 / Math.PI : view.az, clamp(Math.asin(clamp(n.z, -1, 1)) * 180 / Math.PI * 0.75, -20, 70)); }
}

const legendRows = () => { const L = view.layer && view.layer.visible ? view.layer : null; return [...(L ? [[L.label, L.cmap, L.signed ? `±${three2(L.hi)}` : `${three2(L.lo)}–${three2(L.hi)}`]] : []), ...(view.active || []).map(m => [m.name, m.cmap, isTwo(m) ? `z ±${m.say(m.hi)}` : `${m.pet ? '' : 'z '}${m.say(m.thr)}–${m.say(m.hi)}`])]; };
function legend() {
  $('b3-legend').innerHTML = legendRows().map(([n, c, t]) => `<div><b>${esc(n)}</b><i style="background:${gradient(c)}"></i><small>${t}</small></div>`).join('');
  view.canvas.setAttribute('aria-label', `3D brain. Maps shown: ${legendRows().map(x => x[0]).join(', ') || 'none'}. Regions outlined: ${[...shownRegions.values()].map(r => r.name).join(', ') || 'none'}. EEG contacts: ${view.eeg.visible ? 'shown' : 'hidden'}. Muscles: ${view.muscles.visible ? 'shown' : 'hidden'}. Intracranial contacts: ${view.ecog.visible ? 'shown' : 'hidden'}. Arrow keys rotate, plus and minus zoom.`);
}

/** Every region near a point, nearest first (right side: the left outlines, mirrored). */
async function regionsNear(p) {
  labels ||= await once('labels.vol.gz');
  const near = new Map();
  const at = (x, y, z) => { const i = (x + 78) / 2, j = (y + 112) / 2, k = (z + 72) / 2; return i < 0 || j < 0 || k < 0 || i > 78 || j > 94 || k > 78 ? 0 : labels[(k * 95 + j) * 79 + i]; };
  const c = [p.x, p.y, p.z].map(v => Math.round(v / 2) * 2);
  const R = at(...c) || at(-c[0], c[1], c[2]) ? 6 : 10; // look farther where no outline covers the point
  for (let a = -R; a <= R; a += 2) for (let b = -R; b <= R; b += 2) for (let d = -R; d <= R; d += 2) {
    const q = [c[0] + a, c[1] + b, c[2] + d], l = at(...q) || at(-q[0], q[1], q[2]); if (!l) continue;
    const s = Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z); if (s <= R && s < (near.get(l) ?? 99)) near.set(l, s);
  }
  return { R, list: [...near].sort((x, y) => x[1] - y[1]).slice(0, 4).map(([l]) => index.regions[l - 1]) };
}
/** The region map's value where someone clicked. */
function regionValue(hit) {
  const L = view.layer; if (!L || !L.visible) return '';
  if (hit.sample !== undefined) { const v = L.samples[hit.sample], c = view.shade(v) || [0, 0, 0]; return `<span class="b3-val"><i style="background:rgb(${c.map(x => Math.round(x * 255))})"></i>${esc(L.label)} in this tissue sample: ${sayValue(L, v)}</span>`; }
  const i = hit.region >= 0 ? hit.region : view.regionAt(hit.p); if (i < 0) return '';
  const c = i === L.seed ? rgb(SEED_COLOR) : (view.shade(L.values[i]) || [0.4, 0.4, 0.4]).map(x => Math.round(x * 255));
  return `<span class="b3-val"><i style="background:rgb(${c})"></i>${esc(L.label)}, ${esc(release.regions[i])}: ${i === L.seed ? 'the seed region' : sayValue(L, L.values[i])}</span>`;
}
async function readout(hit) {
  const box = $('b3-readout');
  marker = hit ? hit.p.clone() : null; placeMarker();
  if (!hit) { box.innerHTML = '<span class="muted">Nothing there. Click the brain, a colored area or a cross-section.</span>'; return; }
  if (hit.kind === 'scalp' || hit.kind === 'skull') { box.innerHTML = `<strong>${mm(hit.p)}</strong> mm, on the ${hit.kind}. To click what is inside, lower its opacity or cut the head open.`; return; }
  if (hit.kind === 'eye' || hit.kind === 'muscle' && hit.muscle < 0) { box.innerHTML = hit.kind === 'eye' ? '<strong>Eye.</strong> The front of the eye is positive and the back negative, so every eye movement and blink shifts the voltage at contacts near it.' : '<strong>Lower jaw.</strong> Bone, shown because temporalis and masseter pull on it.'; return; }
  if (hit.kind === 'muscle') {
    const m = index.muscles[hit.muscle], by = index.noise.map((n, i) => [view.contacts[i], (n.muscles.find(x => x[0] === hit.muscle) || [0, 999])[1]]).filter(([c, d]) => d <= NEAR && (Math.abs(c.p.x) < 5 || c.p.x * hit.p.x > 0)).sort((a, b) => a[1] - b[1]);
    box.innerHTML = `<strong>${esc(m.name)}</strong>, ${Math.abs(hit.p.x) < 2 ? 'midline' : hit.p.x < 0 ? 'left' : 'right'}, at ${mm(hit.p)} mm. Active when: ${m.when}.<br>${by.length ? `Contacts within ${NEAR} mm: ${by.map(([c]) => `<button type="button" class="b3-chip" data-go-contact="${c.i}">${c.name}</button>`).join(' ')}` : `No contact within ${NEAR} mm; it reaches the back contacts from below.`}`; return;
  }
  const p = hit.p, side = Math.abs(p.x) < 3 ? 'midline' : p.x < 0 ? 'left' : 'right';
  const z = (view.active || []).map(m => {
    let v = m.z(p);
    if (hit.kind === 'surface' && hit.n) for (let s = 1; s < 5; s++) { const w = m.z(p.clone().addScaledVector(hit.n, -1.6 * s)); if (isTwo(m) ? Math.abs(w) > Math.abs(v) : w > v) v = w; }
    return `<span class="b3-val"><i style="background:rgb(${colorZ(m, v).map(Math.round)})"></i>${esc(m.name)} ${m.pet ? '' : 'z '}${fmt(m.say(v))}${showsZ(m, v) ? '' : ' (not shown at this threshold)'}</span>`;
  }).join('') + regionValue(hit);
  const head = `<strong>${mm(p)}</strong> mm, ${side}${hit.kind === 'surface' ? view.active?.length ? ', on the surface (z: largest within 6 mm beneath)' : ', on the surface' : ''}`;
  box.innerHTML = `${head} ${z}`;
  try {
    const { R, list: near } = await regionsNear(p); if (!marker || !marker.equals(p)) return;
    box.innerHTML = `${head} ${z}<br>${near.length ? `${R === 6 ? 'Within 6 mm' : 'No outline covers this point. Within 10 mm'}: ` + near.map(r => shownRegions.has(r.id) ? `<span>${esc(r.name)}</span>` : `<button type="button" class="b3-chip" data-show="${r.id}" title="Show this region">${esc(r.name)} +</button>`).join(' ') : `No course region within ${R} mm.`}`;
  } catch (e) { failed(e); }
}
function placeMarker() { const d = $('b3-dot'); d.hidden = !marker; if (marker) { const [x, y] = view.project(marker); d.style.transform = `translate(${x}px, ${y}px)`; } }
function goTo(pk, region) {
  const p = new THREE.Vector3(...pk);
  AXES.forEach(([k], i) => { if (view.slices[k] !== null) setSlice(k, pk[i]); });
  turn(Math.abs(p.x) > 8 ? (p.x < 0 ? 180 : 0) : 180, Math.abs(p.x) > 8 ? 12 : 8);
  readout({ p, kind: 'activity', region }); $('b3-stage').scrollIntoView({ block: 'nearest' });
}

const sliceUI = {};
function setSlice(k, v) {
  view.slices[k] = v;
  const u = sliceUI[k]; u.box.checked = v !== null; u.range.disabled = v === null; if (v !== null) u.range.value = v; u.out.textContent = v === null ? 'off' : `${k} ${fmt(v)}`;
  if (v !== null) { if (!view.anatData) status('Loading the anatomy (1 MB, once)…'); view.needAnatomy().then(() => status('')).catch(failed); }
  view.move();
}

function turn(az, el) { // short animated turn
  const a0 = view.az, e0 = view.el, d = ((az - a0 + 540) % 360) - 180, t0 = performance.now(), ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350;
  const step = () => { const t = ms ? clamp((performance.now() - t0) / ms, 0, 1) : 1, s = t * t * (3 - 2 * t); view.az = a0 + d * s; view.el = e0 + (el - e0) * s; view.move(); if (t < 1) requestAnimationFrame(step); };
  step();
}
function home() { view.dist = HOME.dist; view.target.set(...HOME.target); if (view.muscles.visible) wide(); turn(HOME.az, HOME.el); }

function mouse(c) {
  const pts = new Map(); let moved = 0, gap = 0, mid = null;
  const pan = (dx, dy) => {
    const k = view.dist * 2 * Math.tan(view.cam.fov * Math.PI / 360) / view.h, e = view.cam.matrixWorld.elements;
    view.target.addScaledVector(new THREE.Vector3(e[0], e[1], e[2]), -dx * k).addScaledVector(new THREE.Vector3(e[4], e[5], e[6]), dy * k); view.target.clampLength(0, 200);
  };
  const spin = (dx, dy) => { view.az -= dx * 0.4; view.el = clamp(view.el + dy * 0.4, -89.9, 89.9); };
  const zoom = f => { view.dist = clamp(view.dist * f, 90, 1100); view.move(); };
  c.addEventListener('contextmenu', e => e.preventDefault());
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) moved = 0; mid = null; gap = 0; c.focus({ preventScroll: true }); });
  c.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
    if (pts.size === 1) { if (moved < 4) return; if (e.shiftKey || e.buttons & 6 || panMode()) pan(dx, dy); else spin(dx, dy); view.move(); return; }
    const [a, b] = [...pts.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (gap) { pan(m[0] - mid[0], m[1] - mid[1]); zoom(gap / g); } gap = g; mid = m;
  });
  const up = e => {
    if (!pts.delete(e.pointerId)) return; gap = 0;
    if (e.type === 'pointerup' && moved < 4 && !pts.size && e.button === 0) { const r = c.getBoundingClientRect(), i = view.contactAt(e.clientX - r.left, e.clientY - r.top); if (i >= 0) { chooseContact(i === view.eeg.pick ? -1 : i); return; } const w = view.ecogAt(e.clientX - r.left, e.clientY - r.top); if (w >= 0) { chooseEcog(w === view.ecog.pick ? -1 : w); return; } const d = view.dotAt(e.clientX - r.left, e.clientY - r.top); if (d >= 0) { readout({ p: new THREE.Vector3().fromArray(view.dots.geometry.attributes.position.array, d * 3), kind: 'sample', sample: d }); return; } readout(view.pick((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2)); }
  };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  c.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 20 : 1), -120, 120) * 0.0015)); }, { passive: false });
  c.addEventListener('keydown', e => {
    const s = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (s) { e.shiftKey ? pan(s[0] * 12, s[1] * 12) : spin(s[0] * 15, s[1] * 15); view.move(); }
    else if (e.key === '+' || e.key === '=') zoom(0.9); else if (e.key === '-') zoom(1.11); else if (e.key === '0') home(); else return;
    e.preventDefault();
  });
  $('b3-in').addEventListener('click', () => zoom(0.85)); $('b3-out').addEventListener('click', () => zoom(1.18));
}
const panMode = () => $('b3-pan').getAttribute('aria-pressed') === 'true';

function compass() {
  const e = view.cam.matrixWorldInverse.elements;
  document.querySelectorAll('#b3-compass span').forEach(s => { const v = s.dataset.v.split(',').map(Number), x = e[0] * v[0] + e[4] * v[1] + e[8] * v[2], y = e[1] * v[0] + e[5] * v[1] + e[9] * v[2], z = e[2] * v[0] + e[6] * v[1] + e[10] * v[2]; s.style.transform = `translate(${x * 30}px, ${-y * 30}px)`; s.style.opacity = z < -0.85 ? 0 : 0.45 + 0.55 * (z + 1) / 2; });
}

function link() {
  const q = new URLSearchParams();
  q.set('f', view.maps.map(m => [m.id, m.cmap, Math.round(m.opacity * 100), +m.thr.toFixed(4), ...(m.thr < 0 ? [+m.near.toFixed(4)] : [])].join(':')).join(','));
  const L = view.layer; if (L) q.set('g', [L.set, L.name, L.cmap, Math.round(L.opacity * 100), +L.thr.toFixed(4), +L.hi.toFixed(4), L.style, ...(L.signed && L.from > (L.style === 'samples' ? -4 : L.lo) ? [+L.from.toFixed(4)] : [])].join('~'));
  q.set('r', [...shownRegions.values()].map(r => `${r.id}:${Math.round(r.opacity * 100)}`).join(','));
  q.set('h', [...Object.values(view.layers), { id: 'eeg', ...view.eeg }].map(l => `${l.id}:${l.visible ? Math.round(l.opacity * 100) : 0}:${l.color.slice(1)}`).join(','));
  const M = view.muscles; if (M.visible) q.set('mus', `${M.hidden.size ? index.muscles.filter((m, i) => !M.hidden.has(i)).map(m => m.id).join(',') : 1}${M.opacity < 0.995 ? ':' + Math.round(M.opacity * 100) : ''}`);
  const X = view.ecog; if (X.visible && X.list) { q.set('ecog', X.hidden.size ? X.list.filter((e, n) => !X.hidden.has(n)).map(e => e.id).join(',') : 1); if (X.pick >= 0) q.set('ep', X.all[X.pick].id); if (!X.tags) q.set('en', 0); }
  if (view.eeg.set) q.set('e', names().join(','));
  if (view.eeg.pick >= 0) q.set('c', view.contacts[view.eeg.pick].name); if (!view.eeg.tags) q.set('n', 0); if (view.headSlices) q.set('hs', 1);
  q.set('v', [view.az, view.el, view.dist].map(Math.round).join(','));
  AXES.forEach(([k]) => view.slices[k] !== null && q.set(k, view.slices[k])); if (view.mirror) q.set('m', 1);
  return location.origin + location.pathname + '?' + q.toString().replace(/%3A/g, ':').replace(/%2C/g, ',').replace(/%7E/g, '~');
}
function savePicture() {
  view.moving = false; view.draw(2); const s = view.canvas, o = document.createElement('canvas'), g = o.getContext('2d'); o.width = s.width; o.height = s.height; g.drawImage(s, 0, 0); view.invalidate();
  const u = s.width / view.w; g.scale(u, u); g.font = '600 13px system-ui, sans-serif'; g.textBaseline = 'middle'; const ink = view.bg === '#ffffff' ? '#111' : '#fff';
  let y = 20;
  for (const [n, c, t] of legendRows()) { g.fillStyle = ink; g.fillText(n, 14, y, 150); const l = g.createLinearGradient(170, 0, 270, 0); COLORMAPS[c][1].forEach((k, i, a) => l.addColorStop(i / (a.length - 1), k)); g.fillStyle = l; g.fillRect(170, y - 5, 100, 10); g.fillStyle = ink; g.fillText(t, 278, y); y += 20; }
  for (const r of shownRegions.values()) if (r.visible) { g.fillStyle = r.color; g.fillRect(14, y - 6, 12, 12); g.fillStyle = ink; g.fillText(r.name, 32, y); y += 20; }
  if (view.muscles.visible) index.muscles.forEach((m, i) => { if (view.muscles.hidden.has(i)) return; g.fillStyle = m.color; g.fillRect(14, y - 6, 12, 12); g.fillStyle = ink; g.fillText(m.name, 32, y); y += 18; });
  if (view.ecog.visible) view.ecog.list.forEach((e, n) => { if (view.ecog.hidden.has(n)) return; g.fillStyle = e.color; g.beginPath(); g.arc(20, y, 6, 0, 7); g.fill(); g.fillStyle = ink; g.fillText(`${e.id}: ${e.name}`, 32, y); y += 18; });
  o.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'brain-3d.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
}

async function start() {
  try { view = new Viewer($('b3-canvas')); } catch (e) { $('b3-stage').innerHTML = '<p class="b3-none">This viewer needs WebGL 2, which this browser has switched off or does not support. Use a current version of Chrome, Edge, Firefox or Safari, or see the same functions as flat maps on the <a href="../functions/">fMRI functions</a> page.</p>'; return; }
  view.repackReady = () => { const all = view.maps; view.maps = all.filter(m => m.data); view.repack(); view.maps = all; legend(); };
  view.listeners.push(compass, placeMarker); mouse(view.canvas);
  try { [index, layers] = await Promise.all(['index.json', 'layers.json'].map(async f => { const a = await fetch(BASE + f); if (!a.ok) throw new Error(f); return a.json(); })); } catch (e) { failed(e); return; }
  const groups = [...new Set(index.regions.map(r => r.group))];
  $('b3-rlist').innerHTML = groups.map(g => `<div class="b3-group"><h4>${g} <button type="button" class="b3-all" data-group="${g}" aria-label="Show all: ${g}">all</button></h4>${index.regions.filter(r => r.group === g).map(r => `<button type="button" class="b3-chip" data-region="${r.id}" aria-pressed="false"><i style="background:${r.color}"></i>${esc(r.name)}</button>`).join('')}</div>`).join('');
  $('b3-set').innerHTML = Object.entries(SETS).map(([k, v]) => `<option value="${k}">${v.menu}</option>`).join(''); $('b3-set').addEventListener('change', e => openData(e.target.value));
  $('b3-list').addEventListener('change', e => { const X = view.ecog; if (e.target.id === 'b3-ec-tags') X.tags = e.target.checked; else if (e.target.dataset.ec) { const n = +e.target.dataset.ec; if (!X.visible) { X.visible = true; X.hidden = new Set(X.list.keys()); } e.target.checked ? X.hidden.delete(n) : X.hidden.add(n); if (X.all[X.pick]?.e === n) X.pick = -1; } else return; syncEcog(); });
  $('b3-list').addEventListener('click', e => {
    const X = view.ecog, w = e.target.closest('[data-ecc]'), a = e.target.closest('[data-ec-all]'), o = e.target.closest('[data-region]');
    if (w) { chooseEcog(+w.dataset.ecc === X.pick ? -1 : +w.dataset.ecc); return; } if (e.target.closest('#b3-ecard .b3-x')) { chooseEcog(-1); return; }
    if (a) { X.visible = true; X.hidden = new Set(a.dataset.ecAll ? [] : X.list.keys()); if (X.hidden.size) X.pick = -1; syncEcog(); return; }
    if (o) { if (shownRegions.has(o.dataset.region)) removeRegion(o.dataset.region); else { if (!view.mirror) $('b3-mirror').click(); addRegion(o.dataset.region); } return; } // outlines were traced on the left; these contacts are on the right
    const b = e.target.closest('.b3-chip'); if (!b) return; const k = b.dataset.map, l = b.dataset.layer;
    if (k) { const m = view.maps.find(m => m.id === k); m ? removeMap(m) : addMap(k); } else if (view.layer && view.layer.set === openSet && view.layer.name === l) clearLayer(); else showLayer(openSet, l, view.layer && view.layer.set === openSet ? { style: view.layer.style, opacity: view.layer.opacity } : {});
  });
  $('b3-find').addEventListener('input', filterList); $('b3-find').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); findEnter(); } });
  document.querySelectorAll('[role=tab]').forEach((b, i, all) => { b.addEventListener('click', () => tab(b.dataset.tab)); b.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = all[(i + d + all.length) % all.length]; tab(n.dataset.tab); n.focus(); } }); });
  $('b3-rlist').addEventListener('click', e => {
    const a = e.target.closest('[data-group]'), b = e.target.closest('[data-region]');
    if (a) { const g = index.regions.filter(r => r.group === a.dataset.group), all = g.every(r => shownRegions.has(r.id)); g.forEach(r => all ? removeRegion(r.id) : addRegion(r.id)); }
    if (b) shownRegions.has(b.dataset.region) ? removeRegion(b.dataset.region) : addRegion(b.dataset.region);
  });
  $('b3-fclear').addEventListener('click', () => { [...view.maps].forEach(removeMap); if (view.layer) clearLayer(); }); $('b3-rclear').addEventListener('click', () => [...shownRegions.keys()].forEach(removeRegion));
  $('b3-readout').addEventListener('click', e => { const b = e.target.closest('[data-show]'), k = e.target.closest('[data-go-contact]'); if (k) { chooseContact(+k.dataset.goContact, true); tab('eeg'); return; } if (b) { addRegion(b.dataset.show); b.outerHTML = `<span>${b.textContent.replace(' +', '')}</span>`; } });

  const q = new URLSearchParams(location.search), num = (k, d) => q.has(k) && Number.isFinite(+q.get(k)) ? +q.get(k) : d;
  if (q.has('s')) { view.layers.brain.opacity = clamp(num('s', 30), 0, 100) / 100; view.layers.scalp.visible = view.layers.eyes.visible = view.eeg.visible = false; } // links made before the head was added
  for (const t of (q.get('h') || '').split(',')) { const [id, o, c] = t.split(':'), l = id === 'eeg' ? view.eeg : view.layers[id]; if (!l || !Number.isFinite(+o)) continue; l.visible = +o > 0; if (+o > 0) l.opacity = clamp(+o, 0, 100) / 100; if (/^[0-9a-f]{6}$/i.test(c || '')) l.color = '#' + c; }
  if (q.get('n') === '0') view.eeg.tags = false; if (q.get('hs') === '1') view.headSlices = true;
  // short links from other pages: ?e=Fz,Cz (a montage), ?c=Cz (one contact), ?r=caudate (outlines), ?f=memory or ?g=genes~DRD2 (a map), &mus=1 or &mus=temporalis,masseter (muscles), ?ecog=1 or ?ecog=RAHD,RPHD&ep=RAHD4 (intracranial contacts, one chosen), &t=eeg (tab)
  const mus = (q.get('mus') || '').split(':'), forEEG = q.has('e') || q.has('c') || q.has('mus') || q.get('t') === 'eeg', short = !q.has('h') && !q.has('s');
  if (short) { view.eeg.visible = forEEG; if (forEEG) { view.layers.scalp.visible = view.layers.eyes.visible = true; if (!q.has('v')) { view.dist = 590; view.az = 125; view.el = q.has('mus') ? 12 : 28; } } }
  if (q.has('ecog') && !q.has('v') && !forEEG) { view.az = 28; view.el = 6; view.dist = 440; view.target.set(8, -12, 2); }
  view.mirror = q.get('m') === '1';
  const v = (q.get('v') || '').split(',').map(Number); if (v.length === 3 && v.every(Number.isFinite)) { view.az = v[0]; view.el = clamp(v[1], -89.9, 89.9); view.dist = clamp(v[2], 90, 1100); }
  if (mus[0] && mus[0] !== '0') { const ids = mus[0].split(','), M = view.muscles; if (+mus[1]) M.opacity = clamp(+mus[1], 5, 100) / 100; if (index.muscles.some(m => ids.includes(m.id))) index.muscles.forEach((m, i) => { if (!ids.includes(m.id)) M.hidden.add(i); }); if (!q.has('v')) wide(); else if (view.dist >= 560) view.target.set(0, -17, -24); }
  const cards = {}; for (const id of ['brain', 'scalp', 'skull', 'eyes']) $('b3-layers').append(cards[id] = layerCard(view.layers[id], id === 'skull' || id === 'scalp' ? () => loadShell(id) : null));
  view.setEyes(index.eyes); view.setContacts(index.eeg);
  $('b3-mus-list').innerHTML = [...new Set(index.muscles.map(m => m.group))].map(g => `<div class="b3-group"><h4>${g}</h4>${index.muscles.map((m, i) => m.group === g ? muscleChip(i) : '').join('')}</div>`).join('') + `<div class="b3-group"><h4>Eyes</h4>${eyeChip()}</div>`;
  $('b3-t-eeg').addEventListener('click', e => { const m = e.target.closest('[data-muscle]'); if (m) toggleMuscle(+m.dataset.muscle); if (e.target.closest('[data-eyes]')) { const c = cards.eyes.querySelector('.b3-eye input'); c.click(); syncMuscles(); } });
  $('b3-mus-show').addEventListener('change', e => showMuscles(e.target.checked));
  $('b3-mus-opacity').append(slider('Opacity', 5, 100, 1, view.muscles.opacity * 100, pct, x => { view.muscles.opacity = x / 100; view.muscles.visible ? view.styleMuscles() : showMuscles(true); }));
  $('b3-elist').innerHTML = view.contacts.map(c => `<button type="button" class="b3-chip" data-contact="${c.i}" aria-pressed="false">${c.name}</button>`).join('');
  $('b3-elist').addEventListener('click', e => { const b = e.target.closest('[data-contact]'); if (b) { const i = +b.dataset.contact; chooseContact(i === view.eeg.pick ? -1 : i, true); } });
  $('b3-contact').addEventListener('click', e => { if (e.target.closest('.b3-x')) chooseContact(-1); const u = e.target.closest('[data-use]'); if (u) { toggleInMontage(+u.dataset.use); return; } const b = e.target.closest('[data-region]'); if (b) shownRegions.has(b.dataset.region) ? removeRegion(b.dataset.region) : addRegion(b.dataset.region); });
  showMontage(q.get('e') ? q.get('e').split(/[ ,]+/) : null); if (view.eeg.set && !view.eeg.set.size) showMontage(null);
  $('b3-montage').addEventListener('change', e => { if (e.target.value !== 'own') showMontage(e.target.value ? MONTAGES[e.target.value].split(' ') : null); if (view.eeg.pick >= 0) chooseContact(view.eeg.pick); if (!E.visible) show.click(); });
  $('b3-under').addEventListener('click', e => { const b = e.target.closest('[data-region]'); if (b) shownRegions.has(b.dataset.region) ? removeRegion(b.dataset.region) : addRegion(b.dataset.region); });
  const E = view.eeg, show = $('b3-eeg-show'), tags = $('b3-eeg-tags'), ecol = $('b3-eeg-color'); show.checked = E.visible; tags.checked = E.tags; ecol.value = E.color;
  show.addEventListener('change', () => { E.visible = show.checked; view.invalidate(); }); tags.addEventListener('change', () => { E.tags = tags.checked; view.invalidate(); }); ecol.addEventListener('input', () => { E.color = ecol.value; view.invalidate(); });
  $('b3-eeg-opacity').append(slider('Opacity', 0, 100, 1, E.opacity * 100, pct, x => { E.opacity = x / 100; if (!E.visible) show.click(); }));
  for (const [k, name, lo, hi] of AXES) {
    const l = document.createElement('div'); l.className = 'b3-slide';
    l.innerHTML = `<label><input type="checkbox"> ${name}</label><input type="range" min="${lo}" max="${hi}" step="1" value="${k === 'x' ? -24 : k === 'y' ? -18 : 0}" disabled aria-label="${name} position in mm"><output>off</output>`;
    const [box, range] = l.querySelectorAll('input'); sliceUI[k] = { box, range, out: l.querySelector('output') };
    box.addEventListener('change', () => setSlice(k, box.checked ? +range.value : null)); range.addEventListener('input', () => setSlice(k, +range.value));
    $('b3-slices').append(l); if (q.has(k)) setSlice(k, clamp(Math.round(num(k, 0)), lo, hi));
  }
  view.listeners.push(quick);
  document.querySelector('.b3-quick').addEventListener('click', e => {
    const b = e.target.closest('[data-quick]'); if (!b) return; const k = b.dataset.quick, on = b.getAttribute('aria-pressed') !== 'true', set = id => { const c = cards[id].querySelector('.b3-eye input'); if (c.checked !== on) c.click(); };
    if (k === 'head') { set('scalp'); set('eyes'); if (on && view.dist < 560) { view.dist = 590; view.move(); } } else if (k === 'skull') set('skull'); else if (k === 'muscles') showMuscles(on); else if (k === 'ecog') { showEcog(on, true); if (on) { if (openSet !== 'ecog') openData('ecog'); tab('data'); } } else if (k === 'eeg') { if (show.checked !== on) show.click(); if (on && !view.layers.scalp.visible) set('scalp'); if (on && view.dist < 560) { view.dist = 590; view.move(); } if (!on && view.eeg.pick >= 0) chooseContact(-1); }
    else if (on) setSlice('x', 0); else AXES.forEach(([a]) => view.slices[a] !== null && setSlice(a, null));
  });
  const tick = (id, key, then) => { const c = $(id); c.checked = view[key]; c.addEventListener('change', () => { view[key] = c.checked; then?.(); view.invalidate(); }); };
  tick('b3-cut', 'cut'); tick('b3-paint', 'paint'); tick('b3-mirror', 'mirror', () => shownRegions.forEach(r => view.styleRegion(r)));
  const hs = $('b3-headslice'); hs.checked = view.headSlices; const getHead = () => view.headSlices && AXES.some(([k]) => view.slices[k] !== null) && view.needHead().catch(failed);
  hs.addEventListener('change', () => { view.headSlices = hs.checked; getHead(); view.invalidate(); }); $('b3-slices').addEventListener('change', getHead); getHead();
  $('b3-light').addEventListener('change', e => { view.bg = e.target.checked ? '#ffffff' : '#0b1827'; $('b3-stage').classList.toggle('light', e.target.checked); view.invalidate(); });
  $('b3-views').innerHTML = Object.keys(VIEWS).map(n => `<button type="button" data-view="${n}">${n}</button>`).join('');
  $('b3-views').addEventListener('click', e => { const n = e.target.dataset.view; if (n) turn(...VIEWS[n]); });
  $('b3-home').addEventListener('click', home);
  $('b3-pan').addEventListener('click', e => e.currentTarget.setAttribute('aria-pressed', String(!panMode())));
  $('b3-full').addEventListener('click', () => document.fullscreenElement ? document.exitFullscreen() : $('b3').requestFullscreen?.());
  if (!$('b3').requestFullscreen) $('b3-full').hidden = true;
  $('b3-save').addEventListener('click', savePicture);
  $('b3-link').addEventListener('click', async () => { const u = link(); try { await navigator.clipboard.writeText(u); status('Link copied. It opens this same view.'); } catch { history.replaceState(null, '', u); status('The address bar now holds the link to this view.'); } });

  const brain = once('brain.mesh.gz', b => addFolds(meshGeometry(b, index.brain.vertices, index.brain.triangles))).then(g => { view.setShell('brain', g); if (view.layer) view.styleLayer(); });
  const shells = ['skull', 'scalp'].filter(id => view.op(id) > 0).map(loadShell);
  const ec = q.get('ecog'), wantEcog = ec && ec !== '0' ? showEcog(true).then(() => { const X = view.ecog, l = ec.split(','); if (!X.list) return; if (X.list.some(e => l.includes(e.id))) X.list.forEach((e, n) => { if (!l.includes(e.id)) X.hidden.add(n); }); if (q.get('en') === '0') X.tags = false; }) : null;
  const first = mus[0] && mus[0] !== '0' ? [showMuscles(true)] : [];
  if (wantEcog) first.push(wantEcog);
  for (const s of (q.has('f') ? q.get('f') : q.has('g') || q.has('r') || wantEcog || forEEG ? '' : 'memory').split(',').filter(Boolean)) { const [id, c, o, t, w] = s.split(':'); first.push(addMap(id, { cmap: c, opacity: o && +o >= 0 ? clamp(+o, 0, 100) / 100 : undefined, thr: +t || undefined, near: +w || undefined })); }
  for (const s of (q.get('r') || '').split(',').filter(Boolean)) { const [id, o] = s.split(':'); first.push(addRegion(id, { opacity: +o ? clamp(+o, 5, 100) / 100 : undefined })); }
  const g = (q.get('g') || '').split('~'), set = SETS[q.get('set')] ? q.get('set') : SETS[g[0]] ? g[0] : wantEcog ? 'ecog' : first.length && (q.get('f') || '').startsWith('pet.') ? 'pet' : 'fmri', n = i => g[i] && Number.isFinite(+g[i]) ? +g[i] : undefined;
  if (SETS[g[0]] && !SETS[g[0]].voxel && g[1]) first.push(brain.then(() => showLayer(g[0], g[1], { cmap: g[2], opacity: n(3) === undefined ? undefined : clamp(n(3), 5, 100) / 100, thr: n(4), hi: n(5), style: g[6], from: n(7) })));
  openData(set); chips(); if (['data', 'regions', 'eeg', 'view'].includes(q.get('t'))) tab(q.get('t')); else if (q.has('e') || q.has('mus')) tab('eeg');
  try { await Promise.all([brain, ...shells, ...first]); $('b3-loading').hidden = true; view.draw(); const c = view.contacts.findIndex(c => c.name === q.get('c')); if (c >= 0) { chooseContact(c); tab('eeg'); } if (wantEcog) { syncEcog(); const w = view.ecog.all.findIndex(c => c.id === q.get('ep')); if (w >= 0) chooseEcog(w); } $('b3').dataset.ready = '1'; } catch (e) { $('b3-loading').textContent = 'The brain could not be loaded. Reload the page to try again.'; failed(e); }
  window.brain3d = view; // for tests and the curious
}
start();
