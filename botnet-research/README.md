# Botnet Detection Using Machine Learning: Isolation Forest vs One-Class SVM

Part of the Nexus Hybrid cybersecurity project (Kaggle Botnet Detection research and Lab Assignment 3).
Both models are trained only on benign network flows and evaluated on labeled benign and botnet flows.

## Dataset (real data, not synthetic)
- Kaggle: "CIC-IDS2017" (dhoogla/cicids2017), cleaned Parquet version of the CIC-IDS2017 flows
  https://www.kaggle.com/datasets/dhoogla/cicids2017
- Original dataset: Canadian Institute for Cybersecurity, https://www.unb.ca/cic/datasets/ids-2017.html
- Two files are used: `Benign-Monday-no-metadata.parquet` (458,831 benign flows) and
  `Botnet-Friday-no-metadata.parquet` (174,601 benign + 1,437 Bot flows).
- Place the Kaggle files in `..\kaggle-analysis\data\` (relative to this folder).
- These are flow records (CICFlowMeter), not packet captures.

## Setup (Windows, PowerShell)
```powershell
cd botnet-research
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```
Tested with Python 3.14.7.

## Run order
```powershell
python check_parquet_files.py   # confirms the Parquet files load; prints row and label counts
python eda_botnet.py            # Lab 1: data quality, class balance, features, correlations, figures
python train_two_models.py      # Lab 2: trains and evaluates both models; saves models, results, figures
python verify_demo.py           # checks live predictions match the batch results (all lines should say PASS)
python demo_api.py              # starts the live demo backend on http://127.0.0.1:5050
```
Then, in a second terminal at the project root: `npm run dev` and open
`http://127.0.0.1:5174/kaggle-analysis.html`.

## Method
- Training: benign Monday flows only. 80/20 split (seed 42): 367,065 for training, 91,766 held out.
- Isolation Forest trains on all 367,065 flows. One-Class SVM trains on a random sample of 20,000
  (too slow on the full set).
- Preprocessing fitted on training data only: clean infinite and missing values, drop features that are
  constant in training (77 to 67), signed log transform, standardization.
- Settings: Isolation Forest 200 trees, max_samples 256, contamination 0.01. One-Class SVM RBF kernel,
  gamma "scale", nu 0.01. These flag about 1% of benign training flows and were not tuned on botnet labels.
- Test data: the Friday file (a different day) plus held-out Monday benign flows.

## Results (measured; full details in outputs/results.json and outputs/train_log.txt)
Friday test set, all 176,038 flows:

| Model | Botnet caught | Missed | False alarms | Precision | Recall | F1 | Accuracy | ROC-AUC |
|---|---|---|---|---|---|---|---|---|
| Isolation Forest | 0 | 1,437 | 1,805 | 0.0% | 0.0% | 0.0% | 98.16% | 0.800 |
| One-Class SVM | 43 | 1,394 | 2,302 | 1.83% | 2.99% | 2.27% | 97.90% | 0.376 |

Calling every flow benign would score 99.18% accuracy, so accuracy is misleading here.
Held-out Monday benign: Isolation Forest flagged 914 of 91,766 (0.996%), One-Class SVM 1,162 (1.266%).

## Files
- `botnet_common.py` shared loading and preprocessing
- `check_parquet_files.py`, `eda_botnet.py`, `train_two_models.py`, `verify_demo.py`, `demo_api.py`
- `models/` saved trained models and preprocessor (created by training)
- `outputs/` results.json, results_table.csv, predictions_friday.csv, logs, figures (created by the scripts)
- `check_dataset_files.py` is from an earlier CSV-based plan and is not used

## Limitations
Single botnet (ARES) in one lab network; cleaned dataset version; training and test on different days;
one operating point; one-class models judge each flow alone; One-Class SVM trained on a sample.

## Reproducibility and integrity
Fixed random seed 42. All numbers come from running the scripts above on the Kaggle data. The earlier
Lab 3 demonstration that used simulated packets is not used anywhere in these results.

## Third-party software
Python, pandas, NumPy, PyArrow, scikit-learn, SciPy, joblib, matplotlib (versions in requirements.txt).