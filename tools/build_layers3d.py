#!/usr/bin/env python3
"""The other course datasets in the 3D viewer, each at the best coordinates it has. Run after build_brain3d.py:

    python3 tools/build_layers3d.py "../Resources/Aligned Brains" "../Reports/Solutions/Allen 3D Atlas" <work folder>

The work folder holds the downloads (about 2 GB, fetched when missing) and can be deleted afterwards.
Output, in data/brain-3d/: layers.json and

    pet/<map>.vol.gz        18 PET maps as published, voxel by voxel (Hansen et al., 2022), at 3 mm (PET resolves about 5 mm)
    fmri/<term>.vol.gz      the 20 release terms that had no voxel map: association maps computed here from the reported
                            coordinates in Neurosynth v7, as Neurosynth does (6 mm spheres, two-way chi-square, FDR 0.01)
    fmri/<term>.low.vol.gz  the values below 0 of all 51 maps, computed the same way (the downloads hold only values above 0)
    genes/samples.gz        where each of the 3,702 Allen tissue samples was taken (MNI, corrected coordinates of alleninf)
    genes/<n>.gz            z of the 150 course genes in every sample, ten genes a file, by the release's own method
    atlas.vol.gz            which course region each 1 mm voxel belongs to, both hemispheres
    surface.gz              the course region under each vertex of the brain surface
    deep.mesh.gz, cortex.mesh.gz   the course regions as solids

Region atlas: the release's course_regions_62.nii.gz (Allen Human Reference Atlas - 3D, 2020; ICBM 2009b symmetric),
with the cerebellar nuclei, which the release cannot separate and leaves out, added from the original annotation,
warped onto the base brain with the ICBM 2009a symmetric T1 that ships with nilearn. Regions the atlas does not
separate (retrosplenial and subcallosal cingulate, parolfactory gyri) use the traced masks of
"Aligned Brains", mirrored to the right. Three regions have no outline in either and are not drawn: paraterminal gyrus,
substantia innominata and superior rostral gyrus.

Needs nilearn as well as build_head3d.py's packages.
SPDX-License-Identifier: MIT
"""
import csv, gzip, io, json, os, shutil, sys, urllib.request, zipfile
import numpy as np
import scipy.sparse as sp
from scipy import ndimage as ndi
from scipy.stats import chi2
from scipy.spatial import cKDTree
import build_brain3d as B
import build_head3d as H

