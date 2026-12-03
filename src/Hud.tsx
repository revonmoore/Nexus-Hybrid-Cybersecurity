import { getModelData } from "./ModelData";
import { useEffect, useRef, useState } from "react";

/** Types a line of text one character at a time (shows it instantly when motion is reduced). */
export function Typed({ text, speed = 18 }: { text: string; speed?: number }) {
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const [n, setN] = useState(reduce ? text.length : 0);
  useEffect(() => {
    if (reduce) { setN(text.length); return; }
    setN(0);
    const id = window.setInterval(() => setN((v) => { if (v >= text.length) { window.clearInterval(id); return v; } return v + 1; }), speed);
    return () => window.clearInterval(id);
  }, [text, speed, reduce]);
  return <span>{text.slice(0, n)}<span className="hud-caret">{n < text.length ? "▌" : ""}</span></span>;
}

/** Decorative rotating ring cluster. */
export function HudRing({ size = 64 }: { size?: number }) {
  return (
    <svg className="hud-ring" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <circle className="r1" cx="50" cy="50" r="46" />
      <circle className="r2" cx="50" cy="50" r="36" />
      <circle className="r3" cx="50" cy="50" r="26" />
      <circle className="core" cx="50" cy="50" r="9" />
      {[0, 60, 120, 180, 240, 300].map((a) => <line key={a} className="tick" x1="50" y1="2" x2="50" y2="9" transform={`rotate(${a} 50 50)`} />)}
    </svg>
  );
}

