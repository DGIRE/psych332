#!/usr/bin/env python3
"""Build the browser-ready JSON for data release v2027.3 and its manifest.

Reads the source tables in data/release/v2027.3/ (CSV, the format the course
README files document) and writes:

  data/release/v2027.3/json/<dataset>.json   one file per dataset, values in
                                             metadata.json region order
  data/release/v2027.3/datasets.json         the data index every page reads
  data/release/v2027.3/MANIFEST.csv          every file with its size and SHA-256

Run from the repository root:  python tools/build_data.py
Standard library only, so it runs anywhere Python 3.9+ runs.
SPDX-License-Identifier: MIT
"""
import csv
import hashlib
import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REL = os.path.join(ROOT, 'data', 'release', 'v2027.3')
OUT = os.path.join(REL, 'json')

ALLEN = 'LicenseRef-Allen-Institute-Terms-of-Use'
HCP = 'LicenseRef-HCP-Open-Access-Data-Use-Terms'
ENIGMA = 'LicenseRef-ENIGMA-permission-requested'

CITE = {
    'allen': 'Hawrylycz, M. J., et al. (2012). An anatomically comprehensive atlas of the adult human brain transcriptome. Nature, 489, 391–399. Allen Human Brain Atlas, © 2010 Allen Institute for Brain Science, human.brain-map.org.',
    'neurosynth': 'Yarkoni, T., et al. (2011). Large-scale automated synthesis of human functional neuroimaging data. Nature Methods, 8, 665–670.',
    'enigma': 'Larivière, S., et al. (2021). The ENIGMA Toolbox: multiscale neural contextualization of multisite neuroimaging datasets. Nature Methods, 18, 698–700.',
    'hcp': 'Van Essen, D. C., et al. (2013). The WU-Minn Human Connectome Project: an overview. NeuroImage, 80, 62–79. Data were provided by the Human Connectome Project, WU-Minn Consortium (1U54MH091657).',
    'hansen': 'Hansen, J. Y., et al. (2022). Mapping neurotransmitter systems to the structural and functional organization of the human neocortex. Nature Neuroscience, 25, 1569–1581. Cite the original PET studies listed in its Table S3.',
    'chembl': 'Zdrazil, B., et al. (2024). The ChEMBL Database in 2023. Nucleic Acids Research, 52, D1180–D1192 (ChEMBL 37). Cannon, M., et al. (2024). DGIdb 5.0. Nucleic Acids Research, 52, D1227–D1235.',
    'taylor': 'Taylor, P. N., et al. (2022). Normative brain mapping of interictal intracranial EEG to localize epileptogenic tissue. Brain, 145, 939–949.',
}


def read_csv(path):
    with open(path, newline='', encoding='utf-8') as fh:
        return list(csv.reader(fh))


def num(x):
    x = (x or '').strip()
    if x == '' or x.lower() in ('nan', 'na'):
        return None
    v = float(x)
    return None if math.isnan(v) else round(v, 5)


def region_table(path, regions, skip_cols=(), members=None):
    """CSV with one row per region (first column = region name) -> {column: [values in region order]}.

    `regions` is the display list. Where a display region stands for several released rows
    (see display_merges in metadata.json), their values are averaged, which is exact when the
    rows are identical and correct when they are not.
    """
    rows = read_csv(path)
    head = rows[0]
    by_name = {r[0].strip(): r for r in rows[1:]}
    members = members or {}
    known = set(regions) | {m for ms in members.values() for m in ms}
    unknown = [n for n in by_name if n not in known]
    if unknown:
        sys.exit(f'{path}: unknown region names {unknown}')

    def value(region, j):
        srcs = members.get(region, [region])
        vals = [num(by_name[s][j]) for s in srcs if s in by_name]
        vals = [v for v in vals if v is not None]
        if not vals:
            return None
        return round(sum(vals) / len(vals), 5)

    cols = {}
    for j, c in enumerate(head):
        if j == 0 or c in skip_cols:
            continue
        cols[c] = [value(r, j) for r in regions]
    return cols


def write(name, obj):
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, name + '.json'), 'w', newline='\n', encoding='utf-8') as fh:
        json.dump(obj, fh, separators=(',', ':'), ensure_ascii=False)


