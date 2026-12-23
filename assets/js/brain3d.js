// 3D brain viewer (data/brain-3d/): fMRI maps, brain regions, the head and the EEG contacts on one MNI152 brain.
//
// How it draws, back to front, only when something changes:
//   1. cross-sections and region surfaces go to an off-screen image with depth;
//   2. a ray through each pixel walks the fMRI volume up to that depth. Each stretch of a ray that stays above a
//      map's threshold becomes one layer, colored by the largest z along it, so opacity means what it says;
//   3. the brain surface goes on top, with the activity just beneath it painted on, then skull and scalp;
//   4. the EEG contacts on the near side come last (those on the far side belong to step 1).
// Up to 8 maps share two RGBA 3D textures, so 4 maps cost one texture read. While the view moves it draws
// fewer pixels and longer steps, then redraws sharply.
// Coordinates are MNI millimeters: x < 0 left, y > 0 front, z > 0 up. Data: tools/build_brain3d.py.
// SPDX-License-Identifier: MIT
import * as THREE from '../vendor/three-0.160.1/three.module.min.js';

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
const ADD_ORDER = ['reds', 'greens', 'purples', 'oranges', 'teals', 'pinks', 'blues', 'hot'];
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const gradient = c => `linear-gradient(90deg, ${COLORMAPS[c][1].join(', ')})`;
function colorAt(cmap, t) {
  const s = COLORMAPS[cmap][1], x = clamp(t, 0, 1) * (s.length - 1), i = Math.min(s.length - 2, Math.floor(x));
  const a = rgb(s[i]), b = rgb(s[i + 1]);
  return a.map((v, k) => v + (b[k] - v) * (x - i));
}

