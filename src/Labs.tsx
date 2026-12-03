import { BitFighter } from "./LabsG";
import { asset } from "./base";
import { ThreatLive } from "./LabsF";
import { useEffect, useRef, useState, type ReactNode } from "react";
import "./labs.css";
import { Frame, useTick } from "./LabFrame";
import { TermAI, SimHub } from "./LabsA";
import { ThreatGame, ArchGate, DosGame } from "./LabsB";
import { MlLab, BotLab2 } from "./LabsC";

/* Hands-on labs that sit under each page header. Every lab is a live simulation computed in the browser. */

/* ───────── Threat model: drag threats on a risk grid, apply controls, fire attacks ───────── */
type T = { k: string; n: string; l: number; i: number; ctl: string; done: boolean };
const T0: T[] = [
  { k: "S", n: "Spoofing", l: 4, i: 4, ctl: "Passwords + MFA", done: false }, { k: "T", n: "Tampering", l: 3, i: 5, ctl: "Parameterized queries", done: false },
  { k: "R", n: "Repudiation", l: 3, i: 2, ctl: "Audit log", done: false }, { k: "I", n: "Info disclosure", l: 4, i: 5, ctl: "Role-based access", done: false },
  { k: "D", n: "Denial of service", l: 5, i: 3, ctl: "Rate limiting", done: false }, { k: "E", n: "Elevation", l: 2, i: 5, ctl: "Least privilege", done: false },
];
const sc = (t: T) => (t.done ? Math.max(1, t.l - 2) : t.l) * t.i;
const rc = (s: number) => (s >= 15 ? "#ff3b5c" : s >= 8 ? "#ffa23d" : s >= 4 ? "#ffd24a" : "#3dffa0");
export function ThreatLab() {
  const [ts, setTs] = useState(T0); const [sel, setSel] = useState(0); const [msg, setMsg] = useState("Click a threat, then click a grid square to move it. Apply its control and watch the score fall."); const [hit, setHit] = useState<number | null>(null);
  const total = ts.reduce((a, t) => a + sc(t), 0), max = ts.length * 25;
  const place = (l: number, i: number) => setTs((p) => p.map((t, x) => (x === sel ? { ...t, l, i } : t)));
  const fire = () => { const x = Math.floor(Math.random() * ts.length), t = ts[x]!; setHit(x); setTimeout(() => setHit(null), 900); setMsg(t.done ? `${t.n} attempt blocked by ${t.ctl}.` : `${t.n} succeeded. Risk ${sc(t)}/25. Apply "${t.ctl}" to stop it.`); };
  const t = ts[sel]!;
  return (
    <Frame eyebrow="Try it" title="Rate the risk. Add the control. Launch the attack.">
      <div className="lb-threat">
        <div className="tl-grid" role="grid" aria-label="Likelihood by impact">
          {Array.from({ length: 25 }, (_, n) => { const i = 5 - Math.floor(n / 5), l = (n % 5) + 1; return <button key={n} className="tl-cell" style={{ background: rc(l * i) + "26" }} onClick={() => place(l, i)} aria-label={`likelihood ${l} impact ${i}`}>{l * i}</button>; })}
          {ts.map((x, n) => { const l = x.done ? Math.max(1, x.l - 2) : x.l; return <button key={x.k} className={"tl-chip" + (n === sel ? " on" : "") + (hit === n ? (x.done ? " blk" : " hit") : "")} style={{ left: `calc(${(l - 1) * 20}% + ${(n % 3) * 18 + 8}px)`, top: `calc(${(5 - x.i) * 20}% + ${Math.floor(n / 3) * 24 + 8}px)`, background: rc(sc(x)) }} onClick={() => setSel(n)} title={x.n}>{x.k}</button>; })}
          <span className="tl-axis x">likelihood →</span><span className="tl-axis y">impact →</span>
        </div>
        <div className="tl-side">
          <div className="tl-total"><small>Total risk</small><b style={{ color: rc((total / max) * 25) }}>{total}</b><i><u style={{ width: (total / max) * 100 + "%", background: rc((total / max) * 25) }} /></i></div>
          <div className="tl-sel"><b>{t.n}</b><span>Risk {sc(t)} / 25</span>
            <button className={"lb-btn" + (t.done ? " ok" : "")} onClick={() => setTs((p) => p.map((q, x) => (x === sel ? { ...q, done: !q.done } : q)))}>{t.done ? "✓ " : ""}{t.ctl}</button></div>
          <button className="lb-btn red" onClick={fire}>Launch a random attack</button>
          <button className="lb-btn ghost" onClick={() => { setTs(T0); setMsg("Reset."); }}>Reset</button>
          <p className="lb-out" aria-live="polite">{msg}</p>
        </div>
      </div>
    </Frame>
  );
}

