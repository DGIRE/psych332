#!/usr/bin/env python3
"""Region masks, and every table in the release that is measured with them.

    python3 tools/build_region_values.py "../Reports/Solutions/Allen 3D Atlas" <work folder>           # write the release files
    python3 tools/build_region_values.py "../Reports/Solutions/Allen 3D Atlas" <work folder> --check   # change nothing, report differences

Writes, in data/release/<REL>/:
    course_regions_62.nii.gz                       which course region each 0.5 mm voxel belongs to
    receptors/pet_receptor_by_course_region.csv    mean of each PET volume over the region's mask
    receptors/pet_tracer_coverage.csv              share of the mask that the tracer covers
    fmri_functions.csv                             Neurosynth association z of each region
    region_distances.json, region_resolution_flags.json   centroids and volumes of the masks
Then run: render_fmri_maps.py, build_spatial_nulls.py, build_surrogates.py, build_data.py, build_layers3d.py.

Masks: the Allen Human Reference Atlas - 3D, 2020 (0.5 mm, ICBM 2009b symmetric). Its annotation gives each voxel the
finest structure drawn there, so a structure's own label marks only the tissue left over once its parts are outlined.
A course region is therefore its atlas structures together with every part inside them (ATLAS_voxel_count_ontology.csv),
except parts that belong to another course region. Release v2027.1 used the structures' own labels alone and so missed
most of the thalamus, amygdala and hypothalamus, the perirhinal part of the fusiform gyrus and the posteroventral
putamen. The zona incerta is not included in the thalamus: the course's Allen samples are of the dorsal thalamus.

PET: nearest voxel of the published volume (Hansen et al., 2022) at each mask voxel; zeros are outside the tracer's coverage.
fMRI: the atlas and the reported peaks (Neurosynth v7, as reported, not converted from Talairach) on a 2 mm grid; a study
counts for a region if it reports a peak within 10 mm of the mask; signed z of the 2 x 2 chi-square against the term.
Both reproduce v2027.1 exactly for every region whose mask is unchanged (checked 23 December 2026).

Regions without a mask keep what the tables hold: blank for fMRI, point-sampled for PET.
Needs numpy, scipy, nibabel. The work folder holds the downloads (about 200 MB).
SPDX-License-Identifier: MIT
"""
import argparse, csv, gzip, json, os, shutil, sys, time, urllib.error, urllib.request
import numpy as np
import scipy.sparse as sp
from scipy.spatial import cKDTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REL = os.path.join(ROOT, 'data', 'release', 'v2027.3')
ADD = {'thalamus': ['DTH'], 'amygdala': ['AMY'], 'hypothalamus': ['HTH'], 'fusiform gyrus': ['PRG'], 'putamen': ['Pu']}
PET_URL = 'https://raw.githubusercontent.com/netneurolab/hansen_receptors/main/data/PET_nifti_images/'
NS = 'data-neurosynth_version-7_'
NS_URL = 'https://raw.githubusercontent.com/neurosynth/neurosynth-data/HEAD/'
TOL = 10.0


def table(name):
    with open(os.path.join(REL, name), newline='', encoding='utf-8') as fh: return list(csv.reader(fh))


def save(name, rows):
    with open(os.path.join(REL, name), 'w', newline='\n', encoding='utf-8') as fh: csv.writer(fh, lineterminator='\n').writerows(rows)


def fetch(work, name, *urls):
    path = os.path.join(work, name)
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        for u in urls:
            try:
                with urllib.request.urlopen(u, timeout=120) as r, open(path + '.part', 'wb') as f: shutil.copyfileobj(r, f)
                os.replace(path + '.part', path); break
            except urllib.error.HTTPError: continue
        else: sys.exit('could not download ' + name)
    return path


def masks(allen, names):
    """The release's label volume with the missing parts filled in. Running it again changes nothing."""
    import nibabel as nib
    im = nib.load(os.path.join(REL, 'course_regions_62.nii.gz')); lab = np.asarray(im.dataobj).copy()
    ann = nib.load(os.path.join(allen, 'annotation_full.nii.gz')); assert ann.shape == im.shape and np.allclose(ann.affine, im.affine)
    ann = np.asarray(ann.dataobj).astype('i4')
    onto = list(csv.DictReader(open(os.path.join(allen, 'ATLAS_voxel_count_ontology.csv'), encoding='utf-8-sig')))
    for name, tops in ADD.items():
        ids = set()
        for ac in tops:
            top = next(r['id'] for r in onto if r['acronym'] == ac); ids |= {int(r['id']) for r in onto if f'/{top}/' in r['structure_id_path']}
        n = names.index(name) + 1; m = (lab == 0) & np.isin(ann, list(ids)); old = (lab == n).sum(); lab[m] = n
        print(f'  {name}: {old/8000:.2f} -> {(lab == n).sum()/8000:.2f} cm3')
    return im, lab


