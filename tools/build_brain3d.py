#!/usr/bin/env python3
"""Build the compact files behind the 3D brain viewer (data/brain-3d/) from the aligned NRRD volumes.

    python3 tools/build_brain3d.py "../Resources/Aligned Brains" "../Resources/MNI head atlas"

Input folder (not in this repository; about 270 MB):
    MNI-152 Standard Brain.nrrd   the base brain, 157 x 189 x 136 voxels of 1 mm
    Brain areas/*.nrrd            one mask per region, on the base brain's grid
    fMRI/*_BEST.nrrd              Neurosynth association-test z maps, 193 x 229 x 193 voxels of 1 mm
and the unzipped MNI ICBM152 6th generation atlas, for the head and the lower brainstem (see build_head3d.py)

Output (about 3.4 MB), written to data/brain-3d/:
    index.json                    names, sizes, value ranges, colors, strongest points
    brain.mesh.gz                 the brain surface
    regions/<id>.mesh.gz          one surface per region, loaded when it is switched on
    labels.vol.gz                 which region each 2 mm voxel belongs to (left hemisphere, as traced)
    scalp.mesh.gz, skull.mesh.gz  the head around it
    anatomy.vol.gz                the base brain at 1 mm, for the cross-sections; below z = -50 the warped atlas
    head.vol.gz                   the head around the brain at 2 mm, for the cross-sections
    fmri/<name>.vol.gz            each map at 2 mm (Neurosynth's own resolution), 0-255 = 0 to its largest z

Alignment. The NRRD headers do not agree on an origin, so the transforms were checked against the data
(December 2026) rather than read from the headers:
    base brain and regions   x = 78 - i,  y = 76 - j,   z = k - 50    (mm, MNI152; x < 0 is left)
    fMRI maps                x = i - 96,  y = j - 132,  z = k - 78
Checks: the base brain's own left-right asymmetry correlates with the ICBM 2009c asymmetric template at
r = +0.35 this way round and -0.31 mirrored; the fear map moved onto the base grid this way matches the
separately registered rfear_BEST.nrrd at r = 0.996; peaks fall where they should (reward +/-12, 11, -9 in the
accumbens; face 43, -51, -23 in the right fusiform gyrus). `check()` below repeats the second and third.

Needs numpy, scipy, scikit-image and fast-simplification.
SPDX-License-Identifier: MIT
"""
import glob, gzip, json, os, sys, zlib
import numpy as np
from scipy import ndimage as ndi
from skimage.measure import marching_cubes
import fast_simplification
import build_head3d as head3d

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'brain-3d')
SHAPE = (157, 189, 136)                     # the base brain's files; it is cut off at z = -50
BELOW = 22                                  # 1 mm slices added underneath, to z = -72
FULL = (157, 189, 158)
LO = np.array([-78., -112., -72.])          # mm of voxel (0, 0, 0) once a volume is put in x, y, z order
MESH_LO = np.array([-102., -140., -76.])
STEP = 2                                    # mm between voxels of the fMRI files

