"""Spatially matched surrogate maps for every distinct map the Compare page offers.

For each map, 200 variogram-matched surrogates (BrainSMASH; Burt et al. 2020) are generated
over the regions the map covers, after merging regions that share one measurement in that
dataset. Values are resampled from the map itself, so each surrogate is a rearrangement of
the map's own values and can be stored as ranks: one byte per region per surrogate. The
browser rebuilds the values from the real map, which is why the file is small.

    python tools/build_surrogates.py            # generate, resuming from the cache
    python tools/build_surrogates.py --assemble # write the release files from the cache
    python tools/build_surrogates.py --set cortex [--assemble]   # the same, over each map's cortical units only
    python tools/build_surrogates.py --set sub [--assemble]      # ... or over its units outside the cortex

A comparison restricted to cortex (or to the regions another map covers) must be tested
against random maps generated over those regions: whole-brain surrogates cut down to a
subset keep the whole-brain variogram, which is dominated by the cortex-subcortex contrast,
and are not smooth enough within the subset, so p-values come out too small. The --set
variants are written to <dataset>.<set>.bin and listed under "variants" in index.json; the
Compare page picks, for each comparison, random maps generated over (almost exactly) the
regions it compares.

    python tools/build_surrogates.py --only functions receptors [--assemble]     # the datasets whose values changed

Generation stops after --budget seconds and picks up where it left off on the next run.
Output: data/release/<REL>/spatial-nulls/surrogates/{<dataset>.bin, index.json}.
"""
# SPDX-License-Identifier: MIT
import argparse, hashlib, json, os, sys, time
import numpy as np
np.row_stack = np.vstack                      # brainsmash 0.11 on NumPy 2
from brainsmash.mapgen.base import Base
import warnings; warnings.filterwarnings('ignore')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REL = os.path.join(ROOT, 'data', 'release', 'v2027.3')
OUT = os.path.join(REL, 'spatial-nulls', 'surrogates')
CACHE = os.path.join(ROOT, '.surrogate_cache')   # git-ignored; safe to delete after --assemble
S = 200
SKIP_MAP = lambda ds, name: ds == 'rhythms' and '(z across regions)' in name   # ranks identical to the raw band
# Same definition as isCortex() in assets/js/data.js
CORTEX_GROUPS = {'frontal lobe', 'parietal lobe', 'temporal lobe', 'occipital lobe', 'insula', 'cingulate gyrus', 'parahippocampal gyrus'}
MIN_UNITS = {'all': 6, 'cortex': 10, 'sub': 10}   # a variogram needs enough points to mean anything

def load():
    J = lambda f: json.load(open(os.path.join(REL, f), encoding='utf-8'))
    idx = J('datasets.json'); R = idx['regions']; N = len(R)
    dist = J('region_distances.json'); assert dist['regions'] == R
    D = np.zeros((N, N)); D[np.triu_indices(N, 1)] = dist['upper']; D = D + D.T
    dup = J('duplicate_regions.json')
    data = {}
    for e in idx['datasets']:
        if e['id'] == 'regions': continue
        data[e['id']] = {k: np.array([np.nan if v is None else v for v in vals], float) for k, vals in J(e['json'])['maps'].items()}
    ctx = np.array([idx['groups'][r].lower() in CORTEX_GROUPS for r in R])
    return R, D, dup, data, ctx

def region_filter(ctx, which):
    return np.ones(len(ctx), bool) if which == 'all' else (ctx if which == 'cortex' else ~ctx)

def units_for(ds, covered, dup):
    groups, seen = [], set()
    for g in dup['groups'].get(ds, []):
        g = [i for i in g if covered[i]]
        if g: groups.append(sorted(g)); seen.update(g)
    groups += [[i] for i in np.where(covered)[0] if i not in seen]
    return sorted(groups, key=lambda g: g[0])

def slots(data):
    """Distinct maps per dataset: identical maps share one set of surrogates."""
    out = {}
    for ds, maps in data.items():
        key2slot, names = {}, {}
        for name, v in maps.items():
            if SKIP_MAP(ds, name): continue
            k = hashlib.md5(np.round(np.nan_to_num(v, nan=-9e9), 5).tobytes()).hexdigest()
            key2slot.setdefault(k, name); names[name] = key2slot[k]
        out[ds] = names
    return out

def cache_dir(which, ds):
    return os.path.join(CACHE, ds) if which == 'all' else os.path.join(CACHE, which, ds)

def generate(budget, only=None, which='all'):
    R, D, dup, data, ctx = load(); t0 = time.time(); made = skipped = 0
    keep = region_filter(ctx, which)
    for ds, names in slots(data).items():
        if only and ds not in only: continue
        os.makedirs(cache_dir(which, ds), exist_ok=True)
        for rep in sorted(set(names.values())):
            f = os.path.join(cache_dir(which, ds), hashlib.md5(rep.encode()).hexdigest() + '.npz')
            if os.path.exists(f): continue
            if time.time() - t0 > budget:
                print(f'stopped after {time.time() - t0:.0f} s: {made} made this run; run again to continue'); return False
            v = data[ds][rep]; covered = ~np.isnan(v) & keep
            units = units_for(ds, covered, dup)
            uv = np.array([v[g].mean() for g in units])
            if len(units) < MIN_UNITS[which] or len(np.unique(uv)) < 5 or (which != 'all' and covered.sum() == (~np.isnan(v)).sum()):
                # too few regions to model, or the map lies wholly inside this region set (its whole-map surrogates already fit)
                np.savez(f, skip=1); skipped += 1; continue
            k = len(units); Du = np.zeros((k, k))
            for i in range(k):
                for j in range(i + 1, k): Du[i, j] = Du[j, i] = D[np.ix_(units[i], units[j])].mean()
            seed = int(hashlib.md5((f'{ds}|{rep}' if which == 'all' else f'{ds}|{rep}|{which}').encode()).hexdigest()[:8], 16)
            surr = Base(uv, Du, resample=True, seed=seed)(n=S)
            srt = np.sort(uv)
            ranks = np.searchsorted(srt, surr).astype(np.uint8)          # surrogate = srt[ranks]
            assert np.allclose(srt[ranks], surr)
            np.savez(f, ranks=ranks, units=np.array([len(g) for g in units]), members=np.concatenate(units))
            made += 1
    print(f'all maps done ({made} made this run, {skipped} too small to model)'); return True

