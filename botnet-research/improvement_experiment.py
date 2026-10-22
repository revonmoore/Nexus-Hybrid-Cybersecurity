"""
Research improvement experiment: does feature selection and validated threshold optimization improve
botnet detection over the Isolation Forest and One-Class SVM baselines?   (REAL CIC-IDS2017 flows)

Data protocol
  * Training: the SAME benign Monday training flows and seed as train_two_models.py, so the baselines
    are identical to the earlier experiment. One-Class SVM uses the same 20,000-flow sample.
  * Friday (benign + Bot) is split into a VALIDATION part and a TEST part using blocks of consecutive
    rows (no block is shared), balanced so both parts get about the same number of Bot flows.
  * Held-out Monday benign flows (same 20% as before) measure false alarms on other-day benign traffic.
  * Feature selection (unsupervised) uses benign TRAINING data only.
  * Thresholds (and the exploratory label-assisted feature choice) use the VALIDATION part only.
  * The TEST part is used only for the final reported numbers.
Nothing here is hardcoded: every number is measured when the script runs.
"""
import json, platform, sys, time
from datetime import datetime
import numpy as np
import pandas as pd
import sklearn
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from sklearn.ensemble import IsolationForest
from sklearn.svm import OneClassSVM
from sklearn.metrics import (accuracy_score, precision_score, recall_score, f1_score, confusion_matrix,
                             roc_auc_score, average_precision_score, precision_recall_curve)
import botnet_common as bc

TRAIN_FRACTION = 0.80
OCSVM_TRAIN_SAMPLE = 20000
IF_PARAMS = dict(n_estimators=200, max_samples=256, contamination=0.01, random_state=bc.SEED, n_jobs=-1)
SVM_PARAMS = dict(kernel="rbf", gamma="scale", nu=0.01)
CORR_THRESHOLD = 0.95          # chosen in advance, not tuned
QUASI_CONSTANT_SHARE = 0.999   # chosen in advance, not tuned
LABEL_ASSISTED_K = 20          # chosen in advance, not tuned
BLOCK_SIZE = 2000
BOOTSTRAP_RESAMPLES = 1000
MODELS = ["Isolation Forest", "One-Class SVM"]
VARIANTS = ["baseline", "feature_selection_only", "threshold_only", "improved", "label_assisted_exploratory"]
VARIANT_LABEL = {"baseline": "Baseline (all features, default threshold)",
                 "feature_selection_only": "Feature selection only",
                 "threshold_only": "Validated threshold only",
                 "improved": "Improved (feature selection + validated threshold)",
                 "label_assisted_exploratory": "Exploratory: label-assisted features + validated threshold"}

bc.OUT_DIR.mkdir(exist_ok=True)
lines = []
def log(text=""):
    print(text, flush=True)
    lines.append(str(text))
def section(title):
    log(""); log("=" * 72); log(title); log("=" * 72)

def _json_default(o):
    if isinstance(o, (np.integer,)): return int(o)
    if isinstance(o, (np.floating,)): return float(o)
    if isinstance(o, np.ndarray): return o.tolist()
    raise TypeError(str(type(o)))

# ------------------------------------------------------------------ data
section("1. LOAD AND REPRODUCE THE BASELINE TRAINING SPLIT")
monday = bc.load_monday()
friday = bc.load_friday()
cols = bc.feature_columns(friday)
y_fri = (friday[bc.LABEL] == "Bot").astype(int).to_numpy()
rng = np.random.default_rng(bc.SEED)
perm = rng.permutation(len(monday))
n_hold = int(round((1 - TRAIN_FRACTION) * len(monday)))
mon_test_idx = np.sort(perm[:n_hold])
mon_train_idx = np.sort(perm[n_hold:])
svm_idx = np.sort(rng.choice(mon_train_idx, size=min(OCSVM_TRAIN_SAMPLE, len(mon_train_idx)), replace=False))
saved_idx = bc.MODEL_DIR / "monday_heldout_indices.npy"
same_split = bool(saved_idx.exists() and np.array_equal(np.load(saved_idx), mon_test_idx))
log(f"Monday train pool {len(mon_train_idx):,} | SVM sample {len(svm_idx):,} | Monday held-out {len(mon_test_idx):,}")
log(f"Held-out Monday indices identical to the earlier experiment: {same_split}")

