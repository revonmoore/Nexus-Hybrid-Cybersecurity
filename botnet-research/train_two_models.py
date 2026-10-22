"""
Lab 2 - Botnet Detection Using Machine Learning: Isolation Forest vs One-Class SVM.
REAL data: CIC-IDS2017 flows (Kaggle dhoogla/cicids2017, cleaned Parquet).

Protocol
  * Both models are trained ONLY on benign flows from the Monday file (Monday has no attacks).
  * Monday benign is split 80/20 (seed 42). Train comes from the 80% part; the 20% is held-out.
  * Test data = the Friday botnet file (Benign + Bot), recorded on a different day, plus
    the held-out Monday benign flows (used only to measure false positives on same-day traffic).
  * The preprocessing (cleaning, constant-feature removal, scaling) is fitted on training data only.
  * Operating point is set from training data only: Isolation Forest contamination = 0.01 and
    One-Class SVM nu = 0.01 (about 1% of benign training flows are allowed to be flagged).
    Test labels are never used to tune anything.
  * One-Class SVM is trained on a random sample of the benign training set because it is too
    slow on hundreds of thousands of records. Isolation Forest uses the full training set.
  * Positive class = Bot (1). Prediction "anomaly" = flagged as botnet.
Nothing in this script contains hardcoded results.
"""
import json, platform, sys, time
from datetime import datetime
import numpy as np
import pandas as pd
import joblib
import sklearn
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from sklearn.ensemble import IsolationForest
from sklearn.svm import OneClassSVM
from sklearn.metrics import (accuracy_score, precision_score, recall_score, f1_score,
                             confusion_matrix, roc_auc_score, roc_curve)
import botnet_common as bc

TRAIN_FRACTION = 0.80
OCSVM_TRAIN_SAMPLE = 20000
IF_PARAMS = dict(n_estimators=200, max_samples=256, contamination=0.01, random_state=bc.SEED, n_jobs=-1)
SVM_PARAMS = dict(kernel="rbf", gamma="scale", nu=0.01)

bc.MODEL_DIR.mkdir(exist_ok=True)
bc.OUT_DIR.mkdir(exist_ok=True)
lines = []
def log(text=""):
    print(text, flush=True)
    lines.append(str(text))

log("=" * 70)
log("LOAD DATA")
log("=" * 70)
monday = bc.load_monday()
friday = bc.load_friday()
cols = bc.feature_columns(friday)
if bc.feature_columns(monday) != cols:
    raise SystemExit("Monday and Friday feature columns differ.")
if set(monday[bc.LABEL].unique()) != {"Benign"}:
    raise SystemExit("Monday file is expected to be Benign only; found: " + str(monday[bc.LABEL].unique()))
log(f"Monday: {len(monday):,} benign flows | Friday: {len(friday):,} flows | features: {len(cols)}")

y_fri = (friday[bc.LABEL] == "Bot").astype(int).to_numpy()
n_bot, n_ben = int(y_fri.sum()), int((y_fri == 0).sum())
log(f"Friday: Benign={n_ben:,}  Bot={n_bot:,}")
if n_bot == 0:
    raise SystemExit("No Bot rows in the Friday file.")

log("")
log("=" * 70)
log("SPLIT (benign only for training)")
log("=" * 70)
rng = np.random.default_rng(bc.SEED)
perm = rng.permutation(len(monday))
n_test = int(round((1 - TRAIN_FRACTION) * len(monday)))
mon_test_idx = np.sort(perm[:n_test])
mon_train_idx = np.sort(perm[n_test:])
svm_idx = np.sort(rng.choice(mon_train_idx, size=min(OCSVM_TRAIN_SAMPLE, len(mon_train_idx)), replace=False))
np.save(bc.MODEL_DIR / "monday_heldout_indices.npy", mon_test_idx)
log(f"Monday benign training pool: {len(mon_train_idx):,} | held-out Monday benign: {len(mon_test_idx):,}")
log(f"Isolation Forest trains on: {len(mon_train_idx):,} benign flows")
log(f"One-Class SVM trains on a random sample of: {len(svm_idx):,} benign flows (seed {bc.SEED})")

