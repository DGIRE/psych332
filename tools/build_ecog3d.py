#!/usr/bin/env python3
"""The MAZE patient's 62 intracranial contacts on the course brain, for the 3D viewer: data/brain-3d/ecog.json.

    python tools/build_ecog3d.py <ECoG resources folder>

Run after build_brain3d.py and build_layers3d.py. No coordinates are available for this patient, only two pictures of
the contacts on the patient's own right hemisphere: from the side and from below. They are drawn straight on, at the
same scale (0.42 mm a pixel, from the strips' 10 mm spacing), so together they give all three directions:

1. read      E below holds the pixel position of every contact: across and down in the side view, down in the view from
             below. Front-back can be read in both; where both show a contact they agree within 1 pixel. On the depth
             electrodes the first and last contacts are read and the others are spaced evenly between them.
2. fit       the outline of the patient's hemisphere in the side view is matched to the outline of the course brain's
             right cerebrum: an affine fit, then a gentle local correction. Left-right is measured from the midline in
             the view from below and scaled to the course brain's width.
3. seat      strip contacts lie on the brain, so each is moved to the nearest point of the brain's smoothed surface.
             Depth contacts stay where the fit puts them.
   RAF is placed differently, after an anatomical review of the first version by the course's instructor: the two brains
   are tilted against each other by about 8 degrees, and undoing that tilt carried this strip too far forward and down.
   Each of its contacts is placed by its height as a share of the frontal lobe in the picture (0 = upper edge, 1 = lower
   edge), and the strip lies BACK mm farther back than its place along the brain's length alone would give. The share is
   scaled by UPPER_PART: with the strip's slope kept close to the picture (34 against 37 degrees), contacts 1 to 5 then
   lie over the superior and middle frontal gyri, the regions that the course's description of the montage gives for
   this strip, and contact 6 just past the border of the inferior one.
4. name      the course region each contact is in, or the nearest one.

A check that was not used in the fit: both hippocampal electrodes end up in the hippocampus and amygdala.
SPDX-License-Identifier: MIT
"""
import gzip, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA, RELEASE = os.path.join(ROOT, 'data', 'brain-3d'), os.path.join(ROOT, 'data', 'release', 'v2027.3')
LO = np.array([-78, -112, -72])
BETWEEN = 27.4                                                  # the side view shows the same front-back point this many pixels farther right


BACK, UPPER_PART = 5., .78


def line(a, b, n): return [tuple(np.array(a) + (np.array(b) - np.array(a)) * k / (n - 1)) for k in range(n)]


E = {  # color in the pictures, name, contacts 1 to n: (across, down) in the side view, down in the view from below
    'RAF': ('#ea332d', 'right anterior frontal strip', [(425, 124, 201), (418.5, 131.5, 180), (407, 140, 159.5), (390.5, 150, 148), (371, 167, 140), (352.5, 178.5, 131)]),
    'RAFD': ('#7ed3c7', 'right anterior frontal depth electrode', line((411.4, 213, 221), (385.7, 151, 191), 10)),
    'RPFD': ('#b748d9', 'right posterior frontal depth electrode', line((378.4, 224, 214), (370, 150, 216), 10)),
    'RAT': ('#76f94b', 'right anterior temporal strip', [(352.8, 282, 218), (360.5, 274.5, 195), (354, 276.5, 172), (337.5, 276.5, 156), (321.2, 279.5, 140.5), (294.5, 276.5, 131)]),
    'RIT': ('#fbee54', 'right inferior temporal strip', [(293.4, 293, 225), (278.4, 296, 207), (267.2, 296.5, 186), (260.5, 292, 162)]),
    'RPT': ('#2347f0', 'right posterior temporal strip', [(139.4, 247, 218), (155.4, 256, 202), (174, 264, 190), (193.4, 271, 179.5), (211.3, 280, 157.5), (227.5, 277, 140.5)]),
    'RAHD': ('#dc8f5c', 'right anterior hippocampal depth electrode', line((295.7, 263, 207), (219, 232, 172.5), 12)),
    'RPHD': ('#b9dd4c', 'right posterior hippocampal depth electrode', line((228.9, 234, 205.5), (218.5, 230.5, 149.5), 8)),
}
# outline landmarks: side-view pixel and the same point (y, z in mm) on the course brain
LANDMARKS = [((361.5, 249), (26, -27)), ((362, 257), (27.5, -34)), ((299, 314), (-1, -54)), ((345, 291), (20, -44)), ((240, 274), (-24, -32)),
             ((74, 276), (-91, -22)), ((46, 220), (-106, 3)), ((187, 50), (-37, 82.5)), ((420, 242), (48, -30))]
