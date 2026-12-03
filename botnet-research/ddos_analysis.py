"""
DoS / DDoS analysis on REAL CIC-IDS2017 flow records (Kaggle dhoogla/cicids2017, cleaned Parquet).

Questions answered (from the brief): what normal traffic looks like, what DoS/DDoS traffic looks like, how traffic
volume differs, which features separate attacks, and whether statistical rules, Isolation Forest and One-Class SVM can
detect them.

Data
  * Training (benign only): the SAME Monday benign training flows and seed as train_two_models.py.
  * Test: DoS-Wednesday (Benign + DoS Hulk, GoldenEye, slowloris, Slowhttptest, Heartbleed) and
          DDoS-Friday (Benign + DDoS). Different days from training.
  * Everything is read from ../kaggle-analysis/data. No traffic is generated and no network is touched.

Detectors (none uses an attack label for training or tuning)
  1. Statistical rule: flag a flow when its packet rate exceeds the 99th percentile of benign TRAINING flows.
  2. Isolation Forest and 3. One-Class SVM: the saved baseline models if they load, otherwise retrained here with the
     identical protocol (benign Monday only, contamination / nu 0.01).

Every number is measured when the script runs.
"""
import json, platform, re, sys, time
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
from sklearn.metrics import (accuracy_score, precision_score, recall_score, f1_score, confusion_matrix,
                             roc_auc_score, average_precision_score, roc_curve)
import botnet_common as bc

TEST_FILES = {"dos_wednesday": ("DoS (Wednesday)", bc.DATA_DIR / "DoS-Wednesday-no-metadata.parquet"),
              "ddos_friday": ("DDoS (Friday)", bc.DATA_DIR / "DDoS-Friday-no-metadata.parquet")}
DETECTORS = ["Statistical rule", "Isolation Forest", "One-Class SVM"]
FEATURES_OF_INTEREST = ["Flow Duration", "Total Fwd Packets", "Total Backward Packets", "Flow Bytes/s", "Flow Packets/s",
                        "Fwd Packets/s", "Bwd Packets/s", "Packet Length Mean", "Flow IAT Mean", "SYN Flag Count",
                        "ACK Flag Count", "PSH Flag Count", "Init Fwd Win Bytes"]
BOX_FEATURES = ["Flow Packets/s", "Flow Bytes/s", "Flow Duration", "Total Fwd Packets"]
RULE_CANDIDATES = ["Flow Packets/s", "Flow Bytes/s"]
ROW_BLOCK = 5000
SEP_SAMPLE = 200000
bc.OUT_DIR.mkdir(exist_ok=True)
lines = []
def log(t=""):
    print(t, flush=True); lines.append(str(t))
def section(t):
    log(""); log("=" * 72); log(t); log("=" * 72)
def _json_default(o):
    if isinstance(o, np.integer): return int(o)
    if isinstance(o, np.floating): return float(o)
    if isinstance(o, np.ndarray): return o.tolist()
    raise TypeError(str(type(o)))
def _nan_to_none(o):
    if isinstance(o, dict): return {k: _nan_to_none(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)): return [_nan_to_none(v) for v in o]
    if isinstance(o, (float, np.floating)) and not np.isfinite(o): return None
    return o
norm = lambda s: re.sub(r"\s+", " ", str(s).strip().lower())

# ------------------------------------------------------------------ data and models
section("1. LOAD DATA AND THE BENIGN-ONLY MODELS")
for key, (_, p) in TEST_FILES.items():
    if not p.exists():
        raise SystemExit(f"Missing dataset file: {p}")
monday = bc.load_monday()
cols = bc.feature_columns(monday)
rng = np.random.default_rng(bc.SEED)
perm = rng.permutation(len(monday))
n_hold = int(round(0.2 * len(monday)))
hold_idx = np.sort(perm[:n_hold]); train_idx = np.sort(perm[n_hold:])
svm_idx = np.sort(rng.choice(train_idx, size=min(20000, len(train_idx)), replace=False))
log(f"Monday benign: training pool {len(train_idx):,} | One-Class SVM sample {len(svm_idx):,} | held out {len(hold_idx):,}")
colmap = {norm(c): c for c in cols}
use = {f: colmap[norm(f)] for f in FEATURES_OF_INTEREST if norm(f) in colmap}
missing = [f for f in FEATURES_OF_INTEREST if norm(f) not in colmap]
log(f"Descriptive features found: {len(use)} of {len(FEATURES_OF_INTEREST)}" + (f" (missing: {missing})" if missing else ""))
rule_name = next((f for f in RULE_CANDIDATES if f in use), None)
if rule_name is None:
    raise SystemExit("Neither 'Flow Packets/s' nor 'Flow Bytes/s' is in the data, so the statistical rule cannot be built.")
