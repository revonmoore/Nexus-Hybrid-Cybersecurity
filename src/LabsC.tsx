import { useEffect, useRef, useState } from "react";
import { Frame, useTick } from "./LabFrame";
import { dg as snd, ag, bn, useSound } from "./dgsound";

/* ───────── Live machine learning: six real models trained from scratch in the browser ───────── */
type Pt = { x: number; y: number; l: 0 | 1 }; type Pred = (x: number, y: number) => 0 | 1;
const mul = (a: number) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(6.2831853 * r());
const cl = (v: number) => Math.min(0.99, Math.max(0.01, v));
function gen(seed: number, noise: number, share: number, n: number): Pt[] {
  const r = mul(seed), sd = 0.04 + noise * 0.1; const NC: [number, number][] = [[0.27, 0.68], [0.55, 0.45], [0.2, 0.3]], BC: [number, number][] = [[0.8, 0.22], [0.45, 0.13], [0.85, 0.6]]; const out: Pt[] = [];
  for (let i = 0; i < n; i++) { const bot = r() < share, c = (bot ? BC : NC)[Math.floor(r() * 3)]!; out.push({ x: cl(c[0] + gauss(r) * sd), y: cl(c[1] + gauss(r) * sd), l: bot ? 1 : 0 }); }
  return out;
}
const gini = (p: number, n: number) => (n ? 2 * (p / n) * (1 - p / n) : 0);
type Tree = { leaf: 0 | 1 } | { f: 0 | 1; t: number; a: Tree; b: Tree };
function grow(d: Pt[], depth: number, rnd: (() => number) | null): Tree {
  const pos = d.filter((p) => p.l).length, maj: 0 | 1 = pos * 2 >= d.length ? 1 : 0; if (depth === 0 || d.length < 8 || pos === 0 || pos === d.length) return { leaf: maj };
  let best = { g: Infinity, f: 0 as 0 | 1, t: 0 }; const fs: (0 | 1)[] = rnd ? [rnd() < 0.5 ? 0 : 1] : [0, 1];
  for (const f of fs) { const v = d.map((p) => (f ? p.y : p.x)).sort((a, b) => a - b); const step = Math.max(1, Math.floor(v.length / 40)); for (let i = step; i < v.length; i += step) { const t = (v[i - 1]! + v[i]!) / 2; let ln = 0, lp = 0; for (const p of d) if ((f ? p.y : p.x) <= t) { ln++; lp += p.l; } const g = (ln * gini(lp, ln) + (d.length - ln) * gini(pos - lp, d.length - ln)) / d.length; if (g < best.g) best = { g, f, t }; } }
  if (!isFinite(best.g)) return { leaf: maj }; const L = d.filter((p) => (best.f ? p.y : p.x) <= best.t), R = d.filter((p) => (best.f ? p.y : p.x) > best.t); if (!L.length || !R.length) return { leaf: maj };
  return { f: best.f, t: best.t, a: grow(L, depth - 1, rnd), b: grow(R, depth - 1, rnd) };
}
const walk = (t: Tree, x: number, y: number): 0 | 1 => ("leaf" in t ? t.leaf : walk((t.f ? y : x) <= t.t ? t.a : t.b, x, y));
const MODELS: { name: string; blurb: string; fit: (d: Pt[]) => Pred }[] = [
  { name: "Logistic Regression", blurb: "Draws one straight line", fit: (d) => { let w0 = 0, w1 = 0, b = 0; for (let it = 0; it < 500; it++) { let g0 = 0, g1 = 0, gb = 0; for (const p of d) { const e = 1 / (1 + Math.exp(-(w0 * p.x + w1 * p.y + b))) - p.l; g0 += e * p.x; g1 += e * p.y; gb += e; } w0 -= (2.2 * g0) / d.length; w1 -= (2.2 * g1) / d.length; b -= (2.2 * gb) / d.length; } return (x, y) => (w0 * x + w1 * y + b > 0 ? 1 : 0); } },
  { name: "Naive Bayes", blurb: "Bell curves per class", fit: (d) => { const st = (l: number) => { const q = d.filter((p) => p.l === l), n = q.length || 1, mx = q.reduce((s, p) => s + p.x, 0) / n, my = q.reduce((s, p) => s + p.y, 0) / n; return { mx, my, vx: q.reduce((s, p) => s + (p.x - mx) ** 2, 0) / n + 1e-4, vy: q.reduce((s, p) => s + (p.y - my) ** 2, 0) / n + 1e-4, pr: n / d.length }; }; const a = st(0), b = st(1); const ll = (s: ReturnType<typeof st>, x: number, y: number) => Math.log(s.pr + 1e-9) - 0.5 * Math.log(s.vx * s.vy) - (x - s.mx) ** 2 / (2 * s.vx) - (y - s.my) ** 2 / (2 * s.vy); return (x, y) => (ll(b, x, y) > ll(a, x, y) ? 1 : 0); } },
  { name: "k-Nearest Neighbors", blurb: "Votes of the 5 closest flows", fit: (d) => (x, y) => { const ds = d.map((p) => ({ q: (p.x - x) ** 2 + (p.y - y) ** 2, l: p.l })).sort((a, b) => a.q - b.q).slice(0, 5); return ds.reduce((s, e) => s + e.l, 0) >= 3 ? 1 : 0; } },
  { name: "Decision Tree", blurb: "A chain of yes/no questions", fit: (d) => { const t = grow(d, 5, null); return (x, y) => walk(t, x, y); } },
  { name: "Random Forest", blurb: "25 trees voting", fit: (d) => { const r = mul(7); const ts = Array.from({ length: 25 }, () => grow(Array.from({ length: d.length }, () => d[Math.floor(r() * d.length)]!), 6, r)); return (x, y) => (ts.reduce((s, t) => s + walk(t, x, y), 0) * 2 > ts.length ? 1 : 0); } },
  { name: "Anomaly detector", blurb: "Trained on normal traffic only", fit: (d) => { const q = d.filter((p) => !p.l), n = q.length || 1, mx = q.reduce((s, p) => s + p.x, 0) / n, my = q.reduce((s, p) => s + p.y, 0) / n; let sxx = 0, syy = 0, sxy = 0; for (const p of q) { sxx += (p.x - mx) ** 2; syy += (p.y - my) ** 2; sxy += (p.x - mx) * (p.y - my); } sxx = sxx / n + 1e-4; syy = syy / n + 1e-4; sxy /= n; const det = sxx * syy - sxy * sxy || 1e-6; const m2 = (x: number, y: number) => { const dx = x - mx, dy = y - my; return (syy * dx * dx - 2 * sxy * dx * dy + sxx * dy * dy) / det; }; const ds = q.map((p) => m2(p.x, p.y)).sort((a, b) => a - b); const thr = ds[Math.floor(ds.length * 0.95)] ?? 6; return (x, y) => (m2(x, y) > thr ? 1 : 0); } },
];
const G = 44; type Res = { grid: Uint8Array; p: number; r: number; f1: number; acc: number; ms: number; mis: Pt[] };
export function MlLab() {
  const [seed, setSeed] = useState(11), [noise, setNoise] = useState(0.35), [share, setShare] = useState(0.3), [added, setAdded] = useState<Pt[]>([]), [mode, setMode] = useState<0 | 1>(1), [sel, setSel] = useState(3);
  const [res, setRes] = useState<(Res | null)[]>(MODELS.map(() => null)); const [busy, setBusy] = useState(true); const big = useRef<HTMLCanvasElement>(null); const minis = useRef<(HTMLCanvasElement | null)[]>([]);
  const data = useRef({ train: [] as Pt[], test: [] as Pt[] });
  useEffect(() => {
    const train = [...gen(seed, noise, share, 320), ...added], test = gen(seed + 999, noise, share, 260); data.current = { train, test }; setBusy(true); setRes(MODELS.map(() => null)); let dead = false; const timers: number[] = [];
    MODELS.forEach((m, i) => timers.push(window.setTimeout(() => { if (dead) return; const t0 = performance.now(); const f = m.fit(train); const ms = performance.now() - t0; let tp = 0, fp = 0, fn = 0, tn = 0; const mis: Pt[] = []; for (const p of test) { const q = f(p.x, p.y); if (q && p.l) tp++; else if (q && !p.l) fp++; else if (!q && p.l) fn++; else tn++; if (q !== p.l) mis.push(p); } const grid = new Uint8Array(G * G); for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) grid[gy * G + gx] = f((gx + 0.5) / G, 1 - (gy + 0.5) / G); const pr = tp / (tp + fp || 1), rc = tp / (tp + fn || 1);
      setRes((r) => r.map((x, k) => (k === i ? { grid, p: pr, r: rc, f1: (2 * pr * rc) / (pr + rc || 1), acc: (tp + tn) / test.length, ms, mis } : x))); if (i === MODELS.length - 1) setBusy(false); }, 120 + i * 220)));
    return () => { dead = true; timers.forEach(clearTimeout); };
  }, [seed, noise, share, added]);
  useEffect(() => {
    const draw = (c: HTMLCanvasElement | null, r: Res | null, large: boolean) => { if (!c) return; const w = c.clientWidth || 300, h = large ? w * 0.82 : w * 0.7; const dpr = Math.min(1.5, devicePixelRatio || 1); c.width = w * dpr; c.height = h * dpr; const ctx = c.getContext("2d")!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      if (r) { const cw = w / G, ch = h / G; for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) { ctx.fillStyle = r.grid[gy * G + gx] ? "rgba(255,77,109,.24)" : "rgba(56,232,208,.14)"; ctx.fillRect(gx * cw, gy * ch, cw + 0.6, ch + 0.6); } }
      const { train, test } = data.current; const rad = large ? 3.4 : 1.7;
      for (const p of train) { const px = p.x * w, py = (1 - p.y) * h, c = p.l ? "255,77,109" : "56,232,208";
        if (large) { const g = ctx.createRadialGradient(px, py, 0, px, py, rad * 3.1); g.addColorStop(0, "rgba(" + c + ",.5)"); g.addColorStop(1, "rgba(" + c + ",0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, rad * 3.1, 0, 7); ctx.fill();
          const b = ctx.createRadialGradient(px - rad * 0.35, py - rad * 0.4, 0, px, py, rad); b.addColorStop(0, "#fff"); b.addColorStop(0.3, "rgba(" + c + ",1)"); b.addColorStop(1, "rgba(" + c + ",.78)"); ctx.fillStyle = b; ctx.beginPath(); ctx.arc(px, py, rad, 0, 7); ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineWidth = 0.6; ctx.stroke(); }
        else { ctx.fillStyle = "rgba(" + c + ",.2)"; ctx.beginPath(); ctx.arc(px, py, rad * 1.9, 0, 7); ctx.fill(); ctx.fillStyle = "rgb(" + c + ")"; ctx.beginPath(); ctx.arc(px, py, rad, 0, 7); ctx.fill(); } }
      if (large && r) { const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 380); for (const p of r.mis) { const px = p.x * w, py = (1 - p.y) * h; ctx.save(); ctx.shadowColor = "#ffd24a"; ctx.shadowBlur = 10; ctx.strokeStyle = "#ffd24a"; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(px, py, 7.5, 0, 7); ctx.stroke(); ctx.restore(); ctx.strokeStyle = "rgba(255,210,74,.45)"; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.arc(px, py, 11 + pulse * 2, 0, 7); ctx.stroke(); ctx.setLineDash([]); } ctx.fillStyle = "rgba(233,241,255,.6)"; ctx.font = "600 11px Inter,sans-serif"; ctx.fillText("packets per second →", w - 130, h - 8); ctx.save(); ctx.translate(12, 130); ctx.rotate(-Math.PI / 2); ctx.fillText("average packet size →", 0, 0); ctx.restore(); void test; } };
    draw(big.current, res[sel] ?? null, true); minis.current.forEach((c, i) => draw(c, res[i] ?? null, false));
  }, [res, sel]);
  const click = (e: React.MouseEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); setAdded((a) => [...a, { x: cl((e.clientX - r.left) / r.width), y: cl(1 - (e.clientY - r.top) / r.height), l: mode }]); };
  const m = res[sel];
  return (
    <Frame eyebrow="Live machine learning" title="Six real models. Trained right now, in your browser." note={null}>
      <div className="ar-btns"><button className={"lb-btn" + (mode === 0 ? "" : " ghost")} onClick={() => setMode(0)}>Paint normal</button><button className={"lb-btn red" + (mode === 1 ? "" : " ghost")} onClick={() => setMode(1)}>Paint botnet</button><button className="lb-btn ghost" onClick={() => setAdded([])}>Clear my points ({added.length})</button><button className="lb-btn" onClick={() => setSeed((s) => s + 1)}>New traffic</button>
        <label className="bt-jit ml-sl">Overlap (harder)<input type="range" min={0} max={1} step={0.05} value={noise} onChange={(e) => setNoise(Number(e.target.value))} /></label><label className="bt-jit ml-sl">Botnet share<input type="range" min={0.1} max={0.5} step={0.05} value={share} onChange={(e) => setShare(Number(e.target.value))} /></label></div>
      <div className="ml2"><div><canvas ref={big} className="ml2-big" onClick={click} aria-label="Decision boundary of the selected model. Click to add a point." /><p className="lb-out">{busy && !m ? "Training…" : m ? <><b>{MODELS[sel]!.name}</b>: {MODELS[sel]!.blurb}. Yellow rings are mistakes on unseen test flows. Click the plot to add a {mode ? "botnet" : "normal"} flow.</> : ""}</p></div>
        <div className="ml2-grid">{MODELS.map((mm, i) => { const r = res[i]; return <button key={mm.name} className={"ml2-card" + (sel === i ? " on" : "")} onClick={() => setSel(i)}><canvas ref={(el) => { minis.current[i] = el; }} /><b>{mm.name}</b>{r ? <span><u>F1 {r.f1.toFixed(2)}</u> P {r.p.toFixed(2)} · R {r.r.toFixed(2)} · {r.ms.toFixed(0)} ms</span> : <span className="ml2-tr">training…</span>}</button>; })}</div></div>
    </Frame>
  );
}

