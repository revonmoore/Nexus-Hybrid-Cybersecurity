# Nexus Hybrid — Kaggle Intrusion Detection Analysis

Place `run_analysis.py` inside `Nexus-Hybrid-Project/kaggle-analysis/` and leave the eight `.parquet` files in `kaggle-analysis/data/`.

From the **Nexus-Hybrid-Project** folder in VS Code Terminal 2:

```powershell
python -m pip install pandas pyarrow numpy scikit-learn matplotlib
python .\kaggle-analysis\run_analysis.py
```

The script saves results in `kaggle-analysis/results/`: dataset metadata, class distributions, missing values, feature correlations, comparison of two models, classification reports, confusion matrices, and Random Forest feature importance. It does **not** change the website, Express server, or MySQL database.

**Research question:** Can machine learning distinguish benign from malicious network traffic in CIC-IDS2017 flow features?

**Methods:** Logistic Regression (scaled numeric features) and Random Forest (numeric features). Both use median imputation, stratified train/test split, and class-aware sampling. The sample is not a representative estimate of real-world traffic prevalence. Rare categories are included in the dataset exploration, but this binary classifier does not reliably distinguish individual attack types. A random row split may overestimate real-world generalization due to correlated flows. False positives can waste analyst time; false negatives can allow attacks to go undetected.

**Dataset citation:** Cite the *exact Kaggle page* from which you downloaded the dataset, including the author and URL, and the original CIC-IDS2017 dataset creators. Do not substitute a guessed URL.

**Security note:** This is an offline dataset analysis, not a verified real-time intrusion detection engine. No attacks are launched.
