## mrna_vs_pet_spearman.csv — recomputed 14 December 2026

Does the gene map stand in for the protein map? For each PET tracer with a course gene, this
compares the mRNA map with the PET map, over all regions and over the 39 neocortical regions,
against the spatial null documented in `../spatial-nulls/README.md`. Regions sharing an
identical measurement are collapsed first. Gene values are the rebuilt ones (normalized within
structural class).

`holds_up` is **yes** only when the correlation survives the spatial null **both** across all
regions and inside the neocortex. Six of thirteen do:

| Receptor | Gene | rho (all) | rho (neocortex) | Holds up |
|---|---|---|---|---|
| 5-HT1A | HTR1A | 0.73 | 0.69 | yes |
| D2 | DRD2 | 0.69 | 0.71 | yes |
| MOR | OPRM1 | 0.60 | 0.87 | yes |
| M1 | CHRM1 | 0.57 | 0.43 | yes |
| CB1 | CNR1 | 0.43 | 0.71 | yes |
| 5-HT4 | HTR4 | 0.35 | 0.50 | yes |
| 5-HT2A | HTR2A | 0.71 | 0.49 | **no** — fails inside cortex (p = 0.10) |
| D1 | DRD1 | 0.44 | 0.29 | **no** — on the line inside cortex (p = 0.058) |
| alpha4beta2 | CHRNA4 | 0.35 | 0.32 | no |
| GABA-A bz | GABRA1 | 0.35 | 0.41 | no |
| NMDA | GRIN1 | -0.04 | 0.07 | no |
| 5-HT1B | HTR1B | -0.13 | -0.22 | no |
| 5-HT6 | HTR6 | -0.25 | -0.24 | no |

Recomputed 23 December 2026 with the corrected region masks of v2027.2. D1 was "yes" in v2027.1 (p = 0.046); on the same data
another draw of 1,000 random maps gives 0.053, so it was borderline before the correction and is now just past the line.

**5-HT2A is the one to look at.** It is the comparison the course has always used as the
worked example of mRNA standing in for protein, it has the second strongest correlation in the
table across all regions, and it is not significant once you restrict to cortex and test
against a spatial null. The strong whole-brain number is mostly the difference between cortex
and everything else, which both maps have for reasons that have nothing to do with 5-HT2A.

**What this means for the drug maps.** A drug-target map is the average of its targets' *mRNA*
maps. For seven of the thirteen receptors measured here, mRNA does not predict where the protein
is. A drug map is a map of where the genes for a drug's targets are transcribed, not a map of
where the drug binds, and for several important targets the two differ.
