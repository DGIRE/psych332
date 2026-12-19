// Draws the MAZE arena with three.js from the geometry, materials and lamps exported from the original
// .blend file (maze-scene.json). Coordinates stay in Blender's frame (z is up). Shading follows the
// Blender game engine's GLSL mode as closely as three.js allows: lamp energy with inverse-square
// falloff, emission, world ambient, and the world mist (quadratic, 15 units, minimum intensity 0.5),
// which does not apply to materials marked "no mist" in the original (the walls in WALLS).
import * as THREE from '../vendor/three-0.160.1/three.module.min.js';

// The original renders in linear light and shows it through the sRGB display transform (scene color management
// sRGB): material and world colors here are those linear values, and the output is converted to sRGB.
THREE.ColorManagement.enabled = true;

// Blender mist: fac = clamp((d - start)/depth)^2; shown = 1 - (1 - fac)(1 - intensity), with d the eye distance.
// three.js applies fog after converting to sRGB, so the mix is done here in linear light and converted back.
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = length( mvPosition.xyz );\n#endif';
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  float mfac = clamp( ( vFogDepth - fogNear ) / fogFar, 0.0, 1.0 ); mfac *= mfac;
  mfac = 1.0 - ( 1.0 - mfac ) * ( 1.0 - 0.5 );
  vec3 lin = mix( gl_FragColor.rgb / 12.92, pow( ( gl_FragColor.rgb + 0.055 ) / 1.055, vec3( 2.4 ) ), step( vec3( 0.04045 ), gl_FragColor.rgb ) );
  vec3 fogLin = mix( fogColor / 12.92, pow( ( fogColor + 0.055 ) / 1.055, vec3( 2.4 ) ), step( vec3( 0.04045 ), fogColor ) ); // three.js passes it as sRGB
  lin = mix( lin, fogLin, mfac );
  gl_FragColor.rgb = mix( lin * 12.92, 1.055 * pow( lin, vec3( 1.0 / 2.4 ) ) - 0.055, step( vec3( 0.0031308 ), lin ) );
#endif`;

// Blender 2.7 lamp falloff "inverse square": visifac = D / (D + r^2), D being the lamp's distance setting.
// The spot lights pass D as three.js's decay value; the sun has no distance falloff.
THREE.ShaderChunk.lights_pars_begin = THREE.ShaderChunk.lights_pars_begin.replace(
  'float getDistanceAttenuation(',
  'float getDistanceAttenuation( const in float r, const in float cutoff, const in float D ) { return D / ( D + r * r ); }\nfloat getDistanceAttenuation_three(');

// Firefly mist: fully clear within `clear` units of the eye; by `hidden` units, `alpha` of the near opacity is left
// and the color is `tint` of the way to the water's. Sprites are drawn `lift` units above the firefly's position (a
// display offset only) so the 1-unit sprite is not cut off by the floor, 0.1 unit below the fireflies.
const FF_VEIL = { clear: 3, hidden: 14, alpha: 0.25, tint: 0.5, lift: 0.45 };

