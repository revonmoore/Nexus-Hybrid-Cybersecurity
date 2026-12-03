import { useEffect, useMemo, useState } from "react";

/* Model Comparison helpers: an animated leaderboard, plain-English model recommendations built from the measured
   numbers, and a Google Colab panel that loads the notebook's own results file and checks it against the
   numbers measured on the laptop. Nothing here invents a result. */

export type MRow = { model: string; family: string; accuracy: number; precision: number; recall: number; f1: number; roc_auc: number; pr_auc: number; fpr: number; fp: number; fn: number; tp: number; tn: number; f1_ci_low: number; f1_ci_high: number; train_f1: number; fit_seconds: number };
export type MData = { rows: number; bot_rows: number; train_rows: number; test_rows: number; train_bot: number; test_bot: number; bootstrap_resamples: number; best_model: string; block_size: number; seed?: number; dataset?: string; created?: string; versions?: Record<string, string>; models: MRow[] };
const f3 = (n: number) => n.toFixed(3);
const COLAB_KEY = "nexus-colab-url";

/* ── animated leaderboard ── */
const METRICS: { k: "f1" | "precision" | "recall" | "roc_auc" | "pr_auc"; n: string; hint: string }[] = [
  { k: "f1", n: "F1", hint: "balance of catching bots and avoiding false alarms" },
  { k: "recall", n: "Recall", hint: "share of real bots found" },
  { k: "precision", n: "Precision", hint: "how often an alarm is a real bot" },
  { k: "pr_auc", n: "PR-AUC", hint: "ranking quality when bots are rare" },
  { k: "roc_auc", n: "ROC-AUC", hint: "overall ranking quality" },
];
export function BarRace({ models }: { models: MRow[] }) {
  const [k, setK] = useState<(typeof METRICS)[number]["k"]>("f1");
  const [shown, setShown] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setShown(true), 80); return () => window.clearTimeout(t); }, []);
  const order = useMemo(() => [...models].sort((a, b) => b[k] - a[k]), [models, k]);
  const pos = new Map(order.map((m, i) => [m.model, i]));
  const hint = METRICS.find((m) => m.k === k)!.hint;
  return (
    <div className="nm-card">
      <h2>Leaderboard</h2>
      <div className="sub">Pick a score and the models re-rank. Green bars learned from labeled bot examples; orange bars learned from normal traffic only.</div>
      <div className="mg-pills">{METRICS.map((m) => <button key={m.k} className={"mg-pill" + (k === m.k ? " on" : "")} onClick={() => setK(m.k)}>{m.n}</button>)}</div>
      <p className="mg-hint">{METRICS.find((m) => m.k === k)!.n}: {hint}.</p>
      <div className="mg-race" style={{ height: models.length * 36 }}>
        {models.map((m) => {
          const i = pos.get(m.model)!; const det = m.family !== "supervised classifier"; const v = m[k];
          return (
            <div key={m.model} className="mg-row" style={{ transform: `translateY(${i * 36}px)` }}>
              <span className="mg-rank">{i + 1}</span>
              <span className="mg-name">{m.model}</span>
              <div className="mg-track"><i style={{ width: shown ? `${Math.max(1, v * 100)}%` : "0%", background: det ? "linear-gradient(90deg,#ff9f43,#ffb86b)" : "linear-gradient(90deg,#1fd1a5,#38e8d0)" }} /></div>
              <b>{f3(v)}</b>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── which model for which job ── */
export function Recommend({ data }: { data: MData }) {
  const sup = data.models.filter((m) => m.family === "supervised classifier");
  const det = data.models.filter((m) => m.family !== "supervised classifier");
  const best = sup.reduce((a, b) => (b.f1 > a.f1 ? b : a), sup[0]!);
  const steady = sup.reduce((a, b) => (b.f1_ci_low > a.f1_ci_low ? b : a), sup[0]!);
  const quiet = sup.filter((m) => m.recall >= 0.8).reduce((a, b) => (b.precision > a.precision ? b : a), sup[0]!);
  const catchAll = sup.filter((m) => m.recall >= 0.98).reduce<MRow | null>((a, b) => (!a || b.precision > a.precision ? b : a), null);
  const fast = sup.filter((m) => m.f1 >= 0.9).reduce<MRow | null>((a, b) => (!a || b.fit_seconds < a.fit_seconds ? b : a), null);
  const weak = [...sup.filter((m) => m.f1 < 0.5), ...det.filter((m) => m.f1 < 0.2)];
  const cards: { t: string; m: MRow | null; why: string }[] = [
    { t: "Best overall", m: best, why: `Highest test F1 (${f3(best.f1)}). It caught ${best.tp} of ${best.tp + best.fn} bots with ${best.fp} false alarms.` },
    { t: "Quietest alerts", m: quiet, why: `Of the models that find most bots, it has the highest precision (${f3(quiet.precision)}): ${quiet.fp} false alarms out of ${(quiet.fp + quiet.tn).toLocaleString("en-US")} normal flows.` },
    ...(catchAll ? [{ t: "Catch every bot", m: catchAll, why: `Recall ${f3(catchAll.recall)}: ${catchAll.fn} bots missed. Precision ${f3(catchAll.precision)}, so expect ${catchAll.fp} false alarms for an analyst to sort through.` }] : []),
    ...(fast ? [{ t: "Fastest good model", m: fast, why: `F1 ${f3(fast.f1)} while training in ${fast.fit_seconds.toFixed(2)} s.` }] : []),
  ];
  return (
    <div className="nm-card">
      <h2>Which model is right for the job?</h2>
      <div className="sub">Picked from the measured results, not from reputation. A model is only "right" for a goal.</div>
      <div className="mg-rec">{cards.map((c) => c.m && (
        <div key={c.t} className="mg-rc"><small>{c.t}</small><b>{c.m.model}</b><p>{c.why}</p></div>))}</div>
      <p className="bg-verdict"><b>Most consistent:</b> {steady.model} has the highest worst-case F1 ({f3(steady.f1_ci_low)} at the low end of the 95% range), so its score is the least likely to be luck.</p>
      <div className="mg-warn"><b>Not suitable on this data:</b> {weak.map((m) => `${m.model} (F1 ${f3(m.f1)})`).join(", ")}. {det.some((m) => m.f1 < 0.2) && "The two normal-only detectors fail here because bot flows look too similar to normal ones, which is the finding behind the Botnet Detection page."}</div>
      <div className="nm-note"><b>Which models run in the simulations?</b> The Botnet Detection page replays Isolation Forest and One-Class SVM because they are the right models for a situation where no labeled attacks exist. This page shows that when labeled bot flows <i>are</i> available, supervised models such as {best.model} and {quiet.model} are far stronger. Both facts are measured, which is why they are two separate pages.</div>
    </div>
  );
}

/* ── Google Colab panel ── */
export type CRow = { name: string; f1: number; precision: number; recall: number };
export function ColabCard({ title, local, notebookHref, resultFile, resultBase, parse, scriptName }: {
  title: string; local: CRow[]; notebookHref: string; resultFile: string; resultBase: string; scriptName: string;
  parse: (j: unknown) => { rows: CRow[]; env: string; created: string; versions: string } | null;
}) {
  const [url, setUrl] = useState<string>(() => { try { return (window as unknown as { COLAB_URL?: string }).COLAB_URL || localStorage.getItem(COLAB_KEY) || ""; } catch { return ""; } });
  const [draft, setDraft] = useState(url);
  const [loaded, setLoaded] = useState<ReturnType<typeof parse>>(null);
  const [err, setErr] = useState("");
  useEffect(() => { let live = true; fetch(resultBase + resultFile).then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => { if (live) setLoaded(parse(j)); }).catch(() => undefined); return () => { live = false; }; }, [resultBase, resultFile, parse]);
  const save = () => { const v = draft.trim(); if (v && !/^https:\/\/(colab\.research\.google\.com|colab\.google|drive\.google\.com)\//.test(v)) { setErr("That does not look like a Colab or Google Drive link."); return; } setErr(""); setUrl(v); try { localStorage.setItem(COLAB_KEY, v); } catch { /* ignore */ } };
  const onFile = (f: File | undefined) => { if (!f) return; f.text().then((t) => { const p = parse(JSON.parse(t)); if (!p) throw new Error("bad"); setLoaded(p); setErr(""); }).catch(() => setErr(`That file is not a valid ${resultFile}.`)); };
  const cmp = loaded ? local.map((l) => { const c = loaded.rows.find((r) => r.name === l.name); return { name: l.name, l, c, d: c ? c.f1 - l.f1 : null }; }) : [];
  const agree = cmp.filter((x) => x.d !== null && Math.abs(x.d) <= 0.02).length;
  return (
    <div className="nm-card">
      <div className="nm-row" style={{ justifyContent: "space-between" }}>
        <div><h2>{title}</h2><div className="sub">The same experiment, re-run from scratch in Google Colab so anyone can reproduce it.</div></div>
        <span className={"pill " + (loaded ? "ok" : "na")}>{loaded ? "COLAB RESULTS LOADED" : "WAITING FOR COLAB RESULTS"}</span>
      </div>
      <ol className="mg-steps">
        <li><b>Get the notebook.</b> <a className="nm-btn ghost" href={notebookHref} download>Download notebook (.ipynb)</a></li>
        <li><b>Open Colab.</b> <a className="nm-btn" href={url || "https://colab.research.google.com/"} target="_blank" rel="noopener noreferrer">{url ? "Open your Colab notebook" : "Open Google Colab"}</a>{!url && <span className="mg-sm"> then File → Upload notebook.</span>}</li>
        <li><b>Run it.</b> Runtime → Run all. It downloads <code>{resultFile}</code> when it finishes.</li>
        <li><b>Drop the file here.</b> <label className="nm-btn ghost mg-file">Choose {resultFile}<input type="file" accept=".json,application/json" onChange={(e) => onFile(e.target.files?.[0])} hidden /></label></li>
      </ol>
      <div className="nm-row" style={{ marginTop: 6 }}>
        <input className="nm-sel mg-url" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Optional: paste your shared Colab link here" aria-label="Shared Colab link" />
        <button className="nm-btn ghost" onClick={save}>Save link</button>
      </div>
      {err && <div className="nm-note" style={{ color: "#ff8a8a" }}>{err}</div>}
      {loaded && (
        <>
          <p className="bg-verdict"><b>{agree} of {cmp.length}</b> models score within 0.02 F1 of the laptop run. Colab: {loaded.env}, {loaded.versions}, run {loaded.created}.</p>
          <div style={{ overflowX: "auto" }}><table><thead><tr><th>Model</th><th>Laptop F1</th><th>Colab F1</th><th>Difference</th><th>Verdict</th></tr></thead><tbody>
            {cmp.map((x) => <tr key={x.name}><td>{x.name}</td><td>{f3(x.l.f1)}</td><td>{x.c ? f3(x.c.f1) : "--"}</td><td>{x.d === null ? "--" : (x.d >= 0 ? "+" : "") + x.d.toFixed(3)}</td>
              <td>{x.d === null ? <span className="pill na">NOT IN FILE</span> : <span className={"pill " + (Math.abs(x.d) <= 0.02 ? "ok" : "warn")}>{Math.abs(x.d) <= 0.02 ? "AGREES" : "DIFFERS"}</span>}</td></tr>)}
          </tbody></table></div>
        </>
      )}
      <div className="nm-note">The laptop numbers on this page were measured by <code>{scriptName}</code> (not typed in). Colab uses the same data, split and settings but different library versions, so small differences are normal. A "differs" row is reported as it is. Until a Colab file is loaded, nothing on this page claims Colab produced it.</div>
    </div>
  );
}
export const parseCompare = (j: unknown) => {
  const d = j as { models?: MRow[]; environment?: string; created?: string; versions?: Record<string, string> };
  if (!d?.models?.length) return null;
  return { rows: d.models.map((m) => ({ name: m.model, f1: m.f1, precision: m.precision, recall: m.recall })), env: d.environment ?? "unknown", created: d.created ?? "unknown", versions: `scikit-learn ${d.versions?.["scikit-learn"] ?? "?"}, Python ${d.versions?.python ?? "?"}` };
};
export const parseBotnet = (j: unknown) => {
  const d = j as { results?: { friday_full?: Record<string, { f1: number; precision: number; recall: number }> }; environment?: string; created?: string; versions?: Record<string, string> };
  const r = d?.results?.friday_full; if (!r) return null;
  return { rows: Object.entries(r).map(([name, v]) => ({ name, f1: v.f1, precision: v.precision, recall: v.recall })), env: d.environment ?? "unknown", created: d.created ?? "unknown", versions: `scikit-learn ${d.versions?.["scikit-learn"] ?? "?"}, Python ${d.versions?.python ?? "?"}` };
};