train_df = monday.iloc[mon_train_idx]
# Leakage check: do any Friday benign flows have a feature vector identical to a training flow?
h_train = set(pd.util.hash_pandas_object(train_df[cols], index=False).tolist())
h_fri = pd.util.hash_pandas_object(friday[cols], index=False).to_numpy()
overlap = np.array([h in h_train for h in h_fri])
log(f"Friday flows whose feature vector exactly matches a training flow: "
    f"{int(overlap.sum()):,} (benign {int((overlap & (y_fri == 0)).sum()):,}, bot {int((overlap & (y_fri == 1)).sum()):,}). Reported, not removed.")

log("")
log("=" * 70)
log("PREPROCESSING (fitted on benign training data only)")
log("=" * 70)
prep = bc.fit_preprocessor(train_df, cols)
log(f"Features in raw data: {len(cols)} | kept after removing training-constant features: {len(prep['kept_columns'])}")
log("Removed: " + ", ".join(c for c in cols if c not in prep["kept_columns"]))
X_train_if = bc.transform(train_df, prep)
X_train_svm = bc.transform(monday.iloc[svm_idx], prep)
X_fri = bc.transform(friday, prep)
X_mon_test = bc.transform(monday.iloc[mon_test_idx], prep)

log("")
log("=" * 70)
log("TRAINING")
log("=" * 70)
t0 = time.perf_counter()
iforest = IsolationForest(**IF_PARAMS).fit(X_train_if)
t_if_fit = time.perf_counter() - t0
log(f"Isolation Forest trained in {t_if_fit:.1f} s  params={IF_PARAMS}")
t0 = time.perf_counter()
ocsvm = OneClassSVM(**SVM_PARAMS).fit(X_train_svm)
t_svm_fit = time.perf_counter() - t0
log(f"One-Class SVM trained in {t_svm_fit:.1f} s  params={SVM_PARAMS}  support vectors={len(ocsvm.support_vectors_):,}")
joblib.dump(prep, bc.MODEL_DIR / "preprocessor.joblib")
joblib.dump(iforest, bc.MODEL_DIR / "isolation_forest.joblib")
joblib.dump(ocsvm, bc.MODEL_DIR / "one_class_svm.joblib")
log(f"Saved models to {bc.MODEL_DIR}")

log("")
log("=" * 70)
log("PREDICTION")
log("=" * 70)
models = {"Isolation Forest": iforest, "One-Class SVM": ocsvm}
preds, scores, pred_time = {}, {}, {}
for name, m in models.items():
    X_all = np.vstack([X_fri, X_mon_test])
    t0 = time.perf_counter()
    p = m.predict(X_all)                         # +1 normal, -1 anomaly
    pred_time[name] = time.perf_counter() - t0
    s = -m.decision_function(X_all)              # higher = more anomalous
    preds[name] = (p == -1).astype(int)          # 1 = flagged as botnet
    scores[name] = s
    log(f"{name}: predicted {len(X_all):,} flows in {pred_time[name]:.1f} s "
        f"({1000 * pred_time[name] / len(X_all):.4f} ms/flow)")

nf = len(X_fri)
bot_idx = np.where(y_fri == 1)[0]
ben_idx = np.where(y_fri == 0)[0]
bal_ben = np.sort(np.random.default_rng(bc.SEED).choice(ben_idx, size=len(bot_idx), replace=False))
bal_idx = np.sort(np.concatenate([bot_idx, bal_ben]))
test_sets = {"friday_full": np.arange(nf), "friday_balanced": bal_idx}
log("")
log(f"Test set 'friday_full': {nf:,} flows ({n_ben:,} benign, {n_bot:,} bot) - natural class balance")
log(f"Test set 'friday_balanced': {len(bal_idx):,} flows ({len(bal_ben):,} benign sampled with seed {bc.SEED}, {len(bot_idx):,} bot)")

