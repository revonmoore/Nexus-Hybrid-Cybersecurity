import { useEffect, useState } from "react";

/* Plain-English layer for the Botnet Detection page. Everything shown here is computed from the same
   results.json the page already loads. Nothing is invented. */

export type FullRes = Record<string, { samples: number; benign: number; bot: number; precision: number; recall: number; f1: number; roc_auc: number; true_positives: number; false_positives: number; false_negatives: number; true_negatives: number; false_positive_rate: number }>;
const nf = (n: number) => n.toLocaleString("en-US");

export const FEAT_PLAIN: Record<string, string> = {
  "PSH Flag Count": "how often the sender asked to deliver data right away",
  "Bwd IAT Min": "shortest pause between replies from the server",
  "Fwd Packet Length Min": "smallest packet the sender used",
  "Packet Length Min": "smallest packet in the whole conversation",
  "Packet Length Mean": "average packet size",
  "Avg Packet Size": "average packet size",
  "Init Fwd Win Bytes": "how much data the sender said it could accept at the start",
  "Avg Bwd Segment Size": "average size of the replies",
  "Bwd Packet Length Mean": "average size of the replies",
  "Protocol": "type of connection (TCP, UDP...)",
};

/* ── 1) Botnet explainer: four clickable steps ── */
const STEPS = [
  { t: "1. Infect", d: "Malware reaches ordinary computers and devices through a bad link, attachment or unpatched flaw. The owner usually notices nothing.", c: "#ffb020" },
  { t: "2. Phone home", d: "Each infected device (a bot) quietly contacts the attacker's command server every so often, like a heartbeat. This steady check-in is traffic a detector can see.", c: "#d56bff" },
  { t: "3. Take orders", d: "The attacker sends commands to every bot at once: send spam, steal data, or attack a target.", c: "#ff6b8a" },
  { t: "4. Attack together", d: "Thousands of bots act at the same moment. Together they can knock a service offline (a DDoS) or leak data, and each bot alone looks small.", c: "#ff4d6d" },
];
export function BotnetExplainer() {
  const [i, setI] = useState(0); const s = STEPS[i]!;
  useEffect(() => { const t = window.setInterval(() => setI((x) => (x + 1) % 4), 6500); return () => window.clearInterval(t); }, []);
  const bots = Array.from({ length: 9 }, (_, k) => ({ x: 62 + (k % 3) * 68, y: 92 + Math.floor(k / 3) * 62, r: Math.floor(k / 3) }));
  const zone = (on: boolean) => ({ fill: on ? `${s.c}14` : "rgba(255,255,255,.025)", stroke: on ? s.c : "rgba(255,255,255,.14)" });
  const NOTE = ["Malware spreads quietly", "Bots check in with their controller", "The controller gives orders", "Every bot attacks at the same moment"];
  return (
    <div className="nm-card">
      <h2>First, what is a botnet?</h2>
      <div className="sub">A botnet is a network of infected devices that an attacker controls remotely. Click a step, or let it play.</div>
      <div className="bg-steps">{STEPS.map((x, k) => <button key={k} className={"bg-step" + (i === k ? " on" : "")} style={{ "--c": x.c } as React.CSSProperties} onClick={() => setI(k)}>{x.t}</button>)}</div>
      <svg viewBox="0 0 640 300" className="bg-svg" role="img" aria-label={s.t}>
        <defs>
          <marker id="bgarr" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8z" fill={s.c} /></marker>
          <filter id="bgglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        <rect x="14" y="36" width="236" height="228" rx="14" strokeDasharray="5 6" {...zone(i <= 1)} />
        <rect x="270" y="36" width="120" height="228" rx="14" strokeDasharray="5 6" {...zone(i === 1 || i === 2)} />
        <rect x="410" y="36" width="216" height="228" rx="14" strokeDasharray="5 6" {...zone(i === 3)} />
        <text x="132" y="28" textAnchor="middle" fill="#8fa2c9" fontSize="12" fontFamily="monospace" letterSpacing="2">INFECTED BOTS</text>
        <text x="330" y="28" textAnchor="middle" fill="#8fa2c9" fontSize="12" fontFamily="monospace" letterSpacing="2">ATTACKER</text>
        <text x="518" y="28" textAnchor="middle" fill="#8fa2c9" fontSize="12" fontFamily="monospace" letterSpacing="2">TARGET</text>
        {i === 1 && bots.map((b, k) => <path key={"u" + k} d={`M${b.x + 20},${b.y} L282,150`} stroke={s.c} strokeOpacity=".35" strokeWidth="1.2" fill="none" strokeDasharray="3 5" />)}
        {i === 2 && bots.map((b, k) => <path key={"d" + k} d={`M378,150 L${b.x + 20},${b.y}`} stroke={s.c} strokeOpacity=".35" strokeWidth="1.2" fill="none" strokeDasharray="3 5" />)}
        {i === 3 && bots.map((b, k) => <path key={"a" + k} d={`M${b.x + 20},${b.y} Q340,${b.r === 0 ? 62 : 250} 462,150`} stroke={s.c} strokeOpacity=".3" strokeWidth="1.2" fill="none" />)}
        {i === 1 && bots.map((b, k) => <g key={"p" + k} filter="url(#bgglow)"><animateMotion dur="1.8s" begin={`${(k * 0.2).toFixed(1)}s`} repeatCount="indefinite" path={`M${b.x + 20},${b.y} L282,150`} /><circle r="6.5" fill={s.c} fillOpacity=".22" /><circle r="3.4" fill={s.c} stroke="#fff" strokeOpacity=".8" strokeWidth=".7" /><circle cx="-1" cy="-1" r="1.1" fill="#fff" /></g>)}
        {i === 2 && bots.map((b, k) => <g key={"q" + k} filter="url(#bgglow)"><animateMotion dur="1.8s" begin={`${(k * 0.2).toFixed(1)}s`} repeatCount="indefinite" rotate="auto" path={`M378,150 L${b.x + 20},${b.y}`} /><circle r="6.5" fill={s.c} fillOpacity=".2" /><polygon points="7,0 -4,-3.6 -1.4,0 -4,3.6" fill={s.c} stroke="#fff" strokeOpacity=".8" strokeWidth=".6" /></g>)}
        {i === 3 && bots.map((b, k) => [0, 0.45].map((o) => <g key={"x" + k + o} filter="url(#bgglow)"><animateMotion dur=".9s" begin={`${(k * 0.07 + o).toFixed(2)}s`} repeatCount="indefinite" path={`M${b.x + 20},${b.y} Q340,${b.r === 0 ? 62 : 250} 462,150`} /><g><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur=".8s" repeatCount="indefinite" /><polygon points="0,-6.5 1.8,-1.8 6.5,0 1.8,1.8 0,6.5 -1.8,1.8 -6.5,0 -1.8,-1.8" fill={s.c} stroke="#fff" strokeOpacity=".7" strokeWidth=".5" /></g></g>))}
        {bots.map((b, k) => { const inf = i >= 1 || i === 0; return (
          <g key={k}>
            {i === 0 && <circle cx={b.x} cy={b.y} r="18" fill="none" stroke={s.c} strokeWidth="1.5"><animate attributeName="r" values="16;30" dur="2.4s" begin={`${(k * 0.28).toFixed(2)}s`} repeatCount="indefinite" /><animate attributeName="opacity" values=".7;0" dur="2.4s" begin={`${(k * 0.28).toFixed(2)}s`} repeatCount="indefinite" /></circle>}
            <line x1={b.x} y1={b.y - 14} x2={b.x} y2={b.y - 20} stroke={inf && i > 0 ? "#ff4d6d" : "#6b7cb0"} strokeWidth="1.6" /><circle cx={b.x} cy={b.y - 22} r="2" fill={i > 0 ? "#ff4d6d" : "#6b7cb0"} />
            <rect x={b.x - 20} y={b.y - 14} width="40" height="28" rx="7" fill="#0c1430" stroke={i === 0 ? s.c : i >= 1 ? "#ff4d6d" : "#6b7cb0"} strokeWidth="1.8" filter={i >= 1 ? "url(#bgglow)" : undefined} />
            <rect x={b.x - 11} y={b.y - 5} width="7" height="7" rx="1.5" fill={i === 0 ? s.c : "#ffd24a"} /><rect x={b.x + 4} y={b.y - 5} width="7" height="7" rx="1.5" fill={i === 0 ? s.c : "#ffd24a"} />
          </g>); })}
        <g>
          <rect x="282" y="114" width="96" height="72" rx="12" fill="#0c1430" stroke={i === 1 || i === 2 ? s.c : "#6b7cb0"} strokeWidth="2.2" filter={i === 1 || i === 2 ? "url(#bgglow)" : undefined} />
          <path d="M318,134 a12,12 0 0 1 24,0" fill="none" stroke={i === 1 || i === 2 ? s.c : "#6b7cb0"} strokeWidth="2" /><path d="M312,134 a18,18 0 0 1 36,0" fill="none" stroke={i === 1 || i === 2 ? s.c : "#6b7cb0"} strokeWidth="1.4" opacity=".6" />
          <circle cx="330" cy="140" r="3" fill={i === 1 || i === 2 ? s.c : "#6b7cb0"} />
          <text x="330" y="162" textAnchor="middle" fill="#e9f1ff" fontSize="12" fontWeight="700" fontFamily="monospace">COMMAND</text><text x="330" y="177" textAnchor="middle" fill="#8fa2c9" fontSize="10" fontFamily="monospace">C2 server</text>
        </g>
        <g style={i === 3 ? { animation: "bgshake .35s linear infinite" } : undefined}>
          <rect x="468" y="96" width="100" height="108" rx="12" fill="#0c1430" stroke={i === 3 ? "#ff4d6d" : "#6b7cb0"} strokeWidth="2.2" filter={i === 3 ? "url(#bgglow)" : undefined} />
          {[0, 1, 2].map((r) => <g key={r}><rect x="480" y={108 + r * 24} width="76" height="16" rx="4" fill="#0a1020" stroke={i === 3 ? "#ff4d6d" : "#3b4a78"} strokeWidth="1" /><circle cx="490" cy={116 + r * 24} r="2.6" fill={i === 3 ? "#ff4d6d" : "#3ddc97"} /></g>)}
          <text x="518" y="192" textAnchor="middle" fill="#e9f1ff" fontSize="12" fontWeight="700" fontFamily="monospace">SERVER</text>
        </g>
        {i === 3 && <text x="518" y="226" textAnchor="middle" fill="#ff4d6d" fontSize="12" fontWeight="700" fontFamily="monospace">OVERLOADED</text>}
        <text x="320" y="288" textAnchor="middle" fill={s.c} fontSize="13" fontFamily="monospace">{NOTE[i]}</text>
      </svg>
      <p className="bg-cap" style={{ borderColor: s.c }}><b style={{ color: s.c }}>{s.t}.</b> {s.d}</p>
      <div className="nm-note"><b>Why this page exists:</b> step 2 is the opening. Bots talk to their controller in a recognisable pattern, so a detector can learn what <i>normal</i> traffic looks like and raise an alarm when a connection behaves differently.</div>
    </div>
  );
}