# file stem -> (id, name shown, group, color, crosses the midline)
REGIONS = {
    'frontal pole': ('Frontal', '#e8a33d'), 'superior frontal gyrus': ('Frontal', '#f2c14e'),
    'medial frontal gyrus': ('Frontal', '#d9822b'), 'inferior frontal gyrus': ('Frontal', '#f07f4f'),
    'frontal operculum': ('Frontal', '#c96f4a'), 'orbital gyrus': ('Frontal', '#e0b87a'),
    'gyrus rectus': ('Frontal', '#b98a4e'), 'precentral gyrus': ('Frontal', '#ef6f6c'),
    'paracentral lobule': ('Frontal', '#f79d84'),
    'postcentral gyrus': ('Parietal', '#4fa3e0'), 'superior parietal lobule': ('Parietal', '#6cc3f0'),
    'supramarginal gyrus': ('Parietal', '#3b7fc4'), 'angular gyrus': ('Parietal', '#7a9fe8'),
    'precuneus': ('Parietal', '#5fb8c9'),
    'superior temporal gyrus': ('Temporal', '#5cc98a'), 'middle temporal gyrus': ('Temporal', '#3fae72'),
    'inferior temporal gyrus': ('Temporal', '#8ad17c'), 'fusiform gyrus': ('Temporal', '#a8d95f'),
    'temporal pole': ('Temporal', '#4f9e5c'), 'transverse gyri': ('Temporal', '#c4e07a'),
    'planum temporale': ('Temporal', '#76c7a5'), 'planum polare': ('Temporal', '#5fae8f'),
    'occipito-temporal gyrus': ('Occipital', '#b69cf0'), 'cuneus': ('Occipital', '#9d7fe8'),
    'lingual gyrus': ('Occipital', '#c58af0'), 'occipital pole': ('Occipital', '#8468d8'),
    'insula': ('Insula and claustrum', '#e38fc0'), 'claustrum': ('Insula and claustrum', '#c76aa3'),
    'amygdala': ('Limbic', '#ff6b8b'), 'hippocampus': ('Limbic', '#ffd166'),
    'parahippocampal gyrus': ('Limbic', '#e6b85c'), 'cingulate gyrus frontal part': ('Limbic', '#f28482'),
    'cingulate gyrus parietal part': ('Limbic', '#f6a5a3'), 'cingulate gyrus retrosplenial part': ('Limbic', '#d86a7a'),
    'subcallosal cingulate gyrus': ('Limbic', '#c9566b'), 'parolfactory gyri': ('Limbic', '#b5838d'),
    'piriform cortex': ('Limbic', '#d4a373'), 'septal nucleus': ('Limbic', '#ffb4a2'),
    'caudate': ('Basal ganglia', '#43c6c6'), 'putamen': ('Basal ganglia', '#2fa4a8'),
    'globus pallidus': ('Basal ganglia', '#7be0d6'), 'nucleus accumbens': ('Basal ganglia', '#1fd1a5'),
    'subthalamic nucleus': ('Basal ganglia', '#a0f0e0'),
    'thalamus': ('Thalamus and hypothalamus', '#a0c4ff'), 'hypothalamus': ('Thalamus and hypothalamus', '#ffadad'),
    'epithalamus': ('Thalamus and hypothalamus', '#bdb2ff'),
    'red nucleus': ('Brainstem', '#ff5d5d'), 'substantia nigra': ('Brainstem', '#8d99ae'),
    'pontine tegmentum': ('Brainstem', '#cdb4db'), 'myelencephalon': ('Brainstem', '#a68a9c'),
    'cerebellar cortex': ('Cerebellum', '#90be6d'), 'dentate nucleus': ('Cerebellum', '#f9c74f'),
    'interposed nucleus': ('Cerebellum', '#f9844a'), 'fastigial nucleus': ('Cerebellum', '#f94144'),
}
RENAME = {'medial frontal gyrus': 'Middle frontal gyrus',     # the mask is on the lateral surface (center x = -30)
          'cingulate gyrus frontal part': 'Cingulate gyrus, frontal part',
          'cingulate gyrus parietal part': 'Cingulate gyrus, parietal part',
          'cingulate gyrus retrosplenial part': 'Cingulate gyrus, retrosplenial part',
          'myelencephalon': 'Myelencephalon (medulla)', 'transverse gyri': 'Transverse gyri (Heschl)'}
MARKERS = {'hypothalamus', 'septal nucleus'}                  # 12 mm spheres in the source, not traced outlines


