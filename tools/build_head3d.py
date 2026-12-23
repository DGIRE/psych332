#!/usr/bin/env python3
"""The head around the 3D viewer's brain: scalp, skull, eyes, lower brainstem and EEG contacts.

Used by build_brain3d.py. Input: the MNI ICBM152 nonlinear 6th generation symmetric average (NIfTI), from
https://nist.mni.mcgill.ca/mni-icbm152-non-linear-6th-generation-symmetric-average-brain-stereotaxic-registration-model/

1. register()  warps that atlas onto the course's base brain. Both are MNI152 averages, but of different versions,
               so they differ by about 1.5 mm (up to several mm in places). An affine fit and a nonlinear fit (SyN,
               local cross-correlation) use the brain only; outside the brain, and below the base brain's cut at
               z = -50, the warp is carried on smoothly from the nearest brain.
2. segment()   finds the scalp, the skull (dark in T1, inside the scalp, around the brain), and the eyeballs.
               Bone and air are both dark in T1, so sinuses count as bone; the nasal cavity is opened by hand.
3. contacts()  places the 32 cap contacts. The 26 standard sites are measured along the 10-20 arcs of this head.
               F11, F12, FT11, FT12, M1 and M2 are not 10-20 arc sites: they come from the Quik-Cap's own layout,
               stored in the lab's Curry files, fitted to the other 26 (which it matches to 2.3 mm, median).

Needs nibabel and dipy as well as build_brain3d.py's packages. The registration takes about 3 minutes and is kept
in <atlas folder>/warp_to_base.npz.
SPDX-License-Identifier: MIT
"""
import os
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

ATLAS = 'icbm_avg_152_t1_tal_nlin_symmetric_VI'
HLO = np.array([-98, -136, -72])            # mm of voxel (0, 0, 0) of the 1 mm head grid, x, y, z order
HSHAPE = (197, 233, 180)
# contact positions stored in the lab's Curry recordings (Quik-Cap Net 32; mm, x to the left, y to the back)
CAP = {'Fp1': (29.0, -104.536, 33.1255), 'Fp2': (-30.0, -104.651, 34.1187), 'F11': (74.0, -46.771, -30.6181), 'F7': (70.0, -61.8921, 30.0395),
       'F3': (52.0, -76.7816, 88.7107), 'Fz': (-2.0, -88.7299, 113.494), 'F4': (-53.0, -78.6525, 87.4859), 'F8': (-70.0, -61.2459, 33.1351),
       'F12': (-74.0, -44.4855, -24.3113), 'FT11': (80.0, -18.5638, -39.413), 'FC3': (62.0, -47.61, 106.204), 'FCz': (-3.0, -57.2728, 137.295),
       'FC4': (-63.0, -48.3719, 104.102), 'FT12': (-79.0, -16.394, -32.1129), 'T7': (84.0, -3.51988, 38.8537), 'C3': (69.0, -14.7642, 118.085),
       'Cz': (-3.0, -22.0258, 154.489), 'C4': (-69.0, -15.7575, 117.969), 'T8': (-84.0, -3.98277, 42.8268), 'CP3': (67.0, 22.9805, 122.482),
       'CPz': (-3.0, 17.8212, 158.125), 'CP4': (-67.0, 19.0074, 122.019), 'M1': (76.0, 41.2549, 8.83346), 'M2': (-77.0, 38.4583, 15.555),
       'P7': (73.0, 54.5051, 50.6477), 'P3': (56.0, 55.1609, 114.15), 'Pz': (-2.0, 52.9139, 142.078), 'P4': (-56.0, 53.1743, 113.919),
       'P8': (-72.0, 52.1714, 53.3961), 'O1': (29.0, 91.8544, 67.0803), 'Oz': (-1.0, 94.0242, 74.3804), 'O2': (-30.0, 90.7454, 67.9578)}
PAIRS = (('F11', 'F12'), ('FT11', 'FT12'), ('M1', 'M2'))
LOWEST = -67.                               # the scan ends at z = -72; a contact needs a little scalp below it