/* ── 2) The haystack: 1,000-dot grids built from the real numbers ── */
function Dots({ real, total, good, bad }: { real: number; total: number; good: string; bad: string }) {
  const n = 500; const on = total ? Math.round((real / total) * n) : 0; const atLeastOne = real > 0 && on === 0 ? 1 : on;
  return <div className="bg-dots" aria-hidden>{Array.from({ length: n }, (_, k) => <i key={k} style={{ background: k < atLeastOne ? good : bad, opacity: k < atLeastOne ? 1 : 0.35 }} />)}</div>;
}
export function Haystack({ r }: { r: FullRes }) {
  const names = Object.keys(r); const [m, setM] = useState(names[0]!); const d = r[m]!;
  const alarms = d.true_positives + d.false_positives;
  return (
    <div className="nm-card">
      <h2>The needle in the haystack</h2>
      <div className="sub">The detectors scanned {nf(d.samples)} real network flows (a flow is one conversation between two computers). Only {nf(d.bot)} were bots: about {((d.bot / d.samples) * 100).toFixed(1)}% of the traffic. Pick a detector.</div>
      <div className="nm-seg" style={{ marginBottom: 12 }}>{names.map((n) => <button key={n} className={m === n ? "on" : ""} onClick={() => setM(n)}>{n}</button>)}</div>
      <div className="nm-grid2">
        <div className="bg-q">
          <h3>When it rings the alarm, is it right?</h3>
          <Dots real={d.true_positives} total={alarms} good="#3ddc97" bad="#ff6b6b" />
          <p><b>{alarms ? ((d.true_positives / alarms) * 100).toFixed(1) : "0.0"}%</b> of its {nf(alarms)} alarms were real bots. <span className="bg-key"><i style={{ background: "#3ddc97" }} /> real bot <i style={{ background: "#ff6b6b" }} /> false alarm</span></p>
          <small>Each dot stands for 1 in {alarms ? Math.round(alarms / 500) || 1 : 1} alarms. This number is called <b>precision</b>.</small>
        </div>
        <div className="bg-q">
          <h3>Of all the real bots, how many did it find?</h3>
          <Dots real={d.true_positives} total={d.bot} good="#3ddc97" bad="#ffb020" />
          <p><b>{nf(d.true_positives)}</b> of {nf(d.bot)} bots found ({(d.recall * 100).toFixed(1)}%). <span className="bg-key"><i style={{ background: "#3ddc97" }} /> caught <i style={{ background: "#ffb020" }} /> missed</span></p>
          <small>Each dot stands for about {Math.round(d.bot / 500 * 10) / 10} bots. This number is called <b>recall</b>.</small>
        </div>
      </div>
      <p className="bg-verdict"><b>In plain English:</b> {d.true_positives === 0 ? `${m} did not catch a single bot, and it still raised ${nf(d.false_positives)} false alarms on normal traffic.` : `${m} caught ${nf(d.true_positives)} bots but missed ${nf(d.false_negatives)}, and raised ${nf(d.false_positives)} false alarms. Most of its alarms would send an analyst chasing normal traffic.`} Accuracy looks great ({((d.true_negatives + d.true_positives) / d.samples * 100).toFixed(1)}%) only because almost everything is normal, so always check recall and precision.</p>
    </div>
  );
}

