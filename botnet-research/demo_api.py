"""
Live demo backend for the Botnet Detection research (Nexus Hybrid).

Loads the SAVED trained models (models/*.joblib) and serves REAL held-out test records
from the CIC-IDS2017 Parquet files. Every prediction is computed at request time by
calling the saved Isolation Forest and One-Class SVM. Nothing is hardcoded or simulated.

Only test records are ever served: all Friday flows, and the Monday benign flows that were
held out of training (models/monday_heldout_indices.npy). Training flows are never served.

Run:   python demo_api.py            (listens on http://127.0.0.1:5050)

Endpoints (JSON):
  GET  /api/health
  GET  /api/record?kind=botnet|benign|random
  GET  /api/predict?record_id=friday:123        (also POST with {"record_id": "friday:123"})
  GET  /api/results                             (contents of outputs/results.json)
  GET  /api/eda                                 (exploration results from outputs/*.csv)
  GET  /api/figure?name=confusion_matrices      (PNG figures saved in outputs/)
"""
import json
import math
import random
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

import joblib
import numpy as np
import pandas as pd

import botnet_common as bc

HOST = "127.0.0.1"
PORT = 5050
ALLOWED_ORIGINS = {"http://127.0.0.1:5174", "http://localhost:5174",
                   "http://127.0.0.1:3001", "http://localhost:3001"}
N_DISPLAY_FEATURES = 8
MODEL_FILES = {"Isolation Forest": "isolation_forest.joblib", "One-Class SVM": "one_class_svm.joblib"}
FIGURES = {"class_distribution": "fig_class_distribution.png",
           "feature_distributions": "fig_feature_distributions.png",
           "correlation_heatmap": "fig_correlation_heatmap.png",
           "confusion_matrices": "fig_confusion_matrices.png",
           "metrics_comparison": "fig_metrics_comparison.png",
           "roc_curves": "fig_roc_curves.png",
           "improvement_metrics": "fig_improvement_metrics.png",
           "improvement_pr_curves": "fig_improvement_pr_curves.png",
           "improvement_threshold": "fig_improvement_threshold.png",
           "improvement_cost": "fig_improvement_cost.png"}


def _num(v):
    v = float(v)
    return None if (math.isnan(v) or math.isinf(v)) else v


