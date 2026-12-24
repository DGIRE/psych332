#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Build the files behind the Human Neurophysiology page (data/human-neurophysiology/) from OpenNeuro ds004752.

    git clone --depth 1 https://github.com/OpenNeuroDatasets/ds004752 ds        # tables; the recordings are only links there
    python tools/build_human_neurophysiology.py ds edf                          # downloads about 0.9 GB of recordings into edf/
    python tools/build_human_neurophysiology.py --text            # after editing tools/src/human_neurophysiology_lessons.json

Output:
  index.json                    participants, contacts (MNI mm), trials, lesson moments
  sub-XX_trial-NN.bin.gz        one 8 s trial: every contact, int16 in steps given in index.json
  sub-XX_average.bin.gz         every contact: power at 30 frequencies x 80 times, relative to fixation, averaged over trials

Signals: resampled to 500 Hz within each trial (anti-aliased, good to about 200 Hz), scalp of sub-01 kept at its 200 Hz.
Nothing else is done to the traces: no filter, no new reference.

Two errors in the published coordinate tables are corrected here; check_positions() repeats the evidence:
  sub-10  the 64 grid rows and the _AHL rows are shifted by one electrode: the table lists grid A..H, then AHL, under the names
          AHL, grid A..H. As listed, grid column H would lie along the hippocampus and AHL on the brain's surface.
  sub-11  mPHL and mPHR are exchanged: mPHL (left by name) has right-sided coordinates and mPHR left-sided ones.