/* ── 3) Glossary in everyday language ── */
const GLOSS: [string, string][] = [
  ["Flow", "One conversation between two computers: who talked, for how long, how much data. The detector never reads the message itself, only these measurements."],
  ["Anomaly detector", "A model that learns what normal looks like and flags anything unusual. It is trained only on normal traffic, so it has never seen a bot before."],
  ["Precision", "When the alarm goes off, how often is it a real bot? Low precision means analysts waste time on false alarms."],
  ["Recall", "Of all the real bots, how many were found? Low recall means attackers slip through."],
  ["False alarm", "Normal traffic wrongly flagged as a bot. Even 1% sounds small, but on 174,601 normal flows it is thousands of alarms."],
  ["F1 score", "One number that mixes precision and recall. 1.0 is perfect and 0 means nothing useful was found."],
  ["ROC-AUC", "How well the detector ranks bots above normal flows overall. 1.0 is perfect, 0.5 is a coin flip, and below 0.5 is worse than guessing."],
  ["Threshold", "The score above which an alarm is raised. Lowering it catches more bots but also raises more false alarms."],
];
export function Glossary() {
  const [open, setOpen] = useState<string | null>("Precision");
  return (
    <div className="nm-card">
      <h2>Words used on this page</h2>
      <div className="sub">Tap a term for a one-line explanation.</div>
      <div className="bg-gl">{GLOSS.map(([k, v]) => (
        <button key={k} className={"bg-g" + (open === k ? " on" : "")} onClick={() => setOpen(open === k ? null : k)}><b>{k}</b>{open === k && <span>{v}</span>}</button>))}</div>
    </div>
  );
}

/* ── 4) What each table row means during replay ── */
export const OUTCOME_PLAIN: Record<string, string> = {
  true_positive: "Caught: it is a bot and the detector flagged it.",
  true_negative: "Correct: normal traffic, left alone.",
  false_positive: "False alarm: normal traffic flagged as a bot.",
  false_negative: "Missed: it is a bot but the detector called it normal.",
};
