import { useEffect, useState } from "react";
import { asset } from "./base";
import type { MRow } from "./ModelGuide";

/* One source of truth for model results across the whole site (Model Comparison page, home page, intro animation).
   Order of preference: the Colab results file on the site, then a Colab file dropped in this browser, then the earlier
   numbers measured on the laptop. Everything shown about models is read from here, never typed into a page. */

export type ColabRaw = { environment?: string; created?: string; versions?: Record<string, string>; dataset?: string; rows: number; bot_rows: number; train_rows: number; test_rows: number; test_bot: number; block_size: number; seed?: number; models: (MRow & { task?: string })[]; curves?: Record<string, { roc: [number, number][]; pr: [number, number][] }>; importance?: Record<string, { feature: string; value: number }[]> };
export type ModelSource = { kind: "colab" | "laptop"; label: string; models: MRow[]; best: MRow; testRows: number; colab: ColabRaw | null };

export const COLAB_FILE = asset("/research-data/botnet/colab_botnet10_results.json");
export const LAPTOP_FILE = asset("/research-data/model-comparison/model_comparison.json");
export const DROP_KEY = "nexus-botnet10-results";
const EVT = "nexus-model-data";

let state: ModelSource | null = null; let started = false;
const emit = () => { try { window.dispatchEvent(new Event(EVT)); } catch { /* no window */ } };

function validColab(x: unknown): x is ColabRaw {
  const d = x as ColabRaw;
  return !!d && Array.isArray(d.models) && d.models.length >= 5 && d.models.every((m) => typeof m.model === "string" && typeof m.f1 === "number" && typeof m.tp === "number" && typeof m.fp === "number");
}
const pickBest = (ms: MRow[]) => ms.reduce((a, b) => (b.f1 > a.f1 ? b : a), ms[0]!);
const fromColab = (d: ColabRaw, label: string): ModelSource => ({ kind: "colab", label, models: d.models, best: pickBest(d.models), testRows: d.test_rows, colab: d });

export function acceptDroppedText(text: string, label: string): string {
  let j: unknown; try { j = JSON.parse(text); } catch { return "Could not read that file as JSON."; }
  if (!validColab(j)) return "That file does not look like colab_botnet10_results.json from the notebook.";
  state = fromColab(j, label); try { localStorage.setItem(DROP_KEY, text); } catch { /* too big or blocked */ }
  emit(); return "";
}

async function load() {
  try { const r = await fetch(COLAB_FILE); if (r.ok) { const j = await r.json(); if (validColab(j)) { state = fromColab(j, "the Colab results file on this website"); emit(); return; } } } catch { /* not there */ }
  try { const s = localStorage.getItem(DROP_KEY); if (s) { const j = JSON.parse(s); if (validColab(j)) { state = fromColab(j, "the Colab file you dropped earlier in this browser"); emit(); return; } } } catch { /* none */ }
  try {
    const r = await fetch(LAPTOP_FILE); const j = await r.json() as { models: MRow[]; test_rows: number };
    if (Array.isArray(j.models) && j.models.length) { state = { kind: "laptop", label: "the earlier run measured on the laptop", models: j.models, best: pickBest(j.models), testRows: j.test_rows, colab: null }; emit(); }
  } catch { /* nothing available */ }
}
export function getModelData(): ModelSource | null { if (!started) { started = true; void load(); } return state; }
export function useModelData(): ModelSource | null {
  const [s, setS] = useState<ModelSource | null>(() => getModelData());
  useEffect(() => { const h = () => setS(state); window.addEventListener(EVT, h); h(); getModelData(); return () => window.removeEventListener(EVT, h); }, []);
  return s;
}
