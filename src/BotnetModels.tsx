import { useEffect, useRef, useState } from "react";
import type { MRow } from "./ModelGuide";

/* Chart pieces shared by the Model Comparison page (BotnetColab10.tsx). The scan animation draws outcomes from each
   model's measured recall and false-alarm rate. */

export const f3 = (n: number) => n.toFixed(3);
export const nf = (n: number) => n.toLocaleString("en-US");
export const SUP = "supervised classifier";

export const HOW: Record<string, string> = {
  "Logistic Regression": "Draws one straight dividing line between bot and normal flows by weighing every feature.",
  "Naive Bayes": "Multiplies simple per-feature probabilities, assuming the features do not influence each other.",
  "K-Nearest Neighbors": "Looks up the 5 most similar flows it has seen and lets them vote.",
  "Decision Tree": "Asks a chain of yes/no questions about a flow, such as 'is the smallest packet bigger than X?'.",
  "Random Forest": "Grows 200 different decision trees and lets them vote, which smooths out one tree's mistakes.",
  "Extra Trees": "Like a random forest, but with even more randomness when choosing questions, so it is fast and varied.",
  "Gradient Boosting": "Builds trees one after another, each fixing the previous ones' mistakes. Same idea as XGBoost.",
  "AdaBoost": "Builds many small trees and gives the flows it keeps getting wrong more weight each round.",
  "Linear SVM": "Finds the widest possible straight margin between bot and normal flows.",
  "Neural Network (MLP)": "A small network of artificial neurons (two layers of 64 and 32) that learns patterns from the features.",
  "Isolation Forest": "Learns from normal traffic only. Flows that random cuts isolate quickly are labeled unusual.",
  "One-Class SVM": "Learns from normal traffic only. Draws a boundary around normal and flags anything outside it.",
};

