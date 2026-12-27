// MAZE game logic, reproduced from the original Blender Game Engine build (Game1_wall_stamps.blend).
//
// The original game runs its logic at a fixed 60 ticks per second. Every rule below comes from the
// .blend file's logic bricks (sensors, controllers, actuators) and its Python text blocks, which are
// reproduced here object by object. The timing rules follow the Blender 2.73 game engine:
//   - each tick: sensors are evaluated, triggered controllers run, then active actuators update;
//   - a message sent in one tick is received in the next tick;
//   - a Near sensor sees the result of the previous tick's physics step, and while it detects
//     something its radius changes to its "reset" distance (here smaller than its trigger distance);
//   - "tap" sensors give one positive pulse and then a negative one; Python controllers run on both.
// Rendering is not in this file: it only holds state, so the same code can replay a recorded session.
//
// Options: version 'patient' (WALLS with the sync flash and click), 'walls' or 'mist';
// exact (true) keeps every quirk of the original; exact=false applies the fixes described on the page.

export const TICK = 1 / 60;
const D2R = Math.PI / 180;

// ---------- constants read from the .blend file ----------
export const ARENA = { x0: 2.9883, x1: 117.8335, y0: 2.7376, y1: 202.1834, top: 61.3548 };
export const START = { x: 24.13990020751953, y: 193.3169403076172, z: 2.0508575439453125, yaw: 3.142425060272217 };
export const CAMERA = { pitch0: 1.5754057168960571, eyeLocal: [0, 0.1047, 1.405] };
export const SQUARE = { x: 18.05295, y: 186.43585, half: 11.22315, z: 0.0283 };
const PLAYER_RADIUS = 0.88;            // how close the player gets to a wall (patient log: 0.88-0.94)
const PLAYER_ZMIN = 0.0509, PLAYER_ZMAX = 4.0509, PLAYER_R = 1.0; // collision cylinder for Near sensors
const FWD = 0.4, STRAFE = 0.1, BACK = 0.1;                    // units per tick
const YAW_KEY = 0.03490658476948738, PITCH_KEY = 0.02617993950843811; // rad per tick (2 and 1.5 degrees)
const MOUSE_SENS_X = 3.0, MOUSE_SENS_Y = 2.0, PITCH_LIMIT = Math.PI / 2; // mouse actuator settings
const ROUND_SECONDS = 40;              // HUD_clock.main: 40 - HUD_clock
const FIREFLY_LIFE = 250, FIREFLY_STEP = 0.2, FIREFLY_TURN = 0.0872664600610733;
const TARGET_SPIN = 0.8726646304130554, FIREFLY_FLOOR = -2.485 + 0.1;

// ---------- small helpers ----------
const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); if (a <= 0) a += 2 * Math.PI; return a - Math.PI; };
// Python 3 round(): halves go to the even integer
export function pyRound(x) { const f = Math.floor(x), d = x - f; if (d > 0.5) return f + 1; if (d < 0.5) return f; return f % 2 === 0 ? f : f + 1; }
// Mersenne Twister as in the game engine's SCA_RandomNumberGenerator (Knuth seeding; seed 0 gives all zeros)
class MT {
  constructor(seed) { this.mt = new Uint32Array(624); this.mt[0] = seed >>> 0; for (let i = 1; i < 624; i++) this.mt[i] = Math.imul(69069, this.mt[i - 1]) >>> 0; this.i = 624; }
  draw() {
    const mt = this.mt; let y;
    if (this.i >= 624) {
      for (let k = 0; k < 624; k++) {
        y = (mt[k] & 0x80000000) | (mt[(k + 1) % 624] & 0x7fffffff);
        mt[k] = mt[(k + 397) % 624] ^ (y >>> 1) ^ ((y & 1) ? 0x9908b0df : 0);
      }
      this.i = 0;
    }
    y = mt[this.i++]; y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; y ^= y >>> 18; return y >>> 0;
  }
}