# upper and lower edge of the frontal lobe in the side view (pixels), where RAF covers it
UPPER = [(350, 76), (370, 83), (390, 93), (405, 102), (418, 112), (428, 121)]
LOWER = [(350, 249), (362, 249), (400, 243), (428, 238)]
NOT_CEREBRUM = ('basal part of pons', 'cerebellar cortex', 'cerebellar nuclei', 'myelencephalon', 'pontine tegmentum', 'red nucleus', 'substantia nigra')


def volume(name): return np.frombuffer(gzip.open(os.path.join(DATA, name)).read(), 'u1').reshape(158, 189, 157)
def biggest(m): lab = ndi.label(m)[0]; return lab == 1 + np.argmax(np.bincount(lab.ravel())[1:])


def silhouette(path):
    """The gray brain in a picture, without the colored contacts beyond its edge."""
    a = np.asarray(Image.open(path).convert('RGB')).astype(int)
    g = ndi.binary_opening((np.ptp(a, axis=2) < 14) & (a.mean(2) < 232) & (a.mean(2) > 70), iterations=2)
    return biggest(ndi.binary_fill_holes(ndi.binary_closing(biggest(ndi.binary_dilation(g, iterations=3)) & g, iterations=3)))


def main(folder):
    names = [r['name'] for r in json.load(open(os.path.join(DATA, 'layers.json'), encoding='utf-8'))['regions']]
    atlas = volume('atlas.vol.gz').transpose(2, 1, 0); scan = np.cumsum(volume('anatomy.vol.gz'), axis=2, dtype='u1').transpose(2, 1, 0)
    low = [names.index(n) + 1 for n in NOT_CEREBRUM]
    brain = ndi.binary_fill_holes(ndi.binary_opening(scan > 30) | (atlas > 0))
    cerebrum = biggest(brain & ~np.isin(atlas[tuple(ndi.distance_transform_edt(atlas == 0, return_distances=False, return_indices=True))], low))
    right = cerebrum.copy(); right[:79] = False

    # ---- the side view: pixels to y, z
    side = silhouette(os.path.join(folder, 'Lateral right side.bmp')); edge = np.argwhere(side & ~ndi.binary_erosion(side)).astype(float)[:, ::-1]
    x, y = edge.T; edge = edge[((y < 150) | (x < 120) | (x > 440)) & ~((x > 340) & (x < 440) & (y > 100) & (y < 240))]    # where no contact covers it
    goal = right.any(0); goal = np.argwhere(goal & ~ndi.binary_erosion(goal)).astype(float) + LO[1:]; tree = cKDTree(goal)
    s, t = (np.array(v, float) for v in zip(*LANDMARKS)); one = lambda p: np.c_[p, np.ones(len(p))]
    M = np.linalg.lstsq(one(s), t, rcond=None)[0]
    for _ in range(60):
        d, i = tree.query(one(edge) @ M); k = d < max(5, np.percentile(d, 85)); w = np.sqrt(np.r_[np.full(k.sum(), 1 / k.sum()), np.full(len(s), .6 / len(s))])[:, None]
        M = np.linalg.lstsq(np.r_[one(edge[k]), one(s)] * w, np.r_[goal[i[k]], t] * w, rcond=None)[0]
    fit = affine = lambda p: one(p) @ M
    for stiff in (3000, 3000, 800, 800):
        d, i = tree.query(fit(edge)); k = np.flatnonzero(d < 10)[::10]; at = np.r_[s, edge[k]]
        g = RBFInterpolator(at, np.r_[t, goal[i[k]]] - affine(at), kernel='thin_plate_spline', smoothing=stiff); fit = lambda p, g=g: affine(p) + g(p)
    d = tree.query(fit(edge))[0]; print(f'outline: median {np.median(d):.1f} mm, 90% within {np.percentile(d, 90):.1f} mm')

    # ---- the view from below: pixels to x
    below = silhouette(os.path.join(folder, 'View from below.bmp')); c = np.arange(60, 430)
    mid = np.polyfit(c, [np.flatnonzero(below[:, k]).max() for k in c], 1); half = np.polyval(mid, c) - [np.flatnonzero(below[:, k]).min() for k in c]
    y = fit(np.c_[c + BETWEEN, np.full(len(c), 200.)])[:, 0]; wide = right.any(2)
    mm = np.median([np.flatnonzero(wide[:, int(np.clip(round(v) + 112, 0, 188))]).max() - 78 for v in y] / half); print(f'left-right: {mm:.3f} mm a pixel')

    # ---- RAF: by its height within the frontal lobe
    def upright(a):
        whole = right.any(0); cols = np.flatnonzero(side.any(0)); ends = np.flatnonzero(whole.any(1)) + LO[1]; out = []
        for px, pz, qy in a:
            y = ends.min() + (px - cols.min()) / np.ptp(cols) * np.ptp(ends) - BACK
            top = np.interp(px, *zip(*UPPER)); low = np.interp(px, *zip(*LOWER)); z = np.flatnonzero(whole[int(round(y)) - LO[1]]) + LO[2]
            floor = np.interp(y, [20, 30, 60], [-26, -28, -28])         # the frontal lobe's lower edge, above the temporal pole
            out.append([(np.polyval(mid, px - BETWEEN) - qy) * mm, y, z.max() - np.clip((pz - top) / (low - top), 0, 1) * UPPER_PART * (z.max() - floor)])
        return np.array(out)

    # ---- the surface the strips lie on: the cerebrum with its grooves closed over
    m = np.pad(cerebrum, 12); m = ndi.distance_transform_edt(ndi.distance_transform_edt(~m) <= 7) > 7
    f = ndi.gaussian_filter(m.astype('f4'), 1.2); v = marching_cubes(f, .5)[0]; g = np.stack([ndi.map_coordinates(a, v.T, order=1) for a in np.gradient(ndi.gaussian_filter(f, 1.5))], 1)
    v = v - 12 + LO; out = -g / np.linalg.norm(g, axis=1)[:, None]; k = v[:, 0] > 3; v, out = v[k], out[k]; surface = cKDTree(v)

    gray = np.argwhere(atlas > 0); gray = gray[gray[:, 0] > 78]; gray = gray[~np.isin(atlas[tuple(gray.T)], low)]; ids = atlas[tuple(gray.T)] - 1; near = cKDTree(gray + LO)
    info = {e['electrode']: e for e in json.load(open(os.path.join(RELEASE, 'rhythms', 'patient_electrodes.json'), encoding='utf-8'))['electrodes']}
    result = []
    for name, (color, title, px) in E.items():
        a = np.array(px, float); assert len(a) == info[name]['contacts']
        p = np.c_[(np.polyval(mid, a[:, 0] - BETWEEN) - a[:, 2]) * mm, fit(a[:, :2])]; strip = info[name]['kind'] == 'strip'
        if name == 'RAF': p = upright(a)
        if strip:
            d, i = surface.query(p)
            if name == 'RAF':                                   # a strip does not zigzag: a smooth line through the seated contacts, 10 mm apart from contact 1 back, seated again
                t = np.linspace(0, 1.4, 141); c = np.stack([np.polyval(np.polyfit(np.linspace(0, 1, len(p)), q, 2), t) for q in v[i].T], 1)
                far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]; c = np.stack([np.interp(10. * np.arange(len(p)), far, q) for q in c.T], 1); i = surface.query(c)[1]
            p, n = v[i], out[i]
        else: n = np.tile((p[-1] - p[0]) / np.linalg.norm(p[-1] - p[0]), (len(p), 1)); d = np.zeros(len(p))
        contacts = []
        for k in range(len(p)):
            dist, i = near.query(p[k], k=400); seen = {}
            for q, r in zip(dist, ids[i]): seen.setdefault(int(r), float(q))
            first = list(seen.items())[0]; reach = max(first[1] + 2.5, 3)
            contacts.append({'at': np.round(p[k], 1).tolist(), 'out': np.round(n[k], 2).tolist(), 'near': [[r, round(q, 1)] for r, q in seen.items() if q <= reach][:3]})
            flag = info[name]['quality_flags'].get(f'{name}{k + 1}')
            if flag: contacts[-1]['flag'] = flag
        gaps = np.linalg.norm(np.diff(p, axis=0), axis=1)
        print(f'{name}: {len(p)} contacts, {gaps.mean():.1f} mm apart ({gaps.min():.1f}-{gaps.max():.1f})' + (f', moved {d.mean():.1f} mm to the surface (most {d.max():.1f})' if strip else ''))
        for k, q in enumerate(contacts): print(f'   {k + 1:2d} {q["at"]}  ' + ', '.join(f'{names[r]} {x}' for r, x in q['near']))
        result.append({'id': name, 'name': title, 'kind': info[name]['kind'], 'color': color, 'contacts': contacts})
    json.dump(result, open(os.path.join(DATA, 'ecog.json'), 'w', encoding='utf-8', newline='\n'), separators=(',', ':'))
    print(f'{sum(len(e["contacts"]) for e in result)} contacts, {os.path.getsize(os.path.join(DATA, "ecog.json")) / 1024:.0f} KB')


if __name__ == '__main__':
    if len(sys.argv) != 2: sys.exit(__doc__)
    main(sys.argv[1])
