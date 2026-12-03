import { useEffect, useMemo, useState } from "react";
import { asset } from "./base";
import "./monitor.css";
import { HowItWorks, NextLinks } from "./Hud";
import PageHero from "./PageHero";
import { BarRace, Recommend, type MData } from "./ModelGuide";
import { ColabTen } from "./BotnetColab10";
import { useModelData } from "./ModelData";
import { BotnetExplainer, Haystack, Glossary, FEAT_PLAIN, OUTCOME_PLAIN, type FullRes } from "./BotnetGuide";

const BASE = asset("/research-data/botnet/");
const MC = asset("/research-data/model-comparison/");
const nf = (n: unknown) => (typeof n === "number" ? n.toLocaleString("en-US") : "--");
const f3 = (n: unknown) => (typeof n === "number" ? n.toFixed(3) : "--");
const pc = (n: unknown, d = 1) => (typeof n === "number" ? (n * 100).toFixed(d) + "%" : "--");

function useJson<T>(url: string): { data: T | null; failed: boolean } {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d) => { if (live) setData(d as T); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [url]);
  return { data, failed };
}

function Head({ title, sub }: { title: string; sub: string }) {
  return (
    <PageHero title={title} sub={sub} />
  );
}
function Tabs({ tabs, tab, setTab }: { tabs: string[]; tab: number; setTab: (n: number) => void }) {
  return <div className="nm-seg">{tabs.map((t, i) => <button key={t} className={tab === i ? "on" : ""} onClick={() => setTab(i)}>{t}</button>)}</div>;
}
function Fig({ src, cap }: { src: string; cap: string }) {
  return <figure><img className="nm-fig" src={src} alt={cap} loading="lazy" /><figcaption>{cap}</figcaption></figure>;
}
function Missing() { return <div className="nm-card"><h2>Data not available</h2><div className="sub">The research result files were not found on this host.</div></div>; }

/* ─────────────────────── Botnet detection ─────────────────────── */
type Det = { samples: number; precision: number; recall: number; f1: number; roc_auc: number; true_negatives: number; false_positives: number; false_negatives: number; true_positives: number; false_positive_rate: number };
type Results = { monday_total: number; monday_train_pool: number; monday_heldout: number; friday_total: number; friday_benign: number; friday_bot: number; features_raw: number; features_used: number; one_class_svm_train_samples: number; friday_flows_identical_to_training_flows: number; results: { friday_full: Record<string, Det> } };
type Eda = { class_distribution: { file: string; label: string; records: number; percent_of_file: number }[]; data_quality: Record<string, number | string>[]; top_features: { feature: string; benign_median: number; bot_median: number; rank_auc_bot_gt_benign: number; separation: number }[] };
type RunM = { n_features: number; threshold: number; friday_test: { precision: number; recall: number; f1: number; false_positive_rate: number; roc_auc: number } };
type Boot = { delta_f1_mean: number; delta_f1_ci95: [number, number]; delta_recall_mean: number };
type Improve = { question: string; protocol: { friday_test: { flows: number; bot: number }; friday_validation: { flows: number } }; feature_selection: { selected_unsupervised: string[] }; runs: Record<string, Record<string, RunM>>; bootstrap_vs_baseline: Record<string, Record<string, Boot>>; bootstrap_resamples: number };
type Feat = { name: string; value: number; reference_benign_median: number; reference_bot_median: number };
type Replay = { record: { record_id: string; true_label: string; features: Feat[] }; prediction: { models: Record<string, { prediction: string; flagged_as_botnet: boolean; anomaly_score: number; outcome: string }> } };

const VARIANT: Record<string, string> = { baseline: "Baseline", feature_selection_only: "Feature selection only", threshold_only: "Threshold tuning only", improved: "Both (proposed)", label_assisted_exploratory: "Label-assisted (exploratory)" };
const slog = (x: number) => Math.sign(x) * Math.log10(1 + Math.abs(x));