rule_col = use[rule_name]

model_source = ""
try:
    prep = joblib.load(bc.MODEL_DIR / "preprocessor.joblib")
    iso = joblib.load(bc.MODEL_DIR / "isolation_forest.joblib")
    ocs = joblib.load(bc.MODEL_DIR / "one_class_svm.joblib")
    if prep["feature_columns"] != cols:
        raise ValueError("saved preprocessor was fitted on different feature columns")
    probe = bc.transform(monday.iloc[train_idx[:50]], prep)
    iso.decision_function(probe); ocs.decision_function(probe)
    model_source = "saved baseline models loaded from models/"
except Exception as ex:
    log(f"Saved models not usable ({type(ex).__name__}: {ex}). Retraining with the identical protocol ...")
    train_df = monday.iloc[train_idx]
    prep = bc.fit_preprocessor(train_df, cols)
    iso = IsolationForest(n_estimators=200, max_samples=256, contamination=0.01, random_state=bc.SEED, n_jobs=-1).fit(bc.transform(train_df, prep))
    ocs = OneClassSVM(kernel="rbf", gamma="scale", nu=0.01).fit(bc.transform(monday.iloc[svm_idx], prep))
    model_source = f"retrained in this run (saved models unusable: {type(ex).__name__})"
log(f"Models: {model_source}")
rule_thr = float(np.nanpercentile(monday.iloc[train_idx][rule_col].replace([np.inf, -np.inf], np.nan), 99))
log(f"Statistical rule: flag a flow when {rule_name} > {rule_thr:,.2f} (99th percentile of benign training flows)")
X_hold = bc.transform(monday.iloc[hold_idx], prep)
mon_hold = {"Isolation Forest": float((iso.predict(X_hold) == -1).mean()), "One-Class SVM": float((ocs.predict(X_hold) == -1).mean()),
            "Statistical rule": float((monday.iloc[hold_idx][rule_col].replace([np.inf, -np.inf], np.nan).fillna(0) > rule_thr).mean())}
log("False alarm rate on held-out Monday benign flows: " + ", ".join(f"{k} {100 * v:.2f}%" for k, v in mon_hold.items()))

# ------------------------------------------------------------------ evaluation helpers
def evaluate(y, flagged, score):
    tn, fp, fn, tp = confusion_matrix(y, flagged.astype(int), labels=[0, 1]).ravel()
    return {"samples": int(len(y)), "benign": int((y == 0).sum()), "attack": int((y == 1).sum()),
            "accuracy": float(accuracy_score(y, flagged)), "precision": float(precision_score(y, flagged, zero_division=0)),
            "recall": float(recall_score(y, flagged, zero_division=0)), "f1": float(f1_score(y, flagged, zero_division=0)),
            "pr_auc": float(average_precision_score(y, score)), "roc_auc": float(roc_auc_score(y, score)),
            "true_negatives": int(tn), "false_positives": int(fp), "false_negatives": int(fn), "true_positives": int(tp),
            "false_positive_rate": float(fp / (fp + tn)) if (fp + tn) else None}

results, per_type, chars, volume, sep_tables, share_curves, roc_data, class_counts = {}, [], [], [], {}, {}, {}, {}
mon_raw = monday.iloc[train_idx]

def describe(group_name, label, frame):
    row = {"dataset": group_name, "label": label, "flows": int(len(frame))}
    for f, c in use.items():
        s = frame[c].replace([np.inf, -np.inf], np.nan)
        row[f + " | median"] = float(s.median()); row[f + " | mean"] = float(s.mean())
    return row