export class MazeRenderer {
  constructor(canvas, scene, assetBase, version) {
    this.canvas = canvas; this.data = scene; this.version = version;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    r.outputColorSpace = THREE.SRGBColorSpace;
    const S = this.scene = new THREE.Scene();
    const W = scene.world, hz = new THREE.Color().setRGB(...W.horizon);
    S.background = hz; S.fog = new THREE.Fog(hz, W.mist.start, W.mist.depth);
    // camera: lens 20 mm on a 32 mm sensor, fitted horizontally; 4:3 frame
    const hfov = 2 * Math.atan(16 / 20), aspect = 16 / 9; // 1920 x 1080 frame with letterbox bars, sensor fitted horizontally
    this.camera = new THREE.PerspectiveCamera(2 * Math.atan(Math.tan(hfov / 2) / aspect) * 180 / Math.PI, aspect, 0.1, 2000);
    this.camera.matrixAutoUpdate = false;
    // lights (intensities scaled so three.js's Lambert gives the original's energy x falloff)
    S.add(new THREE.AmbientLight(new THREE.Color().setRGB(...W.ambient), Math.PI));
    for (const L of scene.lamps) {
      const pos = new THREE.Vector3(...L.pos), dir = new THREE.Vector3(...L.dir).normalize();
      if (L.type === 1) { const d = new THREE.DirectionalLight(0xffffff, Math.PI * L.energy); d.position.copy(pos); d.target.position.copy(pos.clone().add(dir)); S.add(d, d.target); }
      else if (L.type === 2) {
        const s = new THREE.SpotLight(0xffffff, Math.PI * L.energy, 0, L.spot / 2, L.blend, L.dist);
        s.position.copy(pos); s.target.position.copy(pos.clone().add(dir.multiplyScalar(10))); S.add(s, s.target);
      }
    }
    const M = scene.materials;
    const mat = (name, opts = {}) => {
      const m = M[name], c = new THREE.Color().setRGB(...m.color);
      return new THREE.MeshLambertMaterial(Object.assign({ color: c.clone().multiplyScalar(m.ref), emissive: c.clone().multiplyScalar(m.emit), side: THREE.DoubleSide, fog: !m.nomist }, opts));
    };
    const quad = (q, material) => {
      const g = new THREE.BufferGeometry(), v = q.v;
      g.setAttribute('position', new THREE.Float32BufferAttribute([...v[0], ...v[1], ...v[2], ...v[0], ...v[2], ...v[3]], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
      g.computeVertexNormals(); return new THREE.Mesh(g, material);
    };
    // arena walls (yellow); in MIST the mist covers them too
    const wallMat = mat('Material.005', version === 'mist' ? { fog: true } : {});
    for (const q of scene.walls) S.add(quad(q, wallMat));
    for (const q of scene.upper) S.add(quad(q, mat(q.mat)));
    // floor: dark blue with the cloud texture of the original
    const fl = scene.floor, floorTex = cloudTexture(256, [0.017, 0.114, 0.384]);
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(8, 8);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(fl.x1 - fl.x0, fl.y1 - fl.y0), new THREE.MeshLambertMaterial({ map: floorTex }));
    floor.position.set((fl.x0 + fl.x1) / 2, (fl.y0 + fl.y1) / 2, fl.z); S.add(floor);
    // fog layer: four 20%-opaque water planes stacked at floor level (about 59% together)
    const fg = scene.fog, waves = waterTexture(512, 256); waves.colorSpace = THREE.SRGBColorSpace; // stands in for the original's water photo (GL_waves.jpg), same mean color
    const fogMesh = new THREE.Mesh(new THREE.PlaneGeometry(fg.x1 - fg.x0, fg.y1 - fg.y0), new THREE.MeshLambertMaterial({
      color: new THREE.Color().setRGB(...M['Material.001'].color), map: waves, emissiveMap: waves, emissive: 0xffffff,
      transparent: true, opacity: 1 - Math.pow(1 - M['Material.001'].alpha, 4), depthWrite: false }));
    fogMesh.position.set((fg.x0 + fg.x1) / 2, (fg.y0 + fg.y1) / 2, fg.z); fogMesh.renderOrder = 2; S.add(fogMesh);
    // red start square
    this.square = quad(scene.square[0], mat('Material.020', { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.square.renderOrder = 3; this.square.visible = false; S.add(this.square);
    // fireflies: small sprites
    const spr = spriteTexture(128); // the original maps a soft round sprite to alpha only; color stays 0.8 gray
    this.maxFF = 4000;
    const fg2 = new THREE.BufferGeometry(); this.ffPos = new Float32Array(this.maxFF * 3);
    fg2.setAttribute('position', new THREE.BufferAttribute(this.ffPos, 3)); fg2.setDrawRange(0, 0);
    // Fireflies (the original's were 0.8 gray, 0.375 wide, under the water and dimmed by the mist). Here they sit a
    // little under the mist: drawn over the water, but with distance they take on the water's color and turn
    // see-through, so far ones are faint (FF_VEIL). Up close they are larger and brighter than before: warm gold,
    // 1.0 unit wide, 95 % opaque within FF_VEIL.clear units of the eye.
    const ffMat = new THREE.PointsMaterial({ map: spr, size: 1.0, sizeAttenuation: true, color: new THREE.Color().setRGB(1.0, 0.82, 0.38),
      transparent: true, opacity: 0.95, depthWrite: false, fog: false });
    const ffWater = new THREE.Color().setRGB(...M['Material.001'].color);
    ffMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { ffClear: { value: FF_VEIL.clear }, ffHidden: { value: FF_VEIL.hidden }, ffAlpha: { value: FF_VEIL.alpha },
        ffTint: { value: FF_VEIL.tint }, ffWater: { value: ffWater } });
      sh.vertexShader = 'varying float vFFDist;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vFFDist = length( mvPosition.xyz );');
      sh.fragmentShader = 'uniform float ffClear, ffHidden, ffAlpha, ffTint; uniform vec3 ffWater; varying float vFFDist;\n' +
        sh.fragmentShader.replace('#include <opaque_fragment>', `float ffVeil = smoothstep( ffClear, ffHidden, vFFDist );
  outgoingLight = mix( outgoingLight, ffWater, ffTint * ffVeil );
  diffuseColor.a *= mix( 1.0, ffAlpha, ffVeil );
  #include <opaque_fragment>`);
    };
    this.ff = new THREE.Points(fg2, ffMat);
    this.ff.frustumCulled = false; this.ff.renderOrder = 4; S.add(this.ff);
    this.resize();
  }
  resize() {
    const box = this.canvas.parentElement.getBoundingClientRect();
    let w = box.width, h = w * 9 / 16;
    if (box.height && h > box.height) { h = box.height; w = h * 16 / 9; }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(Math.round(w), Math.round(h), true);
    return { w, h };
  }
  draw(game) {
    const P = game.player, C = game.camera;
    // camera = player (yaw about z) then camera pitch about its own x; offset 0.105 forward, 1.405 up
    const m = new THREE.Matrix4().makeRotationZ(P.yaw);
    m.multiply(new THREE.Matrix4().makeRotationX(C.pitch));
    const off = new THREE.Vector3(0, 0.1047, 1.405).applyMatrix4(new THREE.Matrix4().makeRotationZ(P.yaw));
    m.setPosition(P.x + off.x, P.y + off.y, P.z + off.z);
    this.camera.matrix.copy(m); this.camera.matrixWorldNeedsUpdate = true;
    this.square.visible = game.messages.squareVisible;
    let n = 0;
    for (const o of game.objects) { if (!o.firefly) continue; if (n >= this.maxFF) break; this.ffPos[3 * n] = o.x; this.ffPos[3 * n + 1] = o.y; this.ffPos[3 * n + 2] = o.z + FF_VEIL.lift; n++; }
    this.ff.geometry.setDrawRange(0, n); this.ff.geometry.attributes.position.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }
  dispose() { this.renderer.dispose(); }
}

// Blender's "clouds" texture, approximated with value noise, tinted with the floor color
// Water ripples: long horizontal crests, mean color and spread of the original's water photo
function waterTexture(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), img = x.createImageData(w, h);
  const mean = [0.056, 0.217, 0.227], sd = [0.045, 0.062, 0.085], waves = [];
  for (let k = 0; k < 14; k++) waves.push({ fx: Math.round(1 + Math.random() * 3), fy: Math.round(6 + Math.random() * 18), ph: Math.random() * 6.283, a: 0.5 + Math.random() });
  const norm = Math.sqrt(waves.reduce((t, q) => t + q.a * q.a / 2, 0));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let v = 0; for (const q of waves) v += q.a * Math.sin(6.2832 * (q.fx * i / w + q.fy * j / h) + q.ph + 0.8 * Math.sin(6.2832 * 3 * i / w));
    v /= norm; const k = 4 * (j * w + i);
    for (let ch = 0; ch < 3; ch++) img.data[k + ch] = Math.max(0, Math.min(255, 255 * (mean[ch] + sd[ch] * v)));
    img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
// Soft round sprite: opaque in the middle, fading out by three quarters of the radius (as the original's particle.png)
function spriteTexture(n) {
  const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), img = x.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const r = Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) / (n / 2), t = Math.min(1, Math.max(0, (r - 0.22) / 0.52));
    const k = 4 * (j * n + i); img.data[k] = img.data[k + 1] = img.data[k + 2] = 255; img.data[k + 3] = 255 * (1 - t * t * (3 - 2 * t));
  }
  x.putImageData(img, 0, 0); return new THREE.CanvasTexture(c);
}
function cloudTexture(n, rgb) {
  const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), img = x.createImageData(n, n);
  const grid = (s) => { const g = new Float32Array((s + 1) * (s + 1)); for (let i = 0; i < g.length; i++) g[i] = Math.random(); return g; };
  const layers = [4, 8, 16, 32].map(s => ({ s, g: grid(s) }));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let v = 0, amp = 0.5, tot = 0;
    for (const { s, g } of layers) {
      const fx = i / n * s, fy = j / n * s, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const at = (a, b) => g[(b % s) * (s + 1) + (a % s)];
      const a = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx, b = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
      v += amp * (a * (1 - ty) + b * ty); tot += amp; amp *= 0.5;
    }
    v /= tot; const k = 4 * (j * n + i);
    img.data[k] = 255 * rgb[0] * (0.6 + 0.8 * v); img.data[k + 1] = 255 * rgb[1] * (0.6 + 0.8 * v); img.data[k + 2] = 255 * rgb[2] * (0.6 + 0.8 * v); img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); return t;
}