// ---------- sensors (SCA_ISensor::Activate semantics) ----------
class Sensor {
  constructor(o) { Object.assign(this, { posPulse: false, negPulse: false, freq: 0, tap: false, invert: false }, o); this.state = false; this.prev = false; this.pt = 0; this.nt = 0; this.ctrls = []; }
  positive() { return false; }
  evaluate() { return false; }
  activate(fire) {
    const result0 = this.evaluate(); let result = result0;
    this.prev = this.state;
    this.state = this.invert ? !this.positive() : this.positive();
    if (result) {
      if (this.state || !this.tap) { fire(this); this.pt = 0; this.nt = 0; } else result = false;
    } else {
      if (this.posPulse) { if (++this.pt > this.freq) { if (this.state) { fire(this); result = true; } this.pt = 0; } }
      if (this.negPulse && !this.tap) { if (++this.nt > this.freq) { if (!this.state) { fire(this); result = true; } this.nt = 0; } }
    }
    if (this.tap && !result) { if (this.prev) { fire(this); result = true; } this.state = false; }
  }
}
class AlwaysSensor extends Sensor { constructor(o) { super(o); this.first = true; } evaluate() { const r = this.first; this.first = false; return r; } positive() { return true; } }
class MessageSensor extends Sensor {
  constructor(o, game) { super(o); this.game = game; this.up = false; this.bodies = []; }
  evaluate() { const was = this.up; this.bodies = this.game.inbox.filter(m => m.subject === this.subject); this.up = this.bodies.length > 0; return this.up || was !== this.up; }
  positive() { return this.up; }
}
class InputSensor extends Sensor { // keyboard key or mouse button / movement: triggers on change
  constructor(o, read) { super(o); this.read = read; this.val = false; }
  evaluate() { const v = !!this.read(); const r = v !== this.val; this.val = v; return r; }
  positive() { return this.val; }
}
class NearSensor extends Sensor { // detection comes from the previous physics step
  constructor(o) { super(o); this.margin = o.dist; this.triggered = false; this.last = false; }
  evaluate() { if (this.triggered !== this.last) { this.last = this.triggered; this.margin = this.triggered ? this.reset : this.dist; return true; } return false; }
  positive() { return this.last; }
}
class DelaySensor extends Sensor { // delay 0, duration 100, repeat: on 100 ticks, off 1 tick
  constructor(o) { super(o); this.fc = -1; this.lastResult = false; }
  evaluate() {
    let result;
    if (this.fc === -1) { this.lastResult = false; this.fc = 0; }
    if (this.fc < this.delay) { this.fc++; result = false; }
    else if (this.fc < this.delay + this.duration) { this.fc++; result = true; }
    else { result = false; this.fc = -1; }
    const trig = result !== this.lastResult; this.lastResult = result; return trig;
  }
  positive() { return this.lastResult; }
}
class RandomSensor extends Sensor {
  constructor(o) { super(o); this.gen = new MT(o.seed); this.cur = this.gen.draw(); this.it = 0; this.iv = 0; this.lastdraw = false; }
  evaluate() {
    let ev = false;
    if (++this.iv > this.freq) {
      this.iv = 0; let d;
      if (this.it > 31) { this.cur = this.gen.draw(); d = (this.cur & 1) === 0; this.it = 1; } else { d = ((this.cur >>> this.it) & 1) === 0; this.it++; }
      ev = d !== this.lastdraw; this.lastdraw = d;
    }
    return ev;
  }
  positive() { return this.lastdraw; }
}

// ---------- game objects ----------
let NEXT_ID = 1;
class GameObject {
  constructor(game, name, props = {}) { this.game = game; this.name = name; this.id = NEXT_ID++; this.p = props; this.sensors = []; this.ctrls = []; this.active = new Map(); this.ended = false; this.born = game.tick; }
  sensor(s) { this.sensors.push(s); return s; }
  // logic controller: kind 'and' | 'or' | 'nand'; acts: array of actuator objects {pos(), neg?(), update?()}
  logic(kind, sensors, acts) { const c = { obj: this, kind, sensors, acts }; sensors.forEach(s => s.ctrls.push(c)); this.ctrls.push(c); return c; }
  python(sensors, fn) { const c = { obj: this, kind: 'py', sensors, fn }; sensors.forEach(s => s.ctrls.push(c)); this.ctrls.push(c); return c; }
}

