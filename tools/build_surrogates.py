"""Spatially matched surrogate maps for every distinct map the Compare page offers.

For each map, 200 variogram-matched surrogates (BrainSMASH; Burt et al. 2020) are generated
over the regions the map covers, after merging regions that share one measurement in that
dataset. Values are resampled from the map itself, so each surrogate is a rearrangement of
the map's own values and can be stored as ranks: one byte per region per surrogate. The
browser rebuilds the values from the real map, which is why the file is small.

    python tools/build_surrogates.py            # generate, resuming from the cache
    python tools/build_surrogates.py --assemble # write the release files from the cache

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
REL = os.path.join(ROOT, 'data', 'release', 'v2027.1')
OUT = os.path.join(REL, 'spatial-nulls', 'surrogates')
CACHE = os.path.join(ROOT, '.surrogate_cache')   # git-ignored; safe to delete after --assemble
S = 200
SKIP_MAP = lambda ds, name: ds == 'rhythms' and '(z across regions)' in name   # ranks identical to the raw band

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
    return R, D, dup, data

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

def generate(budget, only=None):
    R, D, dup, data = load(); t0 = time.time(); made = skipped = 0
    for ds, names in slots(data).items():
        if only and ds not in only: continue
        os.makedirs(os.path.join(CACHE, ds), exist_ok=True)
        for rep in sorted(set(names.values())):
            f = os.path.join(CACHE, ds, hashlib.md5(rep.encode()).hexdigest() + '.npz')
            if os.path.exists(f): continue
            if time.time() - t0 > budget:
                print(f'stopped after {time.time() - t0:.0f} s: {made} made this run; run again to continue'); return False
            v = data[ds][rep]; covered = ~np.isnan(v)
            units = units_for(ds, covered, dup)
            uv = np.array([v[g].mean() for g in units])
            if len(units) < 6 or len(np.unique(uv)) < 5:
                np.savez(f, skip=1); skipped += 1; continue
            k = len(units); Du = np.zeros((k, k))
            for i in range(k):
                for j in range(i + 1, k): Du[i, j] = Du[j, i] = D[np.ix_(units[i], units[j])].mean()
            seed = int(hashlib.md5(f'{ds}|{rep}'.encode()).hexdigest()[:8], 16)
            surr = Base(uv, Du, resample=True, seed=seed)(n=S)
            srt = np.sort(uv)
            ranks = np.searchsorted(srt, surr).astype(np.uint8)          # surrogate = srt[ranks]
            assert np.allclose(srt[ranks], surr)
            np.savez(f, ranks=ranks, units=np.array([len(g) for g in units]), members=np.concatenate(units))
            made += 1
    print(f'all maps done ({made} made this run, {skipped} too small to model)'); return True

def assemble():
    R, D, dup, data = load(); os.makedirs(OUT, exist_ok=True)
    index = {'surrogates': S, 'method': 'BrainSMASH 0.11.0 variogram-matched surrogates (exponential kernel, values resampled), '
             'generated over each map\'s merged units. Each surrogate is stored as one byte per unit: the position of its value '
             'in the map\'s own unit values sorted ascending. Rebuild a surrogate by sorting the real map\'s unit values (unit = mean '
             'of its member regions) and reading them in the stored order.', 'built': time.strftime('%Y-%m-%d'), 'datasets': {}}
    total = 0
    for ds, names in slots(data).items():
        blob, entries, offsets = bytearray(), {}, {}
        for rep in sorted(set(names.values())):
            f = os.path.join(CACHE, ds, hashlib.md5(rep.encode()).hexdigest() + '.npz')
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
    with open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8') as fh:
        json.dump(index, fh, separators=(',', ':'))
    print(f'total {total/1e6:.2f} MB of surrogate ranks')

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--assemble', action='store_true'); ap.add_argument('--budget', type=float, default=160); ap.add_argument('--only', nargs='*')
    a = ap.parse_args()
    assemble() if a.assemble else generate(a.budget, a.only)