def evaluate(y, p, s):
    tn, fp, fn, tp = confusion_matrix(y, p, labels=[0, 1]).ravel()
    return {"samples": int(len(y)), "benign": int((y == 0).sum()), "bot": int((y == 1).sum()),
            "accuracy": float(accuracy_score(y, p)),
            "precision": float(precision_score(y, p, zero_division=0)),
            "recall": float(recall_score(y, p, zero_division=0)),
            "f1": float(f1_score(y, p, zero_division=0)),
            "roc_auc": float(roc_auc_score(y, s)),
            "true_negatives": int(tn), "false_positives": int(fp),
            "false_negatives": int(fn), "true_positives": int(tp),
            "false_positive_rate": float(fp / (fp + tn)) if (fp + tn) else None}

results = {}
for ts_name, idx in test_sets.items():
    results[ts_name] = {}
    for name in models:
        results[ts_name][name] = evaluate(y_fri[idx], preds[name][idx], scores[name][idx])
results["monday_heldout_benign"] = {}
for name in models:
    p = preds[name][nf:]
    fp = int(p.sum())
    results["monday_heldout_benign"][name] = {"samples": int(len(p)), "false_positives": fp,
                                              "false_positive_rate": float(fp / len(p))}
# Training-set flag rate (sanity check of the operating point; benign training data)
train_flag = {"Isolation Forest": float((iforest.predict(X_train_if) == -1).mean()),
              "One-Class SVM": float((ocsvm.predict(X_train_svm) == -1).mean())}

log("")
log("=" * 70)
log("RESULTS (measured)")
log("=" * 70)
for ts_name in test_sets:
    log(f"\n[{ts_name}]")
    for name in models:
        r = results[ts_name][name]
        log(f"  {name:17s} acc={r['accuracy']:.4f} prec={r['precision']:.4f} rec={r['recall']:.4f} "
            f"f1={r['f1']:.4f} auc={r['roc_auc']:.4f} | TN={r['true_negatives']:,} FP={r['false_positives']:,} "
            f"FN={r['false_negatives']:,} TP={r['true_positives']:,}")
log("\n[monday_heldout_benign] (same-day benign, never used for training)")
for name in models:
    r = results["monday_heldout_benign"][name]
    log(f"  {name:17s} flagged {r['false_positives']:,} of {r['samples']:,} ({100 * r['false_positive_rate']:.3f}%)")
log("\nFraction of benign TRAINING flows flagged (operating-point check): " +
    ", ".join(f"{k}={100 * v:.2f}%" for k, v in train_flag.items()))

# ---- save results ----
rows = []
for ts_name in test_sets:
    for name in models:
        rows.append({"test_set": ts_name, "model": name, **results[ts_name][name]})