// One-shot actuators run once per positive event; continuous ones (motion) run every tick until a negative event.
const oneShot = run => ({ continuous: false, run });
const continuous = run => ({ continuous: true, run });

export class MazeGame {
  constructor({ version = 'patient', exact = true, rows, log = null, clock = null } = {}) {
    this.version = version; this.exact = exact; this.rows = rows; // rows: array of [[x,y,z],...] in file order (x = 2nd value)
    this.tick = 0; this.time = 0;
    this.inbox = []; this.outbox = [];
    this.globalDict = {};
    this.objects = []; this.hud = []; this.hudActive = false; this.hudTicks = 0;
    this.input = { keys: new Set(), lmb: false, mouseDX: 0, mouseDY: 0, moved: false, viewW: 1280, viewH: 960 };
    this.events = []; // {tick, timer1, msg}
    this.trajectory = []; // [x, y, yaw, pitch, clock]
    this.logFn = log; this.clockFn = clock || (() => this.tick * TICK);
    this.messages = { text002: '', score: 0, clock: '', flash: false, click: 0, squareVisible: false, roundsDone: 0, allCollected: false };
    this.fixed = { phase: 'search', sentReturn: false, loggedA: false, doneSent: false };
    this.build();
    // session measures: targets actually reached (the shown score counts ticks with a pickup), and distance walked
    this.rewards = 0; this.distance = 0; this._lastX = this.player.x; this._lastY = this.player.y;
  }

  send(subject, from) { this.outbox.push({ subject, from }); }
  logEvent(msg) { const t = this.player.p.timer1; this.events.push({ tick: this.tick, timer1: t, msg }); if (this.logFn) this.logFn('event', { timer1: t, msg }); }