/** Row of buttons that move the visitor to the next related module. */
export function NextLinks({ go, items }: { go?: (id: string) => void; items: [string, string][] }) {
  if (!go) return null;
  return (
    <div className="nm-card">
      <h2>Continue</h2>
      <div className="sub">Related modules.</div>
      <div className="nm-links">{items.map(([id, label]) => <button key={id} className="nm-btn ghost" onClick={() => { go(id); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{label} ▸</button>)}</div>
    </div>
  );
}

const LINES = ["NEXUS SYSTEMS INITIALIZING", "network monitor ........ READY", "security modules ........ READY", "detection models ........ READY", "WELCOME, OPERATOR"];

/** Short start-up screen, shown once per browser session. Click or press any key to skip. */
export function BootSequence() {
  const [show, setShow] = useState(() => {
    try {
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
      return sessionStorage.getItem("nx-boot") !== "1";
    } catch { return true; }
  });
  const [step, setStep] = useState(0);
  const close = () => { try { sessionStorage.setItem("nx-boot", "1"); sessionStorage.setItem("nx-intro-home", "1"); } catch { /* ignore */ } setShow(false); };
  useEffect(() => {
    if (!show) return;
    const id = window.setInterval(() => setStep((s) => s + 1), 420);
    const end = window.setTimeout(close, 2900);
    const key = () => close();
    window.addEventListener("keydown", key);
    return () => { window.clearInterval(id); window.clearTimeout(end); window.removeEventListener("keydown", key); };
  }, [show]);
  if (!show) return null;
  return (
    <div className="hud-boot" onClick={close} role="presentation">
      <HudRing size={150} />
      <div className="hud-boot-lines">
        {LINES.slice(0, Math.min(step, LINES.length)).map((l, i) => <div key={l} className={i === 0 || i === LINES.length - 1 ? "b" : ""}>{l}</div>)}
      </div>
      <div className="hud-boot-bar"><i style={{ width: `${Math.min(100, step * 22)}%` }} /></div>
      <div className="hud-boot-skip">click anywhere to skip</div>
    </div>
  );
}

/* ───────────── per-page intro sequence ───────────── */
const INTRO: Record<string, { title: string; lines: string[] }> = {
  home: { title: "OPERATOR PROFILE", lines: ["identity ........ verified", "profile ......... loaded", "systems ......... standing by"] },
  about: { title: "BACKGROUND FILE", lines: ["education ....... loaded", "experience ...... loaded", "goals ........... loaded"] },
  tech: { title: "TECHNOLOGY INTERESTS", lines: ["systems ......... mapped", "networking ...... mapped", "infrastructure .. mapped"] },
  cyber: { title: "SECURITY AWARENESS", lines: ["threat topics ... loaded", "defenses ........ loaded", "best practice ... loaded"] },
  network: { title: "SECURITY DASHBOARD", lines: ["event stream .... connecting", "threat level .... computing", "dashboard ....... ready"] },
  database: { title: "NETWORK OPERATIONS", lines: ["device inventory  checking", "incident log .... checking", "operations ...... ready"] },
  platform: { title: "LIVE OPERATIONS CONSOLE", lines: ["traffic feed ..... simulated", "detectors ........ 5 armed", "response engine .. ready"] },
  monitor: { title: "NETWORK MONITOR", lines: ["link probes ..... starting", "traffic sensors . starting", "alert rules ..... armed"] },
  threat: { title: "THREAT MODEL", lines: ["assets .......... listed", "STRIDE threats .. loaded", "control tests ... ready"] },
  architecture: { title: "SECURE ARCHITECTURE", lines: ["browser layer ... mapped", "server layers ... mapped", "layer tests ..... ready"] },
  botnet: { title: "BOTNET DETECTION", lines: ["traffic data .... loaded", "detectors ....... loaded", "replay scanner .. ready"] },
  ddos: { title: "DOS / DDOS DETECTION", lines: ["rate detector ... ready", "throttle ........ ready", "attack data ..... loaded"] },
  xss: { title: "XSS SECURITY", lines: ["validator ....... ready", "escaping ........ ready", "payload tests ... ready"] },
  avatar: { title: "DIGITAL ASSISTANT", lines: ["voice ........... ready", "assistant ....... ready", "photo ........... local only"] },
  models: { title: "MODEL COMPARISON", lines: ["models .......... loaded", "test flows ...... loaded", "leaderboard ..... ready"] },
};

/** Short animated intro for a page. Plays once per browser session per page. Click or press a key to skip. */
export function PageIntro({ page }: { page: string }) {
  const info = INTRO[page];
  const key = `nx-intro-${page}`;
  const [show, setShow] = useState(() => {
    try {
      if (!info || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
      return sessionStorage.getItem(key) !== "1";
    } catch { return !!info; }
  });
  const [step, setStep] = useState(0);
  const [out, setOut] = useState(false);
  const close = () => { try { sessionStorage.setItem(key, "1"); } catch { /* ignore */ } setOut(true); window.setTimeout(() => setShow(false), 350); };
  useEffect(() => {
    if (!show) return;
    const id = window.setInterval(() => setStep((s) => s + 1), 300);
    const end = window.setTimeout(close, 1900);
    const k = () => close();
    window.addEventListener("keydown", k);
    return () => { window.clearInterval(id); window.clearTimeout(end); window.removeEventListener("keydown", k); };
  }, [show]);
  if (!show || !info) return null;
  return (
    <div className={`hud-intro${out ? " out" : ""}`} onClick={close} role="presentation">
      <HudRing size={96} />
      <div className="hud-intro-t">{info.title}</div>
      <div className="hud-boot-lines" style={{ minHeight: 70 }}>{info.lines.slice(0, step).map((l) => <div key={l}>{l}</div>)}</div>
      <div className="hud-boot-bar"><i style={{ width: `${Math.min(100, step * 26)}%` }} /></div>
    </div>
  );
}

/* ───────────── mission simulator (animated explainer) ───────────── */
export type DemoStep = { label: string; text: string; bad?: boolean };
export type SceneKind = "radar" | "flood" | "shield" | "bars" | "stride";
export type SceneCfg = { layers?: string[]; offset?: number; finalBlock?: boolean; story?: "ddos" | "latency"; unit?: string; base?: number; peak?: number; limit?: number };

const W = 860, H = 280, STEP_MS = 2800;
const TAU = Math.PI * 2;
const rnd = (seed: number) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const FONT = '9px "Press Start 2P", ui-monospace, monospace';
type Pal = { a: string; b: string; ok: string; bad: string; warn: string; dim: string };

const SPR_INVADER = ["..1....1..", "...1..1...", "..111111..", ".11.11.11.", "1111111111", "1.111111.1", "1.1....1.1", "...11.11.."];
const SPR_CORE = ["..11..11..", ".111111111", "1111111111", "11.1111.11", "1111111111", "1111111111", "11.11.1.11", "1111111111"];
function sprite(ctx: CanvasRenderingContext2D, rows: string[], x: number, y: number, px: number, color: string) {
  ctx.fillStyle = color;
  rows.forEach((r, j) => { for (let k = 0; k < r.length; k++) if (r[k] === "1") ctx.fillRect(x + k * px, y + j * px, px, px); });
}
function glowText(ctx: CanvasRenderingContext2D, t: string, x: number, y: number, color: string, align: CanvasTextAlign = "left") {
  ctx.font = FONT; ctx.textAlign = align; ctx.shadowColor = color; ctx.shadowBlur = 8; ctx.fillStyle = color; ctx.fillText(t, x, y); ctx.shadowBlur = 0;
}

const RADAR = (() => {
  const r = rnd(11), pts: { x: number; y: number; bot: boolean; flagged: boolean }[] = [];
  for (let n = 0; n < 78; n++) { const a = r() * TAU, d = 14 + Math.sqrt(r()) * 104; pts.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, bot: n >= 71, flagged: false }); }
  // illustrative detector: catches 4 of 7 hidden bots and raises 3 false alarms
  pts.forEach((p, n) => { if (p.bot && n < 75) p.flagged = true; });
  [3, 20, 44].forEach((n) => { pts[n].flagged = true; });
  return pts;
})();
const ABBR: Record<string, string> = { "Logistic Regression": "LOG REG", "Random Forest": "RAND FOR", "Neural Network (MLP)": "MLP", "CNN (1-D)": "CNN", "Linear Regression": "LIN REG", "Isolation Forest": "ISO FOR", "One-Class SVM": "OC SVM", "K-Means": "K-MEANS", "XGBoost": "XGBOOST", "Autoencoder": "AUTOENC", "Linear SVM": "LIN SVM", "Decision Tree": "DEC TREE", "Naive Bayes": "NAIVE B", "AdaBoost": "ADABOOST", "K-Nearest Neighbors": "KNN", "Gradient Boosting": "GRAD BST", "Extra Trees": "EXTRA TR" };
/* Bars come from the same results the Model Comparison page shows (see ModelData.ts), never typed in here. */
const hudModels = (): { n: string; f1: number; lo: number; hi: number }[] => (getModelData()?.models ?? []).map((m) => ({ n: ABBR[m.model] ?? m.model.slice(0, 9).toUpperCase(), f1: m.f1, lo: m.f1_ci_low, hi: m.f1_ci_high }));
const STRIDE = [["SPOOFING", 15], ["TAMPERING", 16], ["REPUDIATION", 6], ["INFO LEAK", 12], ["DENIAL OF SVC", 16], ["ELEVATION", 10]] as const;

function series(cfg: SceneCfg): number[] {
  const r = rnd(5), base = cfg.base ?? 5, peak = cfg.peak ?? 100, limit = cfg.limit ?? 20, out: number[] = [];
  for (let n = 0; n < 120; n++) {
    const s = Math.floor(n / 24), u = (n % 24) / 23, noise = (r() - 0.5) * base * 0.5;
    if (cfg.story === "latency") out.push(s < 4 ? base + noise + (s === 2 ? base * 0.3 : 0) : base + (peak - base) * Math.min(1, u * 3) + noise);
    else out.push(s === 0 ? base + noise : s === 1 ? base + (peak - base) * u + noise : s === 2 ? peak + noise * 3 : s === 3 ? Math.min(limit, peak) - Math.abs(noise) * 0.4 : Math.min(limit, peak) * (1 - u) + base * u + noise);
  }
  return out;
}

function drawBackdrop(ctx: CanvasRenderingContext2D, t: number, c: Pal) {
  ctx.fillStyle = "rgba(2,8,16,.92)"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = c.a; ctx.globalAlpha = 0.12;
  for (let x = 20; x < W; x += 20) for (let y = 20; y < H; y += 20) ctx.fillRect(x, y, 1.5, 1.5);
  ctx.globalAlpha = 0.07; ctx.fillRect(0, (t / 18) % H, W, 2); ctx.globalAlpha = 1;
}

function drawRadar(ctx: CanvasRenderingContext2D, t: number, step: number, sp: number, c: Pal) {
  const cx = 430, cy = 142, R = 122;
  ctx.strokeStyle = c.a; ctx.lineWidth = 1; ctx.globalAlpha = 0.3;
  for (const f of [0.25, 0.5, 0.75, 1]) { ctx.beginPath(); ctx.arc(cx, cy, R * f, 0, TAU); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke(); ctx.globalAlpha = 1;
  const ang = (t * 0.0021) % TAU;
  for (let k = 0; k < 34; k++) { ctx.strokeStyle = c.a; ctx.globalAlpha = 0.34 * (1 - k / 34); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang - k * 0.035) * R, cy + Math.sin(ang - k * 0.035) * R); ctx.stroke(); }
  ctx.globalAlpha = 1;
  const normals = step <= 0 ? 30 : 71;
  RADAR.forEach((p, n) => {
    if (!p.bot && n >= normals) return;
    if (p.bot && step < 1) return;
    const x = cx + p.x, y = cy + p.y;
    const reveal = step === 1 && p.bot ? clamp(sp / 900, 0, 1) : 1;
    ctx.fillStyle = c.a; ctx.globalAlpha = (0.55 + 0.45 * Math.sin(t / 300 + n)) * reveal; ctx.fillRect(x - 2, y - 2, 4, 4); ctx.globalAlpha = 1;
    if (step === 1 && p.bot) { ctx.strokeStyle = c.warn; ctx.globalAlpha = 0.5 * reveal; ctx.strokeRect(x - 6, y - 6, 12, 12); ctx.globalAlpha = 1; }
    if (step === 2) { const h = (p.bot ? 14 : 4) + ((n * 7) % 9); ctx.fillStyle = p.bot ? c.warn : c.b; ctx.globalAlpha = 0.85 * clamp(sp / 700, 0, 1); ctx.fillRect(x + 4, y - h * clamp(sp / 700, 0, 1), 2, h * clamp(sp / 700, 0, 1)); ctx.globalAlpha = 1; }
    if (step >= 3 && p.flagged) {
      const k = clamp((sp - (n % 7) * 70) / 400, 0, 1) * (step === 3 ? 1 : 1);
      const col = step >= 4 ? (p.bot ? c.ok : c.warn) : c.bad;
      ctx.strokeStyle = col; ctx.globalAlpha = k; ctx.lineWidth = 1.5; ctx.strokeRect(x - 7, y - 7, 14, 14); ctx.globalAlpha = 1;
    }
    if (step >= 4 && p.bot && !p.flagged) { ctx.strokeStyle = c.bad; ctx.setLineDash([3, 3]); ctx.strokeRect(x - 7, y - 7, 14, 14); ctx.setLineDash([]); }
  });
  glowText(ctx, "SENSOR ARRAY", 24, 66, c.a);
  glowText(ctx, step < 0 ? "STANDBY" : ["LEARNING NORMAL", "HIDDEN THREATS", "ANOMALY SCORES", "THRESHOLD FLAGS", "MISSION CHECK"][clamp(step, 0, 4)], 24, 84, c.b);
  if (step >= 4) { glowText(ctx, "■ CAUGHT", 690, 90, c.ok); glowText(ctx, "■ FALSE ALARM", 690, 112, c.warn); glowText(ctx, "▢ MISSED", 690, 134, c.bad); glowText(ctx, "ILLUSTRATIVE", 690, 176, c.dim); }
}

