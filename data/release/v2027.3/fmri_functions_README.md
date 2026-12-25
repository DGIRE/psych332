# fmri_functions.csv — Neurosynth association scores for the course regions

*Replaced December 2026. The previous table covered 51 regions and its processing was not recorded; this one
covers all 62 course regions and is fully documented below.*

**Masks corrected, 23 December 2026 (v2027.2).** The atlas labels each voxel with the finest structure drawn there, so
the masks of v2027.1, which used each structure's own label, held only what was left once its parts were outlined. Five
regions were incomplete: thalamus (6.1 of 21.1 cm³), amygdala (0.9 of 4.5), hypothalamus (0.1 of 2.6), fusiform gyrus
(19.3 of 35.4; the perirhinal part was missing) and putamen (12.9 of 13.4). Their rows
were recomputed with complete masks by `tools/build_region_values.py`, which also reproduces the other 48 rows exactly. The
summary figures below (ranges, shares, correlations with the older table) describe the table as first extracted.

## December 2026 re-extraction — read this before using the numbers

The values in this file changed on 13 December 2026. The method changed with them, and the numbers are
**not on the same scale as before**.

**Before.** Each region's score was read from the thresholded Neurosynth association map at the MNI
coordinates of the Allen tissue samples assigned to that region. Because the maps are FDR-thresholded,
a sample that fell outside a significant cluster returned exactly zero: 896 of the 3,100 cells (28.9%)
were zero, and `attention` was zero in 43 of 62 regions. Those zeros meant "this point missed the
threshold", not "this region is not involved".

**Now.** The association test is computed directly for each region. For every one of the 50 terms, studies
are split into those whose abstract carries the term and those that do not (tf-idf > 0.001, reproducing the
study counts in `fmri_term_info.json` exactly), and a 2x2 chi-square compares how often each group reports
a peak within 10 mm of the region's mask. The reported value is the signed z of that chi-square. The region
masks come from the Allen Human Reference Atlas - 3D, 2020 (see `course_regions_62.nii.gz`).

**What changed in practice.**

- No re-extracted cell is zero. (The 165 zeros that remained were all in the nine point-sampled regions, which
  are now blank.)
- **Values can be negative.** A negative z means studies about that term report peaks in that region *less*
  often than other studies do. 37% of the new values are negative. Anything that renders these maps on a
  0-to-maximum color scale needs revisiting.
- The range widened from 0.00-10.02 to -10.12 to +24.92, because a region-level test pools many more
  studies than a single voxel does.
- Across the 50 terms the new and old columns correlate at a median Spearman of 0.716, so the broad pattern
  survives; `sleep` (0.359) and `music` (0.497) moved most.
- **53 of the 62 regions were re-extracted.** The other nine have no clean mask in the atlas. Until 16 December
  2026 they kept their previous point-sampled values; **they are now blank** (see below). They are listed in
  `receptors/extraction_provenance.csv`.

Source database: Neurosynth v7 (14,371 studies, 507,891 peaks), `neurosynth/neurosynth-data`.

## What the file holds

- **Rows:** all 62 course brain regions (column `Row`).
- **Columns:** 50 Neurosynth terms, written in camelCase (`decisionMaking` = "decision making",
  `defaultMode` = "default mode", `eyeMovements` = "eye movements", `heartRate` = "heart rate",
  `theoryMind` = "theory mind", `workingMemory` = "working memory", `episodicMemory` = "episodic memory",
  `emotionRegulation` = "emotion regulation", `selfReferential` = "self referential").
  - The first 30 (`addiction` … `vision`) are the original course terms.
  - 20 were added on 3 December 2026 after a screen for clear, non-redundant maps: `social`, `learning`,
    `workingMemory`, `semantic`, `action`, `encoding`, `object`, `speech`, `motion`, `anxiety`, `loss`,
    `episodicMemory`, `sentence`, `emotionRegulation`, `selfReferential`, `music`, `sad`, `conditioning`,
    `autobiographical`, `disgust` (see "New fMRI Term Candidates Report").
- **Values:** the signed **association-test z** for the region (4 decimals). Positive = studies about the term
  report peaks in that region more often than other studies do; negative = less often; near zero = no preference.
  - Range −10.12 to +24.92. 37% of the values are negative.
  - The nine regions without a mask are blank (no value). No re-extracted cell is zero.
  - The spread differs from term to term, so compare regions **within** a term.

## How it was made