  // ----- the scene objects -----
  build() {
    const g = this, inp = this.input;
    // Player: position, heading; Camera: pitch
    const P = this.player = new GameObject(this, 'Player', { player: 10.0, Score: 0, level: 0.0, Nums: 0, timer1: 0, init: false, now: null });
    P.x = START.x; P.y = START.y; P.z = START.z; P.yaw = START.yaw;
    const C = this.camera = { pitch: CAMERA.pitch0, mouseAngleY: 0 };
    P.mouseAngleX = 0;
    const key = k => () => inp.keys.has(k);
    const motion = (dx, dy, dyaw) => continuous(() => { this._move(dx, dy); P.yaw += dyaw; });
    // keyboard and mouse movement
    const sW = P.sensor(new InputSensor({}, key('w'))), sA = P.sensor(new InputSensor({}, key('a'))), sS = P.sensor(new InputSensor({}, key('s'))), sD = P.sensor(new InputSensor({}, key('d')));
    const sL = P.sensor(new InputSensor({}, key('arrowleft'))), sR = P.sensor(new InputSensor({}, key('arrowright')));
    const sMouse = P.sensor(new InputSensor({}, () => inp.moved));
    const sLMB = P.sensor(new InputSensor({}, () => inp.lmb));
    P.logic('and', [sMouse], [continuous(() => this._mouseLook())]);
    P.logic('or', [sW, sLMB], [motion(0, FWD, 0)]);
    P.logic('and', [sA], [motion(-STRAFE, 0, 0)]);
    P.logic('or', [sS], [motion(0, -BACK, 0)]);
    P.logic('and', [sD], [motion(STRAFE, 0, 0)]);
    P.logic('and', [sL], [motion(0, 0, YAW_KEY)]);
    P.logic('and', [sR], [motion(0, 0, -YAW_KEY)]);
    // camera pitch keys (on the Camera object)
    const sUp = P.sensor(new InputSensor({}, key('arrowup'))), sDown = P.sensor(new InputSensor({}, key('arrowdown')));
    P.logic('and', [sUp], [continuous(() => { C.pitch += PITCH_KEY; })]);
    P.logic('and', [sDown], [continuous(() => { C.pitch -= PITCH_KEY; })]);
    // "save screen": Always, positive pulse every 2nd tick -> Python "Text" (trajectory log)
    const sSave = P.sensor(new AlwaysSensor({ posPulse: true, freq: 1 }));
    P.python([sSave], () => this.py_Text());
    // PP message (a target was reached): tap -> Score += 1 and Python "Text.001" (logs R on both pulses)
    const sPP = P.sensor(new MessageSensor({ subject: 'PP', tap: true }, this));
    P.logic('and', [sPP], [oneShot(() => { P.p.Score += 1; })]);
    P.python([sPP], () => this.logEvent('R'));
    // Always -> add the HUD overlay scene
    const sAlways = P.sensor(new AlwaysSensor({}));
    P.logic('and', [sAlways], [oneShot(() => { this.hudActive = true; this._hudPending = true; })]);
    // Always.001 (tap) and Reset (Done message) -> Add_targets.main; Reset -> Reset_save.main (logs S)
    const sA1 = P.sensor(new AlwaysSensor({ tap: true }));
    const sReset = this.sReset = P.sensor(new MessageSensor({ subject: 'Done' }, this));
    P.python([sA1, sReset], () => this.py_Add_targets(sReset));
    P.python([sReset], () => this.py_Reset_save(sReset));
    this.objects.push(P);

    // Plane.012: the red start square
    const Q = this.square = new GameObject(this, 'Plane.012'); Q.x = SQUARE.x; Q.y = SQUARE.y; Q.z = SQUARE.z;
    const qTime = Q.sensor(new MessageSensor({ subject: 'Time_up' }, this));
    const qNear = this.squareNear = Q.sensor(new NearSensor({ dist: 10.0, reset: 2.0, tap: true }));
    const qFin = Q.sensor(new MessageSensor({ subject: 'Return' }, this));
    const show = oneShot(() => { this.messages.squareVisible = true; });
    const done = oneShot(() => this.sendDone(Q));
    Q.logic('or', [qTime, qFin], [show]);
    Q.logic('and', [qTime, qNear], [done, oneShot(() => { this.messages.squareVisible = true; })]);
    Q.logic('and', [qNear, qFin], [done, oneShot(() => { this.messages.squareVisible = true; })]);
    this.objects.push(Q);

    // ----- HUD overlay scene -----
    // Text.001: score display (GL_text.main)
    const T1 = new GameObject(this, 'Text.001', { count: 0 });
    const t1pp = T1.sensor(new MessageSensor({ subject: 'PP' }, this));
    T1.python([t1pp], () => { if (t1pp.state) T1.p.count += this.exact ? 1 : t1pp.bodies.length; this.messages.score = T1.p.count; });
    // Text.002: messages (Return_GL.main)
    const T2 = this.text002 = new GameObject(this, 'Text.002', { count: 0, Clock: 0 });
    const t2pp = T2.sensor(new MessageSensor({ subject: 'PP' }, this)), t2tu = T2.sensor(new MessageSensor({ subject: 'Time_up' }, this));
    const t2n = T2.sensor(new MessageSensor({ subject: 'Targets' }, this)), t2r = T2.sensor(new MessageSensor({ subject: 'Done', tap: true }, this));
    T2.python([t2pp, t2tu, t2n, t2r], () => this.py_Return_GL(T2, t2pp, t2tu, t2r));
    // Text.003: round clock (HUD_clock.main), runs every tick
    const T3 = this.text003 = new GameObject(this, 'Text.003', { HUD_clock: 0 });
    const t3c = T3.sensor(new AlwaysSensor({ posPulse: true, freq: 0, tap: true }));
    const t3d = T3.sensor(new MessageSensor({ subject: 'Done', tap: true }, this));
    T3.python([t3c, t3d], () => this.py_HUD_clock(T3, t3d));
    this.hud.push(T1, T2, T3);
    // Plane.013: the sync flash and click (patient build only)
    if (this.version === 'patient') {
      const F = new GameObject(this, 'Plane.013');
      const fInv = F.sensor(new DelaySensor({ delay: 0, duration: 100, invert: true, posPulse: true, negPulse: true, freq: 200 }));
      const fDel = F.sensor(new DelaySensor({ delay: 0, duration: 100, posPulse: true, freq: 200 }));
      F.logic('and', [fInv], [oneShot(() => { this.messages.flash = true; this.messages.flashOn = true; })]);
      F.logic('nand', [fInv], [oneShot(() => { this.messages.flashOn = false; })]);
      F.logic('and', [fDel], [oneShot(() => { this.messages.click++; })]);
      this.hud.push(F);
    }
  }

