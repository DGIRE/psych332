## mrna_vs_pet_spearman.csv — recomputed 14 December 2026

Does the gene map stand in for the protein map? For each PET tracer with a course gene, this
compares the mRNA map with the PET map, over all regions and over the 39 neocortical regions,
against the spatial null documented in `../spatial-nulls/README.md`. Regions sharing an
identical measurement are collapsed first. Gene values are the rebuilt ones (normalised within
structural class).

`holds_up` is **yes** only when the correlation survives the spatial null **both** across all
regions and inside the neocortex. Seven of thirteen do:

| Receptor | Gene | rho (all) | rho (neocortex) | Holds up |
|---|---|---|---|---|
| 5-HT1A | HTR1A | 0.75 | 0.68 | yes |
| D2 | DRD2 | 0.69 | 0.71 | yes |
| M1 | CHRM1 | 0.59 | 0.43 | yes |
| MOR | OPRM1 | 0.58 | 0.87 | yes |
| D1 | DRD1 | 0.45 | 0.29 | yes |
| CB1 | CNR1 | 0.43 | 0.71 | yes |
| 5-HT4 | HTR4 | 0.35 | 0.47 | yes |
| 5-HT2A | HTR2A | 0.71 | 0.49 | **no** — fails inside cortex (p = 0.09) |
| GABA-A bz | GABRA1 | 0.33 | 0.36 | no |
| alpha4beta2 | CHRNA4 | 0.33 | 0.31 | no |
| NMDA | GRIN1 | -0.02 | 0.08 | no |
| 5-HT1B | HTR1B | -0.15 | -0.22 | no |
| 5-HT6 | HTR6 | -0.24 | -0.24 | no |

**5-HT2A is the one to look at.** It is the comparison the course has always used as the
worked example of mRNA standing in for protein, it has the second strongest correlation in the
table across all regions, and it is not significant once you restrict to cortex and test
against a spatial null. The strong whole-brain number is mostly the difference between cortex
and everything else, which both maps have for reasons that have nothing to do with 5-HT2A.

**What this means for the drug maps.** A drug-target map is the average of its targets' *mRNA*
maps. For six of the thirteen receptors measured here, mRNA does not predict where the protein
is. A drug map is a map of where the genes for a drug's targets are transcribed, not a map of
where the drug binds, and for several important targets the two differ.
