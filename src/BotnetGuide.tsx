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
  { t: "3. Take orders", d: "Like a queen bee directing the hive, the attacker sends commands to every bot at once: send spam, steal data, or attack a target.", c: "#ff6b8a" },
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
          <filter id="bgglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <pattern id="bggrid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#fff" strokeOpacity=".04" /></pattern>
          <linearGradient id="bgbot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1b2a5c" /><stop offset="1" stopColor="#0a1230" /></linearGradient>
          <radialGradient id="bgaura"><stop offset="0" stopColor={s.c} stopOpacity=".38" /><stop offset="1" stopColor={s.c} stopOpacity="0" /></radialGradient>
          <radialGradient id="bgheat"><stop offset="0" stopColor="#ff4d6d" stopOpacity=".5" /><stop offset="1" stopColor="#ff4d6d" stopOpacity="0" /></radialGradient>
        </defs>
        <rect x="0" y="0" width="640" height="300" fill="url(#bggrid)" />
        {[[14, 36, 236], [270, 36, 120], [410, 36, 216]].map(([zx, zy, zw], zi) => { const on = zi === 0 ? i <= 1 : zi === 1 ? i === 1 || i === 2 : i === 3, c = on ? s.c : "rgba(255,255,255,.22)", h = 228;
          return <g key={"z" + zi}><rect x={zx} y={zy} width={zw} height={h} rx="14" strokeDasharray="5 6" {...zone(on)} /><path d={`M${zx},${zy! + 12} v-12 h12 M${zx! + zw! - 12},${zy} h12 v12 M${zx! + zw!},${zy! + h - 12} v12 h-12 M${zx! + 12},${zy! + h} h-12 v-12`} fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" /></g>; })}
        {[[132, "INFECTED BOTS", i <= 1], [330, "ATTACKER", i === 1 || i === 2], [518, "TARGET", i === 3]].map(([lx, lt, on]) => <g key={lt as string}><text x={lx as number} y="28" textAnchor="middle" fill={on ? s.c : "#8fa2c9"} fontSize="12" fontFamily="monospace" letterSpacing="2">{lt as string}</text>{on && <circle cx={(lx as number) - (lt as string).length * 4.9 - 10} cy="24.5" r="2.4" fill={s.c}><animate attributeName="opacity" values="1;.2;1" dur="1.2s" repeatCount="indefinite" /></circle>}</g>)}
        {(i === 1 || i === 2) && <circle cx="330" cy="150" r="74" fill="url(#bgaura)"><animate attributeName="r" values="62;82;62" dur="2.6s" repeatCount="indefinite" /></circle>}
        {i === 3 && <circle cx="518" cy="150" r="92" fill="url(#bgheat)"><animate attributeName="r" values="70;100;70" dur=".9s" repeatCount="indefinite" /></circle>}
        {i === 1 && bots.map((b, k) => <path key={"u" + k} d={`M${b.x + 22},${b.y} L282,150`} stroke={s.c} strokeOpacity=".4" strokeWidth="1.2" fill="none" strokeDasharray="3 5"><animate attributeName="stroke-dashoffset" values="0;-16" dur="1s" repeatCount="indefinite" /></path>)}
        {i === 2 && bots.map((b, k) => <path key={"d" + k} d={`M378,150 L${b.x + 22},${b.y}`} stroke={s.c} strokeOpacity=".4" strokeWidth="1.2" fill="none" strokeDasharray="3 5"><animate attributeName="stroke-dashoffset" values="0;16" dur="1s" repeatCount="indefinite" /></path>)}
        {i === 3 && bots.map((b, k) => <path key={"a" + k} d={`M${b.x + 22},${b.y} Q340,${b.r === 0 ? 62 : 250} 462,150`} stroke={s.c} strokeOpacity=".28" strokeWidth="1.2" fill="none" />)}
        {i === 1 && bots.map((b, k) => [0.16, 0.1, 0.05, 0].map((o, j) => <circle key={"p" + k + j} r={5.2 - j * 1.1} fill={s.c} fillOpacity={0.2 + (3 - j) * 0.2} filter={j === 3 ? "url(#bgglow)" : undefined}><animateMotion dur="1.8s" begin={`${(k * 0.2 + o).toFixed(2)}s`} repeatCount="indefinite" path={`M${b.x + 22},${b.y} L282,150`} /></circle>))}
        {i === 2 && bots.map((b, k) => <g key={"q" + k} filter="url(#bgglow)"><animateMotion dur="1.8s" begin={`${(k * 0.2).toFixed(1)}s`} repeatCount="indefinite" rotate="auto" path={`M378,150 L${b.x + 22},${b.y}`} /><path d="M-16,0 L-4,-2.4 L-4,2.4z" fill={s.c} fillOpacity=".35" /><polygon points="8,0 -4,-4.2 -1.4,0 -4,4.2" fill={s.c} stroke="#fff" strokeOpacity=".85" strokeWidth=".6" /></g>)}
        {i === 3 && bots.map((b, k) => [0, 0.45].map((o) => <g key={"x" + k + o}>{[0.1, 0.05].map((l, j) => <circle key={j} r={4.4 - j * 1.4} fill="#ff4d6d" fillOpacity={0.3 - j * 0.1}><animateMotion dur=".9s" begin={`${(k * 0.07 + o + l).toFixed(2)}s`} repeatCount="indefinite" path={`M${b.x + 22},${b.y} Q340,${b.r === 0 ? 62 : 250} 462,150`} /></circle>)}<g filter="url(#bgglow)"><animateMotion dur=".9s" begin={`${(k * 0.07 + o).toFixed(2)}s`} repeatCount="indefinite" path={`M${b.x + 22},${b.y} Q340,${b.r === 0 ? 62 : 250} 462,150`} /><g><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur=".8s" repeatCount="indefinite" /><polygon points="0,-6.5 1.8,-1.8 6.5,0 1.8,1.8 0,6.5 -1.8,1.8 -6.5,0 -1.8,-1.8" fill="#ffb066" stroke="#fff" strokeOpacity=".8" strokeWidth=".5" /></g></g></g>))}
        {i === 3 && [0, 0.33, 0.66].map((o) => <circle key={"rp" + o} cx="466" cy="150" r="6" fill="none" stroke="#ff4d6d" strokeWidth="1.8"><animate attributeName="r" values="6;34" dur="1s" begin={`${o}s`} repeatCount="indefinite" /><animate attributeName="opacity" values=".85;0" dur="1s" begin={`${o}s`} repeatCount="indefinite" /></circle>)}
        {bots.map((b, k) => { const col = i === 0 ? s.c : i >= 1 ? "#ff4d6d" : "#6b7cb0", eye = i === 0 ? s.c : "#ffd24a", d0 = `${(k * 0.28).toFixed(2)}s`; return (
          <g key={k}>
            {i === 0 && <circle cx={b.x} cy={b.y} r="18" fill="none" stroke={s.c} strokeWidth="1.5"><animate attributeName="r" values="16;32" dur="2.4s" begin={d0} repeatCount="indefinite" /><animate attributeName="opacity" values=".7;0" dur="2.4s" begin={d0} repeatCount="indefinite" /></circle>}
            {i === 0 && [-10, 0, 10].map((dx, j) => <circle key={"s" + j} cx={b.x + dx} r="1.7" fill={s.c}><animate attributeName="cy" values={`${b.y - 8};${b.y - 36}`} dur="2.2s" begin={`${(k * 0.28 + j * 0.7).toFixed(2)}s`} repeatCount="indefinite" /><animate attributeName="opacity" values=".9;0" dur="2.2s" begin={`${(k * 0.28 + j * 0.7).toFixed(2)}s`} repeatCount="indefinite" /></circle>)}
            <line x1={b.x} y1={b.y - 15} x2={b.x} y2={b.y - 22} stroke={col} strokeWidth="1.6" /><circle cx={b.x} cy={b.y - 24} r="2.4" fill={col}>{i > 0 && <animate attributeName="r" values="2;3.6;2" dur="1.3s" begin={d0} repeatCount="indefinite" />}</circle>
            <rect x={b.x - 26} y={b.y - 5} width="5" height="11" rx="2" fill={col} fillOpacity=".7" /><rect x={b.x + 21} y={b.y - 5} width="5" height="11" rx="2" fill={col} fillOpacity=".7" />
            <rect x={b.x - 22} y={b.y - 15} width="44" height="31" rx="9" fill="url(#bgbot)" stroke={col} strokeWidth="1.8" filter={i >= 1 ? "url(#bgglow)" : undefined} />
            <rect x={b.x - 17} y={b.y - 11} width="34" height="15" rx="6" fill="#050a1c" stroke={col} strokeOpacity=".5" strokeWidth=".8" />
            {[-9, 3].map((dx) => <rect key={dx} x={b.x + dx} y={b.y - 8} width="6" height="8" rx="2" fill={eye}><animate attributeName="height" values="8;8;1.5;8" keyTimes="0;.9;.94;1" dur="3.6s" begin={d0} repeatCount="indefinite" /><animate attributeName="y" values={`${b.y - 8};${b.y - 8};${b.y - 4.5};${b.y - 8}`} keyTimes="0;.9;.94;1" dur="3.6s" begin={d0} repeatCount="indefinite" /></rect>)}
            <path d={`M${b.x - 6},${b.y + 9} v4 M${b.x - 2},${b.y + 9} v4 M${b.x + 2},${b.y + 9} v4 M${b.x + 6},${b.y + 9} v4`} stroke={col} strokeOpacity=".7" strokeWidth="1.2" strokeLinecap="round" />
            <rect x={b.x - 18} y={b.y - 14} width="36" height="4" rx="2" fill="#fff" fillOpacity=".07" />
          </g>); })}
        {(() => { const on = i === 1 || i === 2, col = on ? s.c : i === 3 ? "#ff4d6d" : "#6b7cb0", eye = on ? s.c : i === 3 ? "#ff4d6d" : "#8fa2c9"; return (
        <g>
          {[-1, 1].map((d) => <ellipse key={d} cx={330 + d * 24} cy="124" rx="15" ry="7" fill={col} fillOpacity={on ? 0.2 : 0.1} stroke={col} strokeOpacity=".5" strokeWidth=".8" transform={`rotate(${d * -28} ${330 + d * 24} 124)`}>{on && <animateTransform attributeName="transform" type="rotate" values={`${d * -28} ${330 + d * 24} 124;${d * -14} ${330 + d * 24} 124;${d * -28} ${330 + d * 24} 124`} dur=".35s" repeatCount="indefinite" />}</ellipse>)}
          {on && [14, 22, 30].map((r, j) => <path key={r} d={`M${330 - r},84 a${r},${r} 0 0 1 ${r * 2},0`} fill="none" stroke={s.c} strokeWidth="1.8" strokeLinecap="round"><animate attributeName="opacity" values="1;.1;1" dur="1.4s" begin={`${j * 0.22}s`} repeatCount="indefinite" /></path>)}
          <path d="M310,150 C307,122 316,103 330,103 C344,103 353,122 350,150 Z" fill="url(#bgbot)" stroke={col} strokeWidth="2" />
          <ellipse cx="330" cy="127" rx="10" ry="11.5" fill="#02050f" stroke={col} strokeOpacity=".4" strokeWidth=".8" />
          {[-4.6, 4.6].map((dx) => <rect key={dx} x={330 + dx - 2.8} y="124.5" width="5.6" height="3" rx="1.5" fill={eye} filter="url(#bgglow)"><animate attributeName="height" values="3;3;.6;3" keyTimes="0;.9;.94;1" dur="3.2s" repeatCount="indefinite" /></rect>)}
          <path d="M320,99 L322.5,89 L326.5,95 L330,86 L333.5,95 L337.5,89 L340,99 Z" fill="#ffd24a" stroke="#fff" strokeOpacity=".6" strokeWidth=".6" filter="url(#bgglow)" />
          {on && <polygon points="303,142 357,142 348,112 312,112" fill={s.c} fillOpacity=".1" />}
          <rect x="298" y="141" width="64" height="33" rx="4" fill="url(#bgbot)" stroke={col} strokeWidth="2" filter={on ? "url(#bgglow)" : undefined} />
          <path d="M330,149 l7,4 v8 l-7,4 l-7,-4 v-8 z" fill={col} fillOpacity={on ? 0.28 : 0.12} stroke={col} strokeWidth="1.4">{on && <animate attributeName="fill-opacity" values=".15;.55;.15" dur="1s" repeatCount="indefinite" />}</path>
          <path d="M292,178 H368 L363,174 H297 Z" fill="#0a1230" stroke={col} strokeWidth="1.4" strokeLinejoin="round" />
          {on && [0, 1, 2, 3, 4].map((k) => <rect key={k} x={304 + k * 12} y="175.8" width="6" height="1.6" rx=".8" fill={s.c}><animate attributeName="opacity" values="1;.15;1" dur={`${0.3 + k * 0.07}s`} repeatCount="indefinite" /></rect>)}
          <ellipse cx="301" cy="176" rx="6" ry="3.2" fill="#0a1230" stroke={col} strokeOpacity=".7" strokeWidth="1" /><ellipse cx="359" cy="176" rx="6" ry="3.2" fill="#0a1230" stroke={col} strokeOpacity=".7" strokeWidth="1" />
          <text x="330" y="204" textAnchor="middle" fill="#e9f1ff" fontSize="12" fontWeight="700" fontFamily="monospace">COMMAND</text><text x="330" y="219" textAnchor="middle" fill="#8fa2c9" fontSize="10" fontFamily="monospace">C2 server</text>
        </g>); })()}
        <g style={i === 3 ? { animation: "bgshake .35s linear infinite" } : undefined}>
          <rect x="468" y="96" width="100" height="108" rx="12" fill="url(#bgbot)" stroke={i === 3 ? "#ff4d6d" : "#6b7cb0"} strokeWidth="2.2" filter={i === 3 ? "url(#bgglow)" : undefined} />
          {[0, 1, 2].map((r) => <g key={r}><rect x="480" y={108 + r * 24} width="76" height="16" rx="4" fill="#0a1020" stroke={i === 3 ? "#ff4d6d" : "#3b4a78"} strokeWidth="1">{i === 3 && <animate attributeName="fill" values="#0a1020;#3a0f1c;#0a1020" dur=".5s" begin={`${r * 0.12}s`} repeatCount="indefinite" />}</rect><circle cx="490" cy={116 + r * 24} r="2.6" fill={i === 3 ? "#ff4d6d" : "#3ddc97"}><animate attributeName="opacity" values="1;.25;1" dur={i === 3 ? ".35s" : `${1.4 + r * 0.5}s`} repeatCount="indefinite" /></circle>{[0, 1, 2, 3].map((q) => <rect key={q} x={512 + q * 10} y={113 + r * 24} width="6" height="6" rx="1" fill={i === 3 ? "#ff4d6d" : "#3b4a78"} fillOpacity={i === 3 ? 0.8 : 0.5} />)}</g>)}
          <text x="518" y="192" textAnchor="middle" fill="#e9f1ff" fontSize="12" fontWeight="700" fontFamily="monospace">SERVER</text>
        </g>
        {i === 3 && <g><text x="518" y="226" textAnchor="middle" fill="#ff4d6d" fontSize="12" fontWeight="700" fontFamily="monospace"><animate attributeName="opacity" values="1;.35;1" dur=".6s" repeatCount="indefinite" />OVERLOADED</text>
          <rect x="478" y="236" width="80" height="7" rx="3.5" fill="#1a0f1c" stroke="#ff4d6d" strokeOpacity=".5" /><rect x="479" y="237" width="0" height="5" rx="2.5" fill="#ff4d6d"><animate attributeName="width" values="4;78;78" keyTimes="0;.8;1" dur="2.4s" repeatCount="indefinite" /></rect></g>}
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
      <h2>Key terms, in plain English</h2>
      <div className="sub">New to this? Tap any term to see what it means.</div>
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