/* ───────── Secure architecture: send a request through four layers ───────── */
const LAYERS = [{ id: "host", n: "Hosting", d: "CSP + security headers" }, { id: "api", n: "API", d: "Validation, rate limit, auth" }, { id: "db", n: "Database", d: "Parameterized queries" }, { id: "br", n: "Browser", d: "Output escaping" }];
const REQS: { id: string; n: string; stops: string[]; cls: string }[] = [
  { id: "ok", n: "Normal login", stops: [], cls: "g" }, { id: "sql", n: "SQL injection", stops: ["api", "db"], cls: "r" }, { id: "xss", n: "XSS script", stops: ["api", "host", "br"], cls: "r" },
  { id: "flood", n: "500 requests/s", stops: ["api"], cls: "r" }, { id: "cookie", n: "Stolen session", stops: ["host", "api"], cls: "r" },
];
export function ArchLab() {
  const [on, setOn] = useState<Record<string, boolean>>({ host: true, api: true, db: true, br: true });
  const [run, setRun] = useState<{ req: string; step: number; stop: string | null } | null>(null); const timer = useRef(0);
  const send = (id: string) => {
    clearTimeout(timer.current); const r = REQS.find((x) => x.id === id)!; const order = ["host", "api", "db", "br"]; const stop = order.find((l) => on[l] && r.stops.includes(l)) ?? null; const end = stop ? order.indexOf(stop) : 4;
    let s = -1; const go = () => { s++; setRun({ req: id, step: s, stop: s >= end ? stop : null }); if (s < Math.min(end, 4)) timer.current = window.setTimeout(go, 650); }; go();
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const done = run && (run.stop !== null || run.step >= 4); const bad = run && REQS.find((x) => x.id === run.req)!.cls === "r";
  return (
    <Frame eyebrow="Try it" title="Send a request. See which layer stops it.">
      <div className="ar-btns">{REQS.map((r) => <button key={r.id} className={"lb-btn " + (r.cls === "r" ? "red" : "ok")} onClick={() => send(r.id)}>{r.n}</button>)}</div>
      <div className="ar-flow">
        <div className="ar-src">{run ? REQS.find((x) => x.id === run.req)!.n : "request"}</div>
        {LAYERS.map((l, n) => { const here = run && run.step === n, stopped = run?.stop === l.id; return (
          <div key={l.id} className={"ar-layer" + (on[l.id] ? "" : " off") + (here ? " here" : "") + (stopped ? " stop" : "") + (run && run.step > n && !stopped ? " pass" : "")}>
            <b>{l.n}</b><small>{l.d}</small><label><input type="checkbox" checked={on[l.id]} onChange={(e) => setOn({ ...on, [l.id]: e.target.checked })} /><i />{on[l.id] ? "ON" : "OFF"}</label>{stopped && <em>BLOCKED</em>}
          </div>); })}
      </div>
      <p className={"lb-out big " + (done ? (run!.stop ? "good" : bad ? "bad" : "good") : "")} aria-live="polite">{!run ? "Pick a request above. Then switch layers off and send it again." : !done ? "Travelling through the layers…" : run.stop ? `Stopped at the ${LAYERS.find((l) => l.id === run.stop)!.n} layer.` : bad ? "It got through. Turn a layer back on." : "Allowed. Legitimate traffic is never blocked."}</p>
    </Frame>
  );
}

/* ───────── DoS: live traffic chart with a baseline+4σ detector and a limiter ───────── */
export function DosLab() {
  const cv = useRef<HTMLCanvasElement>(null); const st = useRef({ mode: "", t: 0, mit: true });
  const [mit, setMit] = useState(true); const [info, setInfo] = useState({ rate: 0, served: 0, state: "Normal", dropped: 0 });
  st.current.mit = mit;
  useEffect(() => {
    const c = cv.current!; const ctx = c.getContext("2d")!; const dpr = Math.min(2, devicePixelRatio || 1);
    const fit = () => { const r = c.getBoundingClientRect(); c.width = r.width * dpr; c.height = 260 * dpr; }; fit(); addEventListener("resize", fit);
    const N = 120; const rate: number[] = Array(N).fill(45), served: number[] = Array(N).fill(45); let mean = 45, vr = 30, flagged = false, drop = 0, vis = true, last = 0, raf = 0;
    const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }); io.observe(c);
    const frame = (now: number) => { raf = requestAnimationFrame(frame); if (!vis || now - last < 90) return; last = now; const s = st.current; s.t++;
      let r = 45 + (Math.random() - 0.5) * 16; if (s.mode === "spike") { const k = s.t % 40; r += k < 14 ? 300 : 0; if (s.t > 1 && k === 39) s.mode = ""; } if (s.mode === "flood") r += 380 + Math.random() * 60; if (s.mode === "ramp") r += Math.min(420, (s.t % 100) * 6);
      if (s.mode === "ramp" && s.t % 100 === 99) s.mode = "";
      const thr = Math.max(20, mean + 4 * Math.max(6, Math.sqrt(vr))); if (r <= thr) { mean = mean * 0.95 + r * 0.05; vr = vr * 0.95 + (r - mean) ** 2 * 0.05; }
      flagged = r > thr; const sv = flagged && s.mit ? 20 + Math.random() * 6 : Math.min(r, 160); if (flagged && s.mit) drop += r - sv;
      rate.push(r); rate.shift(); served.push(sv); served.shift();
      const w = c.width, h = c.height, y = (v: number) => h - 14 * dpr - (v / 520) * (h - 30 * dpr), x = (i: number) => (i / (N - 1)) * w; ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(255,255,255,.07)"; ctx.lineWidth = 1; for (let g = 0; g <= 4; g++) { ctx.beginPath(); ctx.moveTo(0, y(g * 130)); ctx.lineTo(w, y(g * 130)); ctx.stroke(); }
      ctx.setLineDash([8 * dpr, 6 * dpr]); ctx.strokeStyle = "#ffd24a"; ctx.beginPath(); ctx.moveTo(0, y(thr)); ctx.lineTo(w, y(thr)); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = "#ffd24a"; ctx.font = `${11 * dpr}px Inter,sans-serif`; ctx.fillText("detector limit (baseline + 4σ)", 8 * dpr, y(thr) - 6 * dpr);
      ctx.beginPath(); rate.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)))); ctx.strokeStyle = "#ff4d6d"; ctx.lineWidth = 2 * dpr; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, y(0)); served.forEach((v, i) => ctx.lineTo(x(i), y(v))); ctx.lineTo(w, y(0)); ctx.closePath(); ctx.fillStyle = "rgba(56,232,208,.28)"; ctx.fill(); ctx.beginPath(); served.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)))); ctx.strokeStyle = "#38e8d0"; ctx.stroke();
      if (s.t % 3 === 0) setInfo({ rate: Math.round(r), served: Math.round(sv), state: flagged ? (s.mit ? "Attack throttled" : "SERVER OVERLOADED") : "Normal", dropped: Math.round(drop / 10) });
    };
    raf = requestAnimationFrame(frame); return () => { cancelAnimationFrame(raf); removeEventListener("resize", fit); io.disconnect(); };
  }, []);
  const go = (m: string) => { st.current.mode = m; st.current.t = 0; };
  return (
    <Frame eyebrow="Try it" title="Hit the server with traffic. The limiter reacts in real time.">
      <div className="ar-btns"><button className="lb-btn red" onClick={() => go("spike")}>Sudden spike</button><button className="lb-btn red" onClick={() => go("flood")}>Sustained flood</button><button className="lb-btn red" onClick={() => go("ramp")}>Slow ramp-up</button><button className="lb-btn ghost" onClick={() => go("")}>Stop</button>
        <label className={"lb-sw" + (mit ? " on" : "")}><input type="checkbox" checked={mit} onChange={(e) => setMit(e.target.checked)} /><i /><b>Limiter {mit ? "ON" : "OFF"}</b></label></div>
      <canvas ref={cv} className="ds-cv" />
      <div className="ds-stats"><div><small>Arriving</small><b className="r">{info.rate}/s</b></div><div><small>Served</small><b className="g">{info.served}/s</b></div><div><small>Status</small><b className={info.state === "Normal" ? "g" : info.state.startsWith("SERVER") ? "r" : "y"}>{info.state}</b></div><div><small>Requests dropped</small><b>{info.dropped}</b></div></div>
    </Frame>
  );
}

