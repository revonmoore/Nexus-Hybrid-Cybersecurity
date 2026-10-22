"""Inspects the Parquet files in ../kaggle-analysis/data.
Reports rows, columns, label counts. Reads only the Label column. Changes nothing."""
from pathlib import Path
import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT.parent / "kaggle-analysis" / "data"
OUT_FILE = ROOT / "outputs" / "parquet_file_check.txt"

lines = []
def log(text=""):
    print(text)
    lines.append(text)

files = sorted(DATA_DIR.rglob("*.parquet"))
log(f"Parquet files found under {DATA_DIR}: {len(files)}")

total_rows = 0
for f in files:
    pf = pq.ParquetFile(f)
    names = pf.schema_arrow.names
    label_cols = [c for c in names if c.strip().lower() == "label"]
    rows = pf.metadata.num_rows
    total_rows += rows
    log("")
    log(f"FILE: {f.name}  ({f.stat().st_size / 1e6:.1f} MB)")
    log(f"  rows: {rows:,}   columns: {len(names)}")
    if not label_cols:
        log("  NO Label column. First columns: " + ", ".join(names[:10]))
        continue
    col = pf.read(columns=[label_cols[0]]).column(0).to_pandas().astype(str).str.strip()
    log(f"  label column name: {label_cols[0]!r}")
    for name, count in col.value_counts().items():
        log(f"    {name!r}: {count:,}")

log("")
log(f"TOTAL ROWS ACROSS FILES: {total_rows:,}")
OUT_FILE.parent.mkdir(exist_ok=True)
OUT_FILE.write_text("\n".join(lines), encoding="utf-8")
print(f"\nSaved to {OUT_FILE}")