# Spatial null tests (built 14 December 2026)

Every p-value the site reports for a correlation between two brain maps now comes in two
forms, and both are in `gene_map_null_tests.csv`.

`p_independent` is the ordinary parametric p-value for a Spearman correlation. It assumes
the 62 course regions are 62 independent observations. They are not: neighboring regions
have similar values in every dataset here, so this p-value is too small, often by a lot.

`p_spatial` compares the observed correlation against 1,000 surrogate maps that have the
same spatial autocorrelation as the real map but are otherwise random (variogram matching,
Burt et al. 2020, as implemented in brainsmash 0.11.0 `Base` with `resample=True`). This is
the null a correlation between two brain maps should be tested against.

`n_effective` is the Clifford-Dutilleul effective sample size computed from the correlograms
of the two maps: how many independent observations the regions are worth. The median over
all 11,400 pairs is 31.1.

## What the two tests disagree about

Over all 11,400 gene-against-map pairs:

| | significant at p < 0.05 |
|---|---|
| assuming the regions are independent | 44.4% |
| allowing for spatial autocorrelation | 26.7% |

40.1% of the correlations that look significant under the independence assumption do not
survive the spatial null. 18 go the other way. By family: fMRI 46.4% to 26.6%, PET 47.1% to
33.2%, disorders 25.3% to 13.1%.

Strength of correlation is what decides it. The smallest |rho| that survives is 0.249; of
pairs with |rho| >= 0.5, 90.5% survive, and of those with |rho| >= 0.6, 98.3% do.

## How the regions were counted

Regions that carry an identical measurement are averaged to one observation before testing,
because three regions sharing one measurement are one observation, not three. The dentate,
fastigial and interposed nuclei share Allen samples in the gene, fMRI and PET tables; the
disorder table groups regions that ENIGMA measures as one. This leaves 60 regions for the
PET tests, 53 for the fMRI tests (see below) and 29 or 31 for the disorder tests (column `n_regions`), which also drop regions ENIGMA does
not cover. The live Compare page merges regions with `duplicate_regions.json`, which lists five
disorder groups covering 11 regions (30 units for maps that cover every ENIGMA region), so its
counts can differ from this table by one.

## fMRI rows rebuilt, 16 December 2026

Seven regions (retrosplenial and subcallosal cingulate gyri, the cerebellar nuclei, the
parolfactory and paraterminal gyri, the substantia innominata and the superior rostral gyrus)
had no clean mask in the fMRI atlas and kept older point-sampled, thresholded values that
sat near zero in every term. They were removed from the fMRI data, and the 7,500 gene-against-fMRI
rows were recomputed over the remaining 53 regions with 1,000 new surrogates of each fMRI map
(same method; checked against the original rows on unchanged maps). The 200 shipped surrogates
of every fMRI map were regenerated over the same 53 regions. All summary figures above include
the rebuilt rows.

## fMRI and PET rows rebuilt, 23 December 2026 (v2027.2)

The region masks of the thalamus, amygdala, hypothalamus, fusiform gyrus and putamen were completed (see `../README.md`), which
changed the fMRI and PET values of those five regions and the distances to them. All 7,500 fMRI and 2,700 PET rows were
recomputed with new surrogates by `tools/build_spatial_nulls.py`. The script used for v2027.1 was not kept, so this one was
checked against it first: on v2027.1's data it gives the same correlation for all 10,200 pairs, and p-values that differ by a
median of 0.008 (largest 0.076), the size expected from drawing other random maps. Disorder rows are those of v2027.1.

## Distances

Euclidean distance between region centroids in MNI space. 53 centroids come from
`course_regions_62.nii.gz`; the nine regions that have no volume in that atlas take the mean
coordinate of their Allen samples.

## Files

| File | What it holds |
|---|---|
| `gene_map_null_tests.csv` | one row per gene-against-map pair: rho, both p-values, region count, effective n |
| `gene_map_null_tests.json` | the same values keyed gene -> family -> target, which the pages read |

Rebuild with `python3 tools/build_spatial_nulls.py` whenever an fMRI or PET map in the release changes.

Burt, J. B., Helmer, M., Shinn, M., Anticevic, A., & Murray, J. D. (2020). Generative
modeling of brain maps with spatial autocorrelation. *NeuroImage*, 220, 117038.
https://doi.org/10.1016/j.neuroimage.2020.117038

Clifford, P., Richardson, S., & Hemon, D. (1989). Assessing the significance of the
correlation between two spatial processes. *Biometrics*, 45, 123-134.
https://doi.org/10.2307/2532039
