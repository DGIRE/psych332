#!/usr/bin/env python3
"""Gene repository and everything computed from it, from the raw Allen microarray data.

    python3 tools/build_gene_repository.py --raw <folder>            # write the files
    python3 tools/build_gene_repository.py --raw <folder> --check    # compare only, write nothing

<folder> holds the six donors' downloads from https://human.brain-map.org/static/download, each unzipped into a folder
named by its donor number (9861, 10021, 12876, 14380, 15496, 15697). About 4 GB, so they are not in this repository.

One probe per gene, chosen once and used in every table (gene_expression.csv, gene_structure_anchors.csv and
gene-repository/): the probe with the highest differential stability among those detected in at least 50% of samples
(among all probes if none is). Stability is computed on z-scores taken over ALL of a donor's samples. These are the
probes, stabilities and detection rates listed in metadata.json and gene-repository/index.json. The values themselves
are z-scores within the tissue-slab class. Do not choose the probes again on the within-class z-scores: that is what
made the repository of v2027.1 and v2027.2 disagree with gene_expression.csv in 23 course genes.

Writes gene-repository/genes_*.json; in pharmacology/ the drug, drug-class and affinity-weighted maps and the
selectivity index; in rhythms/ bridge_genes_by_source, band_gene_correlations, band_genome_rho and band_top_genes.
Then run build_data.py, build_surrogates.py --only drugs drug-classes antipsychotics (for --set all, cortex and sub,
each also with --assemble) and build_data.py again.
SPDX-License-Identifier: MIT
"""
import argparse, csv, glob, io, json, os
from itertools import combinations
import numpy as np
from scipy.stats import rankdata, spearmanr

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REL = os.path.join(ROOT, 'data', 'release', 'v2027.3')
DONORS = ('9861', '10021', '12876', '14380', '15496', '15697')
BANDS = ('delta', 'theta', 'alpha', 'beta', 'gamma')
CORTEX = {'frontal lobe', 'parietal lobe', 'temporal lobe', 'occipital lobe', 'insula', 'cingulate gyrus', 'parahippocampal gyrus'}   # as isCortex() in data.js
P = lambda f: os.path.join(REL, *f.split('/'))
rd = lambda f: list(csv.reader(open(P(f), newline='', encoding='utf-8')))
dicts = lambda f: list(csv.DictReader(open(P(f), newline='', encoding='utf-8')))
J = lambda f: json.load(open(P(f), encoding='utf-8'))
num = lambda x, n: repr(round(float(x), n))
keep = lambda x, old: old if abs(float(x) - float(old)) < 1.01e-4 else num(x, 4)   # a last-digit rounding difference is not a change
WRITE = True


def save(f, text):
    old = open(P(f), encoding='utf-8', newline='').read()
    print(f'{f}: {"unchanged" if old == text else "changed"}')
    if WRITE and old != text:
        with open(P(f), 'w', newline='\n', encoding='utf-8') as fh:
            fh.write(text)


def table(f, rows):
    s = io.StringIO()
    csv.writer(s, lineterminator='\n').writerows(rows)
    save(f, s.getvalue())


def raw(folder):
    """Region values of every probe: per donor with z over all samples, and averaged with z within class; detection rates."""
    import pandas as pd
    meta = J('metadata.json')['region_metadata']
    lingual = [m['Name'] for m in meta].index('lingual gyrus')
    with open(os.path.join(folder, DONORS[0], 'Ontology.csv'), encoding='utf-8') as fh:
        path = {r['id']: r['structure_id_path'].strip('/').split('/') for r in csv.DictReader(fh)}
    ids = {}
    for r in dicts('brain_df.csv'):
        ids.setdefault(str(int(float(r['Brain Map ID-1']))), set()).add(str(int(float(r['strct_id_1']))))
    listed = [set().union(*[ids.get(i.strip(), set()) for i in m['Brain Map ID-1'].split(',')]) for m in meta]
    fixed = [w - {'4269'} if j == lingual else w for j, w in enumerate(listed)]   # long insular gyri, LIG, is not the lingual gyrus, LiG

    def regions(sid, sets):
        depth = [max((k for k, y in enumerate(path[sid]) if y in w), default=-1) for w in sets]
        return [j for j, d in enumerate(depth) if d == max(depth) and d >= 0]

    def z(a):
        sd = a.std(1, keepdims=True)
        sd[sd == 0] = np.nan
        return (a - a.mean(1, keepdims=True)) / sd

    whole, slab, detected, samples = [], [], [], np.zeros(len(meta), int)
    for d in DONORS:
        x = pd.read_csv(os.path.join(folder, d, 'MicroarrayExpression.csv'), header=None, index_col=0)
        probe, x = x.index.values, x.values
        detected.append(pd.read_csv(os.path.join(folder, d, 'PACall.csv'), header=None, index_col=0).values)
        with open(os.path.join(folder, d, 'SampleAnnot.csv'), encoding='utf-8') as fh:
            s = list(csv.DictReader(fh))
        kind = np.array([r['slab_type'] for r in s])
        within = np.empty_like(x)
        for k in sorted(set(kind)):
            within[:, kind == k] = z(x[:, kind == k])
        for a, sets, out in ((z(x), listed, whole), (within, fixed, slab)):
            where = [regions(r['structure_id'], sets) for r in s]
            m = np.full((len(a), len(meta)), np.nan)
            for j in range(len(meta)):
                i = [n for n, w in enumerate(where) if j in w]
                samples[j] += len(i) if sets is fixed else 0
                if i:
                    m[:, j] = a[:, i].mean(1)
            out.append(m)
        print('read donor', d, flush=True)
    assert [m['n_allen_samples'] for m in meta] == samples.tolist(), 'samples per region differ from metadata.json'
    return probe, np.array(whole), np.nanmean(slab, 0), np.concatenate(detected, 1).mean(1)