/* ───────── XSS: type a payload and see what each defense does ───────── */
const SIG: [string, RegExp][] = [["script tag", /<\s*script/i], ["event handler", /\bon\w+\s*=/i], ["javascript: link", /javascript\s*:/i], ["iframe / embed", /<\s*(iframe|embed|object)/i], ["image onerror trick", /<\s*img[^>]*src/i]];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export function XssLab() {
  const [v, setV] = useState('<img src=x onerror="steal(document.cookie)">'); const hits = SIG.filter(([, r]) => r.test(v)).map(([n]) => n);
  return (
    <Frame eyebrow="Try it" title="Type a payload. Watch each defense deal with it.">
      <input className="xs-in" value={v} onChange={(e) => setV(e.target.value)} aria-label="Payload" spellCheck={false} />
      <div className="ar-btns">{["<script>alert(1)</script>", '<img src=x onerror="steal(document.cookie)">', "javascript:alert(1)", "Hello, nice site!"].map((p) => <button key={p} className="lb-btn ghost" onClick={() => setV(p)}>{p.length > 24 ? p.slice(0, 22) + "…" : p}</button>)}</div>
      <div className="xs-grid">
        <div className={"xs-box " + (hits.length ? "bad" : "good")}><small>1 · No protection</small><div className="xs-out">{hits.length ? <><b>Would execute in the visitor's browser</b><span>Cookies and sessions could be stolen.</span></> : <span>{v || "nothing typed"}</span>}</div></div>
        <div className={"xs-box " + (hits.length ? "warn" : "good")}><small>2 · Input validation</small><div className="xs-out">{hits.length ? <><b>Rejected</b><span>Matched: {hits.join(", ")}</span></> : <b>Accepted</b>}</div></div>
        <div className="xs-box good"><small>3 · Output escaping</small><div className="xs-out"><code>{esc(v) || "…"}</code><span>Shown as harmless text.</span></div></div>
        <div className={"xs-box " + (hits.length ? "good" : "good")}><small>4 · Content-Security-Policy</small><div className="xs-out">{hits.length ? <><b>Inline script blocked</b><span>The browser refuses to run it even if it got through.</span></> : <b>Nothing to block</b>}</div></div>
      </div>
    </Frame>
  );
}

/* ───────── Botnet: infect hosts, then try to hide the beacon with jitter ───────── */
type H = { x: number; y: number; inf: boolean; next: number; beats: number[]; flag: boolean };
const mkH = (): H[] => Array.from({ length: 12 }, (_, i) => ({ x: 10 + (i % 4) * 19 + (i % 2) * 3, y: 22 + Math.floor(i / 4) * 30, inf: false, next: 0, beats: [], flag: false }));
export function BotLab() {
  const hs = useRef<H[]>(mkH()); const [jit, setJit] = useState(0); const jr = useRef(0); jr.current = jit; const [det, setDet] = useState(true); const dr = useRef(true); dr.current = det; const pk = useRef<{ h: number; t: number }[]>([]);
  useTick(70); const now = performance.now();
  for (let i = 0; i < hs.current.length; i++) { const h = hs.current[i]!; if (h.inf && now >= h.next) { h.beats.push(now); h.beats = h.beats.slice(-8); pk.current.push({ h: i, t: now }); h.next = now + 2000 * (1 + (Math.random() * 2 - 1) * jr.current); if (h.beats.length >= 5 && dr.current) { const d = h.beats.slice(1).map((b, k) => b - h.beats[k]!), m = d.reduce((a, b) => a + b, 0) / d.length, sd = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / d.length); h.flag = sd / m < 0.18; } } if (!dr.current) h.flag = false; }
  pk.current = pk.current.filter((p) => now - p.t < 900);
  const infected = hs.current.filter((h) => h.inf).length, flagged = hs.current.filter((h) => h.flag).length;
  return (
    <Frame eyebrow="Try it" title="Infect machines. Then try to hide from the detector.">
      <div className="bt-wrap">
        <svg viewBox="0 0 100 100" className="bt-svg" role="img" aria-label="Network of hosts that can be infected">
          <g stroke="rgba(255,255,255,.1)">{hs.current.map((h, i) => <line key={i} x1={h.x} y1={h.y} x2="90" y2="50" />)}</g>
          {pk.current.map((p, i) => { const h = hs.current[p.h]!, k = Math.min(1, (now - p.t) / 900); return <circle key={i} cx={h.x + (90 - h.x) * k} cy={h.y + (50 - h.y) * k} r="1.8" fill="#ff7a45" />; })}
          {hs.current.map((h, i) => <g key={i} onClick={() => { h.inf = !h.inf; h.next = performance.now() + 300; h.beats = []; h.flag = false; }} style={{ cursor: "pointer" }}><circle cx={h.x} cy={h.y} r="5.2" fill="#0b1226" stroke={h.flag ? "#ffd24a" : h.inf ? "#ff4d6d" : "#38e8d0"} strokeWidth="1.5" />{h.inf && <circle cx={h.x} cy={h.y} r="5.2" fill="none" stroke={h.flag ? "#ffd24a" : "#ff4d6d"} strokeWidth=".6" opacity=".7"><animate attributeName="r" values="5;11" dur="1.8s" repeatCount="indefinite" /><animate attributeName="opacity" values=".7;0" dur="1.8s" repeatCount="indefinite" /></circle>}<text x={h.x} y={h.y + 1.3} textAnchor="middle" fontSize="3.6" fill="#e9f1ff">{h.flag ? "✕" : h.inf ? "!" : i + 1}</text></g>)}
          <rect x="82" y="40" width="16" height="20" rx="3" fill="#2a0f18" stroke="#ff4d6d" /><text x="90" y="52" textAnchor="middle" fontSize="4" fill="#ff9aab">C2</text>
        </svg>
        <div className="bt-side">
          <div className="tl-total"><small>Infected</small><b className="r">{infected}</b></div>
          <div className="tl-total"><small>Caught by detector</small><b className="g">{flagged}</b></div>
          <label className="bt-jit">Beacon jitter (evasion)<input type="range" min={0} max={0.6} step={0.05} value={jit} onChange={(e) => { setJit(Number(e.target.value)); hs.current.forEach((h) => { h.beats = []; h.flag = false; }); }} /><span>{Math.round(jit * 100)}%</span></label>
          <label className={"lb-sw" + (det ? " on" : "")}><input type="checkbox" checked={det} onChange={(e) => setDet(e.target.checked)} /><i /><b>Detector {det ? "ON" : "OFF"}</b></label>
          <p className="lb-out">Click hosts to infect them. Infected machines call home on a timer. The detector flags machines whose timing is too regular. Raise the jitter and see how attackers dodge it.</p>
        </div>
      </div>
    </Frame>
  );
}