def unpack(shift):
    """The kept warp (how far each point moves, every 2 mm) as atlas coordinates for every voxel of the head grid."""
    at = np.meshgrid(*[np.arange(n) / 2 for n in HSHAPE], indexing='ij')
    return np.stack([ndi.map_coordinates(shift[k].astype('f4') / 256, at, order=1, mode='nearest') + at[k] * 2 + HLO[k] for k in range(3)]).astype('f4')


def register(folder, base, lo):
    """Atlas coordinates (mm) for every voxel of the head grid. base: the base brain, x, y, z order; lo: mm of its corner."""
    import nibabel as nib
    keep = os.path.join(folder, 'warp_to_base.npz')
    if os.path.exists(keep):
        return unpack(np.load(keep)['shift'])
    from dipy.align.imaffine import AffineRegistration, MutualInformationMetric
    from dipy.align.transforms import TranslationTransform3D, RigidTransform3D, AffineTransform3D
    from dipy.align.imwarp import SymmetricDiffeomorphicRegistration
    from dipy.align.metrics import CCMetric
    t1 = nib.load(os.path.join(folder, ATLAS + '.nii')); A = t1.affine; t = t1.get_fdata().astype('f4')
    brain = np.where(nib.load(os.path.join(folder, ATLAS + '_mask.nii')).get_fdata() > .5, t, 0).astype('f4')
    brain[:, :, :int(-50 - A[2, 3])] = 0                        # the base brain is cut here; the cut must not pull
    fixed = np.pad(base.astype('f4'), ((6, 6), (6, 6), (0, 4))); F = np.eye(4); F[:3, 3] = lo - np.array([6, 6, 0])
    ar = AffineRegistration(metric=MutualInformationMetric(nbins=32, sampling_proportion=.3), level_iters=[200, 100, 30],
                            sigmas=[3, 1, 0], factors=[4, 2, 1], verbosity=0)
    af = np.eye(4)
    for T in (TranslationTransform3D(), RigidTransform3D(), AffineTransform3D()):
        af = ar.optimize(fixed, brain, T, None, static_grid2world=F, moving_grid2world=A, starting_affine=af).affine
    syn = SymmetricDiffeomorphicRegistration(CCMetric(3, sigma_diff=2., radius=3), level_iters=[60, 40, 12]); syn.verbosity = 0
    m = syn.optimize(fixed, brain, static_grid2world=F, moving_grid2world=A, prealign=af)
    axes = [np.broadcast_to((np.arange(t.shape[k]) * A[k, k] + A[k, 3]).reshape([-1 if j == k else 1 for j in range(3)]), t.shape).astype('f4') for k in range(3)]
    C = np.stack([m.transform(a) for a in axes])
    G = np.stack(np.meshgrid(*[np.arange(n) + l for n, l in zip(HSHAPE, HLO)], indexing='ij')).astype('f4')
    linear = np.einsum('ij,jxyz->ixyz', af[:3, :3], G) + af[:3, 3][:, None, None, None]
    o = (F[:3, 3] - HLO).astype(int); sl = tuple(slice(o[k], o[k] + C.shape[k + 1]) for k in range(3))
    res = np.zeros_like(G); res[(slice(None),) + sl] = C - linear[(slice(None),) + sl]
    known = np.zeros(HSHAPE, bool); a = (lo - HLO).astype(int)  # trust the fit 3 mm inside the brain, above the cut
    known[a[0]:a[0] + base.shape[0], a[1]:a[1] + base.shape[1], a[2]:a[2] + base.shape[2]] = \
        ndi.binary_erosion(np.pad(ndi.binary_fill_holes(base > 0), ((0, 0), (0, 0), (4, 0)), mode='edge'), iterations=3)[:, :, 4:]
    known[:, :, :a[2] + 3] = False
    d, ix = ndi.distance_transform_edt(~known, return_indices=True)
    u, v = np.clip(d / 4, 0, 1), np.clip((d - 4) / 20, 0, 1)
    for k in range(3):
        n = res[k][tuple(ix)]
        linear[k] += (n * (1 - u) + ndi.gaussian_filter(n, 3) * u) * (1 - v) + ndi.gaussian_filter(n, 12) * v
    shift = np.round((linear - G)[:, ::2, ::2, ::2] * 256).astype('i2')     # every 2 mm, in steps of 1/256 mm
    np.savez_compressed(keep, shift=shift)
    return unpack(shift)


