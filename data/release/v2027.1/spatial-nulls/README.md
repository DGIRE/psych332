# Spatial null tests (built 14 December 2026)

Every p-value the site reports for a correlation between two brain maps now comes in two
forms, and both are in `gene_map_null_tests.csv`.

`p_independent` is the ordinary parametric p-value for a Spearman correlation. It assumes
the 62 course regions are 62 independent observations. They are not: neighbouring regions
have similar values in every dataset here, so this p-value is too small, often by a lot.

`p_spatial` compares the observed correlation against 1,000 surrogate maps that have the
same spatial autocorrelation as the real map but are otherwise random (variogram matching,
Burt et al. 2020, as implemented in brainsmash 0.11.0 `Base` with `resample=True`). This is
the null a correlation between two brain maps should be tested against.

`n_effective` is the Clifford-Dutilleul effective sample size computed from the correlograms
of the two maps: how many independent observations the 60 regions are worth. The median over
all 11,400 pairs is 34.4.

## What the two tests disagree about

Over all 11,400 gene-against-map pairs:

| | significant at p < 0.05 |
|---|---|
| assuming the regions are independent | 41.2% |
| allowing for spatial autocorrelation | 22.6% |

45.4% of the correlations that look significant under the independence assumption do not
survive the spatial null. 11 go the other way. By family: fMRI 41.6% to 20.1%, PET 47.3% to
33.7%, disorders 25.3% to 13.1%.

Strength of correlation is what decides it. The smallest |rho| that survives is 0.227; of
pairs with |rho| >= 0.5, 92.7% survive, and of those with |rho| >= 0.6, 98.8% do.

## How the regions were counted

Regions that carry an identical measurement are averaged to one observation before testing,
because three regions sharing one measurement are one observation, not three. The dentate,
fastigial and interposed nuclei share Allen samples in the gene, fMRI and PET tables; the
disorder table has four such groups covering nine regions. This leaves 60 regions for the
fMRI and PET tests and 29 or 31 for the disorder tests, which also drop regions ENIGMA does
not cover.

## Distances

Euclidean distance between region centroids in MNI space. 53 centroids come from
`course_regions_62.nii.gz`; the nine regions that have no volume in that atlas take the mean
coordinate of their Allen samples.

## Files

| File | What it holds |
|---|---|
| `gene_map_null_tests.csv` | one row per gene-against-map pair: rho, both p-values, region count, effective n |
| `gene_map_null_tests.json` | the same values keyed gene -> family -> target, which the pages read |

Rebuild with `python3 tools/build_spatial_nulls.py` whenever any map in the release changes.

Burt, J. B., Helmer, M., Shinn, M., Anticevic, A., & Murray, J. D. (2020). Generative
modeling of brain maps with spatial autocorrelation. *NeuroImage*, 220, 117038.
https://doi.org/10.1016/j.neuroimage.2020.117038

Clifford, P., Richardson, S., & Hemon, D. (1989). Assessing the significance of the
correlation between two spatial processes. *Biometrics*, 45, 123-134.
https://doi.org/10.2307/2532039