/* ── small SVG charts ── */
export function HBars({ rows, keys, colors }: { rows: MRow[]; keys: { k: "precision" | "recall" | "f1"; n: string }[]; colors: string[] }) {
  const W = 500, L = 210; const h = rows.length * (keys.length * 7 + 12) + 40;
  let y = 24;
  return (
    <svg viewBox={`0 0 ${W + L} ${h}`} className="bm-svg" role="img" aria-label="Precision, recall and F1 for every model">
      {keys.map((k, i) => <g key={k.k}><rect x={L + i * 110} y="4" width="11" height="11" fill={colors[i]} /><text x={L + 14 + i * 110} y="14" fontSize="14" fill="#b9c6e8">{k.n}</text></g>)}
      {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t}><line x1={L + t * (W - 20)} x2={L + t * (W - 20)} y1="22" y2={h - 22} stroke="rgba(255,255,255,.08)" /><text x={L + t * (W - 20)} y={h - 5} fontSize="14" textAnchor="middle" fill="#7f8db3">{t}</text></g>)}
      {rows.map((m) => { const top = y; y += keys.length * 7 + 12; return (
        <g key={m.model}><text x={L - 8} y={top + keys.length * 3.5 + 4} textAnchor="end" fontSize="14" fill="#e9f1ff">{m.model}</text>
          {keys.map((k, i) => <g key={k.k}><rect x={L} y={top + i * 7} width={Math.max(2, m[k.k] * (W - 20))} height="5.5" rx="2" fill={colors[i]} opacity={m.family === SUP ? 1 : 0.65}><title>{`${m.model} ${k.n} ${f3(m[k.k])}`}</title></rect></g>)}</g>); })}
    </svg>
  );
}
export function Scatter({ rows, sel, onSel }: { rows: MRow[]; sel: string; onSel: (m: string) => void }) {
  const W = 480, Hh = 360, P = 62;
  const X = (v: number) => P + v * (W - P - 14), Y = (v: number) => Hh - P - v * (Hh - P - 14);
  return (
    <svg viewBox={`0 0 ${W} ${Hh}`} className="bm-svg" role="img" aria-label="Precision versus recall for every model">
      {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t}><line x1={X(t)} x2={X(t)} y1={Y(0)} y2={Y(1)} stroke="rgba(255,255,255,.07)" /><line x1={X(0)} x2={X(1)} y1={Y(t)} y2={Y(t)} stroke="rgba(255,255,255,.07)" /><text x={X(t)} y={Hh - P + 16} fontSize="11.5" textAnchor="middle" fill="#7f8db3">{t}</text><text x={P - 6} y={Y(t) + 4} fontSize="11.5" textAnchor="end" fill="#7f8db3">{t}</text></g>)}
      <text x={W / 2} y={Hh - 6} fontSize="12.5" textAnchor="middle" fill="#b9c6e8">Recall: share of bots found →</text>
      <text transform={`translate(11 ${Hh / 2}) rotate(-90)`} fontSize="12.5" textAnchor="middle" fill="#b9c6e8">Precision: alarms that are real →</text>
      {(() => {
        const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
        const lab = new Map<string, { x: number; y: number; a: "start" | "end" }>();
        [...rows].sort((a, b) => (sel === b.model ? 1 : 0) - (sel === a.model ? 1 : 0)).forEach((m) => {
          if (!(sel === m.model || m.f1 > 0.9)) return;
          const w = m.model.length * 7.6, cx = X(m.recall), cy = Y(m.precision);
          const tries: { x: number; y: number; a: "start" | "end" }[] = [
            { x: cx + 10, y: cy - 8, a: "start" }, { x: cx + 10, y: cy + 18, a: "start" },
            { x: cx - 10, y: cy - 8, a: "end" }, { x: cx - 10, y: cy + 18, a: "end" },
            { x: cx + 10, y: cy - 24, a: "start" }, { x: cx - 10, y: cy + 34, a: "end" }];
          const box = (t: { x: number; y: number; a: "start" | "end" }) => ({ x0: t.a === "start" ? t.x : t.x - w, x1: t.a === "start" ? t.x + w : t.x, y0: t.y - 12, y1: t.y + 3 });
          const hit = (b: ReturnType<typeof box>) => placed.some((q) => b.x0 < q.x1 && b.x1 > q.x0 && b.y0 < q.y1 && b.y1 > q.y0);
          const pick = tries.find((t) => { const b = box(t); return !hit(b) && b.x0 > 2 && b.x1 < W - 2; }) ?? tries[0]!;
          placed.push(box(pick)); lab.set(m.model, pick);
        });
        return rows.map((m) => {
          const l = lab.get(m.model);
          return (
            <g key={m.model} onClick={() => onSel(m.model)} style={{ cursor: "pointer" }}>
              <circle cx={X(m.recall)} cy={Y(m.precision)} r={sel === m.model ? 9 : 6} fill={m.family === SUP ? "#38e8d0" : "#ffb86b"} stroke={sel === m.model ? "#fff" : "none"} strokeWidth="2" opacity=".9"><title>{`${m.model}: precision ${f3(m.precision)}, recall ${f3(m.recall)}`}</title></circle>
              {l && <text x={l.x} y={l.y} textAnchor={l.a} fontSize="11.5" fill="#e9f1ff">{m.model}</text>}
            </g>);
        });
      })()}
    </svg>
  );
}
export function ConfusionMini({ m, on, onSel }: { m: MRow; on: boolean; onSel: () => void }) {
  const cells = [[m.tn, "normal ok", "#2b4a6b"], [m.fp, "false alarm", "#ff6b6b"], [m.fn, "bot missed", "#ffb020"], [m.tp, "bot caught", "#3ddc97"]] as [number, string, string][];
  const mx = Math.log10(1 + Math.max(...cells.map((c) => c[0])));
  return (
    <button className={"bm-cm" + (on ? " on" : "")} onClick={onSel}>
      <b>{m.model}</b>
      <div className="bm-cmg">{cells.map(([v, t, c]) => <div key={t} title={`${t}: ${nf(v)}`} style={{ background: c, opacity: 0.25 + 0.75 * (Math.log10(1 + v) / (mx || 1)) }}><span>{nf(v)}</span></div>)}</div>
      <small>caught {m.tp}/{m.tp + m.fn} · {m.fp} false</small>
    </button>
  );
}
export function PairBars({ rows, a, b, na, nb, max, fmt, lab }: { lab?: (m: MRow) => string; rows: MRow[]; a: (m: MRow) => number; b?: (m: MRow) => number; na: string; nb?: string; max: number; fmt: (v: number) => string }) {
  return (
    <div className="bm-pb">
      <div className="bm-lg"><i style={{ background: "#7aa6d1" }} />{na}{b && <><i style={{ background: "#38e8d0", marginLeft: 14 }} />{nb}</>}</div>
      {rows.map((m) => (
        <div key={m.model} className="bm-pr"><span>{m.model}</span>
          <div><i style={{ width: `${Math.min(100, (a(m) / max) * 100)}%`, background: "#7aa6d1" }} />{b && <i style={{ width: `${Math.min(100, (b(m) / max) * 100)}%`, background: "#38e8d0" }} />}</div>
          <b>{lab ? lab(m) : fmt(b ? b(m) : a(m))}</b></div>))}
    </div>
  );
}

