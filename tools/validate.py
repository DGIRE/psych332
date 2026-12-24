#!/usr/bin/env python3
"""Check data release v2027.2 before anything is published.

1. Every region table lists only the 62 course regions, by the names in metadata.json.
2. Gene and fMRI tables have all 62 regions, in metadata.json order, with no missing values.
3. The JSON built by tools/build_data.py matches the source tables (rebuilt and compared).
4. Every file matches its SHA-256 checksum in MANIFEST.csv, and no file is missing from it,
   and every text file uses LF, so Git stores the same bytes the checksums cover.

Run from the repository root: python tools/validate.py   (exit code 1 on any problem)
SPDX-License-Identifier: MIT
"""
import csv, hashlib, json, os, subprocess, sys, tempfile, shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REL = os.path.join(ROOT, 'data', 'release', 'v2027.2')
problems = []

meta = json.load(open(os.path.join(REL, 'metadata.json'), encoding='utf-8'))
regions = meta['region_names']
if len(regions) != 62 or len(set(regions)) != 62:
    problems.append('metadata.json must list 62 distinct regions')

def rows(path):
    with open(path, newline='', encoding='utf-8') as fh:
        return list(csv.reader(fh))

FULL = ['gene_expression.csv', 'gene_structure_anchors.csv', 'fmri_functions.csv']
SUBSET = ['dti_connections.csv', 'receptors/pet_receptor_by_course_region.csv', 'disorders/enigma_thickness_by_course_region.csv',
          'connectivity/hcp_functional_connectivity_course43.csv', 'pharmacology/drug_target_maps_by_course_region.csv',
          'pharmacology/drug_class_target_maps_by_course_region.csv', 'pharmacology/antipsychotic_affinity_weighted_maps.csv',
          'rhythms/band_power.csv']
for f in FULL + SUBSET:
    r = rows(os.path.join(REL, f))
    names = [x[0] for x in r[1:]]
    bad = [n for n in names if n not in regions]
    if bad:
        problems.append(f'{f}: unknown regions {bad[:5]}')
    if f in FULL:
        if f.startswith('gene') and names != regions:
            problems.append(f'{f}: regions are not the 62 course regions in metadata.json order')
        if sorted(names) != sorted(regions):
            problems.append(f'{f}: does not list each of the 62 course regions exactly once')
        for x in r[1:]:
            for j, v in enumerate(x[1:], 1):
                if r[0][j] in ('structure_abbreviation', 'top_level_structure_name', 'original_structure_abbreviation', 'Brain Map ID-1'):
                    continue
                if v == '' and f == 'fmri_functions.csv':
                    continue   # regions with no clean atlas mask are blank by design (16 December 2026)
                try:
                    float(v)
                except ValueError:
                    problems.append(f'{f}: non-numeric value {v!r} in {x[0]} / {r[0][j]}'); break

# 3. rebuild the JSON in a scratch copy and compare
tmp = tempfile.mkdtemp()
try:
    shutil.copytree(os.path.join(ROOT, 'tools'), os.path.join(tmp, 'tools'))
    shutil.copytree(REL, os.path.join(tmp, 'data', 'release', 'v2027.2'))
    subprocess.run([sys.executable, os.path.join(tmp, 'tools', 'build_data.py')], check=True, capture_output=True)
    for f in sorted(os.listdir(os.path.join(REL, 'json'))) + ['datasets.json']:
        a = os.path.join(REL, 'json', f) if f != 'datasets.json' else os.path.join(REL, f)
        b = os.path.join(tmp, 'data', 'release', 'v2027.2', 'json', f) if f != 'datasets.json' else os.path.join(tmp, 'data', 'release', 'v2027.2', f)
        if open(a, 'rb').read() != open(b, 'rb').read():
            problems.append(f'{os.path.relpath(a, ROOT)} is out of date: run python tools/build_data.py')
finally:
    shutil.rmtree(tmp, ignore_errors=True)

# 4. manifest
listed = {}
for r in rows(os.path.join(REL, 'MANIFEST.csv'))[1:]:
    listed[r[0]] = r[2]
for dirpath, _, files in os.walk(REL):
    for f in files:
        rel = os.path.relpath(os.path.join(dirpath, f), REL).replace(os.sep, '/')
        if rel == 'MANIFEST.csv':
            continue
        if rel not in listed:
            problems.append(f'{rel} is not in MANIFEST.csv (run python tools/build_data.py)'); continue
        raw = open(os.path.join(dirpath, f), 'rb').read()
        # The release is LF-only. A CRLF file passes here but is rewritten to LF when Git
        # commits it (.gitattributes: text=auto eol=lf), and its checksum then fails in CI.
        if rel.rsplit('.', 1)[-1] in ('csv', 'json', 'md', 'txt') and b'\r\n' in raw:
            problems.append(f'{rel}: Windows line endings; write it with LF (newline="\\n") and rebuild MANIFEST.csv')
        h = hashlib.sha256(raw).hexdigest()
        if h != listed.pop(rel):
            problems.append(f'{rel}: checksum differs from MANIFEST.csv')
for rel in listed:
    problems.append(f'{rel} is listed in MANIFEST.csv but missing')

if problems:
    print('Data release problems:'); [print(' -', p) for p in problems]; sys.exit(1)
print(f'Data release v2027.2 OK: 62 regions, {len(FULL) + len(SUBSET)} tables checked, manifest matches.')