chars.append(describe("Monday (training)", "Benign", mon_raw))
for key, (title, path) in TEST_FILES.items():
    section(f"2. {title.upper()}: ANALYSIS AND DETECTION")
    df = bc._load(path)
    labels = df[bc.LABEL].astype(str).str.strip().to_numpy()
    y = (labels != "Benign").astype(int)
    counts = pd.Series(labels).value_counts()
    class_counts[key] = {k: int(v) for k, v in counts.items()}
    log(f"{len(df):,} flows: " + ", ".join(f"{k} {v:,}" for k, v in counts.items()) + f"  (attack share {100 * y.mean():.1f}%)")
    # characteristics and volume per class
    pk_f, pk_b = use.get("Total Fwd Packets"), use.get("Total Backward Packets")
    tot_pk = (df[pk_f].astype("float64") + df[pk_b].astype("float64")) if (pk_f and pk_b) else None
    for lab in counts.index:
        m = labels == lab
        chars.append(describe(title, lab, df[m]))
        vrow = {"dataset": title, "label": lab, "flows": int(m.sum()), "share_of_flows": float(m.mean())}
        if tot_pk is not None:
            vrow["packets"] = float(tot_pk[m].sum()); vrow["share_of_packets"] = float(tot_pk[m].sum() / tot_pk.sum())
        volume.append(vrow)
    # feature separation (attack vs benign), on a bounded sample
    samp = np.random.default_rng(bc.SEED).choice(len(df), size=min(SEP_SAMPLE, len(df)), replace=False)
    Xs = df.iloc[samp][cols].replace([np.inf, -np.inf], np.nan).astype("float64"); ys = y[samp]
    ranks = Xs.rank(method="average"); n1 = int(ys.sum()); n0 = int(len(ys) - n1)
    auc = (ranks[ys == 1].sum() - n1 * (n1 + 1) / 2.0) / (n1 * n0)
    sep_tables[key] = (auc - 0.5).abs().mul(2).sort_values(ascending=False)
    log("Most separating features (0 = identical, 1 = perfectly separated): " +
        ", ".join(f"{k} {v:.2f}" for k, v in sep_tables[key].head(6).items()))
    # attack share along the file order
    nb = int(np.ceil(len(y) / ROW_BLOCK))
    share_curves[key] = np.array([y[i * ROW_BLOCK:(i + 1) * ROW_BLOCK].mean() for i in range(nb)])
    # detectors
    X = bc.transform(df, prep)
    rule_vals = df[rule_col].replace([np.inf, -np.inf], np.nan).fillna(0).to_numpy(dtype="float64")
    out, secs = {}, {}
    t0 = time.perf_counter(); f_iso = iso.predict(X) == -1; secs["Isolation Forest"] = time.perf_counter() - t0
    s_iso = -iso.decision_function(X)
    t0 = time.perf_counter(); f_oc = ocs.predict(X) == -1; secs["One-Class SVM"] = time.perf_counter() - t0
    s_oc = -ocs.decision_function(X)
    t0 = time.perf_counter(); f_rule = rule_vals > rule_thr; secs["Statistical rule"] = time.perf_counter() - t0
    flags = {"Statistical rule": f_rule, "Isolation Forest": f_iso, "One-Class SVM": f_oc}
    scores = {"Statistical rule": rule_vals, "Isolation Forest": s_iso, "One-Class SVM": s_oc}
    results[key] = {"title": title, "flows": int(len(df)), "attack_flows": int(y.sum()), "detectors": {}}
    for d in DETECTORS:
        r = evaluate(y, flags[d], scores[d]); r["predict_seconds"] = secs[d]
        results[key]["detectors"][d] = r
        log(f"  {d:17s} P={r['precision']:.4f} R={r['recall']:.4f} F1={r['f1']:.4f} PR-AUC={r['pr_auc']:.4f} ROC-AUC={r['roc_auc']:.4f} "
            f"FP={r['false_positives']:,} FN={r['false_negatives']:,} FPR={100 * r['false_positive_rate']:.2f}% ({secs[d]:.2f} s)")
        roc_data[(key, d)] = roc_curve(y, scores[d])[:2]
        for lab in counts.index:
            if lab == "Benign": continue
            m = labels == lab
            per_type.append({"dataset": title, "attack_type": lab, "flows": int(m.sum()), "detector": d,
                             "detected": int(flags[d][m].sum()), "recall": float(flags[d][m].mean())})
    del X

# ------------------------------------------------------------------ save tables
section("3. SAVE RESULTS AND FIGURES")
rows = []
for key, blk in results.items():
    for d, r in blk["detectors"].items():
        rows.append({"test_set": blk["title"], "detector": d, **r})
