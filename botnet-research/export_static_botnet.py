"""
Export the saved botnet-detection results as static files so the PUBLISHED website
works without the Python server.

Run from the botnet-research folder (virtual environment active):
    python export_static_botnet.py

Writes to ..\\public\\research-data\\botnet\\ :
    results.json, improvement.json, eda.json, health.json, fig_*.png,
    replay.json  (a fixed sample of held-out test flows with the predictions the
                  saved models actually made on them; seed 42)
Nothing is invented: every number comes from the saved outputs and saved models.
"""
import json
import random
import shutil
from pathlib import Path

import numpy as np

import botnet_common as bc
import demo_api as da

SAMPLE_EACH = 150          # botnet flows and benign flows in the replay file
SEED = 42

OUT = Path(__file__).resolve().parent.parent / "public" / "research-data" / "botnet"
OUT.mkdir(parents=True, exist_ok=True)


def write(name, obj):
    (OUT / name).write_text(json.dumps(obj, ensure_ascii=False, allow_nan=False), encoding="utf-8")
    print("wrote", name)


results = da.results_json()
improvement = da.improvement_json()
eda = da.eda_json()
if results is None or eda is None:
    raise SystemExit("results.json / EDA files are missing. Run eda_botnet.py and train_two_models.py first.")
write("results.json", results)
write("eda.json", eda)
if improvement is not None:
    write("improvement.json", improvement)

for key, fname in da.FIGURES.items():
    src = bc.OUT_DIR / fname
    if src.exists():
        shutil.copyfile(src, OUT / ("fig_" + key + ".png"))
        print("copied", "fig_" + key + ".png")

engine = da.Engine()
write("health.json", engine.health())

rng = random.Random(SEED)
bot_ids = [f"friday:{int(i)}" for i in rng.sample(list(engine.fri_bot), min(SAMPLE_EACH, len(engine.fri_bot)))]
ben_ids = [f"friday:{int(i)}" for i in rng.sample(list(engine.fri_benign), min(SAMPLE_EACH // 2, len(engine.fri_benign)))]
mon_ids = [f"monday:{int(i)}" for i in rng.sample(list(engine.monday_heldout), min(SAMPLE_EACH // 2, len(engine.monday_heldout)))]
replay = []
for rid in bot_ids + ben_ids + mon_ids:
    replay.append({"record": engine.record(rid), "prediction": engine.predict(rid)})
write("replay.json", replay)
print(f"\nDone. {len(replay)} saved test flows. Folder: {OUT}")
