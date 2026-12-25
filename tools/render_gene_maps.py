#!/usr/bin/env python3
"""Render the gene expression maps in data/release/<REL>/gene-maps/ from the release data.

Like the fMRI maps, these PNGs used to be produced outside this repository, so they kept
showing the values and the geometry of an older release. When the gene table was rebuilt in
December 2026 to normalize within structural class, every one of them went stale. This
script regenerates them from gene_expression.csv itself, reusing the drawing code in
render_fmri_maps.py so the two sets cannot drift apart in style or geometry.

    python3 tools/render_gene_maps.py [--release v2027.3] [--check]

--check re-renders into a temporary directory and reports which maps differ in pixel
content from the ones in the release, without writing anything.
"""
import argparse, csv, json, os, sys, tempfile
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from render_fmri_maps import load_labels, render            # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
META = ('Name', 'structure_abbreviation', 'top_level_structure_name',
        'original_structure_abbreviation', 'Brain Map ID-1')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--release', default='v2027.3')
    ap.add_argument('--check', action='store_true')
    a = ap.parse_args()
    rel = os.path.join(ROOT, 'data', 'release', a.release)
    lab, names = load_labels(rel)
    with open(os.path.join(rel, 'gene_expression.csv')) as fh:
        rows = list(csv.reader(fh))
    header, body = rows[0], rows[1:]
    genes = [c for c in header if c not in META]
    gcol = {c: header.index(c) for c in genes}
    by_region = {r[header.index('Name')]: r for r in body}
    missing = [n for n in names if n not in by_region]
    if missing:
        sys.exit(f'regions in the label image with no row in gene_expression.csv: {missing}')

    info = {}
    p = os.path.join(rel, 'metadata.json')
    if os.path.exists(p):
        info = json.load(open(p)).get('gene_info', {})

    outdir = tempfile.mkdtemp() if a.check else os.path.join(rel, 'gene-maps')
    os.makedirs(outdir, exist_ok=True)
    changed = []
    for g in genes:
        vals = []
        for n in names:
            s = by_region[n][gcol[g]]
            vals.append(float(s) if s not in ('', 'NA', 'nan') else None)
        ds = info.get(g, {}).get('differential_stability')
        sub = 'expression z, within structural class'
        if ds is not None:
            sub += f' · stability {ds:.2f}'
        img = render(lab, names, vals, g, sub)
        dest = os.path.join(outdir, f'{g}_expression_map.png')
        img.save(dest, optimize=False)
        if a.check:
            live = os.path.join(rel, 'gene-maps', f'{g}_expression_map.png')
            if not os.path.exists(live):
                changed.append(g)
            else:
                with Image.open(live) as cur:
                    same = (cur.size == img.size
                            and np.array_equal(np.asarray(cur.convert('RGB')),
                                               np.asarray(img.convert('RGB'))))
                if not same:
                    changed.append(g)
    if a.check:
        print(f'{len(changed)} of {len(genes)} maps would change')
    else:
        print(f'wrote {len(genes)} maps to {os.path.relpath(outdir, ROOT)}')


if __name__ == '__main__':
    main()
