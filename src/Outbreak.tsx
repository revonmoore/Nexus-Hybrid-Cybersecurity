/* Outbreak: a worm is spreading through a company network. Click an infected machine to clean it, click a healthy one to patch it so the worm cannot jump in.
   Keep the crown-jewel database safe. The board plays itself as a demo until a visitor starts. Everything runs in the browser. */
import { useEffect, useRef, useState } from "react";
import "./labs.css";
import "./playground.css";
import { grit } from "./gritfx";
import { dg as dg0, pg as pg0, sg as sg0, ft as ft0, ag as ag0, useSound } from "./dgsound";
import { makeGate } from "./demoGate";
import { DemoBar } from "./DemoBar";

/* The board plays itself as a silent demo. Sound switches on when the visitor turns it on or presses Start. */
const { g: gate, hush } = makeGate();
const snd = hush(dg0), pg = hush(pg0), sg = hush(sg0), ft = hush(ft0), ag = hush(ag0);

const FR = 105; let W = 1000, H = 520, NN = 30, UI = 1; const mono = "'JetBrains Mono',ui-monospace,monospace";
type N = { x: number; y: number; k: number; st: 0 | 1; v: number; hp: number; imm: number; sp: number; nb: number[]; fl: number; ph: number; iso: number; fz?: number };
type Pu = { a: number; b: number; t: number; v: number };
type Rp = { x: number; y: number; t: number; c: string };
type Pop = { x: number; y: number; t: number; txt: string; c: string };
type Pt = { x: number; y: number; vx: number; vy: number; l: number; c: string };
type Hud = { score: number; best: number; wave: number; integrity: number; infected: number; patches: number; run: boolean; over: boolean; tip: string; good: boolean; time: number; cleaned: number; reason: string; isolates: number; mode: number; won: boolean; scanCd: number; stasis: number; byV: number[] };
const bestGet = () => { try { return Number(localStorage.getItem("nexus-outbreak-best") || 0); } catch { return 0; } };
const VN = ["Worm", "Ransomware", "Stealth trojan", "Botnet", "Logic bomb", "Data thief"], VC = ["#ff4d6d", "#ff9a3c", "#c06bff", "#b6ff4a", "#ffd23f", "#ff5fd2"];
const KN = ["Laptop", "Server", "Phone", "Customer database", "Camera", "Router"];

