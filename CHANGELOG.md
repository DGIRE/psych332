# Change log

All notable changes to the site and its data release. Dates are when the change was merged.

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