def pet(work, lab, A, names):
    import nibabel as nib
    T, C = table('receptors/pet_receptor_by_course_region.csv'), table('receptors/pet_tracer_coverage.csv')
    W = {names[k - 1]: np.argwhere(lab == k) @ A[:3, :3].T + A[:3, 3] for k in np.unique(lab) if k}
    vol = {}
    for id_ in T[0][1:]:
        path = next((p for p in (os.path.join(work, 'pet', id_ + e) for e in ('.nii', '.nii.gz')) if os.path.exists(p)), None)
        if not path:
            try: path = fetch(work, f'pet/{id_}.nii', PET_URL + id_ + '.nii')
            except SystemExit: path = fetch(work, f'pet/{id_}.nii.gz', PET_URL + id_ + '.nii.gz')
        im = nib.load(path); d = np.nan_to_num(np.squeeze(im.get_fdata())); q = np.linalg.inv(im.affine)
        for r, P in W.items():
            ix = np.rint(P @ q[:3, :3].T + q[:3, 3]).astype(int); ok = ((ix >= 0) & (ix < d.shape)).all(1)
            s = np.zeros(len(P)); s[ok] = d[tuple(ix[ok].T)]; vol[r, id_] = (s[s != 0].mean() if (s != 0).any() else None, (s != 0).mean())
    out = []
    for tab, j, dec in ((T, 0, 4), (C, 1, 3)):
        new = [tab[0]]
        for row in tab[1:]:
            v = [vol.get((row[0], id_), (None, None))[j] for id_ in tab[0][1:]]
            new.append([row[0]] + [old if x is None else str(round(float(x), dec)) for x, old in zip(v, row[1:])])
        out.append(new)
    return out


def fmri(work, lab, A, names):
    raw = lambda f: fetch(work, NS + f, NS_URL + NS + f)
    rd = lambda f: list(csv.DictReader(gzip.open(raw(f), 'rt', encoding='utf-8'), delimiter='\t'))
    T = table('fmri_functions.csv'); info = json.load(open(os.path.join(REL, 'fmri_term_info.json'), encoding='utf-8')); info = info.get('terms', info)
    meta = rd('metadata.tsv.gz'); row = {m['id']: n for n, m in enumerate(meta)}; co = rd('coordinates.tsv.gz')
    F = sp.load_npz(raw('vocab-terms_source-abstract_type-tfidf_features.npz')).tocsc(); voc = [l.strip() for l in open(raw('vocab-terms_vocabulary.txt'), encoding='utf-8')]
    lo = np.array([-90, -126, -72]); x = np.array([[float(c[k]) for k in 'xyz'] for c in co]); x = np.round((x - lo) / 2); st = np.array([row[c['id']] for c in co])
    ok = ((x >= 0) & (x < [91, 109, 91])).all(1); x, st = x[ok] * 2 + lo, st[ok]                       # peaks reported outside the volume are dropped
    on = np.array([np.asarray((F[:, voc.index(info[t]['neurosynth_term'])] > .001).todense()).ravel() for t in T[0][1:]])
    for t, m in zip(T[0][1:], on): assert m.sum() == info[t]['n_studies'], t
    s = np.round((lo - A[:3, 3]) / A[0, 0]).astype(int); g = lab[s[0]::4, s[1]::4, s[2]::4]        # the 0.5 mm atlas at every 2 mm grid point
    n1, n0 = on.sum(1), (~on).sum(1); N = n1 + n0; new = [T[0]]
    for r in T[1:]:
        P = np.argwhere(g == names.index(r[0]) + 1) * 2 + lo
        if not len(P): new.append(r); continue
        hit = np.zeros(len(meta), bool); hit[st[cKDTree(P).query(x)[0] <= TOL + 1e-6]] = True
        a, b = (on & hit).sum(1).astype(float), (~on & hit).sum(1); t = a + b
        z = np.sqrt(N * (a * (n0 - b) - b * (n1 - a)) ** 2 / (n1 * n0 * t * (N - t))) * np.sign(a / n1 - b / n0)
        new.append([r[0]] + [str(round(float(v), 4)) for v in z])
    return new


