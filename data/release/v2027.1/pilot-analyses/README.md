# Pilot analyses

**License or terms:** CC BY 4.0 (results); cite the underlying datasets.

**Cite:** PSYCH 332 Module 1 experimental approaches report (December 2026).

**What it is:** Spatial-null tests, disorder against PVALB and SST, mRNA against PET agreement, follow-up tests and the Hess et al. (2018) replication. Reference for answer keys and teaching notes, not site data.

**Note of 11 December 2026:** `pharm_class_vs_disorder_tests.csv` was computed before the drug target tables were corrected (see `../pharmacology/README_pharmacology.md`), so its drug-class correlations are those of the old class maps. Recomputed on the corrected maps over the 36 cortical regions the two tables share, the correlations move a little but keep their sign and their standing: antipsychotics against schizophrenia −0.55 → −0.52 (p = 0.001), antidepressants against major depression −0.60 → −0.51 (p = 0.002), antiepileptics against bipolar −0.36 → −0.33 (p = 0.05), antiepileptics against epilepsy +0.27 → +0.21, ADHD drugs against ADHD −0.12 → −0.09 and antidepressants against OCD −0.17 → −0.07 (all three not significant, as before). The spatial-null columns were not recomputed.

**Changes made for the course:** values were matched to the 62 course regions (names and order as in `../metadata.json`); see the release README and the build report.

**Files:** `disorder_vs_pvalb_spatial_nulls.csv`, `followup_tests_enigma.csv`, `hess2018_replication_genes.csv`, `hess2018_small_n_null.csv`, `mrna_vs_pet_spearman.csv`, `pharm_class_vs_disorder_tests.csv`, `pilot_tests_spatial_nulls.csv`
