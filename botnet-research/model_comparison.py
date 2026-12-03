"""
Model comparison for botnet detection on REAL CIC-IDS2017 flows (Botnet-Friday file, benign + Bot).

Question: how do ten traditional supervised classifiers compare with the two benign-only anomaly
detectors (Isolation Forest, One-Class SVM) when everything is tested on the same flows?

Protocol (fixed in advance, seed 42)
  * Data: the Botnet-Friday flows. Label 'Bot' = 1, everything else = 0.
  * Split: consecutive blocks of 2,000 rows are assigned as a whole to TRAIN (70%) or TEST (30%), so near-duplicate
    neighbouring flows cannot appear on both sides. Blocks are shuffled with the seed; the split is
    repeated until both parts hold Bot flows (the first draw is normally used).
  * Preprocessing (signed log1p + standardisation) is fitted on TRAINING rows only.
  * The ten supervised models train on the labeled training rows. The two anomaly detectors train only on
    the BENIGN training rows (they never see a Bot flow), with the same settings as the earlier experiment.
  * Every model is scored on the same TEST rows. Default decision rules are used (no threshold tuning on test).
  * Training and test scores are both reported so overfitting can be seen (training scores use a fixed random
    sample of 20,000 training rows).
  * 95% confidence intervals for test F1 come from 500 bootstrap resamples of the test rows.
Nothing is hardcoded: every number is measured when the script runs.

Run (from the botnet-research folder, virtual environment active):   python model_comparison.py
"""
import json, platform, sys, time
from datetime import datetime
from pathlib import Path
import numpy as np
import pandas as pd
import sklearn
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from sklearn.linear_model import LogisticRegression
from sklearn.naive_bayes import GaussianNB
from sklearn.neighbors import KNeighborsClassifier
from sklearn.tree import DecisionTreeClassifier
from sklearn.ensemble import (RandomForestClassifier, ExtraTreesClassifier, HistGradientBoostingClassifier,
                              AdaBoostClassifier, IsolationForest)
from sklearn.svm import LinearSVC, OneClassSVM
from sklearn.neural_network import MLPClassifier
from sklearn.metrics import (accuracy_score, precision_score, recall_score, f1_score, confusion_matrix,
                             roc_auc_score, average_precision_score, roc_curve, precision_recall_curve)
import botnet_common as bc

SEED = bc.SEED
TEST_FRACTION = 0.30
BLOCK = 2000
BOOT = 500
OCSVM_SAMPLE = 20000
OUT = bc.OUT_DIR
PUBLIC = Path(__file__).resolve().parent.parent / "public" / "research-data" / "model-comparison"

SUPERVISED = {
    "Logistic Regression": lambda: LogisticRegression(max_iter=1000, class_weight="balanced", random_state=SEED),
    "Naive Bayes": lambda: GaussianNB(),
    "K-Nearest Neighbors": lambda: KNeighborsClassifier(n_neighbors=5, n_jobs=-1),
    "Decision Tree": lambda: DecisionTreeClassifier(class_weight="balanced", random_state=SEED),
    "Random Forest": lambda: RandomForestClassifier(n_estimators=200, class_weight="balanced", n_jobs=-1, random_state=SEED),
    "Extra Trees": lambda: ExtraTreesClassifier(n_estimators=200, class_weight="balanced", n_jobs=-1, random_state=SEED),
    "Gradient Boosting": lambda: HistGradientBoostingClassifier(class_weight="balanced", random_state=SEED),
    "AdaBoost": lambda: AdaBoostClassifier(n_estimators=200, random_state=SEED),
    "Linear SVM": lambda: LinearSVC(class_weight="balanced", max_iter=5000, random_state=SEED),
    "Neural Network (MLP)": lambda: MLPClassifier(hidden_layer_sizes=(64, 32), early_stopping=True, max_iter=200, random_state=SEED),
}
DETECTORS = ["Isolation Forest", "One-Class SVM"]


def log(msg=""):
    print(msg, flush=True)
    with open(OUT / "model_comparison_log.txt", "a", encoding="utf-8") as f:
        f.write(msg + "\n")


