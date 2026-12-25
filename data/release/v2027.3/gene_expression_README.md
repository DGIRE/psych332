# Gene expression data (rebuilt December 2026)

`gene_expression.csv` holds Allen Human Brain Atlas microarray expression for **150 genes** in the **62 course regions**; `gene-repository/` holds the same values for **20,736 genes** (every gene on the array with a usable probe), which students can add one at a time on the Data Analysis page ("Add a gene"). `gene_structure_anchors.csv` holds 100 hidden reference genes used only to stabilize region-level structure (see below).

## Method

1. **Data.** Allen Human Brain Atlas normalized microarray data for all six donors (H0351.2001, .2002, .1009, .1012, .1015, .1016; 3,702 tissue samples; 58,692 probes), downloaded from human.brain-map.org.
2. **Z-scores, within tissue-slab class.** Within each donor, each probe is z-scored (mean 0, SD 1) **separately within each of the three Allen tissue-slab classes** given by the `slab_type` of each sample: cerebrum (`CX`: cortex together with the deep forebrain cut from the same slabs, such as striatum, pallidum, thalamus, hypothalamus, hippocampus and amygdala; 2,748 samples), brainstem (`BS`, 586) and cerebellum (`CB`, 368). **Correction, 16 December 2026:** this step was previously described as cortex / subcortex-and-brainstem / cerebellum and as equivalent to abagen's `norm_structures=True`. It is neither: the released values are centered on the three slab classes (the sample-weighted mean of each gene over the cerebral regions is near 0, SD across genes 0.058; over cortex alone it is not, SD 0.307), and abagen groups samples by ontology (cortex; subcortex and brainstem; cerebellum). The consequence is that deep forebrain regions are scored against a cerebral reference that is mostly cortex, so a cortex-against-deep-forebrain contrast remains in every gene map. A future release may switch to ontology-based classes. It replaced a single z-score taken across all of a donor's samples on 14 December 2026. The earlier choice built a cortex-against-everything-else gradient into every gene, because 74% of the Allen samples come from cerebral slabs, most of them cortex: averaged over the 150 genes the cortex-minus-rest difference was +0.225 z, and it is +0.102 z now (reduced, not removed, because cortex and the deep forebrain still share one reference). The two versions correlate at a median of 0.918 per gene, 62 of the 150 genes fall below 0.9 and the weakest is 0.63, and 23.6% of the 11,175 gene-against-gene correlations change sign. What makes this the consequential step is not the size of the change but that it is shared: 74% of the variance in the change is a single component, and 65% of genes shift the same way along the cortex-against-rest axis, so the distortion it removes was common to every gene at once. See `/learn/binned-z-scores/` for what the choice does and why it matters more than any other step here.
3. **Regions.** A sample belongs to a course region when one of its Allen ontology structures (the sample's own structure or any ancestor) is a structure listed for that region's Brain Map IDs in `brain_df.csv`. When a sample matches several regions it goes to the most specific match. **Correction, 14 December 2026:** Allen structure 4269 is `LIG`, the long insular gyri. It had been listed in `brain_df.csv` under the lingual gyrus as well as the insula, because the lingual gyrus is `LiG` (structure 4191) and the two abbreviations differ only in case. 22 insula samples were therefore averaged into the lingual gyrus, which has 69 samples of its own. The lingual gyrus row of every gene map changed when this was corrected, by up to 0.35 z; no other region was affected, and this was the only such collision among the 693 structure entries. The dentate, fastigial and interposed nuclei are listed with the same structures, so they share samples and have identical values.
4. **One probe per gene.** Among the gene's probes detected above background in at least 50% of samples (Allen present/absent calls, all donors), the probe with the highest *differential stability* is used: the mean Spearman correlation of its 62-region profile between the 15 pairs of donors (Hawrylycz et al., 2015). Stability is computed on z-scores taken over all of a donor's samples, as when the probes were first chosen, and the same probe is used in every table. If no probe passes detection, the most stable probe is used and the gene is flagged.
5. **Region value.** Mean of the probe's z-scores over each donor's samples in the region, then the mean over the donors that have samples there. Values are rounded to 3 decimals.

**Reading a value:** 0 = the gene's average level in the same donor's samples from the same tissue-slab class (cerebrum, brainstem or cerebellum); +1 = one standard deviation above it. For cortical and deep forebrain regions the reference is the cerebrum, which is mostly cortex. Values compare regions *within* a gene; they do not say that one gene is expressed more than another.

**Sample counts:** `metadata.json` gives `n_allen_samples` (all donors) and `n_allen_donors` for each region. Median 44 samples per region; 48 regions have samples from all six donors. The lingual gyrus count is 69 from 14 December 2026 (see the correction above). Thin regions (under 10 samples): paraterminal gyrus (1), occipital pole (3), piriform cortex (3), parolfactory gyri (8), posterior orbital gyrus (8), subcallosal cingulate gyrus (8), superior rostral gyrus (9).

**Region groups:** `top_level_structure_name` sets each region's color and its place in the anatomical ordering on the Data Analysis page. Piriform cortex is grouped with the temporal lobe (Allen files it only under "brain"), and mesencephalon has the abbreviation MES (changed 5 December 2026).

**Quality:** `metadata.json` → `gene_info` gives, for each of the 150 genes, the probe used, its differential stability and the fraction of samples in which it is detected. Stability above about 0.5 means the regional pattern is reproducible across donors; below 0.2 the pattern is mostly noise. All 45 genes added in December 2026 have stability ≥ 0.5 and are detected in ≥ 50% of samples. 25 of the original 105 genes have weak data, with stability below 0.2 or detection in fewer than half the samples (many are expressed mainly outside the brain): DRD4, CHRNA5, CHRNA9, ENTHD1, HTR1B, ADRB3, CHRNA1, ADRA2B, DRD3, HTR1D, HTR3A, CACNA1S, KCNQ4, CHRNE, CHRNB3, CHRNB4, CHRNG, KCNA10, HTR6, SCN5A, HTR2B, HTR3D, HTR3E, KCNA7, CHRND.

This replaces the earlier table, whose processing was not recorded and could not be reproduced (per-gene correlation with the rebuilt values: median r 0.72).

## The 150 genes

**Original 105 (receptors and ion channels):** DRD4, KCNQ1OT1, CACNA1H, HCN4, CHRNA5, KCNH6, CHRM2, SCN1A, KCNA6, HCN2, KCNH8, CHRM4, ADRB2, CHRFAM7A, CHRM1, CHRNA7, CHRNA9, SCN9A, CACNA1I, HTR2C, ENTHD1, DRD5, HTR1B, HTR3C, KCNQ1DN, HCN3, CHRNB2, ADRB3, KCNQ1, CHRM5, CHRNA1, HTR7, KCNA5, CHRNB1, ADRA2B, DRD2, DRD3, HTR1D, HTR1E, KCNH4, ADRB1, DRD1, ADRA2C, HTR4, HTR3A, CACNA1E, CACNA1S, ADRA2A, KCNH5, ADRA1D, KCNA4, KCNQ3, CACNA1C, KCNQ4, HTR1A, ADRA1B, KCNB2, CHRM3, HTR2A, HTR1F, HTR3B, KCNB1, KCNH3, CACNA1F, KCNQ5, HCN1, SCN8A, CACNA1D, KCNH1, SCN2A, KCNQ2, KCNA1, CACNA1B, KCNH2, KCNAB3, KCND3, CACNA1A, CHRNE, CHRNA10, CHRNB3, CHRNB4, CHRNG, KCNA2, KCNA10, KCNA3, KCNC3, KCNC4, CACNA1G, KCNH7, HTR5A, HTR6, SCN3A, SCN5A, ADRA1A, HTR2B, HTR3D, HTR3E, KCNA7, CHRND, KCND1, CHRNA6, CHRNA2, CHRNA3, CHRNA4, KCND2.

**Added December 2026 (45):**

| Group | Genes |
|---|---|
| Monoamine synthesis and breakdown | TH, MAOA, MAOB |
| GABA and glutamate | GAD1, GAD2, SLC17A7, SLC17A6, GABRA1, GABRA2, GRIN1, GRIN2A, GRIN2B, GRIA1 |
| Acetylcholine | ACHE |
| Neuropeptides and hormones | OXT, OXTR, NPY, CRH, POMC, SST, VIP, PENK, TAC1, CCK |
| Stress hormone signalling | NR3C1, FKBP5 |
| Opioid and cannabinoid | OPRM1, CNR1 |
| Plasticity and learning | BDNF, CREB1, ARC, FOS |
| Psychiatric and developmental risk | DISC1, NRG1, FOXP2, CNTNAP2, SHANK3 |
| Neurodegeneration | APOE, SNCA, MAPT, HTT |
| Cell-type markers | PVALB, GFAP, SNAP25 |
| Circadian | CLOCK |

## Hidden reference ("anchor") genes for region structure

**Why.** The 150 course genes were chosen for teaching, not to sample the genome evenly (most are receptors and ion channels). When brain areas are compared with each other on gene data, a hand-picked set can misplace some regions. Measured against the 9,186 other stable genes (stability ≥ 0.5, detected in ≥ 50% of samples) as a stand-in for the whole genome, the 150 genes alone get the broad picture right but distort the finer structure:

| Gene set | Region similarity (rank r) | Top-3 PCA layout (RV) | Clusters, 6 groups (ARI) | Clusters, 8 groups (ARI) |
|---|---|---|---|---|
| 150 course genes | 0.985 | 0.947 | 0.886 | 0.81 |
| 150 course genes + 100 reference genes | 0.998 | 0.991 | 1.0 | 1.0 |

(1 = identical to the genome-wide result. RV compares the regions' positions on the first three principal components; ARI compares average-linkage clusterings on correlation distance.) The regions the course genes represented worst were cerebellar cortex (0.64 → 0.94), hippocampus (0.80 → 0.98), piriform cortex (0.88 → 1.00), claustrum (0.90 → 0.99): each number is the correlation of the region's similarity profile with the genome-wide one, before → after adding the reference genes.

**How they were chosen.** From the stable genes not in the course set, genes were added one at a time, each time taking the gene that brought the 62 × 62 region-correlation matrix of (course genes + chosen genes) closest to that of all stable genes (least squares). One hundred genes reach the genome-wide result within measurement noise; more add little. The check above uses only stable genes that were *not* candidates or course genes, so it is not the data the genes were selected on. The genes were picked for their regional patterns, not their biology, so many are housekeeping or little-studied genes (11 are uncharacterized transcripts such as LOC400590).

**How the website uses them.** `gene_structure_anchors.csv` holds their values for the 62 regions (computed exactly like `gene_expression.csv`); `metadata.json` lists them under `anchor_genes`. On the Data Analysis page they are added, as extra z-scored columns, only when brain areas are compared on gene data:

- PCA of brain areas: fitted on course + reference genes; the biplot and loadings show course genes only.
- PCA and UMAP with genes as points: reference genes take part in the fit but are not drawn.
- UMAP of brain areas: fitted on course + reference genes.
- Clustergram: brain areas (rows) are clustered on course + reference genes; the columns, their dendrogram and the heatmap show course genes only.

They never appear in the gene menu, Gene Explorer, Structure Selector ranking, expression heatmap or Brain Explorer. Genes a student adds with "Add a gene" join both the visible set and the structure calculation. If the file is missing, the page falls back to the course genes alone.

**Speed.** The page's PCA (exact eigen-decomposition in the smaller dimension), clustering (typed distance matrix) and UMAP neighbor search were rewritten for speed; results are identical to the previous code (same variance explained and components, same dendrograms for every metric and linkage, same UMAP layout for a given seed). Each panel computes in well under half a second with the reference genes included.

**Reference genes (100):** CNOT1, LOC400590, ZNF174, RPL23A, ADIPOR1, TPT1, CALM2, RPL13A, ZNF397OS, OSBP, CNBP, PPP1R8, C19orf24, POLR3K, MMGT1, LRRC68, LPIN1, UBE2E3, NCK1, AP4S1, C7orf73, RAB2B, CSRP2BP, PHKA1, ZNF184, LEPR, MARCH9, GMNN, DAGLB, C18orf51, UBE3A, OSBPL9, POLR2H, C15orf38, LMO4, SERPINB6, ZNF346, VASP, RTF1, ANKFY1, C11orf95, STK4, PELI2, IL6ST, NUPL2, C20orf82, CCKBR, SAV1, BRK1, RBPMS, CDC123, JOSD2, ADM, MTR, CENPN, H2AFV, ZNF839, FADS3, WDR19, CLGN, COL9A3, HIST2H2AC, BCLAF1, SUZ12, INPP5F, C18orf1, NEIL1, HIST2H2AB, MTCH1, SEC61A2, VIPR1, ATOH7, FHL1, C1orf54, TMEM106C, APPL2, LOC100289230, HBQ1, MAPK1IP1L, SGMS1, EXTL2, C1orf144, RABL2A, RILPL1, ERLIN2, DPY19L2P2, TNFRSF12A, CAPNS1, KIAA1712, ZFP36L1, DBNDD2, WDR46, BCAT1, CPNE3, ATP8A2, RTN1, CRIP2, IFITM1, DDHD2, USP38.

## Gene repository (`gene-repository/`)

- `index.json`: region order, and for each gene: symbol, name, differential stability, fraction detected, shard letter.
- `genes_<letter>.json`: values for genes starting with that letter, as integers = z × 1000, in the region order of `index.json` (`genes_0.json` holds symbols starting with a digit).
- Built with exactly the method above, so a repository gene and a base gene are directly comparable; the 150 base genes have identical values in both places. **Correction, 25 December 2026 (v2027.3):** in v2027.1 (from 13 December) and v2027.2 this was not true for 23 of the 150 genes, because the repository used other probes; see `README.md`.

## Citation

Hawrylycz, M. J., et al. (2012). An anatomically comprehensive atlas of the adult human brain transcriptome. *Nature*, 489, 391–399. https://doi.org/10.1038/nature11405

Hawrylycz, M., et al. (2015). Canonical genetic signatures of the adult human brain. *Nature Neuroscience*, 18, 1832–1844. https://doi.org/10.1038/nn.4171

Method follows the recommendations of Arnatkevičiūtė, Fulcher & Fornito (2019), *NeuroImage*, 189, 353–367. https://doi.org/10.1016/j.neuroimage.2019.01.011
