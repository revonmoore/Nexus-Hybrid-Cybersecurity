"""
Verifies the live demo backend against the batch evaluation.
  1. For every Bot flow plus 2,000 random Friday benign flows, the single-record prediction made
     by the demo engine (saved models) must equal the prediction stored in outputs/predictions_friday.csv.
  2. Starts the real HTTP server on a spare port and calls each endpoint, including a CORS check.
Prints PASS/FAIL lines. Nothing here is hardcoded: it compares live predictions to the batch run.
"""
import json
import threading
import urllib.request
import urllib.error
import numpy as np
import pandas as pd
import botnet_common as bc
import demo_api

TEST_PORT = 5051
engine = demo_api.Engine()
pred = pd.read_csv(bc.OUT_DIR / "predictions_friday.csv")
rng = np.random.default_rng(bc.SEED)
bot_rows = pred.index[pred["y_true_bot"] == 1].to_numpy()
ben_rows = pred.index[pred["y_true_bot"] == 0].to_numpy()
rows = np.concatenate([bot_rows, rng.choice(ben_rows, size=min(2000, len(ben_rows)), replace=False)])

print(f"\n[1] Comparing demo predictions with batch predictions for {len(rows):,} Friday records ...")
flag_mismatch = {"Isolation Forest": 0, "One-Class SVM": 0}
score_mismatch = {"Isolation Forest": 0, "One-Class SVM": 0}
cols = {"Isolation Forest": ("iforest_flags_bot", "iforest_score"), "One-Class SVM": ("ocsvm_flags_bot", "ocsvm_score")}
for r in rows:
    res = engine.predict(f"friday:{int(r)}")
    for name, (fc, sc) in cols.items():
        m = res["models"][name]
        if int(m["flagged_as_botnet"]) != int(pred.loc[r, fc]):
            flag_mismatch[name] += 1
        if not np.isclose(m["anomaly_score"], pred.loc[r, sc], atol=1e-6):
            score_mismatch[name] += 1
for name in cols:
    ok = flag_mismatch[name] == 0 and score_mismatch[name] == 0
    print(f"  {'PASS' if ok else 'FAIL'}  {name}: prediction mismatches={flag_mismatch[name]}, score mismatches={score_mismatch[name]}")

print("\n[2] HTTP endpoint test (real server on port %d)" % TEST_PORT)
srv = demo_api.make_server(TEST_PORT, engine)
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{TEST_PORT}"

def get(path, origin="http://127.0.0.1:5174"):
    req = urllib.request.Request(base + path, headers={"Origin": origin})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.status, resp.headers, json.loads(resp.read())

def check(label, ok):
    print(f"  {'PASS' if ok else 'FAIL'}  {label}")

s, h, d = get("/api/health"); check("health returns ok", s == 200 and d["status"] == "ok")
check("CORS header allows the Vite site", h.get("Access-Control-Allow-Origin") == "http://127.0.0.1:5174")
s, h2, d = get("/api/health", origin="http://evil.example"); check("CORS header withheld for unknown origin", h2.get("Access-Control-Allow-Origin") is None)
for kind in ("botnet", "benign", "random"):
    s, _, rec = get(f"/api/record?kind={kind}")
    check(f"record kind={kind} ({rec['record_id']}, label {rec['true_label']})", s == 200 and len(rec["features"]) > 0)
    if kind == "botnet":
        check("botnet kind returns a Bot-labelled record", rec["true_label"] == "Bot")
    if kind == "benign":
        check("benign kind returns a Benign-labelled record", rec["true_label"] == "Benign")
s, _, rec = get("/api/record?kind=botnet")
s, _, p = get("/api/predict?record_id=" + rec["record_id"])
check("predict returns both models", s == 200 and set(p["models"]) == {"Isolation Forest", "One-Class SVM"})
req = urllib.request.Request(base + "/api/predict", data=json.dumps({"record_id": rec["record_id"]}).encode(),
                             headers={"Content-Type": "application/json"}, method="POST")
with urllib.request.urlopen(req, timeout=60) as resp:
    check("POST predict works and matches GET", json.loads(resp.read())["models"]["One-Class SVM"]["anomaly_score"] == p["models"]["One-Class SVM"]["anomaly_score"])
train_row = next(i for i in range(len(engine.monday)) if i not in engine.monday_heldout_set)  # a TRAINING-pool flow
for bad in (f"/api/predict?record_id=monday:{train_row}", "/api/predict?record_id=abc", "/api/nope"):
    try:
        get(bad); check(f"bad request rejected: {bad}", False)
    except urllib.error.HTTPError as ex:
        check(f"bad request rejected: {bad} (HTTP {ex.code})", ex.code in (400, 404))
s, _, res = get("/api/results"); check("results endpoint serves results.json", s == 200 and "results" in res)
srv.shutdown()
print("\nDone.")