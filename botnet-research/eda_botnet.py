"""
Lab 1 - Botnet Traffic Analysis: exploratory data analysis on REAL CIC-IDS2017 flow data.

Inputs  (Parquet, from Kaggle dataset dhoogla/cicids2017):
    ../kaggle-analysis/data/Benign-Monday-no-metadata.parquet
    ../kaggle-analysis/data/Botnet-Friday-no-metadata.parquet
Outputs (all in ./outputs):
    eda_log.txt, data_quality.csv, class_distribution.csv, top_features_benign_vs_bot.csv,
    high_correlation_pairs.csv, fig_class_distribution.png, fig_feature_distributions.png,
    fig_correlation_heatmap.png

This script only READS the dataset. Every number it prints comes from the data files.
"""
from pathlib import Path
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT.parent / "kaggle-analysis" / "data"
OUT_DIR = ROOT / "outputs"
OUT_DIR.mkdir(exist_ok=True)

MONDAY = DATA_DIR / "Benign-Monday-no-metadata.parquet"
FRIDAY = DATA_DIR / "Botnet-Friday-no-metadata.parquet"
LABEL = "Label"
TOP_N = 8
CORR_N = 20

lines = []
def log(text=""):
    print(text)
    lines.append(str(text))

def section(title):
    log("")
    log("=" * 70)
    log(title)
    log("=" * 70)

for p in (MONDAY, FRIDAY):
    if not p.exists():
        raise SystemExit(f"Missing file: {p}")

section("1. LOAD")
monday = pd.read_parquet(MONDAY)
friday = pd.read_parquet(FRIDAY)
for name, df in (("Benign-Monday", monday), ("Botnet-Friday", friday)):
    log(f"{name}: {df.shape[0]:,} rows x {df.shape[1]} columns")
features = [c for c in friday.columns if c != LABEL]
log(f"Feature columns (excluding {LABEL}): {len(features)}")
if list(monday.columns) != list(friday.columns):
    log("WARNING: column names/order differ between the two files")
else:
    log("Column names and order are identical in both files")

section("2. CLASS DISTRIBUTION")
class_rows = []
for name, df in (("Benign-Monday", monday), ("Botnet-Friday", friday)):
    counts = df[LABEL].astype(str).str.strip().value_counts()
    for label, n in counts.items():
        pct = 100.0 * n / len(df)
        class_rows.append({"file": name, "label": label, "records": int(n), "percent_of_file": round(pct, 4)})
        log(f"{name:15s} {label:8s} {n:>9,}  ({pct:.3f}%)")
pd.DataFrame(class_rows).to_csv(OUT_DIR / "class_distribution.csv", index=False)

section("3. DATA QUALITY (missing, infinite, duplicates, constant features)")
quality_rows = []
for name, df in (("Benign-Monday", monday), ("Botnet-Friday", friday)):
    X = df[features]
    n_missing = int(X.isna().sum().sum())
    cols_missing = int((X.isna().sum() > 0).sum())
    numeric = X.select_dtypes(include=[np.number])
    n_inf = int(np.isinf(numeric.to_numpy(dtype="float64")).sum())
    n_dup_features = int(X.duplicated().sum())
    n_dup_full = int(df.duplicated().sum())
    n_const = int((X.nunique(dropna=True) <= 1).sum())
    n_nonnum = X.shape[1] - numeric.shape[1]
    quality_rows.append({
        "file": name, "rows": len(df), "feature_columns": len(features),
        "non_numeric_feature_columns": n_nonnum,
        "missing_values": n_missing, "columns_with_missing": cols_missing,
        "infinite_values": n_inf,
        "duplicate_rows_features_only": n_dup_features,
        "duplicate_rows_including_label": n_dup_full,
        "constant_feature_columns": n_const,
    })
    log(f"{name}: missing={n_missing:,} (in {cols_missing} cols)  infinite={n_inf:,}  "
        f"duplicates(features)={n_dup_features:,}  duplicates(with label)={n_dup_full:,}  "
        f"constant cols={n_const}  non-numeric cols={n_nonnum}")
pd.DataFrame(quality_rows).to_csv(OUT_DIR / "data_quality.csv", index=False)

# Friday contains both classes, so Benign-vs-Bot comparisons use it.
fr = friday.copy()
fr[LABEL] = fr[LABEL].astype(str).str.strip()
is_bot = fr[LABEL] == "Bot"
n_bot, n_ben = int(is_bot.sum()), int((~is_bot).sum())
if n_bot == 0 or n_ben == 0:
    raise SystemExit("Friday file does not contain both Benign and Bot rows.")

