"""Lists every CSV under ./data and reports rows, columns and label counts.
Reads only the Label column, so it is light on memory. Nothing is modified."""
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
OUT_FILE = ROOT / "outputs" / "dataset_file_check.txt"

lines = []
def log(text=""):
    print(text)
    lines.append(text)

files = sorted(DATA_DIR.rglob("*.csv"))
log(f"CSV files found under {DATA_DIR}: {len(files)}")
if not files:
    log("No CSV files found. Extract the Kaggle zip into the data folder and rerun.")

total_rows = 0
for f in files:
    header = pd.read_csv(f, nrows=0, encoding="latin-1")
    cols = list(header.columns)
    label_cols = [c for c in cols if c.strip().lower() == "label"]
    log("")
    log(f"FILE: {f.relative_to(DATA_DIR)}  ({f.stat().st_size / 1e6:.1f} MB)")
    log(f"  columns: {len(cols)}")
    if not label_cols:
        log("  NO Label column found. Columns: " + ", ".join(c.strip() for c in cols[:10]) + " ...")
        continue
    labels = pd.read_csv(f, usecols=[label_cols[0]], encoding="latin-1")[label_cols[0]]
    labels = labels.astype(str).str.strip()
    total_rows += len(labels)
    log(f"  rows: {len(labels):,}")
    log(f"  label column name: {label_cols[0]!r}")
    for name, count in labels.value_counts().items():
        log(f"    {name!r}: {count:,}")

log("")
log(f"TOTAL ROWS ACROSS FILES: {total_rows:,}")
OUT_FILE.parent.mkdir(exist_ok=True)
OUT_FILE.write_text("\n".join(lines), encoding="utf-8")
print(f"\nSaved to {OUT_FILE}")