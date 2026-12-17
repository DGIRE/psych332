// MAZE_DATA: one file per session, saved to the course Google Drive folder, readable by the site.
//
// Format ("MAZE_DATA v1"): gzip-compressed JSON, named MAZE_DATA_<yyyymmdd-hhmmss>_<player code>_<id>.json.gz.
// Columns are stored as arrays, so a session loads straight into a table (pandas, R, JavaScript), and sessions
// combine by stacking rows with player_code and session_id as keys. Gzip keeps a 10-minute session near 150 kB.
//
//   format, session_id, player_code, complete (false while the session is still running: a checkpoint)
//   summary:   time_on_game_s (play time, pauses excluded), wall_time_s, rewards_found (targets reached),
//              score_shown (the game's counter), distance_traveled (arena units), rounds_completed, logic_ticks
//   settings:  version (patient | walls | mist), rules (exact | fixed), tick_rate_hz, game_build
//   device:    screen, canvas, pixel_ratio, user_agent, language, input_used
//   trajectory: x, y, yaw, pitch, clock (one sample every 2nd logic tick, as in the original Trajectory file)
//   events:    timer1 (array) and msg (one letter per event: R reward, S start square, A return message)
//   original_files: the three original file names; each line of them is the values printed with 6 decimals
//              and a space, then CR LF (toOriginalFiles below rebuilds them exactly)
//
// The Drive side is a small Google Apps Script web app (tools/maze-drive/Code.gs), deployed 16 December 2026 as
// "MAZE_DATA receiver" under dhgire@uw.edu (Execute as: me; access: anyone). Empty this to stop sending.
export const MAZE_DRIVE_URL = 'https://script.google.com/macros/s/AKfycbwlNQsUm0UFHZuFpHlJA9I1l81FvpNf0fLqj47_LgR9JdjkbAE1p6E-zOl6WjDjBHtX6g/exec';

import { TICK, fmt } from './maze-engine.js';

export const FORMAT = 'MAZE_DATA v1';
const r6 = v => Math.round(v * 1e6) / 1e6; // the original prints %f, so 6 decimals keep every value

export function buildRecord({ game, info, files, usage, complete }) {
  const T = game.trajectory, col = k => T.map(row => r6(row[k]));
  return {
    format: FORMAT,
    session_id: info.session_id,
    player_code: info.player_code,
    complete,
    started: info.started,
    saved: new Date().toISOString(),
    summary: {
      time_on_game_s: +(game.tick * TICK).toFixed(3),
      wall_time_s: +((Date.now() - Date.parse(info.started)) / 1000).toFixed(1),
      rewards_found: game.rewards,
      score_shown: game.messages.score,
      distance_traveled: +game.distance.toFixed(2),
      rounds_completed: roundsCompleted(game.events),
      logic_ticks: game.tick,
    },
    settings: { version: info.version, rules: info.rules, tick_rate_hz: 60, game_build: info.game_build, data_collection: info.data_collection },
    device: { screen: info.screen, canvas: info.canvas, pixel_ratio: info.pixel_ratio, user_agent: info.user_agent,
      language: info.language, input_used: { ...usage } },
    units: { distance: 'arena units (the arena is 114.8 x 199.4)', time: 's', yaw: 'rad', pitch: 'rad (pi/2 = level)' },
    trajectory: { x: col(0), y: col(1), yaw: col(2), pitch: col(3), clock: col(4) },
    events: { timer1: game.events.map(e => r6(e.timer1)), msg: game.events.map(e => e.msg).join('') },
    original_files: files ? [files.names.traj, files.names.event, files.names.message] : [],
  };
}

// A start-square visit is logged as a pair of S lines; count the pairs.
export function roundsCompleted(events) {
  return events.filter((e, i, a) => e.msg === 'S' && (i === 0 || a[i - 1].msg !== 'S' || e.timer1 - a[i - 1].timer1 > 3)).length;
}

export function fileName(rec) {
  const d = new Date(rec.started), p = n => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  const code = String(rec.player_code).replace(/[^A-Za-z0-9-]+/g, '-').slice(0, 32) || 'anon';
  return `MAZE_DATA_${stamp}_${code}_${rec.session_id.slice(0, 8)}.json.gz`;
}

async function gzip(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).text();
}
function b64(bytes) {
  let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// Send the whole record; the script replaces the earlier checkpoint of the same session.
// Sent as text/plain so the browser makes a simple request (no preflight); the reply cannot be read (no-cors),
// so success is checked on the next listSessions().
export async function upload(rec) {
  if (!MAZE_DRIVE_URL) return { sent: false, reason: 'no Drive address set' };
  const name = fileName(rec), body = JSON.stringify(rec);
  const payload = { name, summary: summaryRow(rec) };
  if (typeof CompressionStream === 'function') payload.gzip_b64 = b64(await gzip(body));
  else payload.json = body;
  try {
    await fetch(MAZE_DRIVE_URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(payload) });
    return { sent: true, name, bytes: payload.gzip_b64 ? Math.round(payload.gzip_b64.length * 3 / 4) : body.length };
  } catch (e) {
    return { sent: false, reason: String(e) };
  }
}

// One flat row per session: what the class table and the Drive file description hold.
export function summaryRow(rec) {
  return { session_id: rec.session_id, player_code: rec.player_code, started: rec.started, complete: rec.complete,
    version: rec.settings.version, rules: rec.settings.rules, ...rec.summary };
}

// ---------- reading, for the site's analysis and display pages ----------
// listSessions(): one summary row per session file in the folder (newest first), with its Drive file id.
export async function listSessions(url = MAZE_DRIVE_URL, key = '') {
  const r = await fetch(`${url}?list=1${key ? '&key=' + encodeURIComponent(key) : ''}`);
  if (!r.ok) throw new Error(`MAZE_DATA list: HTTP ${r.status}`);
  return (await r.json()).sessions;
}
// loadSession(id): the full record of one session.
export async function loadSession(id, url = MAZE_DRIVE_URL, key = '') {
  const r = await fetch(`${url}?id=${encodeURIComponent(id)}${key ? '&key=' + encodeURIComponent(key) : ''}`);
  if (!r.ok) throw new Error(`MAZE_DATA load: HTTP ${r.status}`);
  return await r.json();
}
// readFile(bytes): a downloaded MAZE_DATA_*.json.gz file (from Drive, or picked with <input type=file>).
export async function readFile(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return JSON.parse(u8[0] === 0x1f && u8[1] === 0x8b ? await gunzip(u8) : new TextDecoder().decode(u8));
}
// Long table of every sample of several sessions: rows of {session_id, player_code, t, x, y, yaw, pitch}.
export function trajectoryRows(records) {
  const rows = [];
  for (const rec of records) {
    const T = rec.trajectory;
    for (let i = 0; i < T.x.length; i++) rows.push({ session_id: rec.session_id, player_code: rec.player_code,
      t: T.clock[i], x: T.x[i], y: T.y[i], yaw: T.yaw[i], pitch: T.pitch[i] });
  }
  return rows;
}
// The three original text files of a session, byte for byte as the 2016 game writes them.
export function toOriginalFiles(rec) {
  const f = fmt, T = rec.trajectory, E = rec.events, lines = [];
  for (let i = 0; i < T.x.length; i++) lines.push(`${f(T.x[i])} ${f(T.y[i])} ${f(T.yaw[i])} ${f(T.pitch[i])} ${f(T.clock[i])} \r\n`);
  return {
    trajectory: lines.join(''),
    event: E.timer1.map(t => `${f(t)} \r\n`).join(''),
    message: [...E.msg].map(m => `${m} \r\n`).join(''),
  };
}
