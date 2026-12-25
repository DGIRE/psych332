#!/usr/bin/env python3
"""Every course gene against every fMRI, PET and disorder map, tested against spatially matched random maps.

    python3 tools/build_spatial_nulls.py [--release v2027.3] [--families fmri pet disorder] [--check]

Rewrites the rows of the chosen families in spatial-nulls/gene_map_null_tests.csv and the same values in
gene_map_null_tests.json; rows of other families are kept. --check writes nothing and compares with the file.

For each target map, 1,000 variogram-matched surrogates (BrainSMASH 0.11.0, Base with resample=True; Burt et al., 2020)
over the regions the map covers, after averaging regions that share one measurement (duplicate_regions.json).
p_spatial = (1 + number of surrogates with |rho| at least as large as observed) / 1001. The seed is fixed per map.
n_effective: Clifford-Dutilleul, from the correlograms of the two maps in 12 distance bins (as in assets/js/data.js).

This script replaces the one used for v2027.1, which was not kept in the repository. On v2027.1's own data it gives the
same correlations, and p-values that differ only by the random draw (see spatial-nulls/README.md).
SPDX-License-Identifier: MIT
"""
import argparse, csv, hashlib, json, os, warnings
from multiprocessing import Pool
import numpy as np
from scipy.stats import rankdata, spearmanr
warnings.filterwarnings('ignore'); np.row_stack = np.vstack      # brainsmash 0.11 on NumPy 2
from brainsmash.mapgen.base import Base

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAMILY = {'fmri': 'functions', 'pet': 'receptors', 'disorder': 'disorders'}
S, NB = 1000, 12


def correlogram(v, D):
    n = len(v); iu = np.triu_indices(n, 1); d = D[iu]; s = np.sort(d)
    e = np.array([s[min(len(s) - 1, int(np.floor(b * (len(s) - 1) / NB + .5)))] for b in range(NB + 1)]); e[-1] += 1e-9
    r = rankdata(v); z = (r - r.mean()) / (r.std() or 1); zz = (z[:, None] * z)[iu]; c = np.zeros(NB); m = np.zeros(NB)
    for b in range(NB):
        k = (d >= e[b]) & (d < e[b + 1]); m[b] = k.sum(); c[b] = np.clip(zz[k].mean(), -.99, .99) if k.sum() >= 3 else 0
    return c, m


def test(job):
    fam, name, v, G, genes, D, dup = job
    ok = ~np.isnan(v); seen = set(); units = []
    for g in dup:
        g = [i for i in g if ok[i]]
        if g: units.append(g); seen.update(g)
    units = sorted(units + [[i] for i in np.where(ok)[0] if i not in seen], key=lambda g: g[0]); k = len(units)
    Du = np.zeros((k, k))
    for i in range(k):
        for j in range(i + 1, k): Du[i, j] = Du[j, i] = D[np.ix_(units[i], units[j])].mean()
    mean = lambda x: np.array([x[u].mean() for u in units])
    y = mean(v); surr = Base(y, Du, resample=True, seed=int(hashlib.md5(f'{fam}|{name}|nulls'.encode()).hexdigest()[:8], 16))(n=S)
    R = np.array([rankdata(s) for s in surr]); R = (R - R.mean(1, keepdims=True)) / R.std(1, keepdims=True); cy, m = correlogram(y, Du); out = []
    for g, x in zip(genes, G):
        x = mean(x); rho, p = spearmanr(x, y); q = rankdata(x); q = (q - q.mean()) / q.std(); null = np.abs(R @ q / k); cx, _ = correlogram(x, Du)
        tr = k + 2 * np.sum(m * cx * cy); ne = max(2, min(k, 1 + k * k / tr)) if tr > 0 else k
        out.append([g, fam, name, k, round(float(ne), 2), round(float(rho), 4), float('%.3g' % p), float('%.3g' % ((1 + np.sum(null >= abs(rho) - 1e-12)) / (S + 1)))])
    return out


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--release', default='v2027.3'); ap.add_argument('--families', nargs='*', default=['fmri', 'pet']); ap.add_argument('--check', action='store_true'); a = ap.parse_args()
    rel = a.release if os.path.isdir(a.release) else os.path.join(ROOT, 'data', 'release', a.release); J = lambda *f: json.load(open(os.path.join(rel, *f), encoding='utf-8'))
    d = J('region_distances.json'); n = len(d['regions']); D = np.zeros((n, n)); D[np.triu_indices(n, 1)] = d['upper']; D += D.T; dup = J('duplicate_regions.json')['groups']
    M = lambda ds: {k: np.array([np.nan if x is None else x for x in v], float) for k, v in J('json', ds + '.json')['maps'].items()}
    assert J('json', 'genes.json')['regions'] == d['regions']
    G = M('genes'); jobs = [(f, t, v, list(G.values()), list(G), D, dup.get(FAMILY[f], [])) for f in a.families for t, v in M(FAMILY[f]).items()]
    with Pool() as pool: new = {(r[0], r[1], r[2]): r for rows in pool.imap_unordered(test, jobs) for r in rows}
    path = os.path.join(rel, 'spatial-nulls', 'gene_map_null_tests.csv'); rows = list(csv.reader(open(path, newline='', encoding='utf-8')))
    for f in a.families:
        old = [r for r in rows[1:] if r[1] == f and (r[0], f, r[2]) in new]; q = [new[r[0], f, r[2]] for r in old]; c = lambda j: (np.array([float(r[j]) for r in old]), np.array([float(r[j]) for r in q]))
        (ro, rn), (po, pn), (eo, en), (ko, kn) = c(5), c(7), c(4), c(3)
        print(f'{f}: {len(old)} rows, regions {set(ko)} / {set(kn)}; rho largest change {abs(ro - rn).max():.4f}; n_effective median change {np.median(abs(eo - en)):.2f}; '
              f'p_spatial median change {np.median(abs(po - pn)):.4f}, largest {abs(po - pn).max():.3f}; same side of 0.05: {np.mean((po < .05) == (pn < .05)):.1%}; significant {np.mean(po < .05):.1%} -> {np.mean(pn < .05):.1%}')
    if a.check: return
    rows = [rows[0]] + [new.get((r[0], r[1], r[2]), r) for r in rows[1:]]
    with open(path, 'w', newline='\n', encoding='utf-8') as fh: csv.writer(fh, lineterminator='\n').writerows(rows)
    js = J('spatial-nulls', 'gene_map_null_tests.json')
    for r in new.values(): js['lookup'][r[0]][r[1]][r[2]] = [r[5], r[6], r[7], r[3], r[4]]
    with open(path[:-3] + 'json', 'w', newline='\n', encoding='utf-8') as fh: json.dump(js, fh, separators=(',', ':'), ensure_ascii=False)
    print(f'{len(new)} rows written')


if __name__ == '__main__':
    main()