function drawFlood(ctx: CanvasRenderingContext2D, t: number, step: number, sp: number, c: Pal, cfg: SceneCfg, data: number[]) {
  const x0 = 70, x1 = 820, y0 = 58, y1 = 240, peak = (cfg.peak ?? 100) * 1.15, limit = cfg.limit ?? 20;
  const yy = (v: number) => y1 - (clamp(v, 0, peak) / peak) * (y1 - y0);
  ctx.strokeStyle = c.a; ctx.globalAlpha = 0.18; ctx.lineWidth = 1;
  for (let g = 0; g <= 4; g++) { const y = y0 + ((y1 - y0) * g) / 4; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); }
  ctx.globalAlpha = 1;
  glowText(ctx, cfg.unit ?? "", x0, 50, c.a);
  ctx.strokeStyle = c.warn; ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.moveTo(x0, yy(limit)); ctx.lineTo(x1, yy(limit)); ctx.stroke(); ctx.setLineDash([]);
  glowText(ctx, "LIMIT", x1 - 4, yy(limit) - 6, c.warn, "right");
  const shown = step < 0 ? 120 : clamp(step * 24 + Math.floor(clamp(sp / (STEP_MS * 0.8), 0, 1) * 24), 1, 120);
  const sx = (n: number) => x0 + (n / 119) * (x1 - x0);
  const cross = data.findIndex((v) => v > limit * (cfg.story === "latency" ? 1 : 1.0));
  const col = step === 3 && cfg.story !== "latency" ? c.ok : step >= 1 && (cfg.story === "latency" ? step >= 4 : step <= 2) ? c.bad : c.a;
  ctx.lineWidth = 2; ctx.shadowColor = col; ctx.shadowBlur = 10; ctx.strokeStyle = col; ctx.beginPath();
  for (let n = 0; n < shown; n++) { const y = yy(data[n]); if (n === 0) ctx.moveTo(sx(n), y); else ctx.lineTo(sx(n), y); }
  ctx.stroke(); ctx.shadowBlur = 0;
  const hx = sx(shown - 1), hy = yy(data[shown - 1]);
  ctx.fillStyle = "#fff"; ctx.fillRect(hx - 3, hy - 3, 6, 6);
  if (cross >= 0 && shown > cross + 2 && (cfg.story === "latency" ? step >= 4 || step < 0 : step >= 2 || step < 0)) {
    const ax = sx(cross), blink = Math.floor(t / 300) % 2 === 0;
    ctx.fillStyle = c.bad; ctx.beginPath(); ctx.moveTo(ax, y0 - 8); ctx.lineTo(ax - 7, y0 + 6); ctx.lineTo(ax + 7, y0 + 6); ctx.fill();
    if (blink) glowText(ctx, "ALERT", ax + 12, y0 + 5, c.bad);
  }
  if (cfg.story !== "latency" && (step === 3 || step < 0)) { sprite(ctx, ["..1111..", ".111111.", "11111111", "11111111", "11111111", ".111111.", "..1111.."], 735, 52, 5, c.ok); glowText(ctx, "THROTTLE ON", 755, 100, c.ok, "center"); }
}