export function BotnetPage({ go }: { go?: (id: string) => void }) {
  const [tab, setTab] = useState(0);
  const res = useJson<Results>(BASE + "results.json");
  const eda = useJson<Eda>(BASE + "eda.json");
  const imp = useJson<Improve>(BASE + "improvement.json");
  const rep = useJson<Replay[]>(BASE + "replay.json");
  const [cur, setCur] = useState<Replay | null>(null);
  const [scanning, setScanning] = useState(false);
  const [done, setDone] = useState(false);
  const [tally, setTally] = useState<Record<string, [number, number]>>({});

  const scan = (kind: "Bot" | "Benign") => {
    if (!rep.data) return;
    const pool = rep.data.filter((x) => x.record.true_label === kind);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    setCur(pick); setDone(false); setScanning(true);
    window.setTimeout(() => {
      setScanning(false); setDone(true);
      setTally((t) => {
        const n = { ...t };
        for (const [m, v] of Object.entries(pick.prediction.models)) {
          const ok = v.outcome === "true_positive" || v.outcome === "true_negative";
          const prev = n[m] || [0, 0]; n[m] = [prev[0] + (ok ? 1 : 0), prev[1] + 1];
        }
        return n;
      });
    }, 1300);
  };

  return (
    <div className="nm">
      <Head title="Botnet Detection" sub="Can a detector trained only on normal traffic spot botnet flows? Measured on 176,038 real flows." />
      <Tabs tabs={["Start here", "Results", "Can we improve it?", "Try it live", "What gives bots away"]} tab={tab} setTab={setTab} />
      <div className="nm-wrap">
        {tab === 0 && <HowItWorks scene="radar" steps={[{ label: "Learn", text: "Two detectors study 367,065 normal Monday flows." }, { label: "Scan", text: "Friday's 176,038 flows arrive. 1,437 of them are botnet flows hidden in normal traffic.", bad: true }, { label: "Score", text: "Each flow gets an anomaly score: how unlike normal traffic it looks." }, { label: "Verdict", text: "Scores past the threshold are flagged as botnet." }, { label: "Check", text: "Flags are compared with the true labels to measure how many bots were caught." }]} />}
        {tab === 0 && (res.data && eda.data ? (<>
          <BotnetExplainer />
          <Haystack r={res.data.results.friday_full as unknown as FullRes} />
          <Glossary />
          <div className="nm-kpis">
            <div className="nm-kpi"><div className="l">Normal flows to learn from</div><div className="v">{nf(res.data.monday_train_pool)}</div><div className="s">Monday, benign only</div></div>
            <div className="nm-kpi"><div className="l">Flows scanned (Friday)</div><div className="v">{nf(res.data.friday_total)}</div><div className="s">{nf(res.data.friday_benign)} benign</div></div>
            <div className="nm-kpi"><div className="l">Botnet flows hidden inside</div><div className="v">{nf(res.data.friday_bot)}</div><div className="s">{pc(res.data.friday_bot / res.data.friday_total, 2)} of traffic</div></div>
            <div className="nm-kpi"><div className="l">Features per flow</div><div className="v">{res.data.features_used}<span>of {res.data.features_raw}</span></div><div className="s">constant columns removed</div></div>
          </div>
          <div className="nm-grid2">
            <div className="nm-card"><h2>Mission</h2><div className="sub">Anomaly detectors learn what normal traffic looks like and flag anything different. Two were trained on Monday's normal traffic, then sent to find bots hidden in Friday's traffic.</div>
              <table><thead><tr><th>File</th><th>Label</th><th>Flows</th><th>Share</th></tr></thead><tbody>
                {eda.data.class_distribution.map((r) => <tr key={r.file + r.label}><td>{r.file}</td><td>{r.label}</td><td>{nf(r.records)}</td><td>{r.percent_of_file.toFixed(2)}%</td></tr>)}
              </tbody></table>
              <div className="nm-note">Only {nf(res.data.friday_flows_identical_to_training_flows)} Friday flows were identical to training flows, which is why the data was checked for overlap before scoring.</div></div>
            <div className="nm-card"><h2>Data quality scan</h2><div className="sub">Checked before any model saw the data.</div>
              <table><thead><tr><th>File</th><th>Rows</th><th>Missing</th><th>Infinite</th></tr></thead><tbody>
                {eda.data.data_quality.map((r) => <tr key={String(r.file)}><td>{String(r.file)}</td><td>{nf(r.rows)}</td><td>{nf(r.missing_values)}</td><td>{nf(r.infinite_values)}</td></tr>)}
              </tbody></table>
              <div className="nm-figgrid" style={{ marginTop: 12 }}><Fig src={BASE + "fig_class_distribution.png"} cap="Class distribution of the files used." /></div></div>
          </div></>) : <Missing />)}

        {tab === 1 && (res.data ? (<>
          <div className="nm-card"><h2>Result: the baseline detectors miss the botnet</h2><div className="sub">Scored on all {nf(res.data.friday_total)} Friday flows. Detectors learned from normal Monday traffic only.</div>
            <table><thead><tr><th>Detector</th><th>Precision</th><th>Recall</th><th>F1</th><th>ROC-AUC</th><th>False alarms</th><th>Bots caught</th></tr></thead><tbody>
              {Object.entries(res.data.results.friday_full).map(([m, d]) => <tr key={m}><td>{m}</td><td>{f3(d.precision)}</td><td>{f3(d.recall)}</td><td>{f3(d.f1)}</td><td>{f3(d.roc_auc)}</td><td>{pc(d.false_positive_rate, 2)}</td><td>{d.true_positives} of {d.true_positives + d.false_negatives}</td></tr>)}
            </tbody></table>
            <div className="nm-note">Both detectors reach 98% accuracy only because 99% of the traffic is normal. Isolation Forest finds no bots at all, and One-Class SVM finds {res.data.results.friday_full["One-Class SVM"].true_positives}. One-Class SVM's ROC-AUC is below 0.5, which means its scores rank bot flows as more normal than benign flows. Botnet flows in this dataset look very similar to normal ones.</div></div>
          <div className="nm-note">This is the hard test: detectors trained on Monday face a whole new day. The Model Comparison page tests many models, these two included, on held-out blocks of Friday instead, so the same detector can score differently there because the test is different. Run them yourself in Google Colab on the <button className="nm-btn" onClick={() => go?.("models")}>Model Comparison page</button>.</div>
          <div className="nm-figgrid">
            <Fig src={BASE + "fig_roc_curves.png"} cap="ROC curves. A curve under the diagonal ranks worse than chance." />
            <Fig src={BASE + "fig_confusion_matrices.png"} cap="Confusion matrices on all Friday flows." />
          </div></>) : <Missing />)}

        {tab === 2 && (imp.data ? (<>
          <div className="nm-card"><h2>Can we do better?</h2><div className="sub">{imp.data.question} Features were chosen without labels ({imp.data.feature_selection.selected_unsupervised.length} kept), then one alert threshold was tuned on {nf(imp.data.protocol.friday_validation.flows)} validation flows and tested on {nf(imp.data.protocol.friday_test.flows)} separate flows ({imp.data.protocol.friday_test.bot} bots).</div>
            <p className="bg-verdict"><b>What we tried:</b> two small fixes. (1) Keep only the traffic traits that vary most, so the detector looks at what matters. (2) Choose the alert threshold more carefully. Each row below is compared with the Baseline. A positive F1 change means better, but if the range in the last column includes 0, the gain could just be chance.</p>
            <table><thead><tr><th>Detector</th><th>Variant</th><th>Precision</th><th>Recall</th><th>F1</th><th>False alarms</th><th>F1 change vs baseline (95% range)</th></tr></thead><tbody>
              {Object.entries(imp.data.runs).flatMap(([m, vs]) => Object.entries(vs).map(([v, r]) => {
                const b = imp.data!.bootstrap_vs_baseline[m]?.[v];
                return <tr key={m + v}><td>{m}</td><td>{VARIANT[v] || v}</td><td>{f3(r.friday_test.precision)}</td><td>{f3(r.friday_test.recall)}</td><td>{f3(r.friday_test.f1)}</td><td>{pc(r.friday_test.false_positive_rate, 2)}</td>
                  <td>{b ? `${b.delta_f1_mean >= 0 ? "+" : ""}${b.delta_f1_mean.toFixed(3)} (${b.delta_f1_ci95[0].toFixed(3)} to ${b.delta_f1_ci95[1].toFixed(3)})` : "--"}</td></tr>;
              }))}
            </tbody></table>
            <div className="nm-note">Result: for Isolation Forest the combined change raises F1 from 0.000 to about 0.172, and the range excludes zero ({imp.data.bootstrap_resamples} bootstrap resamples). For One-Class SVM the range includes zero, so there is no measurable gain. The label-assisted row is exploratory because it picks features using labels.</div></div>
          <div className="nm-figgrid">
            <Fig src={BASE + "fig_improvement_metrics.png"} cap="Metrics for each variant." />
            <Fig src={BASE + "fig_improvement_threshold.png"} cap="How the alert threshold trades recall against false alarms." />
            <Fig src={BASE + "fig_improvement_pr_curves.png"} cap="Precision-recall curves." />
            <Fig src={BASE + "fig_improvement_cost.png"} cap="Training and scoring time." />
          </div></>) : <Missing />)}

        {tab === 3 && (
          <div className="nm-card"><h2>Live replay scanner</h2>
            <div className="sub">Pick a flow. Both saved detectors score it and the true label is revealed. This replays predictions the saved models made on held-out flows (150 botnet and 150 normal), so it works without a server.</div>
            <div className="nm-row"><button className="nm-btn" disabled={!rep.data || scanning} onClick={() => scan("Bot")}>Scan a botnet flow</button><button className="nm-btn ghost" disabled={!rep.data || scanning} onClick={() => scan("Benign")}>Scan a normal flow</button>{!rep.data && !rep.failed && <span className="nm-note">Loading flows…</span>}</div>
            {rep.failed && <div className="nm-note">Replay data is not available on this host.</div>}
            {cur && (
              <div style={{ marginTop: 14 }}>
                {scanning && <div className="nm-sc"><div className="beam" /></div>}
                {!scanning && <>
                  <div className="nm-note" style={{ marginTop: 0 }}>Flow <b className="nm-mono">{cur.record.record_id}</b> {done && <>· true label <span className={`pill ${cur.record.true_label === "Bot" ? "bad" : "ok"}`}>{cur.record.true_label.toUpperCase()}</span></>}</div>
                  {cur.record.features.map((f) => {
                    const v = [slog(f.value), slog(f.reference_benign_median), slog(f.reference_bot_median)];
                    const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
                    const pos = (x: number) => `${6 + ((x - lo) / span) * 88}%`;
                    return (
                      <div className="nm-feat" key={f.name}><span title={FEAT_PLAIN[f.name] ?? ""}>{f.name}{FEAT_PLAIN[f.name] && <small style={{ display: "block", opacity: 0.6, fontSize: 11, fontWeight: 400 }}>{FEAT_PLAIN[f.name]}</small>}</span>
                        <div className="t"><i style={{ left: pos(v[1]), background: "#00d8c8" }} title="normal median" /><i style={{ left: pos(v[2]), background: "#9b5de5" }} title="bot median" /><i style={{ left: pos(v[0]), background: "#fff", boxShadow: "0 0 8px #fff" }} title="this flow" /></div>
                        <span className="nm-mono">{f.value.toLocaleString("en-US", { maximumFractionDigits: 2 })}</span></div>
                    );
                  })}
                  <div className="nm-note">White marker = this flow. Teal = a typical normal flow. Purple = a typical botnet flow (log scale). If the white marker sits closer to purple than teal on many rows, the flow looks like a bot.</div>
                  <table style={{ marginTop: 10 }}><thead><tr><th>Detector</th><th>Verdict</th><th>Score</th><th>What it means</th></tr></thead><tbody>
                    {Object.entries(cur.prediction.models).map(([m, p]) => (
                      <tr key={m}><td>{m}</td><td>{p.flagged_as_botnet ? "Flagged as botnet" : "Normal"}</td><td className="nm-mono">{p.anomaly_score.toFixed(3)}</td>
                        <td><span className={`pill ${p.outcome === "true_positive" || p.outcome === "true_negative" ? "ok" : "bad"}`}>{p.outcome.replace("_", " ").toUpperCase()}</span> <span style={{ fontSize: 12, opacity: 0.8 }}>{OUTCOME_PLAIN[p.outcome] ?? ""}</span></td></tr>
                    ))}
                  </tbody></table></>}
              </div>
            )}
            {Object.keys(tally).length > 0 && <div className="nm-note">Session score: {Object.entries(tally).map(([m, [ok, n]]) => `${m} ${ok}/${n} correct`).join(" · ")}</div>}
          </div>
        )}

        {tab === 4 && (eda.data ? (
          <div className="nm-card"><h2>Features that separate bots from normal traffic</h2><div className="sub">Ranked by how differently bot flows behave. Rank AUC near 1 means bot values are usually higher, near 0 means usually lower.</div>
            <table><thead><tr><th>Feature (and what it means)</th><th>Normal median</th><th>Bot median</th><th>Rank AUC</th><th>Separation</th></tr></thead><tbody>
              {eda.data.top_features.map((t) => <tr key={t.feature}><td>{t.feature}{FEAT_PLAIN[t.feature] && <small style={{ display: "block", opacity: 0.65 }}>{FEAT_PLAIN[t.feature]}</small>}</td><td>{nf(t.benign_median)}</td><td>{nf(t.bot_median)}</td><td>{t.rank_auc_bot_gt_benign.toFixed(3)}</td>
                <td style={{ width: "26%" }}><div className="nm-bar2"><i style={{ width: `${t.separation * 100}%` }} /></div></td></tr>)}
            </tbody></table>
            <div className="nm-figgrid" style={{ marginTop: 14 }}><Fig src={BASE + "fig_feature_distributions.png"} cap="Distributions of the top features." /><Fig src={BASE + "fig_correlation_heatmap.png"} cap="Correlated features. Highly correlated ones were removed in the optimization step." /></div>
          </div>) : <Missing />)}
        <NextLinks go={go} items={[["models", "Model comparison"], ["ddos", "DoS / DDoS detection"], ["monitor", "Network monitor"]]} />
      </div>
    </div>
  );
}

