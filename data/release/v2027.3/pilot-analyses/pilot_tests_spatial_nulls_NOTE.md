## pilot_tests_spatial_nulls.csv — recomputed 14 December 2026

These seven values shipped in earlier releases with no record of the null model behind them.
They have been recomputed under the method documented in `../spatial-nulls/README.md`:
variogram-matched surrogate maps (brainsmash 0.11.0, 1,000 surrogates), regions sharing an
identical measurement collapsed to one observation, and the gene values from the rebuilt
table (normalized within structural class, 14 December 2026).

Two things changed at once, so neither column is comparable with the old file on its own:
the gene values changed, which moves `rho`, and the null model is now documented, which
moves `p_spatial`.

| Test | old rho | new rho | old p_spatial | new p_spatial |
|---|---|---|---|---|
| PVALB vs "vision" (neocortex) | 0.731 | 0.453 | 0.073 | 0.293 |
| OXTR vs "social" (neocortex) | 0.556 | 0.361 | 0.010 | **0.308** |
| DRD2 vs "reward" (all regions) | 0.574 | 0.508 | 0.066 | **0.005** |
| HTR2A vs 5-HT2A PET | 0.814 | 0.710 | 0.001 | 0.001 |
| OPRM1 vs MOR PET | 0.636 | 0.582 | 0.012 | 0.001 |
| PVALB vs depression thinning | 0.739 | 0.694 | 0.001 | 0.003 |
| PVALB vs epilepsy thinning | -0.616 | -0.587 | 0.001 | 0.031 |

Two results reverse. **OXTR against "social"** was significant and is no longer: it is the
clearest case on the site of a correlation that looked real under one set of choices and does
not hold under better ones. **DRD2 against "reward"** goes the other way.

The `pct_genes_weaker` column of the old file has been dropped: it compared the correlation
against the other course genes, which is a different question from the one the spatial null
answers, and keeping both in one table invited them to be read as two versions of the same test.

`p_independent` replaces `p_parametric` under a clearer name: it is the p-value you get if you
assume the regions are independent observations.

**Recomputed 23 December 2026 (v2027.2)** by `tools/build_fmri_derived.py`, with the fMRI table that leaves out the seven regions
without a mask (16 December) and the corrected masks. The CSV holds these values; the table above is the 14 December comparison.
PVALB vs "vision" (neocortex, n = 34): rho 0.550, p = 0.18. OXTR vs "social" (neocortex, n = 34): rho 0.635, p = 0.055.
DRD2 vs "reward" (n = 53): rho 0.535, p = 0.022. HTR2A vs 5-HT2A PET: rho 0.710, p = 0.001. OPRM1 vs MOR PET: rho 0.601, p = 0.002.
