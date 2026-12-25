# PET receptors and transporters

**License or terms:** CC BY-NC-SA 4.0 (noncommercial; derived tables keep the same license)

**Cite:** Hansen, J. Y., et al. (2022). Nature Neuroscience 25:1569–1581, doi:10.1038/s41593-022-01186-3, and each original PET study (Hansen et al., Table S3).

**What it is:** 18 PET maps averaged over the 62 course regions. Units differ between maps.

**Re-extracted 13 December 2026.** Values are now the mean of each tracer volume over the region's mask,
taken from the Allen Human Reference Atlas - 3D, 2020 (`../course_regions_62.nii.gz`), in place of the
previous sampling at the Allen tissue-sample coordinates. 53 of the 62 regions were re-extracted; the other
nine have no clean mask and keep their point-sampled values (see `extraction_provenance.csv`). Old and new
agree at a median Spearman of 0.834 across the 19 maps then in the table; `NMDA_ge179_hc29_galovic` (0.623),
`D1_SCH23390_hc13_kaller` (0.687) and `5HT1b_p943_hc65_gallezot` (0.702) moved most.

Voxels outside a tracer's own coverage are excluded; `pet_tracer_coverage.csv` records the fraction of each
region's mask that each tracer actually covers. The four Beliveau maps cover cortex far better than deep
structures, so their subcortical values rest on a small part of each region.

**Masks corrected, 23 December 2026 (v2027.2).** The atlas labels each voxel with the finest structure drawn there, so
the masks of v2027.1, which used each structure's own label, held only what was left once its parts were outlined. Five
regions were incomplete: thalamus (6.1 of 21.1 cm³), amygdala (0.9 of 4.5), hypothalamus (0.1 of 2.6), fusiform gyrus
(19.3 of 35.4; the perirhinal part was missing) and putamen (12.9 of 13.4). Their
values were recomputed with complete masks by `tools/build_region_values.py` (mean over the mask of the nearest voxel of
the published volume, zeros excluded), which also reproduces the other 48 masked regions exactly.

**One map was retired on 13 December 2026.** `NAT_MRB_hc77_ding`, the noradrenaline-transporter map, has been
removed from this table. Averaging the Hansen volume of that name over the region masks gives values of the
opposite sign to the published column (the volume is 89.5% negative; the published column was entirely
positive), and the other Ding/Hesse NAT volume does not reproduce it on any scale either. The provenance of
the column could not be established, so rather than ship numbers nobody can trace it was withdrawn. The table
now holds **18 maps**. If the provenance is established later the column can be restored from version control.

**Changes made for the course:** values were matched to the 62 course regions (names and order as in `../metadata.json`); see the release README and the build report.
