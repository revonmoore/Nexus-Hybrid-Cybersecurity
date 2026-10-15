"""Local-only inference API for the Nexus Kaggle presentation.

Run after run_analysis.py has produced demo_artifacts. Uses actual fitted
pipelines and real held-out rows. Does not scan networks or access MySQL.
"""
from __future__ import annotations
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
import joblib

ROOT = Path(__file__).resolve().parent
ARTIFACTS = ROOT / 'demo_artifacts'


def load_demo():
    required = ['held_out_features.pkl', 'sample_labels.json',
                'logistic_regression.joblib', 'random_forest.joblib']
    missing = [f for f in required if not (ARTIFACTS / f).exists()]
    if missing:
        raise SystemExit('Missing demo artifacts: ' + ', '.join(missing) +
                         '\nRun: python .\\kaggle-analysis\\run_analysis.py')
    rows = joblib.load(ARTIFACTS / 'held_out_features.pkl')
    labels = json.loads((ARTIFACTS / 'sample_labels.json').read_text(encoding='utf-8'))
    models = {
        'Logistic Regression': joblib.load(ARTIFACTS / 'logistic_regression.joblib'),
        'Random Forest': joblib.load(ARTIFACTS / 'random_forest.joblib'),
    }
    if len(rows) != len(labels):
        raise SystemExit('Demo data mismatch. Re-run analysis.')
    return rows, labels, models

ROWS, LABELS, MODELS = load_demo()

class Handler(BaseHTTPRequestHandler):
    def send_json(self, data, status=200):
        body = json.dumps(data, allow_nan=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Origin', 'http://127.0.0.1:5174')
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == '/api/samples':
            self.send_json({'samples': LABELS, 'count': len(LABELS), 'mode': 'real-held-out-test-data'})
            return
        if url.path == '/api/predict':
            raw = parse_qs(url.query).get('id', [''])[0]
            if not raw.isdecimal() or int(raw) >= len(ROWS):
                self.send_json({'error': 'Choose a valid sample ID.'}, 400)
                return
            i = int(raw)
            row = ROWS.iloc[[i]]
            actual = LABELS[i]['actual']
            predictions = []
            for name, model in MODELS.items():
                predicted = int(model.predict(row)[0])
                attack_probability = float(model.predict_proba(row)[0, 1])
                label = 'Attack' if predicted else 'Benign'
                outcome = ('Correct' if label == actual else
                           'False negative (missed attack)' if actual == 'Attack' else
                           'False positive (false alarm)')
                predictions.append({'model': name, 'prediction': label,
                                    'attack_probability': round(attack_probability, 6),
                                    'outcome': outcome})
            # Display only finite, nonmissing values; feature values are from original test row.
            import math
            feature_preview = {}
            for k, v in row.iloc[0].items():
                try:
                    number = float(v)
                    if math.isfinite(number):
                        feature_preview[k] = round(number, 4)
                except (TypeError, ValueError):
                    continue
                if len(feature_preview) >= 8:
                    break
            self.send_json({'id': i, 'actual': actual, 'predictions': predictions,
                            'features': feature_preview, 'source': 'CIC-IDS2017 held-out test sample'})
            return
        self.send_json({'error': 'Not found'}, 404)

    def log_message(self, fmt, *args):
        print('%s - %s' % (self.address_string(), fmt % args))

if __name__ == '__main__':
    print('Loading saved models complete.')
    print('Nexus Kaggle Demo API: http://127.0.0.1:8765')
    print('Only listens on this computer. Ctrl+C to stop.')
    ThreadingHTTPServer(('127.0.0.1', 8765), Handler).serve_forever()
