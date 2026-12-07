import { useMemo, useState } from "react";
import { asset } from "./base";
import type { MRow } from "./ModelGuide";
import { useModelData, acceptDroppedText, type ColabRaw } from "./ModelData";
import { HBars, Scatter, ConfusionMini, PairBars, Scan, HOW, f3, nf, SUP } from "./BotnetModels";

/* "10 Colab models" tab. Shows the ten models chosen from the course task table and, once the Colab notebook has been
   run, charts built only from the numbers that notebook measured (colab_botnet10_results.json). Nothing here is invented. */

type Pt = [number, number];
type Data = ColabRaw;

const NOTEBOOK = asset("/research-data/botnet/Nexus_Botnet_10_Models_Colab.ipynb");
const URLKEY = "nexus-colab-url";

const PLAN: { name: string; task: string; why: string; idea: string }[] = [
  { name: "Logistic Regression", task: "Classification", why: "The simplest honest baseline.", idea: HOW["Logistic Regression"]! },
  { name: "Random Forest", task: "Classification", why: "Strong on tables of numbers and shows which features matter.", idea: HOW["Random Forest"]! },
  { name: "XGBoost", task: "Classification", why: "Boosted trees are the usual winner on this kind of data.", idea: "Builds trees one after another, each fixing the previous trees' mistakes, with many tuning tricks. The real XGBoost library." },
  { name: "Neural Network (MLP)", task: "Classification", why: "Tests whether a neural network learns bot patterns.", idea: HOW["Neural Network (MLP)"]! },
  { name: "CNN (1-D)", task: "Classification", why: "A convolutional network, from the table's classification row.", idea: "Slides small pattern detectors across the ordered flow measurements, then combines what they find." },
  { name: "Linear Regression", task: "Regression", why: "Shows what happens when a plain number-predictor is used for a yes/no job.", idea: "Predicts a number (0 = normal, 1 = bot) from a weighted sum of features. A flow is called a bot if the number reaches 0.5." },
  { name: "Isolation Forest", task: "Anomaly detection", why: "Needs no bot examples, so it could catch brand-new attacks.", idea: HOW["Isolation Forest"]! },
  { name: "One-Class SVM", task: "Anomaly detection", why: "A second, very different way to learn what normal looks like.", idea: HOW["One-Class SVM"]! },
  { name: "Autoencoder", task: "Anomaly detection", why: "A neural network that learns normal traffic by rebuilding it.", idea: "Squeezes each flow through a narrow layer and rebuilds it. Normal flows rebuild well; strange flows rebuild badly, and that error raises the alarm." },
  { name: "K-Means", task: "Clustering", why: "Groups normal traffic with no labels at all.", idea: "Sorts normal flows into 8 groups. A flow far from every group centre is unusual." },
];
const COL = ["#38e8d0", "#ffb86b", "#7aa6d1", "#ff6b8a", "#c792ea", "#a6e22e", "#f78c6c", "#82aaff", "#ffd866", "#9aa5ce"];

function LineChart({ d, kind, sel }: { d: Data; kind: "roc" | "pr"; sel: string }) {
  const W = 440, H = 340, P = 62; const X = (v: number) => P + v * (W - P - 12), Y = (v: number) => H - P - v * (H - P - 12);
  const names = d.models.map((m) => m.model);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="bm-svg" role="img" aria-label={kind === "roc" ? "ROC curves" : "Precision-recall curves"}>
      {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t}><line x1={X(t)} x2={X(t)} y1={Y(0)} y2={Y(1)} stroke="rgba(255,255,255,.07)" /><line x1={X(0)} x2={X(1)} y1={Y(t)} y2={Y(t)} stroke="rgba(255,255,255,.07)" /><text x={X(t)} y={H - P + 16} fontSize="11.5" textAnchor="middle" fill="#7f8db3">{t}</text><text x={P - 6} y={Y(t) + 4} fontSize="11.5" textAnchor="end" fill="#7f8db3">{t}</text></g>)}
      <text x={W / 2} y={H - 6} fontSize="12.5" textAnchor="middle" fill="#b9c6e8">{kind === "roc" ? "False alarm rate →" : "Recall →"}</text>
      <text transform={`translate(11 ${H / 2}) rotate(-90)`} fontSize="12.5" textAnchor="middle" fill="#b9c6e8">{kind === "roc" ? "Bots found →" : "Precision →"}</text>
      {kind === "roc" && <line x1={X(0)} y1={Y(0)} x2={X(1)} y2={Y(1)} stroke="#667" strokeDasharray="4 4" />}
      {names.map((n, i) => { const pts = d.curves?.[n]?.[kind]; if (!pts) return null; const on = sel === n;
        return <polyline key={n} fill="none" stroke={COL[i % COL.length]} strokeWidth={on ? 3 : 1.3} opacity={on ? 1 : 0.55} points={pts.map(([a, b]) => `${X(a)},${Y(b)}`).join(" ")}><title>{n}</title></polyline>; })}
    </svg>
  );
}