def read_nrrd(path):
    raw = open(path, 'rb').read()
    ends = [(raw.find(s), len(s)) for s in (b'\n\n', b'\r\n\r\n')]
    at, n = min(e for e in ends if e[0] > 0)
    head = dict(l.split(': ', 1) for l in raw[:at].decode('latin1').splitlines()
                if ': ' in l and ':=' not in l and not l.startswith('#'))
    body = raw[at + n:]
    if head['encoding'] in ('gzip', 'gz'):
        body = zlib.decompressobj(31).decompress(body)
    kind = {'uint8': 'u1', 'unsigned char': 'u1', 'float': 'f4', 'double': 'f8'}[head['type'].strip()]
    size = [int(v) for v in head['sizes'].split()]
    order = '>' if head.get('endian', '').strip() == 'big' else '<'
    return np.squeeze(np.frombuffer(body, order + kind, count=int(np.prod(size))).reshape(size, order='F'))


def base_grid(path):
    """A volume on the base brain's grid, in increasing x, y, z order, with empty slices down to z = -72."""
    a = read_nrrd(path)
    assert a.shape == SHAPE, (path, a.shape)
    return np.pad(a[::-1, ::-1, :], ((0, 0), (0, 0), (BELOW, 0)))


def fmri_grid(path, step):
    """An fMRI map sampled at the base grid's points; every 2 mm lands exactly on Neurosynth's own voxels."""
    a = read_nrrd(path).astype('f4')
    assert a.shape == (193, 229, 193), (path, a.shape)
    i0, j0, k0 = (LO + [96, 132, 78]).astype(int)
    return a[i0:i0 + 157:step, j0:j0 + 189:step, k0:k0 + 158:step]


