import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Frame } from "./LabFrame";
import { grit, Embers, orb, trail, type OrbKind } from "./gritfx";
import { Shape } from "./OrbKey";
import { dg as snd, sg, useSound } from "./dgsound";
import { battlefield, flame, enemy } from "./gamestyle";
import { EnemyShape } from "./GameKey";

/* FIREWALL SIEGE: a real-time threat-model game.
   The six STRIDE threat families attack the firewall in waves, probing for a way through. Hit the matching
   control before the probe succeeds. A browser simulation; every threat is generated randomly each run. */

const W = 1000, H = 540, WALL = 470, SX = 820, SY = 270;
type Cat = { k: string; name: string; ctl: string; col: string; what: string; items: string[] };
export const CATS: Cat[] = [
  { k: "S", name: "Spoofing", ctl: "MFA", col: "#ff4d6d", what: "pretending to be someone else", items: [
    "Stolen login token|a leaked session token lets an attacker log in as you",
    "Fake admin badge|someone claims to be an admin to get physical or system access",
    "Forged email sender|spoofed From address makes a scam look internal",
    "Cloned session cookie|a copied cookie is replayed to skip the login",
    "Phished password|a fake login page captures real credentials",
    "SIM-swap takeover|attacker moves a phone number to bypass SMS codes",
    "Deepfake voice call|a cloned voice asks help desk to reset a password",
    "Fake software update|a lookalike installer pretends to be a trusted vendor",
    "Credential stuffing|leaked passwords from other sites are tried at scale",
    "DNS spoofing|poisoned DNS sends users to an attacker's server",
    "Rogue Wi-Fi hotspot|an evil twin access point impersonates the office network",
    "API key impersonation|a stolen service key is used to act as an app",
  ] },
  { k: "T", name: "Tampering", ctl: "Signing", col: "#ffb020", what: "changing data or code", items: [
    "Edited price in request|a buyer changes the price field before checkout",
    "Tampered config file|a setting is altered to weaken security",
    "Modified API payload|request data is changed in transit",
    "Altered update package|a build is changed to carry malware",
    "Poisoned form field|bad input rewrites data in the database",
    "SQL injection|crafted input changes the database query itself",
    "Supply-chain backdoor|a trusted library is modified upstream",
    "Man-in-the-middle edit|traffic is altered between client and server",
    "Firmware implant|device firmware is rewritten to hide malware",
    "Log file rewrite|attacker edits records to hide what happened",
    "Malicious macro|an office file runs code that changes the system",
    "Training-data poisoning|bad samples teach a model the wrong thing",
  ] },
  { k: "R", name: "Repudiation", ctl: "Audit log", col: "#d56bff", what: "denying you did something", items: [
    "'I never did that' claim|a user denies a transaction they made",
    "Deleted log entries|the trail of evidence is wiped",
    "Unsigned admin action|a change with no proof of who made it",
    "Shared account abuse|many people use one login so no one is accountable",
    "Backdated record|timestamps are altered to change the story",
    "Disabled audit agent|logging is turned off before the attack",
    "Anonymous file share|data leaves with no identity attached",
    "Forged approval|a fake sign-off authorizes a payment",
    "Log flooding|noise buries the evidence of a real attack",
    "Time-stamp tampering|clocks are changed so events do not line up",
    "Unattributed API call|a request with no caller identity is accepted",
    "Insider cover-up|a staff member removes records of their access",
  ] },
  { k: "I", name: "Info disclosure", ctl: "Encryption", col: "#38e8d0", what: "leaking private data", items: [
    "Database dump request|a huge export of customer records is pulled out",
    "Secrets in error page|an error screen exposes passwords or keys",
    "Sniffed plain traffic|unencrypted traffic is read by an eavesdropper",
    "Open backup bucket|a cloud storage bucket is public by mistake",
    "Verbose stack trace|detailed errors reveal how the system works",
    "Misrouted email|sensitive data is sent to the wrong person",
    "Laptop left unlocked|an unprotected device exposes everything on it",
    "Ransomware double extortion|data is stolen first, then encrypted for pressure",
    "Exposed .git folder|source code and secrets sit on a public web path",
    "Side-channel leak|timing or power use reveals secret keys",
    "Cleartext password store|credentials saved unhashed are exposed in a breach",
    "Over-shared screenshot|a photo of a screen reveals private details",
  ] },
  { k: "D", name: "Denial of service", ctl: "Rate limit", col: "#4cc9f0", what: "knocking the service offline", items: [
    "Request flood|a wave of requests is sent to overwhelm the server",
    "Slowloris connection hog|slow half-open connections use up all slots",
    "Login-page hammering|endless login attempts drain resources",
    "Expensive query spam|requests that trigger heavy database work",
    "Botnet burst|thousands of infected devices attack at once",
    "SYN flood|half-open handshakes fill the connection table",
    "DNS amplification|small queries create huge replies aimed at the victim",
    "HTTP POST flood|slow large uploads tie up the web server",
    "Ransomware lockout|files are encrypted so services cannot run",
    "Disk filling upload|uploads fill storage until the app crashes",
    "Zip bomb file|a tiny file expands to terabytes when opened",
    "API quota exhaustion|an attacker burns a paid API limit",
  ] },
  { k: "E", name: "Elevation", ctl: "Least privilege", col: "#7bf15a", what: "gaining power you should not have", items: [
    "User to admin escalation|a normal account tricks its way into admin rights",
    "Path traversal to root|../ in a path reaches files outside the folder",
    "Stolen service account|a powerful machine account is hijacked",
    "Unpatched kernel bug|a known flaw gives full control of the system",
    "Over-permissive role|a role can do far more than it needs to",
    "Container escape|code breaks out of its sandbox onto the host",
    "Pass-the-hash|a stolen hash is reused to move between servers",
    "Misconfigured cloud role|a cloud permission allows anyone to assume admin",
    "Default admin password|a factory login is left unchanged",
    "Token scope abuse|a limited token is used to do unrelated actions",
    "Insider privilege creep|old access builds up and is never removed",
    "Zero-click remote exploit|a message triggers code execution with no user action",
  ] },
];
/* each threat family has its own silhouette so they read apart without colour: spoof ring, tamper dart, repudiation hexagon, leak sphere, DoS starburst, elevation triangle */
const KIND: OrbKind[] = ["scan", "sqli", "bot", "ok", "dos", "xss"];
type Crack = { x: number; y: number; t0: number; rays: number[][][]; rings: number[][][] };
type Shard = { poly: number[][]; x: number; y: number; vx: number; vy: number; rot: number; vr: number; l: number };
type Th = { id: number; cat: number; text: string; x: number; y: number; vx: number; state: "in" | "probe" | "through" | "dead"; t: number; chain: number[]; step: number; boss: boolean; jit: number; desc: string };
type Fx = { x: number; y: number; vx: number; vy: number; l: number; c: string };
type Hud = { health: number; score: number; wave: number; combo: number; run: boolean; over: boolean; blocked: number; missed: number[]; tip: string; cd: number[]; best: number; seen: number };
const bestGet = () => { try { return Number(localStorage.getItem("nexus-siege-best") || 0); } catch { return 0; } };
const bestSet = (n: number) => { try { localStorage.setItem("nexus-siege-best", String(n)); } catch { /* ignore */ } };
const fit = (c: HTMLCanvasElement) => { const dpr = Math.min(1.5, devicePixelRatio || 1); const r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, (r.width * H) / W * dpr); return c.width / W; };
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;

