# Change log

All notable changes to the site and its data release. Dates are when the change was merged.

## Site update — 11 December 2026 (easier map selection)
- Every dataset page and both sides of Compare two maps now choose maps from dropdowns instead of typed names: a **Category** dropdown next to a **Map** dropdown, ‹ › buttons to step through, and a **Find** box that matches any part of a name (Enter picks the first match).
- PET receptors: grouped by neurotransmitter system and labelled by protein, gene and tracer (e.g. “D2 dopamine receptor — DRD2”); Find matches protein, gene or system (“D2”, “dopamine”, “HTR2A”). Each receptor page has a **Compare with its gene** button.
- Drugs: a drug-class dropdown (antidepressants, antipsychotics, opioids…) next to the drug-name dropdown; Find also matches target genes (“DRD2”). Genes are grouped by family (dopamine receptors, potassium channels…); DTI wiring and connectivity by brain group.
- Data Explorer clustergram distance boxes and the Topic Finder's three selection boxes list every choice on click; typing filters.
- Compare two maps, genome rank: the percentage is now one-sided in the direction of map A's correlation (positive: higher than X% of genes; negative: more negative than X%), map A's own gene is left out of the comparison, and the histogram colours the genes map A beats so the coloured share matches the percentage. Checked against an independent Python computation (PVALB vs gamma 92.8%; SST vs gamma 81.3%).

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
