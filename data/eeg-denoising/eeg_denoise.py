"""Channel-preserving cleaning of two EEG recordings from the PSYCH 332 Neuroscan system (Curry .cdt files).

For the course page https://dgire.github.io/psych332/data/eeg-denoising/ . Set BASELINE and TASK below to your
file names (without .cdt); the defaults are the EEG demo recordings. Set INTERP to the contacts you decide to
interpolate after reading the printed PREP and bridge checks, and fix the eye and muscle rules before you look
at band power.

Usage:  python eeg_denoise.py <folder with the two .cdt files and their .cdt.dpa headers>
Needs:  mne (1.13), mne-icalabel, onnxruntime, python-picard, pyprep, meegkit, scipy, pandas
Writes: cleaned FIF files and a JSON of results next to this script (folder "eeg_denoise_out").
Steps:  Zapline line removal -> PREP criteria and electrical-distance bridge check -> interpolate
        T7, Cz, CPz -> average reference -> extended-infomax ICA (Picard) on a 1-100 Hz copy
        (passband edges; the high-pass is -6 dB at 0.5 Hz) ->
        ICLabel + EOG-correlation + spectral-slope checks -> apply to 0.5 Hz data -> optional CSD.
"""
import sys, json, pathlib
import numpy as np, pandas as pd, mne
from scipy import signal as sg, stats
from meegkit.dss import dss_line
from mne.preprocessing import ICA, compute_current_source_density, compute_bridged_electrodes
from mne_icalabel import label_components
from pyprep.find_noisy_channels import NoisyChannels

mne.set_log_level("ERROR")
DATA = pathlib.Path(sys.argv[1]); OUT = pathlib.Path(__file__).parent / "eeg_denoise_out"; OUT.mkdir(exist_ok=True)
BASELINE, TASK = "test2", "test3"   # file names without .cdt
EXTRA = ["VEOG", "HEOG", "EKG", "EMG"]
ALIAS = {"F11": "F9", "F12": "F10", "FT11": "FT9", "FT12": "FT10"}   # cap names -> nearest 10-05 template positions
INTERP = ["T7", "Cz", "CPz"]   # T7 noisy (PREP); Cz, CPz bridged and near-flat in the raw reference
BRIDGED_KEPT = 1   # bridged pairs kept in the data (demo: F12-FT12); each costs ICA one component
OLD27 = ["F11","F7","F3","Fz","F4","F8","F12","FT11","FC3","FCz","FC4","FT12","C3","Cz","C4","T8","CP3","CPz","CP4","P7","P3","Pz","P4","P8","O1","Oz","O2"]
BANDS = {"Delta": (1, 4), "Theta": (4, 8), "Alpha": (8, 13), "Beta": (13, 30), "Gamma": (30, 45)}
G = {"Posterior": ["O1","Oz","O2","P3","Pz","P4"], "Central": ["FCz","C3","C4","CP3","CP4"], "Low frontal": ["F11","F12","FT11","FT12"], "Temporal edge": ["T8","P7","P8"]}
def bp(S, lo, hi, f): m = (f >= lo) & (f < hi); return S[..., m].sum(-1) * (f[1] - f[0])

# 1) load, set types and template positions
pos = mne.channels.make_standard_montage("standard_1005").get_positions()["ch_pos"]
RAWS = {}
for n in [BASELINE, TASK]:
    r = mne.io.read_raw_curry(DATA / f"{n}.cdt", preload=True)
    scalp = [c for c in r.ch_names if c not in EXTRA + ["Trigger"]]
    r.set_channel_types({"VEOG": "eog", "HEOG": "eog", "EKG": "ecg", "EMG": "emg"}); r.pick(scalp + EXTRA)
    r.set_montage(mne.channels.make_dig_montage(ch_pos={c: pos[ALIAS.get(c, c)] for c in scalp}, coord_frame="head"))
    RAWS[n] = r
SCALP = [c for c in RAWS[BASELINE].ch_names if c not in EXTRA]

# 2) contact checks: PREP criteria after a robust (median) reference, and gel bridges by electrical distance
checks = {}
for n, r in RAWS.items():
    x = r.copy().pick(SCALP).filter(1, None); X = x.get_data(); x._data = X - np.median(X, 0, keepdims=True)
    nc = NoisyChannels(x, do_detrend=False, random_state=42); nc.find_all_bads(ransac=True, channel_wise=False)
    b, _ = compute_bridged_electrodes(r.copy().pick(SCALP), lm_cutoff=16, epoch_threshold=0.5)
    checks[n] = dict(prep_bads={k: v for k, v in nc.get_bads(as_dict=True).items() if v}, bridged=[(SCALP[i], SCALP[j]) for i, j in b])
print(checks)

