#!/usr/bin/env python3
"""The head and neck muscles that put noise into EEG, for the 3D viewer (data/brain-3d/).

    python tools/build_muscles3d.py <Aligned Brains folder> <atlas folder> <BodyParts3D STL folder>

Run after build_brain3d.py (it adds "muscles", "jaw" and "noise" to index.json). Output:
    muscles.mesh.gz   12 muscles, left and right, and the lower jaw

Source: BodyParts3D, (c) The Database Center for Life Science, licensed under CC BY 4.0
(https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html): one man's anatomy, built from MRI and checked by
anatomists. Files are named by FMA number (FMA49008.stl or 49008.stl). His head is not the course's average head, so:

1. fit()      his skull, skin and eyes are matched to the MNI head: an affine fit, then a smooth nonlinear one that
              goes from 35 mm to 8 mm detail. The muscles ride along.
2. settle()   small smooth corrections against the MRI itself: out of the skin, off the bone, and out of the fat layer
              (bright in T1) into the muscle layer (gray). The deep face of temporalis is laid on the skull.
   Below z = -58 there is little or no scan to fit, so shapes go on at 1.08 of their own size, and the neck is cut at -114.
3. noise()    the distance from every EEG contact to each muscle and to the eyes.

Needs trimesh besides build_brain3d.py's packages. Takes about 5 minutes; fitted at full detail, simplified at the end (to within about 0.3 mm).
SPDX-License-Identifier: MIT
"""
import json, os, sys
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
import fast_simplification
import build_brain3d as B
import build_head3d as H

LIFT = 84                                                       # stored this much higher: the mesh format starts at z = -76
CUT = -114.                                                     # the neck muscles end here
BONES = (52734, 52789, 52788, 52735, 52739, 52738)              # frontal, parietal, occipital, temporal
SKIN, EYES, JAW = 7163, 12513, 52748
# id: name, group, color, what sets it off, [(left, right, triangles per side)]
MUSCLES = {
    'temporalis': ('Temporalis', 'Jaw', '#d2453d', 'clenching, chewing, talking', [(49008, 49007, 4600)]),
    'masseter': ('Masseter', 'Jaw', '#e8754a', 'clenching, chewing, talking', [(49002, 49001, 1300), (49005, 49004, 1200)]),
    'frontalis': ('Frontalis', 'Forehead and face', '#e79a5b', 'raising the eyebrows', [(46760, 46759, 4200)]),
    'corrugator': ('Corrugator', 'Forehead and face', '#b5304f', 'frowning, squinting', [(46797, 46796, 600)]),
    'procerus': ('Procerus', 'Forehead and face', '#d9607c', 'frowning', [(55611, 55610, 600)]),
    'orbicularis-oculi': ('Orbicularis oculi', 'Forehead and face', '#f2bd6d', 'blinking, squinting', [(46783, 46782, 1400), (46786, 46785, 3200)]),
    'zygomaticus': ('Zygomaticus major', 'Forehead and face', '#f0909a', 'smiling, talking', [(46813, 46812, 1000)]),
    'occipitalis': ('Occipitalis', 'Back of the head and neck', '#e58fb0', 'moving the scalp back, with frontalis', [(46762, 46761, 2200)]),
    'trapezius': ('Trapezius (upper part)', 'Back of the head and neck', '#a8486a', 'raised shoulders, holding the head up', [(33587, 33586, 2600)]),
    'splenius': ('Splenius capitis', 'Back of the head and neck', '#c9688a', 'turning the head, holding it up', [(22729, 22728, 2800)]),
    'semispinalis': ('Semispinalis capitis', 'Back of the head and neck', '#8a4f8f', 'holding the head up while looking down', [(22877, 22876, 2000)]),
    'sternocleidomastoid': ('Sternocleidomastoid', 'Back of the head and neck', '#d98a6a', 'turning the head, bending it forward', [(13409, 13408, 2600)]),
}
# muscles settled together: least depth under the scalp, least distance from bone, smoothness (mm), fat rule
SETTLE = (
    (('temporalis',), 3.2, .6, 12, 'low'), (('masseter',), 5, .6, 12, 'all'), (('trapezius', 'semispinalis'), 4, .6, 18, 'all'),
    (('sternocleidomastoid', 'splenius'), 2.4, -2.5, 20, None),  # their tendons end on the mastoid
    (('frontalis',), 2.3, .6, 9, None), (('corrugator',), 2.8, .6, 9, None), (('procerus',), .9, .6, 7, None),   # procerus runs over frontalis
    (('orbicularis-oculi',), 1.2, .6, 7, None), (('occipitalis',), 2.2, .6, 9, None), (('zygomaticus',), 4, .6, 9, None))
