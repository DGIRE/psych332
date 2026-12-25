# Rhythm Explorer data (Module 2)

Data for the band and rhythm parts of the proposed Module 2 pages: the **Rhythm Explorer** (Step 4), the **Rhythm Atlas** (Structure Selector, Band Explorer, heatmap, PCA/UMAP, clustergram) and the **Rhythm–Gene Explorer** (links to Module 1 genes, fMRI terms and DTI). Built 6 December 2026. The layout and content follow *Module 2 Website Proposal.docx* (4 December 2026).

Everything uses the same **62 course regions**, names and row order as the Module 1 files (`gene_expression.csv`, `fmri_functions.csv`, `metadata.json`). That means the Module 1 hover, click-to-mark and jump-button code works unchanged.

## Files

| File | What it holds | Used by |
|---|---|---|
| `band_power.csv` | Normalized log band power in 5 bands for all 62 course regions (blank where there is no value), with SD, z-score, source region and participant count | Structure Selector, Band Explorer, heatmap, PCA/UMAP, clustergram, Rhythm Explorer |
| `band-maps/{band}_expression_map.png` | One Allen map per band (delta, theta, alpha, beta, gamma), drawn exactly like the fMRI maps | Band Explorer, Rhythm Explorer thumbnails |
| `band_gene_correlations.csv` | Each band against each of the 150 course genes | Rhythm–Gene Explorer |
| `band_fmri_correlations.csv` | Each band against each of the 50 fMRI terms | Rhythm–Gene Explorer (fMRI tab) |
| `band_genome_rho.csv` | Each band against all 20,736 genes in `gene-repository/`, with each gene's genome-wide rank | "Beats X% of genes" for any gene, including genes added with "Add a gene" |
| `band_top_genes.json` | The 20 most positive and 20 most negative genes genome-wide for each band, for all genes and for well-measured genes only | "Genes that follow this band most closely" list |
| `bridge_source_regions.csv` | The 36 independent atlas source regions: band values, member course regions, neocortex or deep | Scatter plots (one point per source region) |
| `bridge_genes_by_source.csv` | The 150 course genes averaged over each source region's course regions (36 × 150) | Scatter plots |
| `bridge_fmri_by_source.csv` | The 50 fMRI terms averaged the same way (36 × 50) | Scatter plots |
| `band_profile_distance.csv` | 42 × 42 distances between the band profiles of mapped regions | "Regions with the most similar rhythm"; DTI comparison |
| `band_pca.json` | PCA of the 42 mapped regions on the 5 bands: explained variance, loadings, scores, plus a clustering order | Reference values to check the page's own PCA and clustergram |
| `patient_electrodes.json` | The maze patient's 8 electrodes: description, contacts, course regions, status, contact quality flags | Rhythm Explorer and Structure Selector ("patient electrodes here") |
| `metadata.json` | Band edges, region lists (mapped, no data, excluded), source-region groups, map color scales, map layout, summary statistics, citations | Page set-up |

## Integration notes

1. **Location.** Copy the folder into the site's `Data/` (for example `Data/rhythm-explorer/`). Keep the sub-folder name `band-maps`, because the page finds a picture's layout from its folder name.
2. **Map layout.** Add one line to `MAP_PICTURE_LAYOUT` in the page script:
   `'band-maps': { refHeight: 816, scale: 1.162, offsetX: 41, offsetY: 40 },`
   The pictures are 2935 × 816 px and use the same placement as `gene-maps` and `fmri-maps`. I checked this by sampling the outline pixels at the layout positions: they match an fMRI map. No per-picture table is needed (unlike DTI).
3. **No-data regions.** 20 regions have blank values in `band_power.csv` (`status` is `no data` or `excluded (n<5)`). They are gray on the maps. Hover text should say "no normative iEEG data" rather than show 0.
4. **Jump buttons.** "Band most above/below average here" can use the `{band}_z` columns: the band with the largest or smallest z for the marked region.
5. **Line endings.** Files use LF. Convert to CRLF if the repository convention requires it.

## Methods

1. **Source.** The normative intracranial EEG atlas of Taylor et al. (2022): 234 people with epilepsy, 21,598 contacts outside seizure-generating tissue, recorded at rest. Band power was computed with Welch's method, log10-transformed and normalized so the five bands of each contact sum to 1 (L1 norm), then given per Desikan-Killiany region with mean, SD and participant count. **Correction, 16 December 2026:** this README and the site previously called these values "band power divided by total 1–80 Hz power". They are normalized log band power, as the atlas paper describes; they are not fractions of power (true fractions of an intracranial spectrum put most power in delta), and their exact values depend on the units of power. The five values of a region still sum to 1, so the compositional points stand.
2. **Crosswalk.** Each course region was matched to the Desikan-Killiany region(s) that contain it: 29 direct and 13 approximate matches (the `match` column). Left and right were pooled, weighted by participant count.
3. **Exclusions.** 19 regions have no iEEG coverage (brainstem, cerebellum, hypothalamus, claustrum and small nuclei). Nucleus accumbens has 1 participant and is left out (minimum 5).
4. **Independent regions.** Eleven course regions share an atlas source region with another, so they have identical band values. For correlations, the 42 mapped course regions were collapsed to **36 source regions**. Module 1 values (genes, fMRI terms) were averaged over each source region's course regions.
5. **Correlations.** Spearman ρ across the 36 source regions. Benjamini–Hochberg q is computed across the 150 genes, or the 50 terms, separately for each band. `rho_neocortex` uses the 30 source regions outside amygdala, caudate, putamen, pallidum, thalamus and hippocampus.
6. **Genome-wide rank.** The same correlation for every gene in `gene-repository/` (20,736 genes, values ÷ 1000). `{band}_pct` is the percentage of all genes with a smaller |ρ|. For example, PVALB with beta: ρ = 0.57, pct = 90.2.
7. **Maps.** Each mapped region is painted with its normalized log band power on a linear Blues scale, from the band's lowest to highest regional value (`metadata.json` → `map_scales`). The drawing code is the same as for the fMRI maps.
8. **DTI.** Band-profile similarity is minus the Euclidean distance between region profiles z-scored across regions. It is compared with `dti_connections.csv` over pairs of the 42 mapped regions, leaving out pairs that share a source region (854 pairs). Result: ρ = 0.13, permutation p = 0.0035 (2,000 permutations); neocortex only, ρ = 0.24 (623 pairs).