/* ───────── Phishing spotter ───────── */
const MAILS = [
  { from: "security@paypa1-support.com", subj: "Your account is suspended. Act within 1 hour!", body: "Click here to verify your password now or your funds will be frozen.", phish: true, why: "Look-alike domain (paypa1), panic deadline and a request for your password." },
  { from: "registrar@kean.edu", subj: "Spring course registration opens Monday", body: "Log in through the student portal you normally use to view your registration time.", phish: false, why: "Real domain, no urgency, tells you to use the portal you already know." },
  { from: "it-helpdesk@company-reset.net", subj: "Mandatory password reset", body: "Download the attached HELPDESK_FIX.exe and run it to keep your mailbox.", phish: true, why: "Unknown domain and a request to run an attached program. IT never does this." },
  { from: "orders@amazon.com", subj: "Your order has shipped", body: "Track it from the Orders page in your account. No action needed.", phish: false, why: "Expected message, nothing asked of you, track from the site itself." },
];
export function PhishLab() {
  const [i, setI] = useState(0), [ans, setAns] = useState<(boolean | null)[]>(MAILS.map(() => null)); const m = MAILS[i]!; const a = ans[i]; const score = ans.filter((x, k) => x === MAILS[k]!.phish).length;
  return (
    <Frame eyebrow="Try it" title="Phish or legit? Make the call.">
      <div className="ph-mail"><div className="ph-h"><b>From:</b> {m.from}</div><div className="ph-h"><b>Subject:</b> {m.subj}</div><p>{m.body}</p></div>
      {a === null ? <div className="ar-btns"><button className="lb-btn red" onClick={() => setAns(ans.map((x, k) => (k === i ? true : x)))}>Report as phishing</button><button className="lb-btn ok" onClick={() => setAns(ans.map((x, k) => (k === i ? false : x)))}>Looks safe</button></div>
        : <div className="ar-btns"><p className={"lb-out big " + (a === m.phish ? "good" : "bad")}>{a === m.phish ? "Correct. " : "Not quite. "}{m.why}</p>{i < MAILS.length - 1 ? <button className="lb-btn" onClick={() => setI(i + 1)}>Next email</button> : <button className="lb-btn" onClick={() => { setAns(MAILS.map(() => null)); setI(0); }}>Play again ({score}/{MAILS.length})</button>}</div>}
      <div className="ph-dots">{MAILS.map((_, k) => <i key={k} className={ans[k] === null ? (k === i ? "cur" : "") : ans[k] === MAILS[k]!.phish ? "ok" : "no"} />)}</div>
    </Frame>
  );
}