/* ── scan animation ── */
type Cell = "ok" | "fa" | "caught" | "missed";
function binom(n: number, p: number) { let k = 0; for (let i = 0; i < n; i++) if (Math.random() < p) k++; return k; }
export function Scan({ m }: { m: MRow }) {
  const N = 400, BOTS = 40;
  const [cells, setCells] = useState<Cell[] | null>(null); const [upto, setUpto] = useState(0);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) window.clearInterval(timer.current); }, []);
  const run = () => {
    const recall = m.tp / Math.max(1, m.tp + m.fn), fpr = m.fp / Math.max(1, m.fp + m.tn);
    const caught = binom(BOTS, recall), fa = binom(N - BOTS, fpr);
    const arr: Cell[] = [...Array<Cell>(caught).fill("caught"), ...Array<Cell>(BOTS - caught).fill("missed"), ...Array<Cell>(fa).fill("fa"), ...Array<Cell>(N - BOTS - fa).fill("ok")];
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j]!, arr[i]!]; }
    setCells(arr); setUpto(0); if (timer.current) window.clearInterval(timer.current);
    timer.current = window.setInterval(() => setUpto((u) => { if (u >= N) { if (timer.current) window.clearInterval(timer.current); return N; } return u + 8; }), 30);
  };
  const seen = cells ? cells.slice(0, upto) : [];
  const c = (t: Cell) => seen.filter((x) => x === t).length;
  return (
    <div className="bm-scan">
      <div className="nm-row"><button className="nm-btn" onClick={run}>Scan 400 flows with {m.model}</button><span className="bm-sm">40 of them are bots. Each flow below is one network conversation.</span></div>
      <div className="bm-grid" aria-label="Scan result">
        {Array.from({ length: N }, (_, i) => { const t = cells && i < upto ? cells[i] : null; return <i key={i} className={t ? "bm-" + t : ""} />; })}
      </div>
      <div className="bm-key"><span><i className="bm-caught" />bot caught {c("caught")}</span><span><i className="bm-missed" />bot missed {c("missed")}</span><span><i className="bm-fa" />false alarm {c("fa")}</span><span><i className="bm-ok" />normal, left alone {c("ok")}</span></div>
      <div className="nm-note">For honesty: this is not a new prediction. The flows are drawn at random using {m.model}'s measured results (it found {f3(m.recall)} of bots and raised false alarms on {(m.fp / Math.max(1, m.fp + m.tn) * 100).toFixed(2)}% of normal flows in the real test). Bots are exaggerated to 10% so you can see them; in the real test data they are only about {((m.tp + m.fn) / (m.tp + m.fn + m.fp + m.tn) * 100).toFixed(1)}%.</div>
    </div>
  );
}