def warped(folder, W, part=''):
    import nibabel as nib
    i = nib.load(os.path.join(folder, ATLAS + part + '.nii')); q = np.linalg.inv(i.affine)
    return ndi.map_coordinates(i.get_fdata().astype('f4'), [W[k] * q[k, k] + q[k, 3] for k in range(3)], order=1)


def largest(m):
    lab, _ = ndi.label(m); return lab == 1 + np.argmax(np.bincount(lab.ravel())[1:])


def segment(T, brain, headmask):
    X, Y, Z = np.meshgrid(*[np.arange(n) + l for n, l in zip(HSHAPE, HLO)], indexing='ij')
    fill = lambda m: np.stack([ndi.binary_fill_holes(m[:, :, k]) for k in range(m.shape[2])], 2)
    down = lambda m, n: np.pad(m, ((0, 0), (0, 0), (n, 0)), mode='edge')         # the scan's lower edge is not a surface
    head = fill(largest(T > 22))
    head |= fill(ndi.binary_closing(np.pad(head, 8, mode='edge'), iterations=6)[8:-8, 8:-8, 8:-8] & (headmask > .2))
    depth = ndi.distance_transform_edt(down(head, 9))[:, :, 9:]
    eyes = []
    for s in (-1, 1):                                           # vitreous: dark, round, inside bright fat
        e = (np.abs(X - s * 33) < 16) & (np.abs(Y - 58) < 18) & (np.abs(Z + 38) < 17) & (T < 30) & (depth > 2)
        lab, _ = ndi.label(ndi.binary_opening(e, iterations=3)); at = lab[s * 33 - HLO[0], 58 - HLO[1], -38 - HLO[2]]
        e = ndi.binary_dilation(lab == at, iterations=2) & (T < 34)
        eyes.append(((np.argwhere(e).mean(0) + HLO), (3 * e.sum() / 4 / np.pi) ** (1 / 3)))
    eye = np.zeros(HSHAPE, bool)
    for c, r in eyes: eye |= (X - c[0]) ** 2 + (Y - c[1]) ** 2 + (Z - c[2]) ** 2 < (r + 3) ** 2
    bone = ((T < 30) & (depth > 3.5)) | brain
    air = (T < 5.5) & (np.abs(X) < 19) & (Y > 8) & (Z < -22) & ~ndi.binary_dilation(brain, iterations=3)
    bone &= ~ndi.binary_dilation(air) & ~eye
    nape = (np.abs(X) < 9) & (Y < -60) & (Z < -14)              # the ligament at the nape is dark too, but thin
    bone &= ~(nape & ~ndi.binary_opening(down(bone, 8), iterations=5)[:, :, 8:])
    bone = largest(ndi.binary_opening(bone) | brain)
    bone = ndi.binary_closing(np.pad(bone, 6), iterations=3)[6:-6, 6:-6, 6:-6] & (depth > 3) & ~eye
    brow = (np.abs(X) < 14) & (Y > 60) & (Z > -30)              # frontal sinus: close its pinhole
    bone |= brow & (depth > 5) & ndi.binary_closing(np.pad(bone, 10), iterations=8)[10:-10, 10:-10, 10:-10]
    return head, bone, eyes


def soft(mask, sigma):
    """A mask as a smooth field that runs off the lower edge without closing over it."""
    return ndi.gaussian_filter(np.pad(mask.astype('f4'), ((0, 0), (0, 0), (12, 0)), mode='edge'), sigma)[:, :, 12:]