/* ───────── Model comparison: re-rank the real results by any metric ───────── */
type MM = { model: string; family: string; precision: number; recall: number; f1: number; roc_auc: number; pr_auc: number; fpr: number; fit_seconds: number; f1_ci_low: number; f1_ci_high: number; tp: number; fn: number; fp: number; tn: number };
const METS: [keyof MM, string, boolean][] = [["f1", "F1", false], ["precision", "Precision", false], ["recall", "Recall", false], ["roc_auc", "ROC-AUC", false], ["fpr", "False alarms", true], ["fit_seconds", "Training time", true]];
export function ModelLab() {
  const [rows, setRows] = useState<MM[] | null>(null); const [fail, setFail] = useState(false); const [met, setMet] = useState<keyof MM>("f1"); const [sel, setSel] = useState<string | null>(null); const [grow, setGrow] = useState(true);
  useEffect(() => { fetch(asset("/research-data/model-comparison/model_comparison.json")).then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => setRows(d.models)).catch(() => setFail(true)); }, []);
  useEffect(() => { setGrow(false); const id = setTimeout(() => setGrow(true), 60); return () => clearTimeout(id); }, [met]);
  if (fail) return null; if (!rows) return <Frame eyebrow="Try it" title="Loading the leaderboard…"><div /></Frame>;
  const low = METS.find((m) => m[0] === met)![2]; const sorted = [...rows].sort((a, b) => (low ? (a[met] as number) - (b[met] as number) : (b[met] as number) - (a[met] as number)));
  const mx = Math.max(...rows.map((r) => r[met] as number), 1e-9); const d = rows.find((r) => r.model === sel);
  return (
    <Frame eyebrow="Try it" title="Pick a metric. Watch the models change places." note="These are the measured results from the Model Comparison dataset, not a simulation.">
      <div className="ar-btns">{METS.map(([k, n]) => <button key={k} className={"lb-btn" + (met === k ? "" : " ghost")} onClick={() => setMet(k)}>{n}</button>)}</div>
      <div className="ml-list" style={{ height: sorted.length * 38 }}>
        {rows.map((r) => { const rank = sorted.indexOf(r), v = r[met] as number; return (
          <button key={r.model} className={"ml-row" + (sel === r.model ? " on" : "") + (rank === 0 ? " top" : "")} style={{ transform: `translateY(${rank * 38}px)` }} onClick={() => setSel(sel === r.model ? null : r.model)}>
            <em>{rank + 1}</em><span>{r.model}</span><i><u style={{ width: grow ? (v / mx) * 100 + "%" : "0%" }} /></i><b>{met === "fit_seconds" ? v.toFixed(2) + "s" : v.toFixed(3)}</b></button>); })}
      </div>
      {d ? <p className="lb-out"><b>{d.model}</b>: caught {d.tp} of {d.tp + d.fn} bot flows, raised {d.fp} false alarms on {d.fp + d.tn} normal flows. F1 {d.f1.toFixed(3)} (95% range {d.f1_ci_low.toFixed(3)} to {d.f1_ci_high.toFixed(3)}).</p> : <p className="lb-out">Click a model for its confusion counts.{low ? " Lower is better for this metric." : ""}</p>}
    </Frame>
  );
}