section("2. FRIDAY VALIDATION / TEST SPLIT (blocks of consecutive rows)")
def blocked_split(y, block_size):
    n = len(y)
    while True:
        starts = np.arange(0, n, block_size)
        bots = np.array([int(y[s:s + block_size].sum()) for s in starts])
        if (bots > 0).sum() >= 10 or block_size <= 50:
            break
        block_size = max(50, block_size // 4)
    val_mask = np.zeros(n, dtype=bool)
    test_mask = np.zeros(n, dtype=bool)
    vb = tb = vr = tr = 0
    for b in np.argsort(-bots, kind="stable"):
        s = starts[b]; e = min(s + block_size, n); size = e - s
        to_val = (vb <= tb) if bots[b] > 0 else (vr <= tr)
        if to_val:
            val_mask[s:e] = True; vb += int(bots[b]); vr += size
        else:
            test_mask[s:e] = True; tb += int(bots[b]); tr += size
    return val_mask, test_mask, block_size
val_mask, test_mask, used_block = blocked_split(y_fri, BLOCK_SIZE)
bot_pos = np.where(y_fri == 1)[0]
log(f"Bot flows sit between Friday rows {bot_pos.min():,} and {bot_pos.max():,} (of {len(y_fri):,}); block size used: {used_block:,}")
split_info = {}
for name, m in (("validation", val_mask), ("test", test_mask)):
    nb = int(y_fri[m].sum()); nn = int(m.sum() - nb)
    split_info[name] = {"flows": int(m.sum()), "benign": nn, "bot": nb, "bot_share": nb / m.sum()}
    log(f"Friday {name}: {m.sum():,} flows ({nn:,} benign, {nb:,} bot = {100 * nb / m.sum():.2f}%)")
if split_info["validation"]["bot"] < 50 or split_info["test"]["bot"] < 50:
    raise SystemExit("Too few Bot flows in the validation or test part for a meaningful experiment.")
y_val, y_test = y_fri[val_mask], y_fri[test_mask]
test_pos = np.where(test_mask)[0]
bal_pos = np.sort(np.concatenate([np.where(y_test == 1)[0],
                                  np.random.default_rng(bc.SEED).choice(np.where(y_test == 0)[0],
                                                                        size=int(y_test.sum()), replace=False)]))

section("3. PREPROCESSING (fitted on benign training data only, same as the baseline)")
train_df = monday.iloc[mon_train_idx]
prep = bc.fit_preprocessor(train_df, cols)
names = prep["kept_columns"]
X_train = bc.transform(train_df, prep)
X_svm = bc.transform(monday.iloc[svm_idx], prep)
X_fri = bc.transform(friday, prep)
X_mon = bc.transform(monday.iloc[mon_test_idx], prep)
log(f"Features after removing training-constant ones: {len(names)}")

# ------------------------------------------------------------------ feature selection
section("4. FEATURE SELECTION")
t0 = time.perf_counter()
n_rows = X_train.shape[0]
quasi = []
for j in range(X_train.shape[1]):
    _, counts = np.unique(X_train[:, j], return_counts=True)
    if counts.max() / n_rows >= QUASI_CONSTANT_SHARE:
        quasi.append(j)
live = [j for j in range(len(names)) if j not in quasi]
corr = np.nan_to_num(np.corrcoef(X_train[:, live], rowvar=False))
dropped, removed_by_corr = set(), {}
unsup = []
for a_pos, a in enumerate(live):
    if a in dropped:
        continue
    unsup.append(a)
    for b_pos in range(a_pos + 1, len(live)):
        b = live[b_pos]
        if b not in dropped and abs(corr[a_pos, b_pos]) >= CORR_THRESHOLD:
            dropped.add(b); removed_by_corr[names[b]] = {"kept_instead": names[a], "correlation": float(corr[a_pos, b_pos])}
select_seconds = time.perf_counter() - t0
log(f"Unsupervised selection (training data only): {len(names)} -> {len(unsup)} features in {select_seconds:.2f} s")
log(f"  removed as quasi-constant (>= {QUASI_CONSTANT_SHARE:.1%} one value): {[names[j] for j in quasi]}")
log(f"  removed as redundant (|r| >= {CORR_THRESHOLD}): {len(removed_by_corr)} features")

t0 = time.perf_counter()
Xv = pd.DataFrame(X_fri[val_mask])
ranks = Xv.rank(method="average")
n1 = int(y_val.sum()); n0 = int(len(y_val) - n1)
auc_feat = (ranks[y_val == 1].sum() - n1 * (n1 + 1) / 2.0) / (n1 * n0)
sep = (auc_feat - 0.5).abs().to_numpy()
label_assisted = sorted(np.argsort(-sep)[:LABEL_ASSISTED_K].tolist())
label_select_seconds = time.perf_counter() - t0
log(f"Exploratory label-assisted selection (validation labels): top {LABEL_ASSISTED_K} features, {label_select_seconds:.2f} s")
subsets = {"all": list(range(len(names))), "unsup": unsup, "label": label_assisted}

# ------------------------------------------------------------------ training + scoring
section("5. TRAIN, SCORE")
fitted = {}
for sname, S in subsets.items():
    Xt, Xs = X_train[:, S], X_svm[:, S]
    for mname in MODELS:
        t0 = time.perf_counter()
        model = (IsolationForest(**IF_PARAMS).fit(Xt) if mname == "Isolation Forest"
                 else OneClassSVM(**SVM_PARAMS).fit(Xs))
        fit_s = time.perf_counter() - t0
        Xf, Xm = X_fri[:, S], X_mon[:, S]
        flag_f = (model.predict(Xf) == -1)
        score_f = -model.decision_function(Xf)
        flag_m = (model.predict(Xm) == -1)
        score_m = -model.decision_function(Xm)
        Xtest = Xf[test_mask]
        t0 = time.perf_counter(); model.predict(Xtest); pred_s = time.perf_counter() - t0
        fitted[(mname, sname)] = dict(model=model, fit=fit_s, pred=pred_s, n_features=len(S),
                                      flag_f=flag_f, score_f=score_f, flag_m=flag_m, score_m=score_m,
                                      sv=(len(model.support_vectors_) if mname == "One-Class SVM" else None))
        log(f"  {mname:17s} on '{sname}' ({len(S)} features): fit {fit_s:.1f} s, predict {pred_s:.2f} s on {len(Xtest):,} test flows")

# reproduction check against the saved baseline predictions
repro = {}
pred_csv = bc.OUT_DIR / "predictions_friday.csv"
if pred_csv.exists():
    ref = pd.read_csv(pred_csv)
    for mname, col in (("Isolation Forest", "iforest_flags_bot"), ("One-Class SVM", "ocsvm_flags_bot")):
        mism = int((fitted[(mname, "all")]["flag_f"].astype(int) != ref[col].to_numpy()).sum())
        repro[mname] = mism
        log(f"Baseline reproduction check, {mname}: {mism} of {len(ref):,} Friday predictions differ from the saved run")
else:
    log("Baseline reproduction check skipped (outputs/predictions_friday.csv not found)")

# ------------------------------------------------------------------ thresholds
section("6. THRESHOLD OPTIMIZATION (validation part only)")
def choose_threshold(score, y):
    t0 = time.perf_counter()
    p, r, th = precision_recall_curve(y, score)
    f1 = np.where((p[:-1] + r[:-1]) > 0, 2 * p[:-1] * r[:-1] / np.maximum(p[:-1] + r[:-1], 1e-12), 0.0)
    if len(f1) == 0 or f1.max() <= 0:
        return 0.0, 0.0, th, f1, time.perf_counter() - t0, False
    best = np.where(f1 == f1.max())[0][-1]          # among ties keep the highest threshold (fewest alarms)
    return float(th[best]), float(f1[best]), th, f1, time.perf_counter() - t0, True
thresholds = {}
for mname in MODELS:
    for sname in ("all", "unsup", "label"):
        d = fitted[(mname, sname)]
        t, f1v, th, f1c, secs, ok = choose_threshold(d["score_f"][val_mask], y_val)
        thresholds[(mname, sname)] = dict(t=t, val_f1=f1v, th=th, f1=f1c, seconds=secs, found=ok)
        log(f"  {mname:17s} '{sname}': threshold {t:.4f}, validation F1 {f1v:.4f}" + ("" if ok else "  (no threshold gave F1 > 0; default kept)"))

# ------------------------------------------------------------------ evaluation
def evaluate(y, flagged, score):
    tn, fp, fn, tp = confusion_matrix(y, flagged.astype(int), labels=[0, 1]).ravel()
    return {"samples": int(len(y)), "benign": int((y == 0).sum()), "bot": int((y == 1).sum()),
            "accuracy": float(accuracy_score(y, flagged)), "precision": float(precision_score(y, flagged, zero_division=0)),
            "recall": float(recall_score(y, flagged, zero_division=0)), "f1": float(f1_score(y, flagged, zero_division=0)),
            "pr_auc": float(average_precision_score(y, score)), "roc_auc": float(roc_auc_score(y, score)),
            "true_negatives": int(tn), "false_positives": int(fp), "false_negatives": int(fn), "true_positives": int(tp),
            "false_positive_rate": float(fp / (fp + tn)) if (fp + tn) else None}

variant_spec = {"baseline": ("all", False), "feature_selection_only": ("unsup", False),
                "threshold_only": ("all", True), "improved": ("unsup", True),
                "label_assisted_exploratory": ("label", True)}
runs, flags_test = {}, {}
for mname in MODELS:
    for v in VARIANTS:
        sname, tuned = variant_spec[v]
        d = fitted[(mname, sname)]; th = thresholds[(mname, sname)]
        if tuned:
            fl_f = d["score_f"] >= th["t"]; fl_m = d["score_m"] >= th["t"]
        else:
            fl_f, fl_m = d["flag_f"], d["flag_m"]
        flags_test[(mname, v)] = fl_f[test_mask]
        sel_s = select_seconds if sname == "unsup" else (label_select_seconds if sname == "label" else 0.0)
        runs[(mname, v)] = {
            "label": VARIANT_LABEL[v], "feature_subset": sname, "threshold_tuned": tuned,
            "threshold": th["t"] if tuned else 0.0, "validation_f1_at_threshold": th["val_f1"] if tuned else None,
            "n_features": d["n_features"], "support_vectors": d["sv"],
            "fit_seconds": d["fit"], "selection_seconds": sel_s,
            "tuning_seconds": th["seconds"] if tuned else 0.0, "predict_seconds_test": d["pred"],
            "friday_test": evaluate(y_test, fl_f[test_mask], d["score_f"][test_mask]),
            "friday_test_balanced": evaluate(y_test[bal_pos], fl_f[test_mask][bal_pos], d["score_f"][test_mask][bal_pos]),
            "friday_validation": evaluate(y_val, fl_f[val_mask], d["score_f"][val_mask]),
            "monday_heldout_false_positives": int(fl_m.sum()), "monday_heldout_samples": int(len(fl_m)),
            "monday_heldout_fpr": float(fl_m.mean())}

section("7. RESULTS ON THE FRIDAY TEST PART (measured)")
for mname in MODELS:
    log(f"\n{mname}")
    for v in VARIANTS:
        r = runs[(mname, v)]; m = r["friday_test"]
        log(f"  {v:27s} feats={r['n_features']:2d} P={m['precision']:.4f} R={m['recall']:.4f} F1={m['f1']:.4f} "
            f"PR-AUC={m['pr_auc']:.4f} ROC-AUC={m['roc_auc']:.4f} FP={m['false_positives']:,} FN={m['false_negatives']:,} "
            f"FPR={100 * m['false_positive_rate']:.2f}% | Monday FPR={100 * r['monday_heldout_fpr']:.2f}%")

# ------------------------------------------------------------------ bootstrap
section("8. PAIRED BOOTSTRAP (Friday test part, %d resamples)" % BOOTSTRAP_RESAMPLES)
def f1_rec(y, f):
    tp = int(np.sum(y & f)); fp = int(np.sum(~y & f)); fn = int(np.sum(y & ~f))
    d = 2 * tp + fp + fn
    return (2 * tp / d if d else 0.0), (tp / (tp + fn) if (tp + fn) else 0.0)
brng = np.random.default_rng(bc.SEED)
n_t = len(y_test); yb = y_test.astype(bool)
acc = {(m, v): ([], []) for m in MODELS for v in VARIANTS}
for _ in range(BOOTSTRAP_RESAMPLES):
    idx = brng.integers(0, n_t, n_t); ys = yb[idx]
    for key in acc:
        f1b, recb = f1_rec(ys, flags_test[key][idx]); acc[key][0].append(f1b); acc[key][1].append(recb)
boot = {}
for mname in MODELS:
    b_f1, b_rec = np.array(acc[(mname, "baseline")][0]), np.array(acc[(mname, "baseline")][1])
    for v in VARIANTS[1:]:
        d_f1 = np.array(acc[(mname, v)][0]) - b_f1; d_rec = np.array(acc[(mname, v)][1]) - b_rec
        boot[(mname, v)] = {"delta_f1_mean": float(d_f1.mean()), "delta_f1_ci95": [float(np.percentile(d_f1, 2.5)), float(np.percentile(d_f1, 97.5))],
                            "delta_recall_mean": float(d_rec.mean()), "delta_recall_ci95": [float(np.percentile(d_rec, 2.5)), float(np.percentile(d_rec, 97.5))],
                            "share_resamples_f1_better": float((d_f1 > 0).mean())}
        c = boot[(mname, v)]
        log(f"  {mname:17s} {v:27s} dF1 {c['delta_f1_mean']:+.4f} [{c['delta_f1_ci95'][0]:+.4f}, {c['delta_f1_ci95'][1]:+.4f}]  "
            f"dRecall {c['delta_recall_mean']:+.4f} [{c['delta_recall_ci95'][0]:+.4f}, {c['delta_recall_ci95'][1]:+.4f}]")

# ------------------------------------------------------------------ save
section("9. SAVE RESULTS AND FIGURES")
out = {"created": datetime.now().isoformat(timespec="seconds"), "seed": bc.SEED,
       "question": "Can feature selection and anomaly-threshold optimization improve botnet detection over the baselines?",
       "protocol": {"train_flows_isolation_forest": int(len(mon_train_idx)), "train_flows_one_class_svm": int(len(svm_idx)),
                    "monday_heldout_flows": int(len(mon_test_idx)), "monday_split_identical_to_baseline": same_split,
                    "friday_validation": split_info["validation"], "friday_test": split_info["test"],
                    "friday_test_balanced_flows": int(len(bal_pos)), "block_size": int(used_block),
                    "features_after_constant_removal": len(names)},
       "feature_selection": {"corr_threshold": CORR_THRESHOLD, "quasi_constant_share": QUASI_CONSTANT_SHARE,
                             "selected_unsupervised": [names[j] for j in unsup],
                             "removed_quasi_constant": [names[j] for j in quasi], "removed_redundant": removed_by_corr,
                             "label_assisted_k": LABEL_ASSISTED_K, "label_assisted_features": [names[j] for j in label_assisted]},
       "baseline_reproduction_mismatches": repro,
       "runs": {m: {v: runs[(m, v)] for v in VARIANTS} for m in MODELS},
       "bootstrap_vs_baseline": {m: {v: boot[(m, v)] for v in VARIANTS[1:]} for m in MODELS},
       "bootstrap_resamples": BOOTSTRAP_RESAMPLES,
       "versions": {"python": sys.version.split()[0], "sklearn": sklearn.__version__, "pandas": pd.__version__,
                    "numpy": np.__version__, "platform": platform.platform()}}
(bc.OUT_DIR / "improvement_results.json").write_text(json.dumps(out, indent=2, default=_json_default), encoding="utf-8")
rows = []
for m in MODELS:
    for v in VARIANTS:
        r = runs[(m, v)]
        for ts in ("friday_test", "friday_test_balanced"):
            rows.append({"model": m, "variant": v, "test_set": ts, "n_features": r["n_features"], "threshold": r["threshold"],
                         "fit_seconds": r["fit_seconds"], "selection_seconds": r["selection_seconds"],
                         "tuning_seconds": r["tuning_seconds"], "predict_seconds_test": r["predict_seconds_test"],
                         "monday_heldout_fpr": r["monday_heldout_fpr"], **r[ts]})
pd.DataFrame(rows).to_csv(bc.OUT_DIR / "improvement_table.csv", index=False)

C = {"baseline": "#4c78a8", "improved": "#f58518"}
fig, axes = plt.subplots(1, 2, figsize=(13, 4.6))
for ax, m in zip(axes, MODELS):
    keys = ["precision", "recall", "f1", "pr_auc"]; x = np.arange(len(keys)); w = 0.38
    for k, v in enumerate(("baseline", "improved")):
        vals = [runs[(m, v)]["friday_test"][q] for q in keys]
        bars = ax.bar(x + (k - 0.5) * w, vals, w, label=VARIANT_LABEL[v].split(" (")[0], color=C[v])
        for b_, val in zip(bars, vals):
            ax.text(b_.get_x() + b_.get_width() / 2, val, f"{val:.3f}", ha="center", va="bottom", fontsize=8)
    ax.set_xticks(x); ax.set_xticklabels(["precision", "recall", "F1", "PR-AUC"]); ax.set_title(f"{m}: Friday test part")
    ax.set_ylim(0, max(0.1, ax.get_ylim()[1] * 1.15)); ax.legend()
plt.tight_layout(); plt.savefig(bc.OUT_DIR / "fig_improvement_metrics.png", dpi=150); plt.close()

fig, axes = plt.subplots(1, 2, figsize=(12, 4.8))
prev = float(y_test.mean())
for ax, m in zip(axes, MODELS):
    for v, sname in (("baseline", "all"), ("improved", "unsup")):
        p, r_, _ = precision_recall_curve(y_test, fitted[(m, sname)]["score_f"][test_mask])
        ax.plot(r_, p, color=C[v], label=f"{VARIANT_LABEL[v].split(' (')[0]} (PR-AUC {runs[(m, v)]['friday_test']['pr_auc']:.3f})")
        mm = runs[(m, v)]["friday_test"]
        ax.scatter([mm["recall"]], [mm["precision"]], color=C[v], edgecolor="black", zorder=5)
    ax.axhline(prev, color="gray", linestyle="--", linewidth=0.8, label=f"no-skill ({prev:.3f})")
    ax.set_xlabel("Recall"); ax.set_ylabel("Precision"); ax.set_title(f"{m}: precision-recall (dots = chosen operating points)")
    ax.set_ylim(0, 1.02); ax.legend(fontsize=8)
plt.tight_layout(); plt.savefig(bc.OUT_DIR / "fig_improvement_pr_curves.png", dpi=150); plt.close()

fig, axes = plt.subplots(1, 2, figsize=(12, 4.4))
for ax, m in zip(axes, MODELS):
    th = thresholds[(m, "unsup")]
    ax.plot(th["th"], th["f1"], color="#54a24b")
    ax.axvline(0.0, color="gray", linestyle="--", label="default threshold (0)")
    if th["found"]:
        ax.axvline(th["t"], color="#e45756", label=f"validated threshold ({th['t']:.3f})")
    ax.set_xlabel("anomaly-score threshold (flag if score >= threshold)"); ax.set_ylabel("F1 on validation part")
    ax.set_title(f"{m}: threshold search (improved feature set)"); ax.legend(fontsize=8)
plt.tight_layout(); plt.savefig(bc.OUT_DIR / "fig_improvement_threshold.png", dpi=150); plt.close()

fig, axes = plt.subplots(1, 3, figsize=(14, 4.2))
for ax, (title, getter) in zip(axes, (("Features used", lambda r: r["n_features"]),
                                      ("Training + selection time (s)", lambda r: r["fit_seconds"] + r["selection_seconds"]),
                                      ("Prediction time on test part (s)", lambda r: r["predict_seconds_test"]))):
    x = np.arange(len(MODELS)); w = 0.38
    for k, v in enumerate(("baseline", "improved")):
        vals = [getter(runs[(m, v)]) for m in MODELS]
        bars = ax.bar(x + (k - 0.5) * w, vals, w, label=VARIANT_LABEL[v].split(" (")[0], color=C[v])
        for b_, val in zip(bars, vals):
            ax.text(b_.get_x() + b_.get_width() / 2, val, f"{val:.2f}" if val < 100 else f"{val:.0f}", ha="center", va="bottom", fontsize=8)
    ax.set_xticks(x); ax.set_xticklabels(MODELS); ax.set_title(title); ax.legend(fontsize=8)
plt.tight_layout(); plt.savefig(bc.OUT_DIR / "fig_improvement_cost.png", dpi=150); plt.close()
log("Saved improvement_results.json, improvement_table.csv and 4 figures to " + str(bc.OUT_DIR))
(bc.OUT_DIR / "improvement_log.txt").write_text("\n".join(lines), encoding="utf-8")
log("DONE")