export function ThreatLive() {
  const cv = useRef<HTMLCanvasElement>(null);
  const [snOn, setSnOn] = useSound();
  const api = useRef({ start: () => {}, fire: (_i: number) => {} });
  const [h, setH] = useState<Hud>({ health: 100, score: 0, wave: 1, combo: 0, run: false, over: false, blocked: 0, missed: [0, 0, 0, 0, 0, 0], tip: "", cd: [0, 0, 0, 0, 0, 0], best: bestGet(), seen: 0 });

  useEffect(() => {
    const c = cv.current!; const ctx = c.getContext("2d")!; let sc = fit(c); const dprv = Math.min(1.5, devicePixelRatio || 1); const fz = (f: string) => f.replace(/(\d+(?:\.\d+)?)px/, (_m, n) => Math.min(Number(n) * 2, Math.max(Number(n), 7.5 / (sc / dprv))).toFixed(1) + "px");
    const rs = () => { sc = fit(c); }; addEventListener("resize", rs);
    let vis = true; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }, { threshold: 0.1 }); io.observe(c);
    let th: Th[] = [], fx: Fx[] = [], beams: { x: number; y: number; col: string; t: number }[] = [];
    const seen = new Set<string>(); let run = false, over = false, health = 100, score = 0, wave = 1, waveT = 0, combo = 0, blocked = 0, clock = 0, spawnT = 1, id = 0, tip = "", tipT = 0, flash = 0, wallFlash = 0, hudT = 0, best = bestGet(), raf = 0, last = performance.now(), bossDone = 0;
    let rubC = 0; let missed = [0, 0, 0, 0, 0, 0]; const cd = [0, 0, 0, 0, 0, 0]; let shake = 0; let misfire = -1, misfireT = 0;
    let pops: { x: number; y: number; t: string; c: string; l: number }[] = [], rings: { x: number; y: number; c: string; l: number; m: number }[] = [], banner: { t: string; c: string; l: number } | null = null, slow = 0, surged = false; const cracks: Crack[] = []; let shards: Shard[] = [], overAt = -99;
    /* The server sits under a glass dome: every hit adds a spider-web crack, and at 0% the whole pane shatters */
    const mkCrack = (): Crack => {
      const a0 = Math.random() * 6.28, r0 = Math.random() * 34, n = 8 + rnd(0, 3), base = Math.random() * 6.28;
      const rays = Array.from({ length: n }, (_, i) => { const a = base + (i / n) * 6.2832 + (Math.random() - 0.5) * 0.35, L = 46 + Math.random() * 70; const pts: number[][] = [[0, 0]]; let d = 0; while (d < L) { d += 7 + Math.random() * 9; const o = (Math.random() - 0.5) * 6; pts.push([Math.cos(a) * d - Math.sin(a) * o, Math.sin(a) * d + Math.cos(a) * o]); } return pts; });
      const rings = [16, 30, 48, 68].filter(() => Math.random() < 0.8).map((R) => rays.map((ra) => ra[Math.min(ra.length - 1, Math.max(1, Math.round(R / 12)))]!.slice()));
      return { x: Math.cos(a0) * r0, y: Math.sin(a0) * r0, t0: clock, rays, rings };
    };
    const shatter = () => {
      const ring = (n: number, r: number, j: number) => Array.from({ length: n }, (_, k) => { const a = ((k + (Math.random() - 0.5) * j) / n) * 6.2832, rr = r * (0.9 + Math.random() * 0.2); return [Math.cos(a) * rr, Math.sin(a) * rr]; });
      const r1 = ring(7, 24, 0.5), r2 = ring(12, 47, 0.6), r3 = ring(18, 74, 0.35); const polys: number[][][] = [];
      for (let k = 0; k < 7; k++) polys.push([[0, 0], r1[k]!, r1[(k + 1) % 7]!]);
      const band = (a: number[][], b: number[][]) => { const n = a.length, m = b.length; for (let k = 0; k < n; k++) { const i0 = Math.round((k / n) * m), i1 = Math.round(((k + 1) / n) * m); const poly = [a[k]!, a[(k + 1) % n]!]; for (let i = i1; i >= i0; i--) poly.push(b[i % m]!); polys.push(poly); } };
      band(r1, r2); band(r2, r3);
      shards = polys.map((p) => { const cx = p.reduce((t, q) => t + q[0]!, 0) / p.length, cy = p.reduce((t, q) => t + q[1]!, 0) / p.length; const a = Math.atan2(cy, cx), v = 70 + Math.random() * 150 + Math.hypot(cx, cy) * 1.2; return { poly: p.map((q) => [q[0]! - cx, q[1]! - cy]), x: SX + cx, y: SY + cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 50, rot: 0, vr: (Math.random() - 0.5) * 8, l: 1.6 + Math.random() * 0.7 }; });
      burst(SX, SY, "#cfeeff", 70, 420); burst(SX, SY, "#ff4d6d", 30, 300);
    };
    const em1 = new Embers(0, WALL - 24, 40, H, 12, "255,90,110"), em2 = new Embers(WALL + 30, W - 20, 40, H, 9, "90,240,225");
    const dust = Array.from({ length: 46 }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 4 + Math.random() * 10, r: 0.6 + Math.random() * 1.4 }));
    const say = (t: string, c: string) => { banner = { t, c, l: 1.6 }; };
    const lanes = [80, 150, 220, 290, 360, 430, 495];

    const burst = (x: number, y: number, col: string, n: number, sp = 200) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 30 + Math.random() * sp; fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 0.5 + Math.random() * 0.6, c: col }); } };
    const reset = () => { sg.rub(0); rubC = 0; snd.start(); th = []; fx = []; beams = []; health = 100; score = 0; wave = 1; waveT = 0; combo = 0; blocked = 0; spawnT = 0.35; pops = []; rings = []; banner = null; surged = false; slow = 0; cracks.length = 0; shards = []; overAt = -99; say("WAVE 1", "#7ff3ea"); tip = "Match the colour: press 1-6, click a threat, or tap a control"; tipT = clock + 4; over = false; run = true; missed = [0, 0, 0, 0, 0, 0]; bossDone = 0; };
    api.current.start = reset;

    const spawn = (boss = false, forced = -1) => {
      const maxCat = wave === 1 ? 3 : wave === 2 ? 5 : 6; const pool = wave === 1 ? [0, 3, 4] : wave === 2 ? [0, 1, 3, 4, 5] : [0, 1, 2, 3, 4, 5];
      const y = pick(lanes.filter((l) => !th.some((q) => q.state === "in" && Math.abs(q.y - l) < 30 && q.x < 140)));
      if (y === undefined) return;
      void maxCat;
      const cat = forced >= 0 ? forced : pick(pool);
      if (boss) {
        const chain = [rnd(0, 5), rnd(0, 5), rnd(0, 5)]; chain.forEach((v, i) => { if (i && v === chain[i - 1]) chain[i] = (v + 1) % 6; });
        th.push({ id: ++id, cat: chain[0]!, text: "ZERO-DAY EXPLOIT", x: -30, y: 270, vx: 38, state: "in", t: 0, chain, step: 0, boss: true, jit: 0, desc: "chained exploit: break all three layers in order" }); tip = "ZERO-DAY: break all three layers in order"; tipT = clock + 4; return;
      }
      const it = pick(CATS[cat]!.items).split("|"); seen.add(it[0]!); th.push({ id: ++id, cat, text: it[0]!, desc: it[1] ?? "", x: -30, y, vx: (62 + wave * 10 + Math.random() * 20) * 1.75, state: "in", t: 0, chain: [cat], step: 0, boss: false, jit: Math.random() * 6 });
    };

    const fire = (i: number, target?: Th) => {
      if (!run || over || cd[i]! > 0) return;
      const list = th.filter((q) => (q.state === "in" || q.state === "probe") && q.chain[q.step] === i).sort((a, b) => b.x - a.x);
      const t = target && list.includes(target) ? target : list[0];
      cd[i] = 0.35;
      if (!t) { sg.miss(); combo = 0; misfire = i; misfireT = clock; tip = `No ${CATS[i]!.name} threat right now. ${CATS[i]!.ctl} stops ${CATS[i]!.what}`; tipT = clock + 2.5; return; }
      sg.zap(i, !!t.boss); beams.push({ x: t.x, y: t.y, col: CATS[i]!.col, t: clock }); burst(t.x, t.y, CATS[i]!.col, t.boss ? 30 : 18); rings.push({ x: t.x, y: t.y, c: CATS[i]!.col, l: 0.45, m: 0.45 }, { x: WALL, y: t.y, c: CATS[i]!.col, l: 0.5, m: 0.5 }); shake = Math.max(shake, t.boss ? 0.3 : 0.12);
      if (t.boss) { t.step++; score += 60 * (1 + Math.floor(combo / 4)); if (t.step >= t.chain.length) { t.state = "dead"; burst(t.x, t.y, "#ffd166", 80, 400); shake = 0.5; health = Math.min(100, health + 20); score += 400; bossDone++; slow = 0.45; say("ZERO-DAY DOWN", "#ffd166"); sg.bossDown(); tip = "Zero-day neutralised +20 health"; tipT = clock + 3; } else { t.cat = t.chain[t.step]!; t.t = 0; t.state = "probe"; } return; }
      t.state = "dead"; tip = `STOPPED · ${t.text}: ${t.desc}`; tipT = clock + 3; blocked++; combo++; const pts = 10 * (1 + Math.floor(combo / 4)); score += pts; pops.push({ x: t.x, y: t.y - 34, t: `+${pts}`, c: CATS[i]!.col, l: 0.9 }); if (combo >= 4 && combo % 4 === 0) sg.streak(); if (combo >= 4 && combo % 4 === 0) say(`${combo} STREAK  x${1 + Math.floor(combo / 4)}`, "#ffd166");
    };
    api.current.fire = fire;
    const key = (e: KeyboardEvent) => { const tg = e.target as HTMLElement | null; if (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) return; if (!vis || !run) return; if (e.key >= "1" && e.key <= "6") { e.preventDefault(); fire(Number(e.key) - 1); } };
    addEventListener("keydown", key);
    /* click or tap a threat on the field: it is stopped with the control that matches its colour */
    const clickField = (e: PointerEvent) => { if (!run || over) return; const r = c.getBoundingClientRect(); const mx = ((e.clientX - r.left) / r.width) * W, my = ((e.clientY - r.top) / r.height) * H; let best: Th | null = null, bd = 64; for (const q of th) { if (q.state !== "in" && q.state !== "probe") continue; const d = Math.hypot(q.x - mx, q.y - my); if (d < bd) { bd = d; best = q; } } if (best) { e.preventDefault(); fire(best.chain[best.step]!, best); } };
    c.addEventListener("pointerdown", clickField);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const raw = Math.min(0.05, (now - last) / 1000); last = now; const dt = raw * (slow > 0 ? 0.25 : 1); slow = Math.max(0, slow - raw);
      if (!vis || document.hidden) return;
      clock += dt;
      for (let i = 0; i < 6; i++) cd[i] = Math.max(0, cd[i]! - dt);
      if (run && !over) {
        waveT += dt; if (waveT > 24) { waveT = 0; wave++; surged = false; say(`WAVE ${wave}`, "#7ff3ea"); tip = `WAVE ${wave}`; tipT = clock + 2.5; sg.wave(); if (wave % 4 === 0) { spawn(true); sg.boss(); } }
        if (!surged && waveT > 11 && wave >= 2) { surged = true; const sgi = pick(wave === 2 ? [0, 3, 4] : [0, 1, 2, 3, 4, 5]); say(`${CATS[sgi]!.name.toUpperCase()} SURGE`, CATS[sgi]!.col); sg.surge(); for (let n = 0; n < 3; n++) setTimeout(() => run && spawn(false, sgi), n * 380); }
        spawnT -= dt; if (spawnT <= 0) { spawn(); if (wave >= 3 && Math.random() < 0.3) setTimeout(() => run && spawn(), 250); spawnT = Math.max(0.3, (1.5 - wave * 0.12) * 0.58) * (0.7 + Math.random() * 0.6); }
        const probeTime = Math.max(1.5, 3.2 - wave * 0.2);
        for (const q of th) {
          if (q.state === "in") { q.x += q.vx * dt; if (q.x >= WALL - 26) { q.x = WALL - 26; q.state = "probe"; q.t = 0; wallFlash = clock; sg.probe(); } }
          else if (q.state === "probe") { q.t += dt; q.jit += dt * 14; if (q.t >= (q.boss ? probeTime * 2.4 : probeTime)) { q.state = "through"; shake = 0.4; flash = clock; combo = 0; missed[q.chain[q.step]!]!++; tip = `BREACH · ${q.text}: ${q.desc}. ${CATS[q.chain[q.step]!]!.ctl} would have stopped it`; tipT = clock + 3.5; burst(WALL, q.y, "#ff4d6d", 24); pops.push({ x: WALL - 44, y: q.y - 34, t: "BREACH", c: "#ff4d6d", l: 1 }); rings.push({ x: WALL, y: q.y, c: "#ff4d6d", l: 0.6, m: 0.6 }); slow = 0.12; sg.breach(); } }
          else if (q.state === "through") { q.x += 360 * dt; const dy = SY - q.y; q.y += dy * Math.min(1, dt * 3); if (q.x >= SX - 40) { q.state = "dead"; health -= q.boss ? 35 : 12; flash = clock; shake = 0.45; burst(SX, SY, "#ff4d6d", 36, 300); rings.push({ x: SX, y: SY, c: "#ff4d6d", l: 0.7, m: 0.7 }); while (cracks.length < Math.min(9, Math.ceil((100 - Math.max(0, health)) / 12))) cracks.push(mkCrack()); if (health > 0) sg.crack(1 - Math.max(0, health) / 100); } }
        }
        th = th.filter((q) => q.state !== "dead"); { const pc = th.reduce((s, q) => s + (q.state === "probe" ? 1 : 0), 0); if (pc !== rubC) { rubC = pc; sg.rub(pc); } }
        health = Math.min(100, health + dt * 0.4);
        if (health <= 0) { health = 0; over = true; run = false; overAt = clock; shatter(); sg.shatter(); rubC = 0; sg.rub(0); slow = 0.5; shake = 1; th = []; if (score > best) { best = Math.round(score); bestSet(best); } }
      }
      for (const f of fx) { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.98; f.vy *= 0.98; f.l -= dt; } fx = fx.filter((f) => f.l > 0);
      beams = beams.filter((b) => clock - b.t < 0.2); shake = Math.max(0, shake - dt);
      for (const sh of shards) { sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.vy += 480 * dt; sh.rot += sh.vr * dt; sh.l -= dt; }
      em1.step(dt); em2.step(dt); for (const d of dust) { d.x += d.v * dt; if (d.x > W) d.x = 0; }
      pops.forEach((p) => { p.y -= 28 * dt; p.l -= dt; }); pops = pops.filter((p) => p.l > 0); rings.forEach((r) => { r.l -= dt; }); rings = rings.filter((r) => r.l > 0);
      if (banner) { banner.l -= dt; if (banner.l <= 0) banner = null; }

      // ---- draw ----
      ctx.setTransform(sc, 0, 0, sc, 0, 0);
      ctx.save(); if (shake > 0) ctx.translate((Math.random() - 0.5) * 12 * shake, (Math.random() - 0.5) * 12 * shake);
      const bg = ctx.createLinearGradient(0, 0, W, 0); bg.addColorStop(0, "#1a0610"); bg.addColorStop(0.47, "#0a0f26"); bg.addColorStop(1, "#04121a"); ctx.fillStyle = bg; ctx.fillRect(-20, -20, W + 40, H + 40);
      ctx.strokeStyle = "rgba(138,164,208,.08)"; ctx.lineWidth = 1; for (let x = Math.ceil(WALL / 40) * 40; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); } for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(WALL, y); ctx.lineTo(W, y); ctx.stroke(); } battlefield(ctx, WALL, H, clock);
      { const g1 = ctx.createRadialGradient(140, 270, 0, 140, 270, 420); g1.addColorStop(0, "rgba(255,40,80,.16)"); g1.addColorStop(1, "rgba(255,40,80,0)"); ctx.fillStyle = g1; ctx.fillRect(0, 0, WALL, H);
        const g2 = ctx.createRadialGradient(SX, SY, 0, SX, SY, 380); g2.addColorStop(0, "rgba(40,255,220,.16)"); g2.addColorStop(1, "rgba(40,255,220,0)"); ctx.fillStyle = g2; ctx.fillRect(WALL, 0, W - WALL, H);
        ctx.fillStyle = "rgba(190,215,255,.35)"; for (const d of dust) ctx.fillRect(d.x, d.y, d.r, d.r);
        ctx.fillStyle = "rgba(60,240,220,.08)"; ctx.font = "10px 'JetBrains Mono',monospace"; ctx.textAlign = "left"; for (let i = 0; i < 14; i++) { const x = WALL + 40 + i * 36, y = ((clock * (20 + (i % 5) * 9) + i * 97) % (H + 40)) - 20; ctx.fillText(i % 2 ? "1011" : "0110", x, y); }
        em1.draw(ctx); em2.draw(ctx); }
      ctx.font = fz("700 11px 'JetBrains Mono',monospace"); ctx.textAlign = "left"; ctx.fillStyle = "rgba(255,120,140,.55)"; ctx.fillText("THE INTERNET", 18, 24); ctx.fillStyle = "rgba(100,230,220,.6)"; ctx.fillText("YOUR APPLICATION", WALL + 60, 24);
      // lane guides
      ctx.strokeStyle = "rgba(255,255,255,.04)"; for (const l of lanes) { ctx.beginPath(); ctx.moveTo(0, l); ctx.lineTo(WALL, l); ctx.stroke(); }
      // firewall
      const wf = clock - wallFlash < 0.3;
      for (let y = 40; y < H - 20; y += 26) { const hot = th.some((q) => q.state === "probe" && Math.abs(q.y - y - 13) < 40); ctx.fillStyle = hot ? `rgba(255,${80 + Math.sin(clock * 20) * 40},90,.85)` : "rgba(56,232,208,.55)"; ctx.shadowColor = hot ? "#ff4d6d" : "#38e8d0"; ctx.shadowBlur = hot ? 18 : 8; ctx.fillRect(WALL - 6, y, 12, 22); ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fillRect(WALL - 6, y, 4, 22); }
      ctx.shadowBlur = 0; ctx.save(); ctx.translate(WALL, 270); ctx.rotate(-Math.PI / 2); ctx.fillStyle = wf ? "#fff" : "rgba(233,241,255,.7)"; ctx.font = "800 15px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.fillText("FIREWALL  /  WAF", 0, -16); ctx.restore();
      { const bandG = ctx.createLinearGradient(WALL - 46, 0, WALL + 46, 0); bandG.addColorStop(0, "rgba(56,232,208,0)"); bandG.addColorStop(0.5, wf ? "rgba(255,255,255,.22)" : "rgba(56,232,208,.14)"); bandG.addColorStop(1, "rgba(56,232,208,0)"); ctx.fillStyle = bandG; ctx.fillRect(WALL - 46, 28, 92, H - 56);
        const sy = (clock * 110) % (H - 40) + 20; const sg = ctx.createLinearGradient(0, sy - 30, 0, sy + 30); sg.addColorStop(0, "rgba(160,255,245,0)"); sg.addColorStop(0.5, "rgba(160,255,245,.35)"); sg.addColorStop(1, "rgba(160,255,245,0)"); ctx.fillStyle = sg; ctx.fillRect(WALL - 8, sy - 30, 16, 60);
        ctx.strokeStyle = "rgba(56,232,208,.3)"; ctx.lineWidth = 1; for (let x = WALL + 12; x < WALL + 46; x += 11) { ctx.beginPath(); ctx.moveTo(x, 34); ctx.lineTo(x, H - 30); ctx.stroke(); } }
      // server + db
      const hc = over ? "#ff4d6d" : health > 55 ? "#22e58a" : health > 25 ? "#ffb020" : "#ff4d6d";
      ctx.globalAlpha = over ? (Math.random() < 0.12 ? 0.12 : 0.5) : 1; ctx.save(); ctx.translate(SX, SY); ctx.shadowColor = hc; ctx.shadowBlur = clock - flash < 0.3 ? 40 : 18; ctx.fillStyle = "rgba(6,12,30,.95)"; ctx.strokeStyle = hc; ctx.lineWidth = 3; ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; ctx.lineTo(Math.cos(a) * 62, Math.sin(a) * 62); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
      ctx.strokeStyle = hc; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) ctx.strokeRect(-22, -26 + i * 18, 44, 14); ctx.fillStyle = hc; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(14, -19 + i * 18, 2.2, 0, 7); ctx.fill(); }
      ctx.restore(); ctx.textAlign = "center"; ctx.fillStyle = "#e4eeff"; ctx.font = fz("700 12px 'JetBrains Mono',monospace"); ctx.fillText("APP + DATABASE", SX, SY + 86); ctx.fillStyle = hc; ctx.fillText(over ? "OFFLINE" : `${Math.round(health)}% healthy`, SX, SY + 102); ctx.globalAlpha = 1;
      ctx.strokeStyle = hc; ctx.globalAlpha = 0.5; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(SX, SY, 80, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * health) / 100); ctx.stroke(); ctx.globalAlpha = 1;
      ctx.save(); ctx.translate(SX, SY); ctx.rotate(clock * 0.4); ctx.setLineDash([10, 14]); ctx.strokeStyle = hc; ctx.globalAlpha = 0.35; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 94, 0, 7); ctx.stroke(); ctx.restore();
      if (!over) { const pr = (clock * 0.9) % 1; ctx.strokeStyle = hc; ctx.globalAlpha = (1 - pr) * 0.35; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(SX, SY, 62 + pr * 44, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
      if (!shards.length) {
        ctx.save(); ctx.translate(SX, SY); ctx.beginPath(); ctx.arc(0, 0, 74, 0, 7);
        const gl = ctx.createLinearGradient(-74, -74, 74, 74); gl.addColorStop(0, "rgba(255,255,255,.10)"); gl.addColorStop(0.45, "rgba(255,255,255,.02)"); gl.addColorStop(1, "rgba(160,220,255,.08)"); ctx.fillStyle = gl; ctx.fill();
        if (cracks.length) { ctx.fillStyle = `rgba(255,60,80,${Math.min(0.2, cracks.length * 0.022)})`; ctx.fill(); }
        ctx.strokeStyle = "rgba(200,238,255,.4)"; ctx.lineWidth = 1.5; ctx.stroke(); ctx.clip();
        ctx.fillStyle = "rgba(255,255,255,.07)"; ctx.beginPath(); ctx.moveTo(-62, -74); ctx.lineTo(-34, -74); ctx.lineTo(36, 74); ctx.lineTo(8, 74); ctx.fill(); ctx.fillStyle = "rgba(255,255,255,.04)"; ctx.beginPath(); ctx.moveTo(-18, -74); ctx.lineTo(-8, -74); ctx.lineTo(42, 74); ctx.lineTo(32, 74); ctx.fill();
        ctx.lineJoin = "round"; ctx.lineCap = "round";
        for (const c of cracks) {
          const p = Math.min(1, (clock - c.t0) / 0.28), fresh = clock - c.t0 < 0.18 ? 1 : 0; ctx.save(); ctx.translate(c.x, c.y);
          const draw = (w: number, col: string, off: number) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath();
            for (const ra of c.rays) { const k = Math.max(1, Math.ceil(p * (ra.length - 1))); ctx.moveTo(ra[0]![0]! + off, ra[0]![1]! + off); for (let i = 1; i <= k; i++) ctx.lineTo(ra[i]![0]! + off, ra[i]![1]! + off); }
            if (p > 0.55) c.rings.forEach((pts, ri) => { for (let i = 0; i < pts.length; i++) { if ((i * 7 + ri) % 5 === 0) continue; const a = pts[i]!, b = pts[(i + 1) % pts.length]!; ctx.moveTo(a[0]! + off, a[1]! + off); ctx.lineTo(b[0]! + off, b[1]! + off); } });
            ctx.stroke(); };
          draw(2.6, "rgba(0,0,0,.5)", 1.2); ctx.shadowColor = hc; ctx.shadowBlur = 6; draw(1.1 + fresh, `rgba(255,255,255,${0.78 + fresh * 0.2})`, 0); ctx.shadowBlur = 0; ctx.restore();
        }
        ctx.restore();
      } else {
        for (const sh of shards) { if (sh.l <= 0) continue; const al = Math.min(1, sh.l * 1.4); ctx.save(); ctx.translate(sh.x, sh.y); ctx.rotate(sh.rot); ctx.beginPath(); sh.poly.forEach((q, i) => (i ? ctx.lineTo(q[0]!, q[1]!) : ctx.moveTo(q[0]!, q[1]!))); ctx.closePath(); ctx.fillStyle = `rgba(170,225,255,${0.2 * al})`; ctx.fill(); ctx.strokeStyle = `rgba(255,255,255,${0.9 * al})`; ctx.lineWidth = 1.4; ctx.stroke(); ctx.strokeStyle = `rgba(255,77,109,${0.35 * al})`; ctx.lineWidth = 3; ctx.globalCompositeOperation = "lighter"; ctx.stroke(); ctx.restore(); }
      }
      // beams
      for (const b of beams) { const a = 1 - (clock - b.t) / 0.2; ctx.strokeStyle = b.col; ctx.globalAlpha = a; ctx.lineWidth = 6 * a; ctx.shadowColor = b.col; ctx.shadowBlur = 20; ctx.beginPath(); ctx.moveTo(WALL + 8, b.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.shadowBlur = 0; ctx.globalAlpha = 1; }
      // threats
      for (const q of th) {
        const cat = CATS[q.chain[q.step]!]!; const col = cat.col; const R = q.boss ? 40 : 24;
        let X = q.x, Y = q.y; if (q.state === "probe") { X += Math.sin(q.jit) * 3; Y += Math.cos(q.jit * 1.3) * 7; }
        if (q.state === "probe") { ctx.strokeStyle = "rgba(255,77,109,.55)"; ctx.lineWidth = 1.5; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(X + R, Y); ctx.lineTo(WALL, Y + (Math.random() - 0.5) * 70); ctx.stroke(); } }
        if (q.state === "in") flame(ctx, X - R * 0.5, Y, 62, col, clock);
        if (q.boss) { ctx.save(); ctx.translate(X, Y); ctx.strokeStyle = col; ctx.globalAlpha = 0.5; ctx.lineWidth = 2; ctx.setLineDash([6, 8]); ctx.lineDashOffset = -clock * 30; ctx.beginPath(); ctx.arc(0, 0, R + 18, 0, 7); ctx.stroke(); ctx.restore(); }
        enemy(ctx, q.chain[q.step]!, X, Y, R * (q.boss ? 0.62 : 0.5), col, clock);
        ctx.save(); ctx.translate(X, Y);
        ctx.fillStyle = "rgba(6,8,22,.92)"; ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(R * 0.78, -R * 0.78, q.boss ? 13 : 10, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = col; ctx.font = `800 ${q.boss ? 15 : 12}px 'JetBrains Mono',monospace`; ctx.textAlign = "center"; ctx.fillText(cat.k, R * 0.78, -R * 0.78 + (q.boss ? 5 : 4));
        if (q.state === "probe") { const tot = q.boss ? Math.max(1.5, 3.2 - wave * 0.2) * 2.4 : Math.max(1.5, 3.2 - wave * 0.2); ctx.strokeStyle = "#ff4d6d"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, R + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, q.t / tot)); ctx.stroke(); }
        ctx.restore();
        ctx.textAlign = "center"; ctx.fillStyle = "#e4eeff"; ctx.font = fz("600 11px 'JetBrains Mono',monospace"); if (sc / dprv >= 0.5) ctx.fillText(q.text, X, Y + R + 17);
        if (q.boss) { for (let s = 0; s < q.chain.length; s++) { ctx.fillStyle = s < q.step ? "rgba(255,255,255,.15)" : CATS[q.chain[s]!]!.col; ctx.beginPath(); ctx.arc(X - 22 + s * 22, Y - R - 14, s === q.step ? 8 : 5, 0, 7); ctx.fill(); } }
      }
      for (const f of fx) { ctx.globalAlpha = Math.max(0, Math.min(1, f.l * 1.6)); ctx.fillStyle = f.c; const sz = 2 + f.l * 3; ctx.fillRect(f.x - sz / 2, f.y - sz / 2, sz, sz); } ctx.globalAlpha = 1;
      for (const r of rings) { const p = 1 - r.l / r.m; ctx.strokeStyle = r.c; ctx.globalAlpha = (1 - p) * 0.8; ctx.lineWidth = 4 * (1 - p) + 1; ctx.beginPath(); ctx.arc(r.x, r.y, 8 + p * 80, 0, 7); ctx.stroke(); } ctx.globalAlpha = 1;
      for (const p of pops) { ctx.globalAlpha = Math.min(1, p.l * 2); ctx.fillStyle = p.c; ctx.font = "800 18px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.shadowColor = p.c; ctx.shadowBlur = 10; ctx.fillText(p.t, p.x, p.y); ctx.shadowBlur = 0; } ctx.globalAlpha = 1;
      ctx.restore();
      if (run && combo > 0) { ctx.textAlign = "right"; ctx.font = "800 14px 'JetBrains Mono',monospace"; ctx.fillStyle = "#ffd166"; ctx.fillText(`STREAK ${combo}  x${1 + Math.floor(combo / 4)}`, W - 18, 24); ctx.fillStyle = "rgba(255,209,102,.2)"; ctx.fillRect(W - 138, 32, 120, 5); ctx.fillStyle = "#ffd166"; ctx.fillRect(W - 138, 32, 120 * ((combo % 4) / 4), 5); }
      if (run && health < 40) { const pu = (Math.sin(clock * (health < 20 ? 9 : 5)) + 1) / 2; const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.62); vg.addColorStop(0, "rgba(255,30,60,0)"); vg.addColorStop(1, `rgba(255,30,60,${0.1 + 0.28 * pu * (1 - health / 40)})`); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H); }
      if (banner) { const age = 1.6 - banner.l; const a = Math.max(0, Math.min(1, banner.l * 2.2, age * 6 + 0.2)); ctx.save(); ctx.globalAlpha = a; ctx.translate(W / 2, 128); const k = 1 + age * 0.05; ctx.scale(k, k); ctx.font = "900 46px Orbitron,'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.shadowColor = banner.c; ctx.shadowBlur = 28; ctx.fillStyle = banner.c; ctx.fillText(banner.t, 0, 0); ctx.shadowBlur = 0; ctx.globalAlpha = a * 0.5; ctx.fillRect(-150, 16, 300, 3); ctx.restore(); }
      if (over && clock - overAt < 0.5) { ctx.fillStyle = `rgba(255,255,255,${(1 - (clock - overAt) / 0.5) * 0.45})`; ctx.fillRect(0, 0, W, H); }
      grit(ctx, W, H, { grain: 0.07, scan: 0.07, vig: 0.5 });
      void misfire; void misfireT; void bossDone;
      if (performance.now() - hudT > 160) { hudT = performance.now(); setH({ health: Math.round(health), score: Math.round(score), wave, combo, run: run || (over && clock - overAt < 1.9), over: over && clock - overAt >= 1.9, blocked, missed: [...missed], tip: clock < tipT ? tip : "", cd: [...cd], best: Math.max(best, Math.round(score)), seen: seen.size }); }
    };
    raf = requestAnimationFrame(frame);
    return () => { sg.rub(0); cancelAnimationFrame(raf); removeEventListener("resize", rs); removeEventListener("keydown", key); c.removeEventListener("pointerdown", clickField); io.disconnect(); };
  }, []);

  const worst = h.missed.indexOf(Math.max(...h.missed));
  return (
    <Frame eyebrow="Live defence" title="Firewall Siege: stop the attack in real time" note={null}>
      <div className="bb">
        <div className="bb-bar">
          <span><small>SCORE</small><b>{h.score.toLocaleString()}</b></span>
          <span><small>BEST</small><b>{h.best.toLocaleString()}</b></span>
          <span><small>WAVE</small><b>{h.wave}</b></span>
          <span><small>COMBO</small><b className={h.combo > 3 ? "hot" : ""}>{h.combo}</b></span>
          <span><small>BLOCKED</small><b>{h.blocked}</b></span>
        </div>
        <div className="bb-stage">
          <canvas ref={cv} aria-label="Firewall Siege game" />
          {!h.run && (
            <div className={`bb-ov ${h.over ? "bad" : ""}`}>
              <b>{h.over ? "BREACHED" : "FIREWALL SIEGE"}</b>
              {h.over
                ? <span>Score {h.score.toLocaleString()} · {h.blocked} threats stopped · {h.seen} of 72 breach types met · reached wave {h.wave}{h.missed[worst]! > 0 ? <><br />Most missed: <b style={{ color: CATS[worst]!.col }}>{CATS[worst]!.name}</b>. {CATS[worst]!.ctl} stops {CATS[worst]!.what}.</> : null}</span>
                : <span>Threats march at your firewall and probe for a way through. Press the control that matches their colour <b style={{ color: "#7ff3ea" }}>before the red ring fills</b>, or they slip into your app. Waves speed up, and a ZERO-DAY boss needs three different controls in order.</span>}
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
        <div className="ar-btns"><button className="lb-btn" aria-pressed={snOn} title="Turn the game sound effects on or off" onClick={() => { const v = !snOn; snd.setEnabled(v); setSnOn(v); }}>{snOn ? "Sound ON" : "Sound OFF"}</button></div>
      </div>
    </Frame>
  );
}