const VIEWS = { Left: [180, 0], Right: [0, 0], Front: [90, 0], Back: [-90, 0], Top: [-90, 89.9], Bottom: [90, -89.9] };
const HOME = { az: 152, el: 14, dist: 590, target: [0, -15, 10] };
const AXES = [['x', 'Left–right', -88, 88], ['y', 'Back–front', -120, 90], ['z', 'Bottom–top', -71, 102]];
const D = [79, 95, 79], LO = [-78, -112, -72], N = D[0] * D[1] * D[2]; // 2 mm grid of the maps; mm of its first voxel
const LAYERS = { // the shells, inside out, and the eyes
  brain: { name: 'Brain', color: '#e6d6c9', opacity: 0.3, visible: true },
  eyes: { name: 'Eyes', color: '#ffffff', opacity: 1, visible: true },
  skull: { name: 'Skull', color: '#e9e0c8', opacity: 0.35, visible: false },
  scalp: { name: 'Head (scalp)', color: '#d9a98c', opacity: 0.12, visible: true },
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

let index = null;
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
uniform float uThr[8], uHi[8], uOp[8];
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
in float fold; out vec3 vP; out vec3 vN; out float vFold; invariant gl_Position;
void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = mat3(modelMatrix) * normal; vFold = fold;
  gl_Position = projectionMatrix * viewMatrix * w; }`;
const SLICE_FRAG = COMMON + /* glsl */`
uniform sampler3D anat, headVol; uniform float uAnat, uHead; in vec3 vP; out vec4 o;
void main() {
  if (uAnat < .5) discard;
  vec3 q = (vP - LO + .5) / vec3(157., 189., 158.), h = (vP - vec3(-96., -134., -72.) + 1.) / vec3(196., 232., 180.);
  bool inBrain = all(greaterThan(q, vec3(0.))) && all(lessThan(q, vec3(1.)));
  float g = inBrain ? texture(anat, q).r * 2. : 0.;
  if (g < .12) { g = uHead > .5 && all(greaterThan(h, vec3(0.))) && all(lessThan(h, vec3(1.))) ? texture(headVol, h).r * 1.9 : 0.; if (g < .03) discard; }
  vec3 c = vec3(pow(g, 1.15));
  float v[8]; values(vP, v);
  for (int k = 0; k < uN; k++) if (v[k] >= uThr[k]) c = mix(c, mapColor(k, v[k]), uOp[k]);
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
      if (v[k] >= uThr[k] && !cut) {
        if (top[k] == 0.) {                      // entering: find the edge, light it by its slope
          float lo = max(t - uStep, t0), hi = min(t, t1);
          for (int j = 0; j < 4; j++) { float m = .5 * (lo + hi); if (one(uCam + dir * m, k) >= uThr[k]) hi = m; else lo = m; }
          vec3 e = uCam + dir * hi; vec2 h = vec2(1.6, 0.);
          vec3 g = vec3(one(e + h.xyy, k) - one(e - h.xyy, k), one(e + h.yxy, k) - one(e - h.yxy, k), one(e + h.yyx, k) - one(e - h.yyx, k));
          float s = length(g);
          lit[k] = s > 1e-4 ? .5 + .55 * max(dot(g / s, dir), 0.) : .9;
        }
        top[k] = max(top[k], v[k]);
      }
      if (top[k] > 0. && (v[k] < uThr[k] || cut || end)) {
        col += left * uOp[k] * mapColor(k, top[k]) * lit[k]; left *= 1. - uOp[k]; top[k] = 0.;
      }
    }
    if (end || left < .02) break;
    t += uStep;
  }
  o = vec4(col + left * bg, 1.);
}`;
const SHELL_FRAG = COMMON + /* glsl */`
uniform sampler2D tDepth; uniform float uAlpha; uniform bool uPaint; uniform vec3 uTint; in vec3 vP; in vec3 vN; in float vFold; out vec4 o;
void main() {
  if (gl_FragCoord.z > texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).r + 2e-5) discard;
  if (cutAway(vP)) discard;
  vec3 n = normalize(vN), e = normalize(uCam - vP); float d = max(dot(n, e), 0.);
  vec3 c = uTint * mix(vec3(1.), vec3(.52, .49, .5), vFold);
  float solid = uAlpha * uAlpha * uAlpha, a = mix(uAlpha * mix(2.2, .55, sqrt(d)), 1., solid);
  if (uPaint && uN > 0) {
    float m[8], v[8]; for (int k = 0; k < 8; k++) m[k] = 0.;
    for (int s = 0; s < 5; s++) { values(vP - n * float(s) * 1.6, v); for (int k = 0; k < uN; k++) m[k] = max(m[k], v[k]); }
    for (int k = 0; k < uN; k++) c = mix(c, mapColor(k, m[k]), uOp[k] * smoothstep(uThr[k] - .012, uThr[k] + .006, m[k]));
  }
  c *= mix(.8 + .25 * d, .42 + .62 * d, solid);
  o = vec4(c, clamp(a, 0., 1.));
}`;

const EYE_FRAG = /* glsl */`
precision highp float; uniform vec3 uColor, uCam, uCenter; uniform float uAlpha; in vec3 vP; in vec3 vN; out vec4 o;
void main() { vec3 n = normalize(vP - uCenter), e = normalize(uCam - vP); float f = n.y, d = max(dot(n, e), 0.);
  vec3 c = mix(uColor, vec3(.33, .2, .11), smoothstep(.885, .895, f)); c = mix(c, vec3(.02), smoothstep(.975, .981, f));
  o = vec4(c * (.45 + .6 * d) + vec3(.35) * pow(max(dot(n, normalize(e + vec3(.2, .1, .4))), 0.), 60.), uAlpha); }`;
// EEG contacts: discs, name tags of a fixed size on the screen, and the glow of the chosen one. uSide 1 = near side only, -1 = far side;
// the chosen contact is always drawn with the near ones, so it shows from any direction.
const DISC_VERT = /* glsl */`
in vec3 iAt, iOut; in float iId; uniform vec3 uCam; uniform float uSide, uPick; out vec3 vN; out vec3 vP; flat out float vPick;
void main() { vec3 a = normalize(abs(iOut.z) < .9 ? cross(iOut, vec3(0., 0., 1.)) : cross(iOut, vec3(1., 0., 0.))), b = cross(iOut, a);
  mat3 m = mat3(a, b, iOut); vPick = iId == uPick ? 1. : 0.; vP = iAt + m * (position * vec3(1. + .3 * vPick, 1. + .3 * vPick, 1.)); vN = m * normal;
  gl_Position = (vPick > .5 ? uSide : dot(iOut, uCam - iAt) * uSide) > 0. ? projectionMatrix * viewMatrix * vec4(vP, 1.) : vec4(2., 2., 2., 1.); }`;
const DISC_FRAG = /* glsl */`
precision highp float; uniform vec3 uColor, uCam; uniform float uAlpha; in vec3 vN; in vec3 vP; flat in float vPick; out vec4 o;
void main() { float d = abs(dot(normalize(vN), normalize(uCam - vP))); vec3 c = mix(uColor * (.45 + .6 * d), vec3(1., .86, .3), vPick); o = vec4(c, max(uAlpha, vPick)); }`;
const TAG_VERT = /* glsl */`
in vec3 iAt, iOut; in float iId; uniform vec3 uCam; uniform float uSide, uPick; uniform vec2 uView; out vec2 vUv; flat out float vPick;
void main() { vPick = iId == uPick ? 1. : 0.; vec4 p = projectionMatrix * viewMatrix * vec4(iAt + iOut * 5., 1.);
  p.xy += position.xy * vec2(34., 17.) * (1. + .3 * vPick) / uView * 2. * p.w; p.z -= vPick * .002 * p.w;
  vUv = (vec2(mod(iId, 8.), 3. - floor(iId / 8.)) + uv) / vec2(8., 4.);
  gl_Position = (vPick > .5 ? uSide : dot(iOut, uCam - iAt) * uSide) > 0. ? p : vec4(2., 2., 2., 1.); }`;
const TAG_FRAG = /* glsl */`
precision highp float; uniform sampler2D tags; uniform float uAlpha, uSide; in vec2 vUv; flat in float vPick; out vec4 o;
void main() { vec4 t = texture(tags, vUv); vec3 c = mix(mix(vec3(.02, .1, .17), vec3(1.), t.r), mix(vec3(1., .86, .3), vec3(.05), t.r), vPick);
  o = vec4(c, t.a * max(uSide > 0. ? sqrt(uAlpha) : .6 * sqrt(uAlpha), vPick)); if (o.a < .02) discard; }`;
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
    this.eeg = { visible: true, tags: true, opacity: 1, color: '#24b3ff', pick: -1 };
    this.headSlices = false;
    this.packA = tex3(new Uint8Array(N * 4), D, THREE.RGBAFormat);
    this.packB = tex3(new Uint8Array(4), [1, 1, 1], THREE.RGBAFormat);
    this.lut = new THREE.DataTexture(new Uint8Array(256 * MAX * 4), 256, MAX); this.lut.minFilter = this.lut.magFilter = THREE.LinearFilter; this.lut.needsUpdate = true;
    this.shared = {
      volA: { value: this.packA }, volB: { value: this.packB }, lut: { value: this.lut }, uN: { value: 0 },
      uThr: { value: new Array(MAX).fill(1) }, uHi: { value: new Array(MAX).fill(1) }, uOp: { value: new Array(MAX).fill(0) },
      uCut: { value: new THREE.Vector3() }, uCutSign: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() },
    };
    this.rt = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    const mat = (vertexShader, fragmentShader, uniforms, opt = {}) =>
      new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: { ...this.shared, ...uniforms }, ...opt });
    this.mat = mat;
    this.inside = new THREE.Scene(); this.shells = {}; this.front = new THREE.Scene(); this.full = new THREE.Scene();
    this.anat = { value: null }; this.hasAnat = { value: 0 }; this.headTex = { value: null }; this.hasHead = { value: 0 };
    this.planes = {};
    for (const [a] of AXES) {
      const g = new THREE.PlaneGeometry(1, 1), i = 'xyz'.indexOf(a), P = g.attributes.position;
      const lo = [-96, -134, -72], hi = [98, 98, 106], [u, w] = [0, 1, 2].filter(k => k !== i);
      for (let n = 0; n < 4; n++) { const c = [0, 0, 0]; c[u] = P.getX(n) < 0 ? lo[u] : hi[u]; c[w] = P.getY(n) < 0 ? lo[w] : hi[w]; P.setXYZ(n, ...c); }
      const m = new THREE.Mesh(g, mat(VERT, SLICE_FRAG, { anat: this.anat, uAnat: this.hasAnat, headVol: this.headTex, uHead: this.hasHead }, { side: THREE.DoubleSide }));
      m.visible = false; m.frustumCulled = false; this.planes[a] = m; this.inside.add(m);
    }
    this.vol = mat('out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', VOLUME_FRAG, {
      tColor: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture }, uInv: { value: new THREE.Matrix4() },
      uMin: { value: new THREE.Vector3() }, uMax: { value: new THREE.Vector3() }, uStep: { value: 1 }, uDraw: { value: false },
    }, { depthTest: false, depthWrite: false });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.vol); quad.frustumCulled = false; this.full.add(quad);
    this.view = { value: new THREE.Vector2(1, 1) };
    this.ray = new THREE.Raycaster();
    new ResizeObserver(() => this.invalidate()).observe(canvas.parentElement);
    canvas.addEventListener('webglcontextrestored', () => this.invalidate());
  }

  /** The brain, skull or scalp surface. */
  setShell(id, g) {
    const u = { tDepth: { value: this.rt.depthTexture }, uAlpha: { value: 1 }, uPaint: { value: false }, uTint: { value: new THREE.Vector3() } };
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
  setContacts(list) {
    this.contacts = list.map((c, i) => ({ ...c, i, p: new THREE.Vector3(...c.at), n: new THREE.Vector3(...c.out), b: new THREE.Vector3(...c.brain) }));
    const inst = g => { const o = new THREE.InstancedBufferGeometry(); o.index = g.index; for (const k in g.attributes) o.setAttribute(k, g.attributes[k]);
      o.setAttribute('iAt', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(c => c.at)), 3)); o.setAttribute('iOut', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(c => c.out)), 3));
      o.setAttribute('iId', new THREE.InstancedBufferAttribute(new Float32Array(list.map((c, i) => i)), 1)); o.instanceCount = list.length; return o; };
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
    if (on.length > 4 && this.packB.image.data.length === 4) {
      this.packB.dispose(); this.packB = this.tex3(new Uint8Array(n * 4), D, THREE.RGBAFormat); this.shared.volB.value = this.packB;
    }
    [this.packA, this.packB].forEach((t, s) => {
      const d = t.image.data; if (d.length === 4) return;
      for (let c = 0; c < 4; c++) { const v = on[s * 4 + c]?.data; for (let i = 0, j = c; i < n; i++, j += 4) d[j] = v ? v[i] : 0; }
      t.needsUpdate = true;
    });
    this.restyle();
  }

  /** Thresholds, opacity and colormaps. */
  restyle() {
    const S = this.shared, on = this.active || [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    S.uN.value = on.length;
    on.forEach((m, k) => {
      S.uThr.value[k] = Math.max(m.thr / m.max, 0.004); S.uHi.value[k] = m.hi / m.max; S.uOp.value[k] = m.opacity;
      for (let i = 0; i < 256; i++) { const c = colorAt(m.cmap, i / 255), j = (k * 256 + i) * 4; this.lut.image.data.set([c[0], c[1], c[2], 255], j); }
      if (m.boxAt !== m.thr) { m.box = extent(m.data, m.thr / m.max * 255); m.boxAt = m.thr; }
      for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], m.box[0][a]); hi[a] = Math.max(hi[a], m.box[1][a]); }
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
      const e = this.eeg, on = e.pick >= 0, hide = this.op('scalp') > 0.9 && !this.anyCut();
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
    this.r.render(this.full, this.cam);
    for (const id of ['brain', 'skull', 'scalp']) {
      const s = this.shells[id], a = this.op(id); if (!s || a < 0.005) continue;
      s.u.uAlpha.value = a; s.u.uTint.value.set(...rgb(this.layers[id].color).map(v => v / 255)); s.u.uPaint.value = id === 'brain' && this.paint;
      this.r.render(s.scene, this.cam);
      if (a < 0.995) this.r.clearDepth(); // a see-through layer hides nothing outside it
    }
    if (this.contacts && this.eeg.visible) { this.r.clearDepth(); this.r.render(this.front, this.cam); }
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
    AXES.forEach(([k], i) => {
      if (this.slices[k] === null || !this.anatData) return;
      const t = (this.slices[k] - o.getComponent(i)) / d.getComponent(i), p = at(t);
      if (t > 0 && this.anatAt(p) > 14) hits.push({ t, p, kind: 'slice' });
    });
    for (const id of ['brain', 'skull', 'scalp']) {
      const s = this.shells[id]; if (!s || this.op(id) < (id === 'brain' ? 0.05 : 0.7)) continue; // look through a thin skull or scalp
      const h = this.ray.intersectObject(s.mesh).find(h => !this.cutAway(h.point));
      if (h) hits.push({ t: h.distance, p: h.point, n: h.face.normal, kind: id === 'brain' ? 'surface' : id });
    }
    if (this.hasVolume) {
      const near = Math.min(...hits.filter(h => h.kind !== 'surface').map(h => h.t), 1e9);
      const b = new THREE.Box3(this.vol.uniforms.uMin.value, this.vol.uniforms.uMax.value), s = this.ray.ray.intersectBox(b, new THREE.Vector3());
      if (s) {
        let top = null, m = null;
        for (let t = b.containsPoint(o) ? 0 : s.distanceTo(o); t < near; t += 0.5) {
          const p = at(t); if (!b.containsPoint(p.clone().clamp(b.min, b.max)) || p.distanceTo(p.clone().clamp(b.min, b.max)) > 1) break;
          const out = this.cutAway(p);
          m ||= !out && this.active.find(a => a.opacity > 0.05 && a.z(p) >= a.thr);
          if (m) { const z = out ? 0 : m.z(p); if (z < m.thr) break; if (!top || z > top.z) top = { t: top ? top.t : t, z, p, kind: 'activity' }; }
        }
        if (top) hits.push(top);
      }
    }
    hits.sort((a, b) => a.t - b.t);
    const solid = hits[0];
    if (solid && solid.kind === 'surface' && this.op('brain') < 0.7) return hits[1] || solid; // look through the glass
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

// ------------------------------------------------------------------ the page
let view, labels = null, marker = null;
const fmt = n => String(n).replace('-', '−');
const mm = p => ['x', 'y', 'z'].map(k => `${k} ${fmt(Math.round(p[k]))}`).join(', ');
const status = (t, bad) => { const s = $('b3-status'); s.textContent = t; s.classList.toggle('error', !!bad); };
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const failed = e => { console.warn(e); status('That file could not be loaded. Check your connection and try again.', true); };

async function addMap(id, o = {}) {
  const info = index.fmri.maps.find(m => m.id === id);
  if (!info || view.maps.some(m => m.id === id)) return;
  if (view.maps.length >= MAX) { status(`Up to ${MAX} functions can be shown at once. Remove one first.`, true); return; }
  const used = new Set(view.maps.map(m => m.cmap));
  const m = { ...info, visible: true, opacity: o.opacity ?? 0.85, thr: clamp(o.thr ?? 3, 1, info.max - 0.2), hi: Math.round(info.max * 0.75 * 10) / 10, cmap: COLORMAPS[o.cmap] ? o.cmap : ADD_ORDER.find(c => !used.has(c)) || 'reds', data: null };
  m.hi = Math.max(m.hi, m.thr + 0.1);
  m.z = p => sample(m.data, m.max, p);
  view.maps.push(m); chips();
  try { m.data = await once(`fmri/${id}.vol.gz`); } catch (e) { view.maps = view.maps.filter(x => x !== m); chips(); failed(e); return; }
  if (!view.maps.includes(m)) return;
  view.repackReady(); mapCard(m); status('');
}
function removeMap(m) { view.maps = view.maps.filter(x => x !== m); $('card-f-' + m.id)?.remove(); view.repackReady(); chips(); }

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
  document.querySelectorAll('[data-map]').forEach(b => b.setAttribute('aria-pressed', view.maps.some(m => m.id === b.dataset.map)));
  document.querySelectorAll('[data-region]').forEach(b => b.setAttribute('aria-pressed', shownRegions.has(b.dataset.region)));
  $('b3-fcount').textContent = view.maps.length ? `${view.maps.length} shown` : ''; $('b3-rcount').textContent = shownRegions.size ? `${shownRegions.size} shown` : '';
  $('b3-fclear').hidden = !view.maps.length; $('b3-rclear').hidden = !shownRegions.size;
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
  h.querySelector('.b3-eye input').addEventListener('change', e => { item.visible = e.target.checked; card.classList.toggle('off', !item.visible); item.data ? view.repackReady() : view.styleRegion(item); });
  h.querySelector('.b3-x').addEventListener('click', off); card.append(h); return h;
}
function mapCard(m) {
  const c = document.createElement('div'); c.className = 'b3-card'; c.id = 'card-f-' + m.id;
  cardHead(c, m.name, '', m, () => removeMap(m));
  const bar = document.createElement('div'); bar.className = 'b3-bar';
  const redraw = () => { bar.innerHTML = `<span>z ${m.thr.toFixed(1)}</span><i style="background:${gradient(m.cmap)}"></i><span>${m.hi.toFixed(1)}${m.hi < m.max - 0.05 ? '+' : ''}</span>`; legend(); };
  const sel = document.createElement('label'); sel.className = 'b3-slide';
  sel.innerHTML = `<span>Colormap</span><select>${Object.entries(COLORMAPS).map(([k, v]) => `<option value="${k}"${k === m.cmap ? ' selected' : ''}>${v[0]}</option>`).join('')}</select>`;
  sel.querySelector('select').addEventListener('change', e => { m.cmap = e.target.value; view.restyle(); redraw(); });
  const hi = slider('Full color at', 1.5, m.max, 0.1, m.hi, v => 'z ' + v.toFixed(1), v => { m.hi = Math.max(v, m.thr + 0.1); view.restyle(); redraw(); });
  const more = document.createElement('details');
  more.innerHTML = `<summary>Strongest points and source</summary>`;
  more.append(hi);
  const t = document.createElement('div'); t.className = 'b3-peaks';
  t.innerHTML = `<table><caption>Click a row’s button to go there. Regions within 6 mm (10 mm where no outline covers the point), nearest first; right-side names use the mirrored left outlines.</caption><thead><tr><th>MNI x, y, z</th><th class="num">z</th><th>Near</th></tr></thead><tbody>${m.peaks.map((p, i) =>
    `<tr><td><button type="button" class="b3-go" data-i="${i}">${p.slice(0, 3).map(fmt).join(', ')}</button></td><td class="num">${p[3]}</td><td>${p[4].length ? (Math.abs(p[0]) <= 3 ? '' : p[0] < 0 ? 'Left: ' : 'Right: ') + p[4].map(n => esc(lower(index.regions[n].name))).join('; ') : 'no course region'}</td></tr>`).join('')}</tbody></table>
    <p class="small">${m.studies ? `Neurosynth term “${esc(m.name.toLowerCase())}”, ${m.studies.toLocaleString('en-US')} studies.` : `Neurosynth term “${esc(m.name.toLowerCase())}”.`} <a href="${m.url}" rel="noopener">Neurosynth page</a></p>`;
  t.addEventListener('click', e => { const b = e.target.closest('.b3-go'); if (b) goTo(m.peaks[b.dataset.i]); });
  more.append(t);
  c.append(bar, sel,
    slider('Opacity', 0, 100, 1, m.opacity * 100, pct, v => { m.opacity = v / 100; view.restyle(); }),
    slider('Threshold', 1, Math.floor((m.max - 0.2) * 10) / 10, 0.1, m.thr, v => 'z ' + v.toFixed(1), v => { m.thr = v; if (m.hi < v + 0.1) { m.hi = v + 0.1; hi.set(m.hi); } view.restyle(); redraw(); }));
  if (m.kept < 0.9) { const w = document.createElement('p'); w.className = 'b3-warn'; w.textContent = `${Math.round((1 - m.kept) * 100)}% of this map’s signal lies outside the base brain and is not shown.`; c.append(w); }
  c.append(more); $('b3-maps').append(c); redraw();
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

function chooseContact(i, look) {
  view.choose(i); const c = view.contacts[i], card = $('b3-contact');
  document.querySelectorAll('[data-contact]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.contact === i));
  card.hidden = !c; if (!c) { card.innerHTML = ''; return; }
  if (!view.eeg.visible) $('b3-eeg-show').click();
  marker = null; placeMarker();
  const p = c.p, text = `${c.name}: MNI ${mm(p)} mm`;
  card.innerHTML = `<div class="b3-head"><strong>${c.name}</strong><button type="button" class="b3-x" aria-label="Stop highlighting ${c.name}">✕</button></div>
    <p>On the scalp at ${mm(p)} mm. The nearest brain surface is <strong>${Math.round(c.gap)} mm</strong> away${c.near.length ? ', near:' : '.'}</p>
    ${c.near.map(n => { const r = index.regions[n]; return `<button type="button" class="b3-chip" data-region="${r.id}" aria-pressed="${shownRegions.has(r.id)}"><i style="background:${r.color}"></i>${esc(r.name)}</button>`; }).join(' ')}
    ${c.cap ? `<p class="b3-warn">Placed from the cap’s own layout, not from 10-20 head measurements, so allow about 1 cm.${/^FT1/.test(c.name) ? ' The head scan ends here; the real site is about 1 cm lower.' : ''}</p>` : ''}`;
  $('b3-readout').innerHTML = `<strong>${text}</strong>, ${Math.round(c.gap)} mm from the nearest brain surface.`;
  if (look) { const n = c.n; turn(Math.hypot(n.x, n.y) > 0.25 ? Math.atan2(n.y, n.x) * 180 / Math.PI : view.az, clamp(Math.asin(clamp(n.z, -1, 1)) * 180 / Math.PI * 0.75, -20, 70)); }
}

function legend() {
  $('b3-legend').innerHTML = (view.active || []).map(m => `<div>${esc(m.name)}<i style="background:${gradient(m.cmap)}"></i><small>z ${m.thr.toFixed(1)}–${m.hi.toFixed(1)}</small></div>`).join('');
  view.canvas.setAttribute('aria-label', `3D brain. Functions shown: ${(view.active || []).map(m => m.name).join(', ') || 'none'}. Regions shown: ${[...shownRegions.values()].map(r => r.name).join(', ') || 'none'}. EEG contacts: ${view.eeg.visible ? 'shown' : 'hidden'}. Arrow keys rotate, plus and minus zoom.`);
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
async function readout(hit) {
  const box = $('b3-readout');
  marker = hit ? hit.p.clone() : null; placeMarker();
  if (!hit) { box.innerHTML = '<span class="muted">Nothing there. Click the brain, a colored area or a cross-section.</span>'; return; }
  if (hit.kind === 'scalp' || hit.kind === 'skull') { box.innerHTML = `<strong>${mm(hit.p)}</strong> mm, on the ${hit.kind}. To click what is inside, lower its opacity or cut the head open.`; return; }
  const p = hit.p, side = Math.abs(p.x) < 3 ? 'midline' : p.x < 0 ? 'left' : 'right';
  const z = (view.active || []).map(m => {
    let v = m.z(p);
    if (hit.kind === 'surface' && hit.n) for (let s = 1; s < 5; s++) v = Math.max(v, m.z(p.clone().addScaledVector(hit.n, -1.6 * s)));
    return `<span class="b3-val"><i style="background:rgb(${colorAt(m.cmap, (v - m.thr) / (m.hi - m.thr)).map(Math.round)})"></i>${esc(m.name)} z ${v.toFixed(1)}${v < m.thr ? ' (below threshold)' : ''}</span>`;
  }).join('');
  const head = `<strong>${mm(p)}</strong> mm, ${side}${hit.kind === 'surface' ? ', on the surface (z: largest within 6 mm beneath)' : ''}`;
  box.innerHTML = `${head} ${z}`;
  try {
    const { R, list: near } = await regionsNear(p); if (!marker || !marker.equals(p)) return;
    box.innerHTML = `${head} ${z}<br>${near.length ? `${R === 6 ? 'Within 6 mm' : 'No outline covers this point. Within 10 mm'}: ` + near.map(r => shownRegions.has(r.id) ? `<span>${esc(r.name)}</span>` : `<button type="button" class="b3-chip" data-show="${r.id}" title="Show this region">${esc(r.name)} +</button>`).join(' ') : `No course region within ${R} mm.`}`;
  } catch (e) { failed(e); }
}
function placeMarker() { const d = $('b3-dot'); d.hidden = !marker; if (marker) { const [x, y] = view.project(marker); d.style.transform = `translate(${x}px, ${y}px)`; } }
function goTo(pk) {
  const p = new THREE.Vector3(...pk);
  AXES.forEach(([k], i) => { if (view.slices[k] !== null) setSlice(k, pk[i]); });
  turn(Math.abs(p.x) > 8 ? (p.x < 0 ? 180 : 0) : 180, Math.abs(p.x) > 8 ? 12 : 8);
  readout({ p, kind: 'activity' }); $('b3-stage').scrollIntoView({ block: 'nearest' });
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
function home() { view.dist = HOME.dist; view.target.set(...HOME.target); turn(HOME.az, HOME.el); }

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
    if (e.type === 'pointerup' && moved < 4 && !pts.size && e.button === 0) { const r = c.getBoundingClientRect(), i = view.contactAt(e.clientX - r.left, e.clientY - r.top); if (i >= 0) { chooseContact(i === view.eeg.pick ? -1 : i); return; } readout(view.pick((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2)); }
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
  q.set('f', view.maps.map(m => [m.id, m.cmap, Math.round(m.opacity * 100), m.thr].join(':')).join(','));
  q.set('r', [...shownRegions.values()].map(r => `${r.id}:${Math.round(r.opacity * 100)}`).join(','));
  q.set('h', [...Object.values(view.layers), { id: 'eeg', ...view.eeg }].map(l => `${l.id}:${l.visible ? Math.round(l.opacity * 100) : 0}:${l.color.slice(1)}`).join(','));
  if (view.eeg.pick >= 0) q.set('c', view.contacts[view.eeg.pick].name); if (!view.eeg.tags) q.set('n', 0); if (view.headSlices) q.set('hs', 1);
  q.set('v', [view.az, view.el, view.dist].map(Math.round).join(','));
  AXES.forEach(([k]) => view.slices[k] !== null && q.set(k, view.slices[k])); if (view.mirror) q.set('m', 1);
  return location.origin + location.pathname + '?' + q.toString().replace(/%3A/g, ':').replace(/%2C/g, ',');
}
function savePicture() {
  view.moving = false; view.draw(2); const s = view.canvas, o = document.createElement('canvas'), g = o.getContext('2d'); o.width = s.width; o.height = s.height; g.drawImage(s, 0, 0); view.invalidate();
  const u = s.width / view.w; g.scale(u, u); g.font = '600 13px system-ui, sans-serif'; g.textBaseline = 'middle'; const ink = view.bg === '#ffffff' ? '#111' : '#fff';
  let y = 20;
  for (const m of view.active || []) { g.fillStyle = ink; g.fillText(m.name, 14, y); const l = g.createLinearGradient(130, 0, 230, 0); COLORMAPS[m.cmap][1].forEach((c, i, a) => l.addColorStop(i / (a.length - 1), c)); g.fillStyle = l; g.fillRect(130, y - 5, 100, 10); g.fillStyle = ink; g.fillText(`z ${m.thr.toFixed(1)}–${m.hi.toFixed(1)}`, 238, y); y += 20; }
  for (const r of shownRegions.values()) if (r.visible) { g.fillStyle = r.color; g.fillRect(14, y - 6, 12, 12); g.fillStyle = ink; g.fillText(r.name, 32, y); y += 20; }
  o.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'brain-3d.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
}

async function start() {
  try { view = new Viewer($('b3-canvas')); } catch (e) { $('b3-stage').innerHTML = '<p class="b3-none">This viewer needs WebGL 2, which this browser has switched off or does not support. Use a current version of Chrome, Edge, Firefox or Safari, or see the same functions as flat maps on the <a href="../functions/">fMRI functions</a> page.</p>'; return; }
  view.repackReady = () => { const all = view.maps; view.maps = all.filter(m => m.data); view.repack(); view.maps = all; legend(); };
  view.listeners.push(compass, placeMarker); mouse(view.canvas);
  try { index = await (await fetch(BASE + 'index.json')).json(); } catch (e) { failed(e); return; }
  $('b3-flist').innerHTML = index.fmri.maps.map(m => `<button type="button" class="b3-chip" data-map="${m.id}" aria-pressed="false">${esc(m.name)}</button>`).join('');
  const groups = [...new Set(index.regions.map(r => r.group))];
  $('b3-rlist').innerHTML = groups.map(g => `<div class="b3-group"><h4>${g} <button type="button" class="b3-all" data-group="${g}" aria-label="Show all: ${g}">all</button></h4>${index.regions.filter(r => r.group === g).map(r => `<button type="button" class="b3-chip" data-region="${r.id}" aria-pressed="false"><i style="background:${r.color}"></i>${esc(r.name)}</button>`).join('')}</div>`).join('');
  $('b3-flist').addEventListener('click', e => { const b = e.target.closest('[data-map]'); if (!b) return; const m = view.maps.find(m => m.id === b.dataset.map); m ? removeMap(m) : addMap(b.dataset.map); });
  $('b3-rlist').addEventListener('click', e => {
    const a = e.target.closest('[data-group]'), b = e.target.closest('[data-region]');
    if (a) { const g = index.regions.filter(r => r.group === a.dataset.group), all = g.every(r => shownRegions.has(r.id)); g.forEach(r => all ? removeRegion(r.id) : addRegion(r.id)); }
    if (b) shownRegions.has(b.dataset.region) ? removeRegion(b.dataset.region) : addRegion(b.dataset.region);
  });
  $('b3-fclear').addEventListener('click', () => [...view.maps].forEach(removeMap)); $('b3-rclear').addEventListener('click', () => [...shownRegions.keys()].forEach(removeRegion));
  $('b3-readout').addEventListener('click', e => { const b = e.target.closest('[data-show]'); if (b) { addRegion(b.dataset.show); b.outerHTML = `<span>${b.textContent.replace(' +', '')}</span>`; } });

  const q = new URLSearchParams(location.search), num = (k, d) => q.has(k) && Number.isFinite(+q.get(k)) ? +q.get(k) : d;
  if (q.has('s')) { view.layers.brain.opacity = clamp(num('s', 30), 0, 100) / 100; view.layers.scalp.visible = view.layers.eyes.visible = view.eeg.visible = false; } // links made before the head was added
  for (const t of (q.get('h') || '').split(',')) { const [id, o, c] = t.split(':'), l = id === 'eeg' ? view.eeg : view.layers[id]; if (!l || !Number.isFinite(+o)) continue; l.visible = +o > 0; if (+o > 0) l.opacity = clamp(+o, 0, 100) / 100; if (/^[0-9a-f]{6}$/i.test(c || '')) l.color = '#' + c; }
  if (q.get('n') === '0') view.eeg.tags = false; if (q.get('hs') === '1') view.headSlices = true;
  view.mirror = q.get('m') === '1';
  const v = (q.get('v') || '').split(',').map(Number); if (v.length === 3 && v.every(Number.isFinite)) { view.az = v[0]; view.el = clamp(v[1], -89.9, 89.9); view.dist = clamp(v[2], 90, 1100); }
  for (const id of ['scalp', 'skull', 'eyes', 'brain']) $('b3-layers').append(layerCard(view.layers[id], id === 'skull' || id === 'scalp' ? () => loadShell(id) : null));
  view.setEyes(index.eyes); view.setContacts(index.eeg);
  $('b3-elist').innerHTML = view.contacts.map(c => `<button type="button" class="b3-chip" data-contact="${c.i}" aria-pressed="false">${c.name}</button>`).join('');
  $('b3-elist').addEventListener('click', e => { const b = e.target.closest('[data-contact]'); if (b) { const i = +b.dataset.contact; chooseContact(i === view.eeg.pick ? -1 : i, true); } });
  $('b3-contact').addEventListener('click', e => { if (e.target.closest('.b3-x')) chooseContact(-1); const b = e.target.closest('[data-region]'); if (b) shownRegions.has(b.dataset.region) ? removeRegion(b.dataset.region) : addRegion(b.dataset.region); });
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

  const brain = once('brain.mesh.gz', b => addFolds(meshGeometry(b, index.brain.vertices, index.brain.triangles))).then(g => view.setShell('brain', g));
  const shells = ['skull', 'scalp'].filter(id => view.op(id) > 0).map(loadShell);
  const first = [];
  for (const s of (q.has('f') ? q.get('f') : 'memory').split(',').filter(Boolean)) { const [id, c, o, t] = s.split(':'); first.push(addMap(id, { cmap: c, opacity: o && +o >= 0 ? clamp(+o, 0, 100) / 100 : undefined, thr: +t || undefined })); }
  for (const s of (q.has('r') ? q.get('r') : q.has('f') ? '' : 'hippocampus').split(',').filter(Boolean)) { const [id, o] = s.split(':'); first.push(addRegion(id, { opacity: +o ? clamp(+o, 5, 100) / 100 : undefined })); }
  chips();
  try { await Promise.all([brain, ...shells, ...first]); $('b3-loading').hidden = true; view.draw(); const c = view.contacts.findIndex(c => c.name === q.get('c')); if (c >= 0) chooseContact(c); $('b3').dataset.ready = '1'; } catch (e) { $('b3-loading').textContent = 'The brain could not be loaded. Reload the page to try again.'; failed(e); }
  window.brain3d = view; // for tests and the curious
}
start();