function Plan() {
  return (
    <div className="nm-card">
      <h2>The 10 models and why each one is here</h2>
      <div className="sub">Chosen from the course's task-to-model table: classification, regression, anomaly detection and clustering. Botnet detection is mainly classification and anomaly detection, so those get the most models. The table's image, text and forecasting rows do not fit network-flow numbers, so they are left out on purpose.</div>
      <div className="bm-plan">
        {PLAN.map((p, i) => (
          <div key={p.name} className="bm-pl"><i style={{ background: COL[i] }}>{i + 1}</i><div><b>{p.name}</b><small>{p.task}</small><p>{p.idea}</p><em>Why: {p.why}</em></div></div>))}
      </div>
    </div>
  );
}

export function ColabTen() {
  const src = useModelData(); const [err, setErr] = useState(""); const [pick, setPick] = useState("");
  const d: Data | null = src?.colab ?? null; const from = src?.label ?? "";
  const onFile = (f?: File | null) => { if (!f) return; f.text().then((t) => setErr(acceptDroppedText(t, `your file ${f.name}`))).catch(() => setErr("Could not read that file.")); };
  const colabUrl = useMemo(() => { try { return (window as unknown as { COLAB_URL?: string }).COLAB_URL || localStorage.getItem(URLKEY) || ""; } catch { return ""; } }, []);
  const rows = useMemo(() => (d ? [...d.models].sort((a, b) => b.f1 - a.f1) : []), [d]);
  const sel = pick; const setSel = setPick;
  const m = rows.find((x) => x.model === sel) ?? rows[0];

  const panel = (
    <div className="nm-card">
      <h2>{d ? "Results from the Google Colab run" : "Run the 10 models in Google Colab"}</h2>
      <div className="sub">{d ? `Showing ${from}. Every chart below comes from that file, which the notebook wrote after measuring each model.` : "The charts appear here after the notebook has run. Until then this tab shows no results, because none have been measured yet."}</div>
      <div className="nm-row" style={{ flexWrap: "wrap", gap: 10 }}>
        <a className="nm-btn" href={NOTEBOOK} download>1. Download the notebook</a>
        <a className="nm-btn" href={colabUrl || "https://colab.research.google.com/#create=true"} target="_blank" rel="noreferrer">{colabUrl ? "2. Open your Colab" : "2. Open Google Colab (upload the notebook)"}</a>
        <label className="nm-btn" style={{ cursor: "pointer" }}>3. Drop or choose the result file<input type="file" accept=".json,application/json" hidden onChange={(e) => onFile(e.target.files?.[0])} /></label>
      </div>
      <div className="nm-note" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer.files[0]); }}>
        In Colab choose <i>Runtime → Run all</i>. It ends by downloading <code>colab_botnet10_results.json</code>. Drop that file here, or save it in <code>public/research-data/botnet/</code> so everyone who opens the site sees it. {d?.created && <>This file was created {d.created} in {d.environment ?? "unknown"} (scikit-learn {d.versions?.["scikit-learn"] ?? "?"}, XGBoost {d.versions?.xgboost ?? "?"}, TensorFlow {d.versions?.tensorflow ?? "?"}).</>}
        {err && <b style={{ color: "#ff6b6b" }}> {err}</b>}
      </div>
    </div>
  );
  if (!d || !m) return <>{panel}<Plan /></>;
  const sup = rows.filter((x) => x.family === SUP), det = rows.filter((x) => x.family !== SUP);
  const plan = PLAN.find((p) => p.name === m.model);
  return (
    <>
      {panel}
      <div className="nm-card">
        <h2>Scoreboard: all 10 models on the same test flows</h2>
        <div className="sub">{nf(d.test_rows)} held-out flows, {nf(d.test_bot)} of them real bots, split in blocks of {nf(d.block_size)} rows so near-duplicates never land in both train and test. Click a card for details.</div>
        <div className="bm-cards">{rows.map((x, i) => (
          <button key={x.model} className={"bm-card" + (sel === x.model ? " on" : "") + (x.family === SUP ? "" : " det")} onClick={() => setSel(x.model)}>
            <small>#{i + 1} · {x.task ?? x.family}</small><b>{x.model}</b><span>F1 {f3(x.f1)}</span></button>))}</div>
        <div className="bm-detail">
          <div>
            <h3>{m.model}</h3>
            <p>{plan?.idea ?? ""}</p>
            <table><tbody>
              <tr><td>Bots caught</td><td><b>{m.tp}</b> of {m.tp + m.fn} ({(m.recall * 100).toFixed(1)}%)</td></tr>
              <tr><td>False alarms</td><td><b>{nf(m.fp)}</b> out of {nf(m.fp + m.tn)} normal flows</td></tr>
              <tr><td>Precision (alarms that were real)</td><td>{f3(m.precision)}</td></tr>
              <tr><td>F1 score (95% range)</td><td>{f3(m.f1)} ({f3(m.f1_ci_low)} to {f3(m.f1_ci_high)})</td></tr>
              <tr><td>ROC-AUC</td><td>{f3(m.roc_auc)}</td></tr>
              <tr><td>Training time</td><td>{m.fit_seconds.toFixed(2)} s</td></tr>
            </tbody></table>
          </div>
          <Scan key={m.model} m={m} />
        </div>
      </div>
      <div className="nm-grid2">
        <div className="nm-card"><h2>Precision, recall and F1</h2><div className="sub">Longer bars are better. Faded bars are models that learned from normal traffic only.</div>
          <HBars rows={rows} keys={[{ k: "precision", n: "Precision" }, { k: "recall", n: "Recall" }, { k: "f1", n: "F1" }]} colors={["#7aa6d1", "#ffb86b", "#38e8d0"]} /></div>
        <div className="nm-card"><h2>Finding bots vs trusting alarms</h2><div className="sub">Each dot is a model. Best is the top-right corner. Click a dot.</div><Scatter rows={rows} sel={m.model} onSel={setSel} /></div>
      </div>
      <div className="nm-card"><h2>What each model got right and wrong</h2><div className="sub">Green = bots caught, orange = bots missed, red = false alarms, blue = normal traffic left alone.</div>
        <div className="bm-cms">{rows.map((x) => <ConfusionMini key={x.model} m={x} on={m.model === x.model} onSel={() => setSel(x.model)} />)}</div></div>
      {d.curves && <div className="nm-grid2">
        <div className="nm-card"><h2>ROC curves</h2><div className="sub">Curves hugging the top-left corner rank bots above normal flows best. The selected model is drawn thick.</div><LineChart d={d} kind="roc" sel={m.model} /></div>
        <div className="nm-card"><h2>Precision-recall curves</h2><div className="sub">The fairest picture when bots are rare.</div><LineChart d={d} kind="pr" sel={m.model} />
          <div className="bm-lg" style={{ marginTop: 8 }}>{d.models.map((x, i) => <span key={x.model} style={{ marginRight: 10 }}><i style={{ background: COL[i % COL.length] }} />{x.model}</span>)}</div></div>
      </div>}
      <div className="nm-grid2">
        <div className="nm-card"><h2>Memorizing or learning?</h2><div className="sub">Training F1 vs test F1.</div><PairBars rows={rows} a={(x) => x.train_f1} b={(x) => x.f1} na="Training F1" nb="Test F1" max={1} fmt={f3} /></div>
        <div className="nm-card"><h2>Cost to train</h2><div className="sub">Seconds (bar length on a log scale).</div>
          <PairBars rows={[...rows].sort((a, b) => a.fit_seconds - b.fit_seconds)} a={(x) => Math.log10(1 + x.fit_seconds * 100)} na="Training time" max={Math.log10(1 + Math.max(...rows.map((x) => x.fit_seconds)) * 100)} fmt={() => ""} lab={(x) => x.fit_seconds.toFixed(2) + " s"} /></div>
      </div>
      {d.importance && <div className="nm-grid2">{Object.entries(d.importance).map(([nm, list]) => { const mx = Math.max(...list.map((x) => x.value)) || 1; return (
        <div key={nm} className="nm-card"><h2>What gives bots away: {nm}</h2><div className="sub">The 10 flow measurements this model relied on most.</div>
          <div className="bm-pb">{list.map((x) => <div key={x.feature} className="bm-pr"><span>{x.feature}</span><div><i style={{ width: `${(x.value / mx) * 100}%`, background: "#38e8d0" }} /></div><b>{x.value.toFixed(3)}</b></div>)}</div></div>); })}</div>}
      <div className="nm-note"><b>What the numbers say:</b> best model {rows[0]!.model} (F1 {f3(rows[0]!.f1)}). Average F1: supervised models {f3(sup.reduce((a, x) => a + x.f1, 0) / Math.max(1, sup.length))}, normal-only models {f3(det.reduce((a, x) => a + x.f1, 0) / Math.max(1, det.length))}. Accuracy alone is misleading because bots are rare, so judge by precision, recall and F1.</div>
    </>
  );
}