pd.DataFrame(rows).to_csv(bc.OUT_DIR / "ddos_table.csv", index=False)
pd.DataFrame(per_type).to_csv(bc.OUT_DIR / "ddos_per_attack_recall.csv", index=False)
pd.DataFrame(chars).to_csv(bc.OUT_DIR / "ddos_traffic_characteristics.csv", index=False)
pd.DataFrame(volume).to_csv(bc.OUT_DIR / "ddos_volume.csv", index=False)
pd.concat({TEST_FILES[k][0]: v for k, v in sep_tables.items()}, axis=1).to_csv(bc.OUT_DIR / "ddos_feature_separation.csv")
meta = {"created": datetime.now().isoformat(timespec="seconds"), "seed": bc.SEED,
        "dataset": "CIC-IDS2017 flows, Kaggle dhoogla/cicids2017 (cleaned Parquet)",
        "training": {"source": "Benign-Monday, benign flows only", "isolation_forest_flows": int(len(train_idx)),
                     "one_class_svm_flows": int(len(svm_idx)), "heldout_flows": int(len(hold_idx))},
        "model_source": model_source, "rule": {"feature": rule_name, "threshold": rule_thr, "definition": "99th percentile of benign training flows"},
        "monday_heldout_false_alarm_rate": mon_hold, "class_counts": class_counts, "descriptive_features_used": use,
        "results": results, "per_attack_recall": per_type, "volume": volume, "characteristics": chars,
        "top_separating_features": {k: [{"feature": f, "separation": float(v)} for f, v in s.head(10).items()] for k, s in sep_tables.items()},
        "attack_share_by_row_block": {k: {"block_size": ROW_BLOCK, "share": v.tolist()} for k, v in share_curves.items()},
        "versions": {"python": sys.version.split()[0], "sklearn": sklearn.__version__, "pandas": pd.__version__,
                     "numpy": np.__version__, "platform": platform.platform()}}
(bc.OUT_DIR / "ddos_results.json").write_text(json.dumps(_nan_to_none(meta), indent=2, default=_json_default), encoding="utf-8")

# ------------------------------------------------------------------ figures
C = {"Benign": "#4c78a8", "attack": "#e45756"}
# 1 class distribution
fig, axes = plt.subplots(1, 2, figsize=(13, 4))
for ax, (key, (title, _)) in zip(axes, TEST_FILES.items()):
    s = pd.Series(class_counts[key]).sort_values()
    ax.barh(s.index, s.values, color=[C["Benign"] if i == "Benign" else C["attack"] for i in s.index]); ax.set_xscale("log")
    for i, v in enumerate(s.values): ax.text(v, i, f" {v:,}", va="center", fontsize=8)
    ax.set_title(f"{title}: flows per class (log scale)"); ax.set_xlabel("flow records")
plt.tight_layout(); plt.savefig(bc.OUT_DIR / "fig_ddos_class_distribution.png", dpi=150); plt.close()
# 2 volume boxplots
feats = [f for f in BOX_FEATURES if f in use]
fig, axes = plt.subplots(len(TEST_FILES), len(feats), figsize=(4.2 * len(feats), 8), squeeze=False)
for r_i, (key, (title, path)) in enumerate(TEST_FILES.items()):
    df = bc._load(path); labs = df[bc.LABEL].astype(str).str.strip().to_numpy(); order = ["Benign"] + [l for l in class_counts[key] if l != "Benign"]
    for c_i, f in enumerate(feats):
        ax = axes[r_i][c_i]; col = use[f]
        data = [np.log10(1 + np.clip(mon_raw[col].replace([np.inf, -np.inf], np.nan).dropna().to_numpy(), 0, None))]
        names = ["Benign (Mon)"]
        for lab in order:
            v = df.loc[labs == lab, col].replace([np.inf, -np.inf], np.nan).dropna().to_numpy()
            data.append(np.log10(1 + np.clip(v, 0, None))); names.append(lab if lab != "Benign" else "Benign (this day)")
        bp = ax.boxplot(data, showfliers=False, patch_artist=True)
        for patch, nm in zip(bp["boxes"], names): patch.set_facecolor(C["Benign"] if nm.startswith("Benign") else C["attack"]); patch.set_alpha(0.7)
        ax.set_xticks(range(1, len(names) + 1)); ax.set_xticklabels(names, rotation=60, ha="right", fontsize=7)
        ax.set_title(f"{title}\n{f}", fontsize=9); ax.set_ylabel("log10(1 + value)", fontsize=8)
plt.tight_layout(); plt.savefig(bc.OUT_DIR / "fig_ddos_volume_boxplots.png", dpi=150); plt.close()
# 3 feature separation
fig, axes = plt.subplots(1, 2, figsize=(13, 4.6))
for ax, (key, (title, _)) in zip(axes, TEST_FILES.items()):
    s = sep_tables[key].head(10)[::-1]; ax.barh(s.index, s.values, color=C["attack"]); ax.set_xlim(0, 1)
    ax.set_title(f"{title}: features that separate attack from benign"); ax.set_xlabel("separation (0 = identical, 1 = perfect)")
