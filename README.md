# PSYCH 332 Neurobehavioral Lab — course website

The website for PSYCH 332 at the University of Washington, Winter 2027: tools and data for the quizzes, labs and module reports.

**Live site:** https://dgire.github.io/psych332/ (published from `main` by GitHub Actions)

## What is here

| Path | What it is |
|---|---|
| `index.html`, `this-week/`, `lessons/`, `quizzes/`, `labs/`, `data/`, `reports/`, `info/`, `learn/` | The pages. Each page is a folder with an `index.html`, so addresses stay short and permanent (`urls.csv`). |
| `assets/css/site.css` | The shared design (dark-blue cards, accessible colors and focus). |
| `assets/js/` | Shared JavaScript modules: `site.js` (navigation, search, footer), `data.js` (data access and statistics), `brainmap.js` (draws any map on the brain), `dataset-page.js` (the dataset page template), `compare.js`, `schedule.js`, `emg.js`. |
| `assets/data/schedule.json` | The Winter 2027 schedule: sessions, quizzes, labs and deadlines. This Week, the calendar, the quiz and lab pages all read it. |
| `assets/vendor/` | Pinned copies of Plotly.js 2.35.2, PapaParse 5.4.1 and React 18.3.1 (production). Nothing loads from a CDN. |
| `data/release/v2027.3/` | The frozen data release: source tables, generated JSON, documentation and `MANIFEST.csv`. |
| `tools/` | `build_data.py` (tables → JSON and manifest), `build_region_values.py` (region masks → fMRI and PET values), `build_spatial_nulls.py` and `build_fmri_derived.py` (tests and tables that depend on them), `build_brain3d.py`, `build_muscles3d.py`, `build_ecog3d.py`, `build_head3d.py` and `build_layers3d.py` (aligned NRRD volumes, the MNI head atlas and the other datasets → the 3D brain viewer’s files; other pages link into it with short addresses such as `data/brain-3d/?e=Fz,Cz`, `?g=genes~DRD2`, `?f=memory`, `?r=caudate&t=regions`, built by `in3D()` in `assets/js/site.js`), `validate.py` (data checks), `check_site.py` (page and link checks), `check_licenses.py` (license coverage), `make_old_site_redirects.py`, and `src/` (sources for the precompiled EKG explorer and lab stylesheet). |
| `tools/build_human_neurophysiology.py` | OpenNeuro ds004752 (simultaneous scalp EEG and intracranial EEG) → `data/human-neurophysiology/`. The lesson moments and their texts are in `tools/src/human_neurophysiology_lessons.json`; after editing them run the script with `--text`. |
| `tests/smoke.py` | Opens every page in a headless browser and fails on JavaScript errors. |
| `LICENSES/`, `REUSE.toml` | License texts and which license covers which files. |
| `urls.csv`, `redirects.csv` | Every permanent address, and where each old-site page now lives. |

## Preview locally

```
python -m http.server 8332
```
then open http://localhost:8332/. (Opening the files directly with `file://` does not work, because the pages load data with `fetch`.)

## Change something

- **Dates or sessions:** edit `assets/data/schedule.json`.
- **Page text:** edit that page’s `index.html`.
- **Data:** edit the source table in `data/release/…` only in a new release; then run `python tools/build_data.py` and `python tools/validate.py`.
- Before pushing: `python tools/validate.py && python tools/check_site.py && python tools/check_licenses.py` (and, with Playwright installed, `python tests/smoke.py`). These are the GitHub Action's checks. To have Git run them on every push, once per clone: `git config core.hooksPath .githooks` (skip once with `git push --no-verify`).
- New files need copyright and license information: add them to an `[[annotations]]` entry in `REUSE.toml` (or give them their own SPDX tags), or the Action's `reuse lint` step stops the deploy.

Work on a branch and open a pull request: the **Checks** workflow must pass before merging, and merging to `main` deploys the site.

## Licenses

Code: MIT (`LICENSE`). Course text: CC BY 4.0. Data: each dataset keeps its source’s license or terms (`REUSE.toml`, `data/downloads/`). The HCP-derived files are shared under the HCP Open Access Data Use Terms; the ENIGMA disorder maps are used with permission being confirmed (`docs/permissions/`).