"""
import glob, gzip, json, os, re, sys, urllib.request
from math import gcd
import numpy as np, pandas as pd
from scipy import signal as sg
from scipy.spatial import cKDTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'human-neurophysiology')
FS, SEC = 500, 8
USE = {'10': [1, 8, 9, 14, 20, 22], '11': [4, 5, 19, 21, 39], '12': [13, 23, 43, 44, 46], '13': [3, 10, 27, 29, 36], '01': [8, 12, 26, 43, 44]}
SES = '01'
STEP = {'ieeg': .25, 'eeg': .1}                    # microvolts per count
EEG10 = {'T3': 'T7', 'T4': 'T8', 'T5': 'P7', 'T6': 'P8', 'A1': 'M1', 'A2': 'M2'}  # old 10-20 names -> the course cap's
NAMES = {'10': {'_AHL': ('Anterior hippocampus, left', 'depth'), '_PHL': ('Posterior hippocampus, left', 'depth')},
         '11': {'mAHR': ('Anterior hippocampus, right', 'depth'), 'mPHL': ('Posterior hippocampus, left', 'depth'), 'mPHR': ('Posterior hippocampus, right', 'depth'),
                'mTBAL': ('Strip under the front of the left temporal lobe', 'strip'), 'mTBPL': ('Strip under the middle of the left temporal lobe', 'strip'), 'mTLSL': ('Strip on the side of the left temporal lobe', 'strip')},
         '12': {'mAHL': ('Anterior hippocampus, left', 'depth'), 'mAHR': ('Anterior hippocampus, right', 'depth'), 'mPHL': ('Posterior hippocampus, left', 'depth'), 'mPHR': ('Posterior hippocampus, right', 'depth'),
                'mLL': ('Depth electrode, left', 'depth'), 'mPL': ('Strip on the left, from occipital to temporal', 'strip')},
         '13': {'AHR': ('Anterior hippocampus, right', 'depth'), 'PHR': ('Posterior hippocampus, right', 'depth'), 'HL': ('Hippocampus, left', 'depth'), 'AL': ('Amygdala, left', 'depth'), 'AR': ('Amygdala, right', 'depth'),
                'ECR': ('Entorhinal cortex, right', 'depth'), 'HIR': ('Depth electrode, right', 'depth'), 'GAR': ('Front strip on the right side', 'strip'), 'GSR': ('Back strip on the right side', 'strip')},
         '01': {'mAHL': ('Anterior hippocampus, left', 'depth'), 'mPHL': ('Posterior hippocampus, left', 'depth'), 'mPHR': ('Posterior hippocampus, right', 'depth'), 'mAL': ('Amygdala, left', 'depth'),
                'mECL': ('Entorhinal cortex, left', 'depth'), 'mLR': ('Depth electrode, right', 'depth')}}
COLORS = ['#ff8a5c', '#7ed3c7', '#c58bff', '#ffd44f', '#8fd46a', '#6fa8ff', '#ff7fb0', '#c9b08a', '#5fd0ff']

def table(ds, s, kind, what): return pd.read_csv(glob.glob(f'{ds}/sub-{s}/ses-{SES}/{kind}/*{what}.tsv')[0], sep='\t')
def group(n): return re.sub(r'\d+$', '', n)

def positions(ds, s):
    e = table(ds, s, 'ieeg', 'electrodes'); xyz = e[['x', 'y', 'z']].to_numpy(float); lab = list(e['AnatomicalLocation'].fillna('')); names = list(e['name']); src = list(range(len(names)))
    if s == '10':
        assert names[0] == '_AHL1' and names[8] == '_GL_A1' and names[71] == '_GL_H8'
        src = [i + 64 if i < 8 else i - 8 if i < 72 else i for i in src]
    if s == '11':
        l, r = names.index('mPHL1'), names.index('mPHR1'); src = [i - l + r if l <= i < l + 8 else i - r + l if r <= i < r + 8 else i for i in src]
    return names, xyz[src], [lab[i] for i in src], list(e['size'])

def edf(d, s, kind):
    import mne
    p = os.path.join(d, f'{s}-{SES}-{kind}.edf')
    if not os.path.exists(p):
        os.makedirs(d, exist_ok=True)
        urllib.request.urlretrieve(f'https://s3.amazonaws.com/openneuro.org/ds004752/sub-{s}/ses-{SES}/{kind}/sub-{s}_ses-{SES}_task-verbalWM_run-01_{kind}.edf', p)
    r = mne.io.read_raw_edf(p, preload=True, verbose='error'); fs = int(round(r.info['sfreq'])); x = r.get_data()  # the files hold microvolts
    n = SEC * fs; X = x[:, :x.shape[1] // n * n].reshape(len(x), -1, n).transpose(1, 0, 2)
    if fs > FS:                                    # within a trial, never across: neighboring trials are not continuous
        g = gcd(FS, fs); m = X.mean(2, keepdims=True); X = sg.resample_poly(X - m, FS // g, fs // g, axis=2, padtype='line') + m; fs = FS
    return X, fs, r.ch_names

def notch(X, fs):
    for f in (50, 100, 150):
        if f < fs / 2 - 2: X = sg.filtfilt(*sg.iirnotch(f, 25, fs), X, axis=-1)
    return X

F = np.geomspace(4, 100, 30)
def average_power(X, fs):
    """X: trial, contact, time. log2 of power over its mean in fixation (0.1-0.9 s), averaged over trials; 80 bins of 0.1 s."""
    n = X.shape[-1]; N = 2 * n; ft = np.fft.fft(X - X.mean(-1, keepdims=True), N, axis=-1); w = np.fft.fftfreq(N, 1 / fs); out = np.zeros((X.shape[1], len(F), 80))
    for k, f in enumerate(F):
        if f > .45 * fs: out[:, k] = np.nan; continue
        c = 5 if f < 20 else 5 + 5 * (f - 20) / 80; s = f / c                       # Morlet, 5 cycles rising to 10
        a = np.fft.ifft(ft * (2 * np.exp(-.5 * ((w - f) / s) ** 2) * (w > 0)), axis=-1)[..., :n]
        p = (np.abs(a) ** 2)[..., :n // 80 * 80].reshape(*X.shape[:2], 80, -1).mean(-1)
        out[:, k] = np.log2(p.mean(0) / p[:, :, 1:9].mean((0, 2))[:, None])
    return out

def pack(rows):
    """int16 rows -> first value then differences, low bytes then high bytes, gzip"""
    q = np.concatenate([np.diff(r.astype('i4'), prepend=0).astype('<i2') for r in rows]); b = np.frombuffer(q.tobytes(), 'u1')
    return gzip.compress(np.concatenate([b[::2], b[1::2]]).tobytes(), 9, mtime=0)

def mesh(n):
    d = os.path.join(ROOT, 'data', 'brain-3d'); I = json.load(open(d + '/index.json')); m = I[n]; b = np.frombuffer(gzip.open(f'{d}/{n}.mesh.gz').read(), 'u1'); nv, nt = m['vertices'], m['triangles']
    q = np.cumsum(np.frombuffer(b[:nv * 6].reshape(2, -1).T.tobytes(), '<i2').reshape(3, -1).T.astype(int), 0)
    return q * I['meshScale'] + np.array(I['meshOrigin']), I

def scalp_sites():
    v, I = mesh('scalp'); T = cKDTree(v); c0 = np.array([0, -17, 10.])
    S = {c['name']: (c['at'], c['out']) for c in I['eeg']}
    # T1 and T2: 1 cm above the point one third of the way from the ear canal to the outer corner of the eye
    for n, sx in (('T1', -1), ('T2', 1)):
        p = np.array([sx * 78, 9, -34.]); p = v[T.query(p)[1]]; o = (p - c0) / np.linalg.norm(p - c0); S[n] = (p.round(1).tolist(), o.round(3).tolist())
    return S

def check_positions(ds, ed):
    X, fs, n = edf(ed, '10', 'ieeg'); H = sg.sosfiltfilt(sg.butter(4, [60, 80], 'band', fs=fs, output='sos'), X - X.mean(1, keepdims=True), axis=2) ** 2
    g = np.exp(np.log(H[:, :, 500:1500].mean(2) / H[:, :, 75:475].mean(2)).mean(0)); k = np.argsort(-g)[:3]; names, new, _, _ = positions(ds, '10'); old = table(ds, '10', 'ieeg', 'electrodes')[['x', 'y', 'z']].to_numpy()
    print('sub-10, strongest 60-80 Hz response to the letters:', [(n[i], f'+{100 * (g[i] - 1):.0f}%', 'listed', old[i].round(), 'corrected', new[i].round()) for i in k])
    X, fs, n = edf(ed, '11', 'ieeg'); Y = sg.sosfiltfilt(sg.butter(3, [1, 45], 'band', fs=fs, output='sos'), X, axis=2); C = np.mean([np.corrcoef(t) for t in Y], 0); G = lambda a: [i for i, c in enumerate(n) if group(c) == a]
    print('sub-11, correlation with the right anterior electrode mAHR: mPHR %.2f, mPHL %.2f' % tuple(C[np.ix_(G('mAHR'), G(a))].mean() for a in ('mPHR', 'mPHL')))

# Labels in the dataset's tables that name a place far from the contact's own coordinates: left out.
WRONG = {'sub-10': ['Grid A1', 'Grid A2', 'Grid A6', 'Grid A7', 'Grid A8'], 'sub-11': ['AHR3'], 'sub-12': ['PL3', 'PL6'], 'sub-01': ['ECL4']}

def finish(P):
    for p in P:
        for c in p['contacts']:
            if ',' in c.get('label', ''): c['label'] = c['label'].split(',')[0].rsplit(' ', 1)[0].lower()   # the gyrus; the atlas's own parcel code goes
            if c['id'] in WRONG.get(p['id'], []): c.pop('label', None)
    L = json.load(open(os.path.join(ROOT, 'tools', 'src', 'human_neurophysiology_lessons.json'))); by = {p['id']: p for p in P}
    for i, q in L['people'].items(): by[i].update(q)
    for l in L['lessons']: assert l['trial'] in [t['n'] for t in by[l['p']]['trials']] and all(any(c['id'] == x for c in by[l['p']]['contacts']) for x in l['sites']), l['id']
    json.dump(dict(source='OpenNeuro ds004752 v1.0.1', step=STEP, freqs=F.round(2).tolist(), participants=[by[i] for i in ('sub-10', 'sub-11', 'sub-12', 'sub-13', 'sub-01')], lessons=L['lessons']), open(OUT + '/index.json', 'w'), separators=(',', ':'), ensure_ascii=False)

def main(ds, ed):
    os.makedirs(OUT, exist_ok=True); [os.remove(f) for f in glob.glob(OUT + '/*.bin.gz')]
    check_positions(ds, ed); people = pd.read_csv(f'{ds}/participants.tsv', sep='\t', skipinitialspace=True).set_index('participant_id'); sites = scalp_sites(); P = []
    for s, keep in USE.items():
        A, fa, na = edf(ed, s, 'ieeg'); B, fb, nb = edf(ed, s, 'eeg'); v = table(ds, s, 'ieeg', 'events'); names, xyz, lab, size = positions(ds, s); assert names == na and len(v) == len(A) == len(B)
        sa, sb = np.median(A.std(2), 0), np.median(B.std(2), 0); con = []; col = {}
        for i, n in enumerate(nb):
            c = dict(id=n, kind='eeg'); at = sites.get(EEG10.get(n, n)); c['at'], c['out'] = at; con.append(c)
        for i, n in enumerate(na):
            g = group(n); grid = g.startswith('_GL_'); key = 'grid' if grid else g; col = col if key in col else {**col, key: COLORS[len(col)]}; a = lab[i]; a = '' if 'no_label' in a or not a else a
            c = dict(id='Grid ' + n[4:] if grid else re.sub(r'^m(?=[A-Z])|^_', '', n), file=n, group=key.lstrip('_') if not grid else 'grid', kind='grid' if grid else NAMES[s][g][1])
            if np.isfinite(xyz[i]).all(): c['at'] = xyz[i].round(1).tolist()
            if a: c['label'] = re.sub(r'^\w+,\s*(Left|Right)\s+', '', a)          # the side is read from x: a few labels name the other one
            if sa[i] < 2: c['ref'] = True                                           # flat: this contact is the recording's reference
            con.append(c)
        groups = []
        for key, cc in col.items():
            groups.append(dict(id=key.lstrip('_'), color=cc, **(dict(name='Grid on the left side, 8 × 8', kind='grid') if key == 'grid' else dict(name=NAMES[s][key][0], kind=NAMES[s][key][1]))))
        tr = []
        for t in keep:
            r = v.iloc[t - 1]; ra = np.round(A[t - 1] / STEP['ieeg']); rb = np.round(B[t - 1] / STEP['eeg']); assert max(abs(ra).max(), abs(rb).max()) < 32767, (s, t, abs(ra).max(), abs(rb).max())
            fn = f'sub-{s}_trial-{t:02d}.bin.gz'; open(f'{OUT}/{fn}', 'wb').write(pack([*rb, *ra]))
            q = dict(n=t, load=int(r.SetSize), match=r.Match, correct=bool(r.Correct), rt=round(float(r.ResponseTime), 2)); 
            if isinstance(r.ProbeLetter, str): q['probe'] = r.ProbeLetter
            tr.append(q)
        ok = ((v.SetSize >= 6) & (v.Correct == 1) & (v.Artifact == 0)).to_numpy()
        AA = notch(A[ok] - np.median(A[ok], 1, keepdims=True), fa); BB = B[ok]; BB = notch(BB - BB[:, [nb.index('A1'), nb.index('A2')]].mean(1, keepdims=True), fb)
        Z = np.concatenate([average_power(BB, fb), average_power(AA, fa)]); Z = np.where(np.isfinite(Z), np.clip(np.round(Z * 40), -120, 120) + 128, 0).astype('u1')
        open(f'{OUT}/sub-{s}_average.bin.gz', 'wb').write(gzip.compress(Z.tobytes(), 9, mtime=0))
        bad = [n for n, x in zip(nb, sb) if s == '10' and x > 60]
        for c in con:
            if c['kind'] == 'eeg' and c['id'] in bad: c['bad'] = True
        p = people.loc[f'sub-{s}']; P.append(dict(id=f'sub-{s}', eLife=int(p.eLife_identifier), boran=None if pd.isna(p.sciAdv_identifier) or str(p.sciAdv_identifier).strip() in ('n/a', '') else int(float(p.sciAdv_identifier)), nTrials=len(v), nAverage=int(ok.sum()), fsEEG=fb, fsIEEG=fa, groups=groups, contacts=con, trials=tr))
        print(s, len(nb), 'scalp', len(na), 'inside; bad', bad, 'reference', [c['id'] for c in con if c.get('ref')], 'average of', ok.sum())
    finish(P)
    print('total MB', sum(os.path.getsize(f) for f in glob.glob(OUT + '/*')) / 1e6)

if __name__ == '__main__':
    if sys.argv[1:] == ['--text']: finish(json.load(open(OUT + '/index.json'))['participants'])   # after editing the lesson texts only
    else: main(*sys.argv[1:3])