REL = os.path.join(B.ROOT, 'data', 'release', 'v2027.3')
OUT = B.OUT
S2 = (79, 95, 79)
load = lambda *p: json.load(open(os.path.join(*p), encoding='utf-8'))
DONORS = {'9861': 178238387, '10021': 178238373, '12876': 178238359, '14380': 178238316, '15496': 178238266, '15697': 178236545}
NS = 'data-neurosynth_version-7_'
PET = {  # id in the release: (name, what it binds, tracer, people, study)
    '5HT1a_way_hc36_savli': ('5-HT1A', 'Serotonin receptor', 'WAY-100635', 36, 'Savli'), '5HT1b_p943_hc65_gallezot': ('5-HT1B', 'Serotonin receptor', 'P943', 65, 'Gallezot'),
    '5HT2a_cimbi_hc29_beliveau': ('5-HT2A', 'Serotonin receptor', 'Cimbi-36', 29, 'Beliveau'), '5HT4_sb20_hc59_beliveau': ('5-HT4', 'Serotonin receptor', 'SB207145', 59, 'Beliveau'),
    '5HT6_gsk_hc30_radhakrishnan': ('5-HT6', 'Serotonin receptor', 'GSK215083', 30, 'Radhakrishnan'), '5HTT_dasb_hc100_beliveau': ('5-HTT', 'Serotonin transporter', 'DASB', 100, 'Beliveau'),
    'D1_SCH23390_hc13_kaller': ('D1', 'Dopamine receptor', 'SCH23390', 13, 'Kaller'), 'D2_flb457_hc55_sandiego': ('D2', 'Dopamine receptor', 'FLB 457', 55, 'Sandiego'),
    'DAT_fpcit_hc174_dukart_spect': ('DAT', 'Dopamine transporter', 'FP-CIT (SPECT)', 174, 'Dukart'), 'A4B2_flubatine_hc30_hillmer': ('α4β2', 'Nicotinic acetylcholine receptor', 'Flubatine', 30, 'Hillmer'),
    'M1_lsn_hc24_naganawa': ('M1', 'Muscarinic acetylcholine receptor', 'LSN3172176', 24, 'Naganawa'), 'VAChT_feobv_hc18_aghourian_sum': ('VAChT', 'Acetylcholine transporter', 'FEOBV', 18, 'Aghourian'),
    'GABAa-bz_flumazenil_hc16_norgaard': ('GABA-A', 'GABA receptor', 'Flumazenil', 16, 'Nørgaard'), 'NMDA_ge179_hc29_galovic': ('NMDA', 'Glutamate receptor', 'GE-179', 29, 'Galovic'),
    'mGluR5_abp_hc73_smart': ('mGluR5', 'Glutamate receptor', 'ABP688', 73, 'Smart'), 'CB1_omar_hc77_normandin': ('CB1', 'Cannabinoid receptor', 'OMAR', 77, 'Normandin'),
    'MU_carfentanil_hc204_kantonen': ('MOR', 'Opioid receptor (mu)', 'Carfentanil', 204, 'Kantonen'), 'H3_cban_hc8_gallezot': ('H3', 'Histamine receptor', 'GSK189254', 8, 'Gallezot')}
DEEP = ['amygdala', 'basal part of pons', 'caudate', 'cerebellar nuclei', 'claustrum', 'epithalamus', 'globus pallidus', 'hippocampus', 'hypothalamus', 'mesencephalon',
        'myelencephalon', 'nucleus accumbens', 'pontine tegmentum', 'putamen', 'red nucleus', 'septal nuclei', 'substantia nigra', 'subthalamic nucleus', 'thalamus']
WHOLE = {'cerebellar nuclei': 'CbDN'}
TRACED = {'cingulate gyrus retrosplenial part': ['cingulate gyrus retrosplenial part'],
          'subcallosal cingulate gyrus': ['subcallosal cingulate gyrus'], 'parolfactory gyri': ['parolfactory gyri']}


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


def put(name, data):
    return B.write_gz(os.path.join(OUT, name), data)