# 3) line noise (Zapline), interpolation, average reference
PRE = {}
for n, r in RAWS.items():
    x = r.copy(); idx = [x.ch_names.index(c) for c in SCALP]
    Xz, _ = dss_line(x.get_data(picks=SCALP).T, fline=60, sfreq=x.info["sfreq"], nremove=1); x._data[idx] = Xz.T
    x.info["bads"] = list(INTERP); x.interpolate_bads(reset_bads=True, method=dict(eeg="spline"))
    PRE[n] = x.set_eeg_reference("average", ch_type="eeg")

# 4) ICA on both files together (1-100 Hz copy), ICLabel and objective checks
# filter(1, 100) gives passband edges 1 and 100 Hz; MNE's default high-pass is -6 dB at 0.5 Hz (Klug & Gramann 2021 report
# filters by this cutoff). filter(2, 100) gives a 1.0 Hz cutoff, filter(2.5, 100) 1.5 Hz; the conclusions hold for all three.
fit = mne.concatenate_raws([PRE[n].copy().filter(1, 100) for n in [BASELINE, TASK]])
ica = ICA(n_components=32 - 1 - len(INTERP) - BRIDGED_KEPT, method="picard", fit_params=dict(extended=True, ortho=False), random_state=97, max_iter=1000)
ica.fit(fit, picks="eeg", decim=2, reject=dict(eeg=500e-6), tstep=2.0)
lab = label_components(fit, ica, method="iclabel")
src = {n: ica.get_sources(PRE[n].copy().filter(1, 100)).get_data() for n in PRE}
eog = {}
for n in PRE:
    e = PRE[n].copy().pick(["VEOG", "HEOG"]); e.set_channel_types({c: "eeg" for c in e.ch_names}); eog[n] = e.filter(1, 100).get_data()
rows = []
for k in range(ica.n_components_):
    f_, P = sg.welch(np.concatenate([src[n][k] for n in PRE]), fs=1000, nperseg=2000)
    m = (f_ >= 20) & (f_ <= 80)
    rows.append(dict(ic=k, label=lab["labels"][k], prob=float(lab["y_pred_proba"][k]),
                     slope_20_80=float(np.polyfit(np.log10(f_[m]), np.log10(P[m]), 1)[0]),
                     hf_share=float(P[(f_ >= 30) & (f_ <= 100)].sum() / P[(f_ >= 1) & (f_ <= 100)].sum()),
                     r_eog=float(max(abs(np.corrcoef(src[TASK][k], eog[TASK][i])[0, 1]) for i in range(2)))))
IC = pd.DataFrame(rows); IC.to_csv(OUT / "ica_components.csv", index=False)
ART = {"eye blink", "muscle artifact", "heart beat", "line noise", "channel noise"}
EXC = sorted(set(IC.ic[IC.label.isin(ART)]) | set(IC.ic[IC.r_eog >= 0.4]) | set(IC.ic[(IC.slope_20_80 > -0.5) & (IC.hf_share > 0.35)]))
print("removed components:", EXC)

# 5) apply to 0.5 Hz data; optional surface Laplacian; save
CLEAN, CSD = {}, {}
for n in PRE:
    CLEAN[n] = ica.apply(PRE[n].copy().filter(0.5, None), exclude=EXC); CLEAN[n].save(OUT / f"{n}_clean_raw.fif", overwrite=True)
    CSD[n] = compute_current_source_density(CLEAN[n].copy().pick("eeg")); CSD[n].save(OUT / f"{n}_clean_csd_raw.fif", overwrite=True)

# 6) band power change by group (2-s windows; drop a window if any of the 27 notebook channels > 150 uV)
res = {}
for name, D in [("clean", CLEAN), ("clean_csd", CSD)]:
    pw = {}
    for n in [BASELINE, TASK]:
        ep = mne.make_fixed_length_epochs(D[n].copy().pick(SCALP), duration=2.0, preload=True)
        X = CLEAN[n].copy().pick(OLD27).get_data(); w = X.shape[1] // 2000
        ptp = np.array([np.ptp(X[:, i * 2000:(i + 1) * 2000], axis=1).max() for i in range(w)]) * 1e6
        psd = ep.compute_psd(method="welch", fmin=1, fmax=45, n_fft=2000, picks="all"); S = psd.get_data()[: len(ptp)][ptp <= 150].mean(0)
        pw[n] = pd.DataFrame(np.stack([bp(S, lo, hi, psd.freqs) for lo, hi in BANDS.values()], 1), index=SCALP, columns=list(BANDS))
    res[name] = {g: (100 * (pw[TASK].loc[G[g]].mean() / pw[BASELINE].loc[G[g]].mean() - 1)).round(1).to_dict() for g in G}
json.dump(dict(checks=checks, removed=EXC, changes=res), open(OUT / "results.json", "w"), indent=1)
print(json.dumps(res, indent=1))
