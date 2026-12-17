/* Fortress: a build-and-defend game. Between waves you spend credits to build weapon turrets around the server.
   Each wave, attackers march in from every side. Damage stays: turrets do not heal on their own. A few repair patches arrive each wave, and that is all the repairing you get. */
import { useEffect, useRef, useState } from "react";
import { Frame } from "./LabFrame";
import { grit } from "./gritfx";
import { enemy } from "./gamestyle";
import { dg as dg0, sg as sg0, ft as ft0, useSound } from "./dgsound";
import { makeGate } from "./demoGate";
import { DemoBar } from "./DemoBar";

/* The fortress builds and defends itself as a silent demo; sound switches on when the visitor turns it on or presses Play. */
const { g: gate, hush } = makeGate();
const snd = hush(dg0), sg = hush(sg0), ft = hush(ft0);

const COLS = 22, ROWS = 10, CS = 40, GX = 40, GY = 60, GW = COLS * CS, GH = ROWS * CS, W = 960, H = 520, SC0 = 10, SR0 = 4;
const SX = GX + (SC0 + 1) * CS, SY = GY + (SR0 + 1) * CS;
const mono = "'JetBrains Mono',ui-monospace,monospace";
/* tools: 0 wall (no longer buildable; kept so the turret numbers below do not shift), 1 WAF, 2 CSP, 3 Rate limit, 4 MFA */
const TOOLS = [
  { k: "Wall", col: "#8aa0c0", cost: 15, hp: [120, 264, 480], what: "Attackers must chew through it", weak: -1 },
  { k: "WAF", col: "#4aa8ff", cost: 30, hp: [110, 155, 205], what: "Rapid fire. Shreds SQL injection", weak: 0, dmg: 7, cd: 0.3, rng: 150 },
  { k: "CSP", col: "#c06bff", cost: 55, hp: [110, 155, 205], what: "Long range. Shreds XSS scripts", weak: 1, dmg: 19, cd: 0.8, rng: 190 },
  { k: "Rate limit", col: "#ffb020", cost: 70, hp: [110, 155, 205], what: "Area damage and slows. Shreds floods", weak: 2, dmg: 6, cd: 0.6, rng: 130 },
  { k: "MFA", col: "#ff6b4a", cost: 85, hp: [110, 155, 205], what: "Slow, heavy hits. Shreds brute force", weak: 3, dmg: 84, cd: 2, rng: 230 },
];
/* enemy kinds: 0 SQL injection, 1 XSS, 2 flood bot, 3 brute force, 4 zero-day boss */
const EN = [
  { k: "SQL injection", col: "#ff4d6d", cat: 0, hp: 45, sp: 55, dps: 12, s: 11, cost: 2, rew: 6, ranged: 0 },
  { k: "XSS script", col: "#c06bff", cat: 1, hp: 36, sp: 42, dps: 9, s: 11, cost: 3, rew: 8, ranged: 140 },
  { k: "Flood bot", col: "#ffb020", cat: 2, hp: 16, sp: 78, dps: 6, s: 7, cost: 3, rew: 3, ranged: 0 },
  { k: "Brute force", col: "#ff7a45", cat: 3, hp: 170, sp: 34, dps: 30, s: 15, cost: 6, rew: 14, ranged: 0 },
  { k: "Zero-day", col: "#ffe066", cat: 4, hp: 1000, sp: 26, dps: 55, s: 24, cost: 30, rew: 80, ranged: 0 },
  { k: "Ransomware", col: "#ff3df0", cat: 5, hp: 90, sp: 40, dps: 10, s: 12, cost: 5, rew: 12, ranged: 0 },
];
type S = { t: number; lvl: number; hp: number; r: number; c: number; cd: number; ang: number; fl: number; paid: number; lock: number };
type E = { id: number; kind: number; x: number; y: number; hp: number; max: number; slow: number; fl: number; atk: number };
type Pl = { kind: number; side: number; pos: number; t: number };
type Bm = { x0: number; y0: number; x1: number; y1: number; col: string; t: number; ring: number };
type Pt = { x: number; y: number; vx: number; vy: number; l: number; c: string };
type Sel = { name: string; lvl: number; hp: number; max: number; up: number; sell: number; repair: boolean; srv: boolean };
type Hud = { score: number; best: number; wave: number; credits: number; patches: number; hp: number; phase: string; tool: number; sel: Sel | null; tip: string; good: boolean; plan: string; speed: number; over: boolean; reason: string; kills: number; demo: boolean };
const bestGet = () => { try { return Number(localStorage.getItem("nexus-fortress2-best") || 0); } catch { return 0; } };
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;
const upCost = (s: S) => Math.round(TOOLS[s.t]!.cost * s.lvl * 0.9);