def block_split(n, y, seed):
    nb = int(np.ceil(n / BLOCK))
    rng = np.random.default_rng(seed)
    for attempt in range(50):
        order = rng.permutation(nb)
        test_blocks = set(order[: int(round(nb * TEST_FRACTION))].tolist())
        is_test = np.array([(i // BLOCK) in test_blocks for i in range(n)])
        if y[is_test].sum() >= 50 and y[~is_test].sum() >= 50:
            return ~is_test, is_test, attempt + 1
    raise SystemExit("Could not make a split with enough Bot flows in both parts.")


def score_of(model, X, kind):
    if kind == "detector":
        return -model.decision_function(X)           # higher = more anomalous
    if hasattr(model, "predict_proba"):
        return model.predict_proba(X)[:, 1]
    return model.decision_function(X)


def pred_of(model, X, kind):
    p = model.predict(X)
    return (p == -1).astype(int) if kind == "detector" else p.astype(int)


def metrics(y, pred, score):
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    return {"accuracy": accuracy_score(y, pred), "precision": precision_score(y, pred, zero_division=0),
            "recall": recall_score(y, pred, zero_division=0), "f1": f1_score(y, pred, zero_division=0),
            "roc_auc": roc_auc_score(y, score), "pr_auc": average_precision_score(y, score),
            "fpr": fp / (fp + tn) if (fp + tn) else 0.0, "tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)}


def boot_f1(y, pred, rng):
    n = len(y)
    out = np.empty(BOOT)
    for i in range(BOOT):
        idx = rng.integers(0, n, n)
        out[i] = f1_score(y[idx], pred[idx], zero_division=0)
    return float(np.percentile(out, 2.5)), float(np.percentile(out, 97.5))


def main():
    OUT.mkdir(exist_ok=True); PUBLIC.mkdir(parents=True, exist_ok=True)
    (OUT / "model_comparison_log.txt").write_text("", encoding="utf-8")
    log("=" * 72); log("MODEL COMPARISON  (real CIC-IDS2017 Botnet-Friday flows)"); log("=" * 72)
    df = bc.load_friday()
    cols = bc.feature_columns(df)
    y = (df[bc.LABEL].to_numpy() == "Bot").astype(int)
    tr, te, tries = block_split(len(df), y, SEED)
    log(f"Flows: {len(df):,} | Bot: {int(y.sum()):,} ({100*y.mean():.3f}%) | features: {len(cols)}")
    log(f"Split by blocks of {BLOCK:,} rows (draw {tries}): train {tr.sum():,} rows ({int(y[tr].sum()):,} Bot), "
        f"test {te.sum():,} rows ({int(y[te].sum()):,} Bot)")
    train_df, test_df = df[tr], df[te]
    ytr, yte = y[tr], y[te]

    prep = bc.fit_preprocessor(train_df, cols)                   # fitted on training rows only
    Xtr, Xte = bc.transform(train_df, prep), bc.transform(test_df, prep)
    benign_train = train_df[ytr == 0]
    prep_b = bc.fit_preprocessor(benign_train, cols)             # detectors: benign training rows only
    Xb_tr, Xb_te = bc.transform(benign_train, prep_b), bc.transform(test_df, prep_b)
    # training-set scores use one fixed random sample of 20,000 training rows (keeps K-Nearest Neighbors fast)
    ev = np.random.default_rng(SEED).choice(len(ytr), size=min(20000, len(ytr)), replace=False)
    ytr_ev = ytr[ev]
    Xb_tr_train_all = bc.transform(train_df, prep_b)[ev]
    log(f"Features kept after removing constant columns: {len(prep['kept_columns'])} (supervised), {len(prep_b['kept_columns'])} (detectors)")

    rows, store = [], {}
    rng = np.random.default_rng(SEED)

    def run(name, kind, model, Xfit, yfit, Xtrain_eval, Xtest_eval):
        t0 = time.perf_counter()
        model.fit(Xfit) if kind == "detector" else model.fit(Xfit, yfit)
        fit_s = time.perf_counter() - t0
        t1 = time.perf_counter()
        pte, ste = pred_of(model, Xtest_eval, kind), score_of(model, Xtest_eval, kind)
        pred_s = time.perf_counter() - t1
        ptr, st_tr = pred_of(model, Xtrain_eval, kind), score_of(model, Xtrain_eval, kind)
        mt, mr = metrics(yte, pte, ste), metrics(ytr_ev, ptr, st_tr)
        lo, hi = boot_f1(yte, pte, rng)
        row = {"model": name, "family": "benign-only detector" if kind == "detector" else "supervised classifier",
               **{k: mt[k] for k in ["accuracy", "precision", "recall", "f1", "roc_auc", "pr_auc", "fpr", "tn", "fp", "fn", "tp"]},
               "f1_ci_low": lo, "f1_ci_high": hi, "train_f1": mr["f1"], "train_accuracy": mr["accuracy"],
               "fit_seconds": fit_s, "predict_seconds": pred_s}
        rows.append(row)
        fpr_c, tpr_c, _ = roc_curve(yte, ste)
        pr_c, rc_c, _ = precision_recall_curve(yte, ste)
        step = max(1, len(fpr_c) // 300); step2 = max(1, len(pr_c) // 300)
        store[name] = {"roc": (fpr_c[::step], tpr_c[::step]), "pr": (rc_c[::step2], pr_c[::step2])}
        log(f"  {name:<22} F1={row['f1']:.4f} P={row['precision']:.4f} R={row['recall']:.4f} "
            f"ROC-AUC={row['roc_auc']:.4f} PR-AUC={row['pr_auc']:.4f} FPR={row['fpr']:.4%} | train F1={row['train_f1']:.4f} | fit {fit_s:.1f}s")

    log("\nSupervised classifiers (trained on labeled training rows)")
    for name, make in SUPERVISED.items():
        try:
            run(name, "clf", make(), Xtr, ytr, Xtr[ev], Xte)
        except Exception as e:                                    # keep going; report the failure honestly
            log(f"  {name:<22} FAILED: {type(e).__name__}: {e}")

    log("\nBenign-only anomaly detectors (never see a Bot flow in training)")
    iso = IsolationForest(n_estimators=200, max_samples=256, contamination=0.01, random_state=SEED, n_jobs=-1)
    run("Isolation Forest", "detector", iso, Xb_tr, None, Xb_tr_train_all, Xb_te)
    rs = np.random.default_rng(SEED)
    sample = Xb_tr[rs.choice(len(Xb_tr), size=min(OCSVM_SAMPLE, len(Xb_tr)), replace=False)]
    svm = OneClassSVM(kernel="rbf", gamma="scale", nu=0.01)
    run("One-Class SVM", "detector", svm, sample, None, Xb_tr_train_all, Xb_te)

    res = pd.DataFrame(rows).sort_values("f1", ascending=False).reset_index(drop=True)
    res["generalization_gap_f1"] = res["train_f1"] - res["f1"]
    res.to_csv(OUT / "model_comparison.csv", index=False)
    best = res.iloc[0]["model"]
    log(f"\nBest test F1: {best} ({res.iloc[0]['f1']:.4f})")

    # ---------------- figures ----------------
    plt.rcParams.update({"figure.dpi": 130, "font.size": 9})
    order = res["model"].tolist()
    fam_color = {"supervised classifier": "#2a6fb0", "benign-only detector": "#d9822b"}

    fig, ax = plt.subplots(figsize=(10, 5))
    w = 0.2; x = np.arange(len(order))
    for i, (m, lab) in enumerate([("accuracy", "Accuracy"), ("precision", "Precision"), ("recall", "Recall"), ("f1", "F1-score")]):
        ax.bar(x + (i - 1.5) * w, res[m], w, label=lab)
    ax.set_xticks(x); ax.set_xticklabels(order, rotation=35, ha="right"); ax.set_ylim(0, 1.05)
    ax.set_title("Test-set performance, Botnet-Friday (sorted by F1)"); ax.legend(ncol=4, loc="lower left"); ax.grid(axis="y", alpha=.3)
    fig.tight_layout(); fig.savefig(OUT / "fig_mc_metrics.png"); plt.close(fig)

    fig, ax = plt.subplots(figsize=(4.2, 3.8))
    r = res.iloc[0]; cm = np.array([[r.tn, r.fp], [r.fn, r.tp]])
    ax.imshow(cm, cmap="Blues")
    for i in range(2):
        for j in range(2):
            ax.text(j, i, f"{cm[i, j]:,}", ha="center", va="center", color="white" if cm[i, j] > cm.max() / 2 else "black")
    ax.set_xticks([0, 1]); ax.set_yticks([0, 1]); ax.set_xticklabels(["Benign", "Bot"]); ax.set_yticklabels(["Benign", "Bot"])
    ax.set_xlabel("Predicted"); ax.set_ylabel("Actual"); ax.set_title(f"Confusion matrix: {best}")
    fig.tight_layout(); fig.savefig(OUT / "fig_mc_confusion_best.png"); plt.close(fig)

    for key, fname, xl, yl, title in [("roc", "fig_mc_roc.png", "False positive rate", "True positive rate", "ROC curves (test set)"),
                                      ("pr", "fig_mc_pr.png", "Recall", "Precision", "Precision-recall curves (test set)")]:
        fig, ax = plt.subplots(figsize=(7, 5.2))
        for name in order:
            if name in store:
                a, b = store[name][key]
                ax.plot(a, b, lw=1.6 if name in DETECTORS else 1.2, ls="--" if name in DETECTORS else "-", label=name)
        if key == "roc": ax.plot([0, 1], [0, 1], color="gray", lw=.8, ls=":")
        ax.set_xlabel(xl); ax.set_ylabel(yl); ax.set_title(title); ax.legend(fontsize=7, loc="lower right" if key == "roc" else "lower left"); ax.grid(alpha=.3)
        fig.tight_layout(); fig.savefig(OUT / fname); plt.close(fig)

    fig, ax = plt.subplots(figsize=(10, 4.6))
    ax.bar(x - 0.2, res["train_f1"], 0.4, label="Training F1", color="#7aa6d1"); ax.bar(x + 0.2, res["f1"], 0.4, label="Test F1", color="#1f4e79")
    ax.set_xticks(x); ax.set_xticklabels(order, rotation=35, ha="right"); ax.set_ylim(0, 1.05)
    ax.set_title("Training vs test F1: a large gap suggests overfitting"); ax.legend(); ax.grid(axis="y", alpha=.3)
    fig.tight_layout(); fig.savefig(OUT / "fig_mc_train_test.png"); plt.close(fig)

    fig, ax = plt.subplots(figsize=(8, 4.4))
    ax.barh(order[::-1], res["fit_seconds"][::-1]); ax.set_xscale("log"); ax.set_xlabel("Training time (seconds, log scale)")
    ax.set_title("Training cost"); ax.grid(axis="x", alpha=.3); fig.tight_layout(); fig.savefig(OUT / "fig_mc_time.png"); plt.close(fig)

    # ---------------- JSON for the website ----------------
    def clean(v):
        if isinstance(v, (np.floating, float)):
            v = float(v); return None if (np.isnan(v) or np.isinf(v)) else v
        if isinstance(v, (np.integer,)): return int(v)
        return v
    payload = {
        "created": datetime.now().isoformat(timespec="seconds"), "seed": SEED, "dataset": "CIC-IDS2017 Botnet-Friday (Kaggle dhoogla/cicids2017, cleaned Parquet)",
        "rows": int(len(df)), "bot_rows": int(y.sum()), "features": len(cols), "features_used_supervised": len(prep["kept_columns"]),
        "block_size": BLOCK, "test_fraction": TEST_FRACTION, "train_rows": int(tr.sum()), "test_rows": int(te.sum()),
        "train_bot": int(ytr.sum()), "test_bot": int(yte.sum()), "bootstrap_resamples": BOOT, "best_model": best,
        "versions": {"python": platform.python_version(), "scikit-learn": sklearn.__version__, "numpy": np.__version__, "pandas": pd.__version__},
        "models": [{k: clean(v) for k, v in rec.items()} for rec in res.to_dict(orient="records")],
    }
    (OUT / "model_comparison.json").write_text(json.dumps(payload, indent=1, allow_nan=False), encoding="utf-8")
    (PUBLIC / "model_comparison.json").write_text(json.dumps(payload, allow_nan=False), encoding="utf-8")
    import shutil
    for f in ["fig_mc_metrics.png", "fig_mc_confusion_best.png", "fig_mc_roc.png", "fig_mc_pr.png", "fig_mc_train_test.png", "fig_mc_time.png"]:
        shutil.copyfile(OUT / f, PUBLIC / f)
    log(f"\nSaved results and 6 figures to {OUT} and copied the website files to {PUBLIC}\nDONE")


if __name__ == "__main__":
    main()
