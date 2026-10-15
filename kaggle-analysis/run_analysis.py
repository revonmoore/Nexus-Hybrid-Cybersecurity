"""Nexus Hybrid: CIC-IDS2017 network intrusion detection analysis.

Run from project root: python kaggle-analysis/run_analysis.py
Dependencies: pandas pyarrow numpy scikit-learn matplotlib
No website or database changes. All outputs go into kaggle-analysis/results/.
"""
from __future__ import annotations

import json
import joblib
import warnings
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (ConfusionMatrixDisplay, accuracy_score, classification_report,
                             confusion_matrix, f1_score, precision_score, recall_score,
                             roc_auc_score)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parent
DATA = ROOT / 'data'
RESULTS = ROOT / 'results'
SEED = 42
MAX_PER_CLASS_PER_FILE = 6000  # Bound RAM and training time; retains rare categories.
MAX_TOTAL_PER_CLASS = 35000


def save_plot(name: str):
    plt.tight_layout()
    plt.savefig(RESULTS / name, dpi=160, bbox_inches='tight')
    plt.close()


def main():
    RESULTS.mkdir(parents=True, exist_ok=True)
    files = sorted(DATA.glob('*.parquet'))
    if not files:
        raise SystemExit(f'No .parquet files found in {DATA}. Extract the eight files first.')
    print(f'Found {len(files)} Parquet files.')

    samples = []
    source_rows = []
    full_labels = []
    for path in files:
        print(f'Reading {path.name}...', flush=True)
        frame = pd.read_parquet(path)
        frame.columns = frame.columns.str.strip()
        if 'Label' not in frame.columns:
            raise ValueError(f'{path.name}: no Label column')
        frame['Label'] = frame['Label'].astype('string').str.strip()
        source_rows.append({'file': path.name, 'records': len(frame), 'columns': len(frame.columns)})
        counts = frame['Label'].fillna('MISSING').value_counts()
        for label, count in counts.items():
            full_labels.append({'file': path.name, 'label': str(label), 'count': int(count)})
        # Stratified within each source file. Do not train on all 2.3M records.
        groups = []
        for _, group in frame.groupby('Label', dropna=False):
            n = min(len(group), MAX_PER_CLASS_PER_FILE)
            groups.append(group.sample(n=n, random_state=SEED))
        samples.append(pd.concat(groups, ignore_index=True))
        del frame

    pd.DataFrame(source_rows).to_csv(RESULTS / 'dataset_files.csv', index=False)
    pd.DataFrame(full_labels).to_csv(RESULTS / 'full_class_distribution.csv', index=False)
    df = pd.concat(samples, ignore_index=True)
    del samples
    print(f'Raw sampled records: {len(df):,}')

    # Report data quality before changes.
    missing = df.isna().sum().sort_values(ascending=False)
    missing.rename('missing_count').to_csv(RESULTS / 'missing_values_before_cleaning.csv')
    duplicate_count = int(df.duplicated().sum())
    df = df.drop_duplicates().copy()
    df = df.dropna(subset=['Label'])
    df = df[df['Label'].str.len() > 0].copy()

    # Binary target: Benign = 0; all attack labels = 1.
    df['target'] = (df['Label'].str.casefold() != 'benign').astype(int)
    # Cap each target class, to avoid overwhelming the smaller class.
    parts = []
    for _, group in df.groupby('target'):
        parts.append(group.sample(n=min(len(group), MAX_TOTAL_PER_CLASS), random_state=SEED))
    df = pd.concat(parts, ignore_index=True).sample(frac=1, random_state=SEED).reset_index(drop=True)

    # Keep numeric flow features; Label/target must never be used as features.
    X = df.drop(columns=['Label', 'target']).select_dtypes(include='number').copy()
    X = X.replace([np.inf, -np.inf], np.nan)
    # Drop unusable all-null and constant columns using training data only (below).
    y = df['target'].astype(int)
    if y.nunique() != 2:
        raise ValueError('Need both benign and attack records to train binary models.')
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.25, stratify=y, random_state=SEED)
    usable = [c for c in X_train if X_train[c].notna().any() and X_train[c].nunique(dropna=True) > 1]
    X_train, X_test = X_train[usable], X_test[usable]
    if not usable:
        raise ValueError('No usable numeric features found.')

    # EDA: complete source labels, selected binary class distribution and feature correlation.
    all_counts = pd.DataFrame(full_labels).groupby('label')['count'].sum().sort_values(ascending=False)
    plt.figure(figsize=(10, 6))
    all_counts.sort_values().plot(kind='barh')
    plt.title('Original dataset: network traffic labels')
    plt.xlabel('Number of records')
    save_plot('class_distribution.png')

    top = X_train.var(numeric_only=True).sort_values(ascending=False).head(12).index.tolist()
    corr = X_train[top].corr() if top else pd.DataFrame()
    if not corr.empty:
        plt.figure(figsize=(10, 8))
        plt.imshow(corr, vmin=-1, vmax=1, cmap='coolwarm')
        plt.xticks(range(len(top)), top, rotation=90, fontsize=8)
        plt.yticks(range(len(top)), top, fontsize=8)
        plt.colorbar(label='Pearson correlation')
        plt.title('Feature correlation (training data)')
        save_plot('feature_correlations.png')
        corr.to_csv(RESULTS / 'feature_correlations.csv')

    summary = {
        'source_files': len(files),
        'source_records': int(sum(row['records'] for row in source_rows)),
        'source_columns': source_rows[0]['columns'],
        'sample_duplicates_removed': duplicate_count,
        'sample_after_cleaning_and_capping': len(df),
        'training_records': len(X_train),
        'testing_records': len(X_test),
        'numeric_features_used': len(usable),
        'class_counts_in_sample': {'benign': int((y == 0).sum()), 'attack': int((y == 1).sum())},
        'limitations': ['Dataset is historical; this is not live attack detection.',
                        'Sampling is class-aware and not representative of real-world attack prevalence.',
                        'Random train/test split may overestimate performance for related network flows.',
                        'Very rare attack labels cannot be evaluated reliably on their own.']
    }
    (RESULTS / 'dataset_summary.json').write_text(json.dumps(summary, indent=2), encoding='utf-8')
    print('Summary:', json.dumps(summary, indent=2))

    models = {
        'Logistic Regression': Pipeline([
            ('imputer', SimpleImputer(strategy='median')),
            ('scaler', StandardScaler()),
            ('model', LogisticRegression(max_iter=500, class_weight='balanced', random_state=SEED))
        ]),
        'Random Forest': Pipeline([
            ('imputer', SimpleImputer(strategy='median')),
            ('model', RandomForestClassifier(n_estimators=100, max_depth=18, min_samples_leaf=2,
                                             class_weight='balanced_subsample', n_jobs=-1, random_state=SEED))
        ])
    }
    # Preserve real held-out rows for a reproducible, interactive local demonstration.
    # These records are never used to fit either model.
    demo_idx = np.random.default_rng(SEED).choice(len(X_test), size=min(240, len(X_test)), replace=False)
    demo_rows = X_test.iloc[demo_idx].reset_index(drop=True)
    demo_labels = y_test.iloc[demo_idx].reset_index(drop=True)
    demo_dir = ROOT / 'demo_artifacts'
    demo_dir.mkdir(parents=True, exist_ok=True)
    demo_rows.to_pickle(demo_dir / 'held_out_features.pkl')
    sample_meta = [{'id': int(i), 'actual': 'Attack' if int(label) else 'Benign'}
                   for i, label in enumerate(demo_labels)]
    (demo_dir / 'sample_labels.json').write_text(json.dumps(sample_meta, indent=2), encoding='utf-8')
    metrics = []
    for name, pipeline in models.items():
        print(f'Training {name}...', flush=True)
        with warnings.catch_warnings():
            warnings.simplefilter('ignore', category=RuntimeWarning)
            pipeline.fit(X_train, y_train)
        # Save the complete preprocessing+classifier pipeline, not just the estimator.
        joblib.dump(pipeline, demo_dir / (name.lower().replace(' ', '_') + '.joblib'))
        pred = pipeline.predict(X_test)
        score = pipeline.predict_proba(X_test)[:, 1]
        tn, fp, fn, tp = confusion_matrix(y_test, pred, labels=[0, 1]).ravel()
        row = {
            'model': name,
            'accuracy': accuracy_score(y_test, pred),
            'precision': precision_score(y_test, pred, zero_division=0),
            'recall': recall_score(y_test, pred, zero_division=0),
            'f1': f1_score(y_test, pred, zero_division=0),
            'roc_auc': roc_auc_score(y_test, score),
            'false_positives': int(fp), 'false_negatives': int(fn),
            'true_positives': int(tp), 'true_negatives': int(tn),
            'false_positive_rate': float(fp / (fp + tn)) if fp + tn else None,
            'false_negative_rate': float(fn / (fn + tp)) if fn + tp else None,
        }
        metrics.append(row)
        tag = name.lower().replace(' ', '_')
        (RESULTS / f'{tag}_report.txt').write_text(
            classification_report(y_test, pred, target_names=['Benign', 'Attack'], zero_division=0),
            encoding='utf-8')
        ConfusionMatrixDisplay.from_predictions(y_test, pred, display_labels=['Benign', 'Attack'], cmap='Blues')
        plt.title(f'{name}: confusion matrix')
        save_plot(f'{tag}_confusion_matrix.png')
        if name == 'Random Forest':
            importance = pd.Series(pipeline.named_steps['model'].feature_importances_, index=usable)
            importance.sort_values(ascending=False).to_csv(RESULTS / 'random_forest_feature_importance.csv', header=['importance'])
            plt.figure(figsize=(9, 6))
            importance.nlargest(12).sort_values().plot(kind='barh')
            plt.xlabel('Importance')
            plt.title('Random Forest: top features')
            save_plot('random_forest_feature_importance.png')
        print(f"{name}: accuracy={row['accuracy']:.3f}, precision={row['precision']:.3f}, "
              f"recall={row['recall']:.3f}, F1={row['f1']:.3f}, FP={fp}, FN={fn}")

    pd.DataFrame(metrics).to_csv(RESULTS / 'model_comparison.csv', index=False)
    print(f'\nDone! Results saved in: {RESULTS}')
    print('IMPORTANT: This analysis is offline and does not modify the Nexus website or MySQL.')


if __name__ == '__main__':
    main()
