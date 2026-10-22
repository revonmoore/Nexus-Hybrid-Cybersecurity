"""
Shared data + preprocessing code for the Botnet Detection research.
Used by train_two_models.py (training/evaluation) and by the live demo server.

Dataset: CIC-IDS2017 flow records, Kaggle dataset dhoogla/cicids2017 (cleaned Parquet version).
"""
from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT.parent / "kaggle-analysis" / "data"
MONDAY_FILE = DATA_DIR / "Benign-Monday-no-metadata.parquet"
FRIDAY_FILE = DATA_DIR / "Botnet-Friday-no-metadata.parquet"
MODEL_DIR = ROOT / "models"
OUT_DIR = ROOT / "outputs"
LABEL = "Label"
SEED = 42


def _load(path):
    if not Path(path).exists():
        raise SystemExit(f"Missing dataset file: {path}")
    df = pd.read_parquet(path)
    df[LABEL] = df[LABEL].astype(str).str.strip()
    return df


def load_monday():
    return _load(MONDAY_FILE)


def load_friday():
    return _load(FRIDAY_FILE)


def feature_columns(df):
    return [c for c in df.columns if c != LABEL]


def signed_log1p(a):
    """Compresses heavy-tailed flow features while keeping the sign (some features are -1)."""
    return np.sign(a) * np.log1p(np.abs(a))


def _clean(df, cols):
    return df[cols].replace([np.inf, -np.inf], np.nan).astype("float64")


def fit_preprocessor(train_df, cols):
    """Fitted on BENIGN TRAINING records only, so no test information leaks in."""
    X = _clean(train_df, cols)
    medians = X.median()
    X = X.fillna(medians)
    kept = [c for c in cols if X[c].std() > 0]          # drop features constant in training data
    scaler = StandardScaler().fit(signed_log1p(X[kept].to_numpy()))
    return {"feature_columns": list(cols), "kept_columns": kept,
            "medians": medians.to_dict(), "scaler": scaler}


def transform(df, prep):
    X = _clean(df, prep["feature_columns"])
    X = X.fillna(pd.Series(prep["medians"]))
    return prep["scaler"].transform(signed_log1p(X[prep["kept_columns"]].to_numpy()))