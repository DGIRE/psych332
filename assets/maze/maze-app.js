// The MAZE game page: settings, input, the 60 Hz logic loop, the HUD, sound, and the session files.
import { MazeGame, parsePositions, TICK, fmt, logFileNames } from './maze-engine.js';
import { MazeRenderer } from './maze-render.js';
import { MAZE_DRIVE_URL, buildRecord, upload, fileName } from './maze-drive.js';

const BASE = new URL('./', import.meta.url).href;
const $ = id => document.getElementById(id);
const PAGE_VERSION = '2026-12-16';

let rows = null, sceneData = null, game = null, view = null, running = false, paused = false;
let audio = null, clickBuf = null, files = null, sessionInfo = null, lastFrame = 0, acc = 0, rafId = 0;
const keys = new Set(), usage = { keys: 0, mouseMoves: 0, mouseButton: 0 };
let mouseDX = 0, mouseDY = 0, lmb = false;

async function loadAssets() {
  if (rows) return;
  const [pos, sc] = await Promise.all([fetch(BASE + 'Positions.csv').then(r => r.text()), fetch(BASE + 'maze-scene.json').then(r => r.json())]);
  rows = parsePositions(pos); sceneData = sc;
}

function settings() {
  const version = document.querySelector('input[name="maze-version"]:checked').value;
  const exact = document.querySelector('input[name="maze-rules"]:checked').value === 'exact';
  const drive = $('maze-drive').checked && !!MAZE_DRIVE_URL, download = $('maze-download').checked;
  const code = $('maze-code').value.trim();
  return { version, exact, drive, download, record: drive || download, code };
}

// ---------- saving to the course Drive folder (MAZE_DATA, see maze-drive.js) ----------
// With "Save to Drive" ticked, the whole session so far is sent every 60 s (a checkpoint, replaced each time) and
// once more at the end, so a closed tab loses at most a minute. "Download" is independent of it.
let saveTimer = 0, lastSave = null, choice = { drive: false, download: false };
async function saveToDrive(complete) {
  if (!files || !game) return null;
  const rec = buildRecord({ game, info: sessionInfo, files, usage, complete });
  if (!MAZE_DRIVE_URL) return { sent: false, reason: 'no Drive address set', rec };
  const res = await upload(rec); lastSave = res; return { ...res, rec };
}
// ---------- session files (the original's three text files plus a settings file) ----------
function newFiles(start) {
  const names = logFileNames(start);
  return { names, traj: [], event: [], message: [] };
}
function onLog(kind, v) {
  if (!files) return;
  if (kind === 'trajectory') files.traj.push(`${fmt(v[0])} ${fmt(v[1])} ${fmt(v[2])} ${fmt(v[3])} ${fmt(v[4])} \r\n`);
  else if (kind === 'event') { files.event.push(`${fmt(v.timer1)} \r\n`); files.message.push(`${v.msg} \r\n`); }
}