### Column guide

- **`band_power.csv`**
  - `Name`, `structure_abbreviation`, `top_level_structure_name`: as in `gene_expression.csv`.
  - `atlas_source_region`: Desikan-Killiany or subcortical label.
  - `match`: `direct` or `approximate`.
  - `n_participants`: participant-region samples.
  - `status`: `mapped`, `no data` or `excluded (n<5)`.
  - `class`: `neocortex` or `deep`; blank when not mapped.
  - For each band:
    - `{band}`: normalized log band power.
    - `{band}_sd`: SD across participants.
    - `{band}_z`: z-score across the 42 mapped regions.
- **`band_gene_correlations.csv`**
  - `band`, `gene`, `rho`, `p`, `q`, `rho_neocortex`, `n` (source regions).
  - `pct_genes_weaker`: genome-wide rank, as above.
- **`band_fmri_correlations.csv`**: `band`, `term`, `rho`, `p`, `q`, `rho_neocortex`, `n`. Rebuilt for v2027.2 (23 December 2026) by `tools/build_fmri_derived.py` from the current fMRI table: 34 of the 36 source regions have fMRI values. No page reads this file.
- **`band_genome_rho.csv`**
  - `gene`, then `{band}_rho` and `{band}_pct` for each band.
  - `stability` and `detected`: the Allen differential stability and detection fraction from `gene-repository/index.json`.
- **`band_top_genes.json`**
  - For each band: `positive`, `negative`, `positive_stable`, `negative_stable`. Each is a list of `[gene, rho, pct_genes_weaker]`. "Stable" means stability ≥ 0.5 and detected in ≥ 50% of samples.
  - Also gives `share_abs_rho_gt_0.5` and `median_abs_rho`.

**Gene tables rebuilt, 25 December 2026 (v2027.3).** `bridge_genes_by_source.csv`, `band_gene_correlations.csv`, `band_genome_rho.csv` and `band_top_genes.json` now use the gene values of this release. Before, they held values from before the change of z-scores of 13 December.

## Caveats for the pages

- **Shared gradients.** Band maps, gene maps and fMRI maps all follow the same broad brain-wide patterns (deep vs neocortex, front vs back). Many correlations are therefore large without being specific: 13–22% of all genes reach |ρ| > 0.5 with each band. Show `pct_genes_weaker` beside every ρ. Treat p and q as descriptive, because spatial autocorrelation makes them too small.
- **Compositional data.** The five values of a region sum to 1. A region high in one band must be lower in others, and PCA on bands alone is nearly one-dimensional (PC1 = 75%). From 14 December 2026 `band_power_clr.csv` ships the **centered log-ratio** of the same five values alongside the proportions: the log of each band divided by the geometric mean of all five, which is free of the sum-to-one constraint. Run any correlation, PCA or clustering on those, and keep the proportions for reading and plotting.
  Doing so moves PC1 from **75.0% to 64.9%** over the 42 regions that have all five bands, so about a seventh of the shared variance was the constraint. The rest is real: these maps are strongly one-dimensional whichever way you transform them, and the log-ratios do not rescue a five-dimensional analysis. The mean correlation between bands is -0.226 as proportions and -0.218 as log-ratios, so the negative relationships are not an artifact either.
- **Who was recorded.** The atlas comes from people with epilepsy, recorded where clinicians placed electrodes. Deep-structure values rest on few people: thalamus 22, caudate 37, globus pallidus 10 participant-regions.
- **Patient electrodes.** The frontal electrodes (RAFD, RPFD, RAF) have no course region until their locations are confirmed. The temporal assignments still need checking (`status` in `patient_electrodes.json`). The contact quality flags come from the maze file's `channels.csv`.
- **Not included.** The Maze ECoG Explorer data (session features from the maze file) is a separate package.

## References

- Taylor PN, Papasavvas CA, Owen TW, et al. Normative brain mapping of interictal intracranial EEG to localize epileptogenic tissue. *Brain*. 2022;145(3):939–949. doi:10.1093/brain/awab380. Data: doi:10.5281/zenodo.6090368.
- Hawrylycz MJ, Lein ES, Guillozet-Bongaarts AL, et al. An anatomically comprehensive atlas of the adult human brain transcriptome. *Nature*. 2012;489:391–399. doi:10.1038/nature11405.
- Georgiev D, González-Burgos G, Kikuchi M, et al. Selective expression of KCNS3 potassium channel α-subunit in parvalbumin-containing GABA neurons in the human prefrontal cortex. *PLoS One*. 2012;7(8):e43904. doi:10.1371/journal.pone.0043904.