  // ----- Python text blocks -----
  py_Text() { // "Text": trajectory row every 2nd tick
    const P = this.player;
    if (!P.p.init) { P.p.init = true; P.p.timer1 = 0; P.p.now = new Date(); }
    P.p.timer1 += 1;
    this.globalDict.timer1 = P.p.timer1; this.globalDict.now = P.p.now;
    const row = [P.x, P.y, wrap(P.yaw), wrap(this.camera.pitch), this.clockFn()];
    this.trajectory.push(row);
    if (this.logFn) this.logFn('trajectory', row);
  }
  spawnRow(sc) {
    const row = this.rows[sc];
    if (!row) return 0;
    for (const [x, y, z] of row) this.addTarget(x, y, z);
    return row.length;
  }
  py_Add_targets(sReset) {
    const P = this.player;
    if (!this.exact) { // fixed: one row per round, spawned once when the round ends
      if (P.p.level < 1) { P.p.level = 1; const n = this.spawnRow(1); P.p.Nums = n; this.globalDict.Nums = n; }
      else if (sReset.state && this.fixed.phase === 'return') {
        P.p.level += 1;
        if (!this.rows[Math.trunc(P.p.level)]) { this.finished = true; this.fixed.phase = 'over'; this.messages.text002 = 'All rounds done. Thank you!'; return; }
        const n = this.spawnRow(Math.trunc(P.p.level)); P.p.Nums = n; this.globalDict.Nums = n;
        this.fixed.phase = 'search'; this.fixed.sentReturn = false; this.fixed.loggedA = false; this.fixed.doneSent = false;
        this.messages.allCollected = false; this.messages.squareVisible = false;
      }
      return;
    }
    if (P.p.level < 1) {
      const n = this.spawnRow(0); P.p.Nums = n; this.globalDict.Nums = n; P.p.level += 0.5;
    } else if (sReset.state) {
      P.p.level += 0.5; const sc = Math.trunc(P.p.level);
      if (!this.rows[sc]) { this.errors = (this.errors || 0) + 1; return; } // the original raises IndexError here
      const n = this.spawnRow(sc); P.p.Nums = n; this.globalDict.Nums = n;
    }
  }
  sendDone(Q) {
    if (!this.exact) { // fixed: one Done per round, and only once the round is over
      if (this.fixed.doneSent || this.fixed.phase !== 'return') return;
      this.fixed.doneSent = true;
    }
    this.send('Done', Q);
  }
  py_Reset_save() { this.logEvent('S'); }
  py_HUD_clock(T3, t3d) {
    const time = pyRound(ROUND_SECONDS - T3.p.HUD_clock);
    if (t3d.state) T3.p.HUD_clock = 0.0;
    if (!this.exact && this.messages.allCollected) { this.messages.clock = ''; return; }
    if (time > 0) this.messages.clock = String(time);
    else { this.messages.clock = 'Time is up'; if (this.exact || !t3d.state) this.send('Time_up', T3); }
  }
  py_Return_GL(T2, sPP, sTU, sRes) {
    T2.p.timer1 = this.globalDict.timer1; T2.p.now = this.globalDict.now; T2.p.Nums = this.globalDict.Nums;
    // fixed: a new round starts at zero. The original resets the count only after comparing it with the new round's
    // number of targets, so a full count from the last round could end the new one at once or too early.
    if (!this.exact && sRes.state) T2.p.count = 0;
    // the original counts ticks with a pickup, so two targets reached on one tick count once; fixed counts each
    if (sPP.state) T2.p.count += this.exact ? 1 : sPP.bodies.length;
    if (T2.p.count >= T2.p.Nums) {
      this.messages.text002 = 'Got them all! Return to start';
      this.messages.allCollected = true;
      if (this.exact || !this.fixed.sentReturn) {
        this.send('Return', T2); this.send('Time_up', T2);
        this.fixed.sentReturn = true;
      }
      if (this.exact || !this.fixed.loggedA) { this.logEvent('A'); this.fixed.loggedA = true; }
      if (sRes.state) T2.p.count = 0;
    } else {
      if (sTU.state) { this.messages.text002 = 'Return to start'; T2.p.count = 0; }
      else this.messages.text002 = '';
    }
  }