function drawShield(ctx: CanvasRenderingContext2D, t: number, step: number, sp: number, c: Pal, cfg: SceneCfg, nSteps: number) {
  const L = cfg.layers ?? ["L1", "L2", "L3", "L4"], off = cfg.offset ?? 1, idle = step < 0, s = idle ? nSteps - 1 : step;
  const lit = clamp(s - off + 1, 0, L.length), lx = (k: number) => 250 + (k * (520 - 250)) / (L.length - 1 || 1) + 30;
  const finalBlock = !!cfg.finalBlock && s === nSteps - 1;
  const legit = !!cfg.finalBlock && !finalBlock;
  sprite(ctx, SPR_INVADER, 36, 118, 5, c.bad); glowText(ctx, legit ? "REQUEST" : "ATTACKER", 62, 176, legit ? c.a : c.bad, "center");
  sprite(ctx, SPR_CORE, 770, 118, 5, c.b); glowText(ctx, "YOUR SITE", 795, 176, c.b, "center");
  L.forEach((name, k) => {
    const on = k < lit, x = lx(k), pulse = 0.6 + 0.4 * Math.sin(t / 260 + k);
    ctx.fillStyle = on ? c.a : c.dim; ctx.globalAlpha = on ? 0.35 + 0.35 * pulse : 0.25; ctx.shadowColor = c.a; ctx.shadowBlur = on ? 16 : 0;
    ctx.fillRect(x - 5, 44, 10, 190); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    glowText(ctx, name, x, 258, on ? c.a : c.dim, "center");
    glowText(ctx, String(k + 1), x, 34, on ? c.ok : c.dim, "center");
  });
  const stopIdx = finalBlock ? 0 : cfg.finalBlock ? clamp(s, 0, L.length - 1) : s <= 0 ? -1 : clamp(s - off, 0, L.length - 1);
  const per = 1500, u = (idle ? t : sp) % per / per;
  const targetX = stopIdx < 0 ? 770 : lx(stopIdx) - 12;
  const px = 92 + (targetX - 92) * Math.min(1, u / 0.78);
  const color = finalBlock || (!cfg.finalBlock) ? c.bad : "#ffffff";
  if (u < 0.78) { ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 12; ctx.fillRect(px - 5, 138, 10, 6); ctx.fillRect(px - 14, 140, 7, 2); ctx.shadowBlur = 0; }
  else {
    const k = (u - 0.78) / 0.22, r = rnd(9);
    ctx.fillStyle = stopIdx < 0 ? c.bad : cfg.finalBlock && !finalBlock ? c.ok : c.warn; ctx.globalAlpha = 1 - k;
    for (let n = 0; n < 14; n++) { const a = r() * TAU, d = k * 34 * (0.4 + r()); ctx.fillRect(targetX + 8 + Math.cos(a) * d, 141 + Math.sin(a) * d, 4, 4); }
    ctx.globalAlpha = 1;
    glowText(ctx, stopIdx < 0 ? "BREACH" : cfg.finalBlock && !finalBlock ? "CHECK OK" : "BLOCKED", targetX + 6, 112, stopIdx < 0 ? c.bad : cfg.finalBlock && !finalBlock ? c.ok : c.warn, "center");
  }
}

