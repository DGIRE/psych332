# PSYCH 332 data release v2027.3

Prepared 25 December 2026. The quizzes, their answer keys and every tool on the site read these files. Changes go into the next release (v2027.4 or later) and are listed in `CHANGELOG.md`.

## What changed from v2027.2

**One probe per gene everywhere, 25 December 2026.** The microarray has several probes for most genes, and the course uses one
per gene: the probe whose regional pattern agrees best between the six donors. When the z-scores were changed on 13–14 December 2026
(from all samples of a donor to samples of the same tissue-slab class), `gene_expression.csv` and `gene_structure_anchors.csv`
kept their probes, but the probes of `gene-repository/` were chosen again on the new z-scores. The two then disagreed in 23 of the
150 course genes: CHRNA5, DRD3, DRD1, CACNA1E, ADRA1D, HTR2A, HTR1F, KCNB1, HCN1, KCNH1, KCNA3, HTR3D, HTR3E, MAOA, SLC17A6, GABRA1,
GABRA2, GRIN1, GRIN2B, SST, TAC1, CCK and SNAP25. The repository now uses the original probes again, which are the ones its own
`index.json` and `metadata.json` describe.

- **Changed:** 2,569 of the 20,736 repository genes; the drug maps (130 of 273), drug-class maps (10 of 12), affinity-weighted
  antipsychotic maps (42 of 43) and the selectivity index; the surrogate maps of those three datasets. Many of the changes are
  small. The affinity-weighted maps change most, because the repository's DRD3 values came from a probe detected in 3% of samples.
- **Also brought up to date:** `rhythms/bridge_genes_by_source.csv`, `band_gene_correlations.csv`, `band_genome_rho.csv` and
  `band_top_genes.json`. They still held gene values with the z-scores from before 13 December.
- **Not changed:** the 150 course genes, the reference genes, fMRI, DTI, resting-state, PET, disorder and rhythm maps, and every
  correlation among them. Genome ranks on the Compare page move by less than one percentage point in the quiz comparisons.
- **Not recomputed:** the genome percentiles and drug-class tests in `pilot-analyses/`, which are for reference only.

Built from the raw Allen data by `tools/build_gene_repository.py` (new), then `build_data.py`, `build_surrogates.py --only drugs
drug-classes antipsychotics` and `build_data.py`. `tools/validate.py` now checks that both gene tables and the drug maps agree.

## What changed from v2027.1

**Masks corrected, 23 December 2026 (v2027.2).** The atlas labels each voxel with the finest structure drawn there, so
the masks of v2027.1, which used each structure's own label, held only what was left once its parts were outlined. Five
regions were incomplete: thalamus (6.1 of 21.1 cm³), amygdala (0.9 of 4.5), hypothalamus (0.1 of 2.6), fusiform gyrus
(19.3 of 35.4; the perirhinal part was missing) and putamen (12.9 of 13.4). Their
parts are now included, so these five rows of `fmri_functions.csv`, `receptors/pet_receptor_by_course_region.csv` and
`receptors/pet_tracer_coverage.csv` changed; every other value is the one published in v2027.1. The zona incerta is not in the
thalamus mask, because the course's Allen samples are of the dorsal thalamus. Rebuilt to match: `course_regions_62.nii.gz`,
`region_distances.json` and `region_resolution_flags.json` (the fusiform center moves 21 mm forward, the hypothalamus 8 mm, the
others under 2 mm), `fmri-maps/`, the fMRI and PET rows of the spatial null tests, the surrogate maps of the fMRI and PET
datasets, the fMRI tables in `rhythms/`, and two tables in `pilot-analyses/`. Gene, drug, DTI, resting-state, disorder and rhythm
values do not use these masks and are unchanged. Their surrogate maps were kept too, although five of the 60 region centers
they were generated with have moved.

Built by `tools/build_region_values.py`, `build_spatial_nulls.py`, `build_surrogates.py --only functions receptors`,
`build_fmri_derived.py`, `render_fmri_maps.py` and `build_data.py`, in that order (`build_data.py` also before the null tests).

## How the tables join

Every table uses the **62 course regions**, named exactly as in `metadata.json` (`region_names`). A table may cover fewer regions (DTI and connectivity 43; disorders 36 cortical; rhythms 42); missing regions are absent rows or empty cells, never zeros. `region_pixel_lookup.json` and `blank_brain_map.png` draw any 62-value map on the labeled Allen brain map.

## Datasets

| Source table | Dataset | Maps | Regions with data | License or terms |
|---|---|---|---|---|
| `metadata.json` | Course regions (Allen atlas) | 2 | 62 | `LicenseRef-Allen-Institute-Terms-of-Use` |
| `gene_expression.csv` | Gene expression (150 course genes) | 150 | 62 | `LicenseRef-Allen-Institute-Terms-of-Use` |
| `fmri_functions.csv` | fMRI functions (Neurosynth, 50 terms) | 50 | 62 | `ODbL-1.0` |
| `dti_connections.csv` | DTI wiring (HCP structural connectivity) | 43 | 43 | `LicenseRef-HCP-Open-Access-Data-Use-Terms` |
| `receptors/pet_receptor_by_course_region.csv` | PET receptors and transporters (18 maps) | 18 | 62 | `CC-BY-NC-SA-4.0` |
| `pharmacology/drug_target_maps_by_course_region.csv` | Drug target maps (curated targets) | 273 | 62 | `CC-BY-SA-4.0` |
| `pharmacology/drug_class_target_maps_by_course_region.csv` | Drug-class target maps (12 classes) | 12 | 62 | `CC-BY-SA-4.0` |
| `pharmacology/antipsychotic_affinity_weighted_maps.csv` | Antipsychotics weighted by binding affinity | 43 | 62 | `CC-BY-SA-4.0` |
| `disorders/enigma_thickness_by_course_region.csv` | Disorders: cortical thickness (ENIGMA, 8 disorders) | 8 | 36 | `LicenseRef-ENIGMA-permission-requested` |
| `connectivity/hcp_functional_connectivity_course43.csv` | Resting-state connectivity (HCP) | 43 | 43 | `LicenseRef-HCP-Open-Access-Data-Use-Terms` |
| `rhythms/band_power.csv` | Rhythm maps (normative intracranial EEG, 5 bands) | 10 | 42 | `LicenseRef-see-rhythms-README` |