def contacts(head):
    """{name: (point on the scalp, outward direction, 'arc' or 'cap')} in mm."""
    ball = ndi.distance_transform_edt(~(ndi.distance_transform_edt(np.pad(head, ((0, 0), (0, 0), (20, 0)), mode='edge')) > 9)) <= 9
    f = soft(ball[:, :, 20:], 1.5)                              # ears off: the tape measure lies over the head, not in the ears
    v, F, _, _ = marching_cubes(f, .5); v = v + HLO; tree = cKDTree(v)
    on = lambda p: v[tree.query(p)[1]]

    def arc(a, b, c, parts):                                    # points along the scalp from a over b to c, in their plane
        n = np.cross(b - a, c - a); d = (v - a) @ (n / np.linalg.norm(n)); S = []
        for i, j in ((0, 1), (1, 2), (2, 0)):
            p, q = F[:, i], F[:, j]; k = (d[p] > 0) != (d[q] > 0); p, q = p[k], q[k]; t = d[p] / (d[p] - d[q])
            S.append(v[p] + (v[q] - v[p]) * t[:, None])
        S = np.concatenate(S); mid = (a + c) / 2; ex = (c - a) / np.linalg.norm(c - a); ey = b - mid; ey -= (ey @ ex) * ex; ey /= np.linalg.norm(ey)
        turn = lambda p: np.arctan2((p - mid) @ ey, (p - mid) @ ex)
        A, C, s = turn(a) % (2 * np.pi), turn(c), turn(S); s = np.where(s < -1.2, s + 2 * np.pi, s)
        k = (s <= A) & (s >= C); S = S[k][np.argsort(-s[k])]; s = np.sort(-s[k]); at = -np.linspace(A, C, 241)
        P = np.stack([np.interp(at, s, S[:, q]) for q in range(3)], 1)
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        return [np.array([np.interp(t * L[-1], L, P[:, q]) for q in range(3)]) for t in parts]
    nasion, inion, left, right = on([0, 85, -43]), on([0, -117.5, -26]), on([-82, -27, -43]), on([82, -27, -43])
    cz = np.array([0, -15, 100.])
    for _ in range(6): cz = on((arc(nasion, cz, inion, [.5])[0] + arc(left, cz, right, [.5])[0]) / 2)
    E = {'Cz': cz}; put = lambda names, pts: E.update(zip(names.split(), pts))
    put('Fpz Fz FCz CPz Pz Oz', arc(nasion, cz, inion, [.1, .3, .4, .6, .7, .9]))
    put('T7 C3 C4 T8', arc(left, cz, right, [.1, .3, .7, .9]))
    put('Fp1 F7 FT7 TP7 P7 O1', arc(E['Fpz'], E['T7'], E['Oz'], [.1, .3, .4, .6, .7, .9]))
    put('Fp2 F8 FT8 TP8 P8 O2', arc(E['Fpz'], E['T8'], E['Oz'], [.1, .3, .4, .6, .7, .9]))
    for a, b, c, out in (('F7', 'Fz', 'F8', 'F3 F4'), ('FT7', 'FCz', 'FT8', 'FC3 FC4'), ('TP7', 'CPz', 'TP8', 'CP3 CP4'), ('P7', 'Pz', 'P8', 'P3 P4')):
        put(out, arc(E[a], E[b], E[c], [.25, .75]))
    std = [n for n in CAP if n in E]
    M = np.linalg.lstsq(np.array([(*CAP[n], 1) for n in std]), np.array([E[n] for n in std]), rcond=None)[0]
    fit = {n: np.r_[CAP[n], 1] @ M for n in CAP}
    miss = [np.linalg.norm(fit[n] - E[n]) for n in std]
    print(f'contacts: cap layout against the arcs of this head: median {np.median(miss):.1f} mm, largest {max(miss):.1f} mm')
    for l, r in PAIRS:                                          # the layout is slightly lopsided: use the mean of both sides
        p = (fit[l] + fit[r] * [-1, 1, 1]) / 2; print(f'  {l}/{r}: cap layout x {p[0]:.0f}, y {p[1]:.0f}, z {p[2]:.0f}')
        p[2] = max(p[2], LOWEST); fit[l], fit[r] = p, p * [-1, 1, 1]
    g = np.stack(np.gradient(ndi.gaussian_filter(f, 2)), -1); out = {}
    for n in CAP:
        p = on(E.get(n, fit[n])); i = tuple(np.round(p - HLO).astype(int)); d = -g[i]; out[n] = (p, d / np.linalg.norm(d), 'arc' if n in E else 'cap')
    return out
