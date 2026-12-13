# fmri_functions.csv — Neurosynth association scores for the course regions

*Replaced December 2026. The previous table covered 51 regions and its processing was not recorded; this one
covers all 62 course regions and is fully documented below.*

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

- No cell is zero any more. Every region gets a real statistic.
- **Values can be negative.** A negative z means studies about that term report peaks in that region *less*
  often than other studies do. 37% of the new values are negative. Anything that renders these maps on a
  0-to-maximum colour scale needs revisiting.
- The range widened from 0.00-10.02 to -10.12 to +24.92, because a region-level test pools many more
  studies than a single voxel does.
- Across the 50 terms the new and old columns correlate at a median Spearman of 0.716, so the broad pattern
  survives; `sleep` (0.359) and `music` (0.497) moved most.
- **53 of the 62 regions were re-extracted.** The other nine have no clean mask in the atlas and keep their
  previous point-sampled values. They are listed in `receptors/extraction_provenance.csv`.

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
- **Values:** mean positive Neurosynth **association-test z-score** (4 decimals). Larger = activation in that
  region is more *specifically* reported for the term across the fMRI studies Neurosynth indexes.
  0 = no specific association (the map is zero or negative there).
  - Range 0 to about 10; 896 of the 3,100 cells are exactly 0.
  - The spread differs from term to term, so compare regions **within** a term.

## How it was made

1. For each term, the association-test z map (2 mm MNI) was downloaded from neurosynth.org
   (`/api/analyses/<term>/images/`).
2. Around each Allen tissue sample in `brain_df.csv` (its MNI coordinate), the positive part of the map was averaged
   over an 18 × 18 × 18 mm cube (9 × 9 × 9 voxels of 2 mm), centred on the sample.
3. Sample values were averaged over the samples in each course region, using the same region definition as the gene
   table (the Brain Map IDs in `gene_expression.csv`).

The pre-drawn maps in `fmri-maps/` were redrawn from this table (Blues scale, 0 to the term's largest regional value).

**Agreement with the previous table:** per-term Spearman correlation over the 51 regions both tables share: median
0.59 (range 0.17–0.88). Regional rankings therefore shift for some terms.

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

The PCA, UMAP and clustergram keys colour the 50 terms by eight groups taken from the data, not assigned by hand: the clustergram's own clustering of the terms (fMRI Functions, default settings: each term z-scored across the 62 regions, Euclidean distance, average linkage), cut into eight groups. Each group is named for what its terms share, with the regions that score highest for it in brackets:

- **Hearing & language (temporal):** theory mind, semantic, language, sentence, touch, speech, music, hearing, sound
- **Vision & objects (occipital):** vision, motion, reading, face, object
- **Action & attention (fronto-parietal):** movement, tapping, arithmetic, eye movements, attention, spatial, action, working memory, imagery, planning
- **Body state (brainstem):** pain, heart rate, sleep
- **Emotion (amygdala):** conditioning, pleasant, arousal, aversive, disgust, anxiety, emotion regulation, emotions, sad
- **Reward & choice (accumbens):** food, learning, loss, reward, addiction, decision making
- **Memory & navigation (hippocampus):** navigation, memory, encoding, episodic memory
- **Self & social (default mode):** social, autobiographical, default mode, self referential

The groups are fixed in the page (`FMRI_DOMAINS`), so they do not change when a student picks another distance or linkage in the clustergram; comparing the colours with the new tree shows how the clustering changed. If this file changes, recompute them (5 December 2026).

## How to cite

Yarkoni, T., Poldrack, R. A., Nichols, T. E., Van Essen, D. C., & Wager, T. D. (2011). Large-scale automated
synthesis of human functional neuroimaging data. *Nature Methods, 8*, 665–670. https://doi.org/10.1038/nmeth.1635