/* ─────────────────────── Model comparison ─────────────────────── */
type M = { model: string; family: string; accuracy: number; precision: number; recall: number; f1: number; roc_auc: number; pr_auc: number; fpr: number; tn: number; fp: number; fn: number; tp: number; f1_ci_low: number; f1_ci_high: number; train_f1: number; fit_seconds: number; predict_seconds: number };
type MCData = { rows: number; bot_rows: number; train_rows: number; test_rows: number; train_bot: number; test_bot: number; bootstrap_resamples: number; best_model: string; block_size: number; models: M[] };
type SortKey = "f1" | "precision" | "recall" | "roc_auc" | "pr_auc" | "fpr" | "fit_seconds";

export function ModelsPage({ go }: { go?: (id: string) => void }) {
  const { data, failed } = useJson<MCData>(MC + "model_comparison.json");
  const [sort, setSort] = useState<SortKey>("f1");
  const [fam, setFam] = useState("all");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const colabOn = useModelData()?.kind === "colab";
  const rows = useMemo(() => {
    if (!data) return [];
    const list = data.models.filter((m) => fam === "all" || m.family === fam);
    return [...list].sort((x, y) => (sort === "fpr" || sort === "fit_seconds" ? x[sort] - y[sort] : y[sort] - x[sort]));
  }, [data, sort, fam]);
  if (failed) return <div className="nm"><Head title="Model Comparison" sub="Results not available on this host." /><div className="nm-wrap"><Missing /></div></div>;
  if (!data) return <div className="nm"><Head title="Model Comparison" sub="Loading results…" /></div>;
  const best = data.models.find((m) => m.model === data.best_model) || data.models[0];
  const ma = data.models.find((m) => m.model === a) || best;
  const mb = data.models.find((m) => m.model === b) || data.models[data.models.length - 1];
  const sup = data.models.filter((m) => m.family === "supervised classifier");
  const det = data.models.filter((m) => m.family !== "supervised classifier");
  const bestDet = det.reduce((x, y) => (y.f1 > x.f1 ? y : x), det[0]);
  const hiRecLowPrec = sup.filter((m) => m.recall >= 0.99 && m.precision < 0.5);
  const th = (k: SortKey, label: string) => <th className="sortable" onClick={() => setSort(k)} title="Sort">{label}{sort === k ? " ▾" : ""}</th>;
  const bar = (m: M) => (
    <svg width="120" height="14" viewBox="0 0 120 14" aria-label={`F1 range ${m.f1_ci_low.toFixed(3)} to ${m.f1_ci_high.toFixed(3)}`}>
      <rect x="0" y="5" width="120" height="4" rx="2" fill="#1a2548" />
      <rect x={m.f1_ci_low * 120} y="3" width={Math.max(3, (m.f1_ci_high - m.f1_ci_low) * 120)} height="8" rx="2" fill="#9b5de5" opacity=".8" />
      <circle cx={m.f1 * 120} cy="7" r="4" fill="#00d8c8" />
    </svg>
  );
  const Cmp = ({ m }: { m: M }) => (
    <div className="nm-card"><h2>{m.model}</h2><div className="sub">{m.family}</div>
      <table><tbody>
        <tr><td>F1 (95% range)</td><td>{f3(m.f1)} ({f3(m.f1_ci_low)} to {f3(m.f1_ci_high)})</td></tr>
        <tr><td>Precision / recall</td><td>{f3(m.precision)} / {f3(m.recall)}</td></tr>
        <tr><td>ROC-AUC / PR-AUC</td><td>{f3(m.roc_auc)} / {f3(m.pr_auc)}</td></tr>
        <tr><td>Botnet flows caught</td><td>{m.tp} of {m.tp + m.fn}</td></tr>
        <tr><td>False alarms</td><td>{nf(m.fp)} of {nf(m.fp + m.tn)} normal flows</td></tr>
        <tr><td>Train F1 / test F1</td><td>{f3(m.train_f1)} / {f3(m.f1)}</td></tr>
        <tr><td>Fit time</td><td>{m.fit_seconds.toFixed(2)} s</td></tr>
      </tbody></table></div>
  );
  return (
    <div className="nm">
      <Head title="Model Comparison" sub="Many models, one dataset, one split, one scoreboard. Run them yourself in Google Colab." />
      <div className="nm-wrap">
        <ColabTen />
        {!colabOn && (<>
        <HowItWorks scene="bars" steps={[{ label: "Split", text: "Flows are cut into time-ordered blocks, then split 70/30 by block." }, { label: "Train", text: `${data.models.length} models learn from the training blocks only.` }, { label: "Test", text: `Each model scores ${nf(data.test_rows)} flows it has never seen.` }, { label: "Measure", text: "Precision, recall, F1 and a 95% range are calculated for each." }, { label: "Rank", text: "The leaderboard sorts the models so the strongest and weakest stand out." }]} />
        <div className="nm-kpis">
          <div className="nm-kpi"><div className="l">Top model</div><div className="v" style={{ fontSize: 20 }}>{best.model}</div><div className="s">F1 {f3(best.f1)} ({f3(best.f1_ci_low)} to {f3(best.f1_ci_high)})</div></div>
          <div className="nm-kpi"><div className="l">Test flows</div><div className="v">{nf(data.test_rows)}</div><div className="s">{data.test_bot} botnet flows</div></div>
          <div className="nm-kpi"><div className="l">Trained on</div><div className="v">{nf(data.train_rows)}</div><div className="s">{data.train_bot} botnet flows</div></div>
          <div className="nm-kpi"><div className="l">Best normal-only detector</div><div className="v">{f3(bestDet.f1)}</div><div className="s">{bestDet.model} F1</div></div>
        </div>
        <BarRace models={data.models as unknown as MData["models"]} />
        <Recommend data={data as unknown as MData} />
        <div className="nm-card">
          <div className="nm-row" style={{ justifyContent: "space-between" }}><div><h2>Full results table</h2><div className="sub">Click a column to sort. The bar shows the 95% range of F1 from {data.bootstrap_resamples} resamples; the dot is the measured F1.</div></div>
            <select className="nm-sel" aria-label="Model family" value={fam} onChange={(e) => setFam(e.target.value)}><option value="all">All models</option><option value="supervised classifier">Supervised classifiers</option><option value="benign-only detector">Normal-only detectors</option></select></div>
          <div style={{ overflowX: "auto" }}><table><thead><tr><th>#</th><th>Model</th>{th("f1", "F1")}<th>F1 range</th>{th("precision", "Precision")}{th("recall", "Recall")}{th("roc_auc", "ROC-AUC")}{th("pr_auc", "PR-AUC")}{th("fpr", "False-alarm rate")}{th("fit_seconds", "Fit time")}</tr></thead><tbody>
            {rows.map((m, i) => <tr key={m.model} onClick={() => setA(m.model)} style={{ cursor: "pointer" }}><td>{i + 1}</td><td>{m.model}{m.family !== "supervised classifier" && <span className="pill na" style={{ marginLeft: 8 }}>NORMAL-ONLY</span>}</td><td><b>{f3(m.f1)}</b></td><td>{bar(m)}</td><td>{f3(m.precision)}</td><td>{f3(m.recall)}</td><td>{f3(m.roc_auc)}</td><td>{f3(m.pr_auc)}</td><td>{pc(m.fpr, 2)}</td><td>{m.fit_seconds.toFixed(2)} s</td></tr>)}
          </tbody></table></div>
          <div className="nm-note">Click a row to load it into the comparison below.</div>
        </div>
        <div className="nm-card"><div className="nm-row"><h2 style={{ margin: 0 }}>Head to head</h2>
          <select className="nm-sel" aria-label="Model A" value={ma.model} onChange={(e) => setA(e.target.value)}>{data.models.map((m) => <option key={m.model}>{m.model}</option>)}</select><span>vs</span>
          <select className="nm-sel" aria-label="Model B" value={mb.model} onChange={(e) => setB(e.target.value)}>{data.models.map((m) => <option key={m.model}>{m.model}</option>)}</select></div>
          <div className="nm-cmp" style={{ marginTop: 14 }}><Cmp m={ma} /><Cmp m={mb} /></div></div>
        <div className="nm-card"><h2>What the results say</h2><div className="sub">Generated from the measured numbers.</div>
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8, fontSize: 14 }}>
            <li>{best.model} scores the highest F1 ({f3(best.f1)}), with {best.fp} false alarms and {best.fn} missed botnet flows.</li>
            <li>The best model that learned from normal traffic only is {bestDet.model} at F1 {f3(bestDet.f1)}, compared with {f3(best.f1)} for the best supervised model. Labeled examples matter a great deal here.</li>
            {hiRecLowPrec.length > 0 && <li>{hiRecLowPrec.map((m) => m.model).join(" and ")} catch every botnet flow (recall 1.00) but with precision {hiRecLowPrec.map((m) => m.precision.toFixed(2)).join(" and ")}, so most of their alerts are false alarms.</li>}
            <li>Accuracy is above 96% for {data.models.filter((m) => m.accuracy > 0.96).length} models, including some that miss most bots, because botnet flows are under 1% of the data. F1 and PR-AUC are the fair measures here.</li>
            <li>{data.models.filter((m) => m.train_f1 - m.f1 > 0.05).map((m) => `${m.model} (train ${f3(m.train_f1)}, test ${f3(m.f1)})`).join(", ") || "No model"} show a train-to-test F1 gap above 0.05, a sign of fitting the training data too closely.</li>
          </ul></div>
        <div className="nm-figgrid">
          <Fig src={MC + "fig_mc_metrics.png"} cap="Test metrics for all models." />
          <Fig src={MC + "fig_mc_pr.png"} cap="Precision-recall curves." />
          <Fig src={MC + "fig_mc_roc.png"} cap="ROC curves." />
          <Fig src={MC + "fig_mc_train_test.png"} cap="Train versus test F1." />
          <Fig src={MC + "fig_mc_time.png"} cap="Fit time per model." />
          <Fig src={MC + "fig_mc_confusion_best.png"} cap={`Confusion matrix of ${best.model}.`} />
        </div>
        <div className="nm-card"><h2>Method and limits</h2>
          <div className="nm-note" style={{ marginTop: 0 }}>Flows from the Botnet-Friday file ({nf(data.rows)} flows, {nf(data.bot_rows)} botnet) were cut into time-ordered blocks of {nf(data.block_size)} and split by block, so near-identical neighbors cannot leak between training and test. Preprocessing was fitted on the training split only. The normal-only detectors here learned from the normal flows of that same training split, which differs from the Monday-trained detectors in the Botnet Detection module, so the two modules' numbers are not directly comparable. All results come from one day of one dataset, and CICIDS2017 is known to contain labeling errors, so treat the ranking of close models with caution.</div></div>
        </>)}
        <NextLinks go={go} items={[["botnet", "Botnet detection"], ["ddos", "DoS / DDoS detection"], ["threat", "Threat model"]]} />
      </div>
    </div>
  );
}
