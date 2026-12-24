#!/usr/bin/env python3
"""Tables computed from the fMRI and PET region values. Run after build_spatial_nulls.py:

    python3 tools/build_fmri_derived.py

    rhythms/bridge_fmri_by_source.csv, rhythms/band_fmri_correlations.csv   the 50 terms against the five bands, over the
        independent iEEG source regions (rhythms/README.md); regions without an fMRI value are left out
    pilot-analyses/mrna_vs_pet_spearman.csv, pilot-analyses/pilot_tests_spatial_nulls.csv   1,000 spatially matched random maps
SPDX-License-Identifier: MIT
"""
import csv, json, os
import numpy as np
from scipy.stats import spearmanr
import build_spatial_nulls as N

REL = os.path.join(N.ROOT, 'data', 'release', 'v2027.2')
J = lambda f: json.load(open(os.path.join(REL, f), encoding='utf-8'))
rd = lambda f: list(csv.DictReader(open(os.path.join(REL, f), newline='', encoding='utf-8')))
CORTEX = {'frontal lobe', 'parietal lobe', 'temporal lobe', 'occipital lobe', 'insula', 'cingulate gyrus', 'parahippocampal gyrus'}   # as isCortex() in data.js


def save(f, rows, fields):
    with open(os.path.join(REL, f), 'w', newline='\n', encoding='utf-8') as fh:
        w = csv.DictWriter(fh, fields, lineterminator='\n'); w.writeheader(); w.writerows(rows)


def bridge():
    F = {r['Row']: r for r in rd('fmri_functions.csv')}; terms = [t for t in next(iter(F.values())) if t != 'Row']; src = rd('rhythms/bridge_source_regions.csv'); rows = []
    for s in src:
        rg = [r.strip() for r in s['course_regions'].split(';')]; assert all(r in F for r in rg), rg
        rows.append({'atlas_source_region': s['atlas_source_region'], **{t: (round(float(np.mean(v)), 4) if (v := [float(F[r][t]) for r in rg if F[r][t]]) else '') for t in terms}})
    save('rhythms/bridge_fmri_by_source.csv', rows, ['atlas_source_region'] + terms); neo = np.array([s['class'] == 'neocortex' for s in src]); out = []
    for b in ('delta', 'theta', 'alpha', 'beta', 'gamma'):
        x = np.array([float(s[b]) for s in src]); part = []
        for t in terms:
            y = np.array([np.nan if r[t] == '' else r[t] for r in rows], float); k = np.isfinite(y); rho, p = spearmanr(x[k], y[k])
            part.append({'band': b, 'term': t, 'rho': round(float(rho), 3), 'p': float(p), 'rho_neocortex': round(float(spearmanr(x[k & neo], y[k & neo])[0]), 3), 'n': int(k.sum())})
        p = np.array([r['p'] for r in part]); o = np.argsort(p)[::-1]; q = np.empty(len(p)); q[o] = np.minimum.accumulate(p[o] * len(p) / np.arange(len(p), 0, -1))
        for r, v in zip(part, q): r['p'], r['q'] = float('%.3g' % r['p']), float('%.3g' % v)
        out += part
    save('rhythms/band_fmri_correlations.csv', out, ['band', 'term', 'rho', 'p', 'q', 'rho_neocortex', 'n']); print('bridge:', len(rows), 'source regions; n =', sorted({r['n'] for r in out}))


def pilots():
    idx = J('datasets.json'); R = idx['regions']; n = len(R); D = np.zeros((n, n)); D[np.triu_indices(n, 1)] = J('region_distances.json')['upper']; D += D.T
    ctx = np.array([idx['groups'][r].lower() in CORTEX for r in R]); every = np.ones(n, bool)
    M = {d: {k: np.array([np.nan if x is None else x for x in v], float) for k, v in J(f'json/{d}.json')['maps'].items()} for d in ('genes', 'receptors', 'functions')}

    def one(ds, name, gene, keep):
        v = M[ds][name].copy(); v[~keep] = np.nan; r = N.test(({'receptors': 'pet', 'functions': 'fmri'}[ds], name, v, [M['genes'][gene]], [gene], D, []))[0]
        return {'rho': r[5], 'p': r[6], 's': r[7], 'n': r[3]}
    rows = rd('pilot-analyses/mrna_vs_pet_spearman.csv')
    for r in rows:
        a, c = one('receptors', r['map'], r['gene'], every), one('receptors', r['map'], r['gene'], ctx)
        r.update(rho_all=a['rho'], p_all_independent=a['p'], p_all_spatial=a['s'], n_all=a['n'], rho_neocortex=c['rho'], p_ctx_independent=c['p'], p_ctx_spatial=c['s'], n_ctx=c['n'], holds_up='yes' if a['s'] < .05 and c['s'] < .05 else 'no')
        print(r['receptor'], r['gene'], a['rho'], a['s'], c['rho'], c['s'], r['holds_up'])
    save('pilot-analyses/mrna_vs_pet_spearman.csv', rows, list(rows[0]))
    rows = rd('pilot-analyses/pilot_tests_spatial_nulls.csv')
    for r in rows:
        t = r['test']
        for key, args in {'PVALB mRNA vs "vision"': ('functions', 'vision', 'PVALB', ctx), 'OXTR mRNA vs "social"': ('functions', 'social', 'OXTR', ctx), 'DRD2 mRNA vs "reward"': ('functions', 'reward', 'DRD2', every),
                          'HTR2A mRNA vs': ('receptors', '5HT2a_cimbi_hc29_beliveau', 'HTR2A', every), 'OPRM1 mRNA vs': ('receptors', 'MU_carfentanil_hc204_kantonen', 'OPRM1', every)}.items():
            if t.startswith(key): v = one(*args); r.update(rho=v['rho'], p_independent=v['p'], p_spatial=v['s'], n=v['n'])
        print(r)
    save('pilot-analyses/pilot_tests_spatial_nulls.csv', rows, list(rows[0]))


if __name__ == '__main__':
    bridge(); pilots()