  // ----- targets and fireflies -----
  addTarget(x, y, z) {
    const g = this, T = new GameObject(this, 'Target', { prop: 0 });
    T.x = x; T.y = y; T.z = z; T.rot = 0; T.fireflies = [];
    const sAlw = T.sensor(new AlwaysSensor({ posPulse: true, freq: 5 }));
    const sNear = T.near = T.sensor(new NearSensor({ dist: 5.0, reset: 2.0 }));
    const sTU = T.sensor(new MessageSensor({ subject: 'Time_up' }, this));
    T.logic('and', [sAlw], [continuous(() => { T.rot += TARGET_SPIN; }), oneShot(() => this.addFirefly(T))]);
    const end = oneShot(() => { T.ended = true; });
    T.logic('and', [sNear], [end, oneShot(() => { this.rewards += 1; this.send('PP', T); })]);
    T.logic('and', [sTU], [oneShot(() => { T.ended = true; })]);
    this.objects.push(T);
    return T;
  }
  addFirefly(T) {
    const F = new GameObject(this, 'Firefly');
    F.x = T.x; F.y = T.y; F.z = T.z; F.vz = 0; F.yaw = T.rot; F.life = FIREFLY_LIFE;
    const r1 = F.sensor(new RandomSensor({ seed: 12, posPulse: true, freq: 8 }));
    const al = F.sensor(new AlwaysSensor({}));
    const r2 = F.sensor(new RandomSensor({ seed: 0, posPulse: true, freq: 10 }));
    const mv = (lx, ly, dyaw) => continuous(() => { const c = Math.cos(F.yaw), s = Math.sin(F.yaw); F.x += c * lx - s * ly; F.y += s * lx + c * ly; F.yaw += dyaw; });
    F.logic('and', [r1], [mv(0, 0, -FIREFLY_TURN)]);
    F.logic('nand', [r1], [mv(0, 0, FIREFLY_TURN)]);
    F.logic('and', [al], [mv(FIREFLY_STEP, 0, -FIREFLY_TURN)]);
    F.logic('and', [r2], [mv(0.02, 0.02, 0)]);
    F.logic('nand', [r2], [mv(-0.02, -0.01, 0)]);
    F.firefly = true;
    this.objects.push(F);
  }

  // ----- movement -----
  _move(lx, ly) {
    const P = this.player, c = Math.cos(P.yaw), s = Math.sin(P.yaw);
    P.x += c * lx - s * ly; P.y += s * lx + c * ly;
  }
  _mouseLook() {
    const inp = this.input, P = this.player, C = this.camera;
    let mx = -inp.mouseDX / inp.viewW, my = -inp.mouseDY / inp.viewH;
    if (mx !== 0) { mx *= MOUSE_SENS_X; P.mouseAngleX += mx; P.yaw += mx; }
    if (my !== 0) {
      my *= MOUSE_SENS_Y;
      if (C.mouseAngleY + my <= -PITCH_LIMIT) my = -PITCH_LIMIT - C.mouseAngleY;
      if (C.mouseAngleY + my >= PITCH_LIMIT) my = PITCH_LIMIT - C.mouseAngleY;
      C.mouseAngleY += my; C.pitch += my;
    }
    inp.mouseDX = 0; inp.mouseDY = 0;
  }
  _physics() {
    const P = this.player, r = PLAYER_RADIUS;
    P.x = Math.min(Math.max(P.x, ARENA.x0 + r), ARENA.x1 - r);
    P.y = Math.min(Math.max(P.y, ARENA.y0 + r), ARENA.y1 - r);
    // Near sensors: sphere of radius `margin` against the player's cylinder
    const near = (o, s) => {
      const dx = P.x - o.x, dy = P.y - o.y, h = Math.max(0, Math.hypot(dx, dy) - PLAYER_R);
      const v = o.z < PLAYER_ZMIN ? PLAYER_ZMIN - o.z : (o.z > PLAYER_ZMAX ? o.z - PLAYER_ZMAX : 0);
      s.triggered = h * h + v * v <= s.margin * s.margin;
    };
    near(this.square, this.squareNear);
    for (const o of this.objects) if (o.near && !o.ended) near(o, o.near);
    for (const o of this.objects) if (o.firefly) { o.vz -= 9.8 * TICK; o.z = Math.max(FIREFLY_FLOOR, o.z + o.vz * TICK); if (o.z === FIREFLY_FLOOR) o.vz = 0; }
  }