/* ───────── Dashboard: triage drill ───────── */
const ALERTS: { t: string; a: "Block" | "Ignore" | "Escalate"; why: string }[] = [
  { t: "412 failed logins from one address in 60 seconds", a: "Block", why: "Brute force. Block the source." },
  { t: "Admin signed in from their usual laptop at 9:02", a: "Ignore", why: "Normal behavior for this user." },
  { t: "Port scan: 40 ports probed in 3 seconds from outside", a: "Block", why: "Reconnaissance. Block and watch for follow-up." },
  { t: "Service account exported the users table at 3:12 am", a: "Escalate", why: "Possible data theft. A human must investigate." },
  { t: "Vendor software update downloaded over HTTPS", a: "Ignore", why: "Expected and signed." },
  { t: "Employee clicked a link in a reported phishing email", a: "Escalate", why: "Account may be compromised. Escalate to reset credentials." },
  { t: "UDP flood: 900 Mbps aimed at the web server", a: "Block", why: "Volumetric DoS. Throttle and block." },
  { t: "New phone joined the guest Wi-Fi", a: "Ignore", why: "Guest network is isolated by design." },
];
export function TriageLab() {
  const [i, setI] = useState(0), [score, setScore] = useState(0), [streak, setStreak] = useState(0), [left, setLeft] = useState(100), [fb, setFb] = useState<{ ok: boolean; why: string } | null>(null), [done, setDone] = useState(false);
  useEffect(() => { if (fb || done) return; const id = setInterval(() => setLeft((l) => (l <= 0 ? 0 : l - 1.6)), 100); return () => clearInterval(id); }, [fb, done, i]);
  useEffect(() => { if (left <= 0 && !fb && !done) { setStreak(0); setFb({ ok: false, why: "Too slow. In a real incident, seconds count." }); } }, [left, fb, done]);
  const pick = (a: string) => { if (fb) return; const ok = a === ALERTS[i]!.a; setScore((s) => s + (ok ? 100 + Math.round(left) + streak * 20 : 0)); setStreak(ok ? streak + 1 : 0); setFb({ ok, why: ALERTS[i]!.why }); };
  const next = () => { if (i + 1 >= ALERTS.length) { setDone(true); return; } setI(i + 1); setFb(null); setLeft(100); };
  const again = () => { setI(0); setScore(0); setStreak(0); setLeft(100); setFb(null); setDone(false); };
  return (
    <Frame eyebrow="Try it" title="You're the analyst. Triage each alert before time runs out.">
      {done ? <div className="tr-end"><b>{score}</b><span>points</span><button className="lb-btn" onClick={again}>Play again</button></div> : <>
        <div className="tr-bar"><u style={{ width: left + "%", background: left > 40 ? "var(--primary)" : "#ff4d6d" }} /></div>
        <div className={"tr-card" + (fb ? (fb.ok ? " ok" : " no") : "")}><small>Alert {i + 1} of {ALERTS.length} · streak {streak} · score {score}</small><p>{ALERTS[i]!.t}</p>{fb && <span>{fb.ok ? "✓ " : "✕ "}{fb.why}</span>}</div>
        <div className="ar-btns">{fb ? <button className="lb-btn" onClick={next}>{i + 1 >= ALERTS.length ? "See score" : "Next alert"}</button> : <><button className="lb-btn red" onClick={() => pick("Block")}>Block</button><button className="lb-btn" onClick={() => pick("Escalate")}>Escalate</button><button className="lb-btn ok" onClick={() => pick("Ignore")}>Ignore</button></>}</div></>}
    </Frame>
  );
}

