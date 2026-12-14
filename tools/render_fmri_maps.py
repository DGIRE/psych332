#!/usr/bin/env python3
"""Render the fMRI function maps in data/release/<REL>/fmri-maps/ from the release data.

These PNGs are a cache of what the Data Explorer shows. They used to be produced outside
this repository, so when fmri_functions.csv was re-extracted on 13 December 2026 the images
kept showing the old values on the old color scale. This script regenerates them from the
release itself, using the same diverging scale the explorer canvas uses, so the two cannot
drift apart again.

    python3 tools/render_fmri_maps.py [--release v2027.1] [--check]

--check re-renders into a temporary directory and reports which maps differ in pixel
content from the ones in the release, without writing anything. It compares pixels rather
than file bytes, because PNG encoders differ between Pillow versions.
"""
import argparse, json, os, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Blue-white-red, the same diverging ramp the explorer uses for signed maps.
DIVERGING = ['#2166ac', '#67a9cf', '#d1e5f0', '#f7f7f7', '#fddbc7', '#ef8a62', '#b2182b']
NO_DATA = (205, 205, 205)
LEGEND_W = 300
FONTS = ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
         '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf']


def font(size):
    for p in FONTS:
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            continue
    return ImageFont.load_default()


def _rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def ramp(t):
    """Color at position t in 0..1 along the diverging ramp."""
    t = min(max(float(t), 0.0), 1.0)
    stops = [_rgb(h) for h in DIVERGING]
    pos = t * (len(stops) - 1)
    i = int(pos)
    if i >= len(stops) - 1:
        return stops[-1]
    f = pos - i
    return tuple(round(stops[i][k] + (stops[i + 1][k] - stops[i][k]) * f) for k in range(3))


def load_labels(rel_dir):
    d = json.load(open(os.path.join(rel_dir, 'region_pixel_lookup.json')))
    w, h, names = d['width'], d['height'], d['names']
    lab = np.zeros((h, w), np.uint8)
    for y, row in enumerate(d['rle_rows']):
        x = 0
        for i in range(0, len(row), 2):
            v, c = row[i], row[i + 1]
            if v:
                lab[y, x:x + c] = v
            x += c
    return lab, names


def render(lab, names, values, title, subtitle):
    h, w = lab.shape
    finite = [v for v in values if v is not None and np.isfinite(v)]
    m = max(abs(min(finite)), abs(max(finite))) if finite else 1.0
    vmin, vmax = -m, m
    img = np.full((h, w + LEGEND_W, 3), 255, np.uint8)
    for k in range(1, len(names) + 1):
        v = values[k - 1]
        if v is None or not np.isfinite(v):
            col = NO_DATA
        else:
            col = ramp((v - vmin) / (vmax - vmin) if vmax > vmin else 0.5)
        img[:, :w][lab == k] = col
    edge = np.zeros((h, w), bool)
    edge[:-1, :] |= lab[:-1, :] != lab[1:, :]
    edge[:, :-1] |= lab[:, :-1] != lab[:, 1:]
    img[:, :w][edge & (lab > 0)] = (0, 0, 0)

    out = Image.fromarray(img)
    dr = ImageDraw.Draw(out)
    bx, by, bw, bh = w + 40, 90, 34, h - 230
    for i in range(bh):                       # top of the bar is the high end
        dr.line([(bx, by + i), (bx + bw, by + i)], fill=ramp(1 - i / max(bh - 1, 1)))
    dr.rectangle([bx, by, bx + bw, by + bh], outline=(60, 60, 60))
    f1, f2 = font(19), font(16)
    for frac, val in ((0.0, vmax), (0.5, 0.0), (1.0, vmin)):
        y = by + int(frac * bh)
        dr.line([(bx + bw, y), (bx + bw + 6, y)], fill=(60, 60, 60))
        dr.text((bx + bw + 11, y - 9), f'{val:+.1f}' if val else ' 0.0', font=f2, fill=(40, 40, 40))
    # The subtitle can be longer than the legend is wide (the gene maps name the
    # normalization and the stability), so wrap it to at most two lines and lift the
    # title to make room. The brain picture is drawn left of x = w, so this moves no
    # geometry the pages depend on.
    avail = LEGEND_W - 34
    words, lines, cur = subtitle.split(' '), [], ''
    for word in words:
        trial = (cur + ' ' + word).strip()
        if cur and dr.textlength(trial, font=f2) > avail:
            lines.append(cur)
            cur = word
            if len(lines) == 2:
                break
        else:
            cur = trial
    if cur and len(lines) < 2:
        lines.append(cur)
    while len(lines) > 1 and dr.textlength(lines[-1], font=f2) > avail:
        lines[-1] = lines[-1][:-2] + '…'
    dr.text((bx - 6, by - 68 if len(lines) > 1 else by - 46), title, font=f1, fill=(20, 20, 20))
    for i, line in enumerate(lines):
        dr.text((bx - 6, (by - 46 if len(lines) > 1 else by - 22) + i * 22), line, font=f2, fill=(90, 90, 90))
    dr.text((bx - 6, by + bh + 16), 'red = reported more', font=f2, fill=(150, 40, 40))
    dr.text((bx - 6, by + bh + 38), 'blue = reported less', font=f2, fill=(40, 70, 150))
    dr.text((bx - 6, by + bh + 64), 'gray = no value', font=f2, fill=(110, 110, 110))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--release', default='v2027.1')
    ap.add_argument('--check', action='store_true')
    a = ap.parse_args()
    rel = os.path.join(ROOT, 'data', 'release', a.release)
    lab, names = load_labels(rel)
    import csv
    with open(os.path.join(rel, 'fmri_functions.csv')) as fh:
        rows = list(csv.reader(fh))
    header, body = rows[0], rows[1:]
    terms = header[1:]
    by_region = {r[0]: r[1:] for r in body}
    missing = [n for n in names if n not in by_region]
    if missing:
        sys.exit(f'regions in the label image with no row in fmri_functions.csv: {missing}')
    info = {}
    p = os.path.join(rel, 'fmri_term_info.json')
    if os.path.exists(p):
        info = json.load(open(p))
    outdir = tempfile.mkdtemp() if a.check else os.path.join(rel, 'fmri-maps')
    os.makedirs(outdir, exist_ok=True)
    changed = []
    for j, term in enumerate(terms):
        vals = []
        for n in names:
            s = by_region[n][j]
            vals.append(float(s) if s not in ('', 'NA', 'nan') else None)
        n_studies = info.get(term, {}).get('n_studies')
        sub = f'association z · {n_studies} studies' if n_studies else 'association z'
        img = render(lab, names, vals, term, sub)
        dest = os.path.join(outdir, f'{term}_expression_map.png')
        img.save(dest, optimize=False)
        if a.check:
            # compare pixels, not bytes: PNG encoders differ between Pillow versions
            live = os.path.join(rel, 'fmri-maps', f'{term}_expression_map.png')
            if not os.path.exists(live):
                changed.append(term)
            else:
                with Image.open(live) as cur:
                    same = (cur.size == img.size
                            and np.array_equal(np.asarray(cur.convert('RGB')),
                                               np.asarray(img.convert('RGB'))))
                if not same:
                    changed.append(term)
    if a.check:
        print(f'{len(changed)} of {len(terms)} maps would change')
    else:
        print(f'wrote {len(terms)} maps to {os.path.relpath(outdir, ROOT)}')


if __name__ == '__main__':
    main()