export default function Outbreak() {
  const cv = useRef<HTMLCanvasElement>(null);
  const api = useRef({ start: () => {}, mode: () => {}, scan: () => {} });
  const [h, setH] = useState<Hud>({ score: 0, best: bestGet(), wave: 1, integrity: 100, infected: 0, patches: 4, run: false, over: false, tip: "", good: true, time: 0, cleaned: 0, reason: "", isolates: 3, mode: 0, won: false, scanCd: 2, stasis: 3, byV: [0, 0, 0, 0, 0, 0] });
  const [sOn, setSOn] = useSound(); const [ar, setAr] = useState("1000/520");
  const [dq, setDq] = useState(true);   // the demo is silent until the visitor switches sound on
  const demoSound = () => { if (gate.quiet) { gate.quiet = false; dg0.setEnabled(true); setSOn(true); setDq(false); } else { gate.quiet = true; setDq(true); } };

  useEffect(() => {
    const c = cv.current!, ctx = c.getContext("2d")!;
    let sc = 1; let nodes: N[] = [], run = false; let rebuild: () => void = () => {};
    /* on a phone the board is a tall 560x660 layout with fewer, bigger machines so everything stays readable and tappable */
    const fit = () => { const r = c.getBoundingClientRect(), port = r.width < 600, dpr = Math.min(1.5, devicePixelRatio || 1); if (!run) { const nw = port ? 560 : 1000; if (nw !== W) { W = nw; H = port ? 660 : 520; NN = port ? 17 : 30; UI = port ? 1.35 : 1; setAr(W + "/" + H); rebuild(); } } c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, (r.width * H) / W * dpr); sc = c.width / W; }; addEventListener("resize", fit);
    let vis = true; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }); io.observe(c);
    let pulses: Pu[] = [], ripples: Rp[] = [], pops: Pop[] = [], pts: Pt[] = [], flow: { e: number; t: number; s: number }[] = [], edges: [number, number][] = [];
    let scanMax = 1.6, won = false; let fields: { x: number; y: number; t: number }[] = [], stasisC = 3, hoverE: { x: number; y: number } | null = null; let hadInf = false, hintOn = true, over = false, demo = true, clock = 0, score = 0, integrity = 100, charges = 4, comboT = -9, combo = 0, cleaned = 0, seedT = 2, botT = 1.5, scanT = 5, scan = 0, best = bestGet(), last = performance.now(), hudT = 0, raf = 0, tip = "", good = true, reason = "", hover = -1, mx = W / 2, my = H / 2, shake = 0, tInf = 0, flashI = -9, snT = 0, isoC = 3, scanC = 2, scanCd = 0, mode = 0, lastWave = 1, byV = [0, 0, 0, 0, 0, 0], banner = "", bannerT = -9;
    const frozen = (x: number, y: number) => fields.some((f) => Math.hypot(f.x - x, f.y - y) < FR * UI);
    const wave = () => 1 + Math.floor(clock / 20), tipSet = (t: string, g: boolean) => { tip = t; good = g; };
    const build = () => {
      const ns: N[] = []; let guard = 0;
      while (ns.length < NN && guard++ < 4000) { const x = 60 + Math.random() * (W - 120), y = 70 + Math.random() * (H - 130); if (ns.every((q) => Math.hypot(q.x - x, q.y - y) > (UI > 1 ? 84 : 92))) ns.push({ x, y, k: ns.length === 0 ? 3 : [0, 0, 1, 2, 4][Math.floor(Math.random() * 5)]!, st: 0, v: 0, hp: 1, imm: 0, sp: 0, nb: [], fl: -9, ph: Math.random() * 6, iso: 0 }); }
      const es = new Set<string>(), add = (a: number, b: number) => { const k = a < b ? a + "-" + b : b + "-" + a; if (a !== b && !es.has(k)) { es.add(k); ns[a]!.nb.push(b); ns[b]!.nb.push(a); } };
      ns.forEach((n, i) => { const o = ns.map((q, j) => ({ j, d: Math.hypot(q.x - n.x, q.y - n.y) })).filter((q) => q.j !== i).sort((p, q) => p.d - q.d); add(i, o[0]!.j); add(i, o[1]!.j); if (o[2] && o[2].d < 140) add(i, o[2].j); });
      const comp = (): number[] => { const seen = new Set<number>([0]), st = [0]; while (st.length) { const u = st.pop()!; for (const w of ns[u]!.nb) if (!seen.has(w)) { seen.add(w); st.push(w); } } return [...seen]; };
      for (let g = 0; g < 40; g++) { const cc = new Set(comp()); if (cc.size === ns.length) break; let bd = 1e9, ba = 0, bb = 0; for (const a of cc) ns.forEach((q, j) => { if (!cc.has(j)) { const d = Math.hypot(q.x - ns[a]!.x, q.y - ns[a]!.y); if (d < bd) { bd = d; ba = a; bb = j; } } }); add(ba, bb); }
      /* the database sits near the middle */
      const mid = ns.reduce((bi, q, i) => (Math.hypot(q.x - W / 2, q.y - H / 2) < Math.hypot(ns[bi]!.x - W / 2, ns[bi]!.y - H / 2) ? i : bi), 0); const t = ns[0]!.k; ns[0]!.k = ns[mid]!.k; ns[mid]!.k = t; ns.forEach((q) => { if (q.k === 3) q.k = 1; }); ns[mid]!.k = 3;
      for (const q of ns.map((z, i) => ({ i, d: z.nb.length })).filter((z) => ns[z.i]!.k !== 3).sort((a, b) => b.d - a.d).slice(0, 2)) ns[q.i]!.k = 5;
      nodes = ns; edges = []; ns.forEach((n, i) => n.nb.forEach((j) => { if (i < j) edges.push([i, j]); })); flow = Array.from({ length: 40 }, () => ({ e: Math.floor(Math.random() * edges.length), t: Math.random(), s: 0.25 + Math.random() * 0.4 })); pulses = []; ripples = []; pops = []; pts = [];
    };
    rebuild = () => { build(); }; fit(); build();
    const ease = () => 1;
    const interval = (v: number) => Math.max(1.25, (3.4 - wave() * 0.17) / (v === 1 ? 1.5 : 1)) * (v === 5 ? 2 : 1);
    const burst = (x: number, y: number, col: string, n: number) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = 30 + Math.random() * 150; pts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: 0.5 + Math.random() * 0.5, c: col }); } };
    const infect = (i: number, v: number) => { const n = nodes[i]!; n.st = 1; n.v = v; n.hp = v === 1 ? 2 : 1; n.fz = v === 4 ? 9 : undefined; n.sp = interval(v) * 0.9 * ease() * (n.k === 5 ? 0.6 : 1); n.fl = clock; burst(n.x, n.y, VC[v]!, 14); ripples.push({ x: n.x, y: n.y, t: clock, c: VC[v]! }); if (clock - snT > 0.25) { snT = clock; pg.inject(); } if (!demo) tipSet(`${VN[v]} spotted on a ${KN[n.k]!.toLowerCase()}. Click it to clean it. ${["", "It needs two clicks.", "It hides until a scan.", "It sends two copies at a time.", "It detonates in 9 seconds. Clean it or freeze it with a stasis field!", "It drains integrity fast. Clean it quickly."][v]} Patch its neighbours to stop the spread.`, false); };
    const seed = () => { const w = wave(), wts = [5, w >= 3 ? 2 : 0, w >= 5 ? 1.4 : 0, w >= 4 ? 2 : 0, w >= 6 ? 1.3 : 0, w >= 8 ? 1.1 : 0]; let rr = Math.random() * wts.reduce((a, b) => a + b, 0), v = 0; for (let q = 0; q < wts.length; q++) { rr -= wts[q]!; if (rr <= 0) { v = q; break; } } const pool = nodes.map((_, i) => i).filter((i) => nodes[i]!.st === 0 && nodes[i]!.imm <= 0 && nodes[i]!.k !== 3); if (!pool.length) return; const b = pick(pool); pulses.push({ a: -1, b, t: 0, v }); };
    const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;
    const reset = () => { gate.quiet = false; snd.start(); build(); run = true; over = false; demo = false; clock = 0; flashI = -9; comboT = -9; bannerT = -9; snT = -9; score = 0; integrity = 100; charges = 4; isoC = 3; scanC = 2; mode = 0; lastWave = 1; byV = [0, 0, 0, 0, 0, 0]; combo = 0; cleaned = 0; seedT = 1.2; scanT = 6; hadInf = false; hintOn = true; won = false; fields = []; stasisC = 3; tInf = 0; reason = ""; tipSet("Click a red machine to clean it. Click a healthy one to patch it (blue shield). Click a cable to freeze that area with a stasis field.", true); };
    api.current.start = reset;
    const clean = (i: number) => {
      const n = nodes[i]!; if (n.v === 2 && scan <= 0) return; n.hp--; n.fl = clock; burst(n.x, n.y, "#ffffff", 6);
      if (n.hp > 0) { pops.push({ x: n.x, y: n.y - 26, t: clock, txt: "HIT 1/2", c: VC[n.v]! }); ft.hit(); return; }
      const v = n.v; n.st = 0; n.imm = 2.5; combo = clock - comboT < 2.2 ? combo + 1 : 1; comboT = clock; const pts2 = ([10, 25, 10, 15, 30, 30][v] ?? 10) * Math.min(5, combo); score += pts2; cleaned++; byV[v]!++; burst(n.x, n.y, "#38e8d0", 18); ripples.push({ x: n.x, y: n.y, t: clock, c: "#38e8d0" }); pops.push({ x: n.x, y: n.y - 26, t: clock, txt: combo > 1 ? `CLEANED +${pts2} x${Math.min(5, combo)}` : `CLEANED +${pts2}`, c: "#38e8d0" }); pg.openPort(); hintOn = false; if (combo > 0 && combo % 4 === 0) sg.streak(); if (combo > 0 && combo % 5 === 0 && charges < 4) { charges = Math.min(4, charges + 1); pops.push({ x: n.x, y: n.y - 44, t: clock, txt: "COMBO: +1 PATCH", c: "#4aa8ff" }); }
      tipSet(`CLEANED · ${VN[v]} removed. ${v === 1 ? "Ransomware encrypts files and needs a quick, second strike. " : v === 2 ? "Trojans hide. A scan sweep reveals them for a moment. " : "Antivirus and isolation stop worms. "}Patch the neighbours so it cannot return.`, true);
    };
    const patchNode = (i: number) => { const n = nodes[i]!; if (charges < 1) { tipSet("Out of patches. They recharge every few seconds.", false); sg.miss(); return; } charges -= 1; n.imm = 14; ripples.push({ x: n.x, y: n.y, t: clock, c: "#4aa8ff" }); burst(n.x, n.y, "#4aa8ff", 12); ft.lock(); tipSet(`PATCHED · the ${KN[n.k]!.toLowerCase()} is protected for 14 seconds. Patching healthy machines is how real teams stop worms.`, true); };
    const isolate = (i: number) => { const n = nodes[i]!; if (n.iso > 0) return; if (isoC < 1) { tipSet("No isolations ready. They recharge every 9 seconds.", false); sg.miss(); return; } isoC -= 1; n.iso = 8; ripples.push({ x: n.x, y: n.y, t: clock, c: "#8a96ad" }); burst(n.x, n.y, "#8a96ad", 12); ft.slam(); tipSet(`ISOLATED · the ${KN[n.k]!.toLowerCase()} is cut off from the network for 8 seconds. Nothing can spread through it, and it cannot spread. Use it on a router or a machine you cannot clean in time.`, true); };
    const scanNow = () => { if (!run || over || scanC < 1) return; scan = 3; scanMax = 3; scanC -= 1; scanT = Math.max(scanT, 6); sg.probe(); tipSet("SCAN · hidden trojans are revealed for a moment. Click them now.", true); };
    api.current.mode = () => { mode = mode === 1 ? 0 : 1; }; api.current.scan = scanNow;
    const keyH = (e: KeyboardEvent) => { const tg = e.target as HTMLElement | null; if (tg && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(tg.tagName)) return; if (!vis || !run) return; const k = e.key.toLowerCase(); if (k === " ") { e.preventDefault(); if (hover >= 0) isolate(hover); else mode = mode === 1 ? 0 : 1; } else if (k === "s") scanNow(); else if (k === "escape") mode = 0; };
    addEventListener("keydown", keyH);
    const at = (px: number, py: number) => { let bi = -1, bd = 34 * UI + (UI > 1 ? 14 : 0); nodes.forEach((n, i) => { const d = Math.hypot(n.x - px, n.y - py) - (n.k === 3 ? 8 : 0); if (d < bd) { bd = d; bi = i; } }); return bi; };
    /* the nearest point on any cable to (px, py), if it is close enough to count as clicking the path */
    const pathAt = (px: number, py: number) => { let best: { x: number; y: number } | null = null, bd = 16 * UI + (UI > 1 ? 8 : 0); for (const [a, b] of edges) { const A = nodes[a]!, B = nodes[b]!, dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((px - A.x) * dx + (py - A.y) * dy) / L2)), qx = A.x + dx * t, qy = A.y + dy * t, d = Math.hypot(px - qx, py - qy); if (d < bd) { bd = d; best = { x: qx, y: qy }; } } return best; };
    const stasis = (pt: { x: number; y: number }) => { if (stasisC < 1) { tipSet("No stasis charges. One recharges every 13 seconds.", false); sg.miss(); return; } stasisC -= 1; fields.push({ x: pt.x, y: pt.y, t: 7 }); ripples.push({ x: pt.x, y: pt.y, t: clock, c: "#8fe9ff" }); burst(pt.x, pt.y, "#8fe9ff", 18); ft.lock(); tipSet("STASIS FIELD · everything inside it is frozen for 7 seconds: worms cannot move or spread. Use it to hold a front line while you clean up.", true); };
    const pos = (e: PointerEvent) => { const r = c.getBoundingClientRect(); mx = ((e.clientX - r.left) / r.width) * W; my = ((e.clientY - r.top) / r.height) * H; };
    const move = (e: PointerEvent) => { pos(e); hover = at(mx, my); hoverE = hover < 0 && run && !over ? pathAt(mx, my) : null; };
    const down = (e: PointerEvent) => { pos(e); if (!run || over) return; const i = at(mx, my); if (i < 0) { const pt = pathAt(mx, my); if (pt) { e.preventDefault(); stasis(pt); } return; } e.preventDefault(); if (e.shiftKey || mode === 1) { mode = 0; isolate(i); } else if (nodes[i]!.st === 1) clean(i); else patchNode(i); };
    c.addEventListener("pointermove", move); c.addEventListener("pointerdown", down); c.addEventListener("pointerleave", () => { hover = -1; hoverE = null; });
    const win = () => { over = true; run = false; won = true; reason = "NETWORK SECURED"; sg.streak(); sg.bossDown(); const sc2 = Math.round(score + clock * 2 + integrity * 5 + 500); score = sc2; if (sc2 > best) { best = sc2; try { localStorage.setItem("nexus-outbreak-best", String(sc2)); } catch { /* ignore */ } } for (const n of nodes) burst(n.x, n.y, "#38e8d0", 14); };
    const end = (r: string) => { over = true; run = false; reason = r; shake = 1; sg.shatter(); const s = Math.round(score + clock * 2); score = s; if (s > best) { best = s; try { localStorage.setItem("nexus-outbreak-best", String(s)); } catch { /* ignore */ } } for (const n of nodes) if (n.k === 3) burst(n.x, n.y, "#ff4d6d", 50); };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame); if (now - last < 12) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!vis || document.hidden) return; clock += dt;
      if (shake > 0) shake = Math.max(0, shake - dt * 2);
      if (run || demo) {
        const live = run && !over;
        if (live) { charges = Math.min(4, charges + dt / 3.8); isoC = Math.min(3, isoC + dt / 9); scanC = Math.min(2, scanC + dt / 10); stasisC = Math.min(3, stasisC + dt / 13); const wv = wave(); if (wv !== lastWave) { lastWave = wv; banner = wv === 3 ? "WAVE 3 · RANSOMWARE" : wv === 5 ? "WAVE 5 · STEALTH TROJANS" : "WAVE " + wv; bannerT = clock; if (wv >= 4 && wv % 4 === 0) { banner = "PHISHING CAMPAIGN"; sg.surge(); tipSet("PHISHING CAMPAIGN: several infected emails are landing at once. Patch, isolate and clean fast.", false); for (let q = 0; q < 3 + Math.floor(wv / 4); q++) setTimeout(() => run && seed(), q * 550); } else sg.wave(); } scanT -= dt; if (scanT <= 0) { scanT = 7; if (scan < 1.6) { scan = 1.6; scanMax = 1.6; } } scan = Math.max(0, scan - dt); }
        for (const f of fields) f.t -= dt; fields = fields.filter((f) => f.t > 0);
        seedT -= dt; if (seedT <= 0) { seed(); seedT = demo ? 1.1 + Math.random() * 1.1 : Math.max(2, 6 - wave() * 0.42) * (0.8 + Math.random() * 0.5); if (demo ? Math.random() < 0.4 : wave() >= 2 && Math.random() < Math.min(0.7, 0.2 + 0.06 * wave())) setTimeout(() => (run || demo) && seed(), 500); }
        if (demo) { botT -= dt; if (botT <= 0) { botT = 0.8 + Math.random() * 0.5; const inf = nodes.map((_, i) => i).filter((i) => nodes[i]!.st === 1).sort((a, b) => (nodes[b]!.v === 4 ? 9 : nodes[b]!.v === 5 ? 6 : nodes[b]!.v === 3 ? 4 : 1) - (nodes[a]!.v === 4 ? 9 : nodes[a]!.v === 5 ? 6 : nodes[a]!.v === 3 ? 4 : 1)); for (const i of inf.slice(0, inf.length > 9 ? 4 : 1)) { if (inf.length <= 9 && Math.random() < 0.12) break; const n = nodes[i]!; n.st = 0; n.imm = 3; ripples.push({ x: n.x, y: n.y, t: clock, c: "#38e8d0" }); burst(n.x, n.y, "#38e8d0", 14); } } }
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i]!; n.imm = Math.max(0, n.imm - dt); n.iso = Math.max(0, n.iso - dt);
          if (n.st === 1 && n.iso <= 0 && !frozen(n.x, n.y)) {
            if (n.v === 4) { /* logic bomb: no spreading, a fuse instead */ n.fz = (n.fz ?? 9) - dt; if (n.fz <= 0) { n.st = 0; n.imm = 0; integrity = Math.max(0, integrity - 10); shake = 0.8; ag.breach(); burst(n.x, n.y, "#ffd23f", 40); ripples.push({ x: n.x, y: n.y, t: clock, c: "#ffd23f" }); pops.push({ x: n.x, y: n.y - 28, t: clock, txt: "DETONATED -10%", c: "#ffd23f" }); for (const j of n.nb) { const m = nodes[j]!; if (m.st === 0 && m.imm <= 0 && m.iso <= 0) infect(j, 0); } } continue; }
            n.sp -= dt;
            if (n.sp <= 0) { n.sp = interval(n.v) * ease() * (0.8 + Math.random() * 0.5) * (n.k === 5 ? 0.6 : 1); const tg = n.nb.filter((j) => nodes[j]!.st === 0 && nodes[j]!.imm <= 0 && nodes[j]!.iso <= 0); if (tg.length) { const f = pick(tg); pulses.push({ a: i, b: f, t: 0, v: n.v }); if (n.v === 3) { const rest = tg.filter((j) => j !== f); if (rest.length) pulses.push({ a: i, b: pick(rest), t: 0, v: n.v }); } } }
          }
        }
        for (const p of pulses) { { const pb = nodes[p.b]!, pa = p.a < 0 ? { x: pb.x, y: -30 } : nodes[p.a]!; if (frozen(pa.x + (pb.x - pa.x) * p.t, pa.y + (pb.y - pa.y) * p.t)) continue; } p.t += dt / (p.a < 0 ? 1.2 : 1.1); if (p.t >= 1) { const n = nodes[p.b]!; if (n.st === 0 && n.imm <= 0 && n.iso <= 0) infect(p.b, p.v); else if (n.imm > 0 || n.iso > 0) { pops.push({ x: n.x, y: n.y - 26, t: clock, txt: "BLOCKED", c: "#4aa8ff" }); burst(n.x, n.y, "#4aa8ff", 10); ag.block(); } } } pulses = pulses.filter((p) => p.t < 1);
        if (live) {
          let rate = 0, inf = 0; for (const n of nodes) if (n.st === 1) { inf++; rate += (n.k === 3 ? 9 : n.v === 5 ? 3.6 : 1.1) * (n.iso > 0 ? 0.2 : 1); }
          if (nodes.some((n) => n.k === 3 && n.st === 1)) { flashI = clock; if (Math.floor(clock * 2) % 2 === 0) sg.probe(); }
          integrity = Math.max(0, Math.min(100, integrity - rate * dt + (inf === 0 ? 3 * dt : 0.4 * dt))); score += dt * 1; tInf = inf;
          if (inf > 0) hadInf = true; else if (hadInf && pulses.length === 0) { hadInf = false; const bonus = 50 * wave(); score += bonus; charges = Math.min(4, charges + 1); banner = "ALL CLEAR +" + bonus; bannerT = clock; sg.streak(); }
          if (wave() > 10) { win(); } else if (integrity <= 0) end(nodes.some((n) => n.k === 3 && n.st === 1) ? "DATABASE STOLEN" : "NETWORK OVERRUN");
        }
      }
      for (const q of pts) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.97; q.vy *= 0.97; q.l -= dt; } pts = pts.filter((q) => q.l > 0); if (pts.length > 300) pts = pts.slice(-300);
      ripples = ripples.filter((r) => clock - r.t < 0.9); pops = pops.filter((p) => clock - p.t < 1.1);
      if (performance.now() - hudT > 160) { hudT = performance.now(); setH({ score: Math.round(score), best, wave: wave(), integrity: Math.round(integrity), infected: nodes.filter((n) => n.st === 1).length, patches: Math.floor(charges), run, over, tip, good, time: Math.round(clock), cleaned, reason, isolates: Math.floor(isoC), mode, won, scanCd: Math.floor(scanC), stasis: Math.floor(stasisC), byV: [...byV] }); }

      /* ---- draw ---- */
      ctx.setTransform(sc, 0, 0, sc, 0, 0); ctx.clearRect(0, 0, W, H); ctx.save(); if (shake > 0) ctx.translate((Math.random() - 0.5) * 12 * shake, (Math.random() - 0.5) * 12 * shake);
      const bg = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, 640); bg.addColorStop(0, "#0b1d33"); bg.addColorStop(1, "#03060e"); ctx.fillStyle = bg; ctx.fillRect(-20, -20, W + 40, H + 40);
      /* circuit grid, a slow scan bar and a red haze that grows with the infection */
      ctx.strokeStyle = "rgba(56,232,208,.05)"; ctx.lineWidth = 1; ctx.beginPath(); for (let x = 36; x < W; x += 72) { ctx.moveTo(x, 0); ctx.lineTo(x, H); } for (let y = 36; y < H; y += 72) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke();
      { const sy = (clock * 55) % (H + 120) - 60, sg2 = ctx.createLinearGradient(0, sy - 50, 0, sy + 50); sg2.addColorStop(0, "rgba(56,232,208,0)"); sg2.addColorStop(0.5, "rgba(56,232,208,.07)"); sg2.addColorStop(1, "rgba(56,232,208,0)"); ctx.fillStyle = sg2; ctx.fillRect(0, sy - 50, W, 100); const infN = nodes.reduce((q, z) => q + (z.st === 1 ? 1 : 0), 0); if (infN) { ctx.fillStyle = `rgba(255,30,60,${Math.min(0.16, infN * 0.012)})`; ctx.fillRect(0, 0, W, H); } }
      const px = (mx - W / 2) * 0.02, py = (my - H / 2) * 0.02; ctx.fillStyle = "rgba(120,200,255,.16)"; for (let y = 20; y < H; y += 36) for (let x = ((y / 36) % 2 ? 18 : 0) + 6; x < W; x += 36) ctx.fillRect(x - px, y - py, 2, 2);
      /* edges and normal traffic */
      for (const [a, b] of edges) {
        const A = nodes[a]!, B = nodes[b]!, bad = A.st === 1 || B.st === 1;
        if (A.iso > 0 || B.iso > 0) { ctx.strokeStyle = "rgba(150,160,180,.22)"; ctx.setLineDash([4, 6]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke(); ctx.setLineDash([]); continue; }
        ctx.strokeStyle = "rgba(4,16,28,.9)"; ctx.lineWidth = bad ? 5 : 4; ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
        const g = ctx.createLinearGradient(A.x, A.y, B.x, B.y); const ca = A.st === 1 ? VC[A.v]! : "#38e8d0", cb = B.st === 1 ? VC[B.v]! : "#38e8d0"; g.addColorStop(0, ca + (bad ? "aa" : "55")); g.addColorStop(1, cb + (bad ? "aa" : "55")); ctx.strokeStyle = g; ctx.lineWidth = bad ? 2.2 : 1.3; ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
        if (bad) { /* corruption crackling along the cable */ const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L; ctx.strokeStyle = (A.st === 1 ? VC[A.v]! : VC[B.v]!) + "cc"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(A.x, A.y); for (let q = 1; q < 8; q++) { const t = q / 8, o = Math.sin(clock * 26 + q * 2.1 + a) * 5 * Math.sin(Math.PI * t); ctx.lineTo(A.x + dx * t + nx * o, A.y + dy * t + ny * o); } ctx.lineTo(B.x, B.y); ctx.stroke(); }
      }
      for (const f of flow) { f.t += dt * f.s; if (f.t > 1) { f.t = 0; f.e = Math.floor(Math.random() * edges.length); } const [a, b] = edges[f.e]!, A = nodes[a]!, B = nodes[b]!; if (A.st === 1 || B.st === 1) continue; ctx.fillStyle = "rgba(160,255,240,.8)"; ctx.beginPath(); ctx.arc(A.x + (B.x - A.x) * f.t, A.y + (B.y - A.y) * f.t, 2, 0, 6.3); ctx.fill(); }
      for (const r of ripples) { const k = (clock - r.t) / 0.9; ctx.strokeStyle = r.c; ctx.globalAlpha = 1 - k; ctx.lineWidth = 3 * (1 - k); ctx.beginPath(); ctx.arc(r.x, r.y, 14 + k * 70, 0, 6.3); ctx.stroke(); ctx.globalAlpha = 1; }
      /* stasis fields: a frozen bubble with a drifting hex lattice */
      for (const f of fields) { const k = Math.min(1, f.t / 7), R2 = FR * UI * (0.92 + 0.08 * Math.sin(clock * 3)); const fg = ctx.createRadialGradient(f.x, f.y, 6, f.x, f.y, R2); fg.addColorStop(0, "rgba(143,233,255,.05)"); fg.addColorStop(0.8, "rgba(143,233,255,.13)"); fg.addColorStop(1, "rgba(143,233,255,.32)"); ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(f.x, f.y, R2, 0, 6.3); ctx.fill(); ctx.strokeStyle = `rgba(190,245,255,${0.35 + 0.4 * k})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(f.x, f.y, R2, 0, 6.3); ctx.stroke(); ctx.save(); ctx.beginPath(); ctx.arc(f.x, f.y, R2, 0, 6.3); ctx.clip(); ctx.strokeStyle = "rgba(190,245,255,.16)"; ctx.lineWidth = 1; for (let q = -4; q <= 4; q++) { ctx.beginPath(); ctx.moveTo(f.x + q * 30 - 120, f.y - 130); ctx.lineTo(f.x + q * 30 + 120, f.y + 130); ctx.stroke(); ctx.beginPath(); ctx.moveTo(f.x + q * 30 + 120, f.y - 130); ctx.lineTo(f.x + q * 30 - 120, f.y + 130); ctx.stroke(); } ctx.restore(); ctx.strokeStyle = "rgba(190,245,255,.8)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x, f.y, R2 + 6, -Math.PI / 2, -Math.PI / 2 + 6.28 * k); ctx.stroke(); }
      if (hoverE && run && !over && stasisC >= 1) { ctx.strokeStyle = "rgba(143,233,255,.7)"; ctx.setLineDash([6, 6]); ctx.lineDashOffset = -clock * 20; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(hoverE.x, hoverE.y, FR * UI, 0, 6.3); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = "#bff5ff"; ctx.font = `800 ${Math.round(11 * UI)}px ${mono}`; ctx.textAlign = "center"; ctx.fillText("STASIS FIELD", hoverE.x, hoverE.y - 14); }
      /* spreading pulses */
      for (const p of pulses) { const B = nodes[p.b]!, A = p.a < 0 ? { x: B.x, y: -30 } : nodes[p.a]!, x = A.x + (B.x - A.x) * p.t, y = A.y + (B.y - A.y) * p.t, col = VC[p.v]!; if (p.v === 2 && scan <= 0) { ctx.globalAlpha = 0.25; } const tx = (B.x - A.x), ty = (B.y - A.y), tl = Math.hypot(tx, ty) || 1; if (frozen(x, y)) { ctx.strokeStyle = "#bff5ff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 10, 0, 6.3); ctx.stroke(); } for (let q = 1; q <= 6; q++) { ctx.fillStyle = col; ctx.globalAlpha = (p.v === 2 && scan <= 0 ? 0.12 : 0.5) * (1 - q / 7); ctx.beginPath(); ctx.arc(x - (tx / tl) * q * 6, y - (ty / tl) * q * 6, (p.a < 0 ? 6 : 5) * (1 - q / 9), 0, 6.3); ctx.fill(); } ctx.globalAlpha = p.v === 2 && scan <= 0 ? 0.25 : 1; ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 16; ctx.beginPath(); ctx.arc(x, y, p.a < 0 ? 6 : 5, 0, 6.3); ctx.fill(); ctx.shadowBlur = 0; ctx.globalAlpha = 1; if (p.a < 0) { ctx.fillStyle = "#fff"; ctx.font = `700 ${Math.round(10 * UI)}px ${mono}`; ctx.textAlign = "center"; ctx.fillText("phishing email", x, y - 12); } }
      /* nodes */
      nodes.forEach((n, i) => {
        const big = n.k === 3, R = (big ? 25 : 17) * UI, inf = n.st === 1, hidden = inf && n.v === 2 && scan <= 0, col = n.iso > 0 ? "#8a96ad" : inf ? (hidden ? "#7a4a9a" : VC[n.v]!) : n.imm > 0 ? "#4aa8ff" : "#38e8d0";
        const hex = (r: number, rot = 0) => { ctx.beginPath(); for (let q = 0; q < 6; q++) { const an = rot + (q * Math.PI) / 3; ctx.lineTo(Math.cos(an) * r, Math.sin(an) * r); } ctx.closePath(); };
        ctx.save(); ctx.translate(n.x + (inf && !hidden ? (Math.random() - 0.5) * 2.2 : 0), n.y + (inf && !hidden ? (Math.random() - 0.5) * 2.2 : 0)); if (demo && inf && !hidden) { ctx.scale(1.3, 1.3); ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = 0.4 + 0.3 * Math.sin(clock * 9 + i); ctx.lineWidth = 3; ctx.shadowColor = col; ctx.shadowBlur = 24; ctx.beginPath(); ctx.arc(0, 0, R + 12 + 5 * Math.sin(clock * 9), 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
        if (!inf) { const br = 0.5 + 0.5 * Math.sin(clock * 2 + n.ph); ctx.globalAlpha = 0.1 + 0.1 * br; ctx.fillStyle = col; hex(R + 6 + br * 3, Math.PI / 6); ctx.fill(); ctx.globalAlpha = 1; }
        if (inf && !hidden) { /* glitch ghosts and rotating thorns */
          ctx.globalAlpha = 0.45; ctx.lineWidth = 2; for (const [ox, cc] of [[-2.8, "#00ffe0"], [2.8, "#ff2d6e"]] as [number, string][]) { ctx.save(); ctx.translate(ox + Math.sin(clock * 40 + i) * 1.2, 0); ctx.strokeStyle = cc; hex(R, Math.PI / 6); ctx.stroke(); ctx.restore(); } ctx.globalAlpha = 1;
          ctx.fillStyle = col; for (let q = 0; q < 8; q++) { const an = clock * 1.3 + (q * Math.PI) / 4, tip = R + 8 + 3 * Math.sin(clock * 9 + q); ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.moveTo(Math.cos(an - 0.14) * (R + 1), Math.sin(an - 0.14) * (R + 1)); ctx.lineTo(Math.cos(an) * tip, Math.sin(an) * tip); ctx.lineTo(Math.cos(an + 0.14) * (R + 1), Math.sin(an + 0.14) * (R + 1)); ctx.closePath(); ctx.fill(); } ctx.globalAlpha = 1;
        }
        ctx.shadowColor = col; ctx.shadowBlur = inf ? 14 : big ? 16 : 6; const g = ctx.createRadialGradient(0, -R / 3, 2, 0, 0, R); g.addColorStop(0, inf ? "#4a1420" : "#123246"); g.addColorStop(1, inf ? "#1a0509" : "#06121e"); ctx.fillStyle = g; ctx.strokeStyle = col; ctx.lineWidth = big ? 3 : 2.2; hex(R, Math.PI / 6); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
        ctx.strokeStyle = col; ctx.globalAlpha = 0.35; ctx.lineWidth = 1; hex(R - 5, Math.PI / 6); ctx.stroke(); ctx.globalAlpha = 1;
        if (big) { ctx.save(); ctx.rotate(clock * (inf ? 1.6 : 0.4)); ctx.setLineDash([10, 8]); ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, R + 9, 0, 6.3); ctx.stroke(); ctx.setLineDash([]); ctx.restore(); }
        if (inf && !hidden) { ctx.fillStyle = "rgba(0,0,0,.35)"; for (let q = -R; q < R; q += 6) ctx.fillRect(-R, q + ((clock * 20) % 6), R * 2, 1.5); }
        ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.8; const s = big ? 1.5 : 1;
        ctx.save(); ctx.scale(UI, UI);
        if (n.k === 0) { ctx.strokeRect(-7 * s, -6 * s, 14 * s, 9 * s); ctx.beginPath(); ctx.moveTo(-10 * s, 6 * s); ctx.lineTo(10 * s, 6 * s); ctx.stroke(); }
        else if (n.k === 1) { for (let q = 0; q < 3; q++) ctx.strokeRect(-8 * s, (-9 + q * 6.5) * s, 16 * s, 5 * s); }
        else if (n.k === 2) { ctx.strokeRect(-4.5 * s, -8 * s, 9 * s, 16 * s); ctx.fillRect(-1.5 * s, 5 * s, 3 * s, 1.5 * s); }
        else if (n.k === 5) { ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.moveTo(0, -9); ctx.lineTo(0, 9); ctx.stroke(); for (const [ax, ay] of [[-9, 0], [9, 0], [0, -9], [0, 9]]) { ctx.beginPath(); ctx.arc(ax!, ay!, 2.2, 0, 6.3); ctx.fill(); } }
        else if (n.k === 4) { ctx.beginPath(); ctx.arc(0, 0, 5 * s, 0, 6.3); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 1.8 * s, 0, 6.3); ctx.fill(); }
        else { for (let q = 0; q < 3; q++) { ctx.beginPath(); ctx.ellipse(0, (-8 + q * 8) * 1, 11, 4, 0, 0, 6.3); ctx.stroke(); } ctx.beginPath(); ctx.moveTo(-11, -8); ctx.lineTo(-11, 8); ctx.moveTo(11, -8); ctx.lineTo(11, 8); ctx.stroke(); }
        ctx.restore();
        if (n.imm > 0) { ctx.strokeStyle = "#4aa8ff"; ctx.globalAlpha = Math.min(1, n.imm / 2); ctx.lineWidth = 2; ctx.save(); ctx.rotate(clock * 1.2); ctx.lineWidth = 3; for (let q = 0; q < 6; q++) { ctx.beginPath(); ctx.arc(0, 0, R + 7, q * 1.047 + 0.12, q * 1.047 + 0.9); ctx.stroke(); } ctx.restore(); ctx.globalAlpha = 1; }
        if (n.iso > 0) { ctx.strokeStyle = "#c5cde0"; ctx.lineWidth = 2; ctx.setLineDash([3, 5]); ctx.beginPath(); ctx.arc(0, 0, R + 7, 0, 6.3); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = "#c5cde0"; ctx.font = `700 ${Math.round(10 * UI)}px ${mono}`; ctx.textAlign = "center"; ctx.fillText("ISOLATED " + n.iso.toFixed(0) + "s", 0, R + 20); }
        if (inf && !hidden) { ctx.fillStyle = "#fff"; ctx.font = `800 ${Math.round(12 * UI)}px ${mono}`; ctx.textAlign = "center"; ctx.fillText(["!", "$", "?", "B", String(Math.ceil(n.fz ?? 0)), "@"][n.v]!, 0, -R - 8); if (n.v === 4) { ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, R + 5, -Math.PI / 2, -Math.PI / 2 + 6.28 * Math.max(0, (n.fz ?? 0) / 9)); ctx.stroke(); } if (n.v === 1) { ctx.strokeStyle = "#ff9a3c"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, R + 5, -Math.PI / 2, -Math.PI / 2 + 6.28 * (n.hp / 2)); ctx.stroke(); } }
        if (clock - n.fl < 0.15) { ctx.fillStyle = "rgba(255,255,255,.5)"; hex(R, Math.PI / 6); ctx.fill(); }
        if (inf && !hidden && run && hintOn && cleaned === 0 && !over && i === nodes.findIndex((z) => z.st === 1 && !(z.v === 2 && scan <= 0))) { const k = 0.5 + 0.5 * Math.sin(clock * 6); ctx.strokeStyle = "#ffe066"; ctx.lineWidth = 3; ctx.globalAlpha = 0.5 + 0.5 * k; ctx.beginPath(); ctx.arc(0, 0, R + 12 + k * 6, 0, 6.3); ctx.stroke(); ctx.globalAlpha = 1; ctx.fillStyle = "#ffe066"; ctx.font = `800 ${Math.round(11 * UI)}px ${mono}`; ctx.textAlign = "center"; ctx.fillText("CLICK TO CLEAN", 0, R + 30 + k * 3); }
        ctx.restore();
        if (big) { ctx.fillStyle = clock - flashI < 0.6 ? "#ff4d6d" : "#9fd8ff"; ctx.font = `700 ${Math.round(10 * UI)}px ${mono}`; ctx.textAlign = "center"; ctx.fillText("CUSTOMER DATABASE", n.x, n.y + R + 14); }
        if (i === hover && run && !over) { const lab = mode === 1 ? "ISOLATE" : inf ? (hidden ? "hidden: wait for scan" : n.v === 1 ? "CLEAN (2 clicks)" : "CLEAN") : "PATCH"; ctx.strokeStyle = "#fff"; ctx.globalAlpha = 0.7; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(n.x, n.y, R + 10, 0, 6.3); ctx.stroke(); ctx.globalAlpha = 1; ctx.fillStyle = "#fff"; ctx.font = `800 ${Math.round(11 * UI)}px ${mono}`; ctx.textAlign = "center"; ctx.fillText(lab, n.x, n.y - R - 16); }
      });
      if (scan > 0) { ctx.strokeStyle = `rgba(192,107,255,${scan / scanMax})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(W / 2, H / 2, (scanMax - scan) * (scanMax === 3 ? 280 : 520), 0, 6.3); ctx.stroke(); }
      for (const q of pts) { ctx.globalAlpha = Math.max(0, q.l * 1.5); ctx.fillStyle = q.c; ctx.fillRect(q.x, q.y, 3, 3); } ctx.globalAlpha = 1;
      for (const p of pops) { const k = clock - p.t; ctx.globalAlpha = Math.max(0, 1 - k); ctx.fillStyle = p.c; ctx.font = `800 ${Math.round(13 * UI)}px ${mono}`; ctx.textAlign = "center"; ctx.fillText(p.txt, p.x, p.y - k * 22); } ctx.globalAlpha = 1;
      if (run || over) { /* patch charges; on a phone they sit on their own row above the integrity bar */ const row = UI > 1 ? 30 : 0; ctx.font = `700 ${Math.round(11 * UI)}px ${mono}`; ctx.textAlign = "left"; ctx.fillStyle = "#9fd8ff"; ctx.fillText("PATCHES", 14, H - 16 - row); for (let q = 0; q < 4; q++) { ctx.strokeStyle = "#4aa8ff"; ctx.lineWidth = 2; ctx.strokeRect(80 + q * 22, H - 27 - row, 16, 14); ctx.fillStyle = "#4aa8ff"; ctx.fillRect(80 + q * 22, H - 27 - row + 14 * (1 - Math.max(0, Math.min(1, charges - q))), 16, 14 * Math.max(0, Math.min(1, charges - q))); }
        ctx.fillStyle = "#9fd8ff"; ctx.textAlign = "left"; ctx.fillText("STASIS", 196, H - 16 - row); for (let q = 0; q < 3; q++) { ctx.strokeStyle = "#8fe9ff"; ctx.lineWidth = 2; ctx.strokeRect(196 + 70 * UI + q * 22, H - 27 - row, 16, 14); ctx.fillStyle = "#8fe9ff"; ctx.fillRect(196 + 70 * UI + q * 22, H - 27 - row + 14 * (1 - Math.max(0, Math.min(1, stasisC - q))), 16, 14 * Math.max(0, Math.min(1, stasisC - q))); }
        const bw = 220; ctx.fillStyle = "rgba(255,255,255,.1)"; ctx.fillRect(W - bw - 16, H - 26, bw, 10); ctx.fillStyle = integrity > 55 ? "#38e8d0" : integrity > 25 ? "#ffb020" : "#ff4d6d"; ctx.fillRect(W - bw - 16, H - 26, bw * integrity / 100, 10); ctx.fillStyle = "#9fd8ff"; ctx.textAlign = "right"; ctx.fillText("NETWORK INTEGRITY", W - bw - 24, H - 16); }
      if (clock - bannerT < 1.6 && run) { const k = (clock - bannerT) / 1.6; ctx.globalAlpha = 1 - k; ctx.fillStyle = banner.startsWith("PHISH") ? "#ff6b86" : banner.startsWith("ALL") ? "#38e8d0" : "#ffd166"; ctx.font = `800 ${Math.round(34 * UI)}px ${mono}`; ctx.textAlign = "center"; ctx.fillText(banner, W / 2, 80 - k * 16); ctx.globalAlpha = 1; }
      if (tInf > 0 && integrity < 40 && run) { ctx.fillStyle = `rgba(255,30,60,${0.04 + 0.05 * Math.sin(clock * 7)})`; ctx.fillRect(0, 0, W, H); }
      ctx.restore(); grit(ctx, W, H, { grain: 0.07, scan: 0.05, vig: 0.55 });
    };
    raf = requestAnimationFrame(frame);
    return () => { gate.quiet = true; cancelAnimationFrame(raf); removeEventListener("keydown", keyH); removeEventListener("resize", fit); c.removeEventListener("pointermove", move); c.removeEventListener("pointerdown", down); io.disconnect(); };
  }, []);

  const mins = `${Math.floor(h.time / 60)}:${String(h.time % 60).padStart(2, "0")}`;
  return (
    <section className="pg" aria-label="Outbreak network defence game">
      <div className="pg-top">
        <div><span className="pg-eyebrow">Try it · about 3 minutes</span><h2>Outbreak: stop the worm before it reaches the database</h2></div>
      </div>
      <div className="bb">
        <div className="bb-bar">
          <span><small>SCORE</small><b>{h.score.toLocaleString()}</b></span>
          <span><small>BEST</small><b>{h.best.toLocaleString()}</b></span>
          <span><small>WAVE</small><b>{Math.min(h.wave, 10)}/10</b></span>
          <span><small>INFECTED</small><b className={h.infected > 4 ? "hot" : ""}>{h.infected}</b></span>
          <span><small>PATCHES</small><b>{h.patches}</b></span>
          <span><small>INTEGRITY</small><b className={h.integrity < 40 ? "hot" : ""}>{h.integrity}%</b></span>
        </div>
        <div className="bb-stage">
          <canvas ref={cv} style={{ aspectRatio: ar, cursor: h.run ? "crosshair" : "default" }} aria-label="Outbreak: click infected machines to clean them" />
          {!h.run && !h.over && <DemoBar muted={dq} onSound={demoSound} onPlay={() => api.current.start()} play="Play it yourself" />}
          {!h.run && h.over && (
            <div className={`bb-ov ${h.over && !h.won ? "bad" : ""}`} style={{ background: "radial-gradient(ellipse at center, rgba(3,6,15,.86), rgba(3,6,15,.35))" }}>
              <b>{h.over ? h.reason : "OUTBREAK"}</b>
              {h.over
                ? <span>{h.won ? "You held the network through all 10 waves. " : ""}Score {h.score.toLocaleString()} · survived {mins} · {h.cleaned} machines cleaned ({h.byV[0]} worms, {h.byV[1]} ransomware, {h.byV[2]} trojans, {h.byV[3]} botnets, {h.byV[4]} logic bombs, {h.byV[5]} data thieves) · {h.won ? "wave 10 cleared" : `wave ${h.wave}`}</span>
                : <span>A worm is spreading through this network. Click a <b style={{ color: "#ff4d6d" }}>red</b> machine to clean it. Click a healthy one to <b style={{ color: "#4aa8ff" }}>patch</b> it so the worm cannot jump in. Protect the customer database in the middle and survive 10 waves to secure the network. Later waves bring botnets that send two copies at once, logic bombs that detonate, and data thieves that drain integrity. Click a cable between machines to drop a <b style={{ color: "#8fe9ff" }}>stasis field</b> that freezes the worm in that area for a few seconds. Press Space over a machine (or Shift+click) to isolate it and cut it off, especially the routers that link everything.</span>}
              <button className="lb-btn" onClick={() => api.current.start()}>{h.over ? (h.won ? "Play again" : "Try again") : "Start defending"}</button>
            </div>
          )}
        </div>
        <div className={`ts-tip ${h.run && !h.good ? "bad" : h.run && h.tip.startsWith("CLEANED") ? "good" : ""}`} aria-live="polite">{h.tip || "Click red machines to clean them. Click healthy ones to patch them. Real teams do both: respond to infections and patch to prevent the next one."}</div>
        <div className="ar-btns">{h.run && <><button className="lb-btn" aria-pressed={h.mode === 1} style={h.mode === 1 ? { borderColor: "#c5cde0", boxShadow: "0 0 16px #c5cde055" } : undefined} onClick={() => api.current.mode()}>{h.mode === 1 ? "ISOLATE: tap a machine" : "Isolate (Space over a machine)"} · {h.isolates} ready</button><button className="lb-btn" disabled={h.scanCd < 1} onClick={() => api.current.scan()}>{`Scan now (S) · ${h.scanCd} ready`}</button><span className="lb-out" style={{ margin: 0, alignSelf: "center" }}>Stasis field: click a cable · {h.stasis} ready</span></>}{(h.run || h.over) && <button className="lb-btn" aria-pressed={sOn} title="Turn the sound effects on or off" onClick={() => { const v = !sOn; snd.setEnabled(v); setSOn(v); }}>{sOn ? "Sound ON" : "Sound OFF"}</button>}</div>
      </div>
    </section>
  );
}