def stability(p):
    """Mean Spearman correlation of a probe's regional profile over the 15 pairs of donors."""
    r = np.zeros(p.shape[1])
    for a, b in combinations(range(len(p)), 2):
        k = np.isfinite(p[a][0]) & np.isfinite(p[b][0])
        x, y = rankdata(p[a][:, k], axis=1), rankdata(p[b][:, k], axis=1)
        x -= x.mean(1, keepdims=True)
        y -= y.mean(1, keepdims=True)
        r += (x * y).sum(1) / np.sqrt((x * x).sum(1) * (y * y).sum(1))
    return np.nan_to_num(r / 15, nan=-9)


def repository(folder):
    probe, whole, value, det = raw(folder)
    ds = stability(whole)
    info = J('metadata.json')['gene_info']
    with open(os.path.join(folder, DONORS[0], 'Probes.csv'), encoding='utf-8') as fh:
        about = {int(r['probe_id']): r for r in csv.DictReader(fh)}
    of, pick = {}, {}
    for i, p in enumerate(probe):
        of.setdefault(about[int(p)]['gene_symbol'], []).append(i)
    for g in J('gene-repository/index.json')['genes']:
        i = max([i for i in of[g[0]] if det[i] >= .5] or of[g[0]], key=lambda i: ds[i])
        assert abs(ds[i] - g[2]) < .0101 and abs(det[i] - g[3]) < .0101, f'{g[0]}: the chosen probe does not match index.json'
        pick[g[0]] = i
    wrong = [g for g in info if about[int(probe[pick[g]])]['probe_name'] != info[g]['probe']]
    assert not wrong, f'probe differs from metadata.json: {wrong}'
    course = rd('gene_expression.csv')
    col = {n: k for k, n in enumerate(course[0])}
    G, changed = {}, []
    for f in sorted(glob.glob(P('gene-repository/genes_*.json'))):
        name = 'gene-repository/' + os.path.basename(f)
        d = J(name)
        for g in d:
            v = value[pick[g]] * 1000
            if g in info:                         # the course table is the reference for its own genes
                c = np.array([float(r[col[g]]) * 1000 for r in course[1:]])
                assert np.abs(c - v).max() < 2.1, f'{g}: gene_expression.csv does not match the raw data'
                v = c
            if np.abs(np.round(v) - d[g]).max() > 2:
                changed.append(g)
            if g in info or np.abs(np.round(v) - d[g]).max() > 2:   # differences of 0.001 are rounding: keep the published value
                d[g] = [int(round(x)) for x in v]
            G[g] = np.array(d[g], float) / 1000
        save(name, json.dumps(d, separators=(',', ':'), ensure_ascii=False))
    print(len(changed), 'repository genes changed')
    return G


def drugs(G):
    course = rd('gene_expression.csv')[1:]
    names = [r[0] for r in course]

    def put(f, maps):
        old = rd(f)
        table(f, [old[0]] + [[n] + [keep(maps[c][i], old[i + 1][k]) for k, c in enumerate(old[0][1:], 1)] for i, n in enumerate(names)])

    one = {r[0]: np.mean([G[g] for g in r[2].split(';')], 0) for r in rd('pharmacology/drug_target_maps_genes_used.csv')[1:]}
    put('pharmacology/drug_target_maps_by_course_region.csv', one)
    classes, affinity, weighted = {}, {}, {}
    for r in dicts('pharmacology/cns_drugs_atc.csv'):
        for c in r['drug_class'].split(';'):
            classes.setdefault(c.strip(), []).append(r['drug_name'])
    put('pharmacology/drug_class_target_maps_by_course_region.csv', {c: np.mean([one[d] for d in ds if d in one], 0) for c, ds in classes.items() if any(d in one for d in ds)})
    for r in dicts('pharmacology/drug_binding_affinities_chembl.csv'):
        if r['gene'] in G:
            affinity.setdefault(r['drug_name'], []).append((r['gene'], float(r['median_pchembl'])))
    for d in rd('pharmacology/antipsychotic_affinity_weighted_maps.csv')[0][1:]:
        best = max(p for _, p in affinity[d])
        w = [(g, 10 ** (p - best)) for g, p in affinity[d] if p >= best - 2]
        weighted[d] = sum(k * G[g] for g, k in w) / sum(k for _, k in w)
    put('pharmacology/antipsychotic_affinity_weighted_maps.csv', weighted)
    cortex = [i for i, r in enumerate(course) if r[2].lower() in CORTEX]
    striatum = [names.index(n) for n in ('caudate', 'putamen', 'nucleus accumbens')]
    assert len(cortex) == 39
    r = rd('pharmacology/antipsychotic_selectivity_index.csv')
    k = r[0].index('striatum_minus_cortex')
    for x in r[1:]:
        x[k] = keep(weighted[x[0]][striatum].mean() - weighted[x[0]][cortex].mean(), x[k])
    table('pharmacology/antipsychotic_selectivity_index.csv', r)