class Engine:
    def __init__(self):
        needed = [bc.MODEL_DIR / "preprocessor.joblib", bc.MODEL_DIR / "monday_heldout_indices.npy"]
        needed += [bc.MODEL_DIR / f for f in MODEL_FILES.values()]
        missing = [str(p) for p in needed if not p.exists()]
        if missing:
            raise SystemExit("Trained model files are missing. Run train_two_models.py first.\n  " + "\n  ".join(missing))
        print("Loading trained models and test data ...", flush=True)
        self.prep = joblib.load(bc.MODEL_DIR / "preprocessor.joblib")
        self.models = {name: joblib.load(bc.MODEL_DIR / f) for name, f in MODEL_FILES.items()}
        self.friday = bc.load_friday()
        self.monday = bc.load_monday()
        self.monday_heldout = np.load(bc.MODEL_DIR / "monday_heldout_indices.npy")
        self.monday_heldout_set = set(int(i) for i in self.monday_heldout)
        fl = self.friday[bc.LABEL].to_numpy()
        self.fri_bot = np.where(fl == "Bot")[0]
        self.fri_benign = np.where(fl != "Bot")[0]
        self.n_pool = len(self.friday) + len(self.monday_heldout)
        self.display = self._display_features()
        print(f"Ready: {len(self.friday):,} Friday flows ({len(self.fri_bot):,} bot) + "
              f"{len(self.monday_heldout):,} held-out Monday benign flows.", flush=True)

    def _display_features(self):
        cols = bc.feature_columns(self.friday)
        path = bc.OUT_DIR / "top_features_benign_vs_bot.csv"
        ref = {}
        names = cols[:N_DISPLAY_FEATURES]
        if path.exists():
            comp = pd.read_csv(path).dropna(subset=["separation"]).head(N_DISPLAY_FEATURES)
            names = [n for n in comp["feature"] if n in cols]
            for _, r in comp.iterrows():
                ref[r["feature"]] = (_num(r["benign_median"]), _num(r["bot_median"]))
        return names, ref

    # ---- records ----
    def _parse_id(self, record_id):
        try:
            src, row = str(record_id).split(":")
            row = int(row)
        except Exception:
            raise ValueError("record_id must look like 'friday:123' or 'monday:456'")
        if src == "friday" and 0 <= row < len(self.friday):
            return src, row, self.friday.iloc[[row]]
        if src == "monday" and row in self.monday_heldout_set:
            return src, row, self.monday.iloc[[row]]
        raise ValueError("record_id is not an available test record")

    def pick(self, kind):
        nf, nm = len(self.friday), len(self.monday_heldout)
        if kind == "botnet":
            return f"friday:{int(random.choice(self.fri_bot))}"
        if kind == "benign":
            k = random.randrange(len(self.fri_benign) + nm)
            if k < len(self.fri_benign):
                return f"friday:{int(self.fri_benign[k])}"
            return f"monday:{int(self.monday_heldout[k - len(self.fri_benign)])}"
        if kind == "random":
            k = random.randrange(self.n_pool)
            return f"friday:{k}" if k < nf else f"monday:{int(self.monday_heldout[k - nf])}"
        raise ValueError("kind must be botnet, benign or random")

    def record(self, record_id):
        src, row, df1 = self._parse_id(record_id)
        names, ref = self.display
        r = df1.iloc[0]
        feats = []
        for n in names:
            b, t = ref.get(n, (None, None))
            feats.append({"name": n, "value": _num(r[n]), "reference_benign_median": b, "reference_bot_median": t})
        return {"record_id": f"{src}:{row}",
                "source": "CIC-IDS2017 Botnet-Friday (test)" if src == "friday" else "CIC-IDS2017 Benign-Monday (held-out test)",
                "true_label": str(r[bc.LABEL]),
                "feature_count_total": len(bc.feature_columns(self.friday)),
                "features": feats}

    def predict(self, record_id):
        src, row, df1 = self._parse_id(record_id)
        truth_bot = str(df1.iloc[0][bc.LABEL]) == "Bot"
        X = bc.transform(df1, self.prep)
        out = {}
        for name, m in self.models.items():
            t0 = time.perf_counter()
            pred = int(m.predict(X)[0])                  # +1 normal, -1 anomaly
            score = -float(m.decision_function(X)[0])    # higher = more anomalous
            ms = (time.perf_counter() - t0) * 1000.0
            flagged = pred == -1
            outcome = ("true_positive" if flagged and truth_bot else "false_positive" if flagged else
                       "false_negative" if truth_bot else "true_negative")
            out[name] = {"prediction": "Botnet (anomaly)" if flagged else "Benign (normal)",
                         "flagged_as_botnet": flagged, "anomaly_score": score,
                         "matches_true_label": flagged == truth_bot, "outcome": outcome,
                         "predict_milliseconds": ms}
        a, b = (out[n]["flagged_as_botnet"] for n in MODEL_FILES)
        return {"record_id": f"{src}:{row}", "true_label": str(df1.iloc[0][bc.LABEL]),
                "models": out, "models_agree": a == b,
                "both_correct": all(v["matches_true_label"] for v in out.values())}

    def health(self):
        return {"status": "ok", "models_loaded": list(self.models),
                "friday_records": len(self.friday), "friday_bot_records": int(len(self.fri_bot)),
                "monday_heldout_records": int(len(self.monday_heldout))}


def results_json():
    p = bc.OUT_DIR / "results.json"
    if not p.exists():
        return None
    return json.loads(p.read_text(encoding="utf-8"))


