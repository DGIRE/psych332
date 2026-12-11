# Data/dti_connections.csv

The structural (white-matter) connectivity matrix for the PSYCH 332 course brain regions. It is built from a published, openly licensed group connectome of healthy adults from the Human Connectome Project (HCP).

On 3 December 2026 it replaced an earlier matrix whose source was undocumented. The earlier matrix was asymmetric and agreed only moderately with published connectomes. The new matrix was first saved as `dti_connections_hcp.csv` in the Module 2 *Updating website* folder. That folder's *DTI Connectivity Accuracy Report.docx* has the full methods and the comparison.

## What is in the file

- **Layout:** the same layout as the course file `Data/dti_connections.csv`. It is a square matrix: the first column (`Row`) names the region, and every other column is a region with the same names in the same order. There are 43 rows and 43 region columns.
- **Values:** group structural connectivity between two regions. This is the number of reconstructed streamlines (fibre density) after SIFT2 weighting, log-transformed as released by the ENIGMA Toolbox. The documentation does not state the base of the logarithm.
  - Higher numbers mean a stronger white-matter connection.
  - Nonzero values run from about 0.3 to 11.8, with a median of about 7.
- **0** means no connection survived the group-consensus step, which keeps a connection only if it is consistent across people.
- **Blank cells** are on the diagonal only (a region with itself).
- **Shared-source pairs (11 cells and their mirrors) are filled by rule.** These are pairs whose two course regions draw on the same Desikan-Killiany region. For example, *planum temporale* and *superior temporal gyrus* both use "superiortemporal".
  - **Partly overlapping pairs (4):** the value is the measured connection between their non-shared parts. The pairs are cingulate gyrus frontal part / subcallosal cingulate gyrus, frontal operculum / inferior frontal gyrus, inferior occipital gyrus / occipital pole, and superior occipital gyrus / occipital pole.
  - **Pairs with an identical source (7):** the value is that source region's strongest connection, averaged over hemispheres. The two are treated as tightly linked parts of one region. The pairs are fusiform / occipito-temporal gyrus; inferior / superior occipital gyrus; orbital / posterior orbital gyrus; superior frontal / superior rostral gyrus; and planum polare, planum temporale and superior temporal gyrus with each other.
  - **Caution:** these seven values are a convention, not a measurement. They sit at the 95th–100th percentile of the matrix, so the pairs will look maximally connected.
  - Every fill, with its value and percentile, is listed in Table 1 of the DTI report.
- **Symmetry:** the matrix is symmetric (A→B = B→A). Diffusion tractography cannot tell the direction of a connection.
- **Hemispheres:** left and right are averaged. Each value is the mean of the left-hemisphere and right-hemisphere connection between the two regions, using connections within one hemisphere only.

## Where the numbers come from

- **Source data:** the ENIGMA Toolbox, "HCP connectivity", file `strucMatrix_with_sctx.csv` (Larivière et al., 2021, *Nature Methods* 18:698–700, https://doi.org/10.1038/s41592-021-01186-4; code and data https://github.com/MICA-MNI/ENIGMA, BSD 3-Clause licence).
- **Participants:** 207 unrelated healthy adults from the HCP, aged 22–36.
- **Tractography:** MRtrix3 anatomically constrained tractography with 40 million streamlines and SIFT2 weighting.
- **Group matrix:** a distance-dependent group consensus, log-transformed.
- **Regions:** the Desikan-Killiany atlas, 68 cortical regions plus 14 subcortical regions (thalamus, caudate, putamen, pallidum, accumbens, hippocampus, amygdala).
- **Mapping to course regions:** Desikan-Killiany regions were matched to the course's Allen-atlas regions with the same crosswalk used for the Module 2 oscillation maps (Appendix A of the oscillation report).
  - Where a course region spans several source regions, every pair was averaged. For example, *inferior frontal gyrus* is pars opercularis + triangularis + orbitalis.
  - 13 matches are approximate. Examples: angular gyrus ← inferior parietal; superior/inferior occipital gyri and occipital pole ← lateral occipital.

**Not included (19 course regions):** basal part of pons, cerebellar cortex, claustrum, dentate, fastigial and interposed nuclei, epithalamus, hypothalamus, mesencephalon, myelencephalon, paraterminal gyrus, parolfactory gyri, piriform cortex, pontine tegmentum, red nucleus, septal nuclei, substantia innominata, substantia nigra and subthalamic nucleus. The Desikan-Killiany connectome has no regions for these.

## How reliable is it?

The same mapping was applied to a second, independent group connectome: the Lausanne dataset, with 70 adults, a different scanner and a different diffusion method (DSI with deterministic tractography; Griffa, Alemán-Gómez & Hagmann, 2019, https://doi.org/10.5281/zenodo.2872624). Over the 39 regions shared with the course matrix, the two public matrices agree closely (Spearman ρ = 0.82, or 0.76 after removing the effect of distance between regions). The matrix this file replaced agreed with each of them only moderately (ρ = 0.40 with HCP and 0.43 with Lausanne); the current file is the HCP matrix. The same fill rule for shared-source pairs was used for both public matrices.

## Suggestions for use

1. **On the website.** This file is read by `Practicum1-Analysis.html`.
   - `metadata.json` → `dti_regions` lists its 43 regions in the same order as the file.
   - The region maps in `Data/dti-maps/` were redrawn from this file.
   - The only blank cells are the diagonal (a region with itself). The page leaves it blank on the connectivity heatmap, leaves the region out of its own DTI Explorer plots and maps (where it is drawn dark grey), and, for PCA, UMAP and the clustergram, fills it with the mean of that region's other connections so no region carries an artificial 0.
   - Region maps for the 12 regions that are no longer in the matrix were moved to `Data/_to_delete/dti-maps/` and are not used.
2. **Teach it as a ranking.** The values are log-scaled and depend on the tractography method. "Region A is among region B's strongest partners" is a safe statement; "A is twice as connected as B" is not.
3. **Absence is weak evidence.** Tractography misses some real connections and invents some false ones, especially for long or crossing tracts. A 0 means "not reliably reconstructed", not "proven absent".
4. **Hubs and networks.** For graph measures such as degree or strength, use the full symmetric matrix and ignore the diagonal. For a strict analysis, consider leaving out the 7 identical-source pairs, since their values are set by rule.
5. **Linking to the other course data.** Connectivity can be correlated with the gene-expression and fMRI tables row by row, for example "are regions with similar fMRI profiles also structurally connected?" Use rank (Spearman) statistics.
6. **DTI region maps.** Each image in `Data/dti-maps/` shows one seed region in dark grey and its connections on a Reds scale that runs from 0 to that seed's strongest connection. Regions not in the connectome are light grey.

## Citation

If students or course materials use this file, cite both of these:

- Larivière S, et al. (2021). The ENIGMA Toolbox: multiscale neural contextualization of multisite neuroimaging datasets. *Nature Methods* 18:698–700.
- Van Essen DC, et al. (2013). The WU-Minn Human Connectome Project: an overview. *NeuroImage* 80:62–79.