plt.tight_layout(); plt.savefig(bc.OUT_DIR / "fig_ddos_feature_separation.png", dpi=150); plt.close()
# 4 attack share along file order
fig, axes = plt.subplots(1, 2, figsize=(13, 3.8))
for ax, (key, (title, _)) in zip(axes, TEST_FILES.items()):
    ax.plot(np.arange(len(share_curves[key])) * ROW_BLOCK, 100 * share_curves[key], color=C["attack"])
    ax.set_title(f"{title}: attack share along the file"); ax.set_xlabel(f"row position in file (blocks of {ROW_BLOCK:,} flows)"); ax.set_ylabel("% of flows that are attacks"); ax.set_ylim(0, 100)
plt.tight_layout(); plt.savefig(bc.OUT_DIR / "fig_ddos_attack_share_by_row.png", dpi=150); plt.close()
# 5 per-attack-type recall
pt = pd.DataFrame(per_type)
fig, axes = plt.subplots(1, 2, figsize=(14, 4.6), gridspec_kw={"width_ratios": [2.2, 1]})
for ax, (key, (title, _)) in zip(axes, TEST_FILES.items()):
    sub = pt[pt["dataset"] == title]; types = list(dict.fromkeys(sub["attack_type"])); x = np.arange(len(types)); w = 0.27
    for k, d in enumerate(DETECTORS):
        vals = [float(sub[(sub["attack_type"] == t) & (sub["detector"] == d)]["recall"].iloc[0]) for t in types]
        bars = ax.bar(x + (k - 1) * w, vals, w, label=d)
        for b_, v in zip(bars, vals): ax.text(b_.get_x() + b_.get_width() / 2, v, f"{100 * v:.0f}%", ha="center", va="bottom", fontsize=7)
    ax.set_xticks(x); ax.set_xticklabels(types, rotation=20, ha="right"); ax.set_ylim(0, 1.15); ax.set_ylabel("share of attack flows detected (recall)")
    ax.set_title(f"{title}: detection rate by attack type"); ax.legend(fontsize=7)
plt.tight_layout(); plt.savefig(bc.OUT_DIR / "fig_ddos_per_type_recall.png", dpi=150); plt.close()
# 6 confusion matrices
fig, axes = plt.subplots(len(TEST_FILES), len(DETECTORS), figsize=(11, 7))
for i, (key, blk) in enumerate(results.items()):
    for j, d in enumerate(DETECTORS):
        r = blk["detectors"][d]; cm = np.array([[r["true_negatives"], r["false_positives"]], [r["false_negatives"], r["true_positives"]]]); ax = axes[i][j]
        ax.imshow(cm, cmap="Blues"); ax.set_xticks([0, 1]); ax.set_xticklabels(["Pred benign", "Pred attack"], fontsize=8); ax.set_yticks([0, 1]); ax.set_yticklabels(["True benign", "True attack"], fontsize=8)
        for a in range(2):
            for b in range(2): ax.text(b, a, f"{cm[a, b]:,}", ha="center", va="center", color="white" if cm[a, b] > cm.max() / 2 else "black", fontsize=9)
        ax.set_title(f"{d}\n{blk['title']}", fontsize=9)
plt.tight_layout(); plt.savefig(bc.OUT_DIR / "fig_ddos_confusion_matrices.png", dpi=150); plt.close()
# 7 ROC
fig, axes = plt.subplots(1, 2, figsize=(11, 4.6))
for ax, (key, (title, _)) in zip(axes, TEST_FILES.items()):
    for d in DETECTORS:
        fpr, tpr = roc_data[(key, d)]; ax.plot(fpr, tpr, label=f"{d} (AUC {results[key]['detectors'][d]['roc_auc']:.3f})")
    ax.plot([0, 1], [0, 1], "k--", linewidth=0.8); ax.set_xlabel("false positive rate"); ax.set_ylabel("true positive rate"); ax.set_title(f"ROC: {title}"); ax.legend(fontsize=8)
plt.tight_layout(); plt.savefig(bc.OUT_DIR / "fig_ddos_roc_curves.png", dpi=150); plt.close()
log("Saved ddos_results.json, 5 CSV tables and 7 figures to " + str(bc.OUT_DIR))
(bc.OUT_DIR / "ddos_log.txt").write_text("\n".join(lines), encoding="utf-8")
log("DONE")