// ---------- start, pause, end ----------
async function start() {
  const s = settings();
  if (s.record && !s.code) { $('maze-code').focus(); $('maze-code-msg').textContent = 'Type your player code (for example your lab group code) before you start.'; return; }
  $('maze-code-msg').textContent = '';
  $('maze-start').disabled = true; $('maze-status').textContent = 'Loading…';
  try { await loadAssets(); } catch (e) { $('maze-status').textContent = 'Could not load the game files. Reload the page and try again.'; $('maze-start').disabled = false; return; }
  const startDate = new Date();
  files = s.record ? newFiles(startDate) : null; choice = { drive: s.drive, download: s.download };
  let t0 = null;
  game = new MazeGame({ version: s.version, exact: s.exact, rows, log: onLog, clock: () => { const t = performance.now(); if (t0 === null) t0 = t; return (t - t0) / 1000; } });
  sessionInfo = {
    session_id: (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')),
    player_code: s.code || null, data_collection: { drive: s.drive, download: s.download }, version: s.version, rules: s.exact ? 'exact original' : 'fixed',
    started: startDate.toISOString(), started_local: startDate.toString(), page: location.href.split('?')[0], page_version: PAGE_VERSION,
    logic_rate_hz: 60, positions_file: 'Positions.csv (93 rows, as in the original build)',
    screen: { width: screen.width, height: screen.height }, pixel_ratio: window.devicePixelRatio || 1,
    game_build: `Game1_${s.version === 'mist' ? 'mist' : 'wall'}${s.version === 'walls' ? '' : '_stamps'} (Blender Game Engine 2.73), browser rebuild ${PAGE_VERSION}`,
    user_agent: navigator.userAgent, language: navigator.language,
  };
  $('maze-setup').hidden = true; $('maze-results').hidden = true; $('maze-play').hidden = false;
  if (view) view.dispose();
  view = new MazeRenderer($('maze-canvas'), sceneData, BASE, s.version);
  if (new URLSearchParams(location.search).has('debug')) window.__maze = { game, view }; // test hook, only with ?debug
  layoutHud();
  // sound: the sync click of the patient build
  if (s.version === 'patient') {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (!clickBuf) clickBuf = pluck(audio);
      audio.resume();
    } catch { clickBuf = null; }
  }
  hudFlash = s.version === 'patient'; hudState = null;
  clearInterval(saveTimer); lastSave = null;
  if (choice.drive && files) saveTimer = setInterval(() => { if (running && !paused) saveToDrive(false); }, 60000);
  finishing = false; running = true; paused = false; acc = 0; lastFrame = performance.now();
  $('maze-status').textContent = '';
  showPause(true, 'Click the game to start. Move with the mouse and the left button, or with the arrow keys and W.');
  rafId = requestAnimationFrame(frame);
}

function frame(now) {
  if (!running) return;
  rafId = requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - lastFrame) / 1000); lastFrame = now;
  if (paused) { view.draw(game); return; }
  acc += dt;
  let steps = 0, flashed = false, clicks = 0;
  while (acc >= TICK && steps < 5) { // the original allows up to 5 logic steps per displayed frame
    const inp = game.input;
    inp.keys = keys; inp.lmb = lmb; inp.mouseDX = mouseDX; inp.mouseDY = mouseDY; inp.moved = mouseDX !== 0 || mouseDY !== 0;
    const box = $('maze-canvas').getBoundingClientRect(); inp.viewW = box.width || 1280; inp.viewH = box.height || 960;
    mouseDX = 0; mouseDY = 0;
    const c0 = game.messages.click;
    game.step(); acc -= TICK; steps++;
    if (game.messages.flash) flashed = true;
    clicks += game.messages.click - c0;
  }
  if (steps === 5) acc = 0;
  if (clicks && clickBuf && audio) { const src = audio.createBufferSource(); src.buffer = clickBuf; src.connect(audio.destination); src.start(); }

  const m = game.messages;
  drawHud(String(m.score), m.text002, m.clock, flashed);
  view.draw(game);
  if (game.finished && !finishing) { finishing = true; setTimeout(() => { if (running) end(); }, 2500); } // fixed rules: all rows played
}

function showPause(on, text) {
  paused = on; $('maze-overlay').hidden = !on;
  if (text) $('maze-overlay-text').textContent = text;
}

async function end() {
  if (!running) return;
  running = false; cancelAnimationFrame(rafId); clearInterval(saveTimer);
  if (document.pointerLockElement) document.exitPointerLock();
  sessionInfo.canvas = { width: $('maze-canvas').clientWidth, height: $('maze-canvas').clientHeight };
  $('maze-play').hidden = true; $('maze-setup').hidden = false; $('maze-start').disabled = false;
  const R = $('maze-results'); R.hidden = false;
  const rec = buildRecord({ game, info: sessionInfo, files, usage, complete: true }), S = rec.summary;
  $('maze-summary').textContent = `Session over: ${Math.round(S.time_on_game_s)} s of play, ${S.rewards_found} reward${S.rewards_found === 1 ? '' : 's'} found, `
    + `${Math.round(S.distance_traveled)} units walked, ${S.rounds_completed} round${S.rounds_completed === 1 ? '' : 's'} finished.`;
  const dl = $('maze-downloads'); dl.innerHTML = '';
  if (!files) { dl.innerHTML = '<p class="small muted">Saving and downloading were both off, so nothing was recorded or sent.</p>'; return; }
  const status = document.createElement('p'); status.className = 'small'; dl.appendChild(status);
  const box = document.createElement('div'); dl.appendChild(box);
  const gzName = fileName(rec), gz = await gzipBytes(JSON.stringify(rec));
  const list = [[gzName, gz], [files.names.traj, files.traj.join('')], [files.names.event, files.event.join('')], [files.names.message, files.message.join('')]];
  if (choice.download) showDownloads(box, list);
  if (!choice.drive) { status.textContent = 'Not sent to the course Drive folder (not ticked).'; return; }
  status.textContent = 'Saving to the course Drive folder…';
  const res = await upload(rec);
  if (res.sent) { status.textContent = `Sent to the course Drive folder as ${res.name}.`; return; }
  status.textContent = `Could not reach the course Drive folder (${res.reason}).` + (choice.download ? ' Download your files below and hand them in.' : ' Download your files instead and hand them in:');
  if (!choice.download) showDownloads(box, list);
}