def main():
    meta = json.load(open(os.path.join(REL, 'metadata.json'), encoding='utf-8'))
    released = meta['region_names']
    rmeta = {r['Name']: r for r in meta['region_metadata']}

    # Regions the site shows. Where several released regions carry one measurement between
    # them, they appear here once, under the name in display_merges. The released CSVs keep
    # every row; this is a display and analysis decision, recorded in metadata.json.
    merges = meta.get('display_merges', [])
    members = {m['display']: list(m['members']) for m in merges}
    hidden = {n for m in merges for n in m['members']}
    regions = []
    for r in released:
        for m in merges:
            if r == m['members'][0]:
                regions.append(m['display'])
        if r not in hidden:
            regions.append(r)
    for m in merges:
        rmeta[m['display']] = {k: m[k] for k in
                               ('structure_abbreviation', 'top_level_structure_name',
                                'Brain Map ID-1', 'n_allen_samples', 'n_allen_donors')}
        rmeta[m['display']]['Name'] = m['display']
    datasets = []

    def add(ds_id, title, source_file, maps, **kw):
        obj = {'id': ds_id, 'title': title, 'regions': regions, 'maps': maps}
        obj.update({k: v for k, v in kw.items() if k in ('map_labels', 'map_groups', 'map_info')})
        write(ds_id, obj)
        n_cov = sum(1 for i in range(len(regions)) if any(m[i] is not None for m in maps.values()))
        entry = {'id': ds_id, 'title': title, 'json': f'json/{ds_id}.json', 'source': source_file,
                 'n_maps': len(maps), 'n_regions': n_cov}
        entry.update({k: v for k, v in kw.items() if k not in ('map_labels', 'map_groups', 'map_info')})
        datasets.append(entry)

    # Regions: atlas metadata as numeric maps (sample counts), plus group labels
    add('regions', 'Course regions (Allen atlas)', 'metadata.json', {
        'Allen samples (six donors)': [rmeta[r]['n_allen_samples'] for r in regions],
        'Donors with samples': [rmeta[r]['n_allen_donors'] for r in regions],
    }, page='data/regions/', unit='count', scale='sequential', license=ALLEN, citation=CITE['allen'],
        status='ported', what='The course regions, their Allen Brain Map structures, groups and how many tissue samples each rests on.',
        region_info={r: {'abbr': rmeta[r]['structure_abbreviation'], 'group': rmeta[r]['top_level_structure_name'],
                         'allen_ids': rmeta[r]['Brain Map ID-1']} for r in regions})

    genes = region_table(os.path.join(REL, 'gene_expression.csv'), regions, members=members,
                         skip_cols=('structure_abbreviation', 'top_level_structure_name', 'original_structure_abbreviation', 'Brain Map ID-1'))
    ginfo = meta.get('gene_info', {})
    add('genes', 'Gene expression (150 course genes)', 'gene_expression.csv', genes,
        map_groups={g: ginfo.get(g, {}).get('group', '') for g in genes},
        map_info={g: {'stability': ginfo.get(g, {}).get('differential_stability'),
                      'detected': ginfo.get(g, {}).get('fraction_detected')} for g in genes},
        page='data/genes/', unit='z (six-donor mean)', scale='diverging', license=ALLEN, citation=CITE['allen'],
        status='ported', repository='gene-repository/',
        what='Allen Human Brain Atlas microarray expression as z-scores: how far above (+) or below (−) its average for that part of the brain (cerebrum, brainstem or cerebellum) each gene is in each region. The cerebrum reference includes cortex and the deep forebrain and is mostly cortex.',
        caution='mRNA marks where a protein is made, not where it acts. Values compare regions within a gene, not genes with each other. Check stability: below about 0.2 the pattern is mostly noise.')

    fmri = region_table(os.path.join(REL, 'fmri_functions.csv'), regions, members=members)
    add('functions', 'fMRI functions (Neurosynth, 50 terms)', 'fmri_functions.csv', fmri,
        page='data/functions/', unit='association z', scale='diverging', license='ODbL-1.0', citation=CITE['neurosynth'],
        status='ported', what="Neurosynth association-test z-scores: how specifically activation in each region is reported for a term across thousands of fMRI studies. 0 means no preference (the region is reported with the term no more often than with other terms); it is not the map's average.",
        caution='Neurosynth links words in papers to reported coordinates automatically. A high value says the region is reported with the term, not that it causes the function. Seven regions have no fMRI value (gray): they have no clean mask in the atlas, and their older point-sampled values were removed on 16 December 2026.')

    dti_rows = read_csv(os.path.join(REL, 'dti_connections.csv'))
    seeds = dti_rows[0][1:]
    dti = {s: [None] * len(regions) for s in seeds}
    for r in dti_rows[1:]:
        for j, s in enumerate(seeds):
            name = next((d for d, ms in members.items() if r[0] in ms), r[0])
            if name in regions:
                dti[s][regions.index(name)] = num(r[j + 1])
    add('wiring', 'DTI wiring (HCP structural connectivity)', 'dti_connections.csv', dti,
        page='data/wiring/', unit='log streamline density', scale='sequential', license=HCP,
        citation=CITE['enigma'] + ' ' + CITE['hcp'], status='ported',
        what='Group structural connectivity from 207 HCP adults (ENIGMA Toolbox): each map shows how strongly one seed region is wired to every other region.',
        caution='Tractography misses some real tracts and reports some false ones; treat values as rankings. Nearby regions are better connected, so control for distance. HCP data: register at ConnectomeDB and accept the Open Access Data Use Terms before reusing this file.')

    pet = region_table(os.path.join(REL, 'receptors', 'pet_receptor_by_course_region.csv'), regions, members=members)
    labels = {}
    for k in pet:
        parts = k.split('_')
        labels[k] = f'{parts[0]} ({parts[1]}, {parts[-1].capitalize()})' if len(parts) >= 3 else k
    add('receptors', 'PET receptors and transporters (18 maps)', 'receptors/pet_receptor_by_course_region.csv', pet,
        map_labels=labels, page='data/receptors/', unit='tracer binding (map units)', scale='sequential',
        license='CC-BY-NC-SA-4.0', citation=CITE['hansen'], status='new',
        what='Where receptor and transporter proteins actually are: PET tracer binding averaged into the course regions.',
        caution='Units differ between maps, so compare regions within a map (or use ranks). Several maps come from small groups of healthy adults.')

    drugs = region_table(os.path.join(REL, 'pharmacology', 'drug_target_maps_by_course_region.csv'), regions, members=members)
    classes = region_table(os.path.join(REL, 'pharmacology', 'drug_class_target_maps_by_course_region.csv'), regions, members=members)
    ap = region_table(os.path.join(REL, 'pharmacology', 'antipsychotic_affinity_weighted_maps.csv'), regions, members=members)
    drug_class = {}
    for r in read_csv(os.path.join(REL, 'pharmacology', 'cns_drugs_atc.csv'))[1:]:
        drug_class[r[1]] = r[3]
    genes_used = {r[0]: r[2] for r in read_csv(os.path.join(REL, 'pharmacology', 'drug_target_maps_genes_used.csv'))[1:]}
    # Course corrections of December 2026: the note is shown on the drug page under the map.
    corr = {r[0]: r[3] for r in read_csv(os.path.join(REL, 'pharmacology', 'course_corrections_2026-12-11.csv'))[1:]}
    add('drugs', 'Drug target maps (curated targets)', 'pharmacology/drug_target_maps_by_course_region.csv', drugs,
        map_groups={d: drug_class.get(d, '') for d in drugs},
        map_info={d: {'targets': genes_used.get(d, ''), **({'note': corr[d]} if d in corr else {})} for d in drugs},
        page='data/drugs/', unit='mean target-gene z', scale='diverging', license='CC-BY-SA-4.0',
        citation=CITE['chembl'] + ' ' + CITE['allen'], status='new',
        what='For each nervous-system drug, the average expression map of the genes for its curated targets (ChEMBL mechanisms).',
        caution='A drug map shows where the genes for its targets are expressed, not where the drug goes or acts. Target expression is mRNA, with the same cautions as the gene maps. Group targets (receptor families, channel complexes) list every member gene, including subunits the drug does not act on in the brain; where a drug was corrected in December 2026, the page says so under the map.')
    add('drug-classes', 'Drug-class target maps (12 classes)', 'pharmacology/drug_class_target_maps_by_course_region.csv', classes,
        page='data/drugs/', unit='mean target-gene z', scale='diverging', license='CC-BY-SA-4.0',
        citation=CITE['chembl'] + ' ' + CITE['allen'], status='new',
        what='Each ATC drug class, averaged over its drugs’ target maps.')
    # Top targets within the affinity window, so the antipsychotic tab can show the same target maps as the drug tab.
    sel = {r[0]: r for r in read_csv(os.path.join(REL, 'pharmacology', 'antipsychotic_selectivity_index.csv'))[1:]}
    ap_info = {d: {'top_targets': ';'.join(x.strip() for x in sel[d][2].split(',') if x.strip()), 'n_targets': sel[d][1]}
               for d in ap if d in sel}
    add('antipsychotics', 'Antipsychotics weighted by binding affinity', 'pharmacology/antipsychotic_affinity_weighted_maps.csv', ap,
        map_info=ap_info,
        page='data/drugs/', unit='affinity-weighted target z', scale='diverging', license='CC-BY-SA-4.0',
        citation=CITE['chembl'] + ' ' + CITE['allen'], status='new',
        what='Antipsychotic target maps with each target weighted by the drug’s measured binding affinity (pChEMBL).')

    dis = region_table(os.path.join(REL, 'disorders', 'enigma_thickness_by_course_region.csv'), regions, members=members)
    add('disorders', 'Disorders: cortical thickness (ENIGMA, 8 disorders)', 'disorders/enigma_thickness_by_course_region.csv', dis,
        page='data/disorders/', unit="Cohen's d (patients − controls)", scale='diverging', license=ENIGMA,
        citation=CITE['enigma'] + ' Cite the ENIGMA working-group paper for each disorder.', status='new',
        what='How much thinner (−) or thicker (+) the cortex is in people with each disorder than in controls, from ENIGMA case–control meta-analyses.',
        caution='Cortex only (36 course regions from 30 independent atlas regions). Effects are small group averages and include medication and illness effects. Permission to publish is being confirmed with the ENIGMA Toolbox team.')

    fc_rows = read_csv(os.path.join(REL, 'connectivity', 'hcp_functional_connectivity_course43.csv'))
    fseeds = fc_rows[0][1:]
    fc = {s: [None] * len(regions) for s in fseeds}
    for r in fc_rows[1:]:
        for j, s in enumerate(fseeds):
            name = next((d for d, ms in members.items() if r[0] in ms), r[0])
            if name in regions:
                fc[s][regions.index(name)] = num(r[j + 1])
    # Every seed map carries a common brain-wide pattern (seeds far apart still correlate at a
    # median 0.52), so a correlation between two seed maps mostly reports that shared pattern.
    # Offer each seed map with the average of all seed maps removed as well, so what is left
    # is what is particular to the seed. The seed's own region stays blank.
    avg = []
    for i in range(len(regions)):
        vals = [fc[s][i] for s in fseeds if fc[s][i] is not None]
        avg.append(sum(vals) / len(vals) if vals else None)
    for s in list(fseeds):
        fc[s + ' (average removed)'] = [None if v is None or a is None else round(v - a, 5) for v, a in zip(fc[s], avg)]
    add('connectivity', 'Resting-state connectivity (HCP)', 'connectivity/hcp_functional_connectivity_course43.csv', fc,
        page='data/connectivity/', unit='correlation (z)', scale='sequential', license=HCP,
        citation=CITE['enigma'] + ' ' + CITE['hcp'], status='report-only',
        what='Group resting-state functional connectivity (HCP): how closely each region’s slow fMRI signal rises and falls with a seed region’s.',
        caution='For report topics only. HCP data: register at ConnectomeDB and accept the Open Access Data Use Terms before using this file.')

    bp = region_table(os.path.join(REL, 'rhythms', 'band_power.csv'), regions, members=members,
                      skip_cols=('structure_abbreviation', 'top_level_structure_name', 'atlas_source_region', 'match',
                                 'n_participants', 'status', 'class'))
    bands = {b: bp[b] for b in ('delta', 'theta', 'alpha', 'beta', 'gamma')}
    bands.update({b + ' (z across regions)': bp[b + '_z'] for b in ('delta', 'theta', 'alpha', 'beta', 'gamma')})
    # The five normalized log powers sum to 1 in every region, so they are pushed apart by
    # construction. Centered log-ratios (log of each band over the region's geometric mean
    # band) are the standard way to compare compositions (Aitchison 1982).
    clr = region_table(os.path.join(REL, 'rhythms', 'band_power_clr.csv'), regions, members=members,
                       skip_cols=('structure_abbreviation', 'top_level_structure_name', 'atlas_source_region',
                                  'n_participants', 'status', 'class'))
    bands.update({b + ' (centered log-ratio)': clr['clr_' + b] for b in ('delta', 'theta', 'alpha', 'beta', 'gamma')})
    add('rhythms', 'Rhythm maps (normative intracranial EEG, 5 bands)', 'rhythms/band_power.csv', bands,
        page='data/rhythms/', unit='normalized log band power', scale='sequential', license='LicenseRef-see-rhythms-README',
        citation=CITE['taylor'], status='module-2',
        what='Resting power in each frequency band on a log10 scale, normalized so the five bands of each contact sum to 1 (Taylor et al., 2022), from 21,598 intracranial contacts in 234 people, mapped to the course regions. Not the fraction of power in each band.',
        caution='Recorded in people with epilepsy, outside seizure-generating tissue. 18 of the 60 course regions have no data (gray).')

    # The brain map's label grid is numbered in released-region order, but the browser holds
    # values for the regions the site shows. Write the translation beside the grid so every
    # consumer (brainmap.js, the null-testing page, the Topic Finder) can map a label id to
    # the right value and the right name. names/rle_rows are left alone: the Python renderers
    # read values out of the released CSVs by those names.
    lookup_path = os.path.join(REL, 'region_pixel_lookup.json')
    lookup = json.load(open(lookup_path, encoding='utf-8'))
    pos = {r: i for i, r in enumerate(regions)}
    disp_for = {}
    for name in lookup['names']:
        d = next((m['display'] for m in merges if name in m['members']), name)
        disp_for[name] = d
    lookup['display_names'] = [disp_for[n] for n in lookup['names']]
    lookup['display_index'] = [pos.get(disp_for[n], -1) for n in lookup['names']]
    lookup['display_note'] = ('display_index[i] is the position of label id i+1 in the region list the '
                              'site shows; display_names[i] is what that label is called there. Several '
                              'label ids can share an index where display_merges folds regions together.')
    with open(lookup_path, 'w', newline='\n', encoding='utf-8') as fh:
        json.dump(lookup, fh, separators=(',', ':'), ensure_ascii=False)

    # newline='\n': without it Windows writes CRLF line ends, and the file no longer matches the release
    with open(os.path.join(REL, 'datasets.json'), 'w', newline='\n', encoding='utf-8') as fh:
        json.dump({'release': 'v2027.3', 'regions': regions,
                   'groups': {r: rmeta[r]['top_level_structure_name'] for r in regions},
                   'abbr': {r: rmeta[r]['structure_abbreviation'] for r in regions},
                   'datasets': datasets}, fh, indent=1, ensure_ascii=False)

    # Manifest of every file in the release
    rows = []
    for dirpath, _, files in os.walk(REL):
        for f in sorted(files):
            p = os.path.join(dirpath, f)
            rel = os.path.relpath(p, REL).replace(os.sep, '/')
            if rel == 'MANIFEST.csv':
                continue
            h = hashlib.sha256(open(p, 'rb').read()).hexdigest()
            rows.append([rel, os.path.getsize(p), h])
    rows.sort()
    with open(os.path.join(REL, 'MANIFEST.csv'), 'w', newline='\n', encoding='utf-8') as fh:   # LF, so Git never rewrites the bytes the checksums cover
        w = csv.writer(fh, lineterminator='\n')
        w.writerow(['file', 'bytes', 'sha256'])
        w.writerows(rows)
    print(f'{len(datasets)} datasets, {len(rows)} files in manifest')


if __name__ == '__main__':
    main()