  // ----- one logic tick -----
  step() {
    if (this.finished) return; // fixed rules: every row of Positions.csv has been played
    this.inbox = this.outbox; this.outbox = [];
    if (!this.exact && this.fixed.phase === 'search' && this.inbox.some(m => m.subject === 'Time_up' || m.subject === 'Return')) this.fixed.phase = 'return';
    this.messages.flash = false;
    const runScene = objs => {
      const triggered = new Set();
      for (const o of objs) { if (o.ended) continue; for (const s of o.sensors) s.activate(sn => sn.ctrls.forEach(c => triggered.add(c))); }
      // controllers in object order, then actuators
      const order = []; for (const o of objs) for (const c of o.ctrls) if (triggered.has(c)) order.push(c);
      for (const c of order) {
        if (c.kind === 'py') { c.fn(); continue; }
        const st = c.sensors.map(s => s.state);
        let out = c.kind === 'or' ? st.some(Boolean) : st.every(Boolean);
        if (c.kind === 'nand') out = !out;
        for (const a of c.acts) {
          if (out) { if (a.continuous) c.obj.active.set(a, true); else (c.obj.pendingOnce ||= []).push(a); }
          else if (a.continuous) c.obj.active.delete(a);
        }
      }
      for (const o of objs) {
        if (o.pendingOnce) { const list = o.pendingOnce; o.pendingOnce = null; for (const a of list) a.run(); }
        for (const a of o.active.keys()) a.run();
      }
    };
    const startCount = this.objects.length;
    runScene(this.objects.slice(0, startCount));
    if (this.hudActive && !this._hudPending) { if (this.hudTicks++ > 0) this.text003.p.HUD_clock += TICK; runScene(this.hud); }
    this._hudPending = false;
    // fireflies expire; ended objects are removed
    for (const o of this.objects) if (o.firefly && --o.life <= 0) o.ended = true;
    this.objects = this.objects.filter(o => !o.ended);
    this._physics();
    { const P = this.player; this.distance += Math.hypot(P.x - this._lastX, P.y - this._lastY); this._lastX = P.x; this._lastY = P.y; }
    if (!this.exact) {
      // fixed: the square shows exactly while the player should return to it, and standing anywhere on it
      // ends the round (the original's Near sensor fires only on entry, so waiting on the square could stall)
      this.messages.squareVisible = this.fixed.phase === 'return';
      const P = this.player, Q = this.square;
      if (this.fixed.phase === 'return' && Math.hypot(P.x - Q.x, P.y - Q.y, P.z - Q.z) <= 10.0) this.sendDone(Q);
    }
    this.tick++; this.time += TICK;
  }
  targets() { return this.objects.filter(o => o.name === 'Target'); }
  fireflies() { return this.objects.filter(o => o.firefly); }
}

// Positions.csv -> rows of [x, y, z] as the game places them (x is the 2nd value, y the 1st)
export function parsePositions(text) {
  return text.trim().split(/\r?\n/).map(line => {
    const v = line.split(',').map(s => s.trim()).filter(s => s !== '').map(Number), out = [];
    for (let i = 0; i + 2 < v.length; i += 3) out.push([v[i + 1], v[i], v[i + 2]]);
    return out;
  });
}

// The three log files, exactly as the original writes them (Python "%f", trailing space, Windows line ends)
export const fmt = x => (Math.round(x * 1e6) / 1e6).toFixed(6);
export function logFileNames(d) { const b = `Trajectory_${d.getMonth() + 1}_${d.getDate()}_${d.getHours()}_${d.getMinutes()}`; return { traj: b + '.txt', event: b + '_event.txt', message: b + '_message.txt' }; }