/* ───────── About: a terminal you can talk to ───────── */
const CMD: Record<string, string[]> = {
  help: ["Commands: whoami, education, skills, interests, hobbies, nexus, clear"],
  whoami: ["Revon Moore", "IT major, Cybersecurity minor, Kean University", "I learn technology by working with it and figuring out how things operate."],
  education: ["Kean University (senior year)", "Major: Information Technology", "Minor: Cybersecurity"],
  skills: ["Python · Linux · Databases · Web development", "Systems administration · Networking · Cloud · Troubleshooting"],
  interests: ["Networking and systems administration", "IT infrastructure, with a path toward leadership roles"],
  hobbies: ["Gaming, TV shows and anime, comics and books, building computers"],
  nexus: ["Nexus: a network traffic monitoring and detection project.", "You are looking at it. Try the labs under Security Operations."],
};
export function TermLab() {
  const [hist, setHist] = useState<{ c: string; o: string[] }[]>([{ c: "help", o: CMD.help! }]); const [v, setV] = useState(""); const end = useRef<HTMLDivElement>(null);
  const run = (c: string) => { const k = c.trim().toLowerCase(); if (!k) return; if (k === "clear") { setHist([]); return; } setHist((h) => [...h, { c: k, o: CMD[k] ?? [`command not found: ${k}. Type help.`] }]); };
  useEffect(() => { const e = end.current; if (e?.parentElement) e.parentElement.scrollTop = e.parentElement.scrollHeight; }, [hist]);
  return (
    <Frame eyebrow="Try it" title="Ask me anything. Type a command." note={null}>
      <div className="tm"><div className="tm-body">{hist.map((h, i) => <div key={i}><p className="tm-c"><i>guest@nexus</i>:~$ {h.c}</p>{h.o.map((l, j) => <p key={j}>{l}</p>)}</div>)}<div ref={end} /></div>
        <form className="tm-in" onSubmit={(e) => { e.preventDefault(); run(v); setV(""); }}><span>guest@nexus:~$</span><input value={v} onChange={(e) => setV(e.target.value)} aria-label="Command" spellCheck={false} autoComplete="off" placeholder="try: whoami" /></form></div>
      <div className="ar-btns" style={{ marginTop: 12 }}>{Object.keys(CMD).filter((k) => k !== "help").map((k) => <button key={k} className="lb-btn ghost" onClick={() => run(k)}>{k}</button>)}</div>
    </Frame>
  );
}