section("4. BENIGN vs BOT FEATURE COMPARISON (Botnet-Friday file)")
log(f"Benign flows: {n_ben:,}   Bot flows: {n_bot:,}")
fr_feat = fr[features].replace([np.inf, -np.inf], np.nan)
rows = []
for c in features:
    s = fr_feat[c]
    r = s.rank(method="average")           # NaN stay NaN and are ignored
    valid = s.notna()
    nb = int((is_bot & valid).sum()); nn = int((~is_bot & valid).sum())
    if nb == 0 or nn == 0 or s[valid].nunique() <= 1:
        auc = np.nan
    else:
        u = r[is_bot & valid].sum() - nb * (nb + 1) / 2.0
        auc = u / (nb * nn)               # P(bot value > benign value), rank-based
    rows.append({
        "feature": c,
        "benign_median": s[~is_bot].median(), "bot_median": s[is_bot].median(),
        "benign_mean": s[~is_bot].mean(), "bot_mean": s[is_bot].mean(),
        "rank_auc_bot_gt_benign": auc,
        "separation": abs(auc - 0.5) * 2 if pd.notna(auc) else np.nan,
    })
comp = pd.DataFrame(rows).sort_values("separation", ascending=False)
comp.to_csv(OUT_DIR / "top_features_benign_vs_bot.csv", index=False)
top = comp.head(TOP_N)
log(f"Top {TOP_N} features by separation (0 = identical, 1 = perfectly separated):")
for _, r in top.iterrows():
    log(f"  {r['feature']:32s} sep={r['separation']:.3f}  benign median={r['benign_median']:.4g}  bot median={r['bot_median']:.4g}")

section("5. FIGURES")
# 5a class distribution
fig, axes = plt.subplots(1, 2, figsize=(11, 4))
mon_counts = monday[LABEL].astype(str).str.strip().value_counts()
axes[0].bar(mon_counts.index, mon_counts.values, color="#4c78a8")
axes[0].set_title("Benign-Monday: class distribution")
axes[1].bar(["Benign", "Bot"], [n_ben, n_bot], color=["#4c78a8", "#e45756"])
axes[1].set_yscale("log")
axes[1].set_title("Botnet-Friday: class distribution (log scale)")
for ax in axes:
    ax.set_ylabel("flow records")
for i, v in enumerate([n_ben, n_bot]):
    axes[1].text(i, v, f"{v:,}", ha="center", va="bottom")
for i, v in enumerate(mon_counts.values):
    axes[0].text(i, v, f"{v:,}", ha="center", va="bottom")
plt.tight_layout(); plt.savefig(OUT_DIR / "fig_class_distribution.png", dpi=150); plt.close()
log("saved fig_class_distribution.png")

# 5b feature distributions
fig, axes = plt.subplots(2, 4, figsize=(16, 7))
for ax, feat in zip(axes.ravel(), top["feature"]):
    s = fr_feat[feat].clip(lower=0)
    ax.hist(np.log1p(s[~is_bot].dropna()), bins=50, alpha=0.6, density=True, label="Benign", color="#4c78a8")
    ax.hist(np.log1p(s[is_bot].dropna()), bins=50, alpha=0.6, density=True, label="Bot", color="#e45756")
    ax.set_title(feat, fontsize=9)
    ax.set_xlabel("log(1 + value), negatives clipped to 0")
axes.ravel()[0].legend()
plt.suptitle("CIC-IDS2017 Botnet-Friday: top separating features, Benign vs Bot", y=1.0)
plt.tight_layout(); plt.savefig(OUT_DIR / "fig_feature_distributions.png", dpi=150); plt.close()
log("saved fig_feature_distributions.png")

# 5c correlation
section("6. CORRELATION ANALYSIS (Botnet-Friday, all flows)")
corr_all = fr_feat.corr(numeric_only=True)
pairs = []
cols = list(corr_all.columns)
arr = corr_all.to_numpy()
for i in range(len(cols)):
    for j in range(i + 1, len(cols)):
        v = arr[i, j]
        if pd.notna(v) and abs(v) >= 0.95:
            pairs.append({"feature_a": cols[i], "feature_b": cols[j], "correlation": round(float(v), 4)})
pairs_df = pd.DataFrame(pairs).sort_values("correlation", key=lambda s: -s.abs()) if pairs else pd.DataFrame(columns=["feature_a", "feature_b", "correlation"])
pairs_df.to_csv(OUT_DIR / "high_correlation_pairs.csv", index=False)
log(f"Feature pairs with |correlation| >= 0.95: {len(pairs_df):,}")
sel = list(comp.head(CORR_N)["feature"])
cm = corr_all.loc[sel, sel]
fig, ax = plt.subplots(figsize=(10, 8.5))
im = ax.imshow(cm.to_numpy(), cmap="coolwarm", vmin=-1, vmax=1)
ax.set_xticks(range(len(sel))); ax.set_yticks(range(len(sel)))
ax.set_xticklabels(sel, rotation=90, fontsize=7); ax.set_yticklabels(sel, fontsize=7)
plt.colorbar(im, ax=ax, fraction=0.046)
ax.set_title(f"Correlation of the {CORR_N} most Benign/Bot-separating features")
plt.tight_layout(); plt.savefig(OUT_DIR / "fig_correlation_heatmap.png", dpi=150); plt.close()
log("saved fig_correlation_heatmap.png")

section("DONE")
log(f"All outputs written to {OUT_DIR}")
(OUT_DIR / "eda_log.txt").write_text("\n".join(lines), encoding="utf-8")