/* ───────── Botnet: infect, watch the call-home rhythm, try to hide ───────── */
type H = { x: number; y: number; inf: boolean; next: number; beats: number[]; flag: boolean; cv: number };
const mkH = (): H[] => Array.from({ length: 10 }, (_, i) => ({ x: 11 + (i % 5) * 15.5, y: 28 + Math.floor(i / 5) * 40, inf: false, next: 0, beats: [], flag: false, cv: 1 }));
export function BotLab2() {
  const hs = useRef<H[]>(mkH()); const [jit, setJit] = useState(0); const jr = useRef(0); jr.current = jit; const [det, setDet] = useState(true); const dr = useRef(true); dr.current = det; const [sOn, setSOn] = useSound(); const pk = useRef<{ h: number; t: number }[]>([]);
  useTick(80); const now = performance.now();
  hs.current.forEach((h, i) => { if (h.inf && now >= h.next) { const wasFlag = h.flag; bn.beacon(i); h.beats.push(now); h.beats = h.beats.slice(-12); pk.current.push({ h: i, t: now }); h.next = now + 2000 * (1 + (Math.random() * 2 - 1) * jr.current);
    if (h.beats.length >= 4) { const d = h.beats.slice(1).map((b, k) => b - h.beats[k]!), mn = d.reduce((a, b) => a + b, 0) / d.length, sd = Math.sqrt(d.reduce((a, b) => a + (b - mn) ** 2, 0) / d.length); h.cv = sd / mn; h.flag = dr.current && h.cv < 0.18; if (h.flag && !wasFlag) bn.caught(); } } if (!dr.current) h.flag = false; });
  pk.current = pk.current.filter((p) => now - p.t < 900);
  const inf = hs.current.filter((h) => h.inf), flagged = inf.filter((h) => h.flag).length; const maxBeats = Math.max(0, ...inf.map((h) => h.beats.length));
  const coach = !inf.length ? "Step 1 · Click any computer to infect it." : maxBeats < 4 ? "Step 2 · Watch the orange dots. Each one is the infected machine calling home to its boss (C2). It does this on a timer." : flagged ? "Step 3 · Caught! Its calls arrive on a perfectly regular rhythm, and real people never behave like that. Now drag Randomness up and try to hide." : jit > 0 ? "Hiding works: random timing breaks the rhythm so the detector sees no pattern. This is why real botnets add jitter." : "Detector is OFF. Turn it on to catch the pattern.";
  const reset = () => { hs.current = mkH(); pk.current = []; bn.reset(); }; const infect = (h: H, d = 300) => { if (!h.inf) setTimeout(() => bn.infect(), d); h.inf = true; h.next = performance.now() + d; h.beats = []; h.flag = false; h.cv = 1; };
  return (
    <Frame eyebrow="Try it" title="Infect machines. Spot the rhythm. Then try to hide.">
      <p className="bt-coach" aria-live="polite">{coach}</p>
      <div className="bt-wrap2">
        <div><svg viewBox="0 0 100 90" className="bt-svg" role="img" aria-label="Computers on a network that can be infected">
          <defs><radialGradient id="btc2"><stop offset="0" stopColor="#ff4d6d" stopOpacity=".55" /><stop offset="1" stopColor="#ff4d6d" stopOpacity="0" /></radialGradient>
            <filter id="btglow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="1.2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
          {Array.from({ length: 40 }, (_, k) => <circle key={"d" + k} cx={(k % 10) * 10 + 4} cy={Math.floor(k / 10) * 22 + 10} r=".35" fill="#fff" fillOpacity=".12" />)}
          <g><animateTransform attributeName="transform" type="rotate" from="0 91 45" to="360 91 45" dur="4.5s" repeatCount="indefinite" /><path d="M91,45 L91,16 A29,29 0 0 1 112.5,25.6 Z" fill="#ff4d6d" fillOpacity=".13" /><line x1="91" y1="45" x2="91" y2="16" stroke="#ff4d6d" strokeOpacity=".5" strokeWidth=".35" /></g>
          <circle cx="91" cy="45" r="30" fill="url(#btc2)"><animate attributeName="r" values="26;32;26" dur="3.2s" repeatCount="indefinite" /></circle>
          {[16, 28].map((r, k) => <circle key={"cr" + k} cx="91" cy="45" r={r} fill="none" stroke="#ff4d6d" strokeOpacity=".18" strokeDasharray="1 2.2" />)}
          <g>{hs.current.map((h, i) => <line key={i} x1={h.x} y1={h.y} x2="92" y2="45" stroke={h.inf ? (h.flag ? "#ffd24a" : "#ff4d6d") : "rgba(255,255,255,.1)"} strokeOpacity={h.inf ? 0.5 : 1} strokeWidth={h.inf ? 0.5 : 0.4} strokeDasharray={h.inf ? "1.6 1.6" : undefined}>{h.inf && <animate attributeName="stroke-dashoffset" values="0;-6.4" dur="1.2s" repeatCount="indefinite" />}</line>)}</g>
          {pk.current.map((p, i) => { const h = hs.current[p.h]!, k = Math.min(1, (now - p.t) / 900); return <g key={i}>{[0.06, 0.12, 0.18].map((o, j) => { const kk = Math.max(0, k - o); return <circle key={j} cx={h.x + (92 - h.x) * kk} cy={h.y + (45 - h.y) * kk} r={1.5 - j * 0.35} fill="#ff9a3d" fillOpacity={0.55 - j * 0.17} />; })}<circle cx={h.x + (92 - h.x) * k} cy={h.y + (45 - h.y) * k} r="1.7" fill="#ffb066" filter="url(#btglow)" />{k > 0.85 && <circle cx="92" cy="45" r={6 + (k - 0.85) * 70} fill="none" stroke="#ff9a3d" strokeWidth=".5" strokeOpacity={1 - (k - 0.85) / 0.15} />}</g>; })}
          {hs.current.map((h, i) => <g key={i} onClick={() => (h.inf ? (h.inf = false, h.beats = [], h.flag = false) : infect(h))} style={{ cursor: "pointer" }} role="button" aria-label={`computer ${i + 1} ${h.inf ? "infected" : "clean"}`}>
            {!h.inf && <circle cx={h.x} cy={h.y} r="7.4" fill="#38e8d0" fillOpacity=".08"><animate attributeName="r" values="6.6;8.2;6.6" dur={`${3 + (i % 3) * 0.6}s`} repeatCount="indefinite" /></circle>}
            {h.inf && !h.flag && <g><animateTransform attributeName="transform" type="rotate" from={`0 ${h.x} ${h.y}`} to={`360 ${h.x} ${h.y}`} dur="5s" repeatCount="indefinite" />{Array.from({ length: 8 }, (_, k) => { const an = (k * Math.PI) / 4; return <line key={k} x1={h.x + Math.cos(an) * 6.1} y1={h.y + Math.sin(an) * 6.1} x2={h.x + Math.cos(an) * 7.6} y2={h.y + Math.sin(an) * 7.6} stroke="#ff4d6d" strokeWidth=".7" strokeLinecap="round" />; })}</g>}
            {h.flag && <g><animateTransform attributeName="transform" type="rotate" from={`0 ${h.x} ${h.y}`} to={`-360 ${h.x} ${h.y}`} dur="3s" repeatCount="indefinite" /><circle cx={h.x} cy={h.y} r="7.8" fill="none" stroke="#ffd24a" strokeWidth=".6" strokeDasharray="2.4 2" /><path d={`M${h.x - 9},${h.y} h2.4 M${h.x + 6.6},${h.y} h2.4 M${h.x},${h.y - 9} v2.4 M${h.x},${h.y + 6.6} v2.4`} stroke="#ffd24a" strokeWidth=".6" /></g>}
            <circle cx={h.x} cy={h.y} r="5.4" fill="#0b1226" stroke={h.flag ? "#ffd24a" : h.inf ? "#ff4d6d" : "#38e8d0"} strokeWidth="1.5" filter={h.inf ? "url(#btglow)" : undefined} />
            {h.inf && <circle cx={h.x} cy={h.y} r="5.4" fill="none" stroke={h.flag ? "#ffd24a" : "#ff4d6d"} strokeWidth=".6"><animate attributeName="r" values="5;11" dur="1.8s" repeatCount="indefinite" /><animate attributeName="opacity" values=".7;0" dur="1.8s" repeatCount="indefinite" /></circle>}
            {(() => { const c = h.flag ? "#ffd24a" : h.inf ? "#ff4d6d" : "#38e8d0"; return <g>
              <rect x={h.x - 3.1} y={h.y - 3.3} width="6.2" height="4.3" rx=".8" fill={h.inf ? c : "none"} fillOpacity=".2" stroke={c} strokeWidth=".55" />
              <path d={`M${h.x - 1.5},${h.y + 2.5} h3 M${h.x},${h.y + 1} v1.5`} stroke={c} strokeWidth=".55" strokeLinecap="round" />
              {h.flag ? <path d={`M${h.x - 1.3},${h.y - 2} l2.6,2.6 M${h.x + 1.3},${h.y - 2} l-2.6,2.6`} stroke={c} strokeWidth=".6" strokeLinecap="round" /> : h.inf ? <path d={`M${h.x - 1.9},${h.y - 2.1} h3.8 M${h.x - 1.9},${h.y - 1} h2.3 M${h.x - 1.9},${h.y + .1} h3.1`} stroke={c} strokeWidth=".45" strokeOpacity=".85"><animate attributeName="stroke-opacity" values=".9;.2;.9" dur=".8s" repeatCount="indefinite" /></path> : <circle cx={h.x} cy={h.y - 1.2} r=".6" fill={c} />}
              <text x={h.x} y={h.y + 12.2} textAnchor="middle" fontSize="2.3" fill="#8fa2c9" fillOpacity=".85" fontFamily="monospace" letterSpacing=".15">{"PC " + (i + 1)}</text></g>; })()}</g>)}
          <g filter="url(#btglow)"><line x1="91" y1="35" x2="91" y2="30.5" stroke="#ff4d6d" strokeWidth=".8" /><circle cx="91" cy="29.8" r="1.2" fill="#ff4d6d"><animate attributeName="opacity" values="1;.2;1" dur="1.1s" repeatCount="indefinite" /></circle>
            <rect x="84" y="35" width="14" height="20" rx="3" fill="#2a0f18" stroke="#ff4d6d" />{[0, 1, 2].map((k) => <rect key={k} x="86" y={37.5 + k * 3.2} width="10" height="2" rx=".6" fill="none" stroke="#ff4d6d" strokeOpacity=".5" strokeWidth=".3" />)}{[0, 1, 2].map((k) => <circle key={"l" + k} cx="87.4" cy={38.5 + k * 3.2} r=".55" fill={k === 1 ? "#ffd24a" : "#ff4d6d"}><animate attributeName="opacity" values="1;.2;1" dur={`${0.9 + k * 0.35}s`} repeatCount="indefinite" /></circle>)}</g>
          <text x="91" y="52.8" textAnchor="middle" fontSize="3" fill="#ff9aab" fontWeight="700" fontFamily="monospace">C2</text><text x="90" y="61" textAnchor="middle" fontSize="2.6" fill="#ff9aab" fillOpacity=".75" letterSpacing=".2">C2 SERVER</text>
        </svg>
          <div className="bt-leg"><span><i style={{ background: "#38e8d0" }} />Clean</span><span><i style={{ background: "#ff4d6d" }} />Infected</span><span><i style={{ background: "#ffd24a" }} />Caught</span><span><i style={{ background: "#ff9a3d" }} />Call-home (beacon)</span><span>C2 = the attacker's server</span></div></div>
        <div className="bt-side">
          <div className="bt-rails"><small>Timeline of calls home (last 20 s)</small>{inf.length === 0 && <p className="lb-out">Nothing yet. Infect a computer.</p>}
            {hs.current.map((h, i) => h.inf && <div key={i} className="bt-rail"><b>PC {i + 1}</b><svg viewBox="0 0 100 10" preserveAspectRatio="none"><line x1="0" y1="5" x2="100" y2="5" stroke="rgba(255,255,255,.12)" />{h.beats.map((t) => <rect key={t} x={100 - ((now - t) / 20000) * 100} y="1" width="1.1" height="8" fill={h.flag ? "#ffd24a" : "#ff9a3d"} />)}</svg><em className={h.flag ? "f" : ""}>{h.beats.length < 4 ? "learning…" : h.flag ? "too regular · CAUGHT" : "irregular · hidden"}</em></div>)}</div>
          <div className="ar-btns"><button className="lb-btn" onClick={() => hs.current.slice(0, 4).forEach((h, i) => infect(h, 200 + i * 500))}>Infect 4 computers</button><button className="lb-btn ghost" onClick={reset}>Reset</button><label className={"lb-sw" + (det ? " on" : "")} style={{ marginLeft: 0 }}><input type="checkbox" checked={det} onChange={(e) => { setDet(e.target.checked); ag.gate(e.target.checked); }} /><i /><b>Detector {det ? "ON" : "OFF"}</b></label><button className="lb-btn ghost" aria-pressed={sOn} title="Turn the sound effects on or off" onClick={() => { const v = !sOn; snd.setEnabled(v); setSOn(v); }}>{sOn ? "Sound ON" : "Sound OFF"}</button></div>
          <label className="bt-jit">Randomness added by the attacker (evasion)<input type="range" min={0} max={0.7} step={0.05} value={jit} onChange={(e) => { const nv = Number(e.target.value); if (nv >= 0.4 && jit < 0.4) bn.hidden(); else if (nv > jit) bn.evade(); else if (nv === 0) bn.reset(); setJit(nv); hs.current.forEach((h) => { h.beats = []; h.flag = false; }); }} /><span>{Math.round(jit * 100)}%</span></label>
          <p className="lb-out"><b>{inf.length}</b> infected · <b>{flagged}</b> caught</p>
        </div>
      </div>
    </Frame>
  );
}
export const _unused = useEffect;