def atlas(src, allen, work, base, regions60, names62):
    """Course regions on the viewer's 1 mm grid, 1 to 60 in datasets.json order (0 = none)."""
    import nibabel as nib, nilearn
    keep = os.path.join(work, 'warp_2009a_sym.npz')
    if not os.path.exists(keep):
        folder = os.path.dirname(nilearn.__file__) + '/datasets/data/mni_icbm152_%s_tal_nlin_sym_09a_converted.nii.gz'
        t = nib.load(folder % 't1'); g = nib.load(folder % 'gm').get_fdata() + nib.load(folder % 'wm').get_fdata()
        brain = ndi.binary_fill_holes(ndi.binary_dilation(g > .2 * g.max(), iterations=2))
        nib.save(nib.Nifti1Image(t.get_fdata().astype('f4'), t.affine), os.path.join(work, H.ATLAS + '.nii'))
        nib.save(nib.Nifti1Image(brain.astype('f4'), t.affine), os.path.join(work, H.ATLAS + '_mask.nii'))
        H.register(work, base, B.LO + [0, 0, B.BELOW]); os.replace(os.path.join(work, 'warp_to_base.npz'), keep)
    W = H.unpack(np.load(keep)['shift']); o = (B.LO - H.HLO).astype(int); box = tuple(slice(o[k], o[k] + B.FULL[k]) for k in range(3))
    W = W[(slice(None),) + box]
    lab = nib.load(os.path.join(REL, 'course_regions_62.nii.gz')); q = np.linalg.inv(lab.affine); raw = np.asarray(lab.dataobj)
    code = ndi.map_coordinates(raw, [W[k] * q[k, k] + q[k, 3] for k in range(3)], order=0, mode='constant')
    to60 = np.zeros(256, 'u1')
    for i, n in enumerate(names62): to60[i + 1] = regions60.index(n) + 1 if n in regions60 else regions60.index('cerebellar nuclei') + 1
    out = to60[code]
    onto = list(csv.DictReader(open(os.path.join(allen, 'ATLAS_voxel_count_ontology.csv'), encoding='utf-8-sig')))
    ann = nib.load(os.path.join(allen, 'annotation_full.nii.gz')); assert ann.shape == lab.shape
    full = ndi.map_coordinates(np.asarray(ann.dataobj).astype('i4'), [W[k] * q[k, k] + q[k, 3] for k in range(3)], order=0, mode='constant')
    for name, ac in WHOLE.items():
        top = next(r['id'] for r in onto if r['acronym'] == ac); n = regions60.index(name) + 1; m = (out == 0) & np.isin(full, [int(r['id']) for r in onto if f'/{top}/' in r['structure_id_path']])
        print(f'  {name}: {np.sum(out == n)/1000:.1f} cm3 in the release mask, {np.sum((out == n) | m)/1000:.1f} complete'); out[m] = n
    for name, files in TRACED.items():
        m = np.any([B.base_grid(os.path.join(src, 'Brain areas', f + '.nrrd')) > 0 for f in files], axis=0)
        m[78:] = False; out[m | m[::-1]] = regions60.index(name) + 1
    shift = np.linalg.norm(W - np.stack(np.meshgrid(*[np.arange(n) + l for n, l in zip(B.FULL, B.LO)], indexing='ij')), axis=0)[out > 0]
    print(f'course atlas: {len(np.unique(out)) - 1} of 60 regions; the warp moves it {np.median(shift):.1f} mm (median), {np.percentile(shift, 95):.1f} mm (95%)')
    return out


def neurosynth(work, terms, mask):
    rd = lambda f: list(csv.DictReader(gzip.open(fetch(work, NS + f, 'https://raw.githubusercontent.com/neurosynth/neurosynth-data/HEAD/' + NS + f), 'rt', encoding='utf-8'), delimiter='\t'))
    raw = lambda f: fetch(work, NS + f, 'https://raw.githubusercontent.com/neurosynth/neurosynth-data/HEAD/' + NS + f)
    meta = rd('metadata.tsv.gz'); row = {m['id']: n for n, m in enumerate(meta)}; co = rd('coordinates.tsv.gz')
    F = sp.load_npz(raw('vocab-terms_source-abstract_type-tfidf_features.npz')).tocsc(); voc = open(raw('vocab-terms_vocabulary.txt'), encoding='utf-8').read().split('\n')
    x = np.array([[float(c[k]) for k in 'xyz'] for c in co]); st = np.array([row[c['id']] for c in co]); tal = np.array([meta[r]['space'] == 'TAL' for r in st])
    M = np.array([[.9254, .0024, -.0118, -1.0207], [-.0048, .9316, -.0871, -1.7667], [.0152, .0883, .8924, 4.0926], [0, 0, 0, 1]])   # MNI to Talairach (Lancaster et al., 2007)
    x[tal] = (np.c_[x[tal], np.ones(tal.sum())] @ np.linalg.inv(M).T)[:, :3]
    at = np.round((x - B.LO) / 2).astype(int); idx = np.full(S2, -1); idx[mask] = np.arange(mask.sum()); R, C = [], []
    for o in np.argwhere(np.sum(np.stack(np.meshgrid(*[np.arange(-3, 4)] * 3, indexing='ij')) ** 2, 0) <= 9) - 3:
        q = at + o; k = ((q >= 0) & (q < S2)).all(1); v = idx[tuple(q[k].T)]; R.append(st[k][v >= 0]); C.append(v[v >= 0])
    R, C = np.concatenate(R), np.concatenate(C); A = sp.csr_matrix((np.ones(len(R), 'f4'), (R, C)), (len(meta), mask.sum())); A.data[:] = 1
    for term in terms:
        on = np.asarray((F[:, voc.index(term)] > .001).todense()).ravel(); n1, n0 = on.sum(), (~on).sum(); N = n1 + n0
        a, b = (np.asarray(A[k].sum(0)).ravel().astype('f8') for k in (on, ~on)); t = a + b
        with np.errstate(all='ignore'): c2 = np.nan_to_num(N * (a * (n0 - b) - b * (n1 - a)) ** 2 / (n1 * n0 * t * (N - t)))
        p = chi2.sf(c2, 1); s = np.sort(p); k = np.flatnonzero(s <= .01 * np.arange(1, len(p) + 1) / len(p)); z = np.sqrt(c2) * np.where(a / n1 > b / n0, 1, -1)      # below 0: reported less often than in other studies
        z[p > (s[k[-1]] if len(k) else -1)] = 0
        v = np.zeros(S2, 'f4'); v[mask] = z; yield term, v, int(n1)