def improvement_json():
    p = bc.OUT_DIR / "improvement_results.json"
    if not p.exists():
        return None
    return json.loads(p.read_text(encoding="utf-8"))


def eda_json():
    """Exploration results written by eda_botnet.py (real data). None if not generated yet."""
    names = ["class_distribution.csv", "data_quality.csv", "top_features_benign_vs_bot.csv",
             "high_correlation_pairs.csv"]
    if not all((bc.OUT_DIR / n).exists() for n in names):
        return None
    def rows(name, head=None):
        df = pd.read_csv(bc.OUT_DIR / name)
        if head:
            df = df.head(head)
        return json.loads(df.to_json(orient="records"))
    pairs = pd.read_csv(bc.OUT_DIR / "high_correlation_pairs.csv")
    return {"class_distribution": rows("class_distribution.csv"),
            "data_quality": rows("data_quality.csv"),
            "top_features": rows("top_features_benign_vs_bot.csv", 10),
            "high_correlation_pair_count": int(len(pairs)),
            "high_correlation_examples": json.loads(pairs.head(5).to_json(orient="records"))}


class Handler(BaseHTTPRequestHandler):
    engine = None

    def _headers(self, status, length, ctype="application/json; charset=utf-8"):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        origin = self.headers.get("Origin")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(length))
        self.end_headers()

    def _send(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self._headers(status, len(body))
        self.wfile.write(body)

    def _send_figure(self, name):
        fn = FIGURES.get(name)
        p = (bc.OUT_DIR / fn) if fn else None
        if not p or not p.exists():
            self._send(404, {"error": "figure not found. Run the analysis scripts first."})
            return
        data = p.read_bytes()
        self._headers(200, len(data), "image/png")
        self.wfile.write(data)

    def do_OPTIONS(self):
        self._headers(204, 0)

    def _route(self, path, query, body):
        e = self.engine
        if path == "/api/health":
            return 200, e.health()
        if path == "/api/record":
            return 200, e.record(e.pick(query.get("kind", ["random"])[0]))
        if path == "/api/predict":
            rid = query.get("record_id", [None])[0] or (body or {}).get("record_id")
            if not rid:
                return 400, {"error": "record_id is required"}
            return 200, e.predict(rid)
        if path == "/api/eda":
            data = eda_json()
            return (200, data) if data else (404, {"error": "Exploration results not found. Run eda_botnet.py."})
        if path == "/api/improvement":
            data = improvement_json()
            return (200, data) if data else (404, {"error": "improvement_results.json not found. Run improvement_experiment.py."})
        if path == "/api/results":
            data = results_json()
            return (200, data) if data else (404, {"error": "results.json not found. Run train_two_models.py."})
        return 404, {"error": "unknown endpoint"}

    def _handle(self, with_body):
        u = urlparse(self.path)
        try:
            body = None
            if with_body:
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n) or b"{}") if n else {}
            if u.path == "/api/figure":
                self._send_figure(parse_qs(u.query).get("name", [""])[0])
                return
            status, payload = self._route(u.path, parse_qs(u.query), body)
            self._send(status, payload)
        except ValueError as ex:
            self._send(400, {"error": str(ex)})
        except Exception:
            traceback.print_exc()
            self._send(500, {"error": "internal server error (see the Python console)"})

    def do_GET(self):
        self._handle(False)

    def do_POST(self):
        self._handle(True)

    def log_message(self, fmt, *args):
        print(f"  {self.command} {self.path} -> {args[1] if len(args) > 1 else ''}")


def make_server(port=PORT, engine=None):
    Handler.engine = engine or Engine()
    return ThreadingHTTPServer((HOST, port), Handler)


if __name__ == "__main__":
    srv = make_server()
    print(f"\nBotnet demo API running at http://{HOST}:{PORT}  (Ctrl+C to stop)")
    print(f"Health check: http://{HOST}:{PORT}/api/health\n")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")