PAD = 70                                                        # carry the lowest slice down, so the fields exist under the scan
FOLDER = ''


def stl(i):
    """A BodyParts3D mesh, turned to x right, y front, z up."""
    p = next(p for p in (os.path.join(FOLDER, f) for f in (f'{i}.stl', f'FMA{i}.stl')) if os.path.exists(p))
    b = open(p, 'rb').read(); n = int.from_bytes(b[80:84], 'little')
    v = np.frombuffer(b, np.dtype([('n', '<f4', 3), ('v', '<f4', (3, 3)), ('a', '<u2')]), count=n, offset=84)['v'].reshape(-1, 3).astype(float)
    v, f = np.unique(np.round(v, 4), axis=0, return_inverse=True); f = f.reshape(-1, 3)
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    v = v * [-1, -1, 1] + [0, 0, -1530]
    f = f[v[f][:, :, 2].min(1) > -98]; u, q = np.unique(f, return_inverse=True); v, f = v[u], q.reshape(-1, 3)     # the head and neck only
    return v, f


def simpler(v, f, n):
    if len(f) <= n: return v, f
    v, f = fast_simplification.simplify(v.astype('f4'), f.astype('i4'), 1 - n / len(f), agg=6); return v.astype(float), f


def normals(v, f):
    a = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); n = np.zeros_like(v)
    for k in range(3): np.add.at(n, f[:, k], a)
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]


def spread(v, f, n, seed=0):
    """n points spread evenly over a surface, with their normals."""
    r = np.random.default_rng(seed); c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); a = np.linalg.norm(c, axis=1)
    i = r.choice(len(f), n, p=a / a.sum()); s, t = np.sqrt(r.random(n)), r.random(n)
    p = v[f[i, 0]] * (1 - s)[:, None] + v[f[i, 1]] * (s * (1 - t))[:, None] + v[f[i, 2]] * (s * t)[:, None]
    return p, c[i] / a[i][:, None]


def outer(p, n, c):
    """The outermost points seen from c: the outer table of the skull, the outside of the skin."""
    d = p - c; r = np.linalg.norm(d, axis=1); u = d / r[:, None]
    k = np.floor((np.arctan2(u[:, 1], u[:, 0]) / np.pi + 1) * 90).astype(int) * 1000 + np.floor((u[:, 2] + 1) * 45).astype(int)
    m = np.full(k.max() + 1, -1.); np.maximum.at(m, k, r)
    return (r > m[k] - 3) & ((u * n).sum(1) > .35)


def fit(head, bone, eyes):
    """A function that takes points of the source body to the course's head."""
    def target(m):
        f = np.pad(m.astype('f4'), ((3, 3), (3, 3), (12, 3))); f = ndi.gaussian_filter(f, 1); f[:, :, :12] = f[:, :, 12:13]
        v, t, _, _ = marching_cubes(f, .5); v = v - [3, 3, 12] + H.HLO; n = normals(v, t)
        if (n * (v - v.mean(0))).sum(1).mean() < 0: n = -n
        k = (v[:, 2] > -70); v, n = v[k], n[k]; k = outer(v, n, np.array([0, -20, 10.])); return v[k], n[k]
    goal = [target(bone), target(head)]; trees = [cKDTree(np.c_[p, n * 12]) for p, n in goal]
    parts = [spread(*stl(i), 30000, 1) for i in BONES]; middle = np.array([0, 70, 20.])
    src = [tuple(np.concatenate(x) for x in zip(*parts)), spread(*stl(SKIN), 200000, 2)]
    src = [(p[k], n[k]) for p, n in src for k in [outer(p, n, middle)]]
    e = stl(EYES)[0]; eye = np.array([e[e[:, 0] < 0].mean(0), e[e[:, 0] > 0].mean(0)])
    size = lambda p: np.percentile(p, 99.5, 0) - np.percentile(p, .5, 0)
    s = size(goal[0][0]) / size(src[0][0]); s[2] = (goal[0][0][:, 2].max() - eyes[:, 2].mean()) / (src[0][0][:, 2].max() - eye[:, 2].mean())
    A = np.diag(s); b = eyes.mean(0) - A @ eye.mean(0)

    def match(p, n, j):
        n = n @ np.linalg.inv(A); n /= np.linalg.norm(n, axis=1)[:, None]
        i = trees[j].query(np.c_[p, n * 12], workers=-1)[1]; q = goal[j][0][i]
        return q, np.linalg.norm(q - p, axis=1), (n * goal[j][1][i]).sum(1)
    for _ in range(80):
        X, Q, w = [eye], [eyes], [np.full(2, .12)]
        for j, (p, n) in enumerate(src):
            m = p @ A.T + b; q, r, c = match(m, n, j); ok = (r < max(4, np.percentile(r, 80))) & (c > .6) & (m[:, 2] > -66)
            X.append(p[ok]); Q.append(q[ok]); w.append(np.full(ok.sum(), 1 / ok.sum()))
        w = np.sqrt(np.concatenate(w))[:, None]; X = np.concatenate(X)
        M = np.linalg.lstsq(np.c_[X, np.ones(len(X))] * w, np.concatenate(Q) * w, rcond=None)[0]; A, b = M[:3].T, M[3]
    steps = []

    def move(p, at, tree, by, sigma):
        out = np.zeros_like(p)
        for a in range(0, len(p), 20000):
            d, i = tree.query(p[a:a + 20000], k=64, workers=-1); g = np.exp(-.5 * (d / sigma) ** 2)
            out[a:a + 20000] = (g[:, :, None] * by[i]).sum(1) / (g.sum(1) + .6)[:, None]
        return p + out
    now, e = [p @ A.T + b for p, _ in src], eye @ A.T + b; rng = np.random.default_rng(0)
    for sigma, gap in ((35, 9), (35, 9), (28, 8), (28, 8), (20, 6), (20, 6), (14, 4.5), (14, 4.5), (10, 3.5), (10, 3.5), (8, 3), (8, 3)):
        at, by = [], []
        for j, (_, n) in enumerate(src):
            q, r, c = match(now[j], n, j); i = np.flatnonzero((r < 14) & (c > .55) & (now[j][:, 2] > -64))
            i = i[np.unique(np.floor(now[j][i] / gap).astype(int), axis=0, return_index=True)[1]]; at.append(now[j][i]); by.append((q - now[j])[i])
        for _ in range(6): at.append(e + rng.normal(0, .5, (2, 3))); by.append(eyes - e)
        at = np.concatenate(at); step = (at, cKDTree(at), np.concatenate(by), sigma); steps.append(step)
        now = [move(p, *step) for p in now]; e = move(e, *step)
    for j, name in enumerate(('skull', 'scalp')):
        r = match(now[j], src[j][1], j)[1][now[j][:, 2] > -60]; print(f'fit, {name}: median {np.median(r):.1f} mm, 90% within {np.percentile(r, 90):.1f} mm')

    def to_head(p):
        p = p @ A.T + b
        for step in steps: p = move(p, *step)
        return p

    def with_neck(p0):
        p = to_head(p0); m = p[:, 2] < -58
        if not m.any(): return p
        q = p0[m].copy(); lo = q[:, 2].copy(); hi = lo + 75     # the point straight above that lands at z = -58
        for _ in range(12):
            q[:, 2] = (lo + hi) / 2; up = to_head(q)[:, 2] > -58; hi, lo = np.where(up, q[:, 2], hi), np.where(up, lo, q[:, 2])
        q[:, 2] = hi; r = to_head(q); r[:, 2] -= (hi - p0[m][:, 2]) * 1.08; p[m] = r
        return p
    return with_neck


class Scan:
    """What the MRI says at a point."""
    def __init__(self, T, head, bone, brain):
        down = lambda a: np.concatenate([np.repeat(a[:, :, :1], PAD, 2), a], 2)
        head, bone, T = down(head), down(bone), down(T); self.o = H.HLO - [0, 0, PAD]
        signed = lambda m: ndi.gaussian_filter(ndi.distance_transform_edt(m) - ndi.distance_transform_edt(~m), .8)
        self.T, self.depth, self.off = T, signed(head), -signed(bone)       # depth under the scalp; distance off the bone
        self.inward, self.away = np.stack(np.gradient(self.depth)), np.stack(np.gradient(self.off))
        m = (T > 34) & (T < 67) & (self.depth > 5) & (self.off > .6) & ~ndi.binary_dilation(down(brain), iterations=3)
        self.muscle = ndi.binary_dilation(ndi.binary_opening(m, iterations=2)) & (self.off > .4) & (T < 72)
        self.near = ndi.distance_transform_edt(~self.muscle, return_distances=False, return_indices=True)

    def at(self, a, p): return ndi.map_coordinates(a, (p - self.o).T, order=1, mode='nearest')
    def dirs(self, g, p): return np.stack([self.at(g[k], p) for k in range(3)], 1)


def smooth(p, d, sigma, to=None):
    i = np.random.default_rng(1).permutation(len(p))[:3500]; dist, j = cKDTree(p[i]).query(p if to is None else to, k=min(120, len(i)), workers=-1)
    g = np.exp(-.5 * (dist / sigma) ** 2) + 1e-9
    return (g[:, :, None] * d[i][j]).sum(1) / g.sum(1)[:, None]


def settle(p, top, clear, sigma, fat, scan, over=False):
    known = p[:, 2] > -71
    for it in range(30):
        q = p[known]; T, dep = scan.at(scan.T, q), scan.at(scan.depth, q); inward = scan.dirs(scan.inward, q)
        d = inward * np.clip(top - dep, 0, 6)[:, None]
        if over: d -= inward * np.clip(dep - 1.9, 0, 4)[:, None]
        if fat:
            i = tuple(np.clip(np.round(q - scan.o).astype(int), 0, np.array(scan.T.shape) - 1).T); to = np.stack([scan.near[k][i] for k in range(3)], 1) + scan.o
            w = ~scan.muscle[i] & ((T > 58) | (dep < top) if fat == 'all' else (T > 66) & (q[:, 2] < -24)); d[w] = (to - q)[w]
        d += scan.dirs(scan.away, q) * np.clip(clear - scan.at(scan.off, q), 0, 6)[:, None]
        m = smooth(q, d, sigma * max(1 - it / 50, .6)); k = q[:, 2] < -60
        p[known] += m
        if (~known).any() and k.sum() > 50:                     # what lies below the scan follows what is just above it
            p[~known] += smooth(q[k], m[k], 12, p[~known])
    return p


def lay_on_skull(p, faces, scan):
    """Move the deep face of a muscle, and only that face, onto the bone."""
    n = np.zeros_like(p)
    for at, m, f in faces: n[at:at + m] = normals(p[at:at + m], f)
    u = scan.dirs(scan.away, p); u /= np.maximum(np.linalg.norm(u, axis=1), 1e-6)[:, None]; w = np.clip(-(n * u).sum(1) / .7, 0, 1)
    for at, m, f in faces:
        for _ in range(4):
            t, r = np.zeros(m), np.zeros(m)
            for i, j in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)): np.add.at(t, f[:, i], w[at:at + m][f[:, j]]); np.add.at(r, f[:, i], 1)
            w[at:at + m] = .5 * w[at:at + m] + .5 * t / np.maximum(r, 1)
    i = np.flatnonzero((w > .6) & (p[:, 2] > -71)); gap = np.clip(scan.at(scan.off, p[i]) - .7, -1, 9) * np.clip((p[i, 2] + 58) / 14, 0, 1)
    d, j = cKDTree(p[i]).query(p, k=60); g = np.exp(-.5 * (d / 6) ** 2) + 1e-9
    return p - u * (w * (g * gap[j]).sum(1) / g.sum(1))[:, None]


def cut_neck(v, f):
    """Cut flat at CUT and close the cut."""
    if v[:, 2].min() >= CUT: return v, f
    import trimesh
    m = trimesh.intersections.slice_mesh_plane(trimesh.Trimesh(v, f, process=False), [0, 0, 1], [0, 0, CUT]); m.merge_vertices(); v, f = np.asarray(m.vertices), np.asarray(m.faces)
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); e, n = np.unique(e, axis=0, return_counts=True)
    e = e[(n == 1) & (np.abs(v[e][:, :, 2] - CUT) < .01).all(1)]
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(v), len(v))))[1]
    for l in np.unique(lab[e[:, 0]]):
        k = e[lab[e[:, 0]] == l]; v = np.r_[v, [v[np.unique(k)].mean(0)]]; f = np.r_[f, np.c_[k, np.full(len(k), len(v) - 1)]]
    return v, f