def geometry(lab, A, names):
    d = json.load(open(os.path.join(REL, 'region_distances.json'), encoding='utf-8')); f = json.load(open(os.path.join(REL, 'region_resolution_flags.json'), encoding='utf-8'))
    R = d['regions']; n = len(R); D = np.zeros((n, n)); D[np.triu_indices(n, 1)] = d['upper']; cen = {}
    for k in np.unique(lab):
        if k and names[k - 1] in R: cen[names[k - 1]] = np.argwhere(lab == k).mean(0) @ A[:3, :3].T + A[:3, 3]
    return d, f, D, cen


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('allen'); ap.add_argument('work'); ap.add_argument('--check', action='store_true'); a = ap.parse_args()
    names = json.load(open(os.path.join(REL, 'metadata.json'), encoding='utf-8'))['region_names']
    import nibabel as nib
    im, lab = masks(a.allen, names); A = im.affine; old = np.asarray(im.dataobj)
    changed = [n for n in ADD if ((old == names.index(n) + 1) != (lab == names.index(n) + 1)).any()] or list(ADD)
    P, C = pet(a.work, lab, A, names); F = fmri(a.work, lab, A, names)
    for f, new in (('receptors/pet_receptor_by_course_region.csv', P), ('receptors/pet_tracer_coverage.csv', C), ('fmri_functions.csv', F)):
        was = table(f); moved = {}
        for r, q in zip(was[1:], new[1:]):
            m = max([abs(float(x) - float(y)) for x, y in zip(r[1:], q[1:]) if x not in ('', None) and y != ''] or [0])
            if m > 1.01e-3: moved[r[0]] = round(m, 3)
            elif r[0] not in changed: q[1:] = r[1:]                                    # keep the published digits
        print(f, 'largest change by region:', moved or 'none')
        if not a.check: save(f, new)
    # Centroids and volumes: the entries of the regions whose masks changed
    d, f, D, cen = geometry(lab, A, names); R = d['regions']; worst = 0; _, _, _, cold = geometry(old, A, names)
    traced = {r: None for r in R if r not in cen}
    for i, r in enumerate(R):
        for j in range(i + 1, len(R)):
            s = R[j]
            if (r in changed or s in changed) and r in cen and s in cen:
                v = float(np.linalg.norm(cen[r] - cen[s])); worst = max(worst, abs(v - D[i, j])); D[i, j] = round(v, 1)
    # a region without a mask has no centroid here: find it from its distances to the unchanged regions, then measure again
    from scipy.optimize import least_squares
    for r in traced:
        i = R.index(r); keep = [s for s in cen if s not in changed]; dd = [D[min(i, R.index(s)), max(i, R.index(s))] for s in keep]; X = np.array([cen[s] for s in keep])
        # bilateral centroids lie near x = 0, so a sample-based centroid is fitted with its own x
        fit = min((least_squares(lambda p: np.linalg.norm(X - p, axis=1) - dd, [x, *X.mean(0)[1:]]) for x in (-20, 0, 20)), key=lambda q: q.cost); assert np.abs(fit.fun).max() < .2, r
        for s in changed: k = R.index(s); D[min(i, k), max(i, k)] = round(float(np.linalg.norm(fit.x - cen[s])), 1)
    d['upper'] = [round(float(v), 1) for v in D[np.triu_indices(len(R), 1)]]
    print('centroids moved (mm):', {r: round(float(np.linalg.norm(cen[r] - cold[r])), 1) for r in changed}, 'largest distance change', round(worst, 1))
    for e in f['regions']:
        if e['region'] in changed:
            v = (lab == names.index(e['region']) + 1).sum() / 8; e['volume_mm3'] = float(round(v)); e['equivalent_radius_mm'] = round(float((3 * v / 4 / np.pi) ** (1 / 3)), 1)
            small = e['equivalent_radius_mm'] < TOL; e['why'] = [w for w in e['why'] if 'search tolerance' not in w]
            if small: e['why'].insert(0, f"smaller than the 10 mm search tolerance used to extract the fMRI and PET values (a sphere of this region's volume has a radius of {e['equivalent_radius_mm']} mm), so part of the value can come from neighboring tissue")
            e['flagged'] = bool(e['why']); print('  ', e['region'], e['volume_mm3'], e['equivalent_radius_mm'], 'flagged' if e['flagged'] else 'not flagged')
    f['built'] = time.strftime('%Y-%m-%d')
    if a.check: return
    with open(os.path.join(REL, 'region_distances.json'), 'w', newline='\n', encoding='utf-8') as fh: json.dump(d, fh, separators=(',', ':'), ensure_ascii=False)
    with open(os.path.join(REL, 'region_resolution_flags.json'), 'w', newline='\n', encoding='utf-8') as fh: json.dump(f, fh, indent=2, ensure_ascii=False)
    out = nib.Nifti1Image(lab, im.affine, im.header); tmp = os.path.join(REL, 'course_regions_62.nii'); nib.save(out, tmp)
    with open(tmp, 'rb') as r, open(tmp + '.gz', 'wb') as w, gzip.GzipFile('', 'wb', 9, w, mtime=0) as z: shutil.copyfileobj(r, z)
    os.remove(tmp)


if __name__ == '__main__':
    main()