export function Fortress() {
  const cv = useRef<HTMLCanvasElement>(null);
  const api = useRef({ start: () => {}, wave: () => {}, tool: (_t: number) => {}, upgrade: () => {}, repair: () => {}, sell: () => {}, speed: () => {} });
  const [h, setH] = useState<Hud>({ score: 0, best: bestGet(), wave: 1, credits: 0, patches: 0, hp: 100, phase: "idle", tool: 1, sel: null, tip: "", good: true, plan: "", speed: 1, over: false, reason: "", kills: 0, demo: true });
  const [sOn, setSOn] = useSound();
  const [dq, setDq] = useState(true);   // the demo is silent until the visitor switches sound on
  const demoSound = () => { if (gate.quiet) { gate.quiet = false; dg0.setEnabled(true); setSOn(true); setDq(false); } else { gate.quiet = true; setDq(true); } };

  useEffect(() => {
    const c = cv.current!, ctx = c.getContext("2d")!;
    let sc = 1; const fit = () => { const dpr = Math.min(1.5, devicePixelRatio || 1), r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, (r.width * H) / W * dpr); sc = c.width / W; }; fit(); addEventListener("resize", fit);
    let vis = true; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }); io.observe(c);
    let grid: (S | null)[][] = Array.from({ length: ROWS }, () => Array<S | null>(COLS).fill(null)), en: E[] = [], plan: Pl[] = [], queue: Pl[] = [], bms: Bm[] = [], pts: Pt[] = [], pops: { x: number; y: number; t: number; txt: string; c: string }[] = [];
    let phase = "idle", wave = 1, credits = 0, patches = 0, hp = 100, score = 0, kills = 0, tool = 1, sel: S | "srv" | null = null, speed = 2, clock = 0, spT = 0, id = 0, tip = "", good = true, reason = "", best = bestGet(), last = performance.now(), hudT = 0, raf = 0, hover = { r: -1, c: -1 }, shake = 0, flashS = -9, sndT = 0, hitT = 0, banner = "", bannerT = -9;
    let demo = true, botT = 0.6, botB = 0, overT = 0;   // demo: the computer builds and plays
    const tipSet = (t: string, g = true) => { tip = t; good = g; };
    const maxHp = (s: S) => TOOLS[s.t]!.hp[s.lvl - 1]!;
    const burst = (x: number, y: number, col: string, n: number) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = 30 + Math.random() * 150; pts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 0.4 + Math.random() * 0.5, c: col }); } };
    const cellXY = (r: number, cc: number) => ({ x: GX + cc * CS + CS / 2, y: GY + r * CS + CS / 2 });
    const isSrv = (r: number, cc: number) => r >= SR0 && r < SR0 + 2 && cc >= SC0 && cc < SC0 + 2;
    const makePlan = (w: number): Pl[] => {
      let pts2 = 14 + w * 7; const p: Pl[] = []; const allowed = [0, 2]; if (w >= 2) allowed.push(1); if (w >= 3) allowed.push(3); if (w >= 6) allowed.push(5);
      if (w % 4 === 1 && w >= 5) { for (let b = 0; b < (w >= 9 ? 2 : 1); b++) p.push({ kind: 4, side: Math.floor(Math.random() * 4), pos: Math.random(), t: 0 }); pts2 -= 5; }
      let g = 0; while (pts2 > 0 && g++ < 200) { const k = pick(allowed), n = k === 2 ? 5 : 1, cost = EN[k]!.cost; if (cost > pts2 && k !== 0) continue; pts2 -= cost; const side = Math.floor(Math.random() * 4), pos = 0.1 + Math.random() * 0.8; for (let i = 0; i < n; i++) p.push({ kind: k, side, pos: Math.min(0.98, pos + i * 0.015), t: 0 }); }
      /* every wave has a few more attackers than the one before */
      while (p.length < Math.round(22 + 2.4 * w)) p.push({ kind: 0, side: Math.floor(Math.random() * 4), pos: 0.1 + Math.random() * 0.8, t: 0 });
      p.sort(() => Math.random() - 0.5); const gapT = Math.max(0.16, 0.6 - w * 0.035); p.forEach((q, i) => { q.t = i * gapT * (0.6 + Math.random() * 0.8); }); return p;
    };
    const planText = (p: Pl[]) => { const n = [0, 0, 0, 0, 0, 0]; for (const q of p) n[q.kind]!++; return n.map((v, i) => (v ? `${v}× ${EN[i]!.k}` : "")).filter(Boolean).join(" · "); };
    const reset = (asDemo = false) => { demo = asDemo; botT = 0.6; botB = 0; overT = 0; if (!asDemo) gate.quiet = false; snd.start(); grid = Array.from({ length: ROWS }, () => Array<S | null>(COLS).fill(null)); en = []; bms = []; pts = []; pops = []; queue = []; wave = 1; credits = 400; patches = 2; hp = 100; score = 0; kills = 0; tool = 1; sel = null; speed = 2; clock = 0; flashS = -9; sndT = -9; hitT = -9; bannerT = -9; reason = ""; phase = "build"; plan = makePlan(1); tipSet(asDemo ? "The computer is building turrets around the server and defending it. Press Play it yourself to take over." : "BUILD PHASE: spend credits on turrets around the server, then press Start wave. Damage stays, so build in layers."); };
    api.current.start = () => reset(false);
    const place = (r: number, cc: number) => {
      const T = TOOLS[tool]!; if (credits < T.cost) { tipSet(`Not enough credits for a ${T.k} (${T.cost}).`, false); sg.miss(); return; }
      credits -= T.cost; const s: S = { t: tool, lvl: 1, hp: T.hp[0]!, r, c: cc, cd: 0.5, ang: 0, fl: clock, paid: T.cost, lock: 0 }; grid[r]![cc] = s; ft.lock(); const p = cellXY(r, cc); burst(p.x, p.y, T.col, 8); tipSet(`${T.k} built. ${T.what}.`);
    };
    const selInfo = (): Sel | null => { if (!sel) return null; if (sel === "srv") return { name: "SERVER", lvl: 0, hp: Math.round(hp), max: 100, up: 0, sell: 0, repair: hp < 100, srv: true }; const T = TOOLS[sel.t]!; return { name: T.k, lvl: sel.lvl, hp: Math.round(sel.hp), max: maxHp(sel), up: sel.lvl < 3 ? upCost(sel) : 0, sell: Math.floor(sel.paid * 0.5), repair: sel.hp < maxHp(sel), srv: false }; };
    const upgrade = () => { if (phase !== "build" || !sel || sel === "srv" || sel.lvl >= 3) return; const cost = upCost(sel); if (credits < cost) { tipSet(`Upgrade costs ${cost} credits.`, false); sg.miss(); return; } credits -= cost; sel.paid += cost; const before = maxHp(sel); sel.lvl++; sel.hp += maxHp(sel) - before; sel.fl = clock; ft.lock(); sg.streak(); const p = cellXY(sel.r, sel.c); burst(p.x, p.y, "#ffe066", 14); tipSet(`${TOOLS[sel.t]!.k} upgraded to level ${sel.lvl}. Bigger damage and range, and tougher. Damage already taken is not healed.`); };
    const repair = () => { if (phase !== "build" || !sel) return; if (patches < 1) { tipSet("No repair patches left. You get 2 more after the next wave.", false); sg.miss(); return; } if (sel === "srv") { if (hp >= 100) return; hp = Math.min(100, hp + 30); patches--; ft.lock(); tipSet("Server patched: +30% integrity."); return; } if (sel.hp >= maxHp(sel)) return; sel.hp = maxHp(sel); patches--; sel.fl = clock; ft.lock(); tipSet("Repaired to full. Patches are limited, so choose carefully."); };
    const sell = () => { if (phase !== "build" || !sel || sel === "srv") return; credits += Math.floor(sel.paid * 0.5); const p = cellXY(sel.r, sel.c); grid[sel.r]![sel.c] = null; burst(p.x, p.y, "#8aa0c0", 8); sel = null; ft.crumble(); tipSet("Sold for half of what you spent."); };
    const startWave = () => { if (phase !== "build") return; phase = "fight"; sel = null; queue = plan.map((q) => ({ ...q })); spT = 0; sg.wave(); if (plan.some((q) => q.kind === 4)) { sg.boss(); } banner = "WAVE " + wave; bannerT = clock; tipSet(`WAVE ${wave} incoming. ${wave >= 6 ? "Ransomware locks any turret it touches for 5 seconds. " : ""}Turrets fire automatically. Walls and turrets keep any damage they take.`); };
    const spawnAt = (q: Pl) => { const E = EN[q.kind]!, hm = 1 + 0.26 * (wave - 1) + 0.02 * (wave - 1) ** 2; let x = 0, y = 0; if (q.side === 0) { x = GX + q.pos * GW; y = GY - 22; } else if (q.side === 1) { x = GX + GW + 22; y = GY + q.pos * GH; } else if (q.side === 2) { x = GX + q.pos * GW; y = GY + GH + 22; } else { x = GX - 22; y = GY + q.pos * GH; } en.push({ id: ++id, kind: q.kind, x, y, hp: E.hp * hm, max: E.hp * hm, slow: 0, fl: -9, atk: 0 }); };
    const dmgStruct = (s: S, d: number) => { s.hp -= d; s.fl = clock; if (clock - hitT > 0.12) { hitT = clock; ft.hit(); } if (s.hp <= 0) { grid[s.r]![s.c] = null; const p = cellXY(s.r, s.c); burst(p.x, p.y, TOOLS[s.t]!.col, 14); pops.push({ x: p.x, y: p.y - 12, t: clock, txt: "DESTROYED", c: "#ff6b86" }); ft.crumble(); shake = Math.max(shake, 0.2); if (sel === s) sel = null; } };
    const dmgSrv = (d: number) => { hp -= d * 0.4; flashS = clock; if (clock - hitT > 0.15) { hitT = clock; sg.crack(1 - Math.max(0, hp) / 100); } shake = Math.max(shake, 0.15); if (hp <= 0) { hp = 0; phase = "over"; reason = "SERVER BREACHED"; shake = 1; burst(SX, SY, "#ff4d6d", 70); sg.shatter(); if (score > best && !demo) { best = Math.round(score); try { localStorage.setItem("nexus-fortress2-best", String(best)); } catch { /* ignore */ } } } };
    const kill = (e: E) => { en = en.filter((q) => q !== e); const E = EN[e.kind]!; kills++; credits += E.rew; score += E.rew * 3; burst(e.x, e.y, E.col, e.kind === 4 ? 50 : 10); pops.push({ x: e.x, y: e.y - 14, t: clock, txt: "+" + E.rew, c: "#ffe066" }); if (e.kind === 4) { sg.bossDown(); shake = 0.6; } else if (clock - sndT > 0.1) { sndT = clock; ft.stop(); } };
    const down = (e: PointerEvent) => {
      const r0 = c.getBoundingClientRect(), mx = ((e.clientX - r0.left) / r0.width) * W, my = ((e.clientY - r0.top) / r0.height) * H, cc = Math.floor((mx - GX) / CS), r = Math.floor((my - GY) / CS); if (demo || phase === "idle" || phase === "over" || r < 0 || r >= ROWS || cc < 0 || cc >= COLS) return; e.preventDefault();
      if (isSrv(r, cc)) { sel = "srv"; tool = -1; return; } const s = grid[r]![cc];
      if (s) { sel = s; tool = -1; return; }
      if (phase === "build" && tool >= 0) { place(r, cc); sel = null; } else { sel = null; }
    };
    const mv = (e: PointerEvent) => { const r0 = c.getBoundingClientRect(), mx = ((e.clientX - r0.left) / r0.width) * W, my = ((e.clientY - r0.top) / r0.height) * H; hover = { r: Math.floor((my - GY) / CS), c: Math.floor((mx - GX) / CS) }; };
    c.addEventListener("pointerdown", down); c.addEventListener("pointermove", mv); c.addEventListener("pointerleave", () => { hover = { r: -1, c: -1 }; });
    api.current.wave = startWave; api.current.upgrade = upgrade; api.current.repair = repair; api.current.sell = sell; api.current.tool = (t) => { tool = t; sel = null; }; api.current.speed = () => { speed = 2; };
    const keyH = (e: KeyboardEvent) => { const tg = e.target as HTMLElement | null; if (tg && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(tg.tagName)) return; if (!vis || demo || phase === "idle" || phase === "over") return; const k = e.key.toLowerCase(); if (k >= "1" && k <= "4") { tool = Number(k); sel = null; } else if (k === "escape" || k === "0") { tool = -1; sel = null; } else if (k === "u") upgrade(); else if (k === "r") repair(); else if (k === "x") sell(); else if (k === " " || k === "enter") { e.preventDefault(); startWave(); } };
    addEventListener("keydown", keyH);

    const icon = (k: number, x: number, y: number, s: number, col: string) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 2.2; ctx.lineJoin = "round"; ctx.lineCap = "round";
      if (k === 1) { ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(7, -5); ctx.lineTo(6, 3); ctx.lineTo(0, 8); ctx.lineTo(-6, 3); ctx.lineTo(-7, -5); ctx.closePath(); ctx.stroke(); }
      else if (k === 2) { ctx.beginPath(); ctx.moveTo(-3, -6); ctx.lineTo(-8, 0); ctx.lineTo(-3, 6); ctx.moveTo(3, -6); ctx.lineTo(8, 0); ctx.lineTo(3, 6); ctx.stroke(); }
      else if (k === 3) { ctx.beginPath(); ctx.arc(0, 3, 8, Math.PI, 0); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, 3); ctx.lineTo(4, -4); ctx.stroke(); }
      else if (k === 4) { ctx.beginPath(); ctx.arc(-3, -2, 4, 0, 6.3); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, 1); ctx.lineTo(8, 8); ctx.moveTo(5, 5); ctx.lineTo(8, 2); ctx.stroke(); }
      ctx.restore();
    };
    const hpBar = (x: number, y: number, w: number, v: number) => { ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(x, y, w, 4); ctx.fillStyle = v > 0.55 ? "#3dffa0" : v > 0.25 ? "#ffd24a" : "#ff4d6d"; ctx.fillRect(x, y, w * Math.max(0, v), 4); };
    const drawStruct = (s: S) => {
      const p = cellXY(s.r, s.c), T = TOOLS[s.t]!, x = p.x - CS / 2, y = p.y - CS / 2, mh = maxHp(s), frac = s.hp / mh, lc = s.lvl === 3 ? "#ffe066" : s.lvl === 2 ? "#7ff3ea" : T.col;
      ctx.save();
      if (s.t === 0) { const g = ctx.createLinearGradient(x, y, x, y + CS); g.addColorStop(0, "#5a6e8c"); g.addColorStop(1, "#2c394e"); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x + 2, y + 2, CS - 4, CS - 4, 5); ctx.fill(); ctx.strokeStyle = s.lvl > 1 ? lc : "#8aa0c0"; ctx.lineWidth = s.lvl > 1 ? 2.5 : 1.5; ctx.stroke(); ctx.fillStyle = "rgba(255,255,255,.35)"; for (const [dx, dy] of [[7, 7], [CS - 7, 7], [7, CS - 7], [CS - 7, CS - 7]]) { ctx.beginPath(); ctx.arc(x + dx!, y + dy!, 1.6, 0, 6.3); ctx.fill(); } if (s.lvl > 1) { ctx.strokeStyle = "rgba(255,255,255,.18)"; ctx.beginPath(); ctx.moveTo(x + 6, y + CS / 2); ctx.lineTo(x + CS - 6, y + CS / 2); ctx.stroke(); } }
      else {
        const bg = ctx.createLinearGradient(x, y, x, y + CS); bg.addColorStop(0, "#1d2d4c"); bg.addColorStop(1, "#0a1224");
        ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(x + 2, y + 2, CS - 4, CS - 4, 7); ctx.fill();
        ctx.strokeStyle = "#3b4d6b"; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.strokeStyle = lc; ctx.globalAlpha = 0.35; ctx.lineWidth = 1; ctx.beginPath(); ctx.roundRect(x + 5, y + 5, CS - 10, CS - 10, 5); ctx.stroke(); ctx.globalAlpha = 1;
        ctx.fillStyle = "rgba(255,255,255,.28)"; for (const [dx, dy] of [[6, 6], [CS - 6, 6], [6, CS - 6], [CS - 6, CS - 6]]) { ctx.beginPath(); ctx.arc(x + dx!, y + dy!, 1.4, 0, 6.3); ctx.fill(); }
        /* turret ring */
        const rg = ctx.createRadialGradient(p.x - 4, p.y - 4, 2, p.x, p.y, 15); rg.addColorStop(0, "#ffffff"); rg.addColorStop(0.35, T.col); rg.addColorStop(1, "#101a2e");
        ctx.shadowColor = lc; ctx.shadowBlur = s.lvl > 1 ? 10 : 5; ctx.fillStyle = rg; ctx.strokeStyle = lc; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, 6.3); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
        /* barrels, one look per turret type */
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(s.ang); ctx.lineCap = "round";
        const kick = 0;
        if (s.t === 1) { for (const o of [-3.6, 3.6]) { ctx.strokeStyle = "#cfdcf5"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(6, o); ctx.lineTo(19 - kick, o); ctx.stroke(); ctx.strokeStyle = T.col; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(16, o); ctx.lineTo(19, o); ctx.stroke(); } }
        else if (s.t === 2) { ctx.strokeStyle = "#d9c3ff"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(20, 0); ctx.stroke(); ctx.fillStyle = T.col; ctx.beginPath(); ctx.moveTo(15, -5); ctx.lineTo(22, 0); ctx.lineTo(15, 5); ctx.closePath(); ctx.fill(); }
        else if (s.t === 3) { ctx.strokeStyle = T.col; ctx.lineWidth = 2; ctx.setLineDash([3, 3]); ctx.lineDashOffset = -clock * 12; ctx.beginPath(); ctx.arc(0, 0, 17, 0, 6.3); ctx.stroke(); ctx.setLineDash([]); ctx.strokeStyle = "#ffe3a8"; ctx.lineWidth = 3; for (const a of [0, 2.094, -2.094]) { ctx.beginPath(); ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6); ctx.lineTo(Math.cos(a) * 14, Math.sin(a) * 14); ctx.stroke(); ctx.fillStyle = T.col; ctx.beginPath(); ctx.arc(Math.cos(a) * 15, Math.sin(a) * 15, 2.2, 0, 6.3); ctx.fill(); } }
        else { ctx.strokeStyle = "#ffd0c2"; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(17, 0); ctx.stroke(); ctx.fillStyle = "#3a1a14"; ctx.fillRect(16, -5, 6, 10); ctx.fillStyle = T.col; ctx.fillRect(21, -4, 2, 8); }
        ctx.restore();
        /* hub */
        ctx.fillStyle = "#0b1226"; ctx.beginPath(); ctx.arc(p.x, p.y, 6.5, 0, 6.3); ctx.fill(); ctx.strokeStyle = lc; ctx.lineWidth = 1.2; ctx.stroke(); icon(s.t, p.x, p.y, 0.5, T.col);
        /* level pips, and a gold frame at max level */
        for (let i = 0; i < s.lvl; i++) { ctx.fillStyle = "#ffe066"; ctx.shadowColor = "#ffe066"; ctx.shadowBlur = 4; ctx.beginPath(); ctx.moveTo(x + 8 + i * 7, y + CS - 9); ctx.lineTo(x + 11 + i * 7, y + CS - 6); ctx.lineTo(x + 8 + i * 7, y + CS - 3); ctx.lineTo(x + 5 + i * 7, y + CS - 6); ctx.closePath(); ctx.fill(); } ctx.shadowBlur = 0;
        if (s.lvl === 3) { ctx.strokeStyle = "#ffe066"; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x + 1.5, y + 1.5, CS - 3, CS - 3, 7); ctx.stroke(); }
      }
      if (frac < 0.55) { ctx.strokeStyle = "rgba(0,0,0,.7)"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x + 8, y + 5); ctx.lineTo(x + 18, y + 17); ctx.lineTo(x + 13, y + 27); ctx.stroke(); if (frac < 0.28) { ctx.beginPath(); ctx.moveTo(x + 31, y + 6); ctx.lineTo(x + 23, y + 20); ctx.lineTo(x + 30, y + 33); ctx.stroke(); } }
      if (s.lock > 0) { ctx.fillStyle = "rgba(255,61,240,.28)"; ctx.fillRect(x + 2, y + 2, CS - 4, CS - 4); ctx.strokeStyle = "#ff3df0"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x + 8, y + 8); ctx.lineTo(x + CS - 8, y + CS - 8); ctx.moveTo(x + CS - 8, y + 8); ctx.lineTo(x + 8, y + CS - 8); ctx.stroke(); }
      if (clock - s.fl < 0.12) { ctx.fillStyle = "rgba(255,255,255,.5)"; ctx.fillRect(x + 2, y + 2, CS - 4, CS - 4); }
      if (frac < 0.999) hpBar(x + 5, y + 2, CS - 10, frac);
      if (sel === s) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.lineDashOffset = -clock * 20; ctx.strokeRect(x - 1, y - 1, CS + 2, CS + 2); ctx.setLineDash([]); if (s.t > 0) { ctx.strokeStyle = T.col; ctx.globalAlpha = 0.3; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.x, p.y, T.rng! * (1 + 0.1 * (s.lvl - 1)), 0, 6.3); ctx.stroke(); } }
      ctx.restore();
    };

    /* the demo player: builds where the next wave will push, upgrades and repairs, then starts the wave */
    const botAct = () => {
      const mine: S[] = []; for (const row of grid) for (const q of row) if (q) mine.push(q);
      const hurt = mine.find((q) => q.hp < maxHp(q) * 0.5);
      if (patches > 0 && hurt) { sel = hurt; repair(); sel = null; return; }
      if (patches > 0 && hp < 70) { sel = "srv"; repair(); sel = null; return; }
      if (mine.length < 7 + wave * 2) {
        const n = [0, 0, 0, 0, 0, 0]; for (const q of plan) n[q.kind]!++;
        const own = [0, 0, 0, 0, 0]; for (const q of mine) own[q.t]!++;
        let bt = 0, bs = -1; for (let t = 1; t <= 4; t++) { if (credits < TOOLS[t]!.cost) continue; const v = (n[TOOLS[t]!.weak]! + (t === 4 ? n[4]! * 2 : 0) + 1) / (1 + own[t]! * 0.6); if (v > bs) { bs = v; bt = t; } }
        if (bt) {
          const cands: { r: number; c: number; d: number }[] = [];
          for (let r = 0; r < ROWS; r++) for (let cc = 0; cc < COLS; cc++) { if (grid[r]![cc] || isSrv(r, cc)) continue; const dr = r < SR0 ? SR0 - r : r > SR0 + 1 ? r - (SR0 + 1) : 0, dc = cc < SC0 ? SC0 - cc : cc > SC0 + 1 ? cc - (SC0 + 1) : 0, d = Math.max(dr, dc); if (d >= 2 && d <= 4) cands.push({ r, c: cc, d }); }
          cands.sort((a, b) => a.d - b.d || Math.random() - 0.5);
          const q = cands[Math.floor(Math.random() * Math.min(cands.length, 10))];
          if (q) { tool = bt; place(q.r, q.c); sel = null; return; }
        }
      }
      const up = mine.filter((q) => q.lvl < 3 && q.t > 0 && credits >= upCost(q)).sort((a, b) => a.lvl - b.lvl)[0];
      if (up) { sel = up; upgrade(); sel = null; return; }
      if (botB > 2.4) { if (wave > 7) reset(true); else { botB = 0; startWave(); } }
    };
    reset(true);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame); if (now - last < 12) return; const rdt = Math.min(0.05, (now - last) / 1000); last = now; if (!vis || document.hidden) return; clock += rdt; const dt = rdt * speed;
      if (demo) { if (phase === "over") { overT += rdt; if (overT > 2.5) reset(true); } else { hp = Math.max(hp, 25); if (phase === "build") { botT -= rdt; botB += rdt; if (botT <= 0) { botT = 0.45; botAct(); } } } }
      if (shake > 0) shake = Math.max(0, shake - rdt * 2);
      if (phase === "fight") {
        spT += dt; const dm = 1 + 0.04 * (wave - 1); while (queue.length && queue[0]!.t <= spT) spawnAt(queue.shift()!);
        const structs: S[] = []; for (const row of grid) for (const s of row) if (s) structs.push(s);
        for (const e of [...en]) {
          const E = EN[e.kind]!; e.slow = Math.max(0, e.slow - dt); const sp = E.sp * (e.slow > 0 ? 0.5 : 1) * dt; e.atk = Math.max(0, e.atk - dt);
          const dx = SX - e.x, dy = SY - e.y, L = Math.hypot(dx, dy) || 1;
          if (E.ranged) { let t: S | null = null, bd = E.ranged; for (const s of structs) { const p = cellXY(s.r, s.c), d = Math.hypot(p.x - e.x, p.y - e.y); if (d < bd) { bd = d; t = s; } } if (t) { const p = cellXY(t.r, t.c); dmgStruct(t, E.dps * dm * dt); e.atk = 0.15; bms.push({ x0: e.x, y0: e.y, x1: p.x, y1: p.y, col: E.col, t: clock, ring: 0 }); continue; } if (L <= E.ranged) { dmgSrv(E.dps * dm * dt); e.atk = 0.15; bms.push({ x0: e.x, y0: e.y, x1: SX, y1: SY, col: E.col, t: clock, ring: 0 }); continue; } e.x += dx / L * sp; e.y += dy / L * sp; continue; }
          const nx = e.x + dx / L * sp, ny = e.y + dy / L * sp, r = Math.floor((ny - GY) / CS), cc = Math.floor((nx - GX) / CS);
          if (r >= 0 && r < ROWS && cc >= 0 && cc < COLS) { if (isSrv(r, cc)) { dmgSrv(E.dps * dm * dt); e.atk = 0.15; continue; } const s = grid[r]![cc]; if (s) { dmgStruct(s, E.dps * dm * dt); if (e.kind === 5 && s.t > 0) s.lock = 5; e.atk = 0.15; if (Math.random() < 0.3) burst(nx, ny, E.col, 1); continue; } }
          e.x = nx; e.y = ny;
        }
        for (const s of structs) { if (s.t === 0 || !grid[s.r]![s.c]) continue; const T = TOOLS[s.t]!, p = cellXY(s.r, s.c), rng = T.rng! * (1 + 0.1 * (s.lvl - 1)); s.cd -= dt; if (s.lock > 0) { s.lock -= dt; continue; }
          let t: E | null = null, bd = rng; for (const e of en) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; t = e; } }
          if (t) s.ang = Math.atan2(t.y - p.y, t.x - p.x);
          if (t && s.cd <= 0) { s.cd = T.cd! / (1 + 0.1 * (s.lvl - 1)); const mul = (1 + 0.38 * (s.lvl - 1)) * (t.kind === T.weak ? 2.2 : 1); const dmg = T.dmg! * mul;
            if (s.t === 3) { for (const e of [...en]) if (Math.hypot(e.x - t.x, e.y - t.y) < 58) { e.hp -= dmg * (e.kind === T.weak ? 1 : 1); e.slow = 1.6; e.fl = clock; if (e.hp <= 0) kill(e); } bms.push({ x0: p.x, y0: p.y, x1: t.x, y1: t.y, col: T.col, t: clock, ring: 58 }); }
            else { t.hp -= dmg; t.fl = clock; bms.push({ x0: p.x, y0: p.y, x1: t.x, y1: t.y, col: T.col, t: clock, ring: 0 }); if (t.hp <= 0) kill(t); }
            if (clock - sndT > 0.07) { sndT = clock; sg.zap(s.t - 1, false); } } }
        if (phase === "fight" && !queue.length && !en.length) { phase = "build"; credits += 50 + wave * 7; patches = Math.min(4, patches + 2); score += 100 * wave; sg.streak(); banner = `WAVE ${wave} CLEARED`; bannerT = clock; wave++; plan = makePlan(wave); tipSet(`WAVE CLEARED: +${55 + (wave - 1) * 10} credits, +2 repair patches (max 4). Rebuild, upgrade and repair, then start the next wave.`); }
      }
      bms = bms.filter((b) => clock - b.t < 0.14); for (const q of pts) { q.x += q.vx * rdt; q.y += q.vy * rdt; q.vx *= 0.96; q.vy *= 0.96; q.l -= rdt; } pts = pts.filter((q) => q.l > 0); if (pts.length > 300) pts = pts.slice(-300); pops = pops.filter((p) => clock - p.t < 1);
      if (performance.now() - hudT > 150) { hudT = performance.now(); setH({ score: Math.round(score), best, wave, credits, patches, hp: Math.round(hp), phase: demo ? "idle" : phase, tool, sel: selInfo(), tip, good, plan: planText(plan), speed, over: phase === "over" && !demo, reason, kills, demo }); }

      /* ---- draw ---- */
      ctx.setTransform(sc, 0, 0, sc, 0, 0); ctx.clearRect(0, 0, W, H); ctx.save(); if (shake > 0) ctx.translate((Math.random() - 0.5) * 12 * shake, (Math.random() - 0.5) * 12 * shake);
      const bg = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, 620); bg.addColorStop(0, "#112238"); bg.addColorStop(1, "#050a14"); ctx.fillStyle = bg; ctx.fillRect(-20, -20, W + 40, H + 40);
      ctx.fillStyle = "rgba(20,40,70,.45)"; ctx.fillRect(GX, GY, GW, GH); ctx.strokeStyle = "rgba(120,170,230,.12)"; ctx.lineWidth = 1; ctx.beginPath(); for (let i = 0; i <= COLS; i++) { ctx.moveTo(GX + i * CS, GY); ctx.lineTo(GX + i * CS, GY + GH); } for (let i = 0; i <= ROWS; i++) { ctx.moveTo(GX, GY + i * CS); ctx.lineTo(GX + GW, GY + i * CS); } ctx.stroke(); ctx.strokeStyle = "rgba(140,190,255,.35)"; ctx.lineWidth = 2; ctx.strokeRect(GX, GY, GW, GH);
      /* planned attack directions during the build phase */
      if (phase === "build") for (const q of plan) { const E = EN[q.kind]!; let x = 0, y = 0, a = 0; if (q.side === 0) { x = GX + q.pos * GW; y = GY - 14; a = Math.PI / 2; } else if (q.side === 1) { x = GX + GW + 14; y = GY + q.pos * GH; a = Math.PI; } else if (q.side === 2) { x = GX + q.pos * GW; y = GY + GH + 14; a = -Math.PI / 2; } else { x = GX - 14; y = GY + q.pos * GH; a = 0; } ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = E.col; ctx.globalAlpha = 0.5 + 0.3 * Math.sin(clock * 5); ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-5, -5); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill(); ctx.restore(); }
      /* build hover */
      if (phase === "build" && tool >= 0 && hover.r >= 0 && hover.r < ROWS && hover.c >= 0 && hover.c < COLS && !isSrv(hover.r, hover.c) && !grid[hover.r]![hover.c]) { const p = cellXY(hover.r, hover.c), T = TOOLS[tool]!; ctx.globalAlpha = 0.4; ctx.fillStyle = T.col; ctx.fillRect(p.x - CS / 2 + 2, p.y - CS / 2 + 2, CS - 4, CS - 4); ctx.globalAlpha = 1; if (tool > 0) { ctx.strokeStyle = T.col; ctx.globalAlpha = 0.35; ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.arc(p.x, p.y, T.rng!, 0, 6.3); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; } }
      for (const row of grid) for (const s of row) if (s) drawStruct(s);
      /* the server */
      { const hc = hp > 60 ? "#3dffa0" : hp > 30 ? "#ffd24a" : "#ff4d6d"; ctx.save(); ctx.shadowColor = hc; ctx.shadowBlur = clock - flashS < 0.25 ? 40 : 18 + 6 * Math.sin(clock * 3); ctx.fillStyle = clock - flashS < 0.25 ? "#3a0f1a" : "#0b1830"; ctx.strokeStyle = hc; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(GX + SC0 * CS + 3, GY + SR0 * CS + 3, CS * 2 - 6, CS * 2 - 6, 10); ctx.fill(); ctx.stroke(); ctx.restore(); ctx.strokeStyle = hc; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) ctx.strokeRect(SX - 18, SY - 22 + i * 15, 36, 11); ctx.fillStyle = hc; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(SX + 12, SY - 16.5 + i * 15, 2, 0, 6.3); ctx.fill(); }
        ctx.strokeStyle = hc; ctx.globalAlpha = 0.7; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(SX, SY, CS + 6, -Math.PI / 2, -Math.PI / 2 + 6.283 * hp / 100); ctx.stroke(); ctx.globalAlpha = 1; if (sel === "srv") { ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.lineDashOffset = -clock * 20; ctx.strokeRect(GX + SC0 * CS - 1, GY + SR0 * CS - 1, CS * 2 + 2, CS * 2 + 2); ctx.setLineDash([]); } if (hp < 60) { ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(SX - 8, SY - 38); ctx.lineTo(SX - 2, SY - 10); ctx.lineTo(SX - 12, SY + 12); ctx.stroke(); } }
      for (const e of en) { const E = EN[e.kind]!; if (e.kind === 4) { ctx.strokeStyle = E.col; ctx.globalAlpha = 0.5; ctx.lineWidth = 2; ctx.setLineDash([6, 8]); ctx.lineDashOffset = -clock * 30; ctx.beginPath(); ctx.arc(e.x, e.y, E.s + 12, 0, 6.3); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; } enemy(ctx, E.cat, e.x, e.y, E.s, E.col, clock); if (clock - e.fl < 0.1) { ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.beginPath(); ctx.arc(e.x, e.y, E.s, 0, 6.3); ctx.fill(); } if (e.hp < e.max - 0.5) hpBar(e.x - 13, e.y - E.s - 9, 26, e.hp / e.max); if (e.slow > 0) { ctx.strokeStyle = "#ffb020"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(e.x, e.y, E.s + 4, 0, 6.3); ctx.stroke(); } }
      for (const b of bms) { const k = 1 - (clock - b.t) / 0.14; ctx.save(); ctx.globalAlpha = k; ctx.strokeStyle = b.col; ctx.shadowColor = b.col; ctx.shadowBlur = bms.length > 10 ? 0 : 8; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(b.x0, b.y0); ctx.lineTo(b.x1, b.y1); ctx.stroke(); if (b.ring) { ctx.beginPath(); ctx.arc(b.x1, b.y1, b.ring * (1 - k * 0.5), 0, 6.3); ctx.stroke(); } ctx.restore(); }
      for (const q of pts) { ctx.globalAlpha = Math.max(0, q.l * 2); ctx.fillStyle = q.c; ctx.fillRect(q.x, q.y, 3, 3); } ctx.globalAlpha = 1;
      for (const p of pops) { const k = clock - p.t; ctx.globalAlpha = Math.max(0, 1 - k); ctx.fillStyle = p.c; ctx.font = `800 13px ${mono}`; ctx.textAlign = "center"; ctx.fillText(p.txt, p.x, p.y - k * 24); } ctx.globalAlpha = 1;
      /* top strip */
      ctx.textAlign = "left"; ctx.font = `700 13px ${mono}`; ctx.fillStyle = phase === "fight" ? "#ff8aa0" : "#7ff3ea"; ctx.fillText(phase === "fight" ? `WAVE ${wave} · ${en.length + queue.length} attackers left` : phase === "build" ? `BUILD PHASE · next: WAVE ${wave}` : "", GX, 30); ctx.fillStyle = "rgba(233,241,255,.7)"; ctx.font = `600 12px ${mono}`; if (phase === "build") ctx.fillText("Incoming: " + planText(plan), GX, 48);
      if (clock - bannerT < 1.6 && phase !== "idle") { const k = (clock - bannerT) / 1.6; ctx.globalAlpha = 1 - k; ctx.fillStyle = "#ffd166"; ctx.font = `800 34px ${mono}`; ctx.textAlign = "center"; ctx.fillText(banner, W / 2, GY + GH / 2 - 70 - k * 20); ctx.globalAlpha = 1; }
      ctx.restore(); if (hp < 35 && phase === "fight") { ctx.fillStyle = `rgba(255,30,60,${0.04 + 0.05 * Math.sin(clock * 7)})`; ctx.fillRect(0, 0, W, H); } grit(ctx, W, H, { grain: 0.07, scan: 0.05, vig: 0.5 });
    };
    raf = requestAnimationFrame(frame);
    return () => { gate.quiet = true; cancelAnimationFrame(raf); removeEventListener("resize", fit); removeEventListener("keydown", keyH); c.removeEventListener("pointerdown", down); c.removeEventListener("pointermove", mv); io.disconnect(); };
  }, []);

  const build = h.phase === "build", fight = h.phase === "fight";
  return (
    <Frame eyebrow="Build the fortress" title="Build turrets between waves. Survive the next one." note={null}>
      <div className="bb">
        <div className="bb-bar">
          <span><small>SCORE</small><b>{h.score.toLocaleString()}</b></span>
          <span><small>BEST</small><b>{h.best.toLocaleString()}</b></span>
          <span><small>WAVE</small><b>{h.wave}</b></span>
          <span><small>CREDITS</small><b className="hot">{h.credits}</b></span>
          <span><small>REPAIR PATCHES</small><b className={h.patches === 0 ? "" : "hot"}>{h.patches}</b></span>
          <span><small>SERVER</small><b className={h.hp < 40 ? "hot" : ""}>{h.hp}%</b></span>
        </div>
        <div className="bb-stage">
          <canvas ref={cv} style={{ aspectRatio: "960/520", cursor: build ? "crosshair" : "default" }} aria-label="Fortress build-and-defend game" />
          {h.demo && <DemoBar muted={dq} onSound={demoSound} onPlay={() => api.current.start()} />}
          {!h.demo && (h.phase === "idle" || h.over) && (
            <div className={`bb-ov ${h.over ? "bad" : ""}`}>
              <b>{h.over ? h.reason : "FORTRESS"}</b>
              <span>{h.over ? `Score ${h.score.toLocaleString()} · survived to wave ${h.wave} · ${h.kills} attackers destroyed` : "Between waves, spend credits to build weapon turrets around the server. Then the attackers march in from every side. Damage stays: nothing heals by itself, and you only get a few repair patches per wave. Layer your defences, upgrade your weapons, and match each weapon to the attacker it is best against."}</span>
              <button className="lb-btn" onClick={() => api.current.start()}>{h.over ? "Rebuild" : "Start building"}</button>
            </div>
          )}
        </div>
        <div className={`ts-tip ${!h.good ? "bad" : ""}`} aria-live="polite">{h.tip || "Pick a tool, click the grid to build, then press Start wave."}</div>
        {(build || fight) && (
          <>
            <div className="ts-ctl" style={{ gridTemplateColumns: "repeat(4,1fr)" }}>
              {TOOLS.map((t, i) => i === 0 ? null : (
                <button key={t.k} onClick={() => api.current.tool(i)} disabled={!build} className={h.tool === i ? "sel" : ""} style={{ "--c": t.col, outline: h.tool === i ? `2px solid ${t.col}` : undefined } as React.CSSProperties}>
                  <em>{i}</em><b>{t.k}</b><small>{t.cost} credits · {t.what}</small>
                </button>
              ))}
            </div>
            <div className="ar-btns">
              {h.sel
                ? <><span style={{ alignSelf: "center", fontWeight: 700 }}>{h.sel.name}{h.sel.srv ? "" : ` · level ${h.sel.lvl}`} · health {h.sel.hp}/{h.sel.max}</span>
                  {!h.sel.srv && <button className="lb-btn" disabled={!build || h.sel.up === 0 || h.credits < h.sel.up} onClick={() => api.current.upgrade()}>{h.sel.up ? `Upgrade (U) ${h.sel.up}` : "Max level"}</button>}
                  <button className="lb-btn" disabled={!build || !h.sel.repair || h.patches < 1} onClick={() => api.current.repair()}>{h.sel.srv ? "Patch server +30% (R)" : "Repair (R) · 1 patch"}</button>
                  {!h.sel.srv && <button className="lb-btn" disabled={!build} onClick={() => api.current.sell()}>Sell (X) +{h.sel.sell}</button>}</>
                : <span style={{ alignSelf: "center", opacity: 0.8 }}>Click a turret or the server to upgrade, repair or sell it.</span>}
              <button className="lb-btn red" disabled={!build} onClick={() => api.current.wave()}>{build ? "Start wave (Space)" : "Wave in progress"}</button>
              <button className="lb-btn" aria-pressed={sOn} title="Turn the sound effects on or off" onClick={() => { const v = !sOn; snd.setEnabled(v); setSOn(v); }}>{sOn ? "Sound ON" : "Sound OFF"}</button>
            </div>
          </>
        )}
        <p className="lb-out">Keys: 1–4 choose a turret · click the grid to build · U upgrade · R repair · X sell · Space start wave. Repairs and upgrades only work between waves.</p>
      </div>
    </Frame>
  );
}