def main(src, atlas):
    base = B.base_grid(os.path.join(src, 'MNI-152 Standard Brain.nrrd'))
    W = H.register(atlas, base[:, :, B.BELOW:], B.LO + [0, 0, B.BELOW]); T, M, hm = (H.warped(atlas, W, p) for p in ('', '_mask', '_headmask'))
    head, bone, _ = H.segment(T, M > .5, hm); brain = M > .5
    path = os.path.join(B.OUT, 'index.json'); index = json.load(open(path, encoding='utf-8')); eyes = np.array(index['eyes'])
    place = fit(head, bone | brain, eyes[:, :3]); scan = Scan(T, head, bone | brain, brain); done = {}
    for ids, top, clear, sigma, fat in SETTLE:
        p, parts = [], []; at = 0
        for i in ids:
            for pair in MUSCLES[i][4]:
                for side in (0, 1): v, f = stl(pair[side]); p.append(place(v)); parts.append((i, side, at, len(v), f)); at += len(v)
        p = settle(np.concatenate(p), top, clear, sigma, fat, scan, ids == ('procerus',))
        if ids == ('temporalis',): p = lay_on_skull(p, [x[2:] for x in parts], scan)
        k = p[:, 2] > -71; T1 = scan.at(scan.T, p[k])
        print(f'{", ".join(ids)}: depth under the scalp {np.median(scan.at(scan.depth, p[k])):.1f} mm, T1 {np.median(T1):.0f}; in the fat layer {np.mean(T1 > 70):.0%}')
        for i, side, at, m, f in parts: done.setdefault((i, side), []).append((p[at:at + m], f))
    v, f = simpler(*stl(JAW), 6000); jaw = place(v), f

    blob, at = [], 0
    def put(v, f):
        nonlocal at
        b, nv, nf = B.pack_mesh(v + [0, 0, LIFT], f); blob.append(b); q = {'at': at, 'v': nv, 't': nf}; at += len(b); return q
    index['muscles'], tree = [], {}
    for i, (name, group, color, when, pairs) in MUSCLES.items():
        parts = []
        for side in (0, 1):
            m = [simpler(*cut_neck(*x), pair[2]) for x, pair in zip(done[i, side], pairs)]; n = np.cumsum([0] + [len(v) for v, _ in m]); v = np.concatenate([v for v, _ in m]); f = np.concatenate([f + k for (_, f), k in zip(m, n)])
            parts.append(put(v, f)); tree[i, side] = cKDTree(spread(v, f, 30000)[0])
        index['muscles'].append({'id': i, 'name': name, 'group': group, 'color': color, 'when': when, 'parts': parts})
    index['jaw'] = put(*jaw)
    # how far each contact is (mm) from the nearest point of each muscle within 75 mm, nearest first, and from the nearer eye
    index['noise'] = []; index['lift'] = LIFT
    for c in index['eeg']:
        p = np.array(c['at']); d = {n: min(tree[i, s].query(p)[0] for s in (0, 1)) for n, i in enumerate(MUSCLES)}
        index['noise'].append({'eye': round(float((np.linalg.norm(eyes[:, :3] - p, axis=1) - eyes[:, 3]).min())), 'muscles': [[n, round(float(x))] for n, x in sorted(d.items(), key=lambda x: x[1]) if x <= 75]})
    size = B.write_gz(os.path.join(B.OUT, 'muscles.mesh.gz'), b''.join(blob))
    json.dump(index, open(path, 'w', encoding='utf-8', newline='\n'), separators=(',', ':'), ensure_ascii=False)
    print(f'{len(MUSCLES)} muscles and the jaw: {sum(p["t"] for m in index["muscles"] for p in m["parts"]) + index["jaw"]["t"]} triangles, {size / 1024:.0f} KB')


if __name__ == '__main__':
    if len(sys.argv) != 4: sys.exit(__doc__)
    FOLDER = sys.argv[3]; main(*sys.argv[1:3])