def rhythms(G):
    names = [r[0] for r in rd('gene_expression.csv')[1:]]
    bridge = dicts('rhythms/bridge_source_regions.csv')
    members = J('rhythms/metadata.json')['source_regions']
    ix = [[names.index(n) for n in members[r['atlas_source_region']]] for r in bridge]
    neo = np.array([r['class'] == 'neocortex' for r in bridge])
    band = {k: np.array([float(r[k]) for r in bridge]) for k in BANDS}
    mean = lambda g: np.round([G[g][i].mean() for i in ix], 9)
    head = rd('rhythms/bridge_genes_by_source.csv')[0]
    table('rhythms/bridge_genes_by_source.csv', [head] + [[r['atlas_source_region']] + [num(G[g][i].mean(), 4) for g in head[1:]] for r, i in zip(bridge, ix)])

    index = {g[0]: g for g in J('gene-repository/index.json')['genes']}
    genome = rd('rhythms/band_genome_rho.csv')
    order = [r[0] for r in genome[1:]]
    X = rankdata([mean(g) for g in order], axis=1)
    X -= X.mean(1, keepdims=True)
    X /= np.sqrt((X * X).sum(1, keepdims=True))
    rho, pct = {}, {}
    for k in BANDS:
        y = rankdata(band[k])
        y -= y.mean()
        rho[k] = X @ (y / np.sqrt((y * y).sum()))
        a = np.abs(rho[k])
        pct[k] = np.searchsorted(np.sort(a), a - 1e-12) / len(a) * 100
    table('rhythms/band_genome_rho.csv', [genome[0]] + [
        [g] + [num(v[k][i], n) for k in BANDS for v, n in ((rho, 3), (pct, 1))] + [repr(index[g][2]), repr(float(index[g][3]))] for i, g in enumerate(order)])

    good = np.array([index[g][2] >= .5 and index[g][3] >= .5 for g in order])
    top = J('rhythms/band_top_genes.json')
    for k in BANDS:
        t = top['bands'][k]
        for name in ('positive', 'negative', 'positive_stable', 'negative_stable'):
            o = np.argsort(rho[k] * (-1 if name.startswith('positive') else 1), kind='stable')
            o = [i for i in o if good[i] or not name.endswith('stable')][:len(t[name])]
            t[name] = [[order[i], round(float(rho[k][i]), 3), round(float(pct[k][i]), 1)] for i in o]
        t['share_abs_rho_gt_0.5'] = round(float((np.abs(rho[k]) > .5).mean() * 100), 1)
        t['median_abs_rho'] = round(float(np.median(np.abs(rho[k]))), 3)
    save('rhythms/band_top_genes.json', json.dumps(top, indent=1, ensure_ascii=False))

    pos = {g: i for i, g in enumerate(order)}
    r = rd('rhythms/band_gene_correlations.csv')
    out = [r[0]]
    for k in BANDS:
        part = []
        for g in (x[1] for x in r[1:] if x[0] == k):
            v = mean(g)
            h, p = spearmanr(band[k], v)
            part.append([k, g, num(h, 3), p, None, num(spearmanr(band[k][neo], v[neo])[0], 3), str(len(bridge)), num(pct[k][pos[g]], 1)])
        p = np.array([x[3] for x in part])
        o = np.argsort(p)[::-1]
        q = np.empty(len(p))
        q[o] = np.minimum.accumulate(p[o] * len(p) / np.arange(len(p), 0, -1))   # Benjamini-Hochberg
        for x, v in zip(part, q):
            x[3], x[4] = repr(float('%.3g' % x[3])), repr(float('%.3g' % v))
        out += part
    table('rhythms/band_gene_correlations.csv', out)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--raw', required=True)
    ap.add_argument('--check', action='store_true')
    a = ap.parse_args()
    WRITE = not a.check
    G = repository(a.raw)
    drugs(G)
    rhythms(G)
