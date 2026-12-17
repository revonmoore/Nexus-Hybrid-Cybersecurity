/* Threat Radar: three rings of defence around the server. Threats close in from every direction. Press 1-6 (or click the threat) to hit it with the control that stops it.
   A threat that is not stopped while it probes a ring damages that section of the ring and moves on to the next ring. Past the last ring it hits the server. */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Frame } from "./LabFrame";
import { grit } from "./gritfx";
import { CATS } from "./LabsF";
import { enemy } from "./gamestyle";
import { EnemyShape } from "./GameKey";
import { dg as dg0, sg as sg0, useSound } from "./dgsound";
import { makeGate } from "./demoGate";
import { DemoBar } from "./DemoBar";

/* The radar plays itself as a silent demo; sound switches on when the visitor turns it on or presses Play. */
const { g: gate, hush } = makeGate();
const snd = hush(dg0), sg = hush(sg0);

const W = 1000, H = 560, CX = 500, CY = 280, RINGS = [215, 150, 88], NAMES = ["PERIMETER", "NETWORK", "HOST"], SECT = 8, SRV = 40;
type Th = { id: number; cat: number; text: string; desc: string; a: number; r: number; w: number; state: "in" | "probe"; ring: number; pt: number; jit: number; boss: boolean; fast: boolean; chain: number[]; step: number };
type Fx = { x: number; y: number; vx: number; vy: number; l: number; c: string };
type Sec = { hp: number; rt: number; hit: number };
type Hud = { health: number; score: number; wave: number; combo: number; run: boolean; over: boolean; blocked: number; missed: number[]; tip: string; cd: number[]; best: number; seen: number; charge: number; demo: boolean };
const bestGet = () => { try { return Number(localStorage.getItem("nexus-radar-best") || 0); } catch { return 0; } };
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;
const TAU = Math.PI * 2;

export function ThreatRadar() {
  const cv = useRef<HTMLCanvasElement>(null);
  const api = useRef({ start: () => {}, fire: (_i: number) => {}, pulse: () => {} });
  const [h, setH] = useState<Hud>({ health: 100, score: 0, wave: 1, combo: 0, run: false, over: false, blocked: 0, missed: [0, 0, 0, 0, 0, 0], tip: "", cd: [0, 0, 0, 0, 0, 0], best: bestGet(), seen: 0, charge: 0, demo: true });
  const [dq, setDq] = useState(true);   // the demo is silent until the visitor switches sound on
  const [sOn, setSOn] = useSound();
  const demoSound = () => { if (gate.quiet) { gate.quiet = false; dg0.setEnabled(true); setSOn(true); setDq(false); } else { gate.quiet = true; setDq(true); } };

  useEffect(() => {
    const c = cv.current!, ctx = c.getContext("2d")!;
    let sc = 1; const fit = () => { const dpr = Math.min(1.5, devicePixelRatio || 1), r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, (r.width * H) / W * dpr); sc = c.width / W; }; fit(); addEventListener("resize", fit);
    let vis = true; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }); io.observe(c);
    const sec: Sec[][] = RINGS.map(() => Array.from({ length: SECT }, () => ({ hp: 100, rt: 0, hit: -9 })));
    const seen = new Set<string>(); let th: Th[] = [], fx: Fx[] = [], beams: { x: number; y: number; col: string; t: number }[] = [], pops: { x: number; y: number; t: number; txt: string; c: string }[] = [];
    let demo = true, botT = 1.2, run = false, over = false, health = 100, score = 0, wave = 1, waveT = 0, combo = 0, blocked = 0, clock = 0, spawnT = 1, id = 0, tip = "", tipT = 0, flash = -9, best = bestGet(), last = performance.now(), hudT = 0, raf = 0, shake = 0, surged = false, misfire = -1, misfireT = 0, rubC = 0, bossDone = 0;
    let charge = 0, pulseT = -9, overAt = -99, hitAt = -99, shock = -99, shards: { x: number; y: number; vx: number; vy: number; r: number; vr: number; l: number; p: number[][] }[] = [], cracks: { a: number; st: number; len: number; br: number; ba: number }[] = []; let missed = [0, 0, 0, 0, 0, 0]; const cd = [0, 0, 0, 0, 0, 0];
    const edge = (a: number) => Math.min(Math.abs(CX / (Math.cos(a) || 1e-6)), Math.abs(CY / (Math.sin(a) || 1e-6))) + 24;
    const burst = (x: number, y: number, col: string, n: number, sp = 200) => { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = 30 + Math.random() * sp; fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 0.5 + Math.random() * 0.6, c: col }); } };
    const say = (t: string) => { tip = t; tipT = clock + 3; };
    const reset = (asDemo = false) => { demo = asDemo; botT = 1.2; if (!asDemo) gate.quiet = false; snd.start(); sg.rub(0); rubC = 0; th = []; fx = []; beams = []; pops = []; health = 100; score = 0; wave = 1; waveT = 0; combo = 0; blocked = 0; spawnT = 0.5; surged = false; bossDone = 0; charge = 0; shards = []; cracks = mkCracks(); flash = -9; pulseT = -9; misfireT = -9; overAt = -99; hitAt = -99; shock = -99; clock = 0; missed = [0, 0, 0, 0, 0, 0]; for (const r of sec) for (const s of r) { s.hp = 100; s.rt = 0; } if (!asDemo) say("Press 1-6, or click a threat, to hit it with the control that matches its colour"); over = false; run = true; };
    api.current.start = () => reset(false);
    const spawn = (boss = false, forcedCat = -1, ang = Math.random() * TAU) => {
      if (boss) { const chain = [0, 1, 2, 3, 4, 5].sort(() => Math.random() - 0.5).slice(0, wave >= 9 ? 4 : 3); th.push({ id: ++id, cat: chain[0]!, text: "ZERO-DAY EXPLOIT", desc: "chained exploit: stop every stage in order", a: ang, r: edge(ang), w: 0, state: "in", ring: 0, pt: 0, jit: 0, boss: true, fast: false, chain, step: 0 }); return; }
      const pool = wave === 1 ? [0, 3, 4] : wave === 2 ? [0, 1, 3, 4, 5] : [0, 1, 2, 3, 4, 5]; const cat = forcedCat >= 0 ? forcedCat : pick(pool); const it = pick(CATS[cat]!.items).split("|"); seen.add(it[0]!);
      const shield = wave >= 4 && Math.random() < Math.min(0.38, 0.08 + wave * 0.025); let chain = [cat]; if (shield) { let c2 = cat; while (c2 === cat) c2 = pick(pool); chain = [cat, c2]; }
      const fast = !shield && wave >= 3 && Math.random() < Math.min(0.25, 0.08 + wave * 0.012);
      th.push({ id: ++id, cat, text: it[0]!, desc: it[1] ?? "", a: ang, r: edge(ang), w: (Math.random() - 0.5) * 0.5, state: "in", ring: 0, pt: 0, jit: 0, boss: false, fast, chain, step: 0 });
    };
    const fire = (i: number, target?: Th, bot = false) => {
      if (!run || over || cd[i]! > 0 || (demo && !bot)) return; cd[i] = 0.35;
      const list = th.filter((q) => q.chain[q.step] === i).sort((a, b) => a.r - b.r); const t = target && list.includes(target) ? target : list[0];
      if (!t) { sg.miss(); combo = 0; misfire = i; misfireT = clock; say(`No ${CATS[i]!.name} threat right now. ${CATS[i]!.ctl} stops ${CATS[i]!.what}`); return; }
      const x = CX + Math.cos(t.a) * t.r, y = CY + Math.sin(t.a) * t.r; sg.zap(i, t.boss); beams.push({ x, y, col: CATS[i]!.col, t: clock }); burst(x, y, CATS[i]!.col, t.boss ? 30 : 16); shake = Math.max(shake, t.boss ? 0.3 : 0.1);
      if (t.step < t.chain.length - 1) { t.step++; t.state = "in"; t.pt = 0; score += 60; return; }
      th = th.filter((q) => q !== t); blocked++; combo++; charge = Math.min(10, charge + (t.boss ? 4 : 1)); if (t.boss) { bossDone++; health = Math.min(100, health + 20); score += 400; sg.bossDown(); say("Zero-day neutralised +20 health"); burst(x, y, "#ffd166", 70, 380); } else { const pts = 10 * (1 + Math.floor(combo / 4)); score += pts; pops.push({ x, y: y - 26, t: clock, txt: "+" + pts, c: CATS[i]!.col }); say(`STOPPED · ${t.text}: ${t.desc}`); if (combo >= 4 && combo % 4 === 0) sg.streak(); }
    };
    const pulse = () => { if (!run || over || charge < 10) return; charge = 0; pulseT = clock; sg.bossDown(); shake = 0.6; for (const q of [...th]) { const x = CX + Math.cos(q.a) * q.r, y = CY + Math.sin(q.a) * q.r; burst(x, y, "#7ff3ea", 14); if (q.step < q.chain.length - 1) { q.step++; q.state = "in"; q.pt = 0; } else { th = th.filter((z) => z !== q); blocked++; score += q.boss ? 200 : 15; } } say("PULSE: every threat hit"); };
    api.current.pulse = () => { if (!demo) pulse(); };
    api.current.fire = (i: number) => { fire(i); };
    const keyH = (e: KeyboardEvent) => { const tg = e.target as HTMLElement | null; if (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) return; if (!vis || !run || demo) return; if (e.key >= "1" && e.key <= "6") { e.preventDefault(); fire(Number(e.key) - 1); } else if (e.key === " ") { e.preventDefault(); pulse(); } };
    addEventListener("keydown", keyH);
    const clickH = (e: PointerEvent) => { if (!run || over || demo) return; const r = c.getBoundingClientRect(), mx = ((e.clientX - r.left) / r.width) * W, my = ((e.clientY - r.top) / r.height) * H; let best2: Th | null = null, bd = 48; for (const q of th) { const d = Math.hypot(CX + Math.cos(q.a) * q.r - mx, CY + Math.sin(q.a) * q.r - my); if (d < bd) { bd = d; best2 = q; } } if (best2) { e.preventDefault(); fire(best2.chain[best2.step]!, best2); } };
    c.addEventListener("pointerdown", clickH);
    const secOf = (a: number) => Math.floor((((a % TAU) + TAU) % TAU) / (TAU / SECT));

    const mkCracks = () => Array.from({ length: 10 }, (_, i) => ({ a: (i / 10) * TAU + Math.random() * 0.5, st: i * 0.07, len: 0.55 + Math.random() * 0.45, br: 0.35 + Math.random() * 0.3, ba: (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.5) }));
    cracks = mkCracks();
    /* the demo player: answers the threat that is about to break through, now and then lets a small one slip, uses the pulse when charged */
    const botAct = () => {
      if (charge >= 10 && th.length >= 4) { pulse(); return; }
      /* a busy but beatable player: probing threats first, then the closest; it falls behind when the waves stack up */
      const list = [...th].sort((a, b) => (a.state === "probe" ? 0 : 1) - (b.state === "probe" ? 0 : 1) || (a.state === "probe" ? b.pt - a.pt : a.r - b.r));
      const used = new Set<number>();
      for (const q of list) { const c = q.chain[q.step]!; if (used.has(c) || cd[c]! > 0) continue; if (Math.random() < 0.14) continue; used.add(c); fire(c, q, true); if (used.size >= (th.length > 7 ? 2 : 1)) break; }
    };
    reset(true);
    const mkShards = () => { const out: typeof shards = [], V = Array.from({ length: 6 }, (_, i) => [Math.cos(Math.PI / 3 * i + Math.PI / 6) * SRV, Math.sin(Math.PI / 3 * i + Math.PI / 6) * SRV]); for (let i = 0; i < 6; i++) { const a = V[i]!, b = V[(i + 1) % 6]!, m = [(a[0]! + b[0]!) / 2 * 1.02, (a[1]! + b[1]!) / 2 * 1.02]; for (const tri of [[[0, 0], a, m], [[0, 0], m, b]]) { const cx = (tri[0]![0]! + tri[1]![0]! + tri[2]![0]!) / 3, cy = (tri[0]![1]! + tri[1]![1]! + tri[2]![1]!) / 3, d = Math.hypot(cx, cy) || 1, sp = 90 + Math.random() * 190; out.push({ x: CX + cx, y: CY + cy, vx: cx / d * sp + (Math.random() - 0.5) * 60, vy: cy / d * sp + (Math.random() - 0.5) * 60 - 40, r: 0, vr: (Math.random() - 0.5) * 9, l: 2.4, p: tri.map((q) => [q![0]! - cx, q![1]! - cy]) }); } } for (let i = 0; i < 16; i++) { const a = Math.random() * TAU, rr = Math.random() * SRV * 0.8, sz = 5 + Math.random() * 7, sp = 160 + Math.random() * 280; out.push({ x: CX + Math.cos(a) * rr, y: CY + Math.sin(a) * rr, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, r: 0, vr: (Math.random() - 0.5) * 14, l: 1.8, p: [[-sz, sz * 0.6], [sz, sz * 0.4], [0, -sz]] }); } return out; };
    const drawWeb = (pr: number) => { if (pr < 0.5) return; ctx.save(); ctx.translate(CX, CY); ctx.strokeStyle = `rgba(235,248,255,${0.5 * (pr - 0.4)})`; ctx.lineWidth = 1.2; for (const [rr, a0, a1] of [[SRV * 0.38, 0.2, 2.2], [SRV * 0.64, 3.2, 5.6], [SRV * 0.82, 1.4, 2.6]]) { ctx.beginPath(); ctx.arc(0, 0, rr!, a0!, a1!); ctx.stroke(); } ctx.restore(); };
    const drawCracks = () => { drawWeb(Math.max(0, Math.min(1, 1 - health / 100))); const pr = Math.max(0, Math.min(1, 1 - health / 100)); if (pr <= 0.02) return; ctx.save(); ctx.translate(CX, CY); ctx.lineCap = "round"; ctx.shadowColor = "#bfe8ff"; ctx.shadowBlur = 6; for (const k of cracks) { const q = Math.max(0, Math.min(1, (pr * 1.1 - k.st) / (1 - k.st * 0.8))); if (q <= 0) continue; const L = SRV * 0.95 * k.len * q, ex = Math.cos(k.a) * L, ey = Math.sin(k.a) * L, mx = Math.cos(k.a + 0.12) * L * 0.5, my = Math.sin(k.a + 0.12) * L * 0.5; ctx.strokeStyle = `rgba(235,248,255,${0.5 + 0.4 * q})`; ctx.lineWidth = 1.3 + q; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(mx, my); ctx.lineTo(ex, ey); ctx.stroke(); if (q > 0.45) { const bl = L * k.br * (q - 0.3); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + Math.cos(k.a + k.ba) * bl, my + Math.sin(k.a + k.ba) * bl); ctx.stroke(); } } ctx.restore(); };
    const drawShock = () => { const k = (clock - shock) / 0.9; if (k < 0 || k > 1) return; ctx.save(); ctx.strokeStyle = `rgba(200,235,255,${0.9 * (1 - k)})`; ctx.lineWidth = 10 * (1 - k) + 1; ctx.shadowColor = "#bfe8ff"; ctx.shadowBlur = 20; ctx.beginPath(); ctx.arc(CX, CY, 30 + k * 400, 0, TAU); ctx.stroke(); ctx.lineWidth = 4 * (1 - k); ctx.beginPath(); ctx.arc(CX, CY, 20 + k * 250, 0, TAU); ctx.stroke(); ctx.restore(); };
    const drawShards = () => { for (const s of shards) { if (s.l <= 0) continue; const a = Math.min(1, s.l / 1.2); ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.r); ctx.globalAlpha = a; ctx.fillStyle = "rgba(150,210,255,.35)"; ctx.strokeStyle = "rgba(235,248,255,.95)"; ctx.shadowColor = "#bfe8ff"; ctx.shadowBlur = 8; ctx.lineWidth = 1.8; ctx.beginPath(); s.p.forEach((q, i) => (i ? ctx.lineTo(q[0]!, q[1]!) : ctx.moveTo(q[0]!, q[1]!))); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); } };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame); if (now - last < 12) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!vis || document.hidden) return;
      clock += dt; for (let i = 0; i < 6; i++) cd[i] = Math.max(0, cd[i]! - dt); if (shake > 0) shake = Math.max(0, shake - dt * 2);
      if (run && !over) {
        if (demo) { health = Math.max(health, 28); if (clock > 75) reset(true); else { botT -= dt; if (botT <= 0) { botT = 0.5 + Math.random() * 0.45; botAct(); } } }
        waveT += dt; if (waveT > (demo ? 10 : 19)) { waveT = 0; wave++; surged = false; sg.wave(); say(`WAVE ${wave}`); if (wave % 3 === 0) { spawn(true); sg.boss(); } }
        if (!surged && waveT > (demo ? 5 : 9) && wave >= 2) { surged = true; const cat = pick(wave === 2 ? [0, 3, 4] : [0, 1, 2, 3, 4, 5]), a0 = Math.random() * TAU; sg.surge(); say(`${CATS[cat]!.name.toUpperCase()} SURGE`); for (let n = 0; n < Math.min(8, 4 + Math.floor(wave / 3)); n++) setTimeout(() => run && spawn(false, cat, a0 + (n - 1.5) * 0.18), n * 280); }
        spawnT -= dt; if (spawnT <= 0) { spawn(); if (wave >= 3 && Math.random() < Math.min(0.7, 0.2 + wave * 0.05)) setTimeout(() => run && spawn(), 220); if (wave >= 7 && Math.random() < 0.35) setTimeout(() => run && spawn(), 450); spawnT = Math.max(0.32, 1.45 - wave * 0.13) * (demo ? 0.65 : 1) * (0.7 + Math.random() * 0.6); }
        const probeTime = Math.max(0.85, 2.1 - wave * 0.11), v0 = Math.min(230, 70 + wave * 11);
        for (const q of th) {
          if (q.state === "in") {
            q.r -= v0 * (q.boss ? 0.55 : q.fast ? 2.1 : 1) * dt; q.a += q.w * dt * (q.r > RINGS[0]! ? 1 : 0.3);
            if (q.ring < 3 && q.r <= RINGS[q.ring]!) { const s = sec[q.ring]![secOf(q.a)]!; if (s.hp > 0) { q.state = "probe"; q.pt = 0; q.r = RINGS[q.ring]!; sg.probe(); } else q.ring++; }
            else if (q.ring >= 3 && q.r <= SRV + 6) { th = th.filter((z) => z !== q); const dmg = q.boss ? 40 : 14; health -= dmg; flash = clock; shake = Math.max(shake, 0.5); combo = 0; missed[q.chain[q.step]!]!++; burst(CX, CY, "#ff4d6d", 34, 300); pops.push({ x: CX, y: CY - 70, t: clock, txt: "-" + dmg + "% SERVER", c: "#ff4d6d" }); say(`BREACH · ${q.text}: ${q.desc}. ${CATS[q.chain[q.step]!]!.ctl} would have stopped it`); sg.crack(1 - Math.max(0, health) / 100); hitAt = clock; burst(CX, CY, "#bfe8ff", 22, 260); }
          } else {
            q.pt += dt; q.jit += dt * 14;
            if (q.pt >= (q.boss ? probeTime * 2.2 : probeTime)) { const s = sec[q.ring]![secOf(q.a)]!; s.hp = Math.max(0, s.hp - 70); s.hit = clock; if (s.hp <= 0) { s.rt = 12; pops.push({ x: CX + Math.cos(q.a) * q.r, y: CY + Math.sin(q.a) * q.r - 20, t: clock, txt: NAMES[q.ring] + " BREACHED", c: "#ff4d6d" }); } shake = Math.max(shake, 0.35); combo = 0; missed[q.chain[q.step]!]!++; burst(CX + Math.cos(q.a) * q.r, CY + Math.sin(q.a) * q.r, "#ff4d6d", 20); sg.breach(); say(`BREACH · ${q.text}: ${q.desc}. ${CATS[q.chain[q.step]!]!.ctl} would have stopped it`); q.state = "in"; q.ring++; q.r -= 4; }
          }
        }
        if (health <= 0) { health = 0; over = true; run = false; shake = 1; th = []; overAt = clock; shock = clock; shards = mkShards(); burst(CX, CY, "#bfe8ff", 90, 520); burst(CX, CY, "#ffd24a", 60, 400); sg.shatter(); if (score > best) { best = Math.round(score); try { localStorage.setItem("nexus-radar-best", String(best)); } catch { /* ignore */ } } }
        for (const r of sec) for (const s of r) { if (s.hp <= 0) { s.rt -= dt; if (s.rt <= 0) s.hp = 20; } else s.hp = Math.min(100, s.hp + dt * 1.6); }
        health = Math.min(100, health + dt * 0.1);
        const pc = th.reduce((n, q) => n + (q.state === "probe" ? 1 : 0), 0); if (pc !== rubC) { rubC = pc; sg.rub(pc); }
      } else if (rubC) { rubC = 0; sg.rub(0); }
      { const ts = over && clock - overAt < 0.9 ? 0.3 : 1; for (const s of shards) { s.x += s.vx * dt * ts; s.y += s.vy * dt * ts; s.vy += 260 * dt * ts; s.vx *= 0.995; s.r += s.vr * dt * ts; s.l -= dt * ts; } }
      for (const f of fx) { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.98; f.vy *= 0.98; f.l -= dt; } fx = fx.filter((f) => f.l > 0); if (fx.length > 400) fx = fx.slice(-400);
      beams = beams.filter((b) => clock - b.t < 0.2); pops = pops.filter((p) => clock - p.t < 1);
      if (performance.now() - hudT > 160) { hudT = performance.now(); setH({ health: Math.round(health), score: Math.round(score), wave, combo, run: (run && !demo) || (over && clock - overAt < 2.6), demo, over, blocked, missed: [...missed], tip: clock < tipT ? tip : "", cd: cd.map((v) => Math.ceil(v * 10) / 10), best, seen: seen.size, charge }); }

      /* ---- draw: a tactical radar screen ---- */
      ctx.setTransform(sc, 0, 0, sc, 0, 0); ctx.clearRect(0, 0, W, H); ctx.save(); if (shake > 0) ctx.translate((Math.random() - 0.5) * 12 * shake, (Math.random() - 0.5) * 12 * shake);
      const bg = ctx.createRadialGradient(CX, CY, 20, CX, CY, 560); bg.addColorStop(0, "#08202a"); bg.addColorStop(1, "#02070c"); ctx.fillStyle = bg; ctx.fillRect(-20, -20, W + 40, H + 40);
      ctx.strokeStyle = "rgba(90,230,210,.09)"; ctx.lineWidth = 1; for (let r = 40; r < 600; r += 40) { ctx.beginPath(); ctx.arc(CX, CY, r, 0, TAU); ctx.stroke(); }
      ctx.beginPath(); for (let i = 0; i < 12; i++) { const a = i * TAU / 12; ctx.moveTo(CX + Math.cos(a) * 40, CY + Math.sin(a) * 40); ctx.lineTo(CX + Math.cos(a) * 600, CY + Math.sin(a) * 600); } ctx.stroke();
      ctx.fillStyle = "rgba(120,240,225,.35)"; ctx.font = "10px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; for (let i = 0; i < 12; i++) { const a = i * TAU / 12 - Math.PI / 2; ctx.fillText(String(i * 30), CX + Math.cos(a) * (RINGS[0]! + 38), CY + Math.sin(a) * (RINGS[0]! + 38) + 3); }
      { const sw = clock * 0.9; const g = ctx.createConicGradient(sw, CX, CY); g.addColorStop(0, "rgba(70,255,220,.22)"); g.addColorStop(0.1, "rgba(70,255,220,0)"); g.addColorStop(1, "rgba(70,255,220,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(CX, CY, 560, 0, TAU); ctx.fill(); ctx.strokeStyle = "rgba(120,255,230,.5)"; ctx.beginPath(); ctx.moveTo(CX, CY); ctx.lineTo(CX + Math.cos(sw) * 560, CY + Math.sin(sw) * 560); ctx.stroke(); }
      /* the three rings, each in eight sections that show their health */
      RINGS.forEach((R, k) => { for (let s = 0; s < SECT; s++) { const S = sec[k]![s]!, a0 = s * TAU / SECT + 0.05, a1 = (s + 1) * TAU / SECT - 0.05; const probing = th.some((q) => q.state === "probe" && q.ring === k && secOf(q.a) === s); const col = S.hp <= 0 ? "#ff4d6d" : S.hp < 40 ? "#ff7a45" : S.hp < 75 ? "#ffd24a" : "#38e8d0";
        ctx.save(); if (S.hp <= 0) { ctx.setLineDash([4, 9]); ctx.globalAlpha = 0.45 + 0.2 * Math.sin(clock * 8); ctx.lineWidth = 3; } else { ctx.lineWidth = 11; ctx.shadowColor = probing ? "#ff4d6d" : col; ctx.shadowBlur = probing ? 14 : clock - S.hit < 0.25 ? 14 : 3; ctx.globalAlpha = 0.35 + 0.55 * S.hp / 100; }
        ctx.strokeStyle = probing ? `rgba(255,${80 + Math.sin(clock * 20) * 40},90,.95)` : col; ctx.lineCap = "butt"; ctx.beginPath(); ctx.arc(CX, CY, R, a0, a1); ctx.stroke(); ctx.restore(); }
        ctx.fillStyle = "rgba(200,240,235,.6)"; ctx.font = "700 10px 'JetBrains Mono',monospace"; ctx.textAlign = "left"; ctx.fillText(NAMES[k]!, CX + 6, CY - R - 10); });
      /* server */
      const hc = over ? "#ff4d6d" : health > 55 ? "#22e58a" : health > 25 ? "#ffb020" : "#ff4d6d"; if (!over) { ctx.save(); ctx.translate(CX + (clock - hitAt < 0.3 ? (Math.random() - 0.5) * 7 : 0), CY + (clock - hitAt < 0.3 ? (Math.random() - 0.5) * 7 : 0)); ctx.shadowColor = hc; ctx.shadowBlur = clock - flash < 0.3 ? 40 : 16; ctx.fillStyle = "rgba(6,12,30,.96)"; ctx.strokeStyle = hc; ctx.lineWidth = 3; ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; ctx.lineTo(Math.cos(a) * SRV, Math.sin(a) * SRV); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) ctx.strokeRect(-15, -17 + i * 12, 30, 9); ctx.fillStyle = hc; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(10, -12.5 + i * 12, 1.8, 0, TAU); ctx.fill(); } ctx.strokeStyle = "rgba(225,242,255,.4)"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, SRV * 0.82, Math.PI * 1.05, Math.PI * 1.45); ctx.stroke(); if (clock - hitAt < 0.25) { ctx.fillStyle = `rgba(235,248,255,${0.6 * (1 - (clock - hitAt) / 0.25)})`; ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; ctx.lineTo(Math.cos(a) * SRV, Math.sin(a) * SRV); } ctx.closePath(); ctx.fill(); } ctx.restore(); drawCracks(); } else { drawShock(); drawShards(); }
      ctx.strokeStyle = hc; ctx.globalAlpha = 0.6; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(CX, CY, SRV + 8, -Math.PI / 2, -Math.PI / 2 + TAU * health / 100); ctx.stroke(); ctx.globalAlpha = 1; ctx.fillStyle = hc; ctx.font = "700 12px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.fillText(over ? "OFFLINE" : Math.round(health) + "%", CX, CY + SRV + 24);
      for (const b of beams) { const a = 1 - (clock - b.t) / 0.2; ctx.strokeStyle = b.col; ctx.globalAlpha = a; ctx.lineWidth = 5 * a; ctx.shadowColor = b.col; ctx.shadowBlur = 18; ctx.beginPath(); ctx.moveTo(CX, CY); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.shadowBlur = 0; ctx.globalAlpha = 1; }
      for (const q of th) {
        const col = CATS[q.chain[q.step]!]!.col, R = (q.boss ? 36 : q.fast ? 17 : 22) * (demo ? 1.35 : 1), TL = demo ? 130 : 70; let X = CX + Math.cos(q.a) * q.r, Y = CY + Math.sin(q.a) * q.r; if (q.state === "probe") { X += Math.sin(q.jit) * 3; Y += Math.cos(q.jit * 1.3) * 3; }
        const g = ctx.createLinearGradient(X, Y, X + Math.cos(q.a) * TL, Y + Math.sin(q.a) * TL); g.addColorStop(0, col + "99"); g.addColorStop(1, col + "00"); ctx.strokeStyle = g; ctx.lineWidth = q.boss ? 8 : 4; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + Math.cos(q.a) * TL, Y + Math.sin(q.a) * TL); ctx.stroke(); if (demo) { ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = 0.4 + 0.3 * Math.sin(clock * 8 + q.jit); ctx.lineWidth = 3; ctx.shadowColor = col; ctx.shadowBlur = 24; ctx.beginPath(); ctx.arc(X, Y, R + 9 + 4 * Math.sin(clock * 8), 0, TAU); ctx.stroke(); ctx.restore(); }
        if (q.boss) { ctx.save(); ctx.translate(X, Y); ctx.strokeStyle = col; ctx.globalAlpha = 0.5; ctx.lineWidth = 2; ctx.setLineDash([6, 8]); ctx.lineDashOffset = -clock * 30; ctx.beginPath(); ctx.arc(0, 0, R + 16, 0, TAU); ctx.stroke(); ctx.restore(); }
        enemy(ctx, q.chain[q.step]!, X, Y, R * (q.boss ? 0.62 : 0.5), col, clock);
        ctx.save(); ctx.translate(X, Y); ctx.fillStyle = "rgba(6,8,22,.92)"; ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(R * 0.78, -R * 0.78, q.boss ? 13 : 10, 0, TAU); ctx.fill(); ctx.stroke(); ctx.fillStyle = col; ctx.font = `800 ${q.boss ? 15 : 12}px 'JetBrains Mono',monospace`; ctx.textAlign = "center"; ctx.fillText(CATS[q.chain[q.step]!]!.k, R * 0.78, -R * 0.78 + (q.boss ? 5 : 4));
        if (q.state === "probe") { const tot = q.boss ? Math.max(0.85, 2.1 - wave * 0.11) * 2.2 : Math.max(0.85, 2.1 - wave * 0.11); ctx.strokeStyle = "#ff4d6d"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, R + 8, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, q.pt / tot)); ctx.stroke(); } ctx.restore();
        ctx.textAlign = "center"; ctx.fillStyle = "#e4eeff"; ctx.font = "600 11px 'JetBrains Mono',monospace"; ctx.fillText((q.chain.length > 1 && !q.boss ? "SHIELDED " : q.fast ? "FAST " : "") + q.text, Math.max(70, Math.min(W - 70, X)), Y + R + 15);
        if (q.chain.length > 1) for (let s = 0; s < q.chain.length; s++) { ctx.fillStyle = s < q.step ? "rgba(255,255,255,.15)" : CATS[q.chain[s]!]!.col; ctx.beginPath(); ctx.arc(X - 22 + s * 22, Y - R - 14, s === q.step ? 8 : 5, 0, TAU); ctx.fill(); }
      }
      for (const f of fx) { ctx.globalAlpha = Math.max(0, f.l); ctx.fillStyle = f.c; ctx.fillRect(f.x, f.y, 3, 3); } ctx.globalAlpha = 1;
      for (const p of pops) { const k = clock - p.t; ctx.globalAlpha = 1 - k; ctx.fillStyle = p.c; ctx.font = "800 14px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.fillText(p.txt, p.x, p.y - k * 24); } ctx.globalAlpha = 1;
      if (clock - pulseT < 0.5) { const k = (clock - pulseT) / 0.5; ctx.strokeStyle = `rgba(127,243,234,${1 - k})`; ctx.lineWidth = 8 * (1 - k); ctx.beginPath(); ctx.arc(CX, CY, 40 + k * 520, 0, TAU); ctx.stroke(); }
      if (run && combo > 0) { ctx.textAlign = "right"; ctx.font = "800 14px 'JetBrains Mono',monospace"; ctx.fillStyle = "#ffd166"; ctx.fillText(`STREAK ${combo}  x${1 + Math.floor(combo / 4)}`, W - 16, 26); }
      if (misfire >= 0 && clock - misfireT < 0.4) { ctx.fillStyle = `rgba(255,255,255,${0.12 * (1 - (clock - misfireT) / 0.4)})`; ctx.fillRect(0, 0, W, H); }
      if (over && clock - shock >= 0 && clock - shock < 0.4) { ctx.fillStyle = `rgba(235,248,255,${0.55 * (1 - (clock - shock) / 0.4)})`; ctx.fillRect(0, 0, W, H); }
      if (clock - flash >= 0 && clock - flash < 0.2) { ctx.fillStyle = `rgba(255,30,60,${0.22 * (1 - (clock - flash) / 0.2)})`; ctx.fillRect(0, 0, W, H); }
      ctx.restore(); grit(ctx, W, H, { grain: 0.09, scan: 0.07, vig: 0.55 });
    };
    raf = requestAnimationFrame(frame);
    return () => { gate.quiet = true; sg.rub(0); cancelAnimationFrame(raf); removeEventListener("resize", fit); removeEventListener("keydown", keyH); c.removeEventListener("pointerdown", clickH); io.disconnect(); };
  }, []);

  const worst = h.missed.indexOf(Math.max(...h.missed));
  return (
    <Frame eyebrow="Live defence" title="Threat Radar: three rings, threats from every side" note={null}>
      <div className="bb">
        <div className="bb-bar">
          <span><small>SCORE</small><b>{h.score.toLocaleString()}</b></span>
          <span><small>BEST</small><b>{h.best.toLocaleString()}</b></span>
          <span><small>WAVE</small><b>{h.wave}</b></span>
          <span><small>COMBO</small><b className={h.combo > 3 ? "hot" : ""}>{h.combo}</b></span>
          <span><small>STOPPED</small><b>{h.blocked}</b></span>
          <span><small>SERVER</small><b className={h.health < 40 ? "hot" : ""}>{h.health}%</b></span>
        </div>
        <div className="bb-stage">
          <canvas ref={cv} style={{ aspectRatio: "1000/560" }} aria-label="Threat Radar game" />
          {h.demo && <DemoBar muted={dq} onSound={demoSound} onPlay={() => api.current.start()} />}
          {!h.run && !h.demo && (
            <div className={`bb-ov ${h.over ? "bad" : ""}`}>
              <b>{h.over ? "BREACHED" : "THREAT RADAR"}</b>
              {h.over
                ? <span>Score {h.score.toLocaleString()} · {h.blocked} threats stopped · {h.seen} breach types met · reached wave {h.wave}{h.missed[worst]! > 0 ? <><br />Most missed: <b style={{ color: CATS[worst]!.col }}>{CATS[worst]!.name}</b>. {CATS[worst]!.ctl} stops {CATS[worst]!.what}.</> : null}</span>
                : <span>Threats close in on your server from every direction through three rings of defence. Press the control that matches a threat's colour, or click the threat, <b style={{ color: "#7ff3ea" }}>before its red ring fills</b>. A threat you miss damages that section of the ring and moves on to the next ring. SHIELDED threats need two controls in order, FAST ones race in, and a ZERO-DAY boss needs a whole chain. Every 10 stops charges a PULSE (Space) that hits everything at once.</span>}
              <button className="lb-btn" onClick={() => api.current.start()}>{h.over ? "Defend again" : "Start defending"}</button>
            </div>
          )}
        </div>
        <div className={`ts-tip ${h.tip.startsWith("BREACH") ? "bad" : h.tip.startsWith("STOPPED") ? "good" : ""}`} aria-live="polite">{h.tip || "Press 1-6, click a threat, or tap the control that matches its colour"}</div>
        <div className="ts-ctl">
          {CATS.map((c, i) => (
            <button key={c.k} onClick={() => api.current.fire(i)} style={{ "--c": c.col } as CSSProperties} className={h.cd[i]! > 0 ? "cool" : ""}>
              <em>{i + 1}</em><svg className="ts-shape" viewBox="-12 -12 24 24" aria-hidden="true"><EnemyShape i={i} c={c.col} /></svg><b>{c.ctl}</b><small>stops {c.name}</small>
            </button>
          ))}
        </div>
        <div className="ar-btns"><button className="lb-btn" disabled={!h.run || h.charge < 10} style={h.charge >= 10 ? { borderColor: "#7ff3ea", boxShadow: "0 0 18px #7ff3ea66" } : undefined} onClick={() => api.current.pulse()}>{h.charge >= 10 ? "PULSE READY (Space)" : `Pulse charging ${h.charge}/10`}</button>{!h.demo && <button className="lb-btn" aria-pressed={sOn} title="Turn the sound effects on or off" onClick={() => { const v = !sOn; snd.setEnabled(v); setSOn(v); }}>{sOn ? "Sound ON" : "Sound OFF"}</button>}</div>
      </div>
    </Frame>
  );
}
