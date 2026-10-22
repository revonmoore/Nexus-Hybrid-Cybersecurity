# Botnet Detection with Isolation Forest and One-Class SVM

Assignment 6 submission: Revon Moore, Kean University, Fall 2026.
Research question: can feature selection and a threshold chosen on validation data improve botnet detection
over two baseline anomaly detectors that are trained only on benign network flows?

## What is in this ZIP
```
README.md                     this file
report/                       the written report (PDF and/or Word), if included
botnet-research/              all code, saved models and measured results
kaggle-analysis/data/         put the Kaggle Parquet files here (not included, see below)
website/                      the research page with the live demo, and the XSS Security Lab
```

## Dataset (not included)
CIC-IDS2017 network-flow records, cleaned Parquet version on Kaggle:
https://www.kaggle.com/datasets/dhoogla/cicids2017
Original dataset: https://www.unb.ca/cic/datasets/ids-2017.html

Download the dataset and place the eight `*-no-metadata.parquet` files in `kaggle-analysis/data/`.
Two files are used: `Benign-Monday-no-metadata.parquet` (458,831 benign flows) and
`Botnet-Friday-no-metadata.parquet` (174,601 benign and 1,437 Bot flows). These are flow records produced by
CICFlowMeter, not packet captures.

## Setup (Windows PowerShell)
Tested with Python 3.14.7 on Windows 11. Other Python versions were not tested.
```
cd botnet-research
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## Reproduce the experiments
Run these from the `botnet-research` folder, in this order:
```
python check_parquet_files.py       # confirms the Parquet files load; prints row and label counts
python eda_botnet.py                # Lab 1: data quality, class balance, feature comparison, correlation, figures
python train_two_models.py          # baseline: trains both models, evaluates them, saves models and results
python improvement_experiment.py    # improvement study: split, feature selection, thresholds, bootstrap, figures
python verify_demo.py               # checks that live predictions equal the batch results (every line should say PASS)
```
Results are written to `outputs/` (`results.json`, `improvement_results.json`, tables, logs, figures). Trained
models are saved in `models/`. The saved `.joblib` files were produced with scikit-learn 1.9.1; retrain with
`train_two_models.py` if you use a different version. All random choices use seed 42.

## Method in brief
- Both models are trained on benign Monday flows only (80% of Monday, seed 42: 367,065 flows; One-Class SVM uses a
  random sample of 20,000). Preprocessing (dropping 10 training-constant features, signed log transform,
  standardization) is fitted on training data only.
- Isolation Forest: 200 trees, max_samples 256, contamination 0.01. One-Class SVM: RBF kernel, gamma "scale", nu 0.01.
- Baseline test: all 176,038 Friday flows.
- Improvement study: Friday is split into a validation part (88,038 flows, 719 botnet) and a test part (88,000 flows,
  718 botnet) in blocks of 2,000 consecutive flows. Features are selected from training data only (67 reduced to 37),
  thresholds are chosen on the validation part only, and the test part is used for the reported numbers.
  A paired bootstrap (1,000 resamples) gives a 95% interval for each change.

## Measured results (from `outputs/`)
Baseline on all Friday flows (176,038; 1,437 botnet):

| Model | Botnet caught | Missed | False alarms | Precision | Recall | F1 | ROC-AUC |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Isolation Forest | 0 | 1,437 | 1,805 | 0.0% | 0.0% | 0.0% | 0.800 |
| One-Class SVM | 43 | 1,394 | 2,302 | 1.83% | 2.99% | 2.27% | 0.376 |

Improvement study on the Friday test part (88,000 flows; 718 botnet):

| Configuration | Features | Precision | Recall | F1 | False alarms |
| --- | --- | --- | --- | --- | --- |
| Isolation Forest, baseline | 67 | 0.0% | 0.0% | 0.0% | 858 |
| Isolation Forest, improved | 37 | 10.8% | 41.9% | 17.2% | 2,477 |
| One-Class SVM, baseline | 67 | 2.3% | 3.9% | 2.9% | 1,195 |
| One-Class SVM, improved | 37 | 3.1% | 2.6% | 2.9% | 595 |

Isolation Forest's F1 change is +17.3 points (95% interval +15.6 to +18.9). One-Class SVM's change is -0.02 points
(interval -0.78 to +0.72), which is not distinguishable from zero. See the report for all metrics, the ablation and
the limitations.

## Live demonstration (optional)
Two terminals, both started in this folder structure:
```
cd botnet-research
.\.venv\Scripts\Activate.ps1
python demo_api.py                                   # terminal 1: loads the saved models, serves port 5050

cd website
python -m http.server 5174 --bind 127.0.0.1          # terminal 2: serves the pages
```
Open http://127.0.0.1:5174/kaggle-analysis.html. The page loads the measured results and runs both saved models on
real held-out flows. It needs the Parquet files, the saved models and the `outputs/` folder.

## XSS Security Lab
`website/xss-lab.html` is a self-contained page (open it at http://127.0.0.1:5174/xss-lab.html with the server above).
It shows the same user input rendered unsafely, behind a naive blocklist, and securely, and runs a security test over
eight examples. It runs entirely in the browser; the unsafe renderings are confined to sandboxed frames with fake data.
It is separate from the botnet research.

## Limitations
Flow records only (no packet captures); one botnet (ARES) in one lab network; cleaned dataset version; training and
test traffic from different days; one operating point; each configuration trained once; One-Class SVM trained on a
sample; only the two models were tested. Threshold tuning uses labeled validation flows, so the improved models are
not label-free.

## Third-party software
Python, scikit-learn, pandas, NumPy, PyArrow, SciPy, joblib, matplotlib. Exact versions are in `requirements.txt`.