def write_gz(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    blob = gzip.compress(data, 9, mtime=0)
    open(path, 'wb').write(blob)
    return len(blob)


def surface(field, level, target, lo=None, open_below=False):
    """Isosurface in mm, reduced to about `target` triangles, facing outward."""
    pad = np.pad(field, 2)
    if open_below: pad = np.concatenate([np.repeat(pad[:, :, 2:3], 2, 2), pad[:, :, 2:]], 2)
    v, f, _, _ = marching_cubes(pad, level)
    f = f[:, ::-1]
    if len(f) > target:
        v, f = fast_simplification.simplify(v.astype('f4'), f.astype('i4'), 1 - target / len(f), agg=4)
    v = v - 2 + (LO if lo is None else lo)
    p = v[f]
    if np.einsum('ij,ij->i', p[:, 0], np.cross(p[:, 1], p[:, 2])).sum() < 0:
        f = f[:, ::-1]
    return v, f


def pack_mesh(v, f):
    """Positions as 16-bit steps of 1/64 mm from MESH_LO, and triangle corners; both stored as differences so gzip works well."""
    q = np.round((v - MESH_LO) * 64).astype(int)
    assert q.min() >= 0
    q, inv = np.unique(q, axis=0, return_inverse=True)
    f = inv.reshape(-1)[f]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    code = np.zeros(len(q), 'i8')                               # order vertices along a space-filling curve
    for b in range(11):
        for a in range(3):
            code |= ((q[:, a] >> (b + 4)) & 1).astype('i8') << (3 * b + a)
    o = np.argsort(code, kind='stable'); rank = np.empty_like(o); rank[o] = np.arange(len(o))
    q, f = q[o], rank[f]
    f = np.stack([np.roll(t, -int(np.argmin(t))) for t in f])
    f = f[np.lexsort((f[:, 1], f[:, 0]))]
    dq = np.diff(q, axis=0, prepend=0).astype('<i2')
    d0 = np.diff(f[:, 0], prepend=0); tri = np.stack([d0, f[:, 1] - f[:, 0], f[:, 2] - f[:, 0]], 1).astype('<i4')
    planes = lambda a: b''.join(a[:, c].tobytes() for c in range(3))
    split = lambda b, n: np.frombuffer(b, 'u1').reshape(-1, n).T.tobytes()     # byte planes compress better
    return split(planes(dq), 2) + split(planes(tri), 4), len(q), len(f)


def check(src):
    fear = fmri_grid(os.path.join(src, 'fMRI', 'fear_BEST.nrrd'), 1)
    rf = read_nrrd(os.path.join(src, 'fMRI', 'rfear_BEST.nrrd'))
    r = np.corrcoef(fear[:, :, BELOW:].ravel(), rf.ravel())[0, 1]
    a = read_nrrd(os.path.join(src, 'fMRI', 'reward_BEST.nrrd'))
    peak = np.array(np.unravel_index(a.argmax(), a.shape)) - [96, 132, 78]
    print(f'alignment: fear against rfear r = {r:.3f}; reward peak at {peak.tolist()} mm')
    assert r > 0.99 and np.abs(np.abs(peak) - [12, 11, 9]).max() <= 3


def main(src, atlas):
    check(src)
    index = {'origin': LO.tolist(), 'meshOrigin': MESH_LO.tolist(), 'meshScale': 1 / 64}
    total = 0

    # ---- base brain: surface and 1 mm anatomy
    base = base_grid(os.path.join(src, 'MNI-152 Standard Brain.nrrd'))
    W = head3d.register(atlas, base[:, :, BELOW:], LO + [0, 0, BELOW])
    T, M, H = (head3d.warped(atlas, W, p) for p in ('', '_mask', '_headmask'))
    o = (LO - head3d.HLO).astype(int); box = tuple(slice(o[k], o[k] + FULL[k]) for k in range(3))
    under = np.where(M[box] > .5, T[box], 0)                    # the atlas brain on the base grid, in the base brain's grays
    seam = (slice(None), slice(None), slice(BELOW + 1, BELOW + 9)); both = (base[seam] > 40) & (under[seam] > 20)
    gain, shift = np.polyfit(under[seam][both], base[seam][both].astype(float), 1)
    above = (slice(None), slice(None), slice(BELOW, None)); k = (base[above] > 0) & (under[above] > 5)
    print(f'atlas brain warped to the base brain: r = {np.corrcoef(base[above][k], under[above][k])[0, 1]:.3f}')
    under = np.where(under > 0, np.clip(under * gain + shift, 1, 127), 0)
    mix = np.clip((np.arange(FULL[2]) - BELOW) / 5, 0, 1)       # fade over the 5 mm above the cut
    base = np.where((base > 0) | (np.arange(FULL[2]) < BELOW + 1), base * mix + under * (1 - mix), 0)
    base = np.round(base).astype('u1')
    head = ndi.binary_fill_holes(base > 0)
    solid = base.astype('f4')
    tissue = base > 62
    lab, n = ndi.label(tissue); tissue = lab == 1 + np.argmax(ndi.sum(tissue, lab, range(1, n + 1)))
    inner = ndi.binary_fill_holes(ndi.binary_closing(np.pad(tissue, 6), iterations=4))[6:-6, 6:-6, 6:-6]
    inner = ndi.binary_erosion(np.pad(inner, ((0, 0), (0, 0), (8, 0)), mode='edge'), iterations=5)[:, :, 8:]
    solid[inner] = 110                                          # no ventricle walls hidden inside the surface
    solid[~(tissue | inner)] = np.minimum(solid[~(tissue | inner)], 55)
    solid = ndi.gaussian_filter(solid, 0.7)
    v, f = surface(solid, 62, 96000); v_brain = v
    blob, nv, nf = pack_mesh(v, f)
    size = write_gz(os.path.join(OUT, 'brain.mesh.gz'), blob); total += size
    index['brain'] = {'vertices': nv, 'triangles': nf}
    print(f'brain surface: {nv} vertices, {nf} triangles, {size/1024:.0f} KB')

    an = (np.minimum(base, 127) & 0xFE).astype('u1')            # 64 gray levels are enough to look at
    an = np.diff(an.transpose(2, 1, 0), axis=2, prepend=0).astype('u1')
    size = write_gz(os.path.join(OUT, 'anatomy.vol.gz'), an.tobytes()); total += size
    index['anatomy'] = {'dims': list(FULL), 'step': 1, 'max': 127, 'delta': True}
    print(f'anatomy: {size/1024:.0f} KB')

    # ---- the head: scalp, skull, eyes, contacts, and what the cross-sections show around the brain
    skin, bone, eyes = head3d.segment(T, M > .5, H)
    for name, m, sig, n in (('scalp', skin, 2.0, 36000), ('skull', bone, 1.1, 60000)):
        sv, sf = surface(head3d.soft(m, sig), .5, n, head3d.HLO, True)
        blob, nv, nf = pack_mesh(sv, sf)
        size = write_gz(os.path.join(OUT, name + '.mesh.gz'), blob); total += size
        index[name] = {'vertices': nv, 'triangles': nf}
        print(f'{name}: {nv} vertices, {nf} triangles, {size/1024:.0f} KB')
        if name == 'scalp': skin_points = sv
    index['eyes'] = [[*np.round(c, 1).tolist(), round(float(r) - 0.8, 1)] for c, r in eyes]
    print('eyes', index['eyes'])
    t = np.clip(T / 90 * 127, 0, 127) * skin
    o = (LO - head3d.HLO).astype(int)
    inner = np.zeros(head3d.HSHAPE, bool); inner[box] = ndi.binary_erosion(base > 0, iterations=2); t[inner] = 0
    t = (t[2::2, 2::2, ::2]).astype('u1') & 0xFE                # x from -96, y from -134, z from -72
    size = write_gz(os.path.join(OUT, 'head.vol.gz'), np.diff(t.transpose(2, 1, 0), axis=2, prepend=0).astype('u1').tobytes()); total += size
    index['head'] = {'dims': list(t.shape), 'origin': [-96, -134, -72], 'step': 2}
    print(f'head for the cross-sections: {t.shape}, {size/1024:.0f} KB')
    placed = head3d.contacts(skin)

    # ---- regions
    regions, masks, rsize = [], [], 0
    files = {os.path.basename(p).split('.')[0]: p for p in glob.glob(os.path.join(src, 'Brain areas', '*.nrrd'))}
    assert set(files) == set(REGIONS), set(files) ^ set(REGIONS)
    for stem, (group, color) in REGIONS.items():
        m = base_grid(files[stem]) > 0
        vol = int(m.sum()); c = np.argwhere(m).mean(0) + LO
        x = np.argwhere(m.any((1, 2))).ravel() + LO[0]
        small = vol < 3000
        v, f = surface(ndi.gaussian_filter(np.pad(m.astype('f4'), 0), 0.6 if small else 1.0), 0.4 if small else 0.45,
                       int(np.clip(vol / 7, 500, 4200)))
        blob, nv, nf = pack_mesh(v, f)
        name = RENAME.get(stem, stem[0].upper() + stem[1:])
        r = {'id': stem.replace(' ', '-').replace('medial-frontal', 'middle-frontal'), 'name': name, 'group': group, 'color': color,
             'mm3': vol, 'center': [int(round(t)) for t in c], 'vertices': nv, 'triangles': nf}
        if x.max() > 3: r['midline'] = True                     # already on both sides: never mirrored
        if stem in MARKERS: r['marker'] = True
        regions.append(r); masks.append(m)
        rsize += write_gz(os.path.join(OUT, 'regions', r['id'] + '.mesh.gz'), blob)
    labels = np.zeros(FULL, 'u1')                              # where masks overlap, the smaller region wins
    for n in np.argsort([-r['mm3'] for r in regions]): labels[masks[n]] = n + 1
    labels = labels[::STEP, ::STEP, ::STEP]
    size = rsize + write_gz(os.path.join(OUT, 'labels.vol.gz'), labels.transpose(2, 1, 0).tobytes()); total += size
    index['regions'] = regions
    print(f'{len(regions)} regions: {sum(r["triangles"] for r in regions)} triangles, {size/1024:.0f} KB with labels')
    both = np.where(labels > 0, labels, labels[::-1])           # the right side borrows the left side's outlines

    g = np.stack(np.meshgrid(*[np.arange(d) * STEP for d in both.shape], indexing='ij'))

    def nearby(at):
        """Every region within 6 mm (10 mm where no outline covers the point, as under the temporal lobe), nearest
        first: at a border one name would claim more than the masks can support."""
        d2 = ((g - np.array(at)[:, None, None, None] * STEP) ** 2).sum(0)
        ball = (d2 <= (36 if both[at] else 100)) & (both > 0); near = {}
        for n, d in zip(both[ball], d2[ball]): near[int(n)] = min(near.get(int(n), 99), int(d))
        return d2, [n - 1 for n in sorted(near, key=near.get)[:3]]

    # ---- EEG contacts: where each sits, and the nearest point of the brain surface
    tree, scalp, eeg = head3d.cKDTree(v_brain), head3d.cKDTree(skin_points), []
    for name, (p, d, how) in placed.items():
        p = p + d * ((skin_points[scalp.query(p)[1]] - p) @ d)      # onto the drawn scalp, straight along its normal
        gap, i = tree.query(p); c = v_brain[i]
        near = nearby(tuple(np.clip(np.round((c - LO) / STEP), 0, np.array(both.shape) - 1).astype(int)))[1]
        eeg.append({'name': name, 'at': np.round(p, 1).tolist(), 'out': np.round(d, 3).tolist(), 'brain': np.round(c, 1).tolist(),
                    'gap': round(float(gap), 1), 'near': near, **({'cap': True} if how == 'cap' else {})})
    index['eeg'] = eeg

    # ---- fMRI maps
    keep = ndi.binary_dilation(head[::STEP, ::STEP, ::STEP])
    info = json.load(open(os.path.join(ROOT, 'data', 'release', 'v2027.2', 'fmri_term_info.json'), encoding='utf-8'))
    byterm = {t['neurosynth_term']: (k, t) for k, t in info.items()}
    maps, sizes = [], []
    for p in sorted(glob.glob(os.path.join(src, 'fMRI', '*_BEST.nrrd'))):
        term = os.path.basename(p)[:-len('_BEST.nrrd')]
        if term == 'rfear': continue                            # the fear map again, on the base grid
        full = float(read_nrrd(p)[::STEP, ::STEP, ::STEP].sum())
        a = np.where(keep, fmri_grid(p, STEP), 0)
        top = float(a.max())
        q = np.round(a / top * 255).astype('u1')
        key, t = byterm.get(term, (term, {}))                   # fear is not one of the 50 terms in the release tables
        size = write_gz(os.path.join(OUT, 'fmri', key + '.vol.gz'), q.transpose(2, 1, 0).tobytes()); sizes.append(size); total += size
        peaks, left = [], a.copy()                              # strongest points, at least 16 mm apart
        while len(peaks) < 6 and left.max() >= 3:
            at = np.unravel_index(left.argmax(), left.shape)
            x, y, z = (np.array(at) * STEP + LO).astype(int).tolist()
            d2, near = nearby(at)
            peaks.append([x, y, z, round(float(left[at]), 1), near])
            left[d2 < 256] = 0
        maps.append({'id': key, 'name': term[0].upper() + term[1:], 'studies': t.get('n_studies'), 'max': round(top, 2),
                     'url': t.get('url', f'https://neurosynth.org/analyses/terms/{term}/'), 'kept': round(float(a.sum()) / full, 3), 'peaks': peaks})
        print(f'  {term:16s} max z {top:5.2f}  inside the base brain {a.sum()/full:.0%}  {size/1024:.0f} KB')
    index['fmri'] = {'dims': [79, 95, 79], 'step': STEP, 'maps': maps}
    json.dump(index, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8', newline='\n'), separators=(',', ':'), ensure_ascii=False)
    total += os.path.getsize(os.path.join(OUT, 'index.json'))
    print(f'{len(maps)} fMRI maps: {sum(sizes)/1024:.0f} KB (median {np.median(sizes)/1024:.0f} KB each)\ntotal {total/1e6:.2f} MB')


if __name__ == '__main__':
    if len(sys.argv) != 3: sys.exit(__doc__)
    main(*sys.argv[1:])