1. The Neurosynth v7 database (14,371 studies, 507,891 peaks) was loaded from `neurosynth/neurosynth-data`.
2. For each term, studies were split into those whose abstract carries the term (tf-idf > 0.001) and those that do
   not. This reproduces the study counts in `fmri_term_info.json` exactly.
3. For each of the 53 course regions with a mask in `course_regions_62.nii.gz`, a 2 × 2 chi-square compared how
   often each group of studies reports a peak within 10 mm of the mask (peaks as reported, rounded with the mask to a 2 mm grid). The reported value is the signed z of that
   chi-square: positive when the term's studies report the region more often than other studies do.
4. The nine regions with no clean mask (retrosplenial and subcallosal cingulate gyri, the dentate, fastigial and
   interposed nuclei, the parolfactory and paraterminal gyri, the substantia innominata and the superior rostral
   gyrus) are left blank. **Change, 16 December 2026:** they had kept older point-sampled, FDR-thresholded
   values (mean |value| 0.08–0.45 against 1.3–4.96 for the re-extracted regions, 28–62% exact zeros, never
   negative), which put them at "no association" in every term and mixed two different measures into every map.
   Every fMRI comparison on the site now uses the 53 re-extracted regions; the spatial null tests and shipped
   surrogate maps were rebuilt to match (see `spatial-nulls/README.md`).

The pre-drawn maps in `fmri-maps/` are redrawn from this table by `tools/render_fmri_maps.py`, on a diverging
red-white-blue scale centered on zero and symmetric about the term's largest absolute regional value.

**Agreement with the previous table:** per-term Spearman correlation over the 62 regions: median 0.716.
`sleep` (0.359) and `music` (0.497) moved most, so regional rankings shift for some terms.

## Number of studies per term

`fmri_term_info.json` gives, for each term, the Neurosynth term name, the number of studies in its meta-analysis
(72 for heart rate to 2,744 for memory) and its neurosynth.org page. The Data Analysis page shows the count in the
fMRI Explorer, and the Brain Explorer shows it on each function card. Terms with fewer than about 150 studies give
noisier maps.

## Note on the cerebellar nuclei

The dentate, fastigial and interposed nuclei share one label (243) in the course map and the same Allen tissue
samples, so their fMRI values are identical in every column.

## How to use it

- Read a term's values as a **ranking** of regions ("which regions are most specifically associated with *pain*?").
- A value of 0 does not mean "no activity": it means the term is not *specifically* associated with that region.
- Neurosynth extracts coordinates and terms from papers automatically, and its database is no longer updated; the
  site is in minimal maintenance. New custom meta-analyses are done in Neurosynth Compose
  (https://compose.neurosynth.org; Kent et al., 2026, *Imaging Neuroscience* 4, https://doi.org/10.1162/IMAG.a.1114).

## Term groups on the Data Analysis page

The PCA, UMAP and clustergram keys color the 50 terms by eight groups taken from the data, not assigned by hand: the clustergram's own clustering of the terms (fMRI Functions, default settings: each term z-scored across the 62 regions, Euclidean distance, average linkage), cut into eight groups. Each group is named for what its terms share, with the regions that score highest for it in brackets:

- **Hearing & language (temporal):** theory mind, semantic, language, sentence, touch, speech, music, hearing, sound
- **Vision & objects (occipital):** vision, motion, reading, face, object
- **Action & attention (fronto-parietal):** movement, tapping, arithmetic, eye movements, attention, spatial, action, working memory, imagery, planning
- **Body state (brainstem):** pain, heart rate, sleep
- **Emotion (amygdala):** conditioning, pleasant, arousal, aversive, disgust, anxiety, emotion regulation, emotions, sad
- **Reward & choice (accumbens):** food, learning, loss, reward, addiction, decision making
- **Memory & navigation (hippocampus):** navigation, memory, encoding, episodic memory
- **Self & social (default mode):** social, autobiographical, default mode, self referential

The groups are fixed in the page (`FMRI_DOMAINS`), so they do not change when a student picks another distance or linkage in the clustergram; comparing the colors with the new tree shows how the clustering changed. If this file changes, recompute them (5 December 2026).

## How to cite

Yarkoni, T., Poldrack, R. A., Nichols, T. E., Van Essen, D. C., & Wager, T. D. (2011). Large-scale automated
synthesis of human functional neuroimaging data. *Nature Methods, 8*, 665–670. https://doi.org/10.1038/nmeth.1635