def low(J, key, z):
    """The part of a map below 0, as fmri/<term>.low.vol.gz: 0-255 = 0 to its most negative z, which goes into layers.json."""
    m = float(-z.min())
    if (z < 0).sum() < 5: return 0                          # none, or a speck too small to see
    J['fmriLow'][key] = -round(m, 2)
    return put(f'fmri/{key}.low.vol.gz', np.round(np.maximum(-z, 0) / m * 255).astype('u1').transpose(2, 1, 0).tobytes())


def genes(work):
    info = load(REL, 'metadata.json')['gene_info']; names = list(info)
    xyz = {r['well_id']: [float(r['corrected_mni_' + k]) for k in 'xyz'] for r in csv.DictReader(open(fetch(work, 'mni.csv',
           'https://raw.githubusercontent.com/chrisgorgo/alleninf/master/alleninf/data/corrected_mni_coordinates.csv')))}
    X, Z = [], []
    for d, n in DONORS.items():
        z = zipfile.ZipFile(fetch(work, f'aba/{d}.zip', f'https://human.brain-map.org/api/v2/well_known_file_download/{n}')); op = lambda f: io.TextIOWrapper(z.open(f), 'utf-8')
        S = list(csv.DictReader(op('SampleAnnot.csv'))); probe = {r['probe_name']: r['probe_id'] for r in csv.DictReader(op('Probes.csv'))}
        want = {probe[info[g]['probe']]: i for i, g in enumerate(names)}; E = np.full((len(names), len(S)), np.nan)
        for l in op('MicroarrayExpression.csv'):
            k = l[:l.index(',')].strip('"')
            if k in want: E[want[k]] = np.array(l.rstrip().split(',')[1:], 'f8')
        slab = np.array([s['slab_type'] for s in S])
        for c in set(slab): m = slab == c; E[:, m] = (E[:, m] - E[:, m].mean(1, keepdims=True)) / E[:, m].std(1, keepdims=True)
        X += [xyz[s['well_id']] for s in S]; Z.append(E)
    return names, np.array(X), np.concatenate(Z, 1)