function drawBars(ctx: CanvasRenderingContext2D, t: number, step: number, sp: number, c: Pal) {
  const idle = step < 0, s = idle ? 4 : step, rowH = 19, x0 = 118, wMax = 560;
  const MODELS = hudModels();
  const order = [...MODELS.keys()].sort((a, b) => MODELS[b]!.f1 - MODELS[a]!.f1);
  const sortK = s >= 4 ? (idle ? 1 : clamp(sp / 1100, 0, 1)) : 0;
  glowText(ctx, ["SPLITTING DATA", `TRAINING ${MODELS.length} MODELS`, "TESTING ON UNSEEN FLOWS", "MEASURING", "RANKING"][clamp(s, 0, 4)], 430, 22, c.a, "center");
  MODELS.forEach((m, i) => {
    const y = 36 + (i + (order.indexOf(i) - i) * sortK) * rowH;
    const grow = s < 2 ? (s === 1 ? 0.03 + 0.03 * Math.sin(t / 150 + i) : 0) : s === 2 ? clamp(sp / 2000, 0, 1) : 1;
    const w = Math.max(2, m.f1 * wMax * grow), top = order.indexOf(i) === 0 && s >= 4;
    glowText(ctx, m.n, x0 - 8, y + 11, top ? c.ok : c.a, "right");
    ctx.fillStyle = "rgba(138,164,208,.12)"; ctx.fillRect(x0, y + 2, wMax, 11);
    ctx.shadowColor = top ? c.ok : c.a; ctx.shadowBlur = top ? 14 : 6; ctx.fillStyle = top ? c.ok : m.f1 < 0.5 ? c.bad : c.a;
    for (let k = 0; k < w; k += 6) ctx.fillRect(x0 + k, y + 3, 4, 9);
    ctx.shadowBlur = 0;
    if (s >= 3) { ctx.strokeStyle = c.b; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0 + m.lo * wMax, y + 8); ctx.lineTo(x0 + m.hi * wMax, y + 8); ctx.stroke(); }
    if (s >= 2) glowText(ctx, m.f1.toFixed(3), x0 + wMax + 14, y + 11, c.a);
  });
  if (s >= 4) glowText(ctx, "RANK 1", 790, 52, c.ok, "center");
}

