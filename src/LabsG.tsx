import { useEffect, useRef, useState } from "react";
import { Frame } from "./LabFrame";

/* BIT FIGHTER: a vertical shooter. You fly a patch-jet against computer viruses across 5 levels, each ending
   in a different boss. Wave patterns are random every run. Runs entirely in the browser. */

const W = 640, H = 800;
const fit = (c: HTMLCanvasElement) => { const dpr = Math.min(2, devicePixelRatio || 1); const r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, (r.width * H) / W * dpr); return c.width / W; };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const rint = (a: number, b: number) => Math.floor(rnd(a, b + 1));
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;
const LEVELS = [
  { name: "WORM OUTBREAK", boss: "MEGA WORM", col: "#ff5fa2", dur: 38 },
  { name: "TROJAN HORSE", boss: "TROJAN HORSE", col: "#ffb020", dur: 42 },
  { name: "RANSOM ZONE", boss: "RANSOMWARE", col: "#ff4d6d", dur: 46 },
  { name: "BOTNET CITY", boss: "BOTNET QUEEN", col: "#7bf15a", dur: 48 },
  { name: "ROOTKIT CORE", boss: "APT-ZERO", col: "#b565ff", dur: 52 },
];
type Diff = "easy" | "normal" | "hard";
const DIFF: Record<Diff, { hp: number; bs: number; fr: number; lives: number; bombs: number }> = { easy: { hp: 0.75, bs: 0.8, fr: 0.75, lives: 4, bombs: 3 }, normal: { hp: 1, bs: 1, fr: 1, lives: 3, bombs: 2 }, hard: { hp: 1.3, bs: 1.2, fr: 1.35, lives: 2, bombs: 1 } };

type E = { id: number; k: string; x: number; y: number; vx: number; vy: number; hp: number; max: number; r: number; t: number; f: number; a: number; b: number; c: number; pts: number; flash: number; boss?: boolean };
type B = { x: number; y: number; vx: number; vy: number; r: number; col: string; home?: boolean };
type PB = { x: number; y: number; vx: number; vy: number; r: number };
type Pk = { x: number; y: number; k: "pow" | "bomb" | "shield" | "bit"; v: number };
type Fx = { x: number; y: number; vx: number; vy: number; l: number; c: string; s: number };
type Mode = "menu" | "play" | "clear" | "over" | "win";
type Hud = { mode: Mode; score: number; lives: number; bombs: number; level: number; best: number; time: number; bits: number };
const bestGet = () => { try { return Number(localStorage.getItem("nexus-bitfighter-best") || 0); } catch { return 0; } };
const bestSet = (n: number) => { try { localStorage.setItem("nexus-bitfighter-best", String(n)); } catch { /* ignore */ } };

export function BitFighter() {
  const cv = useRef<HTMLCanvasElement>(null);
  const api = useRef({ start: (_d: Diff) => {}, next: () => {}, bomb: () => {} });
  const muteRef = useRef(false);
  const [mute, setMute] = useState(false); muteRef.current = mute;
  const [diff, setDiff] = useState<Diff>("normal");
  const [h, setH] = useState<Hud>({ mode: "menu", score: 0, lives: 3, bombs: 2, level: 1, best: bestGet(), time: 0, bits: 0 });

  useEffect(() => {
    const c = cv.current!; const ctx = c.getContext("2d")!; let sc = fit(c);
    const rs = () => { sc = fit(c); }; addEventListener("resize", rs);
    let vis = true; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }, { threshold: 0.15 }); io.observe(c);
    let ac: AudioContext | null = null;
    const beep = (f: number, d: number, type: OscillatorType = "square", v = 0.035) => { if (muteRef.current || !ac) return; try { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.value = v; g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + d); o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + d); } catch { /* ignore */ } };

    let mode: Mode = "menu"; let D = DIFF.normal;
    let es: E[] = [], bs: B[] = [], pbs: PB[] = [], pks: Pk[] = [], fx: Fx[] = [];
    let px = W / 2, py = H - 120, tx = px, ty = py, lives = 3, bombs = 2, power = 1, shield = 0, inv = 0, score = 0, bits = 0, level = 0, lt = 0, clock = 0, runTime = 0, fireT = 0, spawnT = 1, id = 0, bossSpawned = false, bossDead = false, endT = 0, warnT = 0, shake = 0, hudT = 0, best = bestGet(), raf = 0, last = performance.now(), flashRed = 0;
    let boss: E | null = null; let trail: { x: number; y: number }[] = []; let plates: { a: number; hp: number }[] = []; let beams: { x: number; t: number; w: number }[] = []; let sweep = { y: 0, t: -1 };
    const keys = new Set<string>(); const stars = Array.from({ length: 70 }, () => ({ x: rnd(0, W), y: rnd(0, H), s: rnd(20, 120), r: rnd(0.6, 2) }));
    const cols = Array.from({ length: 22 }, (_, i) => ({ x: 14 + i * 29, y: rnd(0, H), v: rnd(25, 70), ch: Math.random() < 0.5 ? "0" : "1" }));

    const burst = (x: number, y: number, col: string, n: number, sp = 240) => { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), v = rnd(30, sp); fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: rnd(0.4, 1), c: col, s: rnd(1.5, 3.5) }); } };
    const mk = (k: string, x: number, y: number, hp: number, r: number, pts: number, o: Partial<E> = {}): E => { const e: E = { id: ++id, k, x, y, vx: 0, vy: 0, hp: hp * D.hp, max: hp * D.hp, r, t: 0, f: rnd(0.6, 2), a: 0, b: 0, c: 0, pts, flash: 0, ...o }; es.push(e); return e; };
    const shoot = (x: number, y: number, ang: number, sp: number, col = "#ff6b8a", r = 6, home = false) => { const v = sp * D.bs; bs.push({ x, y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, r, col, home }); };
    const aim = (x: number, y: number) => Math.atan2(py - y, px - x);
    const fan = (x: number, y: number, n: number, spread: number, sp: number, base = Math.PI / 2, col = "#ff6b8a") => { for (let i = 0; i < n; i++) shoot(x, y, base + (n === 1 ? 0 : (i / (n - 1) - 0.5) * spread), sp, col); };

    /* ---- waves ---- */
    const L = () => level + 1;
    const wave = () => {
      const l = L(); const pool: (() => void)[] = [];
      const worms = () => { const n = rint(4, 6) + (l > 3 ? 1 : 0), x0 = rnd(90, W - 90 - n * 40), amp = rnd(40, 90); for (let i = 0; i < n; i++) mk("worm", x0 + i * 40, -30 - i * 38, 3, 17, 50, { vy: 95 + l * 10, a: x0 + i * 40, b: amp }); };
      const vee = () => { const cx = rnd(160, W - 160); for (let i = 0; i < 7; i++) { const o = i - 3; mk("drone", cx + o * 44, -30 - Math.abs(o) * 34, 2, 15, 40, { vy: 130 + l * 10 }); } };
      const eyes = () => { for (let i = 0; i < rint(2, 3); i++) mk("eye", rnd(80, W - 80), -30, 6, 21, 120, { vy: 110, b: rnd(130, 260), a: Math.random() < 0.5 ? 1 : -1 }); };
      const mines = () => { for (let i = 0; i < rint(2, 4); i++) mk("mine", rnd(60, W - 60), -30 - i * 60, 5, 20, 90, { vy: 70, vx: rnd(-25, 25) }); };
      const trojan = () => mk("trojan", rnd(120, W - 120), -50, 16, 34, 300, { vy: 38, a: Math.random() < 0.5 ? 1 : -1 });
      const dash = () => { for (let i = 0; i < rint(2, 4); i++) mk("dasher", Math.random() < 0.5 ? -20 : W + 20, rnd(40, 200), 4, 16, 110, { b: i * 0.45 }); };
      pool.push(worms, vee);
      if (l >= 2) pool.push(eyes, mines);
      if (l >= 3) pool.push(trojan, dash);
      if (l >= 4) pool.push(eyes, trojan, dash);
      if (l >= 5) { pool.push(worms, eyes, trojan); }
      pick(pool)(); if (l >= 4 && Math.random() < 0.4) pick(pool)();
    };

    /* ---- bosses ---- */
    const spawnBoss = () => {
      bossSpawned = true; warnT = clock + 2.6; beep(100, 0.8, "sawtooth", 0.06);
      const l = L(); trail = []; plates = []; beams = []; sweep = { y: 0, t: -1 };
      const hpm = D.hp;
      if (l === 1) boss = mk("b1", W / 2, -140, 95, 30, 3000, { boss: true, vy: 70 });
      if (l === 2) { boss = mk("b2", W / 2, -160, 85, 46, 4500, { boss: true, vy: 70 }); plates = Array.from({ length: 4 }, (_, i) => ({ a: (i * Math.PI) / 2, hp: 14 * hpm })); }
      if (l === 3) boss = mk("b3", W / 2, -160, 150, 50, 6000, { boss: true, vy: 70 });
      if (l === 4) { boss = mk("b4", W / 2, -160, 110, 44, 7500, { boss: true, vy: 70 }); for (let i = 0; i < 8; i++) mk("bot", W / 2, -160, 7, 14, 80, { a: (i * Math.PI) / 4, f: rnd(1, 3) }); }
      if (l === 5) boss = mk("b5", W / 2, -180, 330, 54, 12000, { boss: true, vy: 70 });
    };
    const hubOpen = () => es.every((e) => e.k !== "bot");
    const bossUpdate = (e: E, dt: number) => {
      const l = L(); const ready = e.y >= 150 || e.t > 3; if (!ready) { e.y += e.vy * dt; return; }
      const frac = e.hp / e.max; e.t += dt; e.f -= dt;
      if (l === 1) {
        const sp = frac < 0.5 ? 1.9 : 1.2; e.a += dt * sp; e.x = W / 2 + Math.sin(e.a) * (W / 2 - 80); e.y = 170 + Math.sin(e.a * 2.1) * 90 + (frac < 0.5 ? Math.sin(e.a * 0.7) * 60 : 0);
        trail.unshift({ x: e.x, y: e.y }); if (trail.length > 400) trail.length = 400;
        if (e.f <= 0) { e.f = frac < 0.5 ? 0.85 : 1.25; shoot(e.x, e.y, aim(e.x, e.y), 300, "#ff9ac8", 7); if (frac < 0.5) fan(e.x, e.y, 3, 0.7, 260, aim(e.x, e.y)); }
        e.c -= dt; if (e.c <= 0) { e.c = frac < 0.5 ? 1.2 : 2.4; for (let i = 6; i < Math.min(trail.length / 14, 22); i += 5) { const p = trail[i * 14]; if (p) shoot(p.x, p.y, Math.PI / 2, 230, "#ff5fa2", 6); } }
      }
      if (l === 2) {
        e.x = W / 2 + Math.sin(e.t * 0.6) * 150; e.y = 150 + Math.sin(e.t * 0.4) * 20; plates.forEach((p) => { p.a += dt * (plates.length === 4 ? 0.9 : 1.6); });
        if (e.f <= 0) { e.f = plates.length ? 1.9 : 1.2; fan(e.x, e.y + 30, plates.length ? 5 : 7, 1.1, 270, aim(e.x, e.y)); }
        e.c -= dt; if (e.c <= 0) { e.c = plates.length ? 6 : 4; mk("worm", e.x - 60, e.y + 50, 3, 17, 40, { vy: 110, a: e.x - 60, b: 60 }); mk("worm", e.x + 60, e.y + 50, 3, 17, 40, { vy: 110, a: e.x + 60, b: 60 }); }
      }
      if (l === 3) {
        e.x = W / 2 + Math.sin(e.t * (frac < 0.5 ? 0.95 : 0.6)) * 190; e.y = 150;
        e.c -= dt;
        if (e.c <= 0) {
          e.c = frac < 0.5 ? 3.6 : 4.8; const m = rint(0, 2);
          if (m === 0) { for (let i = 0; i < 3; i++) beams.push({ x: rnd(50, W - 50), t: -1.1 - i * 0.2, w: 40 }); beams.push({ x: px, t: -1.3, w: 40 }); }
          if (m === 1) { for (let i = 0; i < 4; i++) mk("mine", e.x + (i - 1.5) * 70, e.y + 40, 5, 20, 60, { vy: 80, vx: (i - 1.5) * 30 }); }
          if (m === 2) { const gap = rnd(120, W - 120); for (let x = 20; x < W; x += 46) if (Math.abs(x - gap) > 80) shoot(x, 40, Math.PI / 2, 190, "#ff4d6d", 8); }
        }
        if (e.f <= 0) { e.f = frac < 0.5 ? 0.9 : 1.5; fan(e.x, e.y + 40, 3, 0.5, 280, aim(e.x, e.y)); }
      }
      if (l === 4) {
        const open = hubOpen(); e.a += dt * 0.8;
        if (!open) { e.x = W / 2 + Math.sin(e.a) * 120; e.y = 160 + Math.sin(e.a * 1.4) * 30; }
        else {
          e.b -= dt;
          if (e.b <= 0 && e.c === 0) { e.c = 1; e.b = 1.0; e.vx = px; }   // telegraph
          if (e.c === 1) { e.x += (e.vx - e.x) * Math.min(1, dt * 4); e.b -= dt; if (e.b <= 0) { e.c = 2; } }
          else if (e.c === 2) { e.y += 760 * dt; if (e.y > H - 90) { e.c = 3; shake = 0.4; fan(e.x, e.y, 12, 3.0, 230, -Math.PI / 2, "#7bf15a"); } }
          else if (e.c === 3) { e.y -= 260 * dt; if (e.y <= 160) { e.y = 160; e.c = 0; e.b = frac < 0.5 ? 1.2 : 2.2; } }
          else { e.x = W / 2 + Math.sin(e.a) * 150; e.y = 160; }
          if (frac < 0.55 && !bossDead && !es.some((q) => q.k === "bot") && e.t > 0 && Math.random() < dt * 0.4 && es.filter((q) => q.k === "drone").length < 3) mk("drone", rnd(60, W - 60), -20, 2, 15, 30, { vy: 150 });
        }
        if (open && e.f <= 0) { e.f = 1.4; fan(e.x, e.y, 5, 1.3, 260, aim(e.x, e.y)); } else if (e.f <= 0) e.f = 2;
        es.filter((q) => q.k === "bot").forEach((q) => { q.a += dt * 1.1; q.x = e.x + Math.cos(q.a) * 110; q.y = e.y + Math.sin(q.a) * 110; });
      }
      if (l === 5) {
        const ph = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
        e.x = W / 2 + Math.sin(e.t * 0.5) * 170; e.y = 160 + Math.sin(e.t * 1.0) * 55;
        e.a += dt * (ph === 1 ? 1.4 : ph === 3 ? 2.2 : 0.8);
        if (ph === 1 || ph === 3) { e.f -= 0; if (Math.floor(e.t * (ph === 3 ? 14 : 9)) !== Math.floor((e.t - dt) * (ph === 3 ? 14 : 9))) { for (let i = 0; i < 3; i++) shoot(e.x, e.y, e.a + (i * Math.PI * 2) / 3, 240, "#c18bff", 6); } }
        if (ph >= 2 && e.f <= 0) { e.f = ph === 2 ? 2.2 : 1.6; shoot(e.x - 50, e.y + 20, aim(e.x, e.y), 150, "#ff9ac8", 12, true); shoot(e.x + 50, e.y + 20, aim(e.x, e.y), 150, "#ff9ac8", 12, true); if (ph === 3) fan(e.x, e.y, 7, 1.6, 270, aim(e.x, e.y), "#ffd166"); }
        if (ph === 2) { if (sweep.t < 0) { e.c -= dt; if (e.c <= 0) { sweep = { y: rnd(260, H - 160), t: -1 + -0.0001 }; sweep.t = -0.001; e.c = 4; } } }
        if (ph === 3 && Math.random() < dt * 0.35 && es.filter((q) => q.k === "drone").length < 4) mk("drone", rnd(60, W - 60), -20, 2, 15, 30, { vy: 160 });
      }
    };

    /* ---- control ---- */
    const reset = (d: Diff) => { D = DIFF[d]; es = []; bs = []; pbs = []; pks = []; fx = []; plates = []; beams = []; trail = []; boss = null; sweep = { y: 0, t: -1 }; px = W / 2; py = H - 120; tx = px; ty = py; lives = D.lives; bombs = D.bombs; power = 1; shield = 0; inv = 1.5; score = 0; bits = 0; level = 0; runTime = 0; startLevel(); mode = "play"; };
    const startLevel = () => { lt = 0; spawnT = 1.2; bossSpawned = false; bossDead = false; boss = null; es = es.filter(() => false); bs = []; beams = []; plates = []; trail = []; sweep = { y: 0, t: -1 }; inv = 1.5; };
    api.current.start = (d) => { if (!ac) { try { ac = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)(); } catch { ac = null; } } reset(d); beep(500, 0.15, "triangle"); };
    api.current.next = () => { level++; if (level >= 5) { mode = "win"; if (score > best) { best = Math.round(score); bestSet(best); } return; } startLevel(); mode = "play"; beep(600, 0.15, "triangle"); };
    const useBomb = () => { if (mode !== "play" || bombs <= 0) return; bombs--; bs = []; shake = 0.6; beep(120, 0.5, "sawtooth", 0.06); burst(px, py, "#ffd166", 80, 500); for (const e of es) { e.hp -= e.boss ? 12 : 12; e.flash = 0.15; } inv = Math.max(inv, 1.2); };
    api.current.bomb = useBomb;
    const hurt = () => {
      if (inv > 0 || mode !== "play") return;
      if (shield > 0) { shield = 0; inv = 1; burst(px, py, "#4cc9f0", 30); beep(300, 0.2, "triangle"); return; }
      lives--; inv = 2.4; power = Math.max(1, power - 1); shake = 0.5; flashRed = clock; burst(px, py, "#ff4d6d", 50, 320); beep(110, 0.45, "sawtooth", 0.06); bs = bs.filter((b) => Math.hypot(b.x - px, b.y - py) > 140);
      if (lives <= 0) { mode = "over"; if (score > best) { best = Math.round(score); bestSet(best); } }
    };
    const killE = (e: E) => {
      score += e.pts; burst(e.x, e.y, e.boss ? "#ffd166" : "#ffffff", e.boss ? 90 : 18, e.boss ? 450 : 200); beep(e.boss ? 90 : 200 + rint(0, 120), e.boss ? 0.8 : 0.1, e.boss ? "sawtooth" : "square", e.boss ? 0.07 : 0.03);
      if (e.k === "mine") for (let i = 0; i < 8; i++) shoot(e.x, e.y, (i * Math.PI) / 4, 170, "#ffb020", 6);
      if (!e.boss && Math.random() < 0.16) { const r = Math.random(); pks.push({ x: e.x, y: e.y, k: r < 0.5 ? "bit" : r < 0.72 ? "pow" : r < 0.86 ? "shield" : "bomb", v: Math.random() < 0.5 ? 0 : 1 }); }
    };
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return; if (!vis || mode !== "play") return;
      const k = e.key.toLowerCase(); if (["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "w", "a", "s", "d"].includes(k)) e.preventDefault();
      if (e.type === "keydown") { keys.add(k); if (k === " " || k === "b") useBomb(); } else keys.delete(k);
    };
    addEventListener("keydown", key); addEventListener("keyup", key);
    const ptr = (e: PointerEvent) => { if (mode !== "play") return; const r = c.getBoundingClientRect(); tx = ((e.clientX - r.left) / r.width) * W; ty = ((e.clientY - r.top) / r.height) * H - (e.pointerType === "touch" ? 70 : 0); };
    c.addEventListener("pointermove", ptr); c.addEventListener("pointerdown", ptr);

    const firePlayer = () => {
      const y = py - 22, add = (x: number, a: number) => pbs.push({ x, y, vx: Math.sin(a) * 760, vy: -Math.cos(a) * 760, r: 4 });
      if (power === 1) add(px, 0); else if (power === 2) { add(px - 9, 0); add(px + 9, 0); } else if (power === 3) { add(px, 0); add(px - 12, -0.14); add(px + 12, 0.14); } else { add(px, 0); add(px - 12, -0.14); add(px + 12, 0.14); add(px - 24, -0.3); add(px + 24, 0.3); }
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.04, (now - last) / 1000); last = now;
      if (!vis || document.hidden) return;
      clock += dt;
      const lvl = LEVELS[Math.min(4, level)]!;
      if (mode === "play") {
        runTime += dt; lt += dt; inv = Math.max(0, inv - dt); shake = Math.max(0, shake - dt);
        const kx = (keys.has("arrowright") || keys.has("d") ? 1 : 0) - (keys.has("arrowleft") || keys.has("a") ? 1 : 0), ky = (keys.has("arrowdown") || keys.has("s") ? 1 : 0) - (keys.has("arrowup") || keys.has("w") ? 1 : 0);
        if (kx || ky) { tx = px + kx * 400 * dt * 6; ty = py + ky * 400 * dt * 6; }
        tx = Math.max(24, Math.min(W - 24, tx)); ty = Math.max(70, Math.min(H - 30, ty));
        px += (tx - px) * Math.min(1, dt * 14); py += (ty - py) * Math.min(1, dt * 14);
        fireT -= dt; if (fireT <= 0) { firePlayer(); fireT = 0.115; }
        if (!bossSpawned) { spawnT -= dt; if (lt < lvl.dur && spawnT <= 0) { wave(); spawnT = Math.max(1.5, 3.6 - L() * 0.38) * rnd(0.8, 1.2); } if (lt >= lvl.dur && es.length < 3) spawnBoss(); }
        // enemies
        for (const e of es) {
          e.t += dt; e.flash = Math.max(0, e.flash - dt);
          if (e.boss) { if (!bossDead) bossUpdate(e, dt); continue; }
          if (e.k === "worm") { e.y += e.vy * dt; e.x = e.a + Math.sin(e.t * 2.4) * e.b; e.f -= dt; if (e.f <= 0) { e.f = rnd(2.2, 4) / D.fr; shoot(e.x, e.y, Math.PI / 2, 230); } }
          else if (e.k === "drone") { e.y += e.vy * dt; e.f -= dt; if (e.f <= 0 && L() > 2) { e.f = rnd(2.5, 5) / D.fr; shoot(e.x, e.y, Math.PI / 2, 240); } }
          else if (e.k === "eye") { if (e.y < 130 + e.b * 0.2) e.y += e.vy * dt; else { e.x += e.a * 70 * dt; if (e.x < 40 || e.x > W - 40) e.a *= -1; if (e.t > 9) e.y += 160 * dt; } e.f -= dt; if (e.f <= 0 && e.y > 0) { e.f = rnd(1.4, 2.2) / D.fr; shoot(e.x, e.y, aim(e.x, e.y), 290, "#ffd166"); } }
          else if (e.k === "mine") { e.x += e.vx * dt; e.y += e.vy * dt; if (e.x < 20 || e.x > W - 20) e.vx *= -1; }
          else if (e.k === "trojan") { e.y += (e.y < 150 ? e.vy : 0) * dt; e.x += e.a * 50 * dt; if (e.x < 60 || e.x > W - 60) e.a *= -1; e.f -= dt; if (e.f <= 0) { e.f = 1.7 / D.fr; fan(e.x, e.y, 3 + (L() > 3 ? 2 : 0), 0.9, 250, aim(e.x, e.y), "#c18bff"); } if (e.t > 14) e.y += 120 * dt; }
          else if (e.k === "dasher") { if (e.c === 0) { e.x += (e.x < W / 2 ? 1 : -1) * 220 * dt; if (e.t > 1 + e.b) { e.c = 1; e.vx = (px - e.x) * 0.9; e.vy = 520; } } else { e.x += e.vx * dt; e.y += e.vy * dt; } }
          else if (e.k === "bot") { e.f -= dt; if (e.f <= 0) { e.f = rnd(2.2, 3.6) / D.fr; shoot(e.x, e.y, aim(e.x, e.y), 240, "#9bff7a"); } }
        }
        // plates (L2) and L1 segments
        const segs: { x: number; y: number; r: number }[] = [];
        if (boss && L() === 1) { for (let i = 0; i < 14; i++) { const p = trail[i * 12]; if (p) segs.push({ x: p.x, y: p.y, r: i === 0 ? 30 : 24 - i * 0.7 }); } }
        // player bullets
        for (const b of pbs) { b.x += b.vx * dt; b.y += b.vy * dt; }
        for (const b of pbs) {
          if (b.y < -20) continue;
          let used = false;
          if (boss && L() === 2) { for (const p of plates) { if (p.hp <= 0) continue; const X = boss.x + Math.cos(p.a) * 100, Y = boss.y + Math.sin(p.a) * 100; if (Math.hypot(b.x - X, b.y - Y) < 28) { p.hp -= 1; used = true; burst(b.x, b.y, "#ffb020", 3, 100); if (p.hp <= 0) { burst(X, Y, "#ffb020", 30); score += 200; mk("worm", X, Y, 3, 17, 40, { vy: 110, a: X, b: 60 }); } break; } } }
          if (!used && boss && L() === 1) { for (const s of segs) if (Math.hypot(b.x - s.x, b.y - s.y) < s.r + 4) { boss.hp -= 1; boss.flash = 0.06; used = true; break; } }
          if (!used) for (const e of es) {
            if (e.boss && L() === 1) continue;
            if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + b.r) {
              used = true;
              if (e.boss && ((L() === 2 && plates.some((p) => p.hp > 0)) || (e.k === "b4" && !hubOpen()))) { burst(b.x, b.y, "#8aa4d0", 2, 80); break; }
              e.hp -= 1; e.flash = 0.06; break;
            }
          }
          if (used) b.y = -999;
        }
        pbs = pbs.filter((b) => b.y > -30 && b.x > -30 && b.x < W + 30);
        if (boss && boss.hp <= 0 && !bossDead) { bossDead = true; endT = clock + 3; score += 3000 * L() + lives * 300; shake = 0.8; beep(90, 0.8, "sawtooth", 0.07); bs = []; for (let i = 0; i < 6; i++) setTimeout(() => burst(boss ? boss.x + rnd(-60, 60) : W / 2, boss ? boss.y + rnd(-40, 40) : 200, "#ffd166", 40, 400), i * 260); es = es.filter((e) => e === boss || e.k === "never"); }
        if (boss && bossDead) { score += 0; }
        for (const e of es) { if (e.hp <= 0 && !(e.boss && bossDead && e.hp > -999)) { if (e.boss) { e.hp = -9999; } else killE(e); } }
        es = es.filter((e) => e.hp > -9999 && e.hp > (e.boss ? -1e9 : 0) && e.y < H + 60 && e.x > -80 && e.x < W + 80);
        if (bossDead && clock > endT) { es = []; mode = "clear"; if (score > best) { best = Math.round(score); bestSet(best); } beep(700, 0.4, "triangle"); }
        // enemy bullets
        for (const b of bs) { if (b.home) { const a = Math.atan2(py - b.y, px - b.x), sp = Math.hypot(b.vx, b.vy); const ca = Math.atan2(b.vy, b.vx); let d = a - ca; while (d > Math.PI) d -= 6.283; while (d < -Math.PI) d += 6.283; const na = ca + Math.max(-1.2 * dt, Math.min(1.2 * dt, d)); b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp; } b.x += b.vx * dt; b.y += b.vy * dt; if (Math.hypot(b.x - px, b.y - py) < b.r + 5) { b.y = 9999; hurt(); } }
        bs = bs.filter((b) => b.y < H + 30 && b.y > -40 && b.x > -30 && b.x < W + 30);
        for (const e of es) if (!(e.boss && (e.y < 100 || bossDead)) && Math.hypot(e.x - px, e.y - py) < e.r + 8) { if (!e.boss) e.hp = 0; hurt(); }
        // L3 beams / L5 sweep
        for (const bm of beams) { bm.t += dt; if (bm.t > 0 && bm.t < 0.5 && Math.abs(px - bm.x) < bm.w / 2 + 6) hurt(); }
        beams = beams.filter((bm) => bm.t < 0.55);
        if (sweep.t > -1) { sweep.t += dt; if (sweep.t > 1.1 && sweep.t < 1.6 && Math.abs(py - sweep.y) < 20) hurt(); if (sweep.t > 1.7) sweep = { y: 0, t: -1 }; }
        // pickups
        for (const p of pks) { p.y += 90 * dt; if (Math.hypot(p.x - px, p.y - py) < 28) { p.y = 9999; beep(880, 0.1, "triangle"); score += 25;
          if (p.k === "pow") power = Math.min(4, power + 1); else if (p.k === "shield") shield = 1; else if (p.k === "bomb") bombs = Math.min(5, bombs + 1); else { bits++; if (bits >= 8) { bits = 0; bombs = Math.min(5, bombs + 1); burst(px, py, "#38e8d0", 40); } } } }
        pks = pks.filter((p) => p.y < H + 30);
        score = Math.round(score);
      }
      for (const f of fx) { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.985; f.vy *= 0.985; f.l -= dt; } fx = fx.filter((f) => f.l > 0);

      // ---- draw ----
      ctx.setTransform(sc, 0, 0, sc, 0, 0); ctx.save();
      if (shake > 0) ctx.translate(rnd(-1, 1) * 10 * shake, rnd(-1, 1) * 10 * shake);
      const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#03040c"); bg.addColorStop(1, `color-mix(in srgb, ${lvl.col} 14%, #060a1c)`); try { ctx.fillStyle = bg; } catch { ctx.fillStyle = "#050818"; } ctx.fillRect(-20, -20, W + 40, H + 40);
      ctx.fillStyle = "rgba(10,14,40,1)"; ctx.globalAlpha = 0.0; ctx.fillRect(0, 0, 1, 1); ctx.globalAlpha = 1;
      ctx.font = "13px 'JetBrains Mono',monospace"; ctx.textAlign = "center";
      for (const k of cols) { k.y += k.v * dt; if (k.y > H + 20) { k.y = -20; k.ch = Math.random() < 0.5 ? "0" : "1"; } ctx.fillStyle = "rgba(56,232,208,.09)"; ctx.fillText(k.ch, k.x, k.y); }
      for (const s of stars) { s.y += s.s * dt * (mode === "play" ? 1 : 0.3); if (s.y > H) { s.y = 0; s.x = rnd(0, W); } ctx.fillStyle = `rgba(200,220,255,${0.25 + s.r * 0.2})`; ctx.fillRect(s.x, s.y, s.r, s.r * 2.2); }
      // beams telegraph
      for (const bm of beams) { if (bm.t < 0) { ctx.strokeStyle = `rgba(255,77,109,${0.3 + 0.4 * Math.abs(Math.sin(clock * 20))})`; ctx.lineWidth = 2; ctx.setLineDash([8, 8]); ctx.beginPath(); ctx.moveTo(bm.x, 0); ctx.lineTo(bm.x, H); ctx.stroke(); ctx.setLineDash([]); } else { ctx.fillStyle = "rgba(255,90,120,.85)"; ctx.shadowColor = "#ff4d6d"; ctx.shadowBlur = 30; ctx.fillRect(bm.x - bm.w / 2, 0, bm.w, H); ctx.shadowBlur = 0; ctx.fillStyle = "#fff"; ctx.fillRect(bm.x - 4, 0, 8, H); } }
      if (sweep.t > -1) { if (sweep.t < 1.1) { ctx.strokeStyle = `rgba(193,139,255,${0.3 + 0.4 * Math.abs(Math.sin(clock * 20))})`; ctx.lineWidth = 2; ctx.setLineDash([8, 8]); ctx.beginPath(); ctx.moveTo(0, sweep.y); ctx.lineTo(W, sweep.y); ctx.stroke(); ctx.setLineDash([]); } else if (sweep.t < 1.6) { ctx.fillStyle = "rgba(193,139,255,.85)"; ctx.shadowColor = "#b565ff"; ctx.shadowBlur = 30; ctx.fillRect(0, sweep.y - 16, W, 32); ctx.shadowBlur = 0; ctx.fillStyle = "#fff"; ctx.fillRect(0, sweep.y - 3, W, 6); } }
      // pickups
      for (const p of pks) { const col = p.k === "pow" ? "#ffd166" : p.k === "shield" ? "#4cc9f0" : p.k === "bomb" ? "#ff4d6d" : "#38e8d0"; ctx.save(); ctx.translate(p.x, p.y); ctx.shadowColor = col; ctx.shadowBlur = 14; ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.fillStyle = "rgba(5,8,24,.9)"; ctx.fillRect(-13, -13, 26, 26); ctx.strokeRect(-13, -13, 26, 26); ctx.shadowBlur = 0; ctx.fillStyle = col; ctx.font = "800 15px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.fillText(p.k === "bit" ? String(p.v) : p.k === "pow" ? "P" : p.k === "shield" ? "S" : "B", 0, 5); ctx.restore(); }
      // enemies
      const bodies = (e: E) => {
        const fl = e.flash > 0; ctx.save(); ctx.translate(e.x, e.y); ctx.shadowBlur = 14;
        const col = e.k === "worm" ? "#ff5fa2" : e.k === "drone" ? "#38e8d0" : e.k === "eye" ? "#ffd166" : e.k === "mine" ? "#ffb020" : e.k === "trojan" ? "#c18bff" : e.k === "dasher" ? "#ff4d6d" : "#9bff7a"; ctx.shadowColor = col; ctx.strokeStyle = fl ? "#fff" : col; ctx.fillStyle = fl ? "rgba(255,255,255,.6)" : "rgba(8,10,28,.92)"; ctx.lineWidth = 2.6;
        if (e.k === "worm") { ctx.beginPath(); ctx.arc(0, 0, e.r, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(-6, -3, 3, 0, 7); ctx.arc(6, -3, 3, 0, 7); ctx.fill(); }
        else if (e.k === "drone" || e.k === "dasher") { ctx.rotate(e.k === "dasher" && e.c === 1 ? Math.atan2(e.vy, e.vx) - Math.PI / 2 : 0); ctx.beginPath(); ctx.moveTo(0, e.r); ctx.lineTo(e.r, -e.r * 0.8); ctx.lineTo(0, -e.r * 0.3); ctx.lineTo(-e.r, -e.r * 0.8); ctx.closePath(); ctx.fill(); ctx.stroke(); }
        else if (e.k === "eye") { ctx.beginPath(); ctx.ellipse(0, 0, e.r + 6, e.r - 4, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = col; const a = aim(e.x, e.y); ctx.beginPath(); ctx.arc(Math.cos(a) * 6, Math.sin(a) * 4, 7, 0, 7); ctx.fill(); }
        else if (e.k === "mine") { ctx.beginPath(); for (let i = 0; i < 16; i++) { const rr = i % 2 ? e.r - 5 : e.r + 3, a = (i * Math.PI) / 8 + e.t; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.fill(); }
        else if (e.k === "trojan") { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = (Math.PI / 3) * i; ctx.lineTo(Math.cos(a) * e.r, Math.sin(a) * e.r); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = col; ctx.font = "800 20px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.fillText("T", 0, 7); }
        else if (e.k === "bot") { ctx.beginPath(); ctx.arc(0, 0, e.r, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = col; ctx.fillRect(-6, -2, 12, 4); }
        ctx.restore();
        if (!e.boss && e.max > 6 && e.hp < e.max) { ctx.fillStyle = "rgba(255,255,255,.2)"; ctx.fillRect(e.x - 22, e.y - e.r - 12, 44, 4); ctx.fillStyle = col; ctx.fillRect(e.x - 22, e.y - e.r - 12, 44 * Math.max(0, e.hp / e.max), 4); }
      };
      for (const e of es) if (!e.boss) bodies(e);
      // boss draw
      if (boss && boss.hp > -9999) {
        const e = boss, col = lvl.col, fl = e.flash > 0; ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 24; ctx.lineWidth = 3.4; ctx.strokeStyle = fl ? "#fff" : col; ctx.fillStyle = fl ? "rgba(255,255,255,.55)" : "rgba(8,10,28,.95)";
        const l = L();
        if (l === 1) { const segs: { x: number; y: number; r: number }[] = []; for (let i = 13; i >= 0; i--) { const p = i === 0 ? { x: e.x, y: e.y } : trail[i * 12] ?? { x: e.x, y: e.y }; segs.push({ x: p.x, y: p.y, r: i === 0 ? 30 : 24 - i * 0.7 }); } segs.forEach((s, i) => { ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill(); ctx.stroke(); if (i === segs.length - 1) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(s.x - 10, s.y - 6, 5, 0, 7); ctx.arc(s.x + 10, s.y - 6, 5, 0, 7); ctx.fill(); ctx.fillRect(s.x - 12, s.y + 8, 24, 5); } ctx.fillStyle = fl ? "rgba(255,255,255,.55)" : "rgba(8,10,28,.95)"; }); }
        if (l === 2) { ctx.translate(e.x, e.y); ctx.beginPath(); ctx.rect(-46, -34, 92, 68); ctx.fill(); ctx.stroke(); ctx.fillStyle = col; ctx.font = "800 28px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.fillText("TROJAN", 0, 8); ctx.fillRect(-26, 34, 14, 20); ctx.fillRect(12, 34, 14, 20); ctx.translate(-e.x, -e.y); plates.forEach((p) => { if (p.hp <= 0) return; ctx.save(); ctx.translate(e.x + Math.cos(p.a) * 100, e.y + Math.sin(p.a) * 100); ctx.rotate(p.a + Math.PI / 2); ctx.fillStyle = "rgba(255,176,32,.25)"; ctx.fillRect(-28, -10, 56, 20); ctx.strokeRect(-28, -10, 56, 20); ctx.restore(); }); }
        if (l === 3) { ctx.translate(e.x, e.y); ctx.beginPath(); ctx.arc(0, -30, 34, Math.PI, 0); ctx.lineWidth = 12; ctx.stroke(); ctx.lineWidth = 3.4; ctx.beginPath(); ctx.rect(-50, -30, 100, 80); ctx.fill(); ctx.stroke(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 4, 11, 0, 7); ctx.fill(); ctx.fillRect(-4, 8, 8, 22); ctx.translate(-e.x, -e.y); }
        if (l === 4) { ctx.translate(e.x, e.y); const open = hubOpen(); ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = (Math.PI / 4) * i + e.a; ctx.lineTo(Math.cos(a) * 46, Math.sin(a) * 46); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = open ? "#ff4d6d" : col; ctx.beginPath(); ctx.arc(0, 0, 16, 0, 7); ctx.fill(); if (!open) { ctx.strokeStyle = "rgba(76,201,240,.7)"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 58, 0, 7); ctx.stroke(); } ctx.translate(-e.x, -e.y); }
        if (l === 5) { ctx.translate(e.x, e.y); const ph = e.hp / e.max > 0.66 ? 1 : e.hp / e.max > 0.33 ? 2 : 3; const pc = ph === 1 ? "#b565ff" : ph === 2 ? "#ff9ac8" : "#ffd166"; ctx.strokeStyle = fl ? "#fff" : pc; ctx.shadowColor = pc; for (let k = 0; k < 3; k++) { ctx.save(); ctx.rotate(e.a * (k % 2 ? -1 : 1) + k); ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = (Math.PI / 3) * i; ctx.lineTo(Math.cos(a) * (60 - k * 14), Math.sin(a) * (60 - k * 14)); } ctx.closePath(); ctx.stroke(); ctx.restore(); } ctx.fillStyle = pc; ctx.beginPath(); ctx.arc(0, 0, 16, 0, 7); ctx.fill(); ctx.fillStyle = "#050818"; ctx.beginPath(); ctx.arc(Math.cos(aim(e.x, e.y)) * 5, Math.sin(aim(e.x, e.y)) * 5, 6, 0, 7); ctx.fill(); ctx.translate(-e.x, -e.y); }
        ctx.restore();
        for (const q of es) if (q.k === "bot") bodies(q);
      }
      // enemy bullets
      for (const b of bs) { ctx.save(); ctx.shadowColor = b.col; ctx.shadowBlur = 10; ctx.fillStyle = b.col; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.4, 0, 7); ctx.fill(); ctx.restore(); }
      // player bullets
      ctx.fillStyle = "#7ff3ea"; ctx.shadowColor = "#38e8d0"; ctx.shadowBlur = 10; for (const b of pbs) ctx.fillRect(b.x - 2, b.y - 9, 4, 16); ctx.shadowBlur = 0;
      // player
      if (mode === "play" || mode === "clear") { if (!(inv > 0 && Math.floor(clock * 14) % 2 === 0 && mode === "play")) {
        ctx.save(); ctx.translate(px, py); ctx.shadowColor = "#38e8d0"; ctx.shadowBlur = 18; ctx.fillStyle = "#0c1d3d"; ctx.strokeStyle = "#38e8d0"; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(8, -8); ctx.lineTo(30, 14); ctx.lineTo(30, 22); ctx.lineTo(10, 14); ctx.lineTo(7, 24); ctx.lineTo(-7, 24); ctx.lineTo(-10, 14); ctx.lineTo(-30, 22); ctx.lineTo(-30, 14); ctx.lineTo(-8, -8); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
        ctx.fillStyle = "#7ff3ea"; ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(4, -4); ctx.lineTo(-4, -4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = `rgba(255,${150 + Math.sin(clock * 40) * 60},60,.9)`; ctx.beginPath(); ctx.moveTo(-5, 24); ctx.lineTo(0, 40 + Math.sin(clock * 50) * 6); ctx.lineTo(5, 24); ctx.closePath(); ctx.fill();
        if (shield > 0) { ctx.strokeStyle = "rgba(76,201,240,.8)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 40, 0, 7); ctx.stroke(); }
        ctx.restore(); } }
      for (const f of fx) { ctx.globalAlpha = Math.max(0, Math.min(1, f.l * 1.6)); ctx.fillStyle = f.c; ctx.fillRect(f.x, f.y, f.s, f.s); } ctx.globalAlpha = 1;
      ctx.restore();
      if (clock - flashRed < 0.25) { ctx.fillStyle = `rgba(255,40,70,${0.35 * (1 - (clock - flashRed) / 0.25)})`; ctx.fillRect(0, 0, W, H); }
      // HUD
      if (mode === "play" || mode === "clear") {
        ctx.textAlign = "left"; ctx.font = "800 20px 'JetBrains Mono',monospace"; ctx.fillStyle = "#fff"; ctx.fillText(String(score).padStart(7, "0"), 14, 30);
        ctx.font = "700 11px 'JetBrains Mono',monospace"; ctx.fillStyle = lvl.col; ctx.fillText(`LEVEL ${level + 1}/5 · ${lvl.name}`, 14, 48);
        for (let i = 0; i < lives; i++) { ctx.fillStyle = "#38e8d0"; ctx.beginPath(); ctx.moveTo(W - 24 - i * 24, 16); ctx.lineTo(W - 16 - i * 24, 34); ctx.lineTo(W - 32 - i * 24, 34); ctx.closePath(); ctx.fill(); }
        ctx.textAlign = "right"; ctx.fillStyle = "#ff9a8a"; ctx.fillText(`BOMBS ${"●".repeat(bombs)}`, W - 14, 52);
        ctx.textAlign = "left"; ctx.fillStyle = "rgba(233,241,255,.55)"; ctx.fillText("BYTE", 14, H - 14); for (let i = 0; i < 8; i++) { ctx.fillStyle = i < bits ? "#38e8d0" : "rgba(255,255,255,.14)"; ctx.fillRect(52 + i * 14, H - 24, 10, 12); }
        ctx.fillStyle = "rgba(233,241,255,.55)"; ctx.textAlign = "right"; ctx.fillText(`POWER ${"▲".repeat(power)}`, W - 14, H - 14);
        if (boss && !bossDead) { const fr = Math.max(0, boss.hp / boss.max); ctx.fillStyle = "rgba(255,255,255,.15)"; ctx.fillRect(110, 62, W - 220, 9); ctx.fillStyle = lvl.col; ctx.shadowColor = lvl.col; ctx.shadowBlur = 10; ctx.fillRect(110, 62, (W - 220) * fr, 9); ctx.shadowBlur = 0; ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.font = "800 12px 'JetBrains Mono',monospace"; ctx.fillText(lvl.boss, W / 2, 86); }
        if (clock < warnT) { ctx.textAlign = "center"; ctx.fillStyle = `rgba(255,60,80,${0.5 + 0.5 * Math.sin(clock * 14)})`; ctx.font = "800 54px 'JetBrains Mono',monospace"; ctx.fillText("WARNING", W / 2, H / 2 - 20); ctx.font = "700 20px 'JetBrains Mono',monospace"; ctx.fillStyle = "#fff"; ctx.fillText(lvl.boss, W / 2, H / 2 + 16); }
        else if (lt < 2.2 && mode === "play") { ctx.textAlign = "center"; ctx.fillStyle = `rgba(255,255,255,${Math.min(1, 2.2 - lt)})`; ctx.font = "800 34px 'JetBrains Mono',monospace"; ctx.fillText(`LEVEL ${level + 1}`, W / 2, H / 2 - 20); ctx.font = "700 16px 'JetBrains Mono',monospace"; ctx.fillStyle = lvl.col; ctx.fillText(lvl.name, W / 2, H / 2 + 12); }
      }
      if (performance.now() - hudT > 160) { hudT = performance.now(); setH({ mode, score: Math.round(score), lives, bombs, level: level + 1, best: Math.max(best, Math.round(score)), time: Math.round(runTime), bits }); }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", rs); removeEventListener("keydown", key); removeEventListener("keyup", key); c.removeEventListener("pointermove", ptr); c.removeEventListener("pointerdown", ptr); io.disconnect(); try { ac?.close(); } catch { /* ignore */ } };
  }, []);

  const L = LEVELS[Math.min(4, h.level - 1)]!;
  return (
    <Frame eyebrow="Arcade" title="Bit Fighter: clean the network of viruses" note="A browser game. Five levels, a different boss on each, and the wave patterns are random every run.">
      <div className="bb">
        <div className="bb-bar">
          <span><small>SCORE</small><b>{h.score.toLocaleString()}</b></span>
          <span><small>BEST</small><b>{h.best.toLocaleString()}</b></span>
          <span><small>LEVEL</small><b>{h.level} / 5</b></span>
          <span><small>LIVES</small><b>{"▲".repeat(Math.max(0, h.lives))}</b></span>
          <button className="bb-mini" onClick={() => api.current.bomb()} disabled={h.mode !== "play"}>Bomb ({h.bombs})</button>
          <button className="bb-mini" style={{ marginLeft: 0 }} onClick={() => setMute(!mute)} aria-pressed={mute}>{mute ? "Sound off" : "Sound on"}</button>
        </div>
        <div className="bb-stage bf-stage">
          <canvas ref={cv} aria-label="Bit Fighter game" />
          {h.mode !== "play" && (
            <div className={`bb-ov ${h.mode === "over" ? "bad" : ""}`}>
              {h.mode === "menu" && <><b>BIT FIGHTER</b><span>Pilot the patch-jet through <b style={{ color: "#7ff3ea" }}>5 levels</b> of viruses. Each level ends with a different boss. Your ship fires automatically: just move.<br />Collect <b style={{ color: "#ffd166" }}>P</b> to power up, <b style={{ color: "#4cc9f0" }}>S</b> for a shield, <b style={{ color: "#ff4d6d" }}>B</b> for a bomb, and eight 0/1 bits fill the BYTE meter for a free bomb.</span>
                <div className="bf-diff">{(["easy", "normal", "hard"] as Diff[]).map((d) => <button key={d} className={"bb-mini" + (diff === d ? " on" : "")} aria-pressed={diff === d} onClick={() => setDiff(d)}>{d}</button>)}</div>
                <button className="lb-btn" onClick={() => api.current.start(diff)}>Launch</button><small>Mouse or touch: drag to fly · Keys: arrows/WASD · Space: bomb</small></>}
              {h.mode === "clear" && <><b>LEVEL {h.level} CLEAR</b><span>{L.boss} destroyed. Score {h.score.toLocaleString()}.</span><button className="lb-btn" onClick={() => api.current.next()}>{h.level >= 5 ? "Finish" : `Start level ${h.level + 1}`}</button></>}
              {h.mode === "over" && <><b>SHOT DOWN</b><span>Reached level {h.level} · score {h.score.toLocaleString()}{h.score >= h.best && h.score > 0 ? " · new best" : ""}</span><button className="lb-btn" onClick={() => api.current.start(diff)}>Try again</button></>}
              {h.mode === "win" && <><b>NETWORK CLEAN</b><span>All five bosses destroyed in {Math.floor(h.time / 60)}:{String(h.time % 60).padStart(2, "0")}. Final score {h.score.toLocaleString()}.</span><button className="lb-btn" onClick={() => api.current.start(diff)}>Play again</button></>}
            </div>
          )}
        </div>
      </div>
    </Frame>
  );
}
