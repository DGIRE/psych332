# Pharmacology tables for PSYCH 332 Module 1

Built 7 December 2026 for the Module 1 experimental-approaches report (Experiment E6). All region tables use the 62 course regions in the order and spelling of `metadata.json` (column `Name`), so they join directly to `gene_expression.csv`, the gene repository and the other course tables.

## Sources and licenses

| Source | Version | What was taken | License |
|---|---|---|---|
| ChEMBL (EMBL-EBI) | ChEMBL 37 (released 1 May 2026), queried through the ChEMBL web services | ATC nervous-system drug list; curated drug mechanisms (efficacy targets); binding activities (pChEMBL) at human single-protein targets | CC BY-SA 3.0 |
| DGIdb 5.0 | "latest" interactions.tsv, downloaded 7 Dec 2026 | Drug–gene interaction claims for the same drugs, **only** from openly licensed sources: ChEMBL (v33 in DGIdb), Guide to Pharmacology (2024.1), PharmGKB, Drug Target Commons, FDA | per source: CC BY-SA 3.0 / CC BY-SA 4.0 / CC BY-SA 4.0 / CC BY 4.0 / public domain |
| Allen Human Brain Atlas | course gene repository (six-donor mean z) | expression of each target gene in the 62 course regions | Allen Institute terms of use |

Because ChEMBL and Guide to Pharmacology content is share-alike, these derived tables should be released under CC BY-SA. Keep them separate from the PET receptor table (CC BY-NC-SA 4.0). Cite ChEMBL (Zdrazil et al., 2024, doi:10.1093/nar/gkad1004), DGIdb (Cannon et al., 2024, doi:10.1093/nar/gkad1040) and, for Guide to Pharmacology rows, Harding et al. (2024, doi:10.1093/nar/gkad944).

The Guide to Pharmacology's own downloads and web services now require a free registered account. Its interactions are included here only through DGIdb.

## Files

| File | Rows × columns | Content |
|---|---|---|
| `cns_drugs_atc.csv` | 449 drugs | ChEMBL parent molecule, name, ATC codes, course drug class, ATC level-4 description, highest clinical phase, whether a curated mechanism exists, and number of target genes with mechanism and affinity data |
| `drug_targets_chembl_mechanisms.csv` | 1,464 drug–gene rows (273 drugs, 168 genes) | Curated efficacy targets: gene, UniProt accession, ChEMBL target, target type, action type (agonist, antagonist, inhibitor …), mechanism text and its references, `target_resolution` (single protein, or group where every member of a family or complex is listed), whether the gene is in the course repository, and its differential stability |
| `drug_binding_affinities_chembl.csv` | 2,654 drug–gene rows (229 drugs, 250 genes) | Median pChEMBL (−log10 molar Ki, Kd or IC50) over binding assays at human single-protein targets, with the number of measurements and documents, and whether the gene is also a curated target |
| `drug_gene_interactions_dgidb_open_sources.csv` | 2,879 rows (260 drugs, 600 genes) | DGIdb interaction claims from openly licensed sources, with interaction type, source, source version and source license |
| `drug_target_maps_by_course_region.csv` | 62 × 273 drugs | Mean expression z of all of a drug's curated targets, single-protein and group alike (corrected 11 December 2026; see `course_corrections_2026-12-11.csv`) |
| `drug_target_maps_genes_used.csv` | 273 drugs | The genes averaged for each map |
| `drug_class_target_maps_by_course_region.csv` | 62 × 12 classes | Mean of the drug maps in each class (a drug in two classes counts in both) |
| `antipsychotic_affinity_weighted_maps.csv` | 62 × 43 antipsychotics | Affinity-weighted target maps: targets within 2 log units (100-fold) of the drug's best affinity, weighted by 10^(pChEMBL − best) |
| `course_corrections_2026-12-11.csv` | 48 drugs | Each drug whose target list was corrected for the course, with the genes before and after and the reason, plus four drugs carrying a caution only |
| `antipsychotic_selectivity_index.csv` | 43 antipsychotics | Targets in the weighting window, pKi at DRD2 and HTR2A, D2 − 5-HT2A difference, and striatum (caudate, putamen, accumbens) minus cortex (39 regions) of the weighted map |