def assemble(which='all', only=None):
    R, D, dup, data, ctx = load(); os.makedirs(OUT, exist_ok=True)
    if which != 'all': return assemble_variant(which, data, only)
    index = {'surrogates': S, 'method': 'BrainSMASH 0.11.0 variogram-matched surrogates (exponential kernel, values resampled), '
             'generated over each map\'s merged units. Each surrogate is stored as one byte per unit: the position of its value '
             'in the map\'s own unit values sorted ascending. Rebuild a surrogate by sorting the real map\'s unit values (unit = mean '
             'of its member regions) and reading them in the stored order.', 'built': time.strftime('%Y-%m-%d'), 'datasets': {}}
    total = 0
    prev = json.load(open(os.path.join(OUT, 'index.json'), encoding='utf-8'))['datasets'] if only else {}
    for ds, names in slots(data).items():
        if only and ds not in only: index['datasets'][ds] = prev[ds]; continue     # not rebuilt: keep its files
        blob, entries, offsets = bytearray(), {}, {}
        for rep in sorted(set(names.values())):
            f = os.path.join(cache_dir('all', ds), hashlib.md5(rep.encode()).hexdigest() + '.npz')
            if not os.path.exists(f): sys.exit(f'missing surrogates for {ds}: {rep}; run without --assemble first')
            z = np.load(f)
            if 'skip' in z: continue
            sizes = z['units'].tolist(); members = z['members'].tolist(); units, p = [], 0
            for n in sizes: units.append(members[p:p + n]); p += n
            offsets[rep] = {'offset': len(blob), 'units': units}
            blob += z['ranks'].tobytes()
        for name, rep in names.items():
            if rep in offsets: entries[name] = rep
        with open(os.path.join(OUT, ds + '.bin'), 'wb') as fh: fh.write(bytes(blob))
        index['datasets'][ds] = {'file': ds + '.bin', 'slots': offsets, 'maps': entries}
        total += len(blob)
        print(f'{ds:15s} {len(offsets):4d} distinct maps, {len(entries):4d} names, {len(blob)/1e6:.2f} MB')
    old = os.path.join(OUT, 'index.json')   # keep any region-set variants already assembled
    if os.path.exists(old):
        prev = json.load(open(old, encoding='utf-8'))
        for ds, e in prev.get('datasets', {}).items():
            if 'variants' in e and ds in index['datasets']: index['datasets'][ds]['variants'] = e['variants']
    with open(old, 'w', newline='\n', encoding='utf-8') as fh:
        json.dump(index, fh, separators=(',', ':'))
    print(f'total {total/1e6:.2f} MB of surrogate ranks')

def assemble_variant(which, data, only=None):
    path = os.path.join(OUT, 'index.json')
    index = json.load(open(path, encoding='utf-8'))
    total = 0
    for ds, names in slots(data).items():
        if ds not in index['datasets'] or (only and ds not in only): continue
        blob, entries, offsets = bytearray(), {}, {}
        for rep in sorted(set(names.values())):
            f = os.path.join(cache_dir(which, ds), hashlib.md5(rep.encode()).hexdigest() + '.npz')
            if not os.path.exists(f): sys.exit(f'missing {which} surrogates for {ds}: {rep}; run with --set {which} first')
            z = np.load(f)
            if 'skip' in z: continue
            sizes = z['units'].tolist(); members = z['members'].tolist(); units, p = [], 0
            for n in sizes: units.append(members[p:p + n]); p += n
            offsets[rep] = {'offset': len(blob), 'units': units}
            blob += z['ranks'].tobytes()
        for name, rep in names.items():
            if rep in offsets: entries[name] = rep
        variants = index['datasets'][ds].setdefault('variants', {})
        if not offsets:
            variants.pop(which, None)
            fn = os.path.join(OUT, f'{ds}.{which}.bin')
            if os.path.exists(fn): os.remove(fn)
            print(f'{ds:15s} no {which} variant (too few regions, or already covered by the whole-map surrogates)'); continue
        with open(os.path.join(OUT, f'{ds}.{which}.bin'), 'wb') as fh: fh.write(bytes(blob))
        variants[which] = {'file': f'{ds}.{which}.bin', 'slots': offsets, 'maps': entries}
        total += len(blob)
        print(f'{ds:15s} {which:6s} {len(offsets):4d} distinct maps, {len(entries):4d} names, {len(blob)/1e6:.2f} MB')
    with open(path, 'w', newline='\n', encoding='utf-8') as fh:
        json.dump(index, fh, separators=(',', ':'))
    print(f'{which}: {total/1e6:.2f} MB of surrogate ranks')

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--assemble', action='store_true'); ap.add_argument('--budget', type=float, default=160); ap.add_argument('--only', nargs='*')
    ap.add_argument('--set', default='all', choices=['all', 'cortex', 'sub'])
    a = ap.parse_args()
    assemble(a.set, a.only) if a.assemble else generate(a.budget, a.only, a.set)