def main(src, allen, work):
    import nibabel as nib
    sets = load(REL, 'datasets.json'); R60 = sets['regions']; names62 = load(REL, 'metadata.json')['region_names']
    base = B.base_grid(os.path.join(src, 'MNI-152 Standard Brain.nrrd')); total = 0; J = {'regions': [], 'pet': [], 'fmri': []}
    index = load(OUT, 'index.json'); full = np.cumsum(np.frombuffer(gzip.open(os.path.join(OUT, 'anatomy.vol.gz')).read(), 'u1').reshape(B.FULL[::-1]), axis=2, dtype='u1').transpose(2, 1, 0)
    head = ndi.binary_fill_holes(full > 0)                      # the viewer's whole brain, brainstem included

    lab = atlas(src, allen, work, base[:, :, B.BELOW:], R60, names62); lab[~ndi.binary_dilation(head)] = 0
    size = put('atlas.vol.gz', lab.transpose(2, 1, 0).tobytes()); total += size; print(f'atlas {size/1024:.0f} KB')
    v, f = decode_brain(index)
    pts = np.argwhere((lab > 0) & ~np.isin(lab, [R60.index(r) + 1 for r in DEEP if r not in ('myelencephalon', 'pontine tegmentum', 'basal part of pons', 'mesencephalon')]))
    d, i = cKDTree(pts + B.LO).query(v); ids = np.where(d <= 7, lab[tuple(pts[i].T)], 0).astype('u1')
    size = put('surface.gz', ids.tobytes()); total += size; print(f'surface: {np.mean(ids > 0):.0%} of the brain surface has a region, {size/1024:.0f} KB')
    blobs = {'deep': [], 'cortex': []}; at = {'deep': 0, 'cortex': 0}
    for n, name in enumerate(R60):
        m = lab == n + 1; r = {'name': name, 'parts': []}
        if m.any():
            r['file'] = 'deep' if name in DEEP else 'cortex'
            for side in (slice(None, 78), slice(78, None)):
                h = np.zeros_like(m); h[side] = m[side]; vol = h.sum()
                if vol < 12: continue
                c = np.argwhere(h).mean(0) + B.LO; small = vol < 1500
                if r['file'] == 'deep': mv, mf = B.surface(ndi.gaussian_filter(h.astype('f4'), .6 if small else .9), .4 if small else .45, int(np.clip(vol / 14, 260, 1700)))
                else: mv, mf = B.surface(ndi.gaussian_filter(h.astype('f4'), 1.2)[::2, ::2, ::2], .42, 1500); mv = (mv - B.LO) * 2 + B.LO   # thin sheets: a 2 mm grid is enough
                blob, nv, nf = B.pack_mesh(mv, mf); blobs[r['file']].append(blob)
                r['parts'].append({'at': at[r['file']], 'v': nv, 't': nf, 'c': np.round(c).astype(int).tolist(), 'mm3': int(vol)}); at[r['file']] += len(blob)
        J['regions'].append(r)
    for k in blobs: size = put(k + '.mesh.gz', b''.join(blobs[k])); total += size; print(f'{k} solids {size/1024:.0f} KB, {sum(p["t"] for r in J["regions"] if r.get("file") == k for p in r["parts"])} triangles')
    print('not drawn:', [r['name'] for r in J['regions'] if not r['parts']])

    # ---- PET, checked against the release's region means
    mask2 = head[::2, ::2, ::2]; size = put('mask.vol.gz', np.packbits(ndi.binary_dilation(mask2).transpose(2, 1, 0)).tobytes()); total += size
    g3 = np.stack(np.meshgrid(*[np.arange(n) * 3 + l for n, l in zip((54, 64, 54), B.LO)], indexing='ij')); in3 = ndi.map_coordinates(head.astype('f4'), [(g3[k] - B.LO[k]) for k in range(3)], order=1) > .3
    rel = load(REL, 'json', 'receptors.json')['maps']; psize = 0; fit = []
    for id_, (name, what, tracer, n, who) in PET.items():
        u = 'https://raw.githubusercontent.com/netneurolab/hansen_receptors/main/data/PET_nifti_images/' + id_
        path = next((p for p in (os.path.join(work, 'pet', id_ + e) for e in ('.nii', '.nii.gz')) if os.path.exists(p)), None)
        if not path:
            try: path = fetch(work, f'pet/{id_}.nii', u + '.nii')
            except SystemExit: path = fetch(work, f'pet/{id_}.nii.gz', u + '.nii.gz')
        im = nib.load(path); a = np.nan_to_num(np.squeeze(im.get_fdata())).astype('f4'); q = np.linalg.inv(im.affine)
        means = np.array([np.nan if r is None else r for r in rel[id_]], float); G = np.argwhere(lab > 0); val = ndi.map_coordinates(a, [(G[:, k] + B.LO[k]) * q[k, k] + q[k, 3] for k in range(3)], order=1)
        ok = val != 0; mine = np.array([val[ok & (lab[tuple(G.T)] == k + 1)].mean() if (ok & (lab[tuple(G.T)] == k + 1)).any() else np.nan for k in range(60)]); k = np.isfinite(mine) & np.isfinite(means); fit.append(np.corrcoef(mine[k], means[k])[0, 1])
        vox = abs(q[0, 0]); s = ndi.gaussian_filter(a, .9 * vox) if vox > .6 and a.shape[0] > 100 else a   # 1 mm files: average down to 3 mm
        w = ndi.gaussian_filter((a != 0).astype('f4'), .9 * vox) if s is not a else 1; s = np.where(w > .25, s / np.maximum(w, .25), 0) if s is not a else s
        p = np.clip(ndi.map_coordinates(s, [g3[k] * q[k, k] + q[k, 3] for k in range(3)], order=1), 0, None) * in3
        inside = p[in3 & (p > 0)]; top = float(np.percentile(inside, 99.8)); cover = float((p[in3] > 0).mean())
        b = np.round(np.clip(p / top, 0, 1) * 127).astype('u1')
        size = put(f'pet/{id_}.vol.gz', np.diff(b.transpose(2, 1, 0), axis=2, prepend=0).astype('u1').tobytes()); psize += size
        J['pet'].append({'id': id_, 'name': name, 'what': what, 'tracer': tracer, 'n': n, 'who': who, 'max': float('%.4g' % top), 'mid': float('%.3g' % np.percentile(inside, 70)), 'hi': float('%.3g' % np.percentile(inside, 98)), 'cover': round(cover, 2)})
    J['petGrid'] = [54, 64, 54]; total += psize
    print(f'PET: 18 maps, {psize/1024:.0f} KB; region means against the release r = {min(fit):.3f} to {max(fit):.3f}, median {np.median(fit):.3f}')

    # ---- the fMRI terms that had no voxel map
    info = load(REL, 'fmri_term_info.json'); have = {m['id'] for m in index['fmri']['maps']}; want = {t['neurosynth_term']: k for k, t in info.items() if k not in have}
    J['fmriLow'] = {}; every = {info.get(m['id'], {}).get('neurosynth_term', m['id']): m['id'] for m in index['fmri']['maps']}   # term: map, for the maps from neurosynth.org
    test = [m for m in index['fmri']['maps'] if m['id'] in ('memory', 'reward', 'face', 'pain', 'language', 'vision', 'movement')]; r = []
    labels2 = np.frombuffer(gzip.open(os.path.join(OUT, 'labels.vol.gz')).read(), 'u1').reshape(S2[::-1]).transpose(2, 1, 0); both = np.where(labels2 > 0, labels2, labels2[::-1])
    g = np.stack(np.meshgrid(*[np.arange(n) * 2 for n in S2], indexing='ij')); keep = ndi.binary_dilation(mask2); fs = 0
    for term, z, n in neurosynth(work, list(every) + list(want), keep):
        # The files from neurosynth.org hold only values above 0, so the values below 0 of every map come from here.
        fs += low(J, every.get(term) or want[term], z); z = np.maximum(z, 0)
        if term not in want:
            if every[term] not in [m['id'] for m in test]: continue
            old = np.frombuffer(gzip.open(os.path.join(OUT, 'fmri', every[term] + '.vol.gz')).read(), 'u1').reshape(S2[::-1]).transpose(2, 1, 0)
            r.append(np.corrcoef(old[keep].astype(float), z[keep])[0, 1]); continue
        key = want[term]; assert n == info[key]['n_studies'], (term, n); top = float(z.max()); peaks, left = [], z.copy()
        while len(peaks) < 6 and left.max() >= 3:
            p = np.unravel_index(left.argmax(), S2); d2 = ((g - np.array(p)[:, None, None, None] * 2) ** 2).sum(0); ball = (d2 <= (36 if both[p] else 100)) & (both > 0); near = {}
            for a, b in zip(both[ball], d2[ball]): near[int(a)] = min(near.get(int(a), 99), int(b))
            peaks.append([*(np.array(p) * 2 + B.LO).astype(int).tolist(), round(float(left[p]), 1), [a - 1 for a in sorted(near, key=near.get)[:3]]]); left[d2 < 256] = 0
        fs += put(f'fmri/{key}.vol.gz', np.round(z / top * 255).astype('u1').transpose(2, 1, 0).tobytes())
        J['fmri'].append({'id': key, 'name': term[0].upper() + term[1:], 'studies': n, 'max': round(top, 2), 'url': info[key]['url'], 'kept': 1, 'peaks': peaks})
    total += fs; print(f'fMRI: {len(J["fmri"])} more maps, {fs/1024:.0f} KB; the method against 7 maps from neurosynth.org: r = {min(r):.2f} to {max(r):.2f}')

    # ---- tissue samples
    names, X, Z = genes(work); rel = load(REL, 'json', 'genes.json')
    size = put('genes/samples.gz', np.round(X * 10).astype('<i2').T.tobytes())
    for k in range(0, 150, 10): size += put(f'genes/{k // 10}.gz', np.round(np.clip(Z[k:k + 10], -4, 4) * 31).astype('i1').tobytes())
    total += size; inside = ndi.map_coordinates(ndi.binary_dilation(head, iterations=2).astype('f4'), [X[:, k] - B.LO[k] for k in range(3)], order=0) > 0
    code = lab[tuple(np.clip(np.round(X - B.LO).astype(int), 0, np.array(B.FULL) - 1).T)]; r = []
    for i, n in enumerate(names):
        a = np.array([Z[i, code == k + 1].mean() if (code == k + 1).sum() > 9 else np.nan for k in range(60)]); b = np.array([np.nan if q is None else q for q in rel['maps'][n]], float); k = np.isfinite(a) & np.isfinite(b); r.append(np.corrcoef(a[k], b[k])[0, 1])
    J['genes'] = {'names': names, 'samples': len(X), 'scale': 31}
    print(f'genes: {len(X)} samples, {inside.mean():.1%} inside the brain, {size/1024:.0f} KB; samples averaged by where they fall in the atlas, against the release: median r = {np.median(r):.2f}')
    json.dump(J, open(os.path.join(OUT, 'layers.json'), 'w', encoding='utf-8', newline='\n'), separators=(',', ':'), ensure_ascii=False)
    print(f'added {(total + os.path.getsize(os.path.join(OUT, "layers.json")))/1e6:.2f} MB')


def decode_brain(index):
    b = np.frombuffer(gzip.open(os.path.join(OUT, 'brain.mesh.gz')).read(), 'u1'); nv, nf = index['brain']['vertices'], index['brain']['triangles']
    q = (b[:nv * 3].astype('u2') | (b[nv * 3:nv * 6].astype('u2') << 8)).astype('i2').reshape(3, nv)
    return np.cumsum(q.astype(int), 1).T / 64 + B.MESH_LO, nf


if __name__ == '__main__':
    if len(sys.argv) != 4: sys.exit(__doc__)
    main(*sys.argv[1:])
