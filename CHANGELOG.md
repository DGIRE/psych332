# Change log

All notable changes to the site and its data release. Dates are when the change was merged.

## Ten new course videos — 31 December 2026

- **[Course videos](learn/videos/) now has 31 videos, about 160 minutes.** The new ones join parts of the course that had no link, and show how to tell a real result from luck:
  - [Do two maps really match?](learn/spatial-nulls/#video) (5:25): Two smooth maps often look alike by luck. See why, and how to test a match fairly.
  - [Reading a power spectrum](learn/signal-processing/#video) (5:18): How a signal becomes a spectrum, and three things to look for: the slope, the bumps and the needle at 60 Hz.
  - [From gene to receptor to drug](data/drugs/#video) (4:53): Follow the D2 receptor from its gene to a medicine, and see why a gene map and a receptor map can differ.
  - [Where brain waves come from](data/human-neurophysiology/#source-video) (5:07): From one synapse to one EEG contact: why many cells must work in step before we can see a wave.
  - [Brain, or not brain?](learn/signal-processing/#artifact-video) (5:06): The fingerprints of blinks, muscle, heart and mains power, with three real signals to test yourself.
  - [Linked in time, or luck?](learn/neural-decoding/#video) (5:04): Slow signals often rise and fall together by luck. Shift the events, and test on rounds never seen before.
  - [The best of many](lessons/space-and-time/#best-of-many-video) (4:44): Search through 50 maps, and the best match looks strong even in pure noise. How to test a winner fairly.
  - [Two modules, one brain](data/rhythms/#bridge-video) (4:55): Does a rhythm follow a gene, or a brain function? Two worked examples with beta waves.
  - [Wired together, active together?](data/connectivity/#wired-video) (5:01): Are regions that are wired together also active together? Three examples, before and after taking out distance.
  - [Plan your EEG experiment](labs/eeg-task/#video) (5:06): Turn a vague idea into a test: five boxes, a real control, the order of the runs, and nine experiments.
- **Each new video plays on one page of the site**, and lessons, tutorials, data pages and labs link to it where it helps. They are also on the [References page](info/references/).
- **The tree diagrams changed**: “Finding patterns” has a new branch on testing, “Electrical signals” starts with where the signals come from, and “Two modules, one brain” closes the page.
- No patient data is shown. Examples in the videos avoid the maps that the quizzes ask about.
- The data release is unchanged.

## Course videos: two fewer — 30 December 2026

- *The Invisible Highways* and *Mapping the Mind* are no longer on [Course videos](learn/videos/) or the [References page](info/references/). Both pages now have the same 21 videos, about 110 minutes. Their files are removed from `assets/video/`.
- “From scanner to wiring map” now follows structural MRI directly, and “From tissue to brain map” is the place to start for genes. Genes and receptors take a narrower panel, one above the other.

## Values below 0 in the 3D brain viewer — 30 December 2026

- **The threshold goes below 0** wherever a map has values below 0: genes, drug targets and classes, antipsychotics, rhythms, disorders, connectivity, and fMRI. At its lowest point every value is shown. “Hide near 0, ±” is now a separate slider.
- **Same colors as the 2D maps**: the blue–white–red scale of `brainmap.js`, with white at 0 and the same range.
- **fMRI voxel maps** held only values above 0. The values below 0 are added for the 22 functions that have any (27 KB, loaded only when needed), computed from Neurosynth v7 by `tools/build_layers3d.py` with the same test and FDR 0.01.
- **New in the Data menu: “fMRI functions, by region”**, the region scores of the 2D maps, which are not cut off at significance.
- The data release is unchanged.

## All course videos on the References page — 30 December 2026

- The [References page](info/references/) now has all 23 course videos, the same set as [Course videos](learn/videos/), in five groups and in watching order. It had 11. The 12 added are the overview, the videos on how each dataset was made, and the two on EEG and intracranial recording.
- Each video names the page it belongs to. Videos load only when played.
- The data release is unchanged.

## Spectra notebook — 30 December 2026

- **New notebook**: [Spectra: brain signal or noise?](data/human-neurophysiology/#notebook), in Google Colab. It uses the simultaneous scalp and intracranial recordings already on the site to show the sloping background of brain activity, rhythms, mains, muscle and blinks, what reaches the scalp, the effect of the reference, and time against frequency. It ends with six mystery spectra.
- Linked from Human Neurophysiology, Lesson 6, Signal processing and the Module 2 report.
- **Two notebooks on the patient’s MAZE session** (MAZE behavior; MAZE behavior and brain) are shared with enrolled students in Canvas, not on this site. The MAZE session page, Lessons 8 and 10, the HMM tutorial and the Module 2 report now say where to find them.
- The data release is unchanged.

## Old report wording removed — 30 December 2026

- **Quiz 8**: the unit for the EEG statistics is now stated the same way on the quiz page and in the schedule: one value per participant (the class example) or per experiment (a group’s own project).
- **Your EMG**: no longer tells students to compute report statistics from EMG over two days. EMG recordings are practice; the Module 2 report uses each group’s EEG.
- The data release is unchanged.

## Course videos on tree diagrams — 30 December 2026

- **New page**: [Course videos](learn/videos/), at the top of Learn. All 23 videos, each with a thumbnail and its title, on tree diagrams that show which one to watch first. Structural MRI is the common trunk of the DTI and fMRI videos; genes, PET, electrical recordings and data analysis have starts of their own.
- A video plays on the page, with links to the videos before and after it and to its page on this site. A link such as `learn/videos/?v=hmm-explained` opens one video.
- Linked from the References page and from “Where the data come from” on the Data page.
- The data release is unchanged.

## EEG recording video on the References page — 30 December 2026

- “Making an EEG recording” (6:56) is now also on the [References page](info/references/), with a link to its session checklist.
- **Player for Canvas**: `assets/video/player.html` now also takes `?v=eeg-recording-guide`.
- The data release is unchanged.

## Videos on ICA and the surface Laplacian — 29 December 2026

- **Two new videos** (captions) on [Denoising the EEG demo](data/eeg-denoising/) and the References page: “ICA explained” (6:31, in Step 3) and “The surface Laplacian explained” (6:16, in Step 5). Both use the demo recordings and the numbers of that page. 720p, loaded only when played.
- **Links to them** from Lesson 9 (referencing) and [Planning your EEG](labs/eeg-planning/).
- **Player for Canvas**: `assets/video/player.html` now also takes `?v=ica-explained` and `?v=laplacian-explained`.
- The data release is unchanged.

## Video and checklist for an EEG recording session — 28 December 2026

- **New video** (6:56, captions) on [Recording EEG with the lab system](labs/eeg-system/#video): “Making an EEG recording”. It follows one session step by step, with a Stroop task as the example. It shows real impedance values and signals from the demo recordings; the Curry screens are simplified drawings. 720p, loaded only when played.
- **New session checklist and log** on the same page, as a PDF to print and a Word file to edit.
- The data release is unchanged.

## Statistics by experiment: nine per group — 28 December 2026

- **The unit of analysis for Part B is now the experiment**: one full run of a group’s conditions. Each of three people does three runs in one session, so a group has nine paired values, tested with a Wilcoxon signed-rank test. Students report both numbers (9 experiments, 3 people), say whether all three people show the effect, and keep the conclusion to those people.
- **Protocol**: two or three conditions, three runs, the order reversed from one run to the next, one file for each condition in each run (`G3_P2_EEG_imagine_1`), and one rest at each end of the session. The protocol builder on [Design your EEG task](labs/eeg-task/) plans the runs, the files and the recording time.
- **Notebook 1** drops the run number when it reads a condition from a file name. **Notebook 2** pairs the runs, tests across experiments, draws one line per experiment, checks that every person shows the same direction, and saves `experiment_values.csv` and `tests_across_experiments.csv` (in place of `tests_across_participants.csv`).
- Labs 6 and 9, Recording EEG with the lab system, Files and naming, the Module 2 report page, Lessons 8 and 10 and the EEG pages say the same.

## Design your own EEG task — 28 December 2026

- **New page**: [Design your EEG task](labs/eeg-task/). Each group now chooses its own question for Part B of the Module 2 report. The page explains what a reasoned hypothesis and a well-structured task are, gives seven example tasks with their sources, says what is not allowed, and has a protocol builder that checks a design and writes a draft to copy.
- **The three-load-level task is now one option of many**: Labs 6 and 9, Recording EEG with the lab system, Files and naming, the Module 2 report page, Lesson 10 (Step 4), the syllabus and the safety page describe two to four conditions of the group’s own choice, with one planned comparison. Lab 7 (muscle under load) keeps its load levels, because muscle under load is its subject.
- **Notebook 2** has a new Section 6b, “Your planned comparison”: two conditions, one band and the contacts the group named, with a muscle check and a time check. New settings: `COMPARE`, `BAND`, `SITES`. The contact groups now include the frontal midline (Fz, FCz). Notebook 1 changes only in its examples of file names.
- The Week 10 Thursday lecture is now “Testing your own hypothesis: conditions, controls and time on task; what scalp EEG can and cannot say”.
- The data release is unchanged.

## Video on the MAZE game, and a correction to its "Fixed" rules — 27 December 2026

- **New video** (5:53, captions) on the MAZE session page and the References page: “The MAZE game explained”. It compares the game with classic cognitive tasks and with foraging in animals, follows one round, and leads to the video on hidden Markov models. Linked from the game page, the hidden Markov model tutorial and Lesson 8 (Step 1). It shows no patient data. 720p, loaded only when played.
- **MAZE game, “Fixed” rules**: the count of targets now starts at zero in each round. Before, a full count from the last round could end the next round at once or too early. In a simulated run in which the player finds every target, 39 of 92 rounds were skipped and 16 were cut short; now all 92 are played. The default rules (“Exact original”) do not change.
- **Player for Canvas**: `assets/video/player.html` now also takes `?v=maze-game-explained`.
- The data release is unchanged.

## Video on hidden Markov models, and a caution about shifted data — 27 December 2026

- **New video** (6:39, captions) in the hidden Markov model tutorial, on the References page, and linked from Lesson 8: “Hidden Markov models explained”. It goes from clustering to a model with memory, using the simulated MAZE session of the tutorial. It shows no patient data. 720p, loaded only when played.
- **Caution about circular shifts**: the tutorial (Step 8) and Lesson 8 (Step 5) now say that sliding one series against the other is fair only when the session is steady, and what to check when it is not (Harris, 2020, preprint). The numbers on the pages do not change.
- **The same caution** is now in Lesson 10 (Step 3), the neural decoding tutorial (Step 3) and the Referencing notebook (6e and the final checklist), where shifted labels test a decoder.
- **Drift check in the Referencing notebook**: a new cell after 6e plots the time spent returning and the band power round by round, and repeats the decoding test with labels shifted only inside each round. The other cells and their results do not change.
- **Real session rechecked**: the hidden Markov model tutorial (Step 8) now says that the link between behavior states and the game also holds in the early rounds, in the late rounds and with shifts inside each round.
- **Player for Canvas**: `assets/video/player.html` now also takes `?v=hmm-explained`.
- The data release is unchanged.

## Data Explorer corrected, and new videos on PCA, UMAP and clustering — 26 December 2026

- **Reference genes**: the Data Explorer counted four label columns of `gene_structure_anchors.csv` as genes (104 instead of 100). It now uses only the 100 genes listed in `metadata.json`. In the PCA of brain areas on gene data, PC1 goes from 45.8% to 46.1%. In the PCA of the genes themselves, PC1 goes from 71.0% to 57.6%. The UMAP of the genes changes too.
- **Regions without fMRI data**: seven of the 60 regions have no fMRI data. The Data Explorer filled the gaps with zeros. It now leaves these regions out of the fMRI plots and statistics and says so under the plots; they stay gray on the map. The PCA and UMAP of the topics do not change. The PCA and UMAP of brain areas and the clustergram do (for example, the distance between music and speech goes from 3.51 to 3.20).
- **Three new videos** with captions replace the four older technique videos in the Data Explorer, in the PCA, UMAP and clustering tutorials, and on the References page: “PCA explained” (6:13), “UMAP explained” (4:59) and “Hierarchical clustering explained” (5:59). 720p, loaded only when played. The four older files were removed from `assets/video/`.
- **Player for Canvas**: `assets/video/player.html` now also takes `?v=pca-explained`, `?v=umap-explained` and `?v=clustering-explained`.
- `tests/smoke.py` now checks the number of reference genes and of regions with fMRI data.
- The data release is unchanged.

## Video on the Course regions page: From brain to map — 25 December 2026

- **New video** (6:05, captions) on the Course regions page, under “From the brain to our map”: four ways to divide a brain, why the Allen Institute chose its regions and why the course uses them, then four changes from the 3D brain to the flat drawing (folds, hidden parts, deep parts, sizes). 720p, 12 MB, loaded only when played.
- **Video list**: now eleven videos. This one is number 2, after “From many scans to one standard brain”; the later ones move up by one. Lesson 1 and Lab 1 link to it.
- **Player for Canvas**: `assets/video/player.html` now also takes `?v=from-brain-to-map`.
- **Source of the flat brain map**: the drawing is the brain schematic of the Allen Institute for Brain Science, used in Hawrylycz et al., 2015. The Course regions page now says so.
- The data release is unchanged.

## Rhythm maps: 18 regions without data, not 20 — 25 December 2026

- The “Read with care” note on the Rhythm maps page said that 20 regions have no data. That number counted all 62 regions of the data files. The site shows 60 regions, and 18 of them have no data. The note now says “18 of the 60 course regions”.
- Only this sentence changed in the data release (`datasets.json`, with its checksum in `MANIFEST.csv`). No data value changed, so the version stays v2027.3.

## Video on the Human Neurophysiology page: Same brain, same moment — 25 December 2026

- **New video** (4:59, captions) on the Human Neurophysiology page, under “How these recordings were made”: the participants and electrodes, the memory game, contact positions, reference and hum, spectrum and spectrogram. The worked example compares PL5 on the brain with T5 on the scalp (sub-12, trial 44: 839 and 82 µV; median ratio 9.6 over 200 pieces of 2 s; coherence 0.77 at 6 Hz and near 0 above 30 Hz). The last part covers the limits. 720p, 11 MB, loaded only when played.
- **Video list**: now ten videos. This one is number 9; “From electrode to rhythm map” is number 10.
- **Player for Canvas**: `assets/video/player.html` now also takes `?v=same-brain-same-moment`.
- **Corrected** in “Gamma the scalp misses”: T5 does show a small rise above 40 Hz while the letters are on screen (about 1.3 times, against 2.3 times at Grid H3). The text said that it showed no matching change.
- The data release is unchanged.

## Video on the Rhythm maps page: from electrode to rhythm map — 25 December 2026

- **New video** (4:45, captions) on the Rhythm maps page, under “Where these maps come from”: from a real intracranial recording at rest to its power spectrum, five bands and their shares, the atlas of 234 people and the map for beta. The worked example combines the left and right values of the precentral gyrus (0.2094 from 102 people and 0.2056 from 82, giving 0.2077, the highest of 42 regions). The last part covers the limits. 720p, 14 MB, loaded only when played.
- **Video list**: this one comes last, after the videos on EEG and intracranial recording; the others keep their numbers. Lesson 7 links to it (Lesson 6 does not, because Quiz 4 asks where some bands are strongest and the video says so).
- **Player for Canvas**: `assets/video/player.html` now also takes `?v=electrode-to-rhythm-map`.
- The data release is unchanged.

## Data release v2027.3: one probe per gene everywhere — 25 December 2026

- **What was wrong:** since 13 December the gene repository used a different probe than `gene_expression.csv` for 23 of the 150 course genes, because its probes had been chosen again after the change of z-scores. The drug maps are built from the repository.
- **Fixed:** the repository uses the original probes again (2,569 of 20,736 genes change). Rebuilt from it: the drug, drug-class and affinity-weighted antipsychotic maps, their random maps, and the rhythm–gene tables. The 150 course genes and all other datasets are unchanged. Details in the release README.
- **New tool** `tools/build_gene_repository.py` rebuilds the repository and everything computed from it from the raw Allen data. `tools/validate.py` now fails if the gene tables or the drug maps disagree.
- `data/release/v2027.2/` is now `data/release/v2027.3/`; v2027.2 remains in the Git history.

## Overview video on the Data page: One brain, many maps — 25 December 2026

- **New video** (5:01, captions) on the Data page (`data/#overview`), before the list of eight videos: one region, the precentral gyrus, looked up in all eight kinds of maps, then a worked comparison of two maps (DRD2 gene and D2 receptor, ρ = 0.69; 1 of 200 random maps did as well) and four limits. 720p, 16 MB, loaded only when played.
- The eight videos keep their numbers. Video 1 now links back to the overview.
- **Player for Canvas**: `assets/video/player.html` now also takes `?v=one-brain-many-maps`.
- The video shows one ENIGMA map (epilepsy), so it depends on the same permission as the Disorders maps (see `docs/permissions/`).
- The data release is unchanged.

## Video on the Disorders page: from brain scans to thickness maps — 25 December 2026

- **New video** (5:10, captions) on the Disorders page, under “Where these maps come from”: from an MRI scan and the two FreeSurfer surfaces to thickness, Cohen’s d, the ENIGMA project and the map for schizophrenia. The worked example averages the left and right values of the fusiform gyrus (−0.491 and −0.536, giving −0.51). The last part covers the limits: averages, treatment, movement, myelin, eight different studies, and no cause. 720p, 13 MB, loaded only when played.
- **Video list**: now eight videos. This one is number 7, before “EEG and intracranial recording”.
- **Player for Canvas**: `assets/video/player.html` now also takes `?v=scans-to-thickness-maps`.
- The video shows ENIGMA values, so it depends on the same permission as the Disorders maps (see `docs/permissions/`).
- The data release is unchanged.

## Video on the fMRI functions page, and links between all videos — 25 December 2026

- **New video** (4:56, captions) on the fMRI functions page, under “Where these maps come from”: from the face and house experiment and the BOLD signal to a table of coordinates, Neurosynth (14,371 studies), the test for each region and the map for “face”. The worked example counts the studies that report the fusiform gyrus (695 of 896 face studies, 7,894 of 13,475 others; z = 11.2). 720p, 16 MB, loaded only when played.
- **One list of all seven videos** on the Data page (`data/#videos`), in course order. Each video now links to the one before, the one after and the list. References and Readings points to the list, and the search finds it.
- **Player for Canvas**: `assets/video/player.html` now also takes `?v=scans-to-function-maps`.
- Links to a video (`#video`) open a closed box around it and stay at the video while the maps above it load. Links to a place on a page now stop below the menu bar.
- The data release is unchanged.

## Video on the 3D brain viewer page: from many scans to one standard brain — 24 December 2026

- **New video** (4:59, captions) on the 3D brain viewer page, under “Where this brain comes from”: the scan procedure, the main ideas of MRI physics, and how the scans of 152 people became the MNI-152 brain. The worked example turns one point of a volunteer’s scan (the hand area of the motor cortex) into its MNI address, −37, −24, 60. 720p, 14 MB, loaded only when played.
- **Player for Canvas**: `assets/video/player.html` now also takes `?v=many-scans-to-standard-brain`.
- The data release is unchanged.

## Video on the Resting-state connectivity page: from resting brain to connectivity map — 24 December 2026

- **New video** (4:22, captions) on the Resting-state connectivity page, under “Where these maps come from”: from the resting scan and the BOLD signal to cleaned signals, correlation, the group table of 207 people, our 43 regions and the map of the angular gyrus. The worked example averages the left and right values of one pair (angular gyrus and precuneus, 0.93). 720p, 13 MB, loaded only when played.
- **Player for Canvas**: `assets/video/player.html` now also takes `?v=resting-brain-to-connectivity-map`.
- The data release is unchanged.

## Video on the Receptors page: from tracer to receptor map — 24 December 2026

- **New video** (4:33, captions) on the Receptors (PET) page, under “Where these maps come from”: from the radioactive tracer and the PET scanner to binding potential, the average of 59 people, receptor density and the map of the 5-HT4 receptor. The worked example averages the published map inside our caudate (4.34 pmol/ml). 720p, 13 MB, loaded only when played. License: CC BY-NC-SA 4.0, like the receptor map it shows.
- **Player for Canvas**: `assets/video/player.html` now also takes `?v=tracer-to-receptor-map`.
- **Narration corrected** in the gene and DTI videos: “When you read these maps” was pronounced as the past tense. Pictures, timing and captions are unchanged.
- The data release is unchanged.

## Video on the DTI wiring page: from scanner to wiring map — 24 December 2026

- **New video** (4:07, captions) on the DTI wiring page, under “Where these maps come from”: from water moving along nerve fibers to streamlines, the group table of 207 people, our 43 regions and the map of the caudate. The worked example averages six published values into one of ours (caudate and inferior frontal gyrus, 9.58). 720p, 17 MB, loaded only when played.
- **Player for Canvas**: `assets/video/player.html?v=tissue-to-brain-map` and `?v=scanner-to-wiring-map` show one video with its captions and no site menu, for embedding.
- The data release is unchanged.

## Links to Human Neurophysiology across the site — 24 December 2026

- The Human Neurophysiology page is now linked from the home page, Labs, Learn, This Week (Weeks 7 and 9), Lessons 6, 7 and 10, Labs 3, 5, 7 and 8, Recording EEG, Planning your EEG, the EEG demo, Denoising, Rhythm maps, the 3D viewer, the Quiz 6, 7 and 8 workspaces, the Module 2 report hub, the signal processing and spectrogram tutorials, and the glossary. Most links open the moment that fits: blinks, muscle, alpha, one contact’s own view, or the reference.
- The data release is unchanged.

## Video on the Genes page: from tissue to brain map — 24 December 2026

- **New video** (3:27, captions) on the Genes page, under “Where these maps come from”: one real tissue sample followed from donor and MRI through slabs, sections, dissection, RNA and microarray to z-scores, region averages and the DRD2 map. It uses real Allen Human Brain Atlas images and all 3,702 samples; the lab scenes are computer renderings. 720p, 17 MB, loaded only when played.

## Human Neurophysiology: scalp and intracranial EEG together — 24 December 2026

- **New page** (`data/human-neurophysiology/`): scalp EEG and intracranial recordings made at the same moment, during a working memory task (OpenNeuro ds004752, CC0; Dimakopoulos et al., 2022; Boran et al., 2019). Click a contact on the 3D head, or choose it from a list, to see its trace, spectrum and spectrogram; up to six sites at once, on the same scale and for the same stretch of time. Skin, muscles, bone, eyes, brain and hippocampus can each be shown, hidden or faded.
- **Ten moments to study**: waves that reach the scalp and waves that do not, blinks, jaw muscle, gamma, alpha during memory, and the reference. The page also explains the task and has the new video *EEG and intracranial recording* with captions.
- **Data**: 26 trials of 5 participants, 9.4 MB in 32 files; a visit loads one trial at a time (0.5 MB at most). Intracranial positions are the published MNI coordinates, with two ordering errors in the dataset’s tables corrected (sub-10, sub-11; the evidence is printed by the build script) and nine region labels that contradict their coordinates left out. Scalp contacts are at the standard 10–20 sites, because the study did not measure them.
- The data release is unchanged. New build script: `tools/build_human_neurophysiology.py`.

## The MAZE patient’s ECoG contacts in the 3D brain viewer — 23 December 2026

- **Intracranial contacts (ECoG)** is a new dataset in the viewer’s Data menu, with its own button: the 62 contacts of 8 electrodes (four strips, four depth electrodes), numbered and colored as in the course’s pictures. Each electrode can be shown or hidden. A chosen contact glows, and its card gives the structure it is in or over, MNI coordinates, the value of any map shown there, and the quality notes from the data release.
- **How they were placed.** From two pictures of the contacts on the patient’s own right hemisphere (side and below), fitted to the course brain by its outline (median 0.6 mm); strip contacts were then seated on the brain’s surface (moved about 2 mm on average). RAF was placed by its height within the frontal lobe instead: undoing the tilt between the two brains had carried it too far forward and down (corrected after an anatomical review the same day). Allow about 1 cm. Not used in the fit: both hippocampal electrodes came out in the hippocampus and amygdala.
- The data release is unchanged: the frontal electrodes still have no course region in `patient_electrodes.json`.
- Links from the MAZE session page and the Quiz 6 workspace. Short addresses: `?ecog=1`, `?ecog=RAHD,RPHD`, `&ep=RAHD4` (one contact). New build script: `tools/build_ecog3d.py`.

## Muscles in the 3D brain viewer — 23 December 2026

- **Muscles** is a new button in the viewer: 12 muscles of the jaw, face, back of the head and neck, left and right, with the lower jaw. They are real anatomy (BodyParts3D, CC BY 4.0) fitted to the course head: skull within 0.9 mm and scalp within 0.7 mm (median), then checked against muscle tissue in the MRI. 0.3 MB, loaded only when switched on.
- **Each contact lists its possible noise sources**: the muscles within 30 mm and the eyes, with the distance and what sets them off, and those muscles light up. A montage lists them for all its contacts. Clicking a muscle names it and the contacts near it.
- New panel, “Eyes and muscles as noise in EEG”. Links from Labs 3, 4, 5, 7 and 9, Recording EEG, Planning your EEG, the EEG demo, Signal processing, Lesson 9 and Quiz 7 open the muscles they mention. Short address: `?mus=1` or `?mus=temporalis,masseter`.
- New build script: `tools/build_muscles3d.py`.

## The 3D brain viewer across the site — 23 December 2026

- **Planning your EEG and the viewer work together.** The viewer’s EEG tab can show a montage: the 8, 12, 16, 18 and 19-contact sets of the planning page, or your own; contacts left out turn into small gray discs, and a list gives the brain regions nearest to the contacts in use. “Take this montage to Planning your EEG” opens the planner with the same contacts; the planner opens your choice, or its recommendation, on the head in 3D.
- **See this map in 3D** on every data page (with any marked regions outlined), beside each target map on the drug pages, on Compare (map A, map B, or both when at least one is fMRI or PET) and in the Data Explorer’s region, gene, DTI and fMRI tools.
- Direct links where the text names contacts or regions: Recording EEG, both EEG demo pages, Labs 1, 3 and 5–9, Lessons 1, 2, 5, 6, 7 and 9, Signal processing, Exporting a figure, the glossary (new: MNI coordinates, montage), both report hubs and the workspaces of the practice quiz and Quizzes 1–5 and 7.
- **3D Brain** is in the navigation bar, and on the home and Labs pages.
- Short addresses for the viewer: `?e=Fz,Cz` (montage), `?c=Cz` (one contact), `?f=memory` or `?g=genes~DRD2` (a map), `?r=caudate` (outlines), `&t=data|regions|eeg|view` (tab). Older links still open.
- Corrected: a heading on the spatial nulls tutorial still said 60 regions are worth about 34 observations; the median is 31.

## Data release v2027.2: complete region masks — 23 December 2026

- **What was wrong.** The Allen 3D atlas labels each voxel with the finest structure drawn there. The masks of v2027.1 used each structure’s own label, so they held only what was left once its parts were outlined: thalamus 6.1 of 21.1 cm³, amygdala 0.9 of 4.5, hypothalamus 0.1 of 2.6, fusiform gyrus 19.3 of 35.4 (its perirhinal part, where over half of the course’s fusiform samples were taken, was missing) and putamen 12.9 of 13.4. The fMRI and PET values of these regions were measured with those masks. All other masks were checked against the atlas and are complete.
- **What changed.** Five rows of the fMRI table and of the two PET tables. The 48 other masked regions keep their published values: the extraction was rewritten (`tools/build_region_values.py`) and reproduces every one of them. Gene, drug, DTI, resting-state, disorder and rhythm values are unchanged.
- **Rebuilt to match.** Region atlas, distances and size flags; fMRI map pictures; the 10,200 fMRI and PET rows of the spatial null tests (`tools/build_spatial_nulls.py`, new: the earlier script was not in the repository); the 200 random maps of each fMRI and PET map; the fMRI tables in `rhythms/`; two `pilot-analyses/` tables (`tools/build_fmri_derived.py`); the 3D viewer’s region solids.
- **Results that moved.** mRNA against PET: six of 13 receptors hold up inside the cortex as well as across the brain, not seven (D1 moves from p = 0.046 to 0.058). Gene-against-map pairs that survive the spatial test: 26.7% of 11,400 (25.0% before). DTI against functional connectivity with distance removed: 12 of 43 seeds pass, not 13. DRD2 against *reward*: ρ = 0.535, spatial p = 0.022.
- `data/release/v2027.1/` is now `data/release/v2027.2/`; v2027.1 remains in the Git history.

## 3D brain viewer: every dataset, and a simpler page — 23 December 2026

- **3D brain viewer** (`data/brain-3d/`) now shows every course dataset, each at the best coordinates it has. Voxel by voxel: fMRI (51 functions; 20 new) and PET (18 maps, from the published volumes). At the MNI point where it was taken: each of the 3,702 Allen tissue samples, for the 150 course genes. By course region, on the release’s MNI atlas: genes (also any of the 20,736 in the repository), drug targets, drug classes, antipsychotics, rhythms, disorders, DTI wiring and resting-state connectivity, painted on the brain or as solids, with the release’s own values.
- Colormaps by kind of data: 11 for values from zero up; 5 centered on zero for signed values. The page remembers the choice for each dataset while it is open.
- Page: one panel with four tabs (Data, Regions, EEG, View), buttons on the picture for the head, skull, contacts and a cut through the middle, and the explanations folded below. Older links still open.
- Checks: PET region means against the release, median r = 0.99; tissue samples averaged by region against the release, median r = 0.998; the 20 new fMRI maps use Neurosynth’s method, which gives r = 0.68–0.92 against seven maps from neurosynth.org.
- **Found in the release:** the region masks behind the fMRI and PET values were incomplete for five regions. Corrected in data release v2027.2, above.
- Data: 5.7 MB in all; a first visit loads about the same as before, the rest only when chosen. New script `tools/build_layers3d.py`.

## 3D brain viewer: head, skull, eyes, brainstem and EEG contacts — 23 December 2026

- **3D brain viewer** (`data/brain-3d/`): the head (scalp), skull and eyes around the brain, each with its own color and opacity; the brainstem and cerebellum completed down to z = −72 mm; and the 32 contacts of the lab’s cap, named, with adjustable color and opacity. Click a contact, or choose it from the list, and it glows, with a line to the nearest brain surface, the distance and the regions there. Cross-sections can show the head around the brain. Links and saved pictures include all of this; older links open as before.
- Source: the MNI ICBM152 nonlinear 6th generation symmetric average, warped onto the viewer’s base brain (affine, then SyN; correlation inside the brain 0.83 before, 0.92 after). Skull, scalp and eyes were segmented from it. New script `tools/build_head3d.py`; the atlas itself stays outside the repository.
- Contacts: 26 standard sites measured along the 10-20 arcs of this head; F11, F12, FT11, FT12, M1 and M2 from the cap layout stored in the lab’s Curry files, which matches the 26 measured sites to about 2 mm (median).
- The fMRI maps now reach z = −72 mm too: 99% of the *sleep* map’s signal is shown (52% before) and 94% of *heart rate* (82% before).
- Data: 3.2 MB in all (2.6 MB before); the skull and the head for the cross-sections load only when switched on.

## 3D brain viewer — 23 December 2026

- New page **3D brain viewer** (`data/brain-3d/`): 31 Neurosynth association maps and 54 brain regions on one MNI152 brain that can be turned, moved, zoomed and cut open along three planes. Up to eight functions at once, each with its own colormap, opacity, threshold and scale; each region with its own color and opacity; adjustable brain surface. Clicking the brain gives MNI coordinates, z values and nearby regions; each map lists its strongest points. Views can be saved as a picture or shared as a link.
- Data: 2.6 MB in all, built by `tools/build_brain3d.py` from the aligned NRRD volumes (about 270 MB, not in the repository); a first visit loads the brain surface, one map and one region, and the rest loads when switched on. Uses the Three.js copy already on the site; code in `assets/js/brain3d.js`.
- Source notes: the fMRI files and the base brain use different grids, so the transform was checked against the data (see the script); the mask named “medial frontal gyrus” lies on the lateral surface and is shown as the middle frontal gyrus; the hypothalamus and septal nucleus masks are spheres and are labeled as such.
- Linked from Data; search index, URL list, licenses (new `LicenseRef-MNI-ICBM152`) and the smoke test updated.

## Lessons: the EEG recording as Module 2's end goal — 22 December 2026

- **Lessons** index: Module 2 now states its end goal (each group's own EEG recording, 22 February–4 March, the data for Part B of the Module 2 report).
- Lessons 6–10 each open with a short "Toward your EEG recording" note: what the lesson adds to the EEG analysis, where it stands in the recording timeline, and links to Recording EEG with the lab system, Planning your EEG and the Colab notebooks.
- Corrections: Lesson 6 said EEG recording starts in Week 7 (sessions run in Weeks 8–9) and that the mains returns "in Week 8" (it returns in the Lab 6 noise-lab file, Week 7, and in the EEG recordings); Lesson 9 said two pairs of demo contacts were gel-bridged (three pairs, two in both recordings) and now notes that the contacts beside the reference (Cz, CPz) were nearly flat.

## Planning your EEG: contact selection and a coverage optimizer — 22 December 2026

- New page **Planning your EEG: which contacts to record** (`labs/eeg-planning/`): the trade-off between set-up time and coverage for the 32-contact gel cap. Published gel-cap preparation times (Heijs et al., 2021; Ng et al., 2022; Fiedler et al., 2022) and an adjustable course estimate (fixed part + time per contact + re-gelling), with a chart; what a smaller montage costs (average reference, interpolation and PREP checks, ICA, the surface Laplacian, contacts near the eyes, muscles and the reference electrode), with references; a map of the demo's contacts colored by the share of their signal that was eye or muscle activity.
- **Coverage optimizer**: click contacts on a head diagram (click again to require one), and it returns a montage of the same size covering the same regions, with a second diagram, arrows from each requested contact to its replacement, a reason for each change and warnings for poor contacts it had to keep. The score combines coverage of the requested regions, each contact's eye and muscle load in the demo, distance to the reference electrode (Cz, CPz), optional demo faults (broken contacts, high impedance, gel-bridged pairs), crowding, neighbors and balance over the head. Data in `labs/eeg-planning/planning.json`; code in `assets/js/eeg-planning.js` (checked to give the same montage as the Python version used for testing on 150 random requests).
- Test on the demo recordings: six starting montages analyzed with the planning notebook's automatic pipeline, as requested and as recommended, against the full cap (results table and chart on the page).
- Linked from Labs, Recording EEG with the lab system and Denoising the EEG demo; search index and URL list updated.

## EEG notebooks: recording quality, any number of files, and a planning notebook — 22 December 2026

- **Notebook 1** (`01_clean_eeg.ipynb`) now takes any number of recordings from one participant (for example rest, easy, medium, hard and rest2), each with a condition label (read from `…_EEG_<condition>` names) and an optional session number for each cap fitting; contact checks, interpolation and ICA run per session. New sections read what the Curry `.cdt.dpa` headers record (start times, durations, gaps, sampling rate, amplifier, cap, units, markers) and every **impedance check** (in kΩ, plotted against the lab's target, with the check used for each file and how long before it was made; extra channels at 250 kΩ are flagged as not attached), then a **recording quality report** for every contact and file: impedance, signal size, flat lines, line noise, power above 30 Hz, drift, large swings, neighbor correlation and gel bridges, with good/check/bad status, plus file length, clean windows, blink rate (VEOG), heartbeat (EKG), EMG level and a verdict. New settings `CONDITIONS`, `SESSIONS`, `PARTICIPANT`, `IMPEDANCE_KOHM`, `MIN_MINUTES`; new outputs `recording_info.csv`, `impedances_kohm.csv`, `quality_*.csv`, and a file manifest in `cleaning_summary.json`.
- **Notebook 2** (`02_compare_conditions.ipynb`) compares every condition with a reference condition (rest by default), shows alpha over the whole session file by file and the first rest against the second, writes one value per participant (`participant_values.csv`) and, with several participant codes, runs Wilcoxon and Friedman tests across participants.
- New **EEG planning** notebook (`00_eeg_planning.ipynb`): on the demo recordings, choose a subset of contacts (presets: full 32, 19 classic 10-20, the 18 contacts of the course groups, 8 minimal, or a custom list); the notebook deletes the other channels and runs the same automatic cleaning and analysis on the chosen contacts only, then compares cleaning, per-contact changes and the group findings with the full cap. Linked from **Denoising the EEG demo**, whose own-recordings section and step-by-step instructions are updated. Search index updated.

## Colab notebooks: master-copy note — 22 December 2026

- Notebooks 1 and 2 (`data/eeg-denoising/notebooks/`) open with a note that the Colab link is the course's master copy: students can run cells and type their own values, but nothing they change is saved back; to keep their work they use *File › Save a copy in Drive*.

## Lab 9 runs in Colab — 21 December 2026

- **Lab 9: EEG analysis clinic** no longer asks for a local Python install (`mne`, `curryreader`). The plan now runs Notebook 1 (check and clean, if not finished in Lab 8) and Notebook 2 (compare rest against each load level) in Google Colab, with links to both and to Denoising the EEG demo; settings ask for a laptop, the EEG files and a Google account. The optional ICA step now compares results with and without the components removed in Notebook 1. Search index updated.

## Denoising the EEG demo: the surface Laplacian and Colab notebooks — 19 December 2026

- **Denoising the EEG demo** gains **Step 5: The surface Laplacian**, framed by the course's space-and-time theme: the structure it expects (distant sources and the reference are smooth across the scalp, local cortex is sharp), what it computes (the potential minus its neighbors' average; curvature, current source density, reference-free), an interactive simulation of a line of 15 contacts with a local source, a distant source of adjustable spread, a reference and muscle under one contact, and two real-data charts: the share of each contact's signal that its neighbors predict, by band and recording, and alpha coherence and envelope correlation against distance, average reference and Laplacian. Its limits (local muscle stays, broad brain activity is lost, edges, cap density, template positions). New data file `data/eeg-denoising/laplacian.json`.
- The page's own-recordings section now uses two **Google Colab notebooks**: `data/eeg-denoising/notebooks/01_clean_eeg.ipynb` (contact checks, Zapline, interpolation, average reference, ICA with ICLabel and eye and muscle checks, decision cells, cleaned and Laplacian files and a summary of every setting saved to Google Drive) and `02_compare_conditions.ipynb` (band power by contact and group, average reference and Laplacian, alpha above the aperiodic background with a muscle check, the Laplacian's neighbor-prediction and distance checks, alpha over time). Step-by-step Colab instructions; `eeg_denoise.py` remains for running locally.
- References added: Donoghue et al. (2020), Kayser and Tenke (2015), Perrin et al. (1989), Vinck et al. (2011).
- Notebook 1 now reports the share of variance carried by the removed components with the same measure as the page (55% for the demo; ICLabel's five components alone 34%). The EEG demo page (Step 7), Recording EEG with the lab system and Lab 9 point to the Colab notebooks instead of the script. `REUSE.toml` covers `*.ipynb` (MIT).

## Denoising the EEG demo; demo task described — 19 December 2026

- New page **Denoising the EEG demo** (`data/eeg-denoising/`): the two demo recordings cleaned with current best practice while every channel keeps its identity: Zapline line-noise removal, PREP bad-channel criteria and an electrical-distance check for gel bridges (F12–FT12 and Cz–CPz in both files, F11–FT11 in the task), interpolation of T7, Cz and CPz, extended-infomax ICA with ICLabel plus eye-channel and spectral-slope checks (ICLabel labeled the main horizontal-eye component brain), and a surface Laplacian. Interactive charts compare four versions of the analysis, spectra before and after, every contact, the ICA high-pass cutoff (0.5, 1.0, 1.5 Hz) and the variance each contact keeps. Runs on `data/eeg-denoising/eeg_denoising.json`; the whole cleaning is a downloadable script, `data/eeg-denoising/eeg_denoise.py`. New widget `assets/js/eeg-denoising.js`.
- **EEG demo data analysis**: the recordings are now described (baseline: eyes open on a fixation cross, recorded first; experiment: scrolling social media feeds on an iPhone, recorded second; the participant talked during both), with what that means for alpha, delta, theta and gamma in Step 6, the Cz–CPz bridge in Step 1, the denoised results, and an optional cleaning step in Step 7.
- Lesson 9 (Step 2): removing sources rather than contacts with ICA, and why interpolation is a last resort; Step 4: gamma that survives ICA. Lesson 10 (Step 4): what the demo’s design (fixed order, different screen and posture, talking) teaches about rests, counterbalancing and silence during blocks.
- Tutorial **Signal processing**, Brain rhythm or artifact?: new rows for talking and gel bridges; link to the denoised results.
- Recording EEG with the lab system: gel bridges, no talking during blocks, phone or tablet at eye level, rest with the same screen and posture. Labs 8 and 9 and Part B of the Module 2 report point to the denoising page (optional cleaning, reported).
- Data index, search and the URL list updated.

## Brain rhythms against eye and muscle artifacts — 18 December 2026

- New shared widget `assets/js/eeg-artifact-sim.js`: synthetic scalp-EEG spectra (1/f background, alpha and theta peaks) with sliders for mental load, muscle tension and eye movements and a 60 Hz mains switch, at four sites (midline, back of the head, temple, near the eyes). It shows the spectra with the five course bands shaded and labeled, the task ÷ rest ratio by frequency, the change in every band at every site, and a plain-language reading of each fingerprint.
- Tutorial **Signal processing**: the bands table now uses the course bands (1–4, 4–8, 8–13, 13–30, 30–45 Hz) with what else lands in each band; new section **Brain rhythm or artifact?** with the widget and a table of the evidence for brain, muscle, eye, mains and electrode-contact changes; tips and tool links updated for the 32-channel recordings.
- Lesson 6 (new Step 2b, “Peak or plateau”) and Lesson 9 (Block 3) embed the widget; the Lab 5 forehead guide points to the tutorial.
- **EEG demo data analysis**, Step 6: a table of the evidence in the real recordings, computed with the notebook’s steps: upper-alpha decrease and peak slowing (informative); low-frontal delta that follows the horizontal eye channel (ρ = 0.78); beta and gamma whose change grows with frequency, flatten the 20–45 Hz slope at the back of the head and edge sites, and concentrate in rejected windows (muscle).

## Quizzes 7–8, Lessons 9–10 and the Week 10 lecture moved to EEG — 18 December 2026

- Lesson 10, Step 4 is now **Statistics on EEG band power**: a simulated class gives alpha change from rest at three loads, the second rest and edge- against midline-gamma, one value per participant; Friedman across loads, Wilcoxon for the second rest and for edge against midline. New sliders for time alone and muscle.
- Lesson 9: EMG is framed as the largest signal from outside the brain, with a paragraph on where muscle lands in EEG (EEG demo, Steps 4 and 6); Quiz 7 now uses the Lab 6 noise-lab file, the Lab 7 EMG demo file and the EEG demo.
- Quiz 7 gains Part 7D (muscle in the EEG demo); Quiz 8 Part 8D is rank tests on EEG band power. Tool lists in `schedule.json` updated.
- The Week 10 Thursday lecture is now “Effort, load and time on task; what scalp EEG can and cannot say”.
- Labs 6–9 link to their renamed Canvas pages (the old Canvas addresses still work).

## Module 2 moves to EEG; new EEG demo data analysis page — 18 December 2026

- Module 2 data now come from the lab’s Compumedics Neuroscan EEG system (32-channel gel cap, Curry 8), recorded by each group outside class in Weeks 7–9. Thursday labs keep the SpikerBox for demonstrations of muscle activity and hands-on practice with noise, filtering and spectra.
- New page **EEG demo data analysis** (`data/eeg-demo/`): the steps of `Baseline_vs_Experiment_EEG.ipynb` on two demo recordings (rest and task), in the browser: raw, high-passed and re-referenced traces; 2-s windows and a rejection-threshold slider; spectra; band power and % change; scalp maps; an edge-versus-midline artifact check. It runs on `data/eeg-demo/eeg_demo.json` (per-window band power and spectra, peak-to-peak swings and MNE’s topomap interpolation as a weight matrix, all derived with MNE 1.13 and curryreader); at the default settings it reproduces the notebook’s table exactly. The raw recordings stay in the course Drive folder.
- New page **Recording EEG with the lab system** (`labs/eeg-system/`): booking, cap fitting, gel, impedance, the rest / load levels / rest recording order, Curry file names, cleaning. Draft: unknown details are marked “to confirm”.
- Rewritten as drafts: Labs 6–9 (Lab 6 pilots the EEG task; Lab 7 is a task-EMG demonstration; Lab 8 practices cleaning and checks your EEG files; Lab 9 is the EEG analysis clinic) and Part B of the Module 2 report (your task EEG). Lab titles updated in `schedule.json`.
- Updated for the EEG model: the labs hub, safety and consent (gel cap, hygiene, Curry header fields), files and naming (`.cdt` + `.cdt.dpa`), the syllabus overview, the data index, search and the URL list.

## MAZE: fireflies fade into the mist — 18 December 2026

- Fireflies now sit a little under the mist: with distance they take on the water's color and become see-through (fully clear within 3 units of the eye, 25 % of their opacity left by 14 units), so far ones are faint. Up close they are larger and brighter than before: warm gold, 1.0 unit wide, 95 % opaque. Settings are `FF_VEIL` in `assets/maze/maze-render.js`.

## MAZE: sessions saved to the course Drive folder; brighter fireflies — 16 December 2026

- With **Record my session** ticked, each session is saved as one file, `MAZE_DATA_<yyyymmdd-hhmmss>_<player code>_<id>.json.gz` (gzip-compressed JSON, format "MAZE_DATA v1", described in `assets/maze/maze-drive.js`): the player code, settings, device, the trajectory and events as columns (enough to rebuild the original three log files exactly), and a summary with time on game, rewards found (targets reached), distance traveled, rounds completed and the score shown. Saved every 60 s and at the end, to the MAZE folder on the course Drive, by a Google Apps Script web app (`tools/maze-drive/Code.gs`, set-up steps in its README). The receiver is deployed (project "MAZE_DATA receiver") and its address is set in `MAZE_DRIVE_URL`; saving, replacing, listing and loading were tested from the live site's address.
- Reading: `listSessions()`, `loadSession()`, `toOriginalFiles()` and `trajectoryRows()` in `assets/maze/maze-drive.js` for site pages; `tools/maze_combine.py` stacks downloaded sessions into `maze_sessions.csv`, `maze_trajectories.csv.gz` and `maze_events.csv`.
- Two independent check boxes replace "Record my session": **Save my session to the course Google Drive folder** and **Let me download my session files at the end** (the MAZE_DATA file with the three original log files; it replaces the `_session.json` file). Either needs a player code. If Drive cannot be reached and download was not ticked, the downloads are offered instead. The record notes which were chosen (`settings.data_collection`).
- Fireflies are easier to see than in the original but not glaring: pale gold, about 0.7 units wide, 65 % opaque, drawn over the water and not dimmed by the mist.

## Deploy fix: license check — 16 December 2026

- The deploy for "MAZE site additions" stopped at the license check (`reuse lint`): `assets/maze/Positions.csv` had no copyright or license entry. `REUSE.toml` now covers it, and gives three.js (`assets/vendor/three-0.160.1/`) its own copyright line.
- `tools/check_licenses.py` runs the same check locally (`reuse lint` when installed, otherwise its own coverage check), and `.githooks/pre-push` runs the Action's three checks before every push once `git config core.hooksPath .githooks` is set. README updated.
- `urls.csv` lists `data/maze/game/`.
- `tools/build_data.py` (and `build_surrogates.py`) now write JSON with LF line ends on every platform. On Windows, `datasets.json` was rebuilt with CRLF, so `validate.py` reported it out of date there although the file was correct.

## Playable MAZE game — 16 December 2026

- `data/maze/game/` Play the MAZE game: the foraging game from the intracranial MAZE session, rebuilt for the browser from the original Blender Game Engine file (logic bricks, Python scripts, `Positions.csv`, 60 logic steps per second). Reached from a new card on the MAZE session page; the Data page card and the search index mention it.
- Versions: Patient session (WALLS with the sync flash square and click), WALLS (no flash) and MIST (walls fade into the mist too). Rules: Exact original by default, which keeps the original's quirks (the first target set added twice, two sets at each round's end, two targets reached on one tick counted once, a round that waits on the start square); or Fixed, which plays one set per round, counts every target, lets the player end a round anywhere on the start square and stops after the last set.
- Data collection (placeholder): a check box and a player code. When ticked, the game writes the original's three log files (`Trajectory_<month>_<day>_<hour>_<minute>.txt`, `_event.txt`, `_message.txt`, same format) and a `_session.json` with the settings, screen and browser, for download one by one or as a zip. Nothing is uploaded; `UPLOAD_URL` in `assets/maze/maze-app.js` is left empty for the course drive destination.
- Check: replaying the recorded session's path through the exact rules reproduces all 123 groups of logged events.
- Look matched to the original running on a lab laptop: 16:9 frame, sRGB display of the original's linear colors (mist mixed in linear light), and the measured position, size and color of the clock, messages, score and sync square.
- Drawing uses three.js 0.160.1 (MIT, `assets/vendor/three-0.160.1/`). The water texture, firefly sprite and sync click are generated in the browser; the original image and sound files are not included.

## Review fixes: definitions, fMRI coverage, accuracy, teaching and access — 16 December 2026

Changes made in response to the two independent site reviews (scientific accuracy; educational value) and their synthesis.

- **What the values are.** Gene maps are z-scores within the Allen tissue-slab class (cerebrum, brainstem or cerebellum), not relative to a whole-brain average; fMRI values of 0 mean no preference for the term; rhythm values are normalized log band power (Taylor et al., 2022), not the fraction of power. Corrected on Lessons 1, 2, 6 and 7, the data pages, the explorer, the z-score and binned z-score tutorials, the glossary, `datasets.json` (and `tools/build_data.py`), the gene, fMRI and rhythm READMEs and metadata, with dated correction notes.
- **fMRI coverage.** The seven course regions without a clean atlas mask (nine release rows) are now blank in `fmri_functions.csv` and gray on the maps, so fMRI comparisons use 53 regions. The fMRI surrogates, the 7,500 fMRI rows of `gene_map_null_tests`, the spatial-nulls page figures and READMEs and the 50 fMRI map images were rebuilt. Numbers quoted for fMRI comparisons (for example HTR2C against reward) changed. `tools/validate.py` allows these blanks.
- **Accuracy fixes** across lessons, tutorials and labs: partial correlation and shuffle wording (Lessons 3 and 5, Compare), Ward linkage label (Lesson 4), Bonferroni wording (Lesson 10), the effective-n formula named for a mean and a whole-autocorrelation estimate added (Lesson 8), noise adds power to the tension index (Lesson 9), mains frequency, the HMM–k-means relation, UMAP global structure, PCA variable counts, the decoding readout below 50%, EKG rate range and exercise physiology, ventricular ectopic beats, a tapered integrated autocorrelation time on the Lab 2 analysis page (`tauIntTapered` in `biosignal.js`), EOG size, blink origin and battery wording (Lab 3 guide), what the forehead Fp sites record and what EEG measures (Lab 5 guide), “PET and SPECT”, presynaptic targets, region counts and a release README region name.
- **Lab 5.** Filter 1–500 Hz so the alpha check can work; a prediction step before recording and the conclusion in a collapsed box; the Quiz 4 item rephrased as a question.
- **Lesson structure.** Mains peaks moved from Lesson 8 to Lesson 9 (new Step 3); EMG rank tests in Lesson 10 marked as Lab 9 preparation; Quiz 6, Quiz 7, schedule, lesson index and Lab 9 updated to match. Every lesson block now has a breakout task and a poll with its answer. Lesson 3 introduces the formula p-value; Lesson 4 names the UMAP tutorial as pre-work; Lesson 6 says why its halves belong together; Lesson 10 explains its shifted-label bar. Banner text shortened.
- **Compare** labels the spatial p as the one to report and shows the ordinary p beside it.
- **Navigation and wording.** This Week uses lesson titles; “Tutorials” on the home card; syllabus module weeks; neural decoding summary; Module 2 quiz workspaces have parts linked to lesson steps; Your EMG named as the graded tool; Lab 2's PCA step marked as a preview; glossary corrected and extended with aliases; search index updated; Find-box examples match each page.
- **Access.** Help page no longer claims every tool works with the keyboard; pages without a `<main>` element get a main landmark and the skip link; lesson and tutorial figures get text labels pointing to their readouts; lighter lesson labels; larger controls; ρ stays lowercase in uppercase titles.
- Not done here: video captions, a rebuild of the gene maps with abagen, keyboard-operable brain maps, narrow-screen lesson figures, a montage step for Quiz 6, worked examples per lesson and lab Question/Predict boxes beyond Lab 5. The Canvas quizzes were not changed.

## Tuesday blocks labeled on the lessons — 16 December 2026

- Lessons 1–10 now mark the three Tuesday Zoom blocks: a “Block 1/2/3” banner before each block's first step (with its steps and minutes in the session), step labels that read “Block 2 · Step 3”, and a one-line plan with links in each “Today you will” box. Lesson 1's Step 4 is marked as the quiz introduction.
- Lesson 9: Step 1 is split so each block has its own step. The new Step 2, “Removing what contacts share”, uses the Step 1 figure's method menu, notch and loose-contact options; the EMG tension index is now Step 3.

## Forehead EMG lab pages — 15 December 2026

- `labs/forehead-emg/` Analyze your forehead EMG (Labs 5, 7, 8 and 9): reads Spike Recorder .wav + events and .nwb files, or a synthetic recording of the Lab 7 protocol with known activation. Filters and removes detected mains peaks, compares spectra at rest and under each load, computes tension by block and load (dB relative to rest, as on Your EMG, and % of a maximal frown from the calibration), first against second half of each block, and the envelope's autocorrelation with a task-against-rest test that counts blocks instead of samples.
- `labs/eog-vs-emg/` EOG and EMG from one forehead pair: one wide-band forehead channel (.wav + events, .nwb, or a synthetic recording with eye movements, blinks, frowns, eyebrow raises, chewing and arithmetic). Mains peaks found and notched; a time–frequency map by Morlet wavelet convolution in the frequency domain, normalized to rest; signal-to-noise of muscle against rest, eye movements and blinks by frequency; a search over all bands for the one that best separates muscle; three envelopes compared for selectivity and blink-locked leakage; an optional blink mask from a blink detector; and the leakage tested against shifted alignments.
- `assets/js/biosignal.js`: wavelet power, RMS envelope, bin means, mains detection and notches, and the two synthetic forehead recordings. Linked from the Labs index and the Lab 5, 7 and 9 pages.
- Forehead recordings now use one channel: two contacts on the forehead with the ground on the mastoid process. Labs 5, 6 and 7, the file log list and both synthetic recordings were changed to match (no brow-pair second channel, no cheek monitor).

## Lab analysis pages for EKG and EOG — 15 December 2026

- New pages that read students' own Spike Recorder files in the browser: the older .wav plus `-events.txt` pair, or a Spike Recorder 4 `.nwb` file (several series, any rate). Each also opens with a synthetic recording that has known answers.
  - `labs/lab-2/analysis/` Analyze your EKG: filters, autocorrelogram and decorrelation time, threshold-triggered heartbeats, RR intervals and Poincaré plot, beat shapes in PCA, UMAP and a clustergram, spectrum, and averaging of neighboring versus random beats.
  - `labs/lab-3/analysis/` Analyze your EOG: marker- or detector-triggered averages for each movement, latency, movements sorted by shape (PCA, UMAP, clustergram), spectra, and how high-pass filters change the EOG's autocorrelation.
  - `labs/ekg-vs-eog/` EKG and EOG compared: two shapes of memory, spectra, a correlation test with a circular-shift null, the heartbeat inside the EOG, and trial-to-trial dependence.
- Shared code: `assets/js/biosignal.js` (file reading, filters, correlation, PCA, clustering, synthetic data) and `assets/js/labui.js` (loader and cluster panel).
- Vendored h5wasm 0.11.1 (reads .nwb/HDF5; NIST and HDF5 license) and umap-js 1.4.0 (Apache-2.0). Linked from the Lab 2 and Lab 3 pages and the Labs index.

## One color rule for brain maps: red means more — 15 December 2026

- **All-positive maps** (DTI wiring, PET binding, resting connectivity, rhythm band power, Allen sample counts) now run from white (lowest) to dark red (highest), using the red half of the gene-expression scale. Before, they ran from yellow (low) to dark blue (high), so on those maps blue meant *more*.
- **Signed maps** are always blue–white–red with white at zero, as the gene-expression maps are. This now happens automatically for any map with negative values: 57 maps that were on the old yellow–blue scale move to it (rhythm z-across-regions and log-ratio versions, connectivity with the average removed, and 6 PET maps).
- So blue now always means below zero; red always means more.
- Map legends show the right unit for derived maps (for example "z across regions" instead of "relative band power").
- The data explorer's DTI connectivity matrix now runs white to red instead of green.
- Applies everywhere maps are drawn: data pages, Compare, lessons and tutorials (`assets/js/brainmap.js`, `lessons/kit.js`).

## Videos now play from the site — 15 December 2026

- **Fixed: "Unable to load video" on the Patterns views.** The seven explainer videos (PCA, PCA loadings, UMAP, clustering, Allen atlas, DTI, fMRI) were embedded with Google Drive's player, which fails in many browsers, for example when the viewer is signed in to a Google account or blocks third-party cookies. They now play from the site itself (`assets/video/`, H.264 720p, 86 MB in all) on the data explorer's Patterns views, the PCA, UMAP and clustering tutorials, and the references page. Each player still links to the Google Drive copy as a fallback.
- Licenses for `assets/video/` added to `REUSE.toml`; `*.mp4` marked binary in `.gitattributes`.

## Lessons now published — 15 December 2026

- **Fixed: the Lessons pages were missing from the live site.** The deploy workflow copies an explicit list of folders, and `lessons/` was not on it, so every lesson address returned "Page not found". It is now copied.
- **Safeguards:** the deploy now stops if any address in `urls.csv` is missing from the assembled site, and `tools/check_site.py` fails locally if a folder with pages is not on the deploy's copy list.
- **Home page:** added a Lessons button after This Week.

## Space and time overview lesson — 15 December 2026

- **New overview page, Lessons › Space and time: when the usual statistics break.** A table of the classical assumptions and how brain maps and recordings break them, then six interactive challenges on simulated data with known answers: unrelated smooth maps (ordinary p, shuffles, effective sample size, spatially matched random maps), unrelated autocorrelated time series (adding the circular shift), copied measurements, shared drifts and gradients, cross-validation leakage through time, and many correlated tests (Bonferroni against the maximum statistic). Each has a classical case where the familiar tests work and a brain or behavior case where they do not, and ends with a checklist that points to the weekly lessons.
- Listed first on the Lessons page; added to site search.

## Interactive lessons — 15 December 2026

- **New section, Lessons** (in the site menu after This Week): ten guided, interactive lessons, one for each Tuesday session from January 5 to March 9. Each walks through that week's methods step by step and ends with what to be ready for in that week's quiz, with links to the quiz workspace, the data pages and the tutorials.
- Module 1 lessons (1–5) run on the course data release: maps as tables, regions and z-scores, comparing two maps with shuffles and spatially matched random maps, PCA, clustering and the best of many tests, and wiring with distance removed, mRNA against PET and how drug maps are built. Lesson 6 covers report figures and reading a spectrum; Lesson 7 the rhythm maps and their bridges to Module 1.
- Module 2 lessons (8–10) use simulated data with known answers where the real data are students' own or not in the release: behavioral states with k-means and an HMM, choosing the number of states, shifted-event nulls, mains peaks, referencing and bad contacts, the EMG tension index, event-locked averages, corrections for 72 tests, decoding without leakage, and Friedman and Wilcoxon tests.
- Lessons do not give quiz answers: maps that a quiz asks about are left out of their menus, and Lesson 6 uses practice band maps built from shuffled values.
- The week schedule now links each Tuesday to its lesson. Added to site search.
- Spatial autocorrelation tutorial: the strategies table now tests both maps against their spatially matched random maps and reports the larger p, like the Compare page.

## Spatial autocorrelation tutorial — 15 December 2026

- **New tutorial, Learn › Spatial autocorrelation.** Built on the real course data: how a correlogram is made (every pair of regions, product of z-scores against distance), correlograms for all ten datasets with a summary table, autocorrelation painted on the brain from the cuneus (distance, correlogram prediction and observed similarity across every map in a dataset; any region can be the seed), a real map beside a shuffled map and a spatially matched random map, and nine strategies for reducing the impact of autocorrelation with a live comparison (ordinary p, shuffles, effective n, spatially matched maps, cortex only, spatial eigenvectors removed).
- Linked from the Tutorials page (statistics section), the spatial nulls tutorial and the glossary; added to site search.

## Spectrogram and neural decoding tutorials — 15 December 2026

- **New tutorial, Learn › Spectrograms.** A simulated sensorimotor contact with planted rhythms: window length and the time–frequency trade-off (with a test signal), Morlet wavelets, z-scoring each frequency, grouping frequencies into bands and the choice of reference (the time version of binned z-scores), and band envelopes (filter, Hilbert envelope, bin, log, z-score) as the feature table for decoding.
- **New tutorial, Learn › Neural decoding.** A simulated maze player with a simulated 24-contact recording: behavioral states from an HMM, state-averaged maps, LDA decoding with whole rounds held out, a time-shifted label null, random-bin cross-validation against held-out rounds on a recording with no behavior effects, per-contact information maps, a resting-alpha map against the information map with shuffled and electrode-shifted nulls, and an HMM fitted to the brain data alone.
- Both are linked from the Tutorials page (Module 2); signal processing links to both, and the HMM tutorial links to neural decoding. Added to site search.

## Hidden Markov models tutorial — 14 December 2026

- **New tutorial, Learn › Hidden Markov models.** Builds an HMM step by step on a simulated maze session whose four behavioral states are known: z-score and cluster the moments as in Module 1 (hierarchical clustering and k-means), see why clustering flickers, add a transition matrix, fit with expectation–maximization, decode with Viterbi, choose the number of states on held-out rounds, and test the states against the game with circularly shifted data. Everything runs in the browser.
- Linked from the Tutorials page (Module 2) and from the end of the hierarchical clustering tutorial; added to site search.

## Module 1 quizzes follow the lesson plan — 14 December 2026

- **New quiz parts.** Quiz 1 Part 1C *How many observations?* (effective number of observations, smallest detectable correlation, the histogram of random maps, all regions against cortex only); Quiz 2 Part 2A is now *Structure across many maps* (clustergram, PCA and UMAP) and Part 2C *The best of many* (Strongest positive and the p-value that allows for picking it); Quiz 3 Part 3A adds DTI against functional connectivity, distance decay and clustering the wiring; the practice quiz adds *One observation*. Each quiz page has a workspace for the new part.
- **60 regions.** Quiz wording and answer keys use the 60 regions the site shows (the three cerebellar nuclei counted once); all keys were recomputed on the site from release v2027.1.
- Schedule (This Week, Quizzes) shows the new quiz focus and tools; the Module 1 report hub's “Builds on” column lists the new parts; site search describes the new parts and no longer says 62 regions.

## Compare: all correlations — 14 December 2026

- **All Correlations** button beside Map B on the Compare page: a small histogram of how map A correlates with every map in map B's current list (the chosen category, or the whole dataset), computed exactly as the summary computes the real correlation (same regions, correlation and merged regions; distance from the seed removed for DTI wiring). The map shown as map B is marked in yellow, and the caption gives the number of maps, the median and how many correlate at least as strongly. It stays open and redraws as either map, the category, the region set or the correlation changes.

## Legible figure text — 14 December 2026

- **Binned z-scores, Figure 1**: the "subcortex and brainstem" and "cerebellum" labels no longer overlap; a label that would run into its neighbor drops to a second row with a line to its bar. Labels over bars in Figures 3 and 4 have a dark outline, and the smallest text is a step larger.
- **Spatial nulls**: the key of Figure 3 sits above the plot instead of under the cut-off line, "nominal 60 regions" no longer covers the last bar, and the axis title of Figure 6 no longer overlaps the pair counts.
- **Signal processing**: the spectrogram diagram was redrawn with room for the band names (they were cut off), separate frequency and time labels ("0 Hz" sat on "0:00"), and larger, higher-contrast text.
- **Z-scores**: larger labels on the bell-curve icon.
- **Data Explorer**: point names on the PCA, UMAP and biplot plots are placed so none overlap (names with no free spot are left off and come back on zoom; hover always names a point). Clustergram and heatmap row and column names are sized to the space each row gets, and the clustergram names every second or third gene when there are too many to fit. The last slanted region names on the bar plots are no longer cut off.
- **On a phone**: figures on the binned z-scores, spatial nulls and signal processing pages keep a readable size and scroll sideways; the Explorer heatmaps and clustergram do the same; PCA and UMAP keys sit under the plot; bar charts on the dataset pages break long region names over two lines; the Compare scatter key sits under the plot; and long axis titles wrap instead of being cut off.

## Cleanup — 14 December 2026

- "Why a p-value on a brain map is usually too small" now describes what the Compare page does (one spatial p-value from random maps over the regions compared, both maps tested), instead of the two p-values it used to show; the code comments in `compare.js` and `data.js` say the same.
- Glossary: new entry, *Surrogate map (spatial null)*. Module 1 report instructions ask for the spatial p-value from the summary. The Data page card for Compare mentions it.
- Site search now finds the two Learn pages it was missing (spatial nulls, binned z-scores) and the four dataset-against-dataset panels.
- Dataset-against-dataset panels on a phone: captions above the plots instead of in them, shorter labels, legends below the plots, and heatmaps that scroll sideways; a link to a panel (`#dti-fc` and the like) lands on it after the map above has drawn. Compare page histogram legends moved below the plots so the plot toolbar no longer covers them.

## Spatial p-values over the regions compared — 14 December 2026

- **Random maps generated over the regions actually compared.** Cutting whole-brain random maps down to cortex, or to the regions another map covers, made p-values too small: D2 PET against schizophrenia went from p = 0.244 to 0.050 that way, and HTR2A against 5-HT2A PET over cortex showed p < 0.005 where the release's own test gives 0.09. Every map now also has random maps generated over its cortical regions and over its regions outside the cortex (`spatial-nulls/surrogates/*.cortex.bin`, `*.sub.bin`, 5.2 MB; `tools/build_surrogates.py --set cortex|sub`), and the Compare page and the dataset-against-dataset panels use only random maps generated over the regions compared.
- **Both maps are tested; the larger p-value is reported**, so swapping map A and map B no longer changes the answer (haloperidol against D2 PET gave 0.478 one way round and 0.179 the other; it is now 0.478 both ways). The note beside the p-value gives the other test.
- **The strongest-match buttons do the same**: the search is repeated with random versions of map A and, where every map in the list has them, with each listed map replaced by its own random version; the larger p is reported. Genes from the full repository, which have no random versions, now get this test from the list's random maps instead of the Šidák approximation.

## Dataset against dataset — 14 December 2026

New panels that set one whole dataset against another, each shown on the pages of both datasets and listed on the Patterns page (`assets/js/pairs.js`):

- **DTI wiring against functional connectivity** (DTI and connectivity pages): one seed (raw, and with distance from the seed removed), all 43 seeds, region hubness, and distance decay.
- **Gene expression against PET** (genes and receptors pages): one PET map against its gene, all 18, and every PET map against every receptor gene. Replaces the "Protein against gene" links on the receptors page.
- **PET against disorder maps** (receptors and disorders pages): one pair, or all 18 × 8.
- **Drug target maps against PET** (drugs and receptors pages): one drug, or every drug whose targets include a PET map's protein.

Statistics follow the Compare page (merged units, Spearman's ρ), with spatial p-values from the 200 shipped random maps of the dataset whose region set the comparison uses (FC, PET or the disorder map), so the random maps were generated over exactly those regions. Regions a PET tracer barely covers (under a quarter of the region mask) are drawn hollow. Overviews can be downloaded as CSV.

## Compare page statistics — 14 December 2026 (correlation-adequacy fixes)

Following the audit of all 55 dataset pairings (Reports/Background Reading/comprehensive/MATH/CORRELATION ADEQUACY):

- **Pairings built from the same data are no longer offered.** With genes as map A, map B cannot be a drug, drug-class or antipsychotic map, and those three cannot be compared with each other or with genes: they are averages of gene-expression maps, so they agree through shared target genes. Rhythm bands cannot be compared with each other, because they are shares of one total. The page explains this under "Comparisons that are not offered", and a link or a change of map A that asks for such a pair moves map B and says why.
- **The p-value shown is now a spatial one everywhere.** It comes from 200 spatially matched random maps shipped with the release (`spatial-nulls/surrogates/`, 5.4 MB, built by `tools/build_surrogates.py`), or from the existing 1,000-surrogate tests for course genes against fMRI, PET and disorder maps over all regions. The effective-sample-size approximation is used only when neither map has surrogates (genes added from the full repository against each other).
- **Cortex-only and outside-cortex views no longer show the all-region p-value** for genes against fMRI and PET maps; for 282 comparisons that value belonged to a correlation of the opposite sign.
- **The p-value that assumes independent regions has left the summary table**; it is quoted in the note beneath, with why it is too small.
- **DTI wiring correlations are computed with distance from the seed removed** (a partial correlation), and the scatter plot shows what is left; the summary also gives the correlation before the adjustment.
- **The effective sample size is computed on merged units**, one point per measurement, and every result states the smallest correlation its regions can tell from chance.
- **Identical maps are listed once** (273 drug entries become 95), and the z-scored rhythm copies are hidden.
- **New maps:** each resting-state connectivity seed map with the average of all seed maps removed (43), and centered log-ratio rhythm maps (5), on the dataset pages and the Compare page.
- **The strongest-match buttons allow for the search:** they repeat it with spatially matched random versions of map A and report how often chance finds a match as strong.
- **"Is this correlation unusual?" shows the spatially matched random maps behind the p-value**: a histogram, under the shuffled-regions test, of how strongly each of the 200 shipped random maps correlates with the other map, with the real correlation marked and the ones at least as strong in orange. It appears for every comparison with random maps; where the summary uses the precomputed 1,000-map test, the page says so.
- **Genome rank is switched off (grayed) unless gene expression is map A or map B.**
- **The strongest-match buttons add a row to the summary table**, "p, allowing for picking the strongest of N", under the ordinary p-value: how often spatially matched random versions of map A, searching the same N maps in the same direction, find a match as strong. Where map A has no random versions (genes from the full repository) the row gives an approximate Šidák correction and says so. The row disappears as soon as the comparison changes.
- Fixed four words broken by the 14 December spelling pass ("centerd").

## Data release v2027.1 — 13 December 2026 (volumetric re-extraction; one PET map retired)

- **fMRI and PET values are now extracted over three-dimensional region masks** built from the Allen Human Reference Atlas – 3D, 2020, for 53 of the 62 regions. The masks ship with the release as `course_regions_62.nii.gz`. The nine regions the atlas cannot give a clean mask keep their previous point-sampled values; `receptors/extraction_provenance.csv` records which is which.
- **The fMRI table is a different statistic.** Instead of reading a thresholded Neurosynth map at the Allen sample coordinates, the association test is now computed per region from the Neurosynth v7 database: for each term, a chi-square on whether studies carrying that term report a peak within 10 mm of the region mask more often than other studies. No cell is zero any more (896 of 3,100 were), `attention` has a value in every region, and **values can now be negative** — 37% of them are.
- **The fMRI maps are drawn on a diverging blue–white–red scale centered on zero**, on the dataset pages and in the Data Explorer, because a zero-to-maximum ramp cannot show a negative association. The pre-drawn `fmri-maps/` pictures are regenerated from the release by the new `tools/render_fmri_maps.py`, so they can no longer drift from the data; `--check` reports any drift without writing.
- **PET was re-extracted from the same Hansen volumes**, so units and scale are unchanged; old and new agree at a median Spearman of 0.834. `receptors/pet_tracer_coverage.csv` now records what fraction of each region each tracer actually covers — the four Beliveau maps cover cortex far better than deep structures.
- **`NAT_MRB_hc77_ding` has been retired.** Averaging the Hansen volume of that name over the region masks gives values of the opposite sign to the published column, and the other noradrenaline-transporter volume does not reproduce it either. The column's provenance could not be established, so it was withdrawn rather than shipped untraceable. The PET table now holds 18 maps.

## Site update — 11 December 2026 (seed regions, and a fix for the deploy check)

- **Connectivity maps now show the seed region in violet** instead of the gray that means "no data": on the DTI wiring and HCP connectivity pages, on both sides of Compare two maps, and in the Data Explorer's DTI tool. The region is outlined as well, so it does not depend on color vision, and the caption and the key under the map say why it has no value of its own (nothing is measured between a region and itself).
- The DTI explorer draws its map in the browser rather than showing the pre-drawn picture, which is what allows the seed color; the pre-drawn `dti-maps/` pictures stay in the release for reference and download.
- **Deploy fix.** The pharmacology tables of 11 December were written with Windows line endings, so Git rewrote them to LF on commit and their checksums no longer matched `MANIFEST.csv`; `tools/validate.py` failed and the Pages deployment stopped before publishing. The tables are now LF, `tools/build_data.py` writes `MANIFEST.csv` as LF, `.gitattributes` keeps `data/release/**` byte-for-byte on every platform, and `tools/validate.py` now reports a text file with Windows line endings by name instead of only as a checksum mismatch.
- The browser smoke test ignores console messages from the embedded Google Drive viewers on the references page, which come and go between runs.

## Site update — 11 December 2026 (target maps on the drug pages)

- Under every drug map there is now a **Target maps** panel: for each target gene, the Allen mRNA map of that gene beside the PET map of the protein it makes, where the release has a tracer atlas for it (19 of them). Targets with a PET map come first, and each row links to the gene page, the PET page and a ready-made Compare.
- The panel also works on the **Antipsychotics weighted by binding affinity** tab, showing the strongest targets within 100-fold of each drug's best affinity (from the selectivity index); the line under the map now names them.
- Long target lists show the first six with a "Show all" button, so topiramate's 37 targets do not load at once.
- The pairs make the mRNA-versus-protein lesson concrete: fluoxetine's SERT message sits in the brainstem while the DASB PET signal sits in the cortex and striatum.

## Data correction — 11 December 2026 (drug targets)

Every one of the 273 drug maps was checked against its US label (openFDA) and the primary literature. Five faults were found and corrected; `data/release/v2027.1/pharmacology/course_corrections_2026-12-11.csv` lists all 48 drugs affected, and the drug page now shows the correction under the map.

- **Group targets were being dropped (19 drugs).** A drug's map used its curated group targets (receptor families, channel complexes) only when the drug had no single-protein target, so haloperidol — whose D2-like entry is a group — was mapped on 5-HT2A alone. All curated targets are now averaged together: haloperidol is HTR2A, DRD2, DRD3, DRD4; chlorpromazine, olanzapine, loxapine, thioridazine, trifluoperazine, promazine, droperidol, pimozide, amoxapine, sertindole, mirtazapine, ergotamine, topiramate and orphenadrine also change.
- **Benzodiazepines (21 drugs).** The GABA-A group listed all 16 subunits, including α4, α6 and δ, which classical benzodiazepines do not act on. Benzodiazepine and benzodiazepine-related drugs now use GABRA1/2/3/5, GABRB1/2/3 and GABRG2. Barbiturates and neurosteroids keep the full list.
- **Amisulpride → DRD2, DRD3, HTR7; zimelidine → SLC6A4.** Both carried ChEMBL's pan-serotonin group of 17 genes.
- **Ezogabine → KCNQ2–5** (KCNQ1 dropped).
- **Levodopa → DRD1–DRD5**, replacing a single D3 entry: it is a precursor that acts after conversion to dopamine.
- Cannabidiol, valproic acid, tetrabenazine and proxibarbal keep their maps but carry a caution on the page.
- The drug-class maps and the dataset JSON were rebuilt; the affinity-weighted antipsychotic maps were unaffected. `pilot-analyses/pharm_class_vs_disorder_tests.csv` predates the correction and now carries a note with the recomputed correlations.

## Site update — 11 December 2026 (easier map selection)
- Every dataset page and both sides of Compare two maps now choose maps from dropdowns instead of typed names: a **Category** dropdown next to a **Map** dropdown, ‹ › buttons to step through, and a **Find** box that matches any part of a name (Enter picks the first match).
- PET receptors: grouped by neurotransmitter system and labeled by protein, gene and tracer (e.g. “D2 dopamine receptor — DRD2”); Find matches protein, gene or system (“D2”, “dopamine”, “HTR2A”). Each receptor page has a **Compare with its gene** button.
- Drugs: a drug-class dropdown (antidepressants, antipsychotics, opioids…) next to the drug-name dropdown; Find also matches target genes (“DRD2”). Genes are grouped by family (dopamine receptors, potassium channels…); DTI wiring and connectivity by brain group.
- Data Explorer clustergram distance boxes and the Topic Finder's three selection boxes list every choice on click; typing filters.
- Compare two maps, genome rank: the percentage is now one-sided in the direction of map A's correlation (positive: higher than X% of genes; negative: more negative than X%), map A's own gene is left out of the comparison, and the histogram colors the genes map A beats so the colored share matches the percentage. Checked against an independent Python computation (PVALB vs gamma 92.8%; SST vs gamma 81.3%).

## Site update — 11 December 2026 (aligned with Canvas)
- Canvas course 1949072 now links to this site: 113 placeholder and old-site links replaced (pages, quizzes and syllabus).
- Lab pages rewritten as the protocols Canvas points to (settings, markers, checkpoints, “used later in”); safety and file-naming pages match Canvas.
- Quiz workspaces 1–3 have Part A and Part B sections (#part-a, #part-b) named as in the Canvas quizzes; every workspace links its answers page.
- Report hubs list the Canvas topics (Module 1 R1–R6; Module 2 Part A R1–R7 and Part B) and milestones.
- Your EMG reads Spike Recorder marker files (0 rest, 9 calibration, 1/2/3 load) and reports tension in dB relative to rest by load level.
- New page: Learn → Exporting a figure. Compare two maps: #chance anchor. Data Explorer: #section anchors scroll after loading.

## v2027.1 — 11 December 2026 (first release of the new site)

### Site
- New structure organized around the student week: Home, This Week, Quizzes, Labs, Data, Reports, Course info and Learn, with permanent addresses (see `urls.csv`).
- Shared site shell (navigation, search, footer) on every page, including ported pages.
- This Week, the calendar, the quiz workspaces and the lab pages all read one schedule file, `assets/data/schedule.json` (Winter 2027, from Canvas course 1949072).
- New dataset pages built from one template: map, ranked regions, distribution, table, CSV and PNG downloads, license and citation, deep links (`?map=`, `?mark=`).
- New **Compare two maps** tool: scatter, Spearman and Pearson correlation, region sets, genome rank and a shuffled-regions test.
- New **Your EMG** page: WAV or CSV input, band-pass and notch filtering, RMS envelope, task and rest blocks, tension index.
- Ported with full functionality: Data Explorer (the 2026 Data Analysis page, with `?view=` views), Topic Finder (Brain Explorer v1.3 with its 3D view), the PCA, UMAP, clustering, z-score and signal-processing explainers, the spectrum viewer, references, and the EKG, EOG and forehead lab guides.
- Removed: Google Apps Script analytics, Google Fonts, the Tailwind Play CDN, React development builds and in-browser Babel, and the root-scoped service worker.

### Data release v2027.1
- Ported from the 2026 site: regions, 150 course genes, the 20,736-gene repository, 100 hidden reference genes, fMRI functions, DTI wiring and their map images.
- New: PET receptors (19 maps), drug target, drug-class and antipsychotic maps with the pharmacology tables, ENIGMA disorder maps (8 disorders), HCP resting-state connectivity, and the Module 2 rhythm maps.
- `MANIFEST.csv` lists every file with its SHA-256 checksum; `tools/validate.py` checks it.