function drawStride(ctx: CanvasRenderingContext2D, t: number, step: number, sp: number, c: Pal) {
  const cx = 430, cy = 146, R = 92, idle = step < 0, s = idle ? 4 : step;
  const pt = (k: number, f: number): [number, number] => [cx + Math.cos(-Math.PI / 2 + (k * TAU) / 6) * R * f, cy + Math.sin(-Math.PI / 2 + (k * TAU) / 6) * R * f];
  ctx.strokeStyle = c.a; ctx.globalAlpha = 0.28; ctx.lineWidth = 1;
  for (const f of [0.33, 0.66, 1]) { ctx.beginPath(); for (let k = 0; k <= 6; k++) { const [x, y] = pt(k % 6, f); if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.stroke(); }
  ctx.globalAlpha = 1;
  if (s === 0) {
    ["ACCOUNTS", "PAGES", "CHAT", "ADMIN API"].forEach((n, k) => { const a = t / 900 + (k * TAU) / 4, x = cx + Math.cos(a) * 70, y = cy + Math.sin(a) * 50; ctx.fillStyle = c.b; ctx.fillRect(x - 4, y - 4, 8, 8); glowText(ctx, n, x, y + 18, c.b, "center"); });
    glowText(ctx, "ASSETS", cx, cy + 4, c.a, "center");
  }
  STRIDE.forEach(([name], k) => {
    const vis = idle || s > 1 ? 1 : s === 1 ? clamp((sp - k * 250) / 300, 0, 1) : 0;
    if (!vis) return;
    const [x, y] = pt(k, 1), [lx, ly] = pt(k, 1.22);
    ctx.strokeStyle = c.a; ctx.globalAlpha = 0.5 * vis; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke(); ctx.globalAlpha = vis;
    glowText(ctx, name, lx, ly + 3, c.a, lx < cx - 5 ? "right" : lx > cx + 5 ? "left" : "center"); ctx.globalAlpha = 1;
    if (s >= 2 || idle) { ctx.fillStyle = c.ok; ctx.fillRect(x - 5, y - 5, 10, 10); ctx.fillStyle = "#021016"; ctx.fillRect(x - 2, y - 2, 4, 4); }
    if (s === 3) { const ck = clamp((sp - k * 330) / 300, 0, 1); if (ck > 0) glowText(ctx, "✔", x + (x > cx ? 14 : -14), y + 16, c.ok, "center"); }
  });
  if (s === 3) { const r = ((sp % 1100) / 1100) * R * 1.1; ctx.strokeStyle = c.ok; ctx.globalAlpha = 1 - r / (R * 1.1); ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }
  if (s >= 4) {
    const k = idle ? 1 : clamp(sp / 1400, 0, 1);
    ctx.fillStyle = c.bad; ctx.globalAlpha = 0.28; ctx.strokeStyle = c.bad; ctx.beginPath();
    STRIDE.forEach(([, risk], n) => { const [x, y] = pt(n, (risk / 25) * 1.25 * k); if (n === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
    ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1; ctx.lineWidth = 2; ctx.stroke();
    glowText(ctx, "RISK = LIKELIHOOD x IMPACT", 836, 262, c.bad, "right");
  }
}

/** Game-style mission simulator: a canvas scene driven by the explainer steps, a quest log and a comms panel. */
export function LegacyHowItWorks({ steps, title = "How it works", scene = "flood", cfg = {} }: { steps: DemoStep[]; title?: string; scene?: SceneKind; cfg?: SceneCfg }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [i, setI] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [done, setDone] = useState(false);
  const live = useRef({ i: -1, t0: 0 });
  const cfgRef = useRef(cfg); cfgRef.current = cfg;
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef(false);   // demo is on screen
  const manual = useRef(false); // user paused or jumped: stop auto-playing
  const [vis, setVis] = useState(false);
  useEffect(() => {
    const el = box.current; if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([e]) => { seen.current = !!e?.isIntersecting; setVis(seen.current); }, { threshold: 0.35 });
    io.observe(el); return () => io.disconnect();
  }, []);
  // autoplay when scrolled into view, then loop while visible (unless the user took control)
  useEffect(() => {
    if (!vis || manual.current || playing) return;
    if (i < 0 && !done) { const id = window.setTimeout(() => { if (seen.current && !manual.current) { setDone(false); setI(-1); setPlaying(true); } }, 700); return () => clearTimeout(id); }
    if (done) { const id = window.setTimeout(() => { if (seen.current && !manual.current) { setDone(false); setI(-1); setPlaying(true); } }, 4200); return () => clearTimeout(id); }
  }, [vis, playing, done, i]);

  useEffect(() => { live.current = { i, t0: performance.now() }; }, [i]);
  useEffect(() => {
    if (!playing) return;
    const id = window.setTimeout(() => { if (i >= steps.length - 1) { setPlaying(false); setDone(true); } else setI(i + 1); }, i < 0 ? 300 : STEP_MS);
    return () => window.clearTimeout(id);
  }, [playing, i, steps.length]);

  useEffect(() => {
    const canvas = cv.current; if (!canvas) return;
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    const cs = getComputedStyle(document.documentElement);
    const pal: Pal = { a: cs.getPropertyValue("--primary").trim() || "#00d8c8", b: cs.getPropertyValue("--accent-purple").trim() || "#9b5de5", ok: "#22e58a", bad: "#ff4d6d", warn: "#ffb020", dim: "#4a5d86" };
    const data = series({ story: "ddos", ...cfgRef.current });
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const frame = (now: number) => {
      const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth;
      if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round((w * H * dpr) / W); }
      ctx.setTransform(canvas.width / W, 0, 0, canvas.width / W, 0, 0);
      const { i: st, t0 } = live.current, sp = now - t0;
      drawBackdrop(ctx, now, pal);
      if (scene === "radar") drawRadar(ctx, now, st, sp, pal);
      else if (scene === "flood") drawFlood(ctx, now, st, sp, pal, { story: "ddos", ...cfgRef.current }, data);
      else if (scene === "shield") drawShield(ctx, now, st, sp, pal, cfgRef.current, steps.length);
      else if (scene === "bars") drawBars(ctx, now, st, sp, pal);
      else drawStride(ctx, now, st, sp, pal);
      if (!reduce) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [scene, steps.length]);

  const start = () => { manual.current = false; setDone(false); setI(-1); setPlaying(true); };
  const cur = i >= 0 ? steps[i] : null;
  return (
    <div className="nm-card hud-sim" ref={box}>
      <div className="nm-row" style={{ justifyContent: "space-between" }}>
        <div><h2>{title}</h2><div className="sub">Press start to watch the sequence, or click an objective to jump to it.</div></div>
        <div className="nm-row">
          <button className="nm-btn" onClick={start}>{playing ? "↻ Restart" : done ? "▶ Play again" : "▶ Start"}</button>
          {playing && <button className="nm-btn ghost" onClick={() => { manual.current = true; setPlaying(false); }}>❚❚ Pause</button>}
        </div>
      </div>
      <div className="hud-sim-grid">
        <ol className="hud-quest">
          {steps.map((st, n) => (
            <li key={st.label} className={n === i ? "on" : n < i || (done && n <= i) ? "done" : ""} onClick={() => { manual.current = true; setPlaying(false); setDone(false); setI(n); }}>
              <span className="g">{n < i ? "✔" : n === i ? "▶" : "◇"}</span><span><b>{st.label}</b></span>
            </li>
          ))}
        </ol>
        <div className="hud-view">
          <canvas ref={cv} className="hud-canvas" aria-label="Animated simulation" />
          <div className="hud-tl">{title.toUpperCase()}</div>
          <div className="hud-tr"><i className={playing ? "live" : ""} />{playing ? "PLAYING" : "PAUSED"}</div>
          <div className="hud-bl">STEP {Math.max(i + 1, 0)}/{steps.length}</div>
          {i < 0 && !playing && !done && <button className="hud-start" onClick={start}>PRESS START</button>}
          {done && !playing && <button className="hud-start done" onClick={start}>MISSION COMPLETE ★<small>press to replay</small></button>}
          <div className="hud-scan" />
        </div>
      </div>
      <div className="hud-xp"><i style={{ width: `${((Math.max(i, -1) + 1) / steps.length) * 100}%` }} /></div>
      <div className="hud-comm"><span className="hud-comm-tag">NOTE</span> {cur ? <span style={{ color: cur.bad ? "var(--bad)" : "var(--tx)" }}><b>{cur.label}.</b> <Typed key={cur.label} text={cur.text} speed={14} /></span> : <span style={{ color: "var(--mut)" }}>Awaiting orders. This is an illustration of the process, not live data.</span>}</div>
    </div>
  );
}


/** Process explainer: a static, readable step-through (no autoplay, no canvas, nothing moves on its own). */
export function HowItWorks({ steps, title = "How it works" }: { steps: DemoStep[]; title?: string; scene?: SceneKind; cfg?: SceneCfg }) {
  const [i, setI] = useState(0);
  const cur = steps[Math.min(i, steps.length - 1)];
  if (!cur) return null;
  return (
    <div className="nm-card flow">
      <h2>{title}</h2>
      <ol className="flow-steps" role="tablist" aria-label={title}>
        {steps.map((s, n) => (
          <li key={s.label}>
            <button type="button" role="tab" aria-selected={n === i} className={"flow-step" + (n === i ? " on" : "") + (s.bad ? " bad" : "")} onClick={() => setI(n)}>
              <span className="flow-n">{n + 1}</span><span className="flow-l">{s.label}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="flow-body">
        <div className={"flow-badge" + (cur.bad ? " bad" : "")}>Step {i + 1} of {steps.length}</div>
        <h3>{cur.label}</h3>
        <p>{cur.text}</p>
        <div className="flow-nav">
          <button type="button" className="nm-btn ghost" disabled={i === 0} onClick={() => setI(i - 1)}>Previous</button>
          <button type="button" className="nm-btn" disabled={i >= steps.length - 1} onClick={() => setI(i + 1)}>Next step</button>
        </div>
      </div>
    </div>
  );
}