/* ───────── Technology: subnet calculator with clickable bits ───────── */
const dq = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
export function SubnetLab() {
  const [ip, setIp] = useState(((192 << 24) | (168 << 16) | (1 << 8) | 10) >>> 0), [pf, setPf] = useState(24);
  const mask = pf === 0 ? 0 : (~0 << (32 - pf)) >>> 0, net = (ip & mask) >>> 0, bc = (net | ~mask) >>> 0, hosts = pf >= 31 ? (pf === 31 ? 2 : 1) : 2 ** (32 - pf) - 2;
  const flip = (b: number) => setIp(((ip ^ (1 << (31 - b))) >>> 0));
  return (
    <Frame eyebrow="Try it" title="Click the bits. Slide the mask. See the network change." note="Real subnet math, calculated live.">
      <div className="sn-bits" role="group" aria-label="IP address bits">{Array.from({ length: 32 }, (_, b) => <button key={b} className={"sn-bit" + (b < pf ? " net" : " host") + ((ip >>> (31 - b)) & 1 ? " one" : "")} onClick={() => flip(b)} aria-label={`bit ${b + 1}`}>{(ip >>> (31 - b)) & 1}</button>)}</div>
      <div className="sn-oct">{[24, 16, 8, 0].map((s) => <b key={s}>{(ip >>> s) & 255}</b>)}<span>/{pf}</span></div>
      <label className="bt-jit">Prefix length<input type="range" min={8} max={30} value={pf} onChange={(e) => setPf(Number(e.target.value))} /></label>
      <div className="ds-stats"><div><small>Network</small><b className="g">{dq(net)}</b></div><div><small>Broadcast</small><b className="r">{dq(bc)}</b></div><div><small>Subnet mask</small><b>{dq(mask)}</b></div><div><small>Usable hosts</small><b className="y">{hosts.toLocaleString()}</b></div></div>
      <p className="lb-out">Teal bits are the network part, grey bits are the host part. Slide the prefix and watch the host count halve with every extra network bit.</p>
    </Frame>
  );
}

export default function Lab({ title }: { title: string }) {
  switch (title) {
    case "Threat Model": return <><ThreatLive /><ThreatGame /></>;
    case "Secure Architecture": return <ArchGate />;
    case "DoS / DDoS Detection": return <DosGame />;
    case "XSS Security": return <XssLab />;
    case "Botnet Detection": return <BotLab2 />;
    case "Cybersecurity Awareness": return <SimHub />;
    case "Model Comparison": return <><MlLab /><ModelLab /></>;
    case "About Me": return <TermAI />;
    case "Technology Interests": return <BitFighter />;
    default: return null;
  }
}
