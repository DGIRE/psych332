#!/usr/bin/env python3
"""Combine MAZE_DATA session files into two tables for analysis across players.

Download the course Drive folder (or some of its MAZE_DATA_*.json.gz files) into a folder, then:

    python tools/maze_combine.py <folder> [--out <folder>] [--complete-only]

writes
    maze_sessions.csv           one row per session: player_code, session_id, settings, time_on_game_s,
                                rewards_found, distance_traveled, rounds_completed, ...
    maze_trajectories.csv.gz    one row per sample: session_id, player_code, t, x, y, yaw, pitch
    maze_events.csv             one row per logged event: session_id, player_code, timer1, msg

pandas:  pd.read_csv('maze_trajectories.csv.gz')   R:  read.csv(gzfile('maze_trajectories.csv.gz'))
A single file: json.load(gzip.open(path)) gives the record; its columns are lists of equal length.

Standard library only. SPDX-License-Identifier: MIT
"""
import argparse, csv, glob, gzip, json, os, sys


def load(path):
    with open(path, 'rb') as fh:
        raw = fh.read()
    return json.loads(gzip.decompress(raw) if raw[:2] == b'\x1f\x8b' else raw)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('folder')
    ap.add_argument('--out', default='.')
    ap.add_argument('--complete-only', action='store_true', help='skip sessions saved only as a checkpoint')
    a = ap.parse_args()
    paths = sorted(glob.glob(os.path.join(a.folder, 'MAZE_DATA_*.json.gz')) + glob.glob(os.path.join(a.folder, 'MAZE_DATA_*.json')))
    if not paths:
        sys.exit(f'no MAZE_DATA files in {a.folder}')
    recs = []
    for p in paths:
        r = load(p)
        if r.get('format') != 'MAZE_DATA v1':
            print('skipped (not MAZE_DATA v1):', p); continue
        if a.complete_only and not r.get('complete'):
            continue
        recs.append(r)
    os.makedirs(a.out, exist_ok=True)

    cols = ['player_code', 'session_id', 'started', 'complete', 'version', 'rules', 'time_on_game_s', 'wall_time_s',
            'rewards_found', 'score_shown', 'distance_traveled', 'rounds_completed', 'logic_ticks', 'user_agent']
    with open(os.path.join(a.out, 'maze_sessions.csv'), 'w', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh); w.writerow(cols)
        for r in recs:
            row = {**r['summary'], **r['settings'], 'player_code': r['player_code'], 'session_id': r['session_id'],
                   'started': r['started'], 'complete': r['complete'], 'user_agent': r['device'].get('user_agent', '')}
            w.writerow([row.get(c, '') for c in cols])

    n = 0
    with gzip.open(os.path.join(a.out, 'maze_trajectories.csv.gz'), 'wt', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh); w.writerow(['session_id', 'player_code', 't', 'x', 'y', 'yaw', 'pitch'])
        for r in recs:
            T = r['trajectory']
            for row in zip(T['clock'], T['x'], T['y'], T['yaw'], T['pitch']):
                w.writerow([r['session_id'], r['player_code'], *row]); n += 1

    with open(os.path.join(a.out, 'maze_events.csv'), 'w', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh); w.writerow(['session_id', 'player_code', 'timer1', 'msg'])
        for r in recs:
            for t, m in zip(r['events']['timer1'], r['events']['msg']):
                w.writerow([r['session_id'], r['player_code'], t, m])

    print(f'{len(recs)} sessions, {n} trajectory samples -> {a.out}')


if __name__ == '__main__':
    main()