function showDownloads(dl, list) {
  const zipName = list[1][0].replace('.txt', '.zip');
  const all = document.createElement('button'); all.type = 'button'; all.textContent = `Download all (${zipName})`;
  all.addEventListener('click', () => save(zipName, makeZip(list), 'application/zip'));
  dl.appendChild(all);
  const ul = document.createElement('ul');
  for (const [name, data] of list) {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button'; b.className = 'secondary'; b.textContent = name;
    b.addEventListener('click', () => save(name, typeof data === 'string' ? new TextEncoder().encode(data) : data, name.endsWith('.gz') ? 'application/gzip' : 'text/plain'));
    li.appendChild(b); li.append(` ${(typeof data === 'string' ? data.length : data.byteLength).toLocaleString()} bytes`); ul.appendChild(li);
  }
  dl.appendChild(ul);
}

async function gzipBytes(text) {
  if (typeof CompressionStream !== 'function') return new TextEncoder().encode(text);
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function save(name, bytes, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// store-only zip, enough for a few text files
function makeZip(list) {
  const enc = new TextEncoder(), crcT = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const parts = [], central = []; let off = 0;
  const d = new Date(), dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const [name, text] of list) {
    const nb = enc.encode(name), data = typeof text === 'string' ? enc.encode(text) : text, c = crc(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(10, dosT, true); h.setUint16(12, dosD, true);
    h.setUint32(14, c, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(h.buffer), nb, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(12, dosT, true); ch.setUint16(14, dosD, true);
    ch.setUint32(16, c, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nb.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), nb);
    off += 30 + nb.length + data.length;
  }
  const cdSize = central.reduce((s, p) => s + p.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, list.length, true); e.setUint16(10, list.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let p = 0; for (const a of all) { out.set(a, p); p += a.length; } return out;
}

// The sync click: a 0.3 s plucked G (392 Hz), synthesized like the original's sound file (Karplus-Strong string)
function pluck(ctx) {
  const sr = ctx.sampleRate, n = Math.round(0.3 * sr), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  const p = Math.round(sr / 392), line = new Float32Array(p);
  for (let i = 0; i < p; i++) line[i] = Math.random() * 2 - 1;
  let k = 0, prev = 0;
  for (let i = 0; i < n; i++) { const v = line[k]; const nv = 0.996 * 0.5 * (v + prev); prev = v; line[k] = nv; d[i] = 0.9 * v; k = (k + 1) % p; }
  return buf;
}

// ---------- HUD placement: from the original HUD camera (lens 35 mm, 5.88 units above the HUD plane) ----------
function layoutHud() {
  const { w, h } = view.resize();
  const box = $('maze-stage'); box.style.width = w + 'px'; box.style.height = h + 'px';
  const c = $('maze-hud'), dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); hudState = null;
}
// The HUD as measured on the original (16:9 frame, positions as fractions of width W and height H):
// clock: DejaVu Sans, cap height 0.110 H, baseline 0.633 H, left 0.018 W; message: cap 0.063 H, baseline 0.783 H,
// left 0.032 W; "Score:" (a humanist sans, dark purple): cap 0.091 H, baseline 0.962 H, left 0.024 W;
// score: digit height 0.137 H, baseline 0.975 H, left 0.237 W. Text #ccd4db; "Score:" #3d0331.
// Sync square (patient version): black, left 0.8935 W, top 0.815 H, 0.1015 W square; the white flash square is
// a little larger and lower-left (left 0.8686 W, bottom 0.0015 H, 0.116 W square).
let hudFlash = false, hudState = null;
const HUD_FONT = '"DejaVu Sans", "Bitstream Vera Sans", Verdana, Geneva, sans-serif';
const LABEL_FONT = 'Calibri, Carlito, "Gill Sans", "Segoe UI", sans-serif';
const capCache = new Map();
function capRatio(ctx, family, ch) { // cap (or digit) height per px of font size, for whatever font the browser picked
  const key = family + ch; if (capCache.has(key)) return capCache.get(key);
  ctx.font = `100px ${family}`; const m = ctx.measureText(ch); const r = (m.actualBoundingBoxAscent || 72) / 100;
  capCache.set(key, r); return r;
}
function drawHud(score, msg, clock, flash) {
  const key = score + '|' + msg + '|' + clock + '|' + flash;
  if (key === hudState) return; hudState = key;
  const c = $('maze-hud'), ctx = c.getContext('2d'), W = c.width, H = c.height;
  ctx.clearRect(0, 0, W, H); ctx.textBaseline = 'alphabetic';
  const text = (str, family, capH, x, y, color, ch) => {
    if (!str) return; const px = capH * H / capRatio(ctx, family, ch);
    ctx.font = `${px}px ${family}`; ctx.fillStyle = color; ctx.fillText(str, x * W, y * H);
  };
  text(clock, HUD_FONT, 0.110, 0.018, 0.633, '#ccd4db', 'T');
  text(msg, HUD_FONT, 0.063, 0.032, 0.783, '#ccd4db', 'R');
  text('Score:', LABEL_FONT, 0.091, 0.024, 0.962, '#3d0331', 'S');
  text(score, HUD_FONT, 0.137, 0.237, 0.975, '#ccd4db', '0');
  if (hudFlash) {
    ctx.fillStyle = '#000'; ctx.fillRect(0.8935 * W, 0.815 * H, 0.1015 * W, 0.1015 * W);
    if (flash) { const s = 0.116 * W; ctx.fillStyle = '#fff'; ctx.fillRect(0.8686 * W, H * (1 - 0.0015) - s, s, s); }
  }
}

// ---------- input ----------
const GAME_KEYS = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);
window.addEventListener('keydown', e => {
  if (!running || paused) return;
  const k = e.key.toLowerCase();
  if (GAME_KEYS.has(k)) { keys.add(k); usage.keys++; e.preventDefault(); }
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => { keys.clear(); lmb = false; });

let lockedAt = 0, lockSeen = false, finishing = false;
function setup() {
  $('maze-start').addEventListener('click', start);
  $('maze-end').addEventListener('click', end);
  const codeRow = () => { $('maze-code-row').hidden = !($('maze-drive').checked || $('maze-download').checked); };
  for (const id of ['maze-drive', 'maze-download']) $(id).addEventListener('change', codeRow);
  if (!MAZE_DRIVE_URL) { $('maze-drive').checked = false; $('maze-drive').disabled = true; $('maze-drive').parentElement.append(' (not connected on this copy of the site)'); }
  codeRow();
  const stage = $('maze-stage');
  stage.addEventListener('click', () => {
    if (!running) return;
    if (paused) { showPause(false); keys.clear(); }
    if (stage.requestPointerLock && document.pointerLockElement !== stage) { try { stage.requestPointerLock(); } catch { } }
  });
  stage.addEventListener('mousedown', e => { if (running && !paused && e.button === 0) { lmb = true; usage.mouseButton++; } });
  window.addEventListener('mouseup', e => { if (e.button === 0) lmb = false; });
  document.addEventListener('mousemove', e => {
    if (!running || paused || document.pointerLockElement !== stage) return;
    // Browsers report one large jump as the pointer locks (sometimes before 'pointerlockchange');
    // skip the first event and the first 100 ms of each lock.
    if (!lockSeen) { lockSeen = true; lockedAt = performance.now(); return; }
    if (performance.now() - lockedAt < 100) return;
    mouseDX += e.movementX || 0; mouseDY += e.movementY || 0; usage.mouseMoves++;
  });
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement !== stage) lockSeen = false;
    if (running && document.pointerLockElement !== stage && !paused) { lmb = false; showPause(true, 'Paused. Click the game to go on, or press "End session".'); }
  });
  window.addEventListener('resize', () => { if (view) layoutHud(); });
}
setup();