`json/` holds the same values in the form the site reads, and `datasets.json` indexes them (title, units, license, citation). Both are generated by `python tools/build_data.py`; never edit them by hand.

## Other files

- `gene-repository/`: 20,736 genes (six-donor mean z × 1000, sharded by first letter) for "add any gene" and the genome rank.
- `gene_structure_anchors.csv`: 100 hidden reference genes used only for region structure (PCA, UMAP, clustering of brain areas).
- `gene-maps/`, `fmri-maps/`, `area-selection/`: map images used by the Data Explorer (ported from the 2026 site). New datasets are drawn in the browser instead. `dti-maps/` is kept for reference and download: since December 2026 the DTI explorer draws its own map, so that the seed region can be shown in violet rather than gray.
- `pilot-analyses/`: results from the Module 1 experimental approaches report (reference for answer keys and teaching notes).
- `MANIFEST.csv`: every file with its size and SHA-256 checksum. `python tools/validate.py` checks it.

## Documentation per dataset

`gene_expression_README.md`, `fmri_functions_README.md`, `dti_connections_README.md`, `pharmacology/README_pharmacology.md`, `rhythms/README.md`, and a `NOTICE.md` in each new folder.

## Displayed regions: 62 released, 60 shown

Every table in this release carries one row per **released** region, all 62 of the Allen
parcellation, so any value already cited from it stays valid and keeps its row.

The site shows **60**. The dentate, fastigial and interposed nuclei are built from the same
four Allen structures (12946-12949, `Dt`), so every Allen-derived dataset here gives all three
the same value: one measurement recorded three times, not three that agree. Counting it three
times inflates the cerebellum's weight in any average and raises the correlation between any
two maps. The three are therefore shown and analyzed as one region, **cerebellar nuclei**.

The merge is declared in `metadata.json` under `display_merges`, with its members, display
name and the counts on both sides. `tools/build_data.py` reads it and applies it when building
`json/*.json` and `datasets.json`, averaging the members' values (exact here, since they are
identical). `region_distances.json`, `duplicate_regions.json` and `region_resolution_flags.json`
are indexed to the 60 displayed regions. Delete the `display_merges` entry and rebuild to get
all 62 back.

Five further sets of regions hold identical values in *some* datasets, because the structural
connectivity, ENIGMA disorder and iEEG rhythm sources map several course regions onto one
region of their own atlas: fusiform/occipito-temporal gyrus; inferior/superior occipital gyrus;
orbital/posterior orbital gyrus; planum polare/planum temporale/superior temporal gyrus; and superior
frontal/superior rostral gyrus. These hold genuinely different values in the gene and fMRI data,
so they stay separate regions and are collapsed only inside the datasets where they repeat; the
groups are listed per dataset in `duplicate_regions.json`.

## Spatially matched random maps for every map

`spatial-nulls/surrogates/` holds 200 variogram-matched surrogate maps (BrainSMASH 0.11.0;
Burt et al., 2020) for each of the 503 distinct maps the Compare page offers, so every pairing
gets a spatial p-value: how often a random map with the same values and the same smoothness
correlates as strongly. Each map's surrogates are generated over the regions it covers, after
merging regions that share one measurement in that dataset. Because the surrogates rearrange
the map's own values, each is stored as one byte per unit (the position of its value in the
map's sorted unit values), 5.4 MB in all; `index.json` lists, for every map name, the merged
units and where its bytes start. Maps that are identical (drugs sharing a target list,
connectivity seeds sharing an atlas region) share one set. `tools/build_surrogates.py`
regenerates the files; seeds are fixed per map, so a rebuild reproduces them.

Checked against the existing 1,000-surrogate tests on 300 gene-against-fMRI and gene-against-PET
comparisons: every correlation matched, and the two agreed on p < 0.05 for 88% of them, the
200-surrogate test being slightly more conservative (27% significant against 32%). Most
disagreements sit near 0.05, where 200 surrogates resolve p to about ±0.015.

**Random maps over the regions compared (added 14 December 2026).** Whole-brain surrogates cut
down to a subset of regions keep the whole-brain smoothness, which is dominated by the contrast
between cortex and the rest, and are too rough within the subset, so they give p-values that are
too small. Each map therefore also has 200 surrogates generated over its cortical regions only
(`<dataset>.cortex.bin`) and over its regions outside the cortex (`<dataset>.sub.bin`, where
there are at least ten), listed under `variants` in `index.json` (5.2 MB more). The Compare page
and the dataset-against-dataset panels use only surrogates generated over the regions actually
compared, give or take a tenth; where neither map has such surrogates (DTI, connectivity and
rhythm maps outside the cortex, which cover six or seven regions there) the p-value falls back to
the effective-sample-size approximation and says so.

The answer also depends on whose surrogates are used. HTR2A against the 5-HT2A PET map over the
39 neocortical regions (ρ = 0.49) gives p = 0.005 with surrogates of HTR2A and p = 0.095 with
surrogates of the PET map, the latter matching the release's own test (0.092,
`pilot-analyses/mrna_vs_pet_spearman.csv`). Where both maps have surrogates, both are tested and
the larger p-value is reported, so the result does not depend on which map is A.

