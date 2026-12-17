/**
 * MAZE_DATA receiver: a Google Apps Script web app that saves each MAZE game session as one file in the
 * course Drive folder, and serves the sessions back to the course site for analysis and display.
 *
 *   POST (from the game, assets/maze/maze-drive.js): {name, summary, gzip_b64 | json}
 *        -> saves MAZE_DATA_<...>.json.gz in the folder; a later checkpoint of the same session replaces it.
 *   GET ?list=1        -> {sessions: [summary rows, newest first, each with its file id]}
 *   GET ?id=<file id>  -> the full session record (JSON)
 *
 * Set up once (about 5 minutes; see tools/maze-drive/README.md), then paste the /exec address into
 * MAZE_DRIVE_URL in assets/maze/maze-drive.js.
 *
 * SPDX-FileCopyrightText: 2026 DGIRE
 * SPDX-License-Identifier: MIT
 */
var FOLDER_ID = '10DaKtLA5-C44fg0DTlTUUYpcA9nWVYQ6';
// Optional: a word that readers must add as &key=... to list or load sessions. Empty = anyone with the address.
var READ_KEY = '';
var MAX_BYTES = 5 * 1024 * 1024;
var NAME_RE = /^MAZE_DATA_\d{8}-\d{6}_[A-Za-z0-9-]{1,32}_[0-9a-f-]{8}\.json\.gz$/;

function doPost(e) {
  try {
    var p = JSON.parse(e.postData.contents);
    if (!NAME_RE.test(p.name || '')) return reply({ ok: false, error: 'bad file name' });
    var bytes;
    if (p.gzip_b64) bytes = Utilities.base64Decode(p.gzip_b64);
    else if (p.json) bytes = Utilities.gzip(Utilities.newBlob(p.json, 'application/json')).getBytes();
    else return reply({ ok: false, error: 'no data' });
    if (bytes.length > MAX_BYTES) return reply({ ok: false, error: 'too large' });
    // check that it is a MAZE_DATA record before saving it
    var rec = JSON.parse(Utilities.ungzip(Utilities.newBlob(bytes, 'application/gzip')).getDataAsString());
    if (rec.format !== 'MAZE_DATA v1' || !rec.session_id) return reply({ ok: false, error: 'not a MAZE_DATA record' });
    var summary = JSON.stringify(p.summary || {}).slice(0, 4000);

    var lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      var folder = DriveApp.getFolderById(FOLDER_ID);
      var old = folder.getFilesByName(p.name);
      while (old.hasNext()) old.next().setTrashed(true);       // replace the earlier checkpoint of this session
      var file = folder.createFile(Utilities.newBlob(bytes, 'application/gzip', p.name));
      file.setDescription(summary);
    } finally { lock.releaseLock(); }
    return reply({ ok: true, name: p.name });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

function doGet(e) {
  var q = e.parameter || {};
  if (READ_KEY && q.key !== READ_KEY) return reply({ ok: false, error: 'key required' });
  var folder = DriveApp.getFolderById(FOLDER_ID);
  if (q.id) {
    var f = DriveApp.getFileById(q.id);
    var parents = f.getParents(), inFolder = false;
    while (parents.hasNext()) if (parents.next().getId() === FOLDER_ID) inFolder = true;
    if (!inFolder || f.isTrashed() || !NAME_RE.test(f.getName())) return reply({ ok: false, error: 'not a session file' });
    return ContentService.createTextOutput(Utilities.ungzip(f.getBlob().setContentType('application/gzip')).getDataAsString())
      .setMimeType(ContentService.MimeType.JSON);
  }
  var rows = [], it = folder.getFiles();
  while (it.hasNext()) {
    var file = it.next();
    if (!NAME_RE.test(file.getName())) continue;
    var row = {};
    try { row = JSON.parse(file.getDescription() || '{}'); } catch (x) {}
    row.file_id = file.getId(); row.file_name = file.getName(); row.bytes = file.getSize();
    rows.push(row);
  }
  rows.sort(function (a, b) { return a.file_name < b.file_name ? 1 : -1; });
  return reply({ ok: true, format: 'MAZE_DATA v1', sessions: rows });
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