pd.DataFrame(rows).to_csv(bc.OUT_DIR / "results_table.csv", index=False)
meta = {
    "created": datetime.now().isoformat(timespec="seconds"),
    "dataset": "CIC-IDS2017 flows, Kaggle dhoogla/cicids2017 (cleaned Parquet): Benign-Monday + Botnet-Friday",
    "seed": bc.SEED, "train_fraction": TRAIN_FRACTION,
    "monday_total": int(len(monday)), "monday_train_pool": int(len(mon_train_idx)),
    "monday_heldout": int(len(mon_test_idx)),
    "isolation_forest_train_samples": int(len(mon_train_idx)),
    "one_class_svm_train_samples": int(len(svm_idx)),
    "friday_total": int(nf), "friday_benign": n_ben, "friday_bot": n_bot,
    "friday_balanced_total": int(len(bal_idx)),
    "features_raw": len(cols), "features_used": len(prep["kept_columns"]),
    "features_removed": [c for c in cols if c not in prep["kept_columns"]],
    "isolation_forest_params": IF_PARAMS, "one_class_svm_params": SVM_PARAMS,
    "one_class_svm_support_vectors": int(len(ocsvm.support_vectors_)),
    "fit_seconds": {"Isolation Forest": t_if_fit, "One-Class SVM": t_svm_fit},
    "predict_seconds_all_flows": pred_time, "predicted_flows": int(nf + len(mon_test_idx)),
    "friday_flows_identical_to_training_flows": int(overlap.sum()),
    "training_flag_rate": train_flag,
    "versions": {"python": sys.version.split()[0], "sklearn": sklearn.__version__,
                 "pandas": pd.__version__, "numpy": np.__version__, "platform": platform.platform()},
    "results": results,
}
(bc.OUT_DIR / "results.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
pd.DataFrame({"friday_row": np.arange(nf), "true_label": friday[bc.LABEL].to_numpy(), "y_true_bot": y_fri,
              "iforest_flags_bot": preds["Isolation Forest"][:nf], "iforest_score": scores["Isolation Forest"][:nf],
              "ocsvm_flags_bot": preds["One-Class SVM"][:nf], "ocsvm_score": scores["One-Class SVM"][:nf]}
             ).to_csv(bc.OUT_DIR / "predictions_friday.csv", index=False)

# ---- figures ----
fig, axes = plt.subplots(2, 2, figsize=(9, 8))
for i, ts_name in enumerate(test_sets):
    for j, name in enumerate(models):
        r = results[ts_name][name]
        cm = np.array([[r["true_negatives"], r["false_positives"]], [r["false_negatives"], r["true_positives"]]])
        ax = axes[i, j]
        ax.imshow(cm, cmap="Blues")
        ax.set_xticks([0, 1]); ax.set_xticklabels(["Pred Benign", "Pred Bot"])
        ax.set_yticks([0, 1]); ax.set_yticklabels(["True Benign", "True Bot"])
        for a in range(2):
            for b in range(2):
                ax.text(b, a, f"{cm[a, b]:,}", ha="center", va="center",
                        color="white" if cm[a, b] > cm.max() / 2 else "black", fontsize=11)
        ax.set_title(f"{name}\n{ts_name}", fontsize=10)
plt.tight_layout(); plt.savefig(bc.OUT_DIR / "fig_confusion_matrices.png", dpi=150); plt.close()

metrics = ["accuracy", "precision", "recall", "f1"]
fig, axes = plt.subplots(1, 2, figsize=(12, 4.5))
for ax, ts_name in zip(axes, test_sets):
    x = np.arange(len(metrics)); w = 0.38
    for k, name in enumerate(models):
        vals = [results[ts_name][name][m] for m in metrics]
        bars = ax.bar(x + (k - 0.5) * w, vals, w, label=name)
        for b_, v in zip(bars, vals):
            ax.text(b_.get_x() + b_.get_width() / 2, v, f"{v:.3f}", ha="center", va="bottom", fontsize=8)
    ax.set_xticks(x); ax.set_xticklabels(metrics); ax.set_ylim(0, 1.1)
    ax.set_title(f"Test set: {ts_name}"); ax.legend()
plt.tight_layout(); plt.savefig(bc.OUT_DIR / "fig_metrics_comparison.png", dpi=150); plt.close()

fig, ax = plt.subplots(figsize=(6, 5))
for name in models:
    fpr, tpr, _ = roc_curve(y_fri, scores[name][:nf])
    ax.plot(fpr, tpr, label=f"{name} (AUC = {results['friday_full'][name]['roc_auc']:.3f})")
ax.plot([0, 1], [0, 1], "k--", linewidth=0.8)
ax.set_xlabel("False positive rate"); ax.set_ylabel("True positive rate")
ax.set_title("ROC curves, Friday test set (all flows)"); ax.legend()
plt.tight_layout(); plt.savefig(bc.OUT_DIR / "fig_roc_curves.png", dpi=150); plt.close()
log("\nSaved results.json, results_table.csv, predictions_friday.csv and 3 figures to " + str(bc.OUT_DIR))

(bc.OUT_DIR / "train_log.txt").write_text("\n".join(lines), encoding="utf-8")
log("DONE")