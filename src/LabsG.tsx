import { bfa } from "./bfsound";
import { useEffect, useRef, useState } from "react";
import { Frame } from "./LabFrame";

/* BIT FIGHTER: a vertical shooter. You fly a patch-jet against computer viruses across 8 levels, then an endless mode, each ending
   in a different boss. Wave patterns are random every run. Runs entirely in the browser. */

let W = 960, H = 720;
const fit = (c: HTMLCanvasElement) => { const dpr = Math.min(1.5, devicePixelRatio || 1); const r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, (r.width * H) / W * dpr); return c.width / W; };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const rint = (a: number, b: number) => Math.floor(rnd(a, b + 1));
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;
const LEVELS = [
  { name: "WORM OUTBREAK", boss: "MEGA WORM", col: "#ff5fa2", dur: 38 },
  { name: "TROJAN HORSE", boss: "TROJAN HORSE", col: "#ffb020", dur: 42 },
  { name: "RANSOM ZONE", boss: "RANSOMWARE", col: "#ff4d6d", dur: 46 },
  { name: "BOTNET CITY", boss: "BOTNET QUEEN", col: "#7bf15a", dur: 48 },
  { name: "ROOTKIT CORE", boss: "APT-ZERO", col: "#b565ff", dur: 52 },
  { name: "PHISHING TIDE", boss: "PHISH KING", col: "#4cc9f0", dur: 54 },
  { name: "DATA CENTER", boss: "LOGIC BOMB", col: "#ffe14d", dur: 56 },
  { name: "THE DARKNET", boss: "NEXUS OVERLORD", col: "#ff3df2", dur: 60 },
];
/* NET-CALC: the last 4 bits you collect pick your weapon */
const WPC: Record<string, string> = { NULL: "#38e8d0", BROADCAST: "#ffd166", PULSE: "#4cc9f0", MASK: "#ff6b8a", GATEWAY: "#7bf15a", ROUTER: "#c18bff" };
const wpnFor = (s: string) => s === "0000" ? "NULL" : s === "1111" ? "BROADCAST" : s === "1010" || s === "0101" ? "PULSE" : s === "1100" || s === "0011" ? "MASK" : s === "1000" || s === "0100" || s === "0010" || s === "0001" ? "GATEWAY" : "ROUTER";
const COMBOS = [
  { n: "NULL", p: "0000", d: "Standard shot" },
  { n: "BROADCAST", p: "1111", d: "Wide fan of bullets" },
  { n: "PULSE", p: "1010 or 0101", d: "Rapid alternating stream" },
  { n: "MASK", p: "1100 or 0011", d: "Piercing beam" },
  { n: "GATEWAY", p: "a single 1", d: "Homing darts" },
  { n: "ROUTER", p: "three 1s, 0110, 1001", d: "Ricochet shots" },
];
type Diff = "easy" | "normal" | "hard";
const DIFF: Record<Diff, { hp: number; bs: number; fr: number; lives: number; bombs: number }> = { easy: { hp: 0.75, bs: 0.8, fr: 0.75, lives: 4, bombs: 3 }, normal: { hp: 1, bs: 1, fr: 1, lives: 3, bombs: 2 }, hard: { hp: 1.3, bs: 1.2, fr: 1.35, lives: 2, bombs: 1 } };

type E = { id: number; k: string; x: number; y: number; vx: number; vy: number; hp: number; max: number; r: number; t: number; f: number; a: number; b: number; c: number; pts: number; flash: number; boss?: boolean };
type B = { x: number; y: number; vx: number; vy: number; r: number; col: string; home?: boolean };
type PB = { x: number; y: number; vx: number; vy: number; r: number; c?: string; w?: number; h?: number; pr?: number; ids?: number[]; hm?: boolean; bn?: number; dm?: number };
type Pk = { x: number; y: number; k: "pow" | "bomb" | "shield" | "bit"; v: number; tr?: number };
type Fx = { x: number; y: number; vx: number; vy: number; l: number; c: string; s: number };
type Mode = "menu" | "play" | "clear" | "over" | "win";
type Hud = { mode: Mode; score: number; lives: number; bombs: number; level: number; best: number; time: number; bits: number; wpn: string; paused: boolean };
const bestGet = (d: Diff = "normal") => { try { const v = localStorage.getItem("nexus-bitfighter-best-" + d); if (v !== null) return Number(v) || 0; return d === "normal" ? Number(localStorage.getItem("nexus-bitfighter-best") || 0) : 0; } catch { return 0; } };
const bestSet = (n: number, d: Diff) => { try { localStorage.setItem("nexus-bitfighter-best-" + d, String(n)); } catch { /* ignore */ } };
const BADGES = [
  { id: "mask", n: "First valid mask", d: "Finish a byte that is a valid subnet mask (ones, then zeros)" },
  { id: "gate", n: "Gate keeper", d: "Clear a subnet gate by building the mask it asks for" },
  { id: "slash30", n: "Tiny subnet", d: "Build the /30 mask 11111100" },
  { id: "allw", n: "Full toolkit", d: "Fire all six weapons in a single run" },
  { id: "l1", n: "Worm squasher", d: "Beat level 1" },
  { id: "nobomb3", n: "Bomb-free", d: "Beat level 3 without using a bomb" },
  { id: "untouched", n: "Untouchable", d: "Beat any level without being hit" },
  { id: "clean", n: "Network clean", d: "Beat all 8 levels" },
  { id: "endless", n: "Endless runner", d: "Clear 3 endless stages" },
];
const badgeGet = (): string[] => { try { const v = JSON.parse(localStorage.getItem("nexus-bitfighter-badges") || "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; } };
const TRAINS = ["1100", "0011", "1111", "1010", "1000", "0000", "1110", "0110", "0101", "0001"];

export function BitFighter() {
  const cv = useRef<HTMLCanvasElement>(null);
  const api = useRef({ start: (_d: Diff) => {}, next: () => {}, endless: () => {}, bomb: () => {}, pause: () => {} });
  const muteRef = useRef(false);
  const [mute, setMute] = useState(false); muteRef.current = mute;
  const [diff, setDiff] = useState<Diff>("normal");
  const [h, setH] = useState<Hud>({ mode: "menu", score: 0, lives: 3, bombs: 2, level: 1, best: bestGet(), time: 0, bits: 0, wpn: "NULL", paused: false });
  const [badges, setBadges] = useState<string[]>(badgeGet());
  const [bests, setBests] = useState<Record<Diff, number>>({ easy: bestGet("easy"), normal: bestGet("normal"), hard: bestGet("hard") });
  const musicRef = useRef(true);
  const [music, setMusic] = useState(true); musicRef.current = music;

  useEffect(() => {
    const c = cv.current!; const ctx = c.getContext("2d")!; let sc = 1;
    const portraitMQ = matchMedia("(max-width: 700px) and (orientation: portrait)"); let dimsChanged: () => void = () => {}; let playing = false;
    const setDims = () => { const pt = portraitMQ.matches, nw = pt ? 540 : 960, nh = pt ? 800 : 720; if (nw !== W || nh !== H) { W = nw; H = nh; dimsChanged(); } c.style.aspectRatio = W + " / " + H; sc = fit(c); };
    setDims();
    const rs = () => { if (!playing) setDims(); else sc = fit(c); }; addEventListener("resize", rs);
    let vis = true; let paused = false; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; if (!vis && playing) paused = true; }, { threshold: 0.15 }); io.observe(c);
    let ac: AudioContext | null = null;
    const beep = (f: number, d: number, type: OscillatorType = "square", v = 0.035) => { if (muteRef.current || !ac) return; try { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.value = v; g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + d); o.connect(g); g.connect(bfa.out() ?? ac.destination); o.start(); o.stop(ac.currentTime + d); } catch { /* ignore */ } };
    const tone = (f0: number, f1: number, d: number, type: OscillatorType, v: number) => { if (muteRef.current || !ac) return; try { const t0 = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + d); g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d); o.connect(g); g.connect(bfa.out() ?? ac.destination); o.start(); o.stop(t0 + d); } catch { /* ignore */ } };
    const SFX: Record<string, [number, number, number, OscillatorType, number]> = { NULL: [620, 400, 0.05, "square", 0.01], BROADCAST: [320, 130, 0.12, "sawtooth", 0.013], PULSE: [1150, 850, 0.035, "square", 0.006], MASK: [200, 560, 0.12, "sawtooth", 0.011], GATEWAY: [520, 920, 0.08, "triangle", 0.013], ROUTER: [440, 260, 0.07, "square", 0.009] };

    let mode: Mode = "menu"; let D = DIFF.normal;
    let es: E[] = [], bs: B[] = [], pbs: PB[] = [], pks: Pk[] = [], fx: Fx[] = [];
    let px = W / 2, py = H - 120, tx = px, ty = py, lives = 3, bombs = 2, power = 1, shield = 0, inv = 0, score = 0, bits = 0, level = 0, lt = 0, clock = 0, runTime = 0, fireT = 0, spawnT = 1, id = 0, bossSpawned = false, bossDead = false, endT = 0, warnT = 0, shake = 0, hudT = 0, best = bestGet(), raf = 0, last = performance.now(), flashRed = 0;
    let boss: E | null = null; let trail: { x: number; y: number }[] = []; let plates: { a: number; hp: number }[] = []; let beams: { x: number; t: number; w: number }[] = []; let sweep = { y: 0, t: -1 };
    let reg: number[] = [], hist: number[] = [], drones = 0, buffT = 0, lastW = "NULL", alt = false; let toast: { text: string; sub: string; until: number; c: string } | null = null;
    let curD: Diff = "normal", trainT = 6, trainId = 0, gate: { n: number; t: number; max: number; again: number } | null = null, gateDone = false, gateAt = 20, lvBombs = 0, lvHits = 0, shotN = 0, musT = 0, musStep = 0;
    let mz: { x: number; y: number; l: number; c: string }[] = []; let btoast: { text: string; until: number } | null = null; const usedW = new Set<string>();
    const unlock = (id: string) => { const have = badgeGet(); if (have.includes(id)) return; have.push(id); try { localStorage.setItem("nexus-bitfighter-badges", JSON.stringify(have)); } catch { /* ignore */ } setBadges(have.slice()); const b = BADGES.find((q) => q.id === id); if (b) btoast = { text: "BADGE: " + b.n, until: clock + 3.2 }; tone(780, 1560, 0.25, "triangle", 0.03); };
    const saveBest = () => { if (score > best) { best = Math.round(score); bestSet(best, curD); setBests((q) => ({ ...q, [curD]: best })); } };
    const patt = () => hist.join("").padStart(4, "0").slice(-4);
    const keys = new Set<string>(); const stars = Array.from({ length: 70 }, () => ({ x: rnd(0, W), y: rnd(0, H), s: rnd(20, 120), r: rnd(0.6, 2) }));
    const cols = Array.from({ length: Math.ceil(W / 29) + 1 }, (_, i) => ({ x: 14 + i * 29, y: rnd(0, H), v: rnd(25, 70), ch: Math.random() < 0.5 ? "0" : "1" }));
    dimsChanged = () => { stars.splice(0, stars.length, ...Array.from({ length: 70 }, () => ({ x: rnd(0, W), y: rnd(0, H), s: rnd(20, 120), r: rnd(0.6, 2) }))); cols.splice(0, cols.length, ...Array.from({ length: Math.ceil(W / 29) + 1 }, (_, i) => ({ x: 14 + i * 29, y: rnd(0, H), v: rnd(25, 70), ch: Math.random() < 0.5 ? "0" : "1" }))); px = W / 2; py = H - 120; tx = px; ty = py; };
    dimsChanged();

    const burst = (x: number, y: number, col: string, n: number, sp = 240) => { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), v = rnd(30, sp); fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: rnd(0.4, 1), c: col, s: rnd(1.5, 3.5) }); } };
    const mk = (k: string, x: number, y: number, hp: number, r: number, pts: number, o: Partial<E> = {}): E => { const e: E = { id: ++id, k, x, y, vx: 0, vy: 0, hp: hp * D.hp * Math.min(4, 1 + 0.3 * dif()), max: hp * D.hp * Math.min(4, 1 + 0.3 * dif()), r, t: 0, f: rnd(0.6, 2), a: 0, b: 0, c: 0, pts, flash: 0, ...o }; es.push(e); return e; };
    const shoot = (x: number, y: number, ang: number, sp: number, col = "#ff6b8a", r = 6, home = false) => { const v = sp * D.bs * Math.min(1.45, 1 + 0.045 * dif()); bs.push({ x, y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, r, col, home }); };
    const aim = (x: number, y: number) => Math.atan2(py - y, px - x);
    const fan = (x: number, y: number, n: number, spread: number, sp: number, base = Math.PI / 2, col = "#ff6b8a") => { for (let i = 0; i < n; i++) shoot(x, y, base + (n === 1 ? 0 : (i / (n - 1) - 0.5) * spread), sp, col); };

    /* ---- waves ---- */
    const lc = () => (level < 8 ? level : (level - 8) % 8);
    const dif = () => Math.max(0, level - 7);
    const frm = () => D.fr * (1 + 0.07 * dif());
    const L = () => lc() + 1;
    const wave = () => {
      const l = L(); const pool: (() => void)[] = [];
      const worms = () => { const n = rint(4, 6) + (l > 3 ? 1 : 0) + (l > 6 ? 1 : 0), x0 = rnd(90, W - 90 - n * 40), amp = rnd(40, 90); for (let i = 0; i < n; i++) mk("worm", x0 + i * 40, -30 - i * 38, 3, 17, 50, { vy: 95 + l * 10, a: x0 + i * 40, b: amp }); };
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
      if (l >= 6) pool.push(vee, mines, dash, eyes);
      pick(pool)(); if (l >= 4 && Math.random() < 0.4) pick(pool)();
      if (l >= 6 && Math.random() < 0.45) pick(pool)();
      for (let k = 0; k < Math.floor(dif() / 3); k++) pick(pool)();
      if (Math.random() < Math.min(0.6, dif() * 0.07)) pick(pool)();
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
      if (l === 6) boss = mk("b6", W / 2, -170, 230, 56, 14000, { boss: true, vy: 70 });
      if (l === 7) boss = mk("b7", W / 2, -170, 270, 58, 16000, { boss: true, vy: 70 });
      if (l === 8) boss = mk("b8", W / 2, -190, 420, 64, 20000, { boss: true, vy: 70 });
    };
    const hubOpen = () => es.every((e) => e.k !== "bot");
    const bossUpdate = (e: E, dt: number) => {
      const l = L(); const ready = e.y >= 150 || e.t > 3; if (!ready) { e.y += e.vy * dt; return; }
      const frac = e.hp / e.max; e.t += dt; e.f -= dt; if (dif() > 0) e.f -= dt * Math.min(0.9, 0.1 * dif());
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
      if (l === 6) {
        e.x = W / 2 + Math.sin(e.t * 0.7) * (W / 2 - 110); e.y = 150 + Math.sin(e.t * 1.3) * 35;
        if (e.f <= 0) { e.f = frac < 0.5 ? 0.8 : 1.2; fan(e.x, e.y + 30, frac < 0.5 ? 7 : 5, 1.2, 260, aim(e.x, e.y), "#4cc9f0"); }
        e.c -= dt; if (e.c <= 0) { e.c = frac < 0.5 ? 3.2 : 4.6; shoot(e.x - 40, e.y + 20, aim(e.x - 40, e.y + 20), 170, "#ffd166", 10, true); shoot(e.x + 40, e.y + 20, aim(e.x + 40, e.y + 20), 170, "#ffd166", 10, true); if (frac < 0.5) for (let i = 0; i < 5; i++) mk("drone", e.x + (i - 2) * 50, e.y + 40, 2, 15, 40, { vy: 150 }); }
      }
      if (l === 7) {
        e.x = W / 2 + Math.sin(e.t * 0.45) * 150; e.y = 160 + Math.sin(e.t * 0.9) * 25; e.a += dt * (frac < 0.5 ? 1.6 : 1.0);
        e.c -= dt;
        if (e.c <= 0) { e.c = frac < 0.5 ? 2.4 : 3.4; const n = 24, g = (((Math.round(aim(e.x, e.y) / ((Math.PI * 2) / n)) - 1) % n) + n) % n; for (let i = 0; i < n; i++) { if ((i - g + n) % n < 3) continue; shoot(e.x, e.y, (i * Math.PI * 2) / n, 200, "#ffe14d", 7); } }
        if (e.f <= 0) { e.f = frac < 0.5 ? 1.0 : 1.5; fan(e.x, e.y, 3, 0.4, 290, aim(e.x, e.y)); }
        if (frac < 0.5) { e.b -= dt; if (e.b <= 0) { e.b = 5; beams.push({ x: px, t: -1.2, w: 40 }); beams.push({ x: rnd(50, W - 50), t: -1.4, w: 40 }); } }
      }
      if (l === 8) {
        const ph = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
        e.x = W / 2 + Math.sin(e.t * 0.4) * (W / 2 - 120); e.y = 155 + Math.sin(e.t * 0.8) * 40; e.a += dt * (ph === 3 ? 1.9 : 1.2);
        const rate = ph === 1 ? 8 : ph === 2 ? 6 : 11, arms = ph === 3 ? 4 : 2;
        if (Math.floor(e.t * rate) !== Math.floor((e.t - dt) * rate)) { for (let k = 0; k < arms; k++) shoot(e.x, e.y, e.a + (k * Math.PI * 2) / arms, 215, "#ff3df2", 6); }
        if (e.f <= 0) { e.f = ph === 1 ? 1.8 : 1.3; fan(e.x, e.y + 30, ph === 1 ? 5 : 7, 1.3, 270, aim(e.x, e.y), "#ffd166"); }
        if (ph >= 2) { e.c -= dt; if (e.c <= 0) { e.c = ph === 2 ? 4.2 : 3.2; if (sweep.t < 0) sweep = { y: rnd(260, H - 160), t: -0.001 }; beams.push({ x: px, t: -1.2, w: 40 }); } }
        if (ph === 3 && Math.random() < dt * 0.35 && es.filter((q) => q.k === "drone").length < 4) mk("drone", rnd(60, W - 60), -20, 2, 15, 30, { vy: 160 });
      }
    };

    /* ---- control ---- */
    const reset = (d: Diff) => { D = DIFF[d]; curD = d; best = bestGet(d); paused = false; usedW.clear(); mz = []; btoast = null; shotN = 0; musStep = 0; musT = 0; es = []; bs = []; pbs = []; pks = []; fx = []; plates = []; beams = []; trail = []; boss = null; sweep = { y: 0, t: -1 }; px = W / 2; py = H - 120; tx = px; ty = py; lives = D.lives; bombs = D.bombs; power = 1; shield = 0; reg = []; hist = []; drones = 0; buffT = 0; lastW = "NULL"; toast = null; inv = 1.5; score = 0; bits = 0; level = 0; runTime = 0; startLevel(); mode = "play"; };
    const startLevel = () => { lt = 0; spawnT = 1.2; bossSpawned = false; bossDead = false; boss = null; es = es.filter(() => false); bs = []; beams = []; plates = []; trail = []; sweep = { y: 0, t: -1 }; inv = 1.5; trainT = 5; gate = null; gateDone = false; gateAt = LEVELS[lc()]!.dur * 0.42; lvBombs = 0; lvHits = 0; };
    api.current.start = (d) => { bfa.unlock(); if (!ac) { try { ac = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)(); } catch { ac = null; } } setDims(); reset(d); playing = true; bfa.set(muteRef.current, musicRef.current); bfa.restart(); beep(500, 0.15, "triangle"); };
    api.current.endless = () => { level = 8; lives = Math.max(lives, 3); bombs = Math.max(bombs, 2); playing = true; startLevel(); mode = "play"; bfa.restart(); beep(600, 0.15, "triangle"); };
    api.current.next = () => { if (level === 7) { mode = "win"; playing = false; bfa.win(); unlock("clean"); saveBest(); return; } level++; startLevel(); mode = "play"; beep(600, 0.15, "triangle"); };
    const useBomb = () => { if (mode !== "play" || paused || bombs <= 0) return; bombs--; lvBombs++; bs = []; shake = 0.6; beep(120, 0.5, "sawtooth", 0.06); burst(px, py, "#ffd166", 80, 500); for (const e of es) { e.hp -= e.boss ? 12 : 12; e.flash = 0.15; } inv = Math.max(inv, 1.2); };
    api.current.bomb = useBomb; api.current.pause = () => { if (mode === "play") paused = !paused; };
    const hurt = () => {
      if (inv > 0 || mode !== "play") return; lvHits++;
      if (shield > 0) { shield--; inv = 1; burst(px, py, "#4cc9f0", 30); beep(300, 0.2, "triangle"); return; }
      lives--; inv = 2.4; power = Math.max(1, power - 1); shake = 0.5; flashRed = clock; burst(px, py, "#ff4d6d", 50, 320); beep(110, 0.45, "sawtooth", 0.06); bs = bs.filter((b) => Math.hypot(b.x - px, b.y - py) > 140);
      if (lives <= 0) { mode = "over"; playing = false; bfa.over(); saveBest(); }
    };
    const spawnTrain = (pat: string, x: number) => { const g = ++trainId; for (let i = 0; i < pat.length; i++) pks.push({ x, y: -24 - i * 58, k: "bit", v: Number(pat[i]), tr: g }); };
    const gateNeed = () => { if (!gate) return ""; const tgt = "1".repeat(gate.n) + "0".repeat(8 - gate.n); let s8 = reg.join(""); if (!tgt.startsWith(s8)) { reg = []; bits = 0; s8 = ""; } return tgt.slice(s8.length); };
    const startGate = () => { const n = [2, 3, 4, 5, 6, 4, 5, 6][lc()]!; gate = { n, t: 34, max: 34, again: 11 }; reg = []; bits = 0; spawnTrain("1".repeat(n) + "0".repeat(8 - n), rnd(150, W - 150)); toast = { text: `SUBNET GATE /${24 + n}`, sub: `Collect ${n} ones, then ${8 - n} zeros (${2 ** (8 - n) - 2} hosts)`, until: clock + 3.2, c: "#ffd166" }; tone(500, 1000, 0.25, "triangle", 0.03); };
    const killE = (e: E) => {
      score += e.pts; burst(e.x, e.y, e.boss ? "#ffd166" : "#ffffff", e.boss ? 90 : 18, e.boss ? 450 : 200); beep(e.boss ? 90 : 200 + rint(0, 120), e.boss ? 0.8 : 0.1, e.boss ? "sawtooth" : "square", e.boss ? 0.07 : 0.03);
      if (e.k === "mine") for (let i = 0; i < 8; i++) shoot(e.x, e.y, (i * Math.PI) / 4, 170, "#ffb020", 6);
      if (!e.boss && Math.random() < 0.16) { const r = Math.random(); pks.push({ x: e.x, y: e.y, k: r < 0.5 ? "bit" : r < 0.72 ? "pow" : r < 0.86 ? "shield" : "bomb", v: Math.random() < 0.5 ? 0 : 1 }); }
    };
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return; if (!vis || mode !== "play") return;
      const k = e.key.toLowerCase(); if (["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "w", "a", "s", "d", "p", "escape"].includes(k)) e.preventDefault();
      if (e.type === "keydown" && (k === "p" || k === "escape")) { if (!e.repeat) paused = !paused; return; }
      if (e.type === "keydown") { keys.add(k); if (k === " " || k === "b") useBomb(); } else keys.delete(k);
    };
    addEventListener("keydown", key); addEventListener("keyup", key);
    const autoPause = () => { if (playing && mode === "play" && (document.hidden || !document.hasFocus())) paused = true; };
    document.addEventListener("visibilitychange", autoPause); addEventListener("blur", autoPause);
    const ptr = (e: PointerEvent) => { if (mode !== "play") return; if (paused && e.type === "pointerdown") paused = false; const r = c.getBoundingClientRect(); tx = ((e.clientX - r.left) / r.width) * W; ty = ((e.clientY - r.top) / r.height) * H - (e.pointerType === "touch" ? 70 : 0); };
    c.addEventListener("pointermove", ptr); c.addEventListener("pointerdown", ptr);

    const firePlayer = (): number => {
      const y = py - 22, w = wpnFor(patt()), col = WPC[w]!; usedW.add(w); if (usedW.size >= 6) unlock("allw"); mz.push({ x: px, y: py - 30, l: 0.09, c: col }); if (shotN++ % (w === "PULSE" ? 2 : 1) === 0) { bfa.set(muteRef.current, musicRef.current); bfa.fire(w); }
      const add = (x: number, a: number, o: Partial<PB> & { sp?: number } = {}) => { const { sp = 760, ...rest } = o; pbs.push({ x, y, vx: Math.sin(a) * sp, vy: -Math.cos(a) * sp, r: 4, c: col, ...rest }); };
      let gap = 0.115;
      if (w === "BROADCAST") { const n = 3 + 2 * power, dm = [0.6, 0.65, 0.65, 0.7][power - 1]!; for (let i = 0; i < n; i++) { const o = i - (n - 1) / 2; add(px + o * 24, o * 0.035, { dm }); } gap = 0.16; }
      else if (w === "PULSE") { alt = !alt; const sd = alt ? 10 : -10, dm = [1.1, 0.72, 0.6, 0.58][power - 1]!; add(px + sd, 0, { sp: 920, dm }); if (power >= 2) add(px - sd, 0, { sp: 920, dm }); if (power >= 3) add(px, 0, { sp: 920, dm }); if (power >= 4) { add(px - 22, -0.1, { sp: 920, dm }); add(px + 22, 0.1, { sp: 920, dm }); } gap = 0.085; }
      else if (w === "MASK") { const dm = [1.8, 1.2, 1.45, 1.75][power - 1]!; add(px, 0, { sp: 1000, w: 12, h: 40, r: 8, pr: 1 + power, dm }); if (power >= 2) { add(px - 18, 0, { sp: 1000, w: 7, h: 30, r: 6, pr: power - 1, dm: dm * 0.5 }); add(px + 18, 0, { sp: 1000, w: 7, h: 30, r: 6, pr: power - 1, dm: dm * 0.5 }); } gap = 0.15; }
      else if (w === "GATEWAY") { const n = 1 + Math.ceil(power / 2); for (let i = 0; i < n; i++) add(px, n === 1 ? 0 : (i / (n - 1) - 0.5) * 0.9, { sp: 640, hm: true, dm: [0.6, 0.75, 0.62, 0.73][power - 1]! }); gap = 0.16; }
      else if (w === "ROUTER") { const an = [0, 0.5, -0.5, 0.9, -0.9, 0.25, -0.25], dm = [1.15, 1.5, 1.35, 1.6][power - 1]!; for (let i = 0; i < Math.min(7, 1 + 2 * power); i++) add(px, an[i]!, { sp: 700, bn: 3, dm }); gap = 0.17; }
      else if (power === 1) add(px, 0); else if (power === 2) { add(px - 9, 0); add(px + 9, 0); } else if (power === 3) { add(px, 0); add(px - 12, -0.14); add(px + 12, 0.14); } else { add(px, 0); add(px - 12, -0.14); add(px + 12, 0.14); add(px - 24, -0.3); add(px + 24, 0.3); }
      for (let k = 0; k < drones; k++) add(px + (k - (drones - 1) / 2) * 58, 0, { y: py - 4, c: "#9bff7a", w: 4, h: 12 });
      return gap;
    };

    /* ---- art ---- */
    const rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")"; };
    const orb = (x: number, y: number, r: number, c1: string, c2: string) => { const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r); g.addColorStop(0, c1); g.addColorStop(1, c2); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
    const eyeball = (x: number, y: number, r: number, look: number, iris: string, side: number) => {
      ctx.save(); ctx.shadowBlur = 0; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      ctx.fillStyle = iris; ctx.beginPath(); ctx.arc(x + Math.cos(look) * r * 0.35, y + Math.sin(look) * r * 0.35, r * 0.6, 0, 7); ctx.fill();
      ctx.fillStyle = "#05060f"; ctx.beginPath(); ctx.arc(x + Math.cos(look) * r * 0.45, y + Math.sin(look) * r * 0.45, r * 0.3, 0, 7); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.3, r * 0.16, 0, 7); ctx.fill();
      if (side) { ctx.strokeStyle = "#05060f"; ctx.lineWidth = Math.max(2, r * 0.42); ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x + side * r * 1.25, y - r * 1.35); ctx.lineTo(x - side * r * 0.7, y - r * 0.55); ctx.stroke(); }
      ctx.restore();
    };
    /* neon-glass style helpers: dark tinted glass bodies, bright edge light, glowing cores */
    const P = (pts: number[][], fill: string | CanvasGradient, stroke = true) => { ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0]!, q[1]!) : ctx.moveTo(q[0]!, q[1]!))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); if (stroke) ctx.stroke(); };
    const GL = (y0: number, y1: number, col: string, fl: boolean) => { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, fl ? "#fff" : rgba(col, 0.62)); g.addColorStop(1, fl ? "#fff" : "#080c22"); return g; };
    const GLOW = (x: number, y: number, r: number, col: string, a = 1) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, "rgba(255,255,255," + a + ")"); g.addColorStop(0.35, rgba(col, 0.85 * a)); g.addColorStop(1, rgba(col, 0)); ctx.save(); ctx.shadowBlur = 0; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.restore(); };
    const ngon = (n: number, r: number, rot = 0, sy = 1): number[][] => Array.from({ length: n }, (_, i) => [Math.cos(rot + (i * 2 * Math.PI) / n) * r, Math.sin(rot + (i * 2 * Math.PI) / n) * r * sy]);
    const drawBackdrop = (col: string) => {
      const n1 = ctx.createRadialGradient(W * 0.25 + Math.sin(clock * 0.2) * 60, H * 0.3, 10, W * 0.25, H * 0.3, W * 0.55); n1.addColorStop(0, rgba(col, 0.2)); n1.addColorStop(1, rgba(col, 0)); ctx.fillStyle = n1; ctx.fillRect(0, 0, W, H);
      const n2 = ctx.createRadialGradient(W * 0.78, H * 0.72 + Math.cos(clock * 0.17) * 50, 10, W * 0.78, H * 0.72, W * 0.45); n2.addColorStop(0, "rgba(76,201,240,.10)"); n2.addColorStop(1, "rgba(76,201,240,0)"); ctx.fillStyle = n2; ctx.fillRect(0, 0, W, H);
      /* perspective grid: lines scroll toward the player */
      ctx.strokeStyle = rgba(col, 0.1); ctx.lineWidth = 1; ctx.beginPath();
      for (let i = -8; i <= 8; i++) { ctx.moveTo(W / 2 + i * 34, H * 0.42); ctx.lineTo(W / 2 + i * 150, H); }
      for (let k = 0; k < 9; k++) { const f = ((k + (clock * 0.35) % 1) / 9), y = H * 0.42 + (H * 0.58) * f * f; ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();
      /* slow drifting level motif: cells, crates, locks, nodes, glyphs */
      const lv = lc(); ctx.save(); ctx.strokeStyle = rgba(col, 0.2); ctx.lineWidth = 1.4; ctx.shadowBlur = 0;
      for (let i = 0; i < 12; i++) {
        const x = (i * 163.7 + 40) % W, y = ((i * 97.3 + clock * (14 + (i % 4) * 7)) % (H + 120)) - 60, s = 12 + (i % 3) * 8;
        ctx.save(); ctx.translate(x, y); ctx.rotate(lv === 1 || lv >= 4 ? clock * 0.2 + i : 0); ctx.beginPath();
        if (lv === 0) ctx.arc(0, 0, s, 0, 7); else if (lv === 1) ctx.rect(-s, -s, s * 2, s * 2); else if (lv === 2) { ctx.rect(-s, -s * 0.2, s * 2, s * 1.2); ctx.arc(0, -s * 0.2, s * 0.6, Math.PI, 0); } else if (lv === 3) { for (const q of ngon(6, s)) ctx.lineTo(q[0]!, q[1]!); ctx.closePath(); } else if (lv === 4) { ctx.moveTo(0, -s); ctx.lineTo(s, s * 0.8); ctx.lineTo(-s, s * 0.8); ctx.closePath(); } else if (lv === 5) { ctx.moveTo(-s, 0); ctx.lineTo(s, 0); ctx.moveTo(0, -s); ctx.lineTo(0, s); ctx.moveTo(0, -s * 0.5); ctx.arc(0, 0, s * 0.5, 0, 7); } else if (lv === 6) { ctx.rect(-s * 0.7, -s * 0.7, s * 1.4, s * 1.4); ctx.moveTo(s * 0.35, 0); ctx.arc(0, 0, s * 0.35, 0, 7); } else { for (const q of ngon(8, s)) ctx.lineTo(q[0]!, q[1]!); ctx.closePath(); ctx.moveTo(s * 0.5, 0); ctx.arc(0, 0, s * 0.5, 0, 7); }
        ctx.stroke(); ctx.restore();
      }
      ctx.restore();
    };

    const drawPlayer = () => {
      const bank = Math.max(-1, Math.min(1, (tx - px) / 40));
      ctx.save(); ctx.translate(px, py); ctx.scale(1 - Math.abs(bank) * 0.12, 1); ctx.rotate(bank * 0.12); ctx.lineJoin = "round";
      const wcol = WPC[wpnFor(patt())]!, fl = 12 + Math.sin(clock * 50) * 4;
      { const ag = ctx.createRadialGradient(0, 0, 6, 0, 0, 58); ag.addColorStop(0, rgba(wcol, 0.28)); ag.addColorStop(1, rgba(wcol, 0)); ctx.save(); ctx.shadowBlur = 0; ctx.fillStyle = ag; ctx.fillRect(-62, -62, 124, 124); ctx.restore(); }
      /* plasma engines */
      for (const sx of [-8, 8]) { const g = ctx.createLinearGradient(0, 26, 0, 26 + fl + 18); g.addColorStop(0, "#ffffff"); g.addColorStop(0.3, "rgba(120,230,255,.95)"); g.addColorStop(1, "rgba(60,110,255,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(sx - 4.5, 26); ctx.lineTo(sx, 26 + fl + 18); ctx.lineTo(sx + 4.5, 26); ctx.closePath(); ctx.fill(); }
      ctx.shadowColor = wcol; ctx.shadowBlur = 16; ctx.lineWidth = 1.8; ctx.strokeStyle = wcol;
      for (const sd of [-1, 1]) {
        const wg = ctx.createLinearGradient(sd * 6, 0, sd * 40, 26); wg.addColorStop(0, "#3a6fd0"); wg.addColorStop(1, "#0a1636");
        P([[sd * 7, -6], [sd * 42, 22], [sd * 40, 31], [sd * 25, 26], [sd * 8, 27]], wg);
        P([[sd * 36, 12], [sd * 40, 4], [sd * 44, 12], [sd * 40, 30]], rgba(wcol, 0.35));
        ctx.fillStyle = wcol; ctx.beginPath(); ctx.arc(sd * 40, 29, 2.2 + 0.8 * Math.sin(clock * 9), 0, 7); ctx.fill();
        P([[sd * 14, 6], [sd * 20, 4], [sd * 20, 22], [sd * 14, 22]], "#0d1d44");
        ctx.fillStyle = wcol; ctx.fillRect(sd * 17 - 1, -1, 2, 5);
      }
      const hg = ctx.createLinearGradient(-11, 0, 11, 0); hg.addColorStop(0, "#1a3c86"); hg.addColorStop(0.5, "#d4ecff"); hg.addColorStop(1, "#1a3c86");
      P([[0, -40], [7, -18], [11, 8], [8, 29], [-8, 29], [-11, 8], [-7, -18]], hg);
      ctx.shadowBlur = 0; ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -38); ctx.lineTo(0, 27); ctx.moveTo(-7, -18); ctx.lineTo(-9, 24); ctx.moveTo(7, -18); ctx.lineTo(9, 24); ctx.stroke();
      ctx.fillStyle = wcol; ctx.fillRect(-1.6, 12, 3.2, 12); ctx.beginPath(); ctx.moveTo(0, -40); ctx.lineTo(3, -30); ctx.lineTo(-3, -30); ctx.closePath(); ctx.fill();
      const cg = ctx.createLinearGradient(0, -22, 0, 2); cg.addColorStop(0, "#e8fdff"); cg.addColorStop(0.5, "#46c8ff"); cg.addColorStop(1, "#0a3a7a"); ctx.fillStyle = cg; ctx.beginPath(); ctx.ellipse(0, -10, 5.5, 11, 0, 0, 7); ctx.fill();
      GLOW(0, -8, 7, wcol, 0.8);
      if (shield > 0) { const pu = 0.55 + 0.25 * Math.sin(clock * 8); const sg = ctx.createRadialGradient(0, 0, 18, 0, 0, 44); sg.addColorStop(0, "rgba(76,201,240,0)"); sg.addColorStop(1, "rgba(76,201,240," + pu * 0.5 + ")"); ctx.fillStyle = sg; ctx.strokeStyle = "rgba(120,220,255," + pu + ")"; ctx.lineWidth = 2.5; ctx.beginPath(); for (const q of ngon(6, 44, clock * 0.8)) ctx.lineTo(q[0]!, q[1]!); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      ctx.restore();
    };

    const drawPickup = (p: Pk) => {
      const col = p.k === "pow" ? "#ffd166" : p.k === "shield" ? "#4cc9f0" : p.k === "bomb" ? "#ff4d6d" : p.v ? "#38e8d0" : "#a98bff";
      ctx.save(); ctx.translate(p.x, p.y + Math.sin(clock * 4 + p.x) * 2); if (p.k === "bit") ctx.scale(1.3, 1.3); ctx.shadowColor = col; ctx.shadowBlur = 16;
      orb(0, 0, 15, "#1d2a5c", "#060a1e"); ctx.strokeStyle = col; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(0, 0, 15, 0, 7); ctx.stroke();
      ctx.save(); ctx.rotate(clock * 2); ctx.lineWidth = 1.8; ctx.setLineDash([5, 7]); ctx.beginPath(); ctx.arc(0, 0, 21, 0, 7); ctx.stroke(); ctx.setLineDash([]); ctx.restore();
      ctx.shadowBlur = 0; ctx.fillStyle = col; ctx.strokeStyle = col;
      if (p.k === "pow") { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 4.2 : 9.5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); }
      else if (p.k === "shield") { ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(8, -5); ctx.lineTo(7, 3); ctx.quadraticCurveTo(4, 9, 0, 11); ctx.quadraticCurveTo(-4, 9, -7, 3); ctx.lineTo(-8, -5); ctx.closePath(); ctx.fill(); }
      else if (p.k === "bomb") { ctx.beginPath(); ctx.arc(0, 2.5, 7, 0, 7); ctx.fill(); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(3, -3); ctx.lineTo(7, -8); ctx.stroke(); ctx.fillStyle = Math.floor(clock * 12) % 2 ? "#fff" : "#ffd166"; ctx.beginPath(); ctx.arc(8, -8.5, 2.6, 0, 7); ctx.fill(); }
      else { if (p.v) ctx.fillRect(-7, -6, 14, 12); else { ctx.fillStyle = "#0b1226"; ctx.fillRect(-7, -6, 14, 12); ctx.lineWidth = 1.8; ctx.strokeRect(-7, -6, 14, 12); ctx.fillStyle = col; } ctx.lineWidth = 1.6; for (const sx of [-4, 0, 4]) { ctx.beginPath(); ctx.moveTo(sx, -6); ctx.lineTo(sx, -9); ctx.moveTo(sx, 6); ctx.lineTo(sx, 9); ctx.stroke(); } ctx.fillStyle = p.v ? "#050818" : col; ctx.font = "800 12px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.fillText(String(p.v), 0, 4.2); }
      ctx.restore();
    };

    const drawEnemy = (e: E) => {
      const fl = e.flash > 0, la = aim(e.x, e.y), r = e.r;
      const col = e.k === "worm" ? "#ff5fa2" : e.k === "drone" ? "#38e8d0" : e.k === "eye" ? "#ffd166" : e.k === "mine" ? "#ffb020" : e.k === "trojan" ? "#c18bff" : e.k === "dasher" ? "#ff4d6d" : "#9bff7a";
      ctx.save(); ctx.translate(e.x, e.y); ctx.shadowColor = col; ctx.shadowBlur = 12; ctx.lineWidth = 1.9; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.strokeStyle = fl ? "#fff" : col;
      if (e.k === "worm") {
        for (let i = 3; i >= 1; i--) { const sy = -i * r * 1.0, sx = Math.sin(e.t * 7 - i * 1.2) * 5, rr = r * (0.78 - i * 0.12); P(ngon(6, rr, 0.5).map((q) => [q[0]! + sx, q[1]! + sy]), GL(sy - rr, sy + rr, col, fl)); GLOW(sx, sy, rr * 0.6, col, 0.6); }
        P(ngon(6, r, Math.PI / 6), GL(-r, r, col, fl)); ctx.shadowBlur = 0;
        ctx.lineWidth = 1; ctx.strokeStyle = rgba("#ffffff", 0.35); ctx.beginPath(); for (let k = 0; k < 3; k++) { ctx.moveTo(-r * 0.8, (k - 1) * 6); ctx.lineTo(r * 0.8, (k - 1) * 6); } ctx.stroke();
        P([[-10, -5], [10, -5], [7, 3], [-7, 3]], "#05040e", false); ctx.fillStyle = fl ? "#fff" : "#ffd6ea"; for (const sd of [-1, 1]) ctx.fillRect(sd * 5 - 2 + Math.cos(la) * 1.5, -4, 4, 3.4);
        ctx.fillStyle = fl ? "#fff" : "#fff"; for (const sx of [-5, 1]) { ctx.beginPath(); ctx.moveTo(sx, r * 0.6); ctx.lineTo(sx + 2.5, r * 0.6 + 6); ctx.lineTo(sx + 5, r * 0.6); ctx.fill(); }
      } else if (e.k === "drone") {
        for (const sd of [-1, 1]) { ctx.save(); ctx.translate(sd * r * 1.05, -2); ctx.rotate(e.t * 30 * sd); ctx.fillStyle = rgba(col, 0.4); ctx.beginPath(); ctx.ellipse(0, 0, r * 0.8, 2.6, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(0, 0, 2.6, r * 0.8, 0, 0, 7); ctx.fill(); ctx.restore(); ctx.beginPath(); ctx.moveTo(sd * r * 0.55, -2); ctx.lineTo(sd * r * 0.95, -2); ctx.stroke(); }
        P(ngon(6, r * 0.85, 0), GL(-r, r, col, fl)); ctx.shadowBlur = 0; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, r * 0.5, 0, 7); ctx.stroke();
        GLOW(0, 0, r * 0.5, col, 0.9); ctx.fillStyle = "#ff3355"; ctx.beginPath(); ctx.arc(Math.cos(la) * 2.4, Math.sin(la) * 2.4, 3, 0, 7); ctx.fill();
        P([[-4, r * 0.8], [0, r * 1.3], [4, r * 0.8]], rgba(col, 0.8), false);
      } else if (e.k === "eye") {
        const blink = e.t % 3.4 > 3.28;
        ctx.beginPath(); ctx.moveTo(-r - 8, 0); ctx.quadraticCurveTo(0, -r * 1.35, r + 8, 0); ctx.quadraticCurveTo(0, r * 1.35, -r - 8, 0); ctx.closePath(); ctx.fillStyle = GL(-r, r, col, fl); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
        for (let k = 0; k < 3; k++) { const a = e.t * 2 + k * 2.094; ctx.fillStyle = fl ? "#fff" : col; ctx.beginPath(); const sx = Math.cos(a) * (r + 15), sy = Math.sin(a) * (r * 0.55 + 9); ctx.moveTo(sx, sy - 4); ctx.lineTo(sx + 3, sy); ctx.lineTo(sx, sy + 4); ctx.lineTo(sx - 3, sy); ctx.closePath(); ctx.fill(); }
        if (blink) { ctx.strokeStyle = fl ? "#fff" : col; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.stroke(); }
        else { const ix = Math.cos(la) * 7, iy = Math.sin(la) * 4; GLOW(ix, iy, r * 0.85, col, 0.9); ctx.fillStyle = "#1a0a00"; ctx.beginPath(); ctx.ellipse(ix, iy, 3, r * 0.5, 0, 0, 7); ctx.fill(); }
      } else if (e.k === "mine") {
        const t = e.t;
        for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4 + t; P([[Math.cos(a - 0.22) * (r - 3), Math.sin(a - 0.22) * (r - 3)], [Math.cos(a) * (r + 10), Math.sin(a) * (r + 10)], [Math.cos(a + 0.22) * (r - 3), Math.sin(a + 0.22) * (r - 3)]], fl ? "#fff" : rgba(col, 0.75)); }
        P(ngon(8, r - 2, t * 0.5 + 0.4), GL(-r, r, col, fl)); ctx.shadowBlur = 0; GLOW(0, 0, r * 0.75, Math.floor(clock * 6) % 2 ? "#ff3355" : col, 0.9);
      } else if (e.k === "trojan") {
        P([[0, -r], [r * 0.92, -r * 0.45], [r * 0.82, r * 0.55], [0, r], [-r * 0.82, r * 0.55], [-r * 0.92, -r * 0.45]], GL(-r, r, col, fl)); ctx.shadowBlur = 0;
        ctx.lineWidth = 1.3; ctx.strokeStyle = fl ? "#fff" : rgba(col, 0.6); ctx.beginPath(); ctx.moveTo(-r * 0.55, r * 0.15); ctx.lineTo(0, r * 0.55); ctx.lineTo(r * 0.55, r * 0.15); ctx.moveTo(-r * 0.4, r * 0.38); ctx.lineTo(0, r * 0.78); ctx.lineTo(r * 0.4, r * 0.38); ctx.stroke();
        P([[-r * 0.65, -r * 0.3], [r * 0.65, -r * 0.3], [r * 0.5, 0], [-r * 0.5, 0]], "#07040f", false); ctx.fillStyle = fl ? "#fff" : "#ff4d6d"; for (const sx of [-0.28, 0.28]) { ctx.beginPath(); ctx.arc(sx * r + Math.cos(la) * 2, -r * 0.15 + Math.sin(la), 3, 0, 7); ctx.fill(); }
        P([[-6, -r * 0.95], [0, -r * 1.5 + Math.sin(e.t * 5) * 3], [6, -r * 0.95]], fl ? "#fff" : "#ff4d9d", false);
      } else if (e.k === "dasher") {
        ctx.rotate(e.c === 1 ? Math.atan2(e.vy, e.vx) - Math.PI / 2 : 0);
        if (e.c === 1) { const g = ctx.createLinearGradient(0, -r, 0, -r * 3.2); g.addColorStop(0, "rgba(255,170,80,.9)"); g.addColorStop(1, "rgba(255,60,60,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-r * 0.4, -r * 0.8); ctx.lineTo(0, -r * 3.2); ctx.lineTo(r * 0.4, -r * 0.8); ctx.closePath(); ctx.fill(); }
        P([[0, r * 1.2], [r * 0.8, -r * 0.3], [r * 0.45, -r * 0.95], [0, -r * 0.45], [-r * 0.45, -r * 0.95], [-r * 0.8, -r * 0.3]], GL(-r, r, col, fl)); ctx.shadowBlur = 0;
        ctx.strokeStyle = fl ? "#fff" : rgba("#ffffff", 0.45); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, r * 1.1); ctx.lineTo(0, -r * 0.4); ctx.stroke(); GLOW(0, r * 0.2, r * 0.45, "#ffe14a", 0.9);
      } else {
        ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(0, -r - 8); ctx.stroke(); ctx.fillStyle = Math.floor(clock * 5 + e.id) % 2 ? "#ff4d6d" : "#9bff7a"; ctx.beginPath(); ctx.arc(0, -r - 9, 3, 0, 7); ctx.fill();
        P(ngon(8, r, 0.39), GL(-r, r, col, fl)); ctx.shadowBlur = 0; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, 7); ctx.stroke();
        P([[-9, -5], [9, -5], [9, 4], [-9, 4]], "#06100a", false); ctx.fillStyle = "#ff3355"; ctx.beginPath(); ctx.arc(Math.sin(e.t * 3) * 5, -0.5, 2.6, 0, 7); ctx.fill();
      }
      ctx.restore();
      if (!e.boss && e.max > 6 && e.hp < e.max) { ctx.fillStyle = "rgba(255,255,255,.2)"; ctx.fillRect(e.x - 22, e.y - e.r - 14, 44, 4); ctx.fillStyle = col; ctx.fillRect(e.x - 22, e.y - e.r - 14, 44 * Math.max(0, e.hp / e.max), 4); }
    };

    const drawBoss = (e: E, col: string) => {
      const fl = e.flash > 0, l = L(), la = aim(e.x, e.y);
      const dark = fl ? "rgba(255,255,255,.75)" : "rgba(10,12,34,.96)";
      ctx.save(); ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.shadowColor = col; ctx.shadowBlur = 22; ctx.lineWidth = 2.4; ctx.strokeStyle = fl ? "#fff" : col;
      if (l === 1) {
        const pts: { x: number; y: number; r: number }[] = [];
        for (let i = 13; i >= 0; i--) { const p = i === 0 ? { x: e.x, y: e.y } : trail[i * 12] ?? { x: e.x, y: e.y }; pts.push({ x: p.x, y: p.y, r: i === 0 ? 30 : 24 - i * 0.7 }); }
        pts.forEach((s, i) => {
          if (i < pts.length - 1) P([[s.x - 7, s.y - s.r * 0.6], [s.x, s.y - s.r - 11], [s.x + 7, s.y - s.r * 0.6]], fl ? "#fff" : rgba("#ffd166", 0.85));
          P(ngon(8, s.r, Math.PI / 8).map((q) => [q[0]! + s.x, q[1]! + s.y]), GL(s.y - s.r, s.y + s.r, col, fl));
          ctx.save(); ctx.shadowBlur = 0; ctx.strokeStyle = rgba(col, 0.5); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 0.6, 0, 7); ctx.stroke(); ctx.restore(); GLOW(s.x, s.y, s.r * 0.45, col, 0.55);
        });
        const h = pts[pts.length - 1]!; ctx.shadowBlur = 0;
        for (const sd of [-1, 1]) { P([[h.x + sd * 14, h.y - 22], [h.x + sd * 30, h.y - 50], [h.x + sd * 4, h.y - 28]], fl ? "#fff" : "#ffd166"); }
        P([[h.x - 22, h.y - 8], [h.x + 22, h.y - 8], [h.x + 15, h.y + 5], [h.x - 15, h.y + 5]], "#05040e", false);
        ctx.fillStyle = fl ? "#fff" : "#ff7ab6"; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(h.x + sd * 4, h.y - 6); ctx.lineTo(h.x + sd * 17, h.y - 6); ctx.lineTo(h.x + sd * 13, h.y + 2); ctx.lineTo(h.x + sd * 4, h.y + 2); ctx.closePath(); ctx.fill(); }
        ctx.fillStyle = "#2a0518"; ctx.beginPath(); ctx.moveTo(h.x - 17, h.y + 9); ctx.quadraticCurveTo(h.x, h.y + 30, h.x + 17, h.y + 9); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#fff"; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(h.x + k * 6 - 3, h.y + 10 + Math.abs(k)); ctx.lineTo(h.x + k * 6, h.y + 18 + (k % 2 ? 0 : 3)); ctx.lineTo(h.x + k * 6 + 3, h.y + 10 + Math.abs(k)); ctx.fill(); }
      }
      if (l === 2) {
        ctx.save(); ctx.translate(e.x, e.y);
        for (const sx of [-30, 30]) { ctx.save(); ctx.translate(sx, 44); ctx.rotate(e.t * 2); P(ngon(8, 13, 0), dark); ctx.lineWidth = 1.6; ctx.beginPath(); for (let k = 0; k < 4; k++) { ctx.moveTo(0, 0); ctx.lineTo(Math.cos((k * Math.PI) / 2) * 11, Math.sin((k * Math.PI) / 2) * 11); } ctx.stroke(); ctx.restore(); }
        P([[-46, 34], [-46, -14], [-34, -34], [34, -34], [46, -14], [46, 34]], GL(-34, 34, col, fl)); ctx.shadowBlur = 0;
        ctx.strokeStyle = fl ? "#fff" : "rgba(255,176,32,.5)"; ctx.lineWidth = 1.4; ctx.beginPath(); for (const y of [-14, 12]) { ctx.moveTo(-44, y); ctx.lineTo(44, y); } ctx.moveTo(-18, -34); ctx.lineTo(-24, 34); ctx.moveTo(18, -34); ctx.lineTo(24, 34); ctx.stroke();
        ctx.fillStyle = fl ? "#fff" : "#ffd166"; for (const rx of [-39, 39]) for (const ry of [-24, 0, 24]) { ctx.beginPath(); ctx.arc(rx, ry, 2, 0, 7); ctx.fill(); }
        ctx.save(); ctx.scale(0.8, 0.8); ctx.strokeStyle = fl ? "#fff" : col; ctx.lineWidth = 2; P([[-14, 22], [-16, -4], [-10, -18], [-6, -30], [-1, -18], [5, -20], [11, -8], [24, 0], [26, 11], [14, 15], [10, 10], [8, 22]], fl ? "#fff" : rgba(col, 0.55));
        GLOW(5 + Math.cos(la) * 1.5, -6 + Math.sin(la) * 1.5, 9, "#ff2d4d", 1); ctx.restore();
        ctx.restore();
        plates.forEach((p) => { if (p.hp <= 0) return; ctx.save(); ctx.translate(e.x + Math.cos(p.a) * 100, e.y + Math.sin(p.a) * 100); ctx.rotate(p.a + Math.PI / 2); ctx.lineWidth = 1.8; P([[-28, -4], [-22, -11], [22, -11], [28, -4], [28, 4], [22, 11], [-22, 11], [-28, 4]], "rgba(255,176,32,.25)"); ctx.fillStyle = fl ? "#fff" : "rgba(255,200,90,.85)"; for (let k = -2; k <= 2; k++) ctx.fillRect(k * 10 - 2, -7, 4, 14); ctx.restore(); });
      }
      if (l === 3) {
        ctx.save(); ctx.translate(e.x, e.y);
        ctx.strokeStyle = fl ? "#fff" : "#c8d2e8"; ctx.lineWidth = 12; ctx.beginPath(); ctx.arc(0, -30, 34, Math.PI, 0); ctx.stroke(); ctx.strokeStyle = fl ? "#fff" : rgba(col, 0.7); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, -30, 34, Math.PI, 0); ctx.stroke();
        ctx.strokeStyle = fl ? "#fff" : col; ctx.lineWidth = 2.6; P([[-50, -30], [50, -30], [50, 40], [40, 50], [-40, 50], [-50, 40]], GL(-30, 50, col, fl)); ctx.shadowBlur = 0;
        ctx.strokeStyle = fl ? "#fff" : rgba(col, 0.35); ctx.lineWidth = 1; ctx.beginPath(); for (let y = -26; y < 48; y += 8) { ctx.moveTo(-48, y + ((clock * 30) % 8)); ctx.lineTo(48, y + ((clock * 30) % 8)); } ctx.stroke();
        for (const sd of [-1, 1]) { P([[sd * 36, -12], [sd * 10, -6], [sd * 14, 6], [sd * 34, 2]], fl ? "#fff" : "#ffe14a", false); ctx.fillStyle = "#c2102a"; ctx.beginPath(); ctx.arc(sd * 22 + Math.cos(la) * 3, -1 + Math.sin(la) * 2, 3.6, 0, 7); ctx.fill(); }
        GLOW(0, 26, 24, col, 0.8); ctx.fillStyle = "#12020a"; ctx.beginPath(); ctx.arc(0, 24, 8, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(-5, 28); ctx.lineTo(5, 28); ctx.lineTo(9, 44); ctx.lineTo(-9, 44); ctx.closePath(); ctx.fill();
        ctx.fillStyle = fl ? "#fff" : col; for (let k = 0; k < 4; k++) ctx.fillRect(-36 + k * 24, 52, 4, 6 + ((e.t * 20 + k * 7) % 12));
        ctx.restore();
      }
      if (l === 4) {
        const open = hubOpen(); ctx.save(); ctx.translate(e.x, e.y);
        const fb = Math.sin(e.t * 18) * 0.12; ctx.lineWidth = 1.8; for (const sd of [-1, 1]) { ctx.save(); ctx.rotate(sd * (0.5 + fb)); P([[sd * 18, -8], [sd * 70, -30], [sd * 96, -4], [sd * 66, 14]], "rgba(160,255,140,.16)"); ctx.restore(); }
        ctx.save(); ctx.rotate(e.a); ctx.lineWidth = 2; ctx.setLineDash([6, 8]); ctx.beginPath(); ctx.arc(0, 0, 58, 0, 7); ctx.stroke(); ctx.setLineDash([]); ctx.restore();
        ctx.lineWidth = 2.6; P(ngon(6, 48, Math.PI / 6, 1.0).map((q) => [q[0]!, q[1]! + 4]), GL(-44, 52, col, fl)); ctx.shadowBlur = 0;
        ctx.strokeStyle = fl ? "#fff" : rgba(col, 0.4); ctx.lineWidth = 1; ctx.beginPath(); for (const q of ngon(6, 30, Math.PI / 6)) { ctx.moveTo(0, 4); ctx.lineTo(q[0]!, q[1]! + 4); } ctx.stroke();
        ctx.strokeStyle = fl ? "#fff" : col; ctx.lineWidth = 2.4; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sd * 12, -40); ctx.quadraticCurveTo(sd * 36, -72 + Math.sin(e.t * 4 + sd) * 4, sd * 46, -62); ctx.stroke(); GLOW(sd * 46, -62, 7, col, 0.9); }
        ctx.lineWidth = 2; P([[-30, -32], [-30, -58], [-15, -44], [0, -64], [15, -44], [30, -58], [30, -32]], fl ? "#fff" : rgba("#ffd166", 0.8)); GLOW(0, -42, 9, open ? "#ff4d6d" : "#4cc9f0", 1);
        for (const sd of [-1, 1]) { ctx.fillStyle = fl ? "#fff" : "#0b1a08"; ctx.beginPath(); ctx.arc(sd * 19, -2, 13, 0, 7); ctx.fill(); ctx.stroke(); GLOW(sd * 19 + Math.cos(la) * 3, -2 + Math.sin(la) * 3, 10, open ? "#ff4d6d" : col, 0.95); }
        ctx.strokeStyle = fl ? "#fff" : col; ctx.lineWidth = 4; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sd * 10, 34); ctx.quadraticCurveTo(sd * 28, 54, sd * 8, 60); ctx.stroke(); }
        if (!open) { ctx.strokeStyle = "rgba(76,201,240,.75)"; ctx.lineWidth = 3; ctx.beginPath(); for (const q of ngon(6, 68, e.t * 0.6)) ctx.lineTo(q[0]!, q[1]!); ctx.closePath(); ctx.stroke(); }
        ctx.restore();
      }
      if (l === 5) {
        ctx.save(); ctx.translate(e.x, e.y);
        const ph = e.hp / e.max > 0.66 ? 1 : e.hp / e.max > 0.33 ? 2 : 3; const pc = ph === 1 ? "#b565ff" : ph === 2 ? "#ff9ac8" : "#ffd166"; ctx.strokeStyle = fl ? "#fff" : pc; ctx.shadowColor = pc;
        for (let k = 0; k < 3; k++) { ctx.save(); ctx.rotate(e.a * (k % 2 ? -1 : 1) + k); ctx.lineWidth = 2.4 - k * 0.5; ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = (Math.PI / 3) * i; ctx.lineTo(Math.cos(a) * (60 - k * 14), Math.sin(a) * (60 - k * 14)); } ctx.closePath(); ctx.stroke(); ctx.restore(); }
        for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4 + e.a * 0.4, tip = 44 + Math.sin(e.t * 5 + i) * 4; P([[Math.cos(a - 0.14) * 28, Math.sin(a - 0.14) * 28], [Math.cos(a) * tip, Math.sin(a) * tip], [Math.cos(a + 0.14) * 28, Math.sin(a + 0.14) * 28]], fl ? "#fff" : rgba(pc, 0.8)); }
        ctx.lineWidth = 2; P(ngon(6, 27, e.a), dark); GLOW(0, 0, 24, pc, 0.95); ctx.shadowBlur = 0;
        ctx.fillStyle = "#050818"; ctx.beginPath(); ctx.ellipse(Math.cos(la) * 6, Math.sin(la) * 3.5, 3.2, 9, 0, 0, 7); ctx.fill();
        for (let k = 0; k < 3; k++) { const a = -e.a * 1.3 + k * 2.094; GLOW(Math.cos(a) * 74, Math.sin(a) * 74, 9, pc, 1); }
        ctx.restore();
      }
      if (l === 6) {
        ctx.save(); ctx.translate(e.x, e.y); const wag = Math.sin(e.t * 4) * 8;
        ctx.lineWidth = 2; P([[-20, -40], [wag, -76], [20, -40]], fl ? "#fff" : rgba(col, 0.7));
        for (const sd of [-1, 1]) P([[sd * 36, -6], [sd * 70, 8 + wag * 0.5], [sd * 40, 26]], fl ? "#fff" : rgba(col, 0.55));
        P([[0, -48], [34, -22], [46, 14], [24, 46], [0, 54], [-24, 46], [-46, 14], [-34, -22]], GL(-50, 54, col, fl));
        ctx.shadowBlur = 0; ctx.lineWidth = 1.3; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, -20 + i * 14, 30 - i * 5, 0.3, Math.PI - 0.3); ctx.stroke(); }
        P([[-15, -6], [15, -6], [15, 16], [-15, 16]], "#06142a", false); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-15, -6); ctx.lineTo(0, 7); ctx.lineTo(15, -6); ctx.stroke();
        eyeball(-18, 28, 8, la, col, -1); eyeball(18, 28, 8, la, col, 1);
        ctx.strokeStyle = fl ? "#fff" : "#ffd166"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, -48); ctx.quadraticCurveTo(-4, 76, 30, 82); ctx.stroke(); ctx.beginPath(); ctx.arc(30, 90, 8, -Math.PI / 2, Math.PI * 0.9); ctx.stroke();
        GLOW(30, 82, 12 + Math.sin(e.t * 8) * 3, "#ffd166", 1);
        ctx.restore();
      }
      if (l === 7) {
        ctx.save(); ctx.translate(e.x, e.y); const fr = e.hp / e.max, pulse = 0.5 + 0.5 * Math.sin(e.t * (4 + (1 - fr) * 12));
        ctx.lineWidth = 2.2; P(ngon(14, 56, e.a * 0.2), GL(-56, 56, col, fl));
        ctx.shadowBlur = 0; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(0, 0, 40, 0, 7); ctx.stroke();
        for (let i = 0; i < 6; i++) { const a = e.a + (i * Math.PI) / 3; ctx.fillStyle = fl ? "#fff" : rgba(col, 0.85); ctx.font = "800 13px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.fillText(i % 2 ? "1" : "0", Math.cos(a) * 47, Math.sin(a) * 47 + 4); }
        GLOW(0, 0, 22 + pulse * 12, fr < 0.5 ? "#ff4d6d" : col, 0.7 + 0.3 * pulse);
        ctx.strokeStyle = fl ? "#fff" : "#c9c9d6"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, -56); ctx.quadraticCurveTo(10, -72, 22, -70); ctx.stroke();
        GLOW(22, -70, 9 + Math.random() * 4, "#ff9a3d", 1);
        for (const sd of [-1, 1]) P([[sd * 52, -10], [sd * 70, -4], [sd * 70, 14], [sd * 52, 20]], dark);
        ctx.restore();
      }
      if (l === 8) {
        ctx.save(); ctx.translate(e.x, e.y);
        const ph = e.hp / e.max > 0.66 ? 1 : e.hp / e.max > 0.33 ? 2 : 3; const pc = ph === 1 ? "#ff3df2" : ph === 2 ? "#7ff3ea" : "#ffe14d"; ctx.strokeStyle = fl ? "#fff" : pc; ctx.shadowColor = pc;
        for (let k = 0; k < 4; k++) { ctx.save(); ctx.rotate(e.a * (k % 2 ? -0.8 : 0.8) + k * 0.4); ctx.lineWidth = 2.6 - k * 0.5; ctx.beginPath(); for (const q of ngon(8, 74 - k * 14)) ctx.lineTo(q[0]!, q[1]!); ctx.closePath(); ctx.stroke(); ctx.restore(); }
        for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4 - e.a * 0.5, tip = 56 + Math.sin(e.t * 4 + i) * 5; P([[Math.cos(a - 0.12) * 30, Math.sin(a - 0.12) * 30], [Math.cos(a) * tip, Math.sin(a) * tip], [Math.cos(a + 0.12) * 30, Math.sin(a + 0.12) * 30]], fl ? "#fff" : rgba(pc, 0.8)); }
        ctx.lineWidth = 2; P(ngon(8, 30, e.a * 0.5), dark); GLOW(0, 0, 26, pc, 0.95); ctx.shadowBlur = 0;
        ctx.fillStyle = "#050818"; ctx.beginPath(); ctx.ellipse(Math.cos(la) * 7, Math.sin(la) * 4, 4, 11, 0, 0, 7); ctx.fill();
        for (let k = 0; k < 4; k++) { const a = e.a * 1.2 + (k * Math.PI) / 2; GLOW(Math.cos(a) * 92, Math.sin(a) * 92, 9, pc, 1); }
        ctx.restore();
      }
      ctx.restore();
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.04, (now - last) / 1000); last = now;
      if (!vis || document.hidden) return;
      clock += dt;
      const lvl = LEVELS[lc()]!;
      if (mode === "play" && !paused) {
        runTime += dt; lt += dt; inv = Math.max(0, inv - dt); shake = Math.max(0, shake - dt); if (buffT > 0) { buffT -= dt; if (buffT <= 0) drones = 0; }
        const kx = (keys.has("arrowright") || keys.has("d") ? 1 : 0) - (keys.has("arrowleft") || keys.has("a") ? 1 : 0), ky = (keys.has("arrowdown") || keys.has("s") ? 1 : 0) - (keys.has("arrowup") || keys.has("w") ? 1 : 0);
        if (kx || ky) { tx = px + kx * 400 * dt * 6; ty = py + ky * 400 * dt * 6; }
        tx = Math.max(24, Math.min(W - 24, tx)); ty = Math.max(70, Math.min(H - 30, ty));
        px += (tx - px) * Math.min(1, dt * 14); py += (ty - py) * Math.min(1, dt * 14);
        fireT -= dt; if (fireT <= 0) { fireT = firePlayer(); }
        bfa.set(muteRef.current, musicRef.current); bfa.tick(lc(), bossSpawned && !bossDead, dif());
        if (!bossSpawned) { trainT -= dt; if (trainT <= 0) { trainT = rnd(14, 20); if (!gate) spawnTrain(pick(TRAINS), rnd(110, W - 110)); } if (!gateDone && !gate && lt >= gateAt && lt < lvl.dur - 8) startGate(); } else if (gate) { gate = null; gateDone = true; }
        if (gate) { gate.t -= dt; gate.again -= dt; if (gate.again <= 0) { gate.again = 11; const need = gateNeed(); if (need) spawnTrain(need, rnd(110, W - 110)); } if (gate.t <= 0) { gate = null; gateDone = true; toast = { text: "GATE MISSED", sub: "Keep going. The next level has another one.", until: clock + 2.4, c: "#ff8a8a" }; } }
        if (!bossSpawned) { spawnT -= dt; if (lt < lvl.dur && spawnT <= 0) { wave(); spawnT = Math.max(0.65, Math.max(1.2, 3.6 - L() * 0.38) * 0.82 / (1 + 0.1 * dif()) * rnd(0.8, 1.2)); } if (lt >= lvl.dur && es.length < 3) spawnBoss(); }
        // enemies
        for (const e of es) {
          e.t += dt; e.flash = Math.max(0, e.flash - dt);
          if (e.boss) { if (!bossDead) bossUpdate(e, dt); continue; }
          if (e.k === "worm") { e.y += e.vy * dt; e.x = e.a + Math.sin(e.t * 2.4) * e.b; e.f -= dt; if (e.f <= 0) { e.f = rnd(2.2, 4) / frm(); shoot(e.x, e.y, Math.PI / 2, 230); } }
          else if (e.k === "drone") { e.y += e.vy * dt; e.f -= dt; if (e.f <= 0 && L() > 2) { e.f = rnd(2.5, 5) / frm(); shoot(e.x, e.y, Math.PI / 2, 240); } }
          else if (e.k === "eye") { if (e.y < 130 + e.b * 0.2) e.y += e.vy * dt; else { e.x += e.a * 70 * dt; if (e.x < 40 || e.x > W - 40) e.a *= -1; if (e.t > 9) e.y += 160 * dt; } e.f -= dt; if (e.f <= 0 && e.y > 0) { e.f = rnd(1.4, 2.2) / frm(); shoot(e.x, e.y, aim(e.x, e.y), 290, "#ffd166"); } }
          else if (e.k === "mine") { e.x += e.vx * dt; e.y += e.vy * dt; if (e.x < 20 || e.x > W - 20) e.vx *= -1; }
          else if (e.k === "trojan") { e.y += (e.y < 150 ? e.vy : 0) * dt; e.x += e.a * 50 * dt; if (e.x < 60 || e.x > W - 60) e.a *= -1; e.f -= dt; if (e.f <= 0) { e.f = 1.7 / frm(); fan(e.x, e.y, 3 + (L() > 3 ? 2 : 0), 0.9, 250, aim(e.x, e.y), "#c18bff"); } if (e.t > 14) e.y += 120 * dt; }
          else if (e.k === "dasher") { if (e.c === 0) { e.x += (e.x < W / 2 ? 1 : -1) * 220 * dt; if (e.t > 1 + e.b) { e.c = 1; e.vx = (px - e.x) * 0.9; e.vy = 520; } } else { e.x += e.vx * dt; e.y += e.vy * dt; } }
          else if (e.k === "bot") { e.f -= dt; if (e.f <= 0) { e.f = rnd(2.2, 3.6) / frm(); shoot(e.x, e.y, aim(e.x, e.y), 240, "#9bff7a"); } }
        }
        // plates (L2) and L1 segments
        const segs: { x: number; y: number; r: number }[] = [];
        if (boss && L() === 1) { for (let i = 0; i < 14; i++) { const p = trail[i * 12]; if (p) segs.push({ x: p.x, y: p.y, r: i === 0 ? 30 : 24 - i * 0.7 }); } }
        // player bullets
        for (const b of pbs) {
          if (b.hm) { let tg: E | null = null, bd = 1e9; for (const e of es) { if (e.y < 0 || e.y > H) continue; const dd = Math.hypot(e.x - b.x, e.y - b.y); if (dd < bd) { bd = dd; tg = e; } } if (tg) { const sp = Math.hypot(b.vx, b.vy), ca = Math.atan2(b.vy, b.vx); let d = Math.atan2(tg.y - b.y, tg.x - b.x) - ca; while (d > Math.PI) d -= 6.283; while (d < -Math.PI) d += 6.283; const na = ca + Math.max(-5 * dt, Math.min(5 * dt, d)); b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp; } }
          b.x += b.vx * dt; b.y += b.vy * dt;
          if (b.bn && b.bn > 0 && (b.x < 8 || b.x > W - 8)) { b.vx *= -1; b.x = Math.max(8, Math.min(W - 8, b.x)); b.bn--; }
        }
        for (const b of pbs) {
          if (b.y < -20) continue;
          let used = false;
          if (boss && L() === 2) { for (const p of plates) { if (p.hp <= 0) continue; const X = boss.x + Math.cos(p.a) * 100, Y = boss.y + Math.sin(p.a) * 100; if (Math.hypot(b.x - X, b.y - Y) < 28) { p.hp -= (b.dm ?? 1); used = true; burst(b.x, b.y, "#ffb020", 3, 100); if (p.hp <= 0) { burst(X, Y, "#ffb020", 30); score += 200; mk("worm", X, Y, 3, 17, 40, { vy: 110, a: X, b: 60 }); } break; } } }
          if (!used && boss && L() === 1) { for (const s of segs) if (Math.hypot(b.x - s.x, b.y - s.y) < s.r + 4) { boss.hp -= (b.dm ?? 1); boss.flash = 0.06; used = true; break; } }
          if (!used) for (const e of es) {
            if (e.boss && L() === 1) continue;
            if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + b.r) {
              if (b.ids && b.ids.includes(e.id)) continue;
              used = true;
              if (e.boss && ((L() === 2 && plates.some((p) => p.hp > 0)) || (e.k === "b4" && !hubOpen()))) { burst(b.x, b.y, "#8aa4d0", 2, 80); break; }
              e.hp -= (b.dm ?? 1); e.flash = 0.06; if (b.pr && b.pr > 0) { b.pr--; if (!b.ids) b.ids = []; b.ids.push(e.id); used = false; continue; } break;
            }
          }
          if (used) b.y = -999;
        }
        pbs = pbs.filter((b) => b.y > -30 && b.y < H + 40 && b.x > -30 && b.x < W + 30);
        if (boss && boss.hp <= 0 && !bossDead) { bossDead = true; endT = clock + 3; score += 3000 * (L() + dif()) + lives * 300; shake = 0.8; beep(90, 0.8, "sawtooth", 0.07); bs = []; for (let i = 0; i < 6; i++) setTimeout(() => burst(boss ? boss.x + rnd(-60, 60) : W / 2, boss ? boss.y + rnd(-40, 40) : 200, "#ffd166", 40, 400), i * 260); es = es.filter((e) => e === boss || e.k === "never"); }
        if (boss && bossDead) { score += 0; }
        for (const e of es) { if (e.hp <= 0 && !(e.boss && bossDead && e.hp > -999)) { if (e.boss) { e.hp = -9999; } else killE(e); } }
        es = es.filter((e) => e.hp > -9999 && e.hp > (e.boss ? -1e9 : 0) && e.y < H + 60 && e.x > -80 && e.x < W + 80);
        if (bossDead && clock > endT) { es = []; mode = "clear"; saveBest(); if (level === 0) unlock("l1"); if (level === 2 && lvBombs === 0) unlock("nobomb3"); if (level >= 10) unlock("endless"); if (lvHits === 0) unlock("untouched"); bfa.clear(lc()); }
        // enemy bullets
        for (const b of bs) { if (b.home) { const a = Math.atan2(py - b.y, px - b.x), sp = Math.hypot(b.vx, b.vy); const ca = Math.atan2(b.vy, b.vx); let d = a - ca; while (d > Math.PI) d -= 6.283; while (d < -Math.PI) d += 6.283; const na = ca + Math.max(-1.2 * dt, Math.min(1.2 * dt, d)); b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp; } b.x += b.vx * dt; b.y += b.vy * dt; if (Math.hypot(b.x - px, b.y - py) < b.r + 5) { b.y = 9999; hurt(); } }
        bs = bs.filter((b) => b.y < H + 30 && b.y > -40 && b.x > -30 && b.x < W + 30);
        for (const e of es) if (!(e.boss && (e.y < 100 || bossDead)) && Math.hypot(e.x - px, e.y - py) < e.r + 8) { if (!e.boss) e.hp = 0; hurt(); }
        // L3 beams / L5 sweep
        for (const bm of beams) { bm.t += dt; if (bm.t > 0 && bm.t < 0.5 && Math.abs(px - bm.x) < bm.w / 2 + 6) hurt(); }
        beams = beams.filter((bm) => bm.t < 0.55);
        if (sweep.t > -1) { sweep.t += dt; if (sweep.t > 1.1 && sweep.t < 1.6 && Math.abs(py - sweep.y) < 20) hurt(); if (sweep.t > 1.7) sweep = { y: 0, t: -1 }; }
        // pickups
        for (const p of pks) { p.y += 90 * dt; if (Math.hypot(p.x - px, p.y - py) < 28) { p.y = 9999; if (p.k === "bit") bfa.bit(!!p.v); else bfa.power(p.k); score += 25;
          if (p.k === "pow") power = Math.min(4, power + 1); else if (p.k === "shield") shield = Math.min(3, shield + 1); else if (p.k === "bomb") bombs = Math.min(5, bombs + 1);
          else { reg.push(p.v); hist.push(p.v); if (hist.length > 4) hist.shift(); bits = reg.length; const nw = wpnFor(patt()); if (nw !== lastW) { lastW = nw; bfa.equip(nw); toast = { text: `${nw} ONLINE`, sub: `${patt()} · ${COMBOS.find((q) => q.n === nw)?.d ?? ""}`, until: clock + 1.5, c: WPC[nw]! }; burst(px, py, WPC[nw]!, 18, 260); }
            if (reg.length >= 8) { const s8 = reg.join(""), z = s8.indexOf("0"), ones = z < 0 ? 8 : z, valid = ones > 0 && s8 === "1".repeat(ones) + "0".repeat(8 - ones); bombs = Math.min(5, bombs + 1); burst(px, py, "#38e8d0", 40);
              if (valid) { const sh = Math.ceil(ones / 3), dr = Math.min(3, Math.floor((8 - ones) / 2)); shield = Math.min(3, shield + sh); if (dr > 0) { drones = Math.max(drones, dr); buffT = 18; } toast = { text: `VALID MASK /${ones} = ${256 - 2 ** (8 - ones)}`, sub: `+1 bomb · +${sh} shield${dr ? ` · ${dr} drone${dr > 1 ? "s" : ""} for 18s` : ""}`, until: clock + 3, c: "#7bf15a" }; }
              else toast = { text: `BYTE ${s8} = ${parseInt(s8, 2)}`, sub: "Not a valid mask (ones, then zeros) · +1 bomb", until: clock + 2.6, c: "#ff8a8a" };
              if (valid) { unlock("mask"); if (ones === 6) unlock("slash30"); } if (gate && valid && ones === gate.n) { score += 1500; shield = Math.min(3, shield + 2); bombs = Math.min(5, bombs + 1); toast = { text: `GATE CLEARED /${24 + gate.n}`, sub: `${2 ** (8 - gate.n) - 2} hosts · +1500 · +2 shield · +1 bomb`, until: clock + 3.2, c: "#7bf15a" }; burst(px, py, "#7bf15a", 60, 400); unlock("gate"); gate = null; gateDone = true; } reg = []; bits = 0; } } } }
        pks = pks.filter((p) => p.y < H + 30);
        score = Math.round(score);
      }
      for (const f of fx) { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.985; f.vy *= 0.985; f.l -= dt; } fx = fx.filter((f) => f.l > 0);

      // ---- draw ----
      ctx.setTransform(sc, 0, 0, sc, 0, 0); ctx.save();
      if (shake > 0) ctx.translate(rnd(-1, 1) * 10 * shake, rnd(-1, 1) * 10 * shake);
      const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#03040c"); bg.addColorStop(1, `color-mix(in srgb, ${lvl.col} 14%, #060a1c)`); try { ctx.fillStyle = bg; } catch { ctx.fillStyle = "#050818"; } ctx.fillRect(-20, -20, W + 40, H + 40); drawBackdrop(lvl.col);
      ctx.fillStyle = "rgba(10,14,40,1)"; ctx.globalAlpha = 0.0; ctx.fillRect(0, 0, 1, 1); ctx.globalAlpha = 1;
      ctx.font = "13px 'JetBrains Mono',monospace"; ctx.textAlign = "center";
      for (const k of cols) { k.y += k.v * dt; if (k.y > H + 20) { k.y = -20; k.ch = Math.random() < 0.5 ? "0" : "1"; } ctx.fillStyle = "rgba(56,232,208,.09)"; ctx.fillText(k.ch, k.x, k.y); }
      for (const s of stars) { s.y += s.s * dt * (mode === "play" ? 1 : 0.3); if (s.y > H) { s.y = 0; s.x = rnd(0, W); } ctx.fillStyle = `rgba(200,220,255,${0.25 + s.r * 0.2})`; ctx.fillRect(s.x, s.y, s.r, s.r * 2.2); }
      // beams telegraph
      for (const bm of beams) { if (bm.t < 0) { ctx.strokeStyle = `rgba(255,77,109,${0.3 + 0.4 * Math.abs(Math.sin(clock * 20))})`; ctx.lineWidth = 2; ctx.setLineDash([8, 8]); ctx.beginPath(); ctx.moveTo(bm.x, 0); ctx.lineTo(bm.x, H); ctx.stroke(); ctx.setLineDash([]); } else { ctx.fillStyle = "rgba(255,90,120,.85)"; ctx.shadowColor = "#ff4d6d"; ctx.shadowBlur = 30; ctx.fillRect(bm.x - bm.w / 2, 0, bm.w, H); ctx.shadowBlur = 0; ctx.fillStyle = "#fff"; ctx.fillRect(bm.x - 4, 0, 8, H); } }
      if (sweep.t > -1) { if (sweep.t < 1.1) { ctx.strokeStyle = `rgba(193,139,255,${0.3 + 0.4 * Math.abs(Math.sin(clock * 20))})`; ctx.lineWidth = 2; ctx.setLineDash([8, 8]); ctx.beginPath(); ctx.moveTo(0, sweep.y); ctx.lineTo(W, sweep.y); ctx.stroke(); ctx.setLineDash([]); } else if (sweep.t < 1.6) { ctx.fillStyle = "rgba(193,139,255,.85)"; ctx.shadowColor = "#b565ff"; ctx.shadowBlur = 30; ctx.fillRect(0, sweep.y - 16, W, 32); ctx.shadowBlur = 0; ctx.fillStyle = "#fff"; ctx.fillRect(0, sweep.y - 3, W, 6); } }
      for (let i = 0; i < pks.length; i++) { const p = pks[i]!, q = pks[i + 1]; if (p.tr && q && q.tr === p.tr && p.y < 9000 && q.y < 9000) { ctx.strokeStyle = "rgba(160,200,255,.3)"; ctx.lineWidth = 2; ctx.setLineDash([4, 6]); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.setLineDash([]); } drawPickup(p); }
      for (const e of es) if (!e.boss) drawEnemy(e);
      if (boss && boss.hp > -9999) { drawBoss(boss, lvl.col); for (const q of es) if (q.k === "bot") drawEnemy(q); }
      for (const b of bs) { ctx.save(); ctx.shadowColor = b.col; ctx.shadowBlur = 12; const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * 1.4); g.addColorStop(0, "#fff"); g.addColorStop(0.45, b.col); g.addColorStop(1, rgba(b.col, 0.2)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 1.3, 0, 7); ctx.fill(); if (b.home) { ctx.strokeStyle = rgba(b.col, 0.8); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 1.8 + Math.sin(clock * 12) * 1.5, 0, 7); ctx.stroke(); } ctx.restore(); }
      ctx.shadowBlur = 12; for (const b of pbs) { const c = b.c ?? "#38e8d0"; ctx.shadowColor = c; ctx.fillStyle = c; const bw = b.w ?? 6, bh = b.h ?? 20;
        { const tl = b.hm ? 0.05 : 0.035; ctx.save(); ctx.globalAlpha = 0.4; ctx.strokeStyle = c; ctx.lineWidth = Math.max(2, bw * 0.7); ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * tl, b.y - b.vy * tl); ctx.stroke(); ctx.restore(); }
        if (b.hm) { ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill(); ctx.restore(); }
        else { ctx.fillRect(b.x - bw / 2, b.y - bh / 2, bw, bh); ctx.fillStyle = "#fff"; ctx.fillRect(b.x - bw / 6, b.y - bh / 2 + 1, bw / 3, bh - 2); } } ctx.shadowBlur = 0;
      for (const m of mz) { m.l -= dt; if (m.l > 0 && mode === "play") { const a = m.l / 0.09, g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 24); g.addColorStop(0, rgba(m.c, 0.9 * a)); g.addColorStop(1, rgba(m.c, 0)); ctx.fillStyle = g; ctx.fillRect(m.x - 24, m.y - 24, 48, 48); } } mz = mz.filter((m) => m.l > 0);
      if ((mode === "play" || mode === "clear") && drones > 0) { for (let k = 0; k < drones; k++) { const X = px + (k - (drones - 1) / 2) * 58, Y = py + 14 + Math.sin(clock * 4 + k) * 2; ctx.save(); ctx.translate(X, Y); ctx.shadowColor = "#9bff7a"; ctx.shadowBlur = 12; ctx.fillStyle = "#0b1226"; ctx.strokeStyle = "#9bff7a"; ctx.lineWidth = 2; ctx.beginPath(); for (let q = 0; q < 6; q++) { const an = (Math.PI / 3) * q + Math.PI / 6; ctx.lineTo(Math.cos(an) * 10, Math.sin(an) * 10); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0; ctx.fillStyle = "#9bff7a"; ctx.beginPath(); ctx.arc(0, 0, 3, 0, 7); ctx.fill(); ctx.restore(); } }
      if (mode === "play" || mode === "clear") { if (!(inv > 0 && Math.floor(clock * 14) % 2 === 0 && mode === "play")) drawPlayer(); }
      for (const f of fx) { ctx.globalAlpha = Math.max(0, Math.min(1, f.l * 1.6)); ctx.fillStyle = f.c; ctx.fillRect(f.x, f.y, f.s, f.s); } ctx.globalAlpha = 1;
      ctx.restore();
      if (clock - flashRed < 0.25) { ctx.fillStyle = `rgba(255,40,70,${0.35 * (1 - (clock - flashRed) / 0.25)})`; ctx.fillRect(0, 0, W, H); }
      // HUD
      if (mode === "play" || mode === "clear") {
        ctx.textAlign = "left"; ctx.font = "800 20px 'JetBrains Mono',monospace"; ctx.fillStyle = "#fff"; ctx.fillText(String(score).padStart(7, "0"), 14, 30);
        ctx.font = "700 11px 'JetBrains Mono',monospace"; ctx.fillStyle = lvl.col; ctx.fillText(level < 8 ? `LEVEL ${level + 1}/8 · ${lvl.name}` : `ENDLESS ${level - 7} · ${lvl.name}`, 14, 48);
        for (let i = 0; i < lives; i++) { ctx.fillStyle = "#38e8d0"; ctx.beginPath(); ctx.moveTo(W - 24 - i * 24, 16); ctx.lineTo(W - 16 - i * 24, 34); ctx.lineTo(W - 32 - i * 24, 34); ctx.closePath(); ctx.fill(); }
        ctx.textAlign = "right"; ctx.fillStyle = "#ff9a8a"; ctx.fillText(`BOMBS ${"●".repeat(bombs)}`, W - 14, 52);
        { const s8 = reg.join(""), okm = /^1*0*$/.test(s8), ones = (s8.match(/1/g) || []).length, val = parseInt(s8.padEnd(8, "0"), 2) || 0, hosts = ones >= 8 ? 1 : ones === 7 ? 2 : 2 ** (8 - ones) - 2;
          const af = W < 700 ? 15 : 12; ctx.textAlign = "left"; ctx.font = `700 ${af}px 'JetBrains Mono',monospace`; ctx.fillStyle = okm ? "#bfe9ff" : "#ff8a8a"; ctx.fillText(okm ? `IP 192.168.1.${val}/${24 + ones}` : `IP 192.168.1.${val}/??`, 14, H - 100);
          ctx.fillStyle = "rgba(233,241,255,.6)"; ctx.fillText(okm ? `MASK 255.255.255.${256 - 2 ** (8 - ones)} · ${hosts} host${hosts === 1 ? "" : "s"}` : "MASK invalid: ones must come first", 14, H - 82); ctx.textAlign = "right"; ctx.font = "700 11px 'JetBrains Mono',monospace"; }
        { const wn = wpnFor(patt()), wc = WPC[wn]!, s8 = reg.join(""), okp = /^1*0*$/.test(s8);
          ctx.textAlign = "left"; ctx.font = "800 14px 'JetBrains Mono',monospace"; ctx.fillStyle = wc; ctx.shadowColor = wc; ctx.shadowBlur = 8; ctx.fillText(`WEAPON ${wn} [${patt()}]`, 14, H - 50); ctx.shadowBlur = 0;
          ctx.font = "700 11px 'JetBrains Mono',monospace"; ctx.fillStyle = "rgba(233,241,255,.55)"; ctx.fillText("BYTE", 14, H - 14);
          for (let i = 0; i < 8; i++) { const on = i < reg.length; ctx.fillStyle = on ? (reg[i] ? "#38e8d0" : "#4a5f9a") : "rgba(255,255,255,.1)"; ctx.fillRect(56 + i * 21, H - 30, 18, 20); if (on) { ctx.fillStyle = "#050818"; ctx.font = "800 13px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.fillText(String(reg[i]), 56 + i * 21 + 9, H - 15); ctx.textAlign = "left"; } }
          ctx.font = "700 11px 'JetBrains Mono',monospace"; ctx.fillStyle = reg.length === 0 ? "rgba(233,241,255,.4)" : okp ? "#7bf15a" : "#ff8a8a"; ctx.fillText(reg.length === 0 ? "MASK: collect bits" : okp ? "MASK OK so far" : "NOT A MASK", 232, H - 15); }
        if (shield > 0 || drones > 0) { ctx.textAlign = "right"; ctx.font = "700 11px 'JetBrains Mono',monospace"; ctx.fillStyle = "#7fd8f5"; ctx.fillText(`${shield > 0 ? "SHIELD " + "◆".repeat(shield) : ""}${shield > 0 && drones > 0 ? "  " : ""}${drones > 0 ? "DRONES " + "⬢".repeat(drones) + " " + Math.ceil(buffT) + "s" : ""}`, W - 14, 88); }
        ctx.fillStyle = "rgba(233,241,255,.55)"; ctx.textAlign = "right"; ctx.fillText(`POWER ${"▲".repeat(power)}`, W - 14, 70);
        if (toast && clock < toast.until) { ctx.globalAlpha = Math.min(1, (toast.until - clock) * 2); ctx.textAlign = "center"; ctx.fillStyle = toast.c; ctx.shadowColor = toast.c; ctx.shadowBlur = 12; ctx.font = "800 22px 'JetBrains Mono',monospace"; ctx.fillText(toast.text, W / 2, gate ? 196 : boss && !bossDead && W < 700 ? 166 : 128); ctx.shadowBlur = 0; ctx.font = "700 13px 'JetBrains Mono',monospace"; ctx.fillStyle = "#fff"; ctx.fillText(toast.sub, W / 2, (gate ? 196 : boss && !bossDead && W < 700 ? 166 : 128) + 22); ctx.globalAlpha = 1; }
        if (gate && !bossSpawned) { const g = gate, tgt = "1".repeat(g.n) + "0".repeat(8 - g.n); ctx.textAlign = "center"; ctx.font = "800 14px 'JetBrains Mono',monospace"; ctx.fillStyle = "#ffd166"; ctx.shadowColor = "#ffd166"; ctx.shadowBlur = 8; ctx.fillText(`SUBNET GATE /${24 + g.n} · ${2 ** (8 - g.n) - 2} hosts · mask .${256 - 2 ** (8 - g.n)}`, W / 2, 108); ctx.shadowBlur = 0;
          for (let i = 0; i < 8; i++) { const gx = W / 2 - 88 + i * 22, got = i < reg.length, ok = got && reg[i] === Number(tgt[i]); ctx.fillStyle = got ? (ok ? "#7bf15a" : "#ff6b6b") : "rgba(255,255,255,.1)"; ctx.fillRect(gx, 118, 19, 20); ctx.strokeStyle = "rgba(255,209,102,.6)"; ctx.lineWidth = 1; ctx.strokeRect(gx + 0.5, 118.5, 18, 19); ctx.fillStyle = got ? "#050818" : "rgba(255,209,102,.85)"; ctx.font = "800 13px 'JetBrains Mono',monospace"; ctx.fillText(tgt[i]!, gx + 9.5, 133); }
          ctx.fillStyle = "rgba(255,255,255,.15)"; ctx.fillRect(W / 2 - 88, 144, 174, 4); ctx.fillStyle = "#ffd166"; ctx.fillRect(W / 2 - 88, 144, 174 * Math.max(0, g.t / g.max), 4); }
        if (btoast && clock < btoast.until) { ctx.globalAlpha = Math.min(1, (btoast.until - clock) * 2); ctx.textAlign = "center"; ctx.font = "800 15px 'JetBrains Mono',monospace"; ctx.fillStyle = "#ffd166"; ctx.shadowColor = "#ffd166"; ctx.shadowBlur = 10; ctx.fillText("★ " + btoast.text, W / 2, H - 130); ctx.shadowBlur = 0; ctx.globalAlpha = 1; }
        if (paused && mode === "play") { ctx.fillStyle = "rgba(3,6,15,.72)"; ctx.fillRect(0, 0, W, H); ctx.textAlign = "center"; ctx.fillStyle = "#38e8d0"; ctx.shadowColor = "#38e8d0"; ctx.shadowBlur = 16; ctx.font = "800 54px 'JetBrains Mono',monospace"; ctx.fillText("PAUSED", W / 2, H / 2 - 6); ctx.shadowBlur = 0; ctx.fillStyle = "#fff"; ctx.font = "700 16px 'JetBrains Mono',monospace"; ctx.fillText("Press P or Esc, or tap the game, to resume", W / 2, H / 2 + 28); }
        if (boss && !bossDead) { const fr = Math.max(0, boss.hp / boss.max), bx = W < 700 ? 14 : 110, by = W < 700 ? 100 : 62, ly = W < 700 ? 124 : 86; ctx.fillStyle = "rgba(255,255,255,.15)"; ctx.fillRect(bx, by, W - 2 * bx, 9); ctx.fillStyle = lvl.col; ctx.shadowColor = lvl.col; ctx.shadowBlur = 10; ctx.fillRect(bx, by, (W - 2 * bx) * fr, 9); ctx.shadowBlur = 0; ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.font = "800 12px 'JetBrains Mono',monospace"; ctx.fillText(lvl.boss, W / 2, ly); }
        if (clock < warnT) { ctx.textAlign = "center"; ctx.fillStyle = `rgba(255,60,80,${0.5 + 0.5 * Math.sin(clock * 14)})`; ctx.font = "800 54px 'JetBrains Mono',monospace"; ctx.fillText("WARNING", W / 2, H / 2 - 20); ctx.font = "700 20px 'JetBrains Mono',monospace"; ctx.fillStyle = "#fff"; ctx.fillText(lvl.boss, W / 2, H / 2 + 16); }
        else if (lt < 2.2 && mode === "play") { ctx.textAlign = "center"; ctx.fillStyle = `rgba(255,255,255,${Math.min(1, 2.2 - lt)})`; ctx.font = "800 34px 'JetBrains Mono',monospace"; ctx.fillText(level < 8 ? `LEVEL ${level + 1}` : `ENDLESS ${level - 7}`, W / 2, H / 2 - 20); ctx.font = "700 16px 'JetBrains Mono',monospace"; ctx.fillStyle = lvl.col; ctx.fillText(level < 8 ? lvl.name : `${lvl.name} · THREAT +${dif() * 10}%`, W / 2, H / 2 + 12); }
      }
      if (performance.now() - hudT > 160) { hudT = performance.now(); setH({ mode, score: Math.round(score), lives, bombs, level: level + 1, best: Math.max(best, Math.round(score)), time: Math.round(runTime), bits, wpn: lastW, paused }); }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", rs); removeEventListener("keydown", key); removeEventListener("keyup", key); document.removeEventListener("visibilitychange", autoPause); removeEventListener("blur", autoPause); c.removeEventListener("pointermove", ptr); c.removeEventListener("pointerdown", ptr); io.disconnect(); try { ac?.close(); } catch { /* ignore */ } };
  }, []);

  const L = LEVELS[h.level <= 8 ? h.level - 1 : (h.level - 9) % 8]!;
  return (
    <Frame eyebrow="Arcade" title="Bit Fighter: clean the network of viruses" note={null}>
      <div className="bb">
        <div className="bb-bar">
          <span><small>SCORE</small><b>{h.score.toLocaleString()}</b></span>
          <span><small>BEST</small><b>{h.best.toLocaleString()}</b></span>
          <span><small>LEVEL</small><b>{h.level <= 8 ? h.level + " / 8" : "∞ " + (h.level - 8)}</b></span>
          <span><small>LIVES</small><b>{"▲".repeat(Math.max(0, h.lives))}</b></span>
          <button className="bb-mini" onClick={() => api.current.bomb()} disabled={h.mode !== "play"}>Bomb ({h.bombs})</button>
          <button className="bb-mini" style={{ marginLeft: 0 }} onClick={() => api.current.pause()} disabled={h.mode !== "play"}>{h.paused ? "Resume" : "Pause"}</button>
          <button className="bb-mini" style={{ marginLeft: 0 }} onClick={() => setMute(!mute)} aria-pressed={mute}>{mute ? "Sound off" : "Sound on"}</button>
          <button className="bb-mini" style={{ marginLeft: 0 }} onClick={() => setMusic(!music)} aria-pressed={!music}>{music ? "Music on" : "Music off"}</button>
        </div>
        <div className="bb-stage bf-stage">
          <canvas ref={cv} aria-label="Bit Fighter game" />
          <button className="bf-tbomb" onClick={() => api.current.bomb()} disabled={h.mode !== "play" || h.paused || h.bombs <= 0} aria-label={`Use a bomb, ${h.bombs} left`}><b>BOMB</b><small>{h.bombs}</small></button>
          {h.mode !== "play" && (
            <div className={`bb-ov ${h.mode === "over" ? "bad" : ""}`}>
              {h.mode === "menu" && <><b>BIT FIGHTER</b><span>Pilot the patch-jet through <b style={{ color: "#7ff3ea" }}>8 levels</b> of viruses. Each level ends with a different boss. Beat all eight to unlock <b style={{ color: "#ffd166" }}>endless mode</b>, which gets harder every stage. Your ship fires automatically: just move.<br />Grab <b style={{ color: "#ffd166" }}>P</b> for power, <b style={{ color: "#4cc9f0" }}>S</b> for shield, <b style={{ color: "#ff4d6d" }}>B</b> for bombs. The <b style={{ color: "#38e8d0" }}>last 4 bits you collect pick your weapon</b>.</span>
                <div className="bf-diff">{(["easy", "normal", "hard"] as Diff[]).map((d) => <button key={d} className={"bb-mini" + (diff === d ? " on" : "")} aria-pressed={diff === d} onClick={() => setDiff(d)}>{d}</button>)}</div>
                <button className="lb-btn" onClick={() => api.current.start(diff)}>Launch</button><small>Mouse or touch: drag to fly · Keys: arrows/WASD · Space: bomb · P: pause</small></>}
              {h.mode === "clear" && <><b>{h.level > 8 ? `ENDLESS ${h.level - 8} CLEAR` : `LEVEL ${h.level} CLEAR`}</b><span>{L.boss} destroyed. Score {h.score.toLocaleString()}.</span><button className="lb-btn" onClick={() => api.current.next()}>{h.level === 8 ? "Finish" : h.level > 8 ? `Start endless ${h.level - 7}` : `Start level ${h.level + 1}`}</button></>}
              {h.mode === "over" && <><b>SHOT DOWN</b><span>{h.level > 8 ? `Reached endless stage ${h.level - 8}` : `Reached level ${h.level}`} · score {h.score.toLocaleString()}{h.score >= h.best && h.score > 0 ? " · new best" : ""}</span><button className="lb-btn" onClick={() => api.current.start(diff)}>Try again</button></>}
              {h.mode === "win" && <><b>NETWORK CLEAN</b><span>All eight bosses destroyed in {Math.floor(h.time / 60)}:{String(h.time % 60).padStart(2, "0")}. Final score {h.score.toLocaleString()}.</span><button className="lb-btn" onClick={() => api.current.endless()}>Enter endless mode</button><button className="lb-btn" onClick={() => api.current.start(diff)}>Play again</button></>}
            </div>
          )}
        </div>
        <div className="bf-combos" aria-label="Weapon combinations">
          <small>Weapon combos: the last 4 bits you collected</small>
          {COMBOS.map((q) => <span key={q.n} className={h.wpn === q.n ? "on" : ""} style={{ "--c": WPC[q.n] } as React.CSSProperties}><b>{q.n}</b><i>{q.p}</i><em>{q.d}</em></span>)}
          <p className="bf-note">Fill all 8 bits for a free bomb. If the byte is a valid subnet mask (ones, then zeros, like 11110000) you also get shields from the network bits and wingman drones from the host bits.</p>
        </div>
        <div className="bf-prog" aria-label="Progress">
          <small>Best score by difficulty</small>
          <div className="bf-bests">{(["easy", "normal", "hard"] as Diff[]).map((d) => <span key={d}><b>{bests[d].toLocaleString()}</b><i>{d}</i></span>)}</div>
          <small>Badges {badges.length} / {BADGES.length}</small>
          <div className="bf-badges">{BADGES.map((b) => <span key={b.id} className={badges.includes(b.id) ? "on" : ""}><b>{b.n}</b><em>{b.d}</em></span>)}</div>
        </div>
      </div>
    </Frame>
  );
}
