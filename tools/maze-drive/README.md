# MAZE_DATA: saving game sessions to the course Drive folder

The MAZE game page (`data/maze/game/`) saves each session, when the player ticks **Save my session to the course Google Drive folder**, as one
file in the course Drive folder **MAZE** (`10DaKtLA5-C44fg0DTlTUUYpcA9nWVYQ6`):

`MAZE_DATA_<yyyymmdd-hhmmss>_<player code>_<id>.json.gz`, gzip-compressed JSON, one session per file
(about 150 kB for 10 minutes of play). The format is described at the top of `assets/maze/maze-drive.js`:
a `summary` (time on game, rewards found, distance traveled, rounds), the settings and device, the
trajectory and events as columns, and enough to rebuild the original three log files byte for byte.

A static site cannot write to Drive by itself, so a small Google Apps Script web app (`Code.gs`, in this
folder) receives the sessions and writes the files. It runs under the account that deploys it.

## Current deployment

Deployed 16 December 2026 as the Apps Script project **MAZE_DATA receiver** (dhgire@uw.edu, execute as me, access anyone); its address is in `MAZE_DRIVE_URL`. Tested from the live site: a session was saved to the folder, replaced by its next checkpoint, listed and loaded back (the test file was then trashed).

## Set up (once)

1. Open <https://script.google.com>, signed in as the account that owns the MAZE folder, and click
   **New project**. Name it `MAZE_DATA receiver`.
2. Replace the editor's contents with `Code.gs` from this folder and save.
3. **Deploy → New deployment**, type **Web app**: *Execute as* **Me**, *Who has access* **Anyone**
   (if your Workspace only offers "Anyone within University of Washington", students must be signed in to
   their UW Google account in the same browser for saving to work). Click **Deploy** and allow access
   (Google asks once, for Drive).
4. Copy the **Web app URL** (it ends in `/exec`) into `MAZE_DRIVE_URL` in `assets/maze/maze-drive.js`,
   then commit and push.
5. Test: play a short session with **Save my session to the course Google Drive folder** ticked; a `MAZE_DATA_…json.gz` file appears in
   the folder within a minute. `<URL>?list=1` lists the sessions.

After editing `Code.gs`, use **Deploy → Manage deployments → Edit → New version** so the address stays the same.

## Reading the data

- Site pages: `listSessions()` and `loadSession(id)` in `assets/maze/maze-drive.js` read through the same
  web app (`?list=1`, `?id=<file id>`); `toOriginalFiles(record)` rebuilds the original log files and
  `trajectoryRows(records)` stacks sessions into one table.
- Analyses across players: download the folder, then
  `python tools/maze_combine.py <folder> --out <folder>` writes `maze_sessions.csv` (one row per
  session), `maze_trajectories.csv.gz` and `maze_events.csv`, keyed by `player_code` and `session_id`.
- A session saved only as a checkpoint (the tab was closed) has `"complete": false`.

## Privacy

Anyone with the web app address can list and read the sessions. They hold player codes, not names. To
restrict reading, set `READ_KEY` in `Code.gs` and pass `key` to `listSessions` and `loadSession`.