## Course drug classes (ATC)

Opioids N02A; Antimigraine N02C; Antiepileptics N03A; Anti-Parkinson N04A–C; Antipsychotics N05A (lithium is listed under N05AN); Anxiolytics N05B; Hypnotics & sedatives N05C; Antidepressants N06A; Psychostimulants & ADHD N06B; Anti-dementia N06D; Addiction N07B; Other nervous system N07X. Combination products were excluded.

## Cautions

- mRNA marks where a protein is made, not always where it acts. Transporter mRNA (*SLC6A4*, *SLC6A3*, *SLC6A2*) is confined to the brainstem and midbrain cell bodies, while the proteins that SSRIs and stimulants block sit at axon terminals (compare with the PET table).
- pChEMBL values pool assays from many laboratories and conditions; they rank affinities but do not give receptor occupancy at clinical doses.
- About 40% of ATC drugs (mostly older or regional products) have no curated ChEMBL mechanism. Some drugs, such as lithium, have no protein target in ChEMBL.
- Family and complex targets (for example GABA-A receptors, voltage-gated sodium channels) list every member gene, including subunits and channels that the drug does not act on in the brain.

## Corrections of 11 December 2026

The tables were checked drug by drug against FDA labels (openFDA) and the primary literature, and five faults were corrected; `course_corrections_2026-12-11.csv` lists every drug affected.

1. **Group targets were being dropped.** A drug's map used its curated group targets (receptor families, channel complexes) only when it had no single-protein target. Haloperidol, whose D2-like dopamine receptor entry is a group, was therefore mapped on 5-HT2A alone. All curated targets are now averaged together, which changes 19 drugs, among them haloperidol, chlorpromazine, olanzapine, loxapine, thioridazine, trifluoperazine, promazine, droperidol, pimozide, amoxapine, sertindole, mirtazapine, ergotamine, topiramate and orphenadrine.
2. **Benzodiazepines.** The high-affinity benzodiazepine site lies at an α(+)/γ2(−) interface, so classical benzodiazepines act on α1/2/3/5-β-γ2 receptors and not on α4-, α6- or δ-containing ones (Sieghart et al., 2012, doi:10.1111/j.1476-5381.2011.01779.x). For the benzodiazepine and benzodiazepine-related drugs the GABA-A group is now restricted to GABRA1/2/3/5, GABRB1/2/3 and GABRG2 (21 drugs). Barbiturates and neurosteroids keep the full subunit list, because they act at transmembrane sites that do not require γ2.
3. **Amisulpride and zimelidine** carried ChEMBL's "Serotonin (5-HT) receptor" group, which lists all 17 serotonin receptor genes. Amisulpride is now mapped on DRD2, DRD3 and HTR7: it has no measurable affinity at most serotonin receptors (5-HT2A Ki 8304 nM) and is a potent 5-HT7a antagonist (Abbas et al., 2009, doi:10.1007/s00213-009-1521-8). Zimelidine, the first selective serotonin uptake inhibitor, is now mapped on SLC6A4.
4. **Ezogabine** is mapped on KCNQ2–5. KCNQ1 lacks the conserved pore tryptophan that retigabine needs (Wang et al., 2018, doi:10.1085/jgp.201812014).
5. **Levodopa** had a single D3 agonist entry. It is the metabolic precursor of dopamine and acts after conversion, so it is mapped on DRD1–DRD5.

Four drugs keep their maps but carry a caution on the page: cannabidiol, valproic acid, tetrabenazine and proxibarbal.

## Correction of 25 December 2026 (v2027.3)

The drug, drug-class and affinity-weighted maps and the `striatum_minus_cortex` column were computed again after the probes of the gene repository were corrected (see `../README.md`). Targets, genes used, classes and affinities did not change.
