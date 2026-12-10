import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Frame } from "./LabFrame";
import { grit, Embers, Smoke, orb, trail, type OrbKind } from "./gritfx";
import { OrbKey, Shape } from "./OrbKey";
import { dg as snd, ag, ft, pg, sg, useSound } from "./dgsound";
import { circuitBg, envelope, dataTrail, terminalBg, bug, chip, steelDetail } from "./gamestyle";
import { EnvKey, BugKey } from "./GameKey";

const rnd = (n: number) => Math.floor(Math.random() * n);
/* Attackers are drawn from small cached sprites once the swarm is big. Same bug and chip art as the live drawing, without the per-dot gradient cost. */
const SPR = new Map<string, HTMLCanvasElement>(); const SPZ = 36; const SPR_AT = 70;
const sprite = (key: string, draw: (c: CanvasRenderingContext2D) => void) => { let s = SPR.get(key); if (!s) { s = document.createElement("canvas"); s.width = s.height = SPZ * 2; const c = s.getContext("2d")!; c.scale(2, 2); c.translate(SPZ / 2, SPZ / 2); draw(c); SPR.set(key, s); } return s; };
const shuf = <T,>(a: readonly T[]): T[] => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = rnd(i + 1); [b[i], b[j]] = [b[j]!, b[i]!]; } return b; };
const fitCanvas = (c: HTMLCanvasElement, w: number, h: number) => { const dpr = Math.min(1.5, devicePixelRatio || 1); const r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, (r.width * h) / w * dpr); return c.width / w; };

/* ───────── Threat model game: defend the app, one threat at a time ───────── */
type NodeId = "browser" | "admin" | "api" | "db";
type Sc = { node: NodeId; cat: string; t: string; ok: string; bad: [string, string]; why: string };
const NODES: Record<NodeId, { n: string; x: number; y: number; i: string }> = { browser: { n: "Browser", x: 34, y: 20, i: "🖥️" }, admin: { n: "Admin panel", x: 34, y: 80, i: "🛠️" }, api: { n: "API", x: 62, y: 50, i: "⚙️" }, db: { n: "Database", x: 90, y: 50, i: "🗄️" } };
const SCS: Sc[] = [
  { node: "api", cat: "Spoofing", t: "Someone logs in as a real user with a leaked password.", ok: "Multi-factor login", bad: ["A bigger server", "Longer log retention"], why: "MFA means a stolen password alone is not enough." },
  { node: "db", cat: "Tampering", t: "A crafted login field rewrites the SQL query.", ok: "Parameterized queries", bad: ["HTTPS on the site", "Nightly backups"], why: "Parameters keep user input as data, never as SQL." },
  { node: "admin", cat: "Repudiation", t: "An admin deletes records, then says \"it wasn't me\".", ok: "Tamper-evident audit logs", bad: ["Stronger password rules", "CDN caching"], why: "Logs record who did what, so nobody can deny it." },
  { node: "db", cat: "Information disclosure", t: "A support account downloads every customer's data.", ok: "Role-based, least-privilege access", bad: ["Rate limiting", "Output escaping"], why: "People only get the data their job needs." },
  { node: "api", cat: "Denial of service", t: "10,000 requests a second hit the login endpoint.", ok: "Rate limiting and auto-ban", bad: ["Multi-factor login", "Audit logs"], why: "Limits keep one source from drowning everyone else." },
  { node: "admin", cat: "Elevation of privilege", t: "A normal user edits the request to say role=admin.", ok: "Server-side role checks", bad: ["HTTPS", "Output escaping"], why: "Never trust the client. The server decides who is admin." },
  { node: "browser", cat: "Tampering", t: "A comment with a <script> tag runs in other visitors' browsers.", ok: "Output escaping + CSP", bad: ["Database backups", "Rate limiting"], why: "Escaping turns the script into harmless text." },
  { node: "browser", cat: "Spoofing", t: "A session cookie is stolen on public Wi-Fi.", ok: "HTTPS + Secure and HttpOnly cookies", bad: ["Audit logs", "Parameterized queries"], why: "Encryption and cookie flags protect the session in transit." },
  { node: "api", cat: "Information disclosure", t: "An error page prints the database password and a stack trace.", ok: "Generic errors, secrets in env vars", bad: ["Faster hosting", "More servers"], why: "Users see a friendly error. Details stay in private logs." },
  { node: "db", cat: "Denial of service", t: "A report query with no limit locks up the database.", ok: "Query limits and timeouts", bad: ["Multi-factor login", "Output escaping"], why: "Caps stop one request from eating all the resources." },
  { node: "api", cat: "Tampering", t: "An order total is changed in the request before it is sent.", ok: "Recompute and validate on the server", bad: ["Hide the price field", "Compress responses"], why: "The server calculates prices. The client only displays them." },
  { node: "admin", cat: "Spoofing", t: "A phishing email imitates the admin login page.", ok: "MFA + phishing awareness", bad: ["Query timeouts", "CDN caching"], why: "MFA blunts stolen passwords. Awareness stops the click." },
];
const TG_COL: Record<string, string> = { S: "#ff4d6d", T: "#ffb020", R: "#d56bff", I: "#38e8d0", D: "#4cc9f0", E: "#7bf15a" };
const TG_KIND: Record<string, OrbKind> = { S: "scan", T: "sqli", R: "bot", I: "ok", D: "dos", E: "xss" };
const TG_KEY: [OrbKind, string, string][] = [["scan", "Spoofing", TG_COL.S!], ["sqli", "Tampering", TG_COL.T!], ["bot", "Repudiation", TG_COL.R!], ["ok", "Info disclosure", TG_COL.I!], ["dos", "Denial of service", TG_COL.D!], ["xss", "Elevation", TG_COL.E!]];
const TW = 1000, TH = 400;
type Pt = { x: number; y: number };
const NP: Record<NodeId, Pt> = { browser: { x: 340, y: 84 }, admin: { x: 340, y: 316 }, api: { x: 620, y: 200 }, db: { x: 900, y: 200 } };
const ATK: Pt = { x: 92, y: 165 };
const tgPath = (n: NodeId): Pt[] => (n === "db" ? [ATK, NP.api, NP.db] : [ATK, NP[n]]);
const along = (pts: Pt[], p: number) => {
  const segs = pts.slice(1).map((q, k) => Math.hypot(q.x - pts[k]!.x, q.y - pts[k]!.y)); const tot = segs.reduce((a, b) => a + b, 0); let d = Math.max(0, Math.min(1, p)) * tot;
  for (let k = 0; k < segs.length; k++) { if (d <= segs[k]! || k === segs.length - 1) { const f = segs[k]! ? d / segs[k]! : 0, a = pts[k]!, b = pts[k + 1]!; return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, ang: Math.atan2(b.y - a.y, b.x - a.x) }; } d -= segs[k]!; }
  return { x: pts[0]!.x, y: pts[0]!.y, ang: 0 };
};
type TgCur = { node: NodeId; k: string; t: number; T: number; st: "fly" | "rush" | "done"; ok: boolean; rt: number };
type TgG = { cur: TgCur | null; shield: Partial<Record<NodeId, number>>; hurt: Partial<Record<NodeId, number>>; onTimeout: () => void; onEnd: () => void; end: { k: "lose" | "win"; t: number } | null };

function drawNodeIcon(ctx: CanvasRenderingContext2D, id: NodeId, col: string, t: number) {
  ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = "rgba(10,18,40,.95)"; ctx.lineWidth = 2.2; ctx.lineJoin = "round";
  if (id === "browser") {
    ctx.beginPath(); ctx.roundRect(-26, -19, 52, 38, 5); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-26, -9); ctx.lineTo(26, -9); ctx.stroke();
    ctx.fillStyle = col; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-19 + i * 8, -14, 1.9, 0, 7); ctx.fill(); } ctx.globalAlpha = 0.7; ctx.fillRect(-19, -2, 30, 3); ctx.fillRect(-19, 5, 38, 3); ctx.fillRect(-19, 12, 20, 3);
  } else if (id === "admin") {
    ctx.beginPath(); ctx.moveTo(0, -25); ctx.lineTo(23, -16); ctx.lineTo(21, 6); ctx.quadraticCurveTo(14, 20, 0, 26); ctx.quadraticCurveTo(-14, 20, -21, 6); ctx.lineTo(-23, -16); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.font = "800 17px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.fillText(">_", 0, 6);
  } else if (id === "api") {
    ctx.save(); ctx.rotate(t * 0.5); ctx.beginPath(); for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.2832, r = i % 2 ? 19 : 27; i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, 7); ctx.stroke(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, 3, 0, 7); ctx.fill();
  } else {
    ctx.beginPath(); ctx.moveTo(-24, -14); ctx.lineTo(-24, 14); ctx.ellipse(0, 14, 24, 8, 0, Math.PI, 0, true); ctx.lineTo(24, -14); ctx.ellipse(0, -14, 24, 8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, 24, 8, 0, 0, Math.PI); ctx.stroke(); ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.ellipse(0, 14, 24, 8, 0, 0, Math.PI); ctx.stroke();
  }
  ctx.restore();
}

export function ThreatGame() {
  const [deck, setDeck] = useState(() => shuf(SCS).slice(0, 8)); const [i, setI] = useState(0); const [lives, setLives] = useState(3); const [score, setScore] = useState(0); const [streak, setStreak] = useState(0);
  const [opts, setOpts] = useState<string[]>([]); const [pickd, setPickd] = useState<string | null>(null); const [shown, setShown] = useState(false); const [sOn, setSOn] = useSound();
  const cv = useRef<HTMLCanvasElement>(null);
  const g = useRef<TgG>({ cur: null, shield: {}, hurt: {}, onTimeout: () => {}, onEnd: () => {}, end: null });
  const sc = deck[i]; const over = lives <= 0 || i >= deck.length;
  useEffect(() => {
    if (!sc || over) { g.current.cur = null; return; }
    setOpts(shuf([sc.ok, ...sc.bad])); setPickd(null);
    g.current.cur = { node: sc.node, k: sc.cat[0]!, t: 0, T: Math.max(9, 15 - i * 0.7), st: "fly", ok: false, rt: 0 };
  }, [i, deck]); // eslint-disable-line
  /* When the game ends, play the finale (a flood that takes the app down, or the attacker being destroyed) before the score panel appears. */
  useEffect(() => {
    const G = g.current; if (!over) { G.end = null; setShown(false); return; }
    const lose = lives <= 0; G.end = { k: lose ? "lose" : "win", t: lose ? -0.45 : 0 };
    const id = window.setTimeout(() => setShown(true), 9000); return () => window.clearTimeout(id);
  }, [over]); // eslint-disable-line
  const choose = (o: string) => {
    if (!sc || pickd) return; const cu = g.current.cur; const ok = o === sc.ok; setPickd(o);
    if (o !== "__time" && cu && cu.st === "fly") { cu.st = "rush"; cu.ok = ok; cu.rt = 0; }
    if (ok) { const tf = cu ? Math.max(0, 1 - cu.t / cu.T) : 0; setScore((s) => s + 100 + Math.round(50 * tf) + 25 * streak); setStreak((s) => s + 1); } else { setLives((l) => l - 1); setStreak(0); }
  };
  const chooseRef = useRef(choose); chooseRef.current = choose;
  g.current.onTimeout = () => chooseRef.current("__time"); g.current.onEnd = () => setShown(true);
  const restart = () => { setDeck(shuf(SCS).slice(0, 8)); setI(0); setLives(3); setScore(0); setStreak(0); g.current.shield = {}; g.current.hurt = {}; };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { const tg = e.target as HTMLElement | null; if (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) return; if (e.key === "Enter" && tg?.tagName !== "BUTTON") { nextRef.current(); return; } const n = Number(e.key); if (n >= 1 && n <= 3) { const o = optsRef.current[n - 1]; if (o) chooseRef.current(o); } };
    addEventListener("keydown", onKey); return () => removeEventListener("keydown", onKey);
  }, []);
  const optsRef = useRef<string[]>([]); optsRef.current = opts;
  const nextRef = useRef(() => {}); nextRef.current = () => { if (pickd && !over) setI(i + 1); };

  useEffect(() => {
    const c = cv.current!; const ctx = c.getContext("2d")!; let k = fitCanvas(c, TW, TH); const dprv = Math.min(1.5, devicePixelRatio || 1); const fz = (f: string) => f.replace(/(\d+(?:\.\d+)?)px/, (_m, n) => Math.max(Number(n), 8.5 / (k / dprv)).toFixed(1) + "px"); const rs = () => { k = fitCanvas(c, TW, TH); }; addEventListener("resize", rs);
    let vis = true; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }, { threshold: 0.1 }); io.observe(c);
    let clock = 0, last = performance.now(), raf = 0, shake = 0;
    let fx: { x: number; y: number; vx: number; vy: number; l: number; c: string }[] = [], rings: { x: number; y: number; c: string; l: number; m: number }[] = [], pops: { x: number; y: number; t: string; c: string; l: number }[] = [];
    const burst = (x: number, y: number, col: string, n: number, sp = 220) => { for (let q = 0; q < n; q++) { const a = Math.random() * 6.28, v = 30 + Math.random() * sp; fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 0.5 + Math.random() * 0.6, c: col }); } };
    const em = new Embers(0, TW * 0.45, 40, TH, 12, "255,100,110"), em2 = new Embers(TW * 0.45, TW, 40, TH, 8, "90,240,225");
    const ids: NodeId[] = ["browser", "admin", "api", "db"]; const smokes = Object.fromEntries(ids.map((n) => [n, new Smoke(8)])) as Record<NodeId, Smoke>; const cracks: Partial<Record<NodeId, number[][]>> = {};
    const dust = Array.from({ length: 40 }, () => ({ x: Math.random() * TW, y: Math.random() * TH, v: 4 + Math.random() * 10, r: 0.6 + Math.random() * 1.4 }));
    const WIND = 0.7;
    const mkCr = (n: NodeId) => { cracks[n] = Array.from({ length: 6 }, () => { const a = Math.random() * 6.28; return [Math.cos(a) * 6, Math.sin(a) * 6, Math.cos(a) * (22 + Math.random() * 28) + (Math.random() - 0.5) * 12, Math.sin(a) * (22 + Math.random() * 28) + (Math.random() - 0.5) * 12]; }); };
    /* finale state */
    let lastE: TgG["end"] = null, ef: Record<string, boolean> = {}, dead: Partial<Record<NodeId, number>> = {}, aDead = -1, flash = 0, spawnAcc = 0, lastImp = -9;
    let pk: { path: Pt[]; p: number; v: number; c: string; s: number; o: number }[] = [], shards: { x: number; y: number; vx: number; vy: number; a: number; va: number; s: number; l: number }[] = [];
    const aSm = new Smoke(10); const PKC = ["#ff4d6d", "#ff3d8a", "#ffb020", "#ff7a45"];
    const acr = Array.from({ length: 8 }, (_, j) => { const a = (j / 8) * 6.28 + 0.3; return [Math.cos(a) * 5, Math.sin(a) * 5 - 4, Math.cos(a) * (20 + j * 2), Math.sin(a) * (26 + j * 2)]; });
    const prog = (cu: TgCur) => { const base = cu.t < WIND ? 0 : Math.pow((cu.t - WIND) / (cu.T - WIND), 1.6) * 0.96; return cu.st === "fly" ? base : base + (1 - base) * Math.min(1, cu.rt / 0.38); };
    const arrive = (cu: TgCur, ok: boolean) => {
      const P = NP[cu.node], col = TG_COL[cu.k]!; const G = g.current;
      if (ok) { G.shield[cu.node] = clock; delete G.hurt[cu.node]; rings.push({ x: P.x, y: P.y, c: "#3dffa0", l: 0.7, m: 0.7 }, { x: P.x, y: P.y, c: col, l: 0.5, m: 0.5 }); burst(P.x - 30, P.y, col, 26); burst(P.x, P.y, "#3dffa0", 18); pops.push({ x: P.x, y: P.y - 84, t: "BLOCKED", c: "#3dffa0", l: 1.2 }); ft.stop(); }
      else { G.hurt[cu.node] = clock; delete G.shield[cu.node]; mkCr(cu.node); ag.breach(); rings.push({ x: P.x, y: P.y, c: "#ff4d6d", l: 0.7, m: 0.7 }, { x: P.x, y: P.y, c: "#ffb020", l: 0.5, m: 0.5 }); burst(P.x, P.y, "#ff4d6d", 44, 300); burst(P.x, P.y, "#ffb020", 20, 200); shake = 0.6; pops.push({ x: P.x, y: P.y - 84, t: "BREACH", c: "#ff4d6d", l: 1.2 }); }
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame); if (now - last < 12) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!vis || document.hidden) return; clock += dt;
      const G = g.current, cu = G.cur;
      if (cu) { if (cu.st === "fly") { cu.t += dt; if (cu.t >= cu.T) { cu.st = "done"; arrive(cu, false); G.onTimeout(); } } else if (cu.st === "rush") { cu.rt += dt; if (cu.rt >= 0.38) { cu.st = "done"; arrive(cu, cu.ok); } } }
      const E = G.end;
      if (E !== lastE) { lastE = E; ef = {}; dead = {}; pk = []; shards = []; aDead = -1; flash = 0; spawnAcc = 0; if (E && E.k === "win") for (const n of ids) { delete G.hurt[n]; delete cracks[n]; G.shield[n] = clock; } }
      if (E) {
        E.t += dt; const T = E.t; const once = (key: string, at: number, fn: () => void) => { if (T >= at && !ef[key]) { ef[key] = true; fn(); } };
        if (E.k === "lose" && T >= 0) {
          once("s0", 0, () => { pg.launch("dos"); ag.send("flood"); shake = Math.max(shake, 0.25); }); once("s1", 1.0, () => ag.send("flood")); once("s2", 2.0, () => ag.send("flood"));
          const DT: [NodeId, number][] = [["api", 1.2], ["browser", 1.65], ["admin", 1.9], ["db", 2.4]];
          for (const [n, d] of DT) {
            once("h" + n, d - 0.8, () => { if (G.hurt[n] === undefined) { G.hurt[n] = clock; mkCr(n); } delete G.shield[n]; });
            once("d" + n, d, () => { dead[n] = T; const P = NP[n]; rings.push({ x: P.x, y: P.y, c: "#ff4d6d", l: 0.8, m: 0.8 }, { x: P.x, y: P.y, c: "#ffb020", l: 0.55, m: 0.55 }); burst(P.x, P.y, "#ff4d6d", 50, 320); burst(P.x, P.y, "#ffb020", 24, 220); shake = 0.7; ft.crumble(); if (n === "db") { pg.down(); flash = 1; } });
          }
          const alive = ids.filter((n) => dead[n] === undefined);
          if (alive.length) { const pool: NodeId[] = alive.concat(alive.includes("db") ? ["db", "db"] : []); spawnAcc += (25 + 110 * Math.min(1, T / 2.4)) * dt; while (spawnAcc >= 1) { spawnAcc -= 1; if (pk.length < 150) pk.push({ path: tgPath(pool[rnd(pool.length)]!), p: 0, v: 1 / (0.65 + Math.random() * 0.4), c: PKC[rnd(PKC.length)]!, s: 4 + Math.random() * 4, o: (Math.random() - 0.5) * 24 }); } }
          for (const q of pk) { q.p += q.v * dt; if (q.p >= 1) { const e = q.path[q.path.length - 1]!; if (fx.length < 260) burst(e.x, e.y + q.o, q.c, 2, 130); if (clock - lastImp > 0.22) { lastImp = clock; ft.hit(); } } } pk = pk.filter((q) => q.p < 1);
        } else if (E.k === "win") {
          for (const [n, d] of [["browser", 0.2], ["admin", 0.45], ["api", 0.7], ["db", 0.95]] as [NodeId, number][]) once("b" + n, d, () => { ft.stop(); rings.push({ x: ATK.x, y: ATK.y, c: "#3dffa0", l: 0.45, m: 0.45 }); burst(ATK.x, ATK.y, "#3dffa0", 14, 200); shake = Math.max(shake, 0.15); void n; });
          once("kill", 1.7, () => {
            aDead = T; flash = 1; shake = 0.9; rings.push({ x: ATK.x, y: ATK.y, c: "#ff4d6d", l: 0.9, m: 0.9 }, { x: ATK.x, y: ATK.y, c: "#ffffff", l: 0.6, m: 0.6 }, { x: ATK.x, y: ATK.y, c: "#3dffa0", l: 0.75, m: 0.75 });
            burst(ATK.x, ATK.y, "#ff4d6d", 70, 380); burst(ATK.x, ATK.y, "#ffffff", 30, 300); burst(ATK.x, ATK.y, "#ffb020", 24, 220);
            for (let q = 0; q < 16; q++) shards.push({ x: ATK.x + (Math.random() - 0.5) * 40, y: ATK.y + (Math.random() - 0.5) * 60, vx: (Math.random() - 0.5) * 420, vy: (Math.random() - 0.5) * 420 - 40, a: Math.random() * 6.28, va: (Math.random() - 0.5) * 10, s: 6 + Math.random() * 12, l: 1.3 + Math.random() * 0.5 });
            sg.bossDown();
          });
        }
        once("end", E.k === "lose" ? 3.4 : 3.2, () => G.onEnd());
        aSm.step(dt, ATK.x, ATK.y - 20, aDead >= 0 && T < aDead + 1.6);
      }
      for (const s of shards) { s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.985; s.vy *= 0.985; s.a += s.va * dt; s.l -= dt; } shards = shards.filter((s) => s.l > 0); flash = Math.max(0, flash - dt * 2);
      for (const f of fx) { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.97; f.vy *= 0.97; f.l -= dt; } fx = fx.filter((f) => f.l > 0);
      rings.forEach((r) => { r.l -= dt; }); rings = rings.filter((r) => r.l > 0); pops.forEach((p) => { p.y -= 26 * dt; p.l -= dt; }); pops = pops.filter((p) => p.l > 0); shake = Math.max(0, shake - dt);
      em.step(dt); em2.step(dt); for (const d of dust) { d.x += d.v * dt; if (d.x > TW) d.x = 0; } for (const n of ids) smokes[n].step(dt, NP[n].x, NP[n].y - 30, G.hurt[n] !== undefined);
      // ---- draw ----
      ctx.setTransform(k, 0, 0, k, 0, 0); ctx.save(); if (shake > 0) ctx.translate((Math.random() - 0.5) * 10 * shake, (Math.random() - 0.5) * 10 * shake);
      const bg = ctx.createLinearGradient(0, 0, TW, 0); bg.addColorStop(0, "#1a0610"); bg.addColorStop(0.4, "#090e24"); bg.addColorStop(1, "#04121a"); ctx.fillStyle = bg; ctx.fillRect(-20, -20, TW + 40, TH + 40);
      const g1 = ctx.createRadialGradient(ATK.x, ATK.y, 0, ATK.x, ATK.y, 340); g1.addColorStop(0, "rgba(255,40,80,.2)"); g1.addColorStop(1, "rgba(255,40,80,0)"); ctx.fillStyle = g1; ctx.fillRect(0, 0, TW, TH);
      const g2 = ctx.createRadialGradient(NP.db.x, NP.db.y, 0, NP.db.x, NP.db.y, 340); g2.addColorStop(0, "rgba(40,255,220,.13)"); g2.addColorStop(1, "rgba(40,255,220,0)"); ctx.fillStyle = g2; ctx.fillRect(0, 0, TW, TH);
      ctx.strokeStyle = "rgba(138,164,208,.07)"; ctx.lineWidth = 1; for (let x = 0; x < TW; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, TH); ctx.stroke(); } for (let y = 0; y < TH; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(TW, y); ctx.stroke(); }
      ctx.fillStyle = "rgba(190,215,255,.35)"; for (const d of dust) ctx.fillRect(d.x, d.y, d.r, d.r); em.draw(ctx); em2.draw(ctx);
      ctx.font = fz("700 12px 'JetBrains Mono',monospace"); ctx.textAlign = "left"; ctx.fillStyle = "rgba(255,120,140,.55)"; ctx.fillText("THE INTERNET", 18, 24); ctx.fillStyle = "rgba(100,230,220,.6)"; ctx.fillText("YOUR APPLICATION", 470, 24);
      // architecture links with data flowing
      ctx.save(); ctx.setLineDash([8, 10]); ctx.lineDashOffset = -clock * 28; ctx.strokeStyle = "rgba(120,170,230,.38)"; ctx.lineWidth = 2; for (const [a, b] of [["browser", "api"], ["admin", "api"], ["api", "db"]] as [NodeId, NodeId][]) { ctx.beginPath(); ctx.moveTo(NP[a].x, NP[a].y); ctx.lineTo(NP[b].x, NP[b].y); ctx.stroke(); } ctx.restore();
      // attack route
      if (cu && cu.st !== "done") { const pts = tgPath(cu.node); ctx.save(); ctx.setLineDash([10, 8]); ctx.lineDashOffset = -clock * 60; ctx.strokeStyle = "rgba(255,77,109,.55)"; ctx.lineWidth = 2.4; ctx.shadowColor = "#ff4d6d"; ctx.shadowBlur = 8; ctx.beginPath(); pts.forEach((q, n) => (n ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.stroke(); ctx.restore(); }
      // victory beams: every node fires at the attacker
      if (E && E.k === "win" && aDead < 0) { ctx.save(); ctx.lineCap = "round"; ids.forEach((n, j) => { const d = [0.2, 0.45, 0.7, 0.95][j]!; if (E.t < d) return; ctx.globalAlpha = Math.min(1, (E.t - d) * 6) * (0.65 + 0.3 * Math.sin(clock * 38 + j)); ctx.strokeStyle = "#3dffa0"; ctx.shadowColor = "#3dffa0"; ctx.shadowBlur = 10; ctx.lineWidth = 3 + Math.sin(clock * 30 + j) * 1.2; ctx.beginPath(); ctx.moveTo(NP[n].x, NP[n].y); ctx.lineTo(ATK.x + 18, ATK.y); ctx.stroke(); }); ctx.restore(); }
      // attacker
      if (aDead < 0) { const lz = !!E && E.k === "lose" && E.t > 0, wdm = E && E.k === "win" ? Math.min(1, Math.max(0, (E.t - 0.2) / 1.5)) : 0, rate = lz ? 2.2 : 0.5;
      ctx.save(); ctx.translate(ATK.x, ATK.y);
      for (let n = 0; n < 3; n++) { const p = (clock * rate + n / 3) % 1; ctx.strokeStyle = "#ff4d6d"; ctx.globalAlpha = (1 - p) * 0.35; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 24 + p * 64, 0, 7); ctx.stroke(); } ctx.globalAlpha = 1;
      ctx.translate(Math.random() < 0.04 ? (Math.random() - 0.5) * 8 : 0, 0); if (wdm > 0) ctx.translate((Math.random() - 0.5) * 7 * wdm, (Math.random() - 0.5) * 5 * wdm); ctx.shadowColor = "#ff4d6d"; ctx.shadowBlur = 18; ctx.fillStyle = "rgba(24,4,12,.97)"; ctx.strokeStyle = "#ff4d6d"; ctx.lineWidth = 2.6; ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(0, -42); ctx.quadraticCurveTo(34, -32, 36, 10); ctx.lineTo(20, 40); ctx.lineTo(-20, 40); ctx.lineTo(-36, 10); ctx.quadraticCurveTo(-34, -32, 0, -42); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
      ctx.fillStyle = "#000"; ctx.beginPath(); ctx.ellipse(0, -4, 17, 21, 0, 0, 7); ctx.fill(); ctx.fillStyle = "#ff4d6d"; ctx.shadowColor = "#ff4d6d"; ctx.shadowBlur = 12; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 12, -9); ctx.lineTo(s * 3, -5); ctx.lineTo(s * 12, -2); ctx.closePath(); ctx.fill(); } ctx.shadowBlur = 0;
      if (wdm > 0) { ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 1.5; ctx.lineCap = "round"; for (let j = 0; j < Math.ceil(wdm * 8); j++) { const q = acr[j]!; ctx.beginPath(); ctx.moveTo(q[0]!, q[1]!); ctx.lineTo(q[2]! * 0.55 + 3, q[3]! * 0.55 - 3); ctx.lineTo(q[2]!, q[3]!); ctx.stroke(); } if (Math.random() < 0.3) { ctx.fillStyle = "rgba(255,255,255,.25)"; ctx.fillRect(-38, -40 + Math.random() * 80, 76, 3); } }
      ctx.fillStyle = "#ffb3c0"; ctx.font = fz("800 14px 'JetBrains Mono',monospace"); ctx.textAlign = "center"; ctx.fillText("ATTACKER", 0, 68); ctx.restore(); }
      aSm.draw(ctx);
      // nodes
      for (const id of ids) {
        const P = NP[id]; const isT = !!cu && cu.node === id && cu.st !== "done"; const sh = G.shield[id] !== undefined, hu = G.hurt[id] !== undefined; const dd = dead[id] !== undefined; const col = dd ? "#7a2f40" : hu ? "#ff3b5c" : sh ? "#3dffa0" : isT ? "#ff4d6d" : "#8fb4e8";
        smokes[id].draw(ctx); ctx.save(); ctx.translate(P.x, P.y); if (dd) ctx.globalAlpha = Math.random() < 0.12 ? 0.8 : 0.5;
        ctx.beginPath(); for (let n = 0; n < 6; n++) { const a = (Math.PI / 3) * n + Math.PI / 6; ctx.lineTo(Math.cos(a) * 48, Math.sin(a) * 48); } ctx.closePath(); ctx.fillStyle = hu ? "rgba(44,6,16,.96)" : "rgba(6,11,28,.96)"; ctx.shadowColor = col; ctx.shadowBlur = isT ? 28 : sh ? 22 : 8; ctx.fill(); ctx.shadowBlur = 0; ctx.lineWidth = 2.6; ctx.strokeStyle = col; ctx.stroke();
        drawNodeIcon(ctx, id, col, clock);
        if (sh) { ctx.save(); ctx.rotate(clock * 0.4); ctx.setLineDash([12, 9]); ctx.strokeStyle = "#3dffa0"; ctx.globalAlpha = 0.6; ctx.lineWidth = 2; ctx.beginPath(); for (let n = 0; n < 6; n++) { const a = (Math.PI / 3) * n; ctx.lineTo(Math.cos(a) * 60, Math.sin(a) * 60); } ctx.closePath(); ctx.stroke(); ctx.restore(); ctx.fillStyle = "rgba(61,255,160,.06)"; ctx.beginPath(); ctx.arc(0, 0, 58, 0, 7); ctx.fill(); }
        if (hu) { ctx.save(); ctx.beginPath(); for (let n = 0; n < 6; n++) { const a = (Math.PI / 3) * n + Math.PI / 6; ctx.lineTo(Math.cos(a) * 48, Math.sin(a) * 48); } ctx.closePath(); ctx.clip(); ctx.fillStyle = "rgba(255,40,60,.16)"; ctx.fillRect(-50, -50, 100, 100); ctx.lineCap = "round"; ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.shadowColor = "#ff3b5c"; ctx.shadowBlur = 5; ctx.lineWidth = 1.3; for (const q of cracks[id] ?? []) { ctx.beginPath(); ctx.moveTo(q[0]!, q[1]!); ctx.lineTo(q[2]! * 0.55 + 4, q[3]! * 0.55 - 3); ctx.lineTo(q[2]!, q[3]!); ctx.stroke(); } if (Math.random() < 0.08) { ctx.fillStyle = "rgba(255,255,255,.14)"; ctx.fillRect(-50, -50 + Math.random() * 100, 100, 3); } ctx.restore(); }
        if (isT && cu) {
          const frac = Math.max(0, 1 - cu.t / cu.T), tc = frac > 0.5 ? "#38e8d0" : frac > 0.25 ? "#ffb020" : "#ff4d6d";
          ctx.save(); ctx.rotate(clock * 0.6); ctx.strokeStyle = "#ff4d6d"; ctx.lineWidth = 3; for (let n = 0; n < 4; n++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(-58, -32); ctx.lineTo(-58, -58); ctx.lineTo(-32, -58); ctx.stroke(); } ctx.restore();
          ctx.strokeStyle = "rgba(255,255,255,.1)"; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, 70, 0, 7); ctx.stroke(); ctx.strokeStyle = tc; ctx.shadowColor = tc; ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(0, 0, 70, -Math.PI / 2, -Math.PI / 2 + 6.2832 * frac); ctx.stroke(); ctx.shadowBlur = 0;
        }
        ctx.fillStyle = hu ? "#ff9aab" : "#e4eeff"; ctx.font = fz("700 15px 'JetBrains Mono',monospace"); ctx.textAlign = "center"; ctx.fillText(id === "admin" ? "Admin panel" : id === "api" ? "API" : id === "db" ? "Database" : "Browser", 0, 74); if (dd) { ctx.fillStyle = "#ff4d6d"; ctx.font = fz("800 11px 'JetBrains Mono',monospace"); ctx.fillText("OFFLINE", 0, 92); } ctx.restore();
      }
      // flood packets (finale)
      for (const q of pk) { const a = along(q.path, q.p), b = along(q.path, Math.max(0, q.p - 0.09)); ctx.strokeStyle = q.c; ctx.globalAlpha = 0.5; ctx.lineWidth = q.s * 0.7; ctx.beginPath(); ctx.moveTo(b.x, b.y + q.o); ctx.lineTo(a.x, a.y + q.o); ctx.stroke(); ctx.globalAlpha = 1; ctx.fillStyle = q.c; ctx.fillRect(a.x - q.s / 2, a.y + q.o - q.s / 2, q.s, q.s); }
      for (const s of shards) { ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.a); ctx.globalAlpha = Math.min(1, s.l * 1.5); ctx.fillStyle = "#1a0610"; ctx.strokeStyle = "#ff4d6d"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-s.s, -s.s * 0.4); ctx.lineTo(s.s * 0.8, -s.s * 0.6); ctx.lineTo(s.s * 0.3, s.s * 0.7); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
      // the incoming attack
      if (cu && cu.st !== "done") {
        const kd = TG_KIND[cu.k]!, col = TG_COL[cu.k]!;
        if (cu.t < WIND) { const f = cu.t / WIND; orb(ctx, kd, ATK.x + 54, ATK.y - 4, 3 + 10 * f, col, clock * 1000, 0); }
        else { const pts = tgPath(cu.node), p = prog(cu), pt = along(pts, p), bk = along(pts, Math.max(0, p - 0.1)); trail(ctx, kd, bk.x, bk.y, pt.x, pt.y, col, clock * 1000); orb(ctx, kd, pt.x, pt.y, 10 + 4 * p, col, clock * 1000, pt.ang); }
      }
      for (const f of fx) { ctx.globalAlpha = Math.max(0, Math.min(1, f.l * 1.6)); ctx.fillStyle = f.c; const s = 2 + f.l * 3; ctx.fillRect(f.x - s / 2, f.y - s / 2, s, s); } ctx.globalAlpha = 1;
      for (const r of rings) { const p = 1 - r.l / r.m; ctx.strokeStyle = r.c; ctx.globalAlpha = (1 - p) * 0.8; ctx.lineWidth = 4 * (1 - p) + 1; ctx.beginPath(); ctx.arc(r.x, r.y, 10 + p * 90, 0, 7); ctx.stroke(); } ctx.globalAlpha = 1;
      for (const p of pops) { ctx.globalAlpha = Math.min(1, p.l * 2); ctx.fillStyle = p.c; ctx.font = "800 20px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.shadowColor = p.c; ctx.shadowBlur = 10; ctx.fillText(p.t, p.x, p.y); ctx.shadowBlur = 0; } ctx.globalAlpha = 1;
      if (E && E.k === "lose" && E.t > 0) { ctx.fillStyle = `rgba(255,30,60,${Math.min(1, E.t / 2.4) * (0.06 + 0.05 * Math.sin(clock * 13))})`; ctx.fillRect(-20, -20, TW + 40, TH + 40); }
      if (flash > 0) { ctx.fillStyle = E && E.k === "lose" ? `rgba(255,90,100,${flash * 0.55})` : `rgba(255,255,255,${flash * 0.6})`; ctx.fillRect(-20, -20, TW + 40, TH + 40); }
      if (E) { const t0 = E.k === "lose" ? 2.4 : 1.9; if (E.t >= t0) { const a = Math.min(1, (E.t - t0) * 2.2), c2 = E.k === "lose" ? "#ff4d6d" : "#3dffa0"; ctx.globalAlpha = a; ctx.fillStyle = "rgba(3,6,15,.78)"; ctx.fillRect(-20, TH / 2 - 44, TW + 40, 88); ctx.fillStyle = c2; ctx.shadowColor = c2; ctx.shadowBlur = 18; ctx.font = "800 40px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.fillText(E.k === "lose" ? "APP BREACHED" : "ATTACKER DESTROYED", TW / 2, TH / 2 + 4); ctx.font = fz("600 14px 'JetBrains Mono',monospace"); ctx.shadowBlur = 0; ctx.fillStyle = "rgba(233,241,255,.75)"; ctx.fillText(E.k === "lose" ? "The flood overwhelmed every defense" : "Every defense held. The attack is over", TW / 2, TH / 2 + 30); ctx.globalAlpha = 1; } }
      ctx.restore(); grit(ctx, TW, TH, { grain: 0.07, scan: 0.07, vig: 0.5 });
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", rs); io.disconnect(); };
  }, []);

  const col = sc ? TG_COL[sc.cat[0]!]! : "#ff4d6d"; const kd = sc ? TG_KIND[sc.cat[0]!]! : "scan";
  return (
    <Frame eyebrow="Threat modeling game" title="An attacker is coming for your app. Pick the right defense." note={null}>
      <div className="tg-top"><span>Score <b>{score}</b></span><span>Streak <b className={streak > 2 ? "hot" : ""}>{streak}</b></span><span>Round <b>{Math.min(i + 1, deck.length)}/{deck.length}</b></span><span className="tg-lives" aria-label={`${lives} lives`}>{"♥".repeat(Math.max(0, lives))}<i>{"♥".repeat(3 - Math.max(0, lives))}</i></span></div>
      <div className="tg-stage">
        <canvas ref={cv} className="tg-cv" aria-label="The attacker's route to your app" />
        {pickd && sc && !over && <div className="tg-dock"><p className={"lb-out " + (pickd === sc.ok ? "good" : "bad")}>{pickd === sc.ok ? "Blocked! " : pickd === "__time" ? "Too slow! " : "Breach! "}{sc.why}</p><button className="lb-btn" onClick={() => nextRef.current()}>{i + 1 >= deck.length ? "Finish" : "Next threat"} <kbd>Enter</kbd></button></div>}
      </div>
      <OrbKey items={TG_KEY} />
      {over && shown ? <div className="tr-end"><b>{score}</b><span>{lives <= 0 ? "Breached. Your app fell." : score >= 900 ? "Fortress. Excellent threat modeling." : "Survived. Review the ones you missed."}</span><button className="lb-btn" onClick={restart}>{lives <= 0 ? "Try again" : "Play again (new threats)"}</button></div> : sc && <>
        <div className="tg-card" style={{ "--c": col } as CSSProperties}><small><svg className="tg-ico" viewBox="-12 -12 24 24" aria-hidden="true"><Shape k={kd} c={col} /></svg>{sc.cat} · attacking the {NODES[sc.node].n}</small><p>{sc.t}</p></div>
        <div className="tg-opts">{opts.map((o, n) => <button key={o} data-k={n + 1} className={"lb-btn" + (pickd ? (o === sc.ok ? " ok" : o === pickd ? " red" : " ghost") : "")} onClick={() => choose(o)}>{o}</button>)}</div>
</>}
      <div className="ar-btns"><button className="lb-btn" aria-pressed={sOn} title="Turn the sound effects on or off" onClick={() => { const v = !sOn; snd.setEnabled(v); setSOn(v); }}>{sOn ? "Sound ON" : "Sound OFF"}</button></div>
    </Frame>
  );
}

/* ───────── Secure architecture: a live gauntlet of four defensive gates ───────── */
type AK = "ok" | "sql" | "xss" | "flood" | "cookie";
const GATES = [{ id: "host", n: "Edge", d: "TLS · headers · CSP" }, { id: "api", n: "API", d: "validate · limit · auth" }, { id: "db", n: "Database", d: "parameterized · least privilege" }, { id: "br", n: "Browser", d: "output escaping" }];
const GX = [250, 430, 610, 790], VX = 930;
const STOPS: Record<AK, string[]> = { ok: [], sql: ["api", "db"], xss: ["api", "host", "br"], flood: ["api"], cookie: ["host", "api"] };
const ACOL: Record<AK, string> = { ok: "#7cc8ff", sql: "#ff4d6d", xss: "#d56bff", flood: "#ff3d8a", cookie: "#ff7a45" };
const OMAP = { ok: "ok", sql: "sqli", xss: "xss", flood: "dos", cookie: "bot" } as const;
const ALAB: Record<AK, string> = { ok: "", sql: "' OR 1=1--", xss: "<script>", flood: "", cookie: "stolen session" };
const BTN2: [AK, string][] = [["sql", "SQL injection"], ["xss", "XSS script"], ["flood", "Request flood"], ["cookie", "Stolen session"]];
export function ArchGate() {
  const cv = useRef<HTMLCanvasElement>(null); const onR = useRef<Record<string, boolean>>({ host: true, api: true, db: true, br: true }); const fire = useRef<(k: AK) => void>(() => {});
  const [on, setOn] = useState<Record<string, boolean>>({ host: true, api: true, db: true, br: true }); const [st, setSt] = useState({ served: 0, blocked: 0, breach: 0 });
  onR.current = on; const [sOn, setSOn] = useSound();
  useEffect(() => {
    const c = cv.current!; const ctx = c.getContext("2d")!; let s = fitCanvas(c, 1000, 400); const rs = () => { s = fitCanvas(c, 1000, 400); }; addEventListener("resize", rs);
    type P = { x: number; y: number; k: AK; big: boolean; dead: boolean }; let ps: P[] = []; let fx: { x: number; y: number; t: number; txt: string; c: string }[] = []; let sp: { x: number; y: number; vx: number; vy: number; l: number; c: string }[] = [];
    let served = 0, blocked = 0, breach = 0, vaultHit = 0, vaultOk = 0, last = performance.now(), nOk = 0, nAt = 600, hud = 0, vis = true, raf = 0, clock = 0; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }); io.observe(c);
    const add = (k: AK, big = false) => ps.push({ x: 30, y: 60 + rnd(5) * 70, k, big, dead: false });
    fire.current = (k) => { ag.send(k); const n = k === "flood" ? 9 : 3; for (let i = 0; i < n; i++) setTimeout(() => add(k, true), i * (k === "flood" ? 70 : 260)); };
    const frame = (now: number) => { raf = requestAnimationFrame(frame); const dt = Math.min(50, now - last); last = now; if (!vis || document.hidden) return; clock += dt; nOk -= dt; nAt -= dt;
      if (nOk <= 0) { add("ok"); nOk = 260 + rnd(240); } if (nAt <= 0) { add((["sql", "xss", "flood", "cookie"] as AK[])[rnd(4)]!); nAt = 1100 + rnd(1300); }
      for (const p of ps) { const nx = p.x + (p.k === "flood" ? 360 : 280) * dt / 1000;
        for (let g = 0; g < 4; g++) if (p.x < GX[g]! && nx >= GX[g]!) { const gid = GATES[g]!.id; if (onR.current[gid] && STOPS[p.k].includes(gid)) { p.dead = true; blocked++; ag.block(); fx.push({ x: GX[g]!, y: p.y, t: clock, txt: "BLOCKED", c: "#3dffa0" }); for (let i = 0; i < 12; i++) { const a = Math.random() * 6.28, v = 40 + Math.random() * 130; sp.push({ x: GX[g]!, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 1, c: ACOL[p.k] }); } break; } }
        p.x = nx; if (!p.dead && p.x >= VX) { p.dead = true; if (p.k === "ok") { served++; vaultOk = clock; } else { breach++; vaultHit = clock; ag.breach(); fx.push({ x: VX - 30, y: p.y, t: clock, txt: "BREACH", c: "#ff4d6d" }); } } }
      ps = ps.filter((p) => !p.dead); fx = fx.filter((f) => clock - f.t < 1200); for (const q of sp) { q.x += q.vx * dt / 1000; q.y += q.vy * dt / 1000; q.l -= dt / 500; } sp = sp.filter((q) => q.l > 0);
      if (clock - hud > 250) { hud = clock; setSt({ served, blocked, breach }); }
      const prim = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#00d8c8";
      ctx.setTransform(s, 0, 0, s, 0, 0); ctx.clearRect(0, 0, 1000, 400);
      circuitBg(ctx, 1000, 400, [60, 130, 200, 270, 340], 30, VX, clock);
      GATES.forEach((g, i) => { const x = GX[i]!, live = onR.current[g.id]; const gr = ctx.createLinearGradient(x - 16, 0, x + 16, 0); gr.addColorStop(0, "#0000"); gr.addColorStop(0.5, live ? prim + "99" : "#ffffff18"); gr.addColorStop(1, "#0000"); ctx.fillStyle = gr; ctx.fillRect(x - 16, 24, 32, 352);
        ctx.strokeStyle = live ? prim : "rgba(255,255,255,.25)"; ctx.setLineDash(live ? [] : [6, 6]); ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x, 24); ctx.lineTo(x, 376); ctx.stroke(); ctx.setLineDash([]);
        ctx.textAlign = "center"; ctx.fillStyle = live ? "#fff" : "rgba(233,241,255,.45)"; ctx.font = "800 15px Inter,sans-serif"; ctx.fillText(g.n, x, 16); ctx.font = "500 10.5px Inter,sans-serif"; ctx.fillStyle = live ? prim : "rgba(233,241,255,.4)"; ctx.fillText(live ? "ON" : "OFF · click to enable", x, 392); });
      ctx.save(); ctx.globalCompositeOperation = "lighter";
      GATES.forEach((g, i) => { const x = GX[i]!, live = onR.current[g.id];
        if (live) { for (let r = 0; r < 24; r++) { const y = 26 + r * 14.5, off = (r % 2) * 9; for (let c = -1; c < 1; c++) { ctx.fillStyle = "rgba(70,150,255," + (0.16 + 0.1 * Math.sin(clock / 500 + r * 0.7 + i)) + ")"; ctx.fillRect(x - 12 + c * 18 + off, y, 16, 12); } }
          const py = 24 + ((clock / 4 + i * 90) % 352); const pg = ctx.createLinearGradient(0, py - 26, 0, py + 26); pg.addColorStop(0, "rgba(150,210,255,0)"); pg.addColorStop(0.5, "rgba(170,220,255,.5)"); pg.addColorStop(1, "rgba(150,210,255,0)"); ctx.fillStyle = pg; ctx.fillRect(x - 14, py - 26, 28, 52);
          for (let k = 0; k < 6; k++) { const ey = 376 - ((clock / 16 + k * 60 + i * 37) % 352), ex = x + Math.sin(clock / 400 + k + i) * 15; ctx.fillStyle = "rgba(150,210,255," + (0.25 + 0.5 * (ey / 376)) + ")"; ctx.fillRect(ex, ey, 2, 2); } }
        else { ctx.fillStyle = "rgba(180,190,210,.14)"; for (let k = 0; k < 7; k++) ctx.fillRect(x - 28 + k * 9, 370 - (k % 3) * 7, 8 + (k % 2) * 4, 6); } });
      ctx.restore();
      GATES.forEach((g, i) => { const x = GX[i]!, live = onR.current[g.id]; ctx.fillStyle = live ? "#7fd0ff" : "rgba(255,255,255,.3)"; for (const y of [24, 376]) { ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x + 8, y); ctx.lineTo(x, y + 8); ctx.lineTo(x - 8, y); ctx.closePath(); ctx.fill(); } });
      const vh = clock - vaultHit < 700, vo = clock - vaultOk < 300; ctx.fillStyle = vh ? "#ff4d6d" : "#0b1226"; ctx.strokeStyle = vh ? "#fff" : vo ? "#3dffa0" : "rgba(255,255,255,.4)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(VX, 120, 60, 160, 12); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#fff"; ctx.font = "700 12px Inter,sans-serif"; ctx.textAlign = "center"; ctx.fillText("YOUR", VX + 30, 190); ctx.fillText("DATA", VX + 30, 208);
      { const hot = clock - vaultHit < 700; ctx.save(); ctx.shadowColor = hot ? "#ff4d6d" : "#3dffa0"; ctx.shadowBlur = 22; ctx.strokeStyle = hot ? "#ff4d6d" : "rgba(61,255,160,.55)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(VX - 6, 114, 72, 172, 16); ctx.stroke(); ctx.restore();
        ctx.fillStyle = "rgba(255,255,255,.55)"; for (const [dx, dy] of [[8, 128], [52, 128], [8, 272], [52, 272]] as const) { ctx.beginPath(); ctx.arc(VX + dx, dy, 2.4, 0, 7); ctx.fill(); }
        ctx.strokeStyle = "rgba(233,241,255,.5)"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(VX + 30, 152, 11, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(VX + 30, 152); ctx.lineTo(VX + 30 + Math.cos(clock / 700) * 9, 152 + Math.sin(clock / 700) * 9); ctx.stroke();
        for (let k = 0; k < 4; k++) { ctx.fillStyle = Math.floor(clock / (260 + k * 90)) % 2 ? "#3dffa0" : "rgba(61,255,160,.22)"; ctx.fillRect(VX + 12 + k * 11, 246, 7, 4); } }
      ctx.font = "700 12px Inter,sans-serif"; ctx.fillStyle = "rgba(233,241,255,.6)"; ctx.textAlign = "left"; ctx.fillText("INTERNET", 8, 40);
      for (const p of ps) { const col = ACOL[p.k]; dataTrail(ctx, p.x - 46, p.y, p.x, p.y, col, clock); envelope(ctx, p.k, p.x, p.y, p.big ? 5.6 : 4.4, col, clock); ctx.fillStyle = col; if (p.k !== "ok" && ALAB[p.k] && p.x < 740) { ctx.font = "600 11px ui-monospace,monospace"; ctx.textAlign = "left"; ctx.fillText(ALAB[p.k], p.x + 10, p.y - 10); } }
      for (const q of sp) { ctx.globalAlpha = Math.max(0, q.l); ctx.fillStyle = q.c; ctx.fillRect(q.x, q.y, 3, 3); } ctx.globalAlpha = 1;
      for (const f of fx) { const a = 1 - (clock - f.t) / 1200; ctx.globalAlpha = a; ctx.fillStyle = f.c; ctx.font = "800 13px Inter,sans-serif"; ctx.textAlign = "center"; ctx.fillText(f.txt, f.x, f.y - 14 - (1 - a) * 18); } ctx.globalAlpha = 1; grit(ctx, 1000, 400, { grain: 0.11, scan: 0.06, vig: 0.55 }); };
    raf = requestAnimationFrame(frame); return () => { cancelAnimationFrame(raf); removeEventListener("resize", rs); io.disconnect(); };
  }, []);
  const clickCanvas = (e: React.MouseEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * 1000; const g = GX.findIndex((gx) => Math.abs(gx - x) < 40); if (g >= 0) { ag.gate(!onR.current[GATES[g]!.id]); setOn((o) => ({ ...o, [GATES[g]!.id]: !o[GATES[g]!.id] })); } };
  return (
    <Frame eyebrow="Live gauntlet" title="Traffic never stops. Switch gates off and watch what slips through." note={null}>
      <div className="ar-btns">{BTN2.map(([k, n]) => <button key={k} className="lb-btn red" onClick={() => fire.current(k)}>Send {n}</button>)}<button className="lb-btn" aria-pressed={sOn} title="Turn the sound effects on or off" onClick={() => { const v = !sOn; snd.setEnabled(v); setSOn(v); }}>{sOn ? "Sound ON" : "Sound OFF"}</button></div>
      <canvas ref={cv} className="ag-cv" onClick={clickCanvas} aria-label="Live traffic passing four defensive gates" />
      <EnvKey items={[["ok", "Visitor", "#7cc8ff"], ["sql", "SQL injection", "#ff4d6d"], ["xss", "XSS script", "#d56bff"], ["flood", "Request flood", "#ff3d8a"], ["cookie", "Stolen session", "#ff7a45"]]} />
      <div className="ds-stats ag-st"><div><small>Visitors served</small><b className="g">{st.served}</b></div><div><small>Attacks blocked</small><b className="y">{st.blocked}</b></div><div><small>Breaches</small><b className={st.breach ? "r" : "g"}>{st.breach}</b></div>
        <div className="ag-sw">{GATES.map((g) => <label key={g.id} className={"lb-sw" + (on[g.id] ? " on" : "")}><input type="checkbox" checked={on[g.id]} onChange={(e) => { ag.gate(e.target.checked); setOn({ ...on, [g.id]: e.target.checked }); }} /><i /><b>{g.n}</b></label>)}</div></div>
    </Frame>
  );
}

/* ───────── DoS: defend the server, click attackers to ban them ───────── */
const BK = ["sqli", "dos", "bot", "xss"] as const; const ORBC: Record<OrbKind, string> = { ok: "#38e8d0", sqli: "#ff4d6d", dos: "#ff3d8a", bot: "#ff7a45", xss: "#d56bff", scan: "#ffb020" };
type Dot = { x: number; y: number; vx: number; vy: number; src: number; bad: boolean };
const WAVES: { n: string; tip: string }[] = [{ n: "Spike", tip: "A short, brutal burst" }, { n: "Steady flood", tip: "Three loud sources. Ban them!" }, { n: "Botnet swarm", tip: "Many quiet sources. The limiter helps most" }, { n: "Pulse attack", tip: "On and off to dodge detection" }, { n: "Slow ramp", tip: "Starts gentle and keeps growing" }, { n: "Zero-day", tip: "Some attackers phase straight through the wall. Use your weapons" }, { n: "Siege", tip: "Everything hammers one wall section. Hold it!" }];
export function DosGame() {
  const cv = useRef<HTMLCanvasElement>(null); const ctl = useRef({ lim: true, run: false, shock: () => {}, reset: () => {}, weapon: "ban" }); const [lim, setLim] = useState(true); const [snOn, setSnOn] = useSound();
  const [h, setH] = useState({ health: 100, score: 0, wave: "Ready", tip: "Press Start", cd: 0, banned: 0, over: false, run: false, rate: 0, wall: 100, tc: 0, lc: 0, lq: 2, hc: 0 });
  const [weapon, setWeapon] = useState<"ban" | "tar" | "laser" | "honey">("ban"); ctl.current.weapon = weapon;
  ctl.current.lim = lim;
  useEffect(() => {
    const c = cv.current!; const ctx = c.getContext("2d")!; let s = fitCanvas(c, 1000, 420); const rs = () => { s = fitCanvas(c, 1000, 420); }; addEventListener("resize", rs);
    const SX = 900, SY = 210, LX = 690; let dots: Dot[] = []; const banned = new Set<number>(); let sp: { x: number; y: number; vx: number; vy: number; l: number; c: string }[] = []; let rings: { x: number; y: number; t: number }[] = []; let amb: { x: number; y: number; vx: number; vy: number; bad: boolean }[] = []; let pops: { x: number; y: number; t: number; txt: string; c?: string }[] = []; const banUntil = new Map<number, number>(); let curW = 0; const botSeen = new Map<number, { x: number; y: number; t: number }>(); const node = (w: number, src: number): [number, number] => w >= 5 ? [16 + (src % 4) * 30, 34 + ((src * 0.618) % 1) * 352] : w === 0 ? [30, 140 + src * 28] : w === 1 ? [26, 80 + src * 130] : w === 2 ? [16 + (src % 4) * 30, 34 + ((src * 0.618) % 1) * 352] : w === 3 ? [28, 60 + src * 60] : [22, 50 + src * 64]; const emb = new Embers(690 - 8, 690 + 8, 30, 408, 16), smk = new Smoke(11); let lastWave = "Ready"; const wallHp = [100, 100, 100, 100], wallHit = [-9, -9, -9, -9]; const SEG0 = 28, SEGH = 95.5; let repairCd = 0; let tars: { x: number; y: number; t: number; life: number }[] = [], lasers: { y: number; t: number; life: number }[] = [], honeys: { x: number; y: number; t: number; life: number }[] = []; let tcd = 0, hcd = 0; let lcds = [0, 0]; let shake = 0, lastDmg = -9; let deb: { x: number; y: number; vx: number; vy: number; r: number; vr: number; l: number; w: number; h: number; c: string }[] = []; const segOf = (y: number) => Math.max(0, Math.min(3, Math.floor((y - SEG0) / SEGH)));
    /* attacker strategy: each wave goes after the wall differently */
    const aimSeg = (src: number) => { if (wi >= 3 && curW !== 6 && Math.random() < Math.min(0.6, 0.12 * (wi - 2))) { let m = 0; for (let i = 1; i < 4; i++) if (wallHp[i]! < wallHp[m]!) m = i; return m; } if (curW === 6) return wi % 4; if (curW === 1) return src % 3 + 1; if (curW === 3) return Math.floor(Math.max(0, wt) / 2) % 4; if (curW === 4) { let m = 0; for (let i = 1; i < 4; i++) if (wallHp[i]! < wallHp[m]!) m = i; return m; } return rnd(4); };
    let health = 100, score = 0, clock = 0, wi = 0, wt = -3.2, waveName = "Ready", tip = "Press Start", cdT = 0, over = false, flash = 0, last = performance.now(), sAcc = 0, bAcc = 0, hud = 0, vis = true, raf = 0, hitT = -9999, atkRate = 0; const rateQ: number[] = []; let order = shuf(WAVES.map((_, i) => i));
    const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }); io.observe(c);
    const burst = (x: number, y: number, col: string, n: number) => { if (sp.length > 600) return; for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 40 + Math.random() * 150; sp.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 1, c: col }); } };
    const mk = (bad: boolean, src: number) => { if (bad && banned.has(src)) { bAcc++; return; } if (bad) { const [nx, ny] = node(curW, src); const y = ny + (Math.random() - 0.5) * 10; const sp_ = (200 + Math.random() * 90) * (curW === 0 ? 1.3 : curW === 1 ? 0.85 : 1); const aimY = ctl.current.lim ? SEG0 + (aimSeg(src) + 0.5) * SEGH + (Math.random() - 0.5) * 44 : SY; const a = Math.atan2(aimY - y, (ctl.current.lim ? LX : SX) - nx); botSeen.set(src, { x: nx, y: ny, t: clock }); dots.push({ x: nx, y, vx: Math.cos(a) * sp_, vy: Math.sin(a) * sp_, src, bad }); if (curW === 5 ? Math.random() < 0.12 : wi >= 5 && Math.random() < Math.min(0.15, 0.02 * (wi - 4))) { const dd = dots[dots.length - 1]! as Dot & { c?: boolean }; dd.c = true; const a3 = Math.atan2(SY - y, SX - nx); dd.vx = Math.cos(a3) * sp_ * 1.1; dd.vy = Math.sin(a3) * sp_ * 1.1; } return; }
      const y = 20 + Math.random() * 380; const sp_ = 150 + Math.random() * 60; const a = Math.atan2(SY - y, SX); dots.push({ x: -8, y, vx: Math.cos(a) * sp_, vy: Math.sin(a) * sp_, src, bad }); };
    const chunks = (x: number, y: number, n: number, cols: string[], spread: number) => { if (deb.length > 140) return; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = 60 + Math.random() * spread; deb.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 70, r: Math.random() * 6, vr: (Math.random() - 0.5) * 14, l: 1, w: 4 + Math.random() * 7, h: 3 + Math.random() * 5, c: cols[i % cols.length]! }); } };
    const breach = (sg: number) => { const y0 = SEG0 + (sg + 0.5) * SEGH; chunks(LX, y0, 36, ["#b6653c", "#7a4a2b", "#ff7a45", "#3a3f55"], 250); burst(LX, y0, "#ffd24a", 22); shake = 1; snd.wallBreak(); };
    const reset = () => { dots = []; banned.clear(); banUntil.clear(); botSeen.clear(); sp = []; health = 100; score = 0; clock = 0; wi = 0; wt = -3.2; wallHp.fill(100); repairCd = 0; over = false; sAcc = 0; bAcc = 0; cdT = 0; tars = []; lasers = []; honeys = []; tcd = 0; lcds = [0, 0]; hcd = 0; deb = []; shake = 0; hitT = -9999; flash = -9; lastDmg = -9; snd.start(); order = shuf(WAVES.map((_, i) => i)); ctl.current.run = true; };
    ctl.current.reset = reset; ctl.current.shock = () => { if (cdT > 0 || over) return; cdT = 25; shake = 1; snd.shock(); rings.push({ x: SX, y: SY, t: clock }); for (const d of dots) if (d.bad) { burst(d.x, d.y, "#ff4d6d", 4); score += 3; } dots = dots.filter((d) => !d.bad); };
    const pos = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 1000, ((e.clientY - r.top) / r.height) * 420] as const; };
    const down = (e: PointerEvent) => { if (!ctl.current.run || over) return; const [x, y] = pos(e); if (ctl.current.lim && Math.abs(x - LX) < 26 && y > SEG0 && y < SEG0 + 4 * SEGH) { const sg0 = segOf(y); if (wallHp[sg0]! < 100) { if (repairCd <= 0) { wallHp[sg0] = 100; repairCd = 1.5; pops.push({ x: LX, y: SEG0 + (sg0 + 0.5) * SEGH, t: clock, txt: "WALL REPAIRED" }); score += 5; snd.repair(); } return; } } if (ctl.current.weapon === "tar" && tcd <= 0) { tars.push({ x, y, t: clock, life: 6 }); tcd = 10; snd.tar(); shake = Math.max(shake, 0.15); return; } if (ctl.current.weapon === "laser" && lcds.some((v) => v <= 0)) { lasers.push({ y, t: clock, life: 2.4 }); lcds[lcds.findIndex((v) => v <= 0)] = 13; snd.laser(); shake = Math.max(shake, 0.5); return; } if (ctl.current.weapon === "honey" && hcd <= 0) { honeys.push({ x, y, t: clock, life: 6 }); hcd = 20; snd.honey(); return; } if ((ctl.current.weapon === "tar" && tcd > 0) || (ctl.current.weapon === "laser" && lcds.every((v) => v > 0)) || (ctl.current.weapon === "honey" && hcd > 0)) { snd.deny(); return; } if (ctl.current.weapon !== "ban") return;
      let best: Dot | null = null, bd = 28; for (const d of dots) if (d.bad) { const q = Math.hypot(d.x - x, d.y - y); if (q < bd) { bd = q; best = d; } } if (!best && ctl.current.lim && Math.abs(x - LX) < 50 && y > SEG0 && y < SEG0 + 4 * SEGH) { const sg = segOf(y); if (repairCd <= 0 && wallHp[sg]! < 100) { wallHp[sg] = 100; repairCd = 1.5; pops.push({ x: LX, y: SEG0 + (sg + 0.5) * SEGH, t: clock, txt: "WALL REPAIRED" }); score += 5; snd.repair(); } return; } if (best) { snd.ban(); shake = Math.max(shake, 0.12); banned.add(best.src); banUntil.set(best.src, clock + (curW === 2 ? 6 : 9)); let n = 0; pops.push({ x: best.x, y: best.y, t: clock, txt: "BANNED ." + best.src }); for (const d of dots) if (d.src === best.src && d.bad) { burst(d.x, d.y, "#ffd24a", 5); n++; } dots = dots.filter((d) => !(d.src === best!.src && d.bad)); score += 10 + n * 2; } };
    c.addEventListener("pointerdown", down);
    const frame = (now: number) => { raf = requestAnimationFrame(frame); const dt = Math.min(50, now - last) / 1000; last = now; if (!vis || document.hidden) return; shake = Math.max(0, shake - dt * 2.2);
      if (ctl.current.run && !over) {
        clock += dt; wt += dt; cdT = Math.max(0, cdT - dt); repairCd = Math.max(0, repairCd - dt); tcd = Math.max(0, tcd - dt); lcds = lcds.map((v) => Math.max(0, v - dt)); hcd = Math.max(0, hcd - dt); tars = tars.filter((z) => clock - z.t < z.life); lasers = lasers.filter((z) => clock - z.t < z.life); honeys = honeys.filter((z) => clock - z.t < z.life); for (let i = 0; i < 4; i++) if (wallHp[i]! > 0 && wallHp[i]! < 100) wallHp[i] = Math.min(100, wallHp[i]! + 1.5 * dt); const rest = wt > 10; const w = order[wi % order.length]!; curW = w; waveName = rest ? "Breather" : (wt < 0 ? "Get ready: " : "") + WAVES[w]!.n; tip = rest ? "Quiet moment. Legit users only. Repair the wall" : WAVES[w]!.tip;
        if (wt > 12) { wt = -3.2; wi++; if (wi % order.length === 0) order = shuf(order); }
        if (Math.random() < dt * 4.5) mk(false, 100 + rnd(8));
        if (!rest && wt >= 0) { const lvl = Math.min(6, 1 + wi * 0.45); const rateOf = (ww: number) => { let rate = 0; if (ww === 0) rate = wt < 3.5 ? 45 * lvl : 0; if (ww === 1) rate = 26 * lvl; if (ww === 2) rate = 34 * lvl; if (ww === 3) rate = Math.floor(wt) % 2 === 0 ? 70 * lvl : 4; if (ww === 4) rate = 8 + wt * 6 * lvl; if (ww === 5) rate = 36 * lvl; if (ww === 6) rate = 54 * lvl; return rate * 1.35; };
          const emit = (ww: number, mult: number) => { curW = ww; const n = dots.length > 900 ? 0 : rateOf(ww) * mult * dt; const k = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); for (let i = 0; i < k; i++) mk(true, ww === 1 ? rnd(3) : ww === 2 ? rnd(16) : ww === 5 ? rnd(10) : rnd(6)); };
          emit(w, 1); if (wi >= 4) { const w2 = order[(wi + 1) % order.length]!; if (w2 !== w) { emit(w2, Math.min(0.6, 0.15 * (wi - 3))); tip = "Second front: " + WAVES[w2]!.n + " joins the attack"; } } curW = w; }
        for (const d of dots) { const slow = d.bad && tars.some((z) => Math.hypot(d.x - z.x, d.y - z.y) < 95) ? 0.3 : 1; d.x += d.vx * dt * slow; d.y += d.vy * dt * slow; if (!(d as Dot & { c?: boolean }).c && d.x >= LX) { (d as Dot & { c?: boolean }).c = true; if (ctl.current.lim) { const sg = segOf(d.y); if (wallHp[sg]! > 0 && (d.bad ? Math.random() < 0.93 - 0.3 * (1 - wallHp[sg]! / 100) : Math.random() < 0.07)) { burst(LX, d.y, d.bad ? "#fff" : "#38e8d0", d.bad ? 6 : 3); (d as Dot & { z?: boolean }).z = true; if (d.bad) { for (let k = 0; k < 4; k++) sp.push({ x: LX, y: d.y, vx: -20 + Math.random() * 90, vy: (Math.random() - 0.5) * 130, l: 1, c: "#b6653c" }); bAcc++; wallHp[sg] = Math.max(0, wallHp[sg]! - 1.25); wallHit[sg] = clock; snd.wallHit(); shake = Math.max(shake, 0.16); chunks(LX, d.y, 2, ["#8d97a8", "#4b5568", "#b6653c"], 90); if (wallHp[sg]! <= 0) { pops.push({ x: LX - 40, y: SEG0 + (sg + 0.5) * SEGH, t: clock, txt: "WALL BREACHED!", c: "#ff4d6d" }); breach(sg); } } else score = Math.max(0, score - 1); } } if (d.bad && !(d as Dot & { z?: boolean }).z) { const sp2 = Math.hypot(d.vx, d.vy), a2 = Math.atan2(SY - d.y, SX - d.x); d.vx = Math.cos(a2) * sp2; d.vy = Math.sin(a2) * sp2; } } }
        for (const l of lasers) { const hx = Math.min(1000, (clock - l.t) * 3000); if (hx < 1000 || Math.random() < dt * 20) sp.push({ x: hx < 1000 ? hx : Math.random() * 1000, y: l.y + (Math.random() - 0.5) * 60, vx: -60 - Math.random() * 120, vy: (Math.random() - 0.5) * 180, l: 1, c: "#bff" }); }
        for (const d of dots) { if (!d.bad || (d as Dot & { z?: boolean }).z) continue; for (const l of lasers) if (Math.abs(d.y - l.y) < 58 && d.x < (clock - l.t) * 3000) { burst(d.x, d.y, "#8ff", 8); score += 4; snd.zap(); (d as Dot & { z?: boolean }).z = true; break; } if ((d as Dot & { z?: boolean }).z) continue; for (const h of honeys) { const dd = Math.hypot(h.x - d.x, h.y - d.y); if (dd < 16) { burst(d.x, d.y, "#ffb020", 5); score += 4; (d as Dot & { z?: boolean }).z = true; break; } if (dd < 170) { const sp3 = Math.hypot(d.vx, d.vy), a4 = Math.atan2(h.y - d.y, h.x - d.x); d.vx = Math.cos(a4) * sp3; d.vy = Math.sin(a4) * sp3; (d as Dot & { c?: boolean }).c = true; break; } } }
        let hit = 0; for (const d of dots) { if ((d as Dot & { z?: boolean }).z) continue; if (Math.hypot(d.x - SX, d.y - SY) < 38) { (d as Dot & { z?: boolean }).z = true; if (d.bad) { hit++; burst(d.x, d.y, "#ff4d6d", 3); } else { sAcc++; score += 1; } } }
        if (hit) { health -= hit * 1.3; flash = clock; hitT = clock; shake = Math.max(shake, Math.min(0.9, 0.3 + hit * 0.12)); snd.hurt(); burst(SX + (Math.random() - 0.5) * 60, SY + (Math.random() - 0.5) * 60, "#ff8a8a", 6); chunks(SX, SY, 4, ["#ff4d6d", "#ffb0b0", "#3a3f55"], 170); if (clock - lastDmg > 0.3) { lastDmg = clock; pops.push({ x: SX - 30, y: SY - 52, t: clock, txt: "-" + (hit * 1.3).toFixed(1) + "% SERVER", c: "#ff4d6d" }); } } else if (clock - hitT > 1.2) health = Math.min(100, health + 2.5 * dt);
        dots = dots.filter((d) => !(d as Dot & { z?: boolean }).z && d.x < 1010); rateQ.push(clock); while (rateQ.length && clock - rateQ[0]! > 1) rateQ.shift(); atkRate = dots.filter((d) => d.bad).length;
        score += dt * 5; if (health <= 0) { over = true; health = 0; ctl.current.run = false; chunks(SX, SY, 70, ["#ff4d6d", "#ffd24a", "#3a3f55", "#ff7a45"], 400); burst(SX, SY, "#ffd24a", 60); shake = 1.3; snd.over(); }
      }
      for (const q of sp) { q.x += q.vx * dt; q.y += q.vy * dt; q.l -= dt * 2; } sp = sp.filter((q) => q.l > 0); for (const q of deb) { q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 520 * dt; q.r += q.vr * dt; q.l -= dt * 0.8; } deb = deb.filter((q) => q.l > 0 && q.y < 440); rings = rings.filter((r) => clock - r.t < 1);
      if (performance.now() - hud > 200) { hud = performance.now(); setH({ health: Math.round(health), score: Math.round(score), wave: waveName, tip, cd: Math.ceil(cdT), banned: banned.size, over, run: ctl.current.run, rate: atkRate, wall: Math.round(wallHp.reduce((a, b) => a + b, 0) / 4), tc: Math.ceil(tcd), lc: lcds.some((v) => v > 0) ? Math.ceil(Math.min(...lcds.filter((v) => v > 0))) : 0, lq: lcds.filter((v) => v <= 0).length, hc: Math.ceil(hcd) }); }
      const prim = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#00d8c8";
      ctx.setTransform(s, 0, 0, s, 0, 0); ctx.clearRect(0, 0, 1000, 420); if (shake > 0) { const m = Math.min(1.2, shake), a = m * m * 14 + m * 3; ctx.translate((Math.random() - 0.5) * a, (Math.random() - 0.5) * a); }
      { if (ctl.current.run) banUntil.forEach((t, k) => { if (clock >= t) { banUntil.delete(k); banned.delete(k); const b = botSeen.get(k); if (b) pops.push({ x: b.x + 70, y: b.y, t: clock, txt: "BOT BACK ONLINE" }); } }); /* backdrop: lanes, glow around the server, direction cue, and demo traffic while idle */
        terminalBg(ctx, 1000, 420, clock); const gl = ctx.createRadialGradient(SX, SY, 10, SX, SY, 230); gl.addColorStop(0, "rgba(61,255,160,.10)"); gl.addColorStop(1, "rgba(61,255,160,0)"); ctx.fillStyle = gl; ctx.fillRect(SX - 230, 0, 330, 420);
        
        ctx.fillStyle = "rgba(233,241,255,.38)"; ctx.font = "700 12px ui-monospace,monospace"; ctx.textAlign = "left"; ctx.fillText("INCOMING TRAFFIC  \u2192", 16, 408);
        ctx.textAlign = "right"; ctx.fillText("PROTECTED ZONE", 984, 408); ctx.textAlign = "left";
        if (!ctl.current.run) { if (Math.random() < dt * 5) { const y = 30 + Math.random() * 360, bad = Math.random() < 0.28, v = 120 + Math.random() * 60, an = Math.atan2(SY - y, SX); amb.push({ x: -8, y, vx: Math.cos(an) * v, vy: Math.sin(an) * v, bad }); } } else amb = [];
        amb.forEach((d) => { d.x += d.vx * dt; d.y += d.vy * dt; }); amb = amb.filter((d) => d.x < LX);
        amb.forEach((d) => { ctx.globalAlpha = 0.5; if (d.bad) bug(ctx, 0, d.x, d.y, 3.8, "#ff4d6d", clock, Math.atan2(d.vy, d.vx)); else chip(ctx, d.x, d.y, 3.2, "#38e8d0", clock); }); ctx.globalAlpha = 1; }
      { // grit: limiter barrier, attacker glow, radar sweep
        if (ctl.current.lim) { const fl = 0.10 + 0.05 * Math.sin(clock * 9 + Math.sin(clock * 31)); const bg2 = ctx.createLinearGradient(LX - 26, 0, LX + 26, 0); bg2.addColorStop(0, "rgba(255,122,69,0)"); bg2.addColorStop(0.5, `rgba(255,122,69,${fl + 0.08})`); bg2.addColorStop(1, "rgba(255,122,69,0)"); ctx.fillStyle = bg2; ctx.fillRect(LX - 26, 24, 52, 386); }
        if (dots.length < 160) for (const d of dots) if (d.bad) { ctx.fillStyle = "rgba(255,77,109,.16)"; ctx.beginPath(); ctx.arc(d.x, d.y, 14, 0, 7); ctx.fill(); }
        botSeen.forEach((b, k) => { const age = clock - b.t; const off = banned.has(k); ctx.save(); ctx.globalAlpha = off ? 0.55 : age < 0.8 ? 1 : 0.6; ctx.shadowColor = off ? "#888" : "#ff4d6d"; ctx.shadowBlur = off ? 0 : 10; ctx.fillStyle = off ? "#161a26" : "#2a0f18"; ctx.strokeStyle = off ? "#7a8199" : "#ff4d6d"; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(b.x - 10, b.y - 8, 20, 16, 4); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(b.x, b.y - 8); ctx.lineTo(b.x, b.y - 13); ctx.stroke(); ctx.shadowBlur = 0; ctx.fillStyle = off ? "#7a8199" : "#ffd24a"; ctx.fillRect(b.x - 6, b.y - 3, 4, 4); ctx.fillRect(b.x + 2, b.y - 3, 4, 4); if (off) { const left = Math.max(0, Math.ceil((banUntil.get(k) ?? 0) - clock)); ctx.fillStyle = "#ffd24a"; ctx.font = "700 12px ui-monospace,monospace"; ctx.textAlign = "left"; ctx.fillText("BANNED " + left + "s", b.x + 16, b.y + 4); } ctx.restore(); });
        if (ctl.current.run && !over) { const ang = clock * 1.6; ctx.fillStyle = "rgba(61,255,160,.10)"; ctx.beginPath(); ctx.moveTo(SX, SY); ctx.arc(SX, SY, 78, ang, ang + 0.7); ctx.closePath(); ctx.fill(); ctx.strokeStyle = "rgba(61,255,160,.18)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(SX, SY, 78, 0, 7); ctx.stroke(); } }
      if (!ctl.current.lim) { ctx.strokeStyle = "rgba(255,255,255,.25)"; ctx.setLineDash([8, 7]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(LX, 28); ctx.lineTo(LX, 410); ctx.stroke(); ctx.setLineDash([]); } else for (let i = 0; i < 4; i++) { const y0 = SEG0 + i * SEGH + 3, hh = SEGH - 6, hp = wallHp[i]!, x0 = LX - 10, ww = 20; const col = hp <= 0 ? "#ff4d6d" : hp < 35 ? "#ff7a45" : hp < 65 ? "#ffd24a" : prim;
          ctx.save(); ctx.beginPath(); ctx.roundRect(x0, y0, ww, hh, 4); ctx.clip(); ctx.fillStyle = "rgba(8,14,30,.9)"; ctx.fillRect(x0, y0, ww, hh);
          if (hp > 0) { ctx.globalAlpha = 0.42; ctx.fillStyle = col; ctx.fillRect(x0, y0 + hh * (1 - hp / 100), ww, hh * hp / 100); ctx.globalAlpha = 1; steelDetail(ctx, x0, y0, ww, hh, hp);
            if (hp < 55) { ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x0 + 3, y0 + hh * 0.3); ctx.lineTo(x0 + 10, y0 + hh * 0.42); ctx.lineTo(x0 + 6, y0 + hh * 0.55); ctx.lineTo(x0 + 17, y0 + hh * 0.7); ctx.stroke(); } }
          else { ctx.strokeStyle = "rgba(255,77,109,.55)"; ctx.lineWidth = 3; for (let k = -hh; k < hh + ww; k += 14) { ctx.beginPath(); ctx.moveTo(x0, y0 + k); ctx.lineTo(x0 + ww, y0 + k - ww); ctx.stroke(); } }
          if (clock - wallHit[i]! < 0.12) { ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.fillRect(x0, y0, ww, hh); } ctx.restore();
          ctx.strokeStyle = hp <= 0 ? "#ff4d6d" : col; ctx.lineWidth = 2; ctx.shadowColor = col; ctx.shadowBlur = hp <= 0 ? 12 + 6 * Math.sin(clock * 8) : 6; ctx.beginPath(); ctx.roundRect(x0, y0, ww, hh, 4); ctx.stroke(); ctx.shadowBlur = 0;
          if (hp < 65) { ctx.textAlign = "left"; ctx.font = "800 11px ui-monospace,monospace"; ctx.fillStyle = col; ctx.fillText(hp <= 0 ? "BREACHED: click to repair" : "WEAK: click to repair", LX + 18, y0 + hh / 2 + 4); } } ctx.fillStyle = ctl.current.lim ? prim : "rgba(233,241,255,.45)"; ctx.font = "700 12px Inter,sans-serif"; ctx.textAlign = "center"; ctx.fillText(ctl.current.lim ? "RATE LIMITER" : "LIMITER OFF", LX, 18);
      const hc = health > 60 ? "#3dffa0" : health > 30 ? "#ffd24a" : "#ff4d6d"; const fl = clock - flash < 0.25; ctx.fillStyle = fl ? "#3a0f1a" : "#0b1226"; ctx.beginPath(); ctx.arc(SX, SY, 40, 0, 7); ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,.12)"; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(SX, SY, 40, 0, 7); ctx.stroke(); ctx.strokeStyle = hc; ctx.lineCap = "round"; ctx.beginPath(); ctx.arc(SX, SY, 40, -Math.PI / 2, -Math.PI / 2 + (health / 100) * 6.283); ctx.stroke(); ctx.lineCap = "butt"; ctx.fillStyle = hc; ctx.font = "800 20px Inter,sans-serif"; ctx.fillText(Math.round(health) + "%", SX, SY + 7); ctx.fillStyle = "rgba(233,241,255,.7)"; ctx.font = "700 11px Inter,sans-serif"; ctx.fillText("YOUR SERVER", SX, SY + 64);
      for (const z of tars) { const k = clock - z.t; ctx.save(); ctx.globalAlpha = Math.min(1, z.life - k); const g = ctx.createRadialGradient(z.x, z.y, 6, z.x, z.y, 95); g.addColorStop(0, "rgba(180,120,255,.42)"); g.addColorStop(1, "rgba(180,120,255,.05)"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(z.x, z.y, 95, 0, 7); ctx.fill(); ctx.strokeStyle = "rgba(205,160,255,.8)"; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.lineDashOffset = -clock * 30; ctx.beginPath(); ctx.arc(z.x, z.y, 95 * (0.93 + 0.05 * Math.sin(clock * 4)), 0, 7); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = "#ecd9ff"; ctx.font = "800 12px ui-monospace,monospace"; ctx.textAlign = "center"; ctx.fillText("TARPIT", z.x, z.y + 4); ctx.restore(); }
      for (const l of lasers) { const k = clock - l.t; const head = Math.min(1040, k * 3000); const al = k < 0.06 ? k / 0.06 : Math.max(0, Math.min(1, (l.life - k) / 0.8)); ctx.save(); ctx.globalAlpha = al;
        const g = ctx.createLinearGradient(0, l.y - 60, 0, l.y + 60); g.addColorStop(0, "rgba(80,220,255,0)"); g.addColorStop(0.5, "rgba(150,255,255,.6)"); g.addColorStop(1, "rgba(80,220,255,0)"); ctx.fillStyle = g; ctx.fillRect(0, l.y - 60, head, 120);
        const bw = 9 + 3 * Math.sin(clock * 70); ctx.shadowColor = "#5ff"; ctx.shadowBlur = 30; ctx.fillStyle = "rgba(120,255,255,.95)"; ctx.fillRect(0, l.y - bw, head, bw * 2); ctx.fillStyle = "#fff"; ctx.fillRect(0, l.y - bw / 2, head, bw);
        if (k < 0.45) { const fg = ctx.createRadialGradient(head, l.y, 2, head, l.y, 60); fg.addColorStop(0, "rgba(255,255,255,.95)"); fg.addColorStop(1, "rgba(120,255,255,0)"); ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(head, l.y, 60, 0, 7); ctx.fill(); }
        ctx.shadowBlur = 0; ctx.fillStyle = "rgba(210,255,255,.9)"; ctx.font = "800 12px ui-monospace,monospace"; ctx.textAlign = "left"; ctx.fillText("LASER LANE", 10, l.y - 66); ctx.restore(); }
      for (const h of honeys) { const k = clock - h.t; ctx.save(); ctx.globalAlpha = Math.min(1, h.life - k); ctx.strokeStyle = "rgba(255,200,80,.6)"; ctx.lineWidth = 1.5; ctx.setLineDash([4, 8]); ctx.beginPath(); ctx.arc(h.x, h.y, 170, 0, 7); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = "#3a2a08"; ctx.strokeStyle = "#ffb020"; ctx.lineWidth = 2.5; ctx.shadowColor = "#ffb020"; ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(h.x, h.y, 14, 0, 7); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0; ctx.fillStyle = "#ffd24a"; ctx.font = "800 10px ui-monospace,monospace"; ctx.textAlign = "center"; ctx.fillText("HONEYPOT", h.x, h.y + 30); ctx.restore(); }
      for (const d of dots) { { const kd: OrbKind = d.bad ? BK[d.src % 4]! : "ok", cl = ORBC[kd]; if (dots.length < 160 && !d.bad) trail(ctx, kd, d.x - d.vx * 0.09, d.y - d.vy * 0.09, d.x, d.y, cl, clock); if (dots.length > SPR_AT) { if (d.bad) { const ang = Math.atan2(d.vy, d.vx), ai = Math.round(((ang + 6.2832) % 6.2832) / 6.2832 * 16) & 15, fr = (Math.floor(clock * 10) + d.src) & 3, k2 = d.src % 4; ctx.drawImage(sprite(`b${k2}|${ai}|${fr}`, (c) => bug(c, k2, 0, 0, 4.4, cl, fr * 0.1, (ai / 16) * 6.2832)), d.x - SPZ / 2, d.y - SPZ / 2, SPZ, SPZ); } else { const f = Math.sin(clock * 5 + d.x * 0.05) > 0 ? 0 : 1; ctx.drawImage(sprite("c" + f, (c) => chip(c, 0, 0, 3.6, cl, f ? 0.9 : 0.3)), d.x - SPZ / 2, d.y - SPZ / 2, SPZ, SPZ); } } else if (d.bad) bug(ctx, d.src % 4, d.x, d.y, 4.4, cl, clock, Math.atan2(d.vy, d.vx)); else chip(ctx, d.x, d.y, 3.6, cl, clock); } if (d.bad && d.x < LX - 20 && dots.length < 140) { ctx.fillStyle = "rgba(255,200,210,.85)"; ctx.font = "600 12px ui-monospace,monospace"; ctx.textAlign = "left"; ctx.fillText("." + d.src, d.x + 8, d.y - 7); } }
      for (const q of sp) { ctx.globalAlpha = Math.max(0, q.l); ctx.fillStyle = q.c; ctx.fillRect(q.x, q.y, 3, 3); } ctx.globalAlpha = 1;
      for (const q of deb) { ctx.save(); ctx.globalAlpha = Math.min(1, q.l * 1.6); ctx.translate(q.x, q.y); ctx.rotate(q.r); ctx.fillStyle = q.c; ctx.fillRect(-q.w / 2, -q.h / 2, q.w, q.h); ctx.restore(); }
      for (const r of rings) { const k = (clock - r.t); ctx.strokeStyle = `rgba(255,255,255,${1 - k})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(r.x, r.y, k * 900, 0, 7); ctx.stroke(); }
      { // grit overlays: wave banner, ban pop-ups, low-health vignette, scanlines
        if (waveName !== lastWave) { botSeen.clear(); lastWave = waveName; }
        if (ctl.current.run && !over && wt < 0 && waveName.startsWith("Get ready")) { const nm = waveName.slice(11).toUpperCase(), cnt = Math.ceil(-wt), pulse = 0.75 + 0.25 * Math.sin(clock * 9); ctx.save(); ctx.fillStyle = "rgba(255,77,109,.13)"; ctx.fillRect(0, 160, 1000, 92); ctx.fillStyle = "rgba(255,77,109,.7)"; ctx.fillRect(0, 160, 1000, 2); ctx.fillRect(0, 250, 1000, 2); ctx.textAlign = "center"; ctx.globalAlpha = pulse; ctx.font = "800 28px ui-monospace,monospace"; ctx.shadowColor = "#ff4d6d"; ctx.shadowBlur = 14; ctx.fillStyle = "#ffd6dd"; ctx.fillText("INCOMING: " + nm + "  in " + cnt, 500, 204); ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.font = "600 16px Inter,sans-serif"; ctx.fillStyle = "rgba(255,230,235,.9)"; ctx.fillText(tip + "  \u00B7  Repair weak wall sections now", 500, 234); ctx.restore(); }
        pops = pops.filter((q) => clock - q.t < 1); for (const q of pops) { const k = clock - q.t; ctx.globalAlpha = 1 - k; ctx.fillStyle = q.c ?? "#ffd24a"; ctx.font = "800 15px ui-monospace,monospace"; ctx.textAlign = "center"; ctx.fillText(q.txt, q.x, q.y - 14 - k * 28); } ctx.globalAlpha = 1; ctx.textAlign = "left";
        if (ctl.current.run && health < 55) { const vg = ctx.createRadialGradient(500, 210, 220, 500, 210, 620); vg.addColorStop(0, "rgba(255,0,40,0)"); vg.addColorStop(1, `rgba(255,0,40,${(0.18 + 0.12 * Math.sin(clock * 6)) * (1 - health / 55) + 0.05})`); ctx.fillStyle = vg; ctx.fillRect(0, 0, 1000, 420); }
        if (clock - hitT >= 0 && clock - hitT < 0.16) { ctx.fillStyle = `rgba(255,20,50,${0.2 * (1 - (clock - hitT) / 0.16)})`; ctx.fillRect(0, 0, 1000, 420); }
        ctx.fillStyle = "rgba(255,255,255,.025)"; for (let y = 0; y < 420; y += 4) ctx.fillRect(0, y, 1000, 1); }
      { if (ctl.current.run && !over) { if (ctl.current.lim) { emb.step(dt); emb.draw(ctx); } smk.step(dt, SX, SY - 30, health < 60); } else smk.step(dt, SX, SY, false); smk.draw(ctx);
        if (ctl.current.run && !over && health < 45) { const pu = 0.5 + 0.5 * Math.sin(clock * 7); ctx.strokeStyle = `rgba(255,50,70,${0.25 + pu * 0.45})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(SX, SY, 48 + pu * 6, 0, 7); ctx.stroke(); ctx.strokeStyle = "rgba(255,120,120,.5)"; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(SX - 14, SY - 36); ctx.lineTo(SX - 4, SY - 20); ctx.lineTo(SX - 12, SY - 6); ctx.lineTo(SX + 6, SY + 10); ctx.moveTo(SX + 20, SY - 30); ctx.lineTo(SX + 12, SY - 14); ctx.stroke(); }
        const fog = ctx.createLinearGradient(0, 300, 0, 420); fog.addColorStop(0, "rgba(255,90,60,0)"); fog.addColorStop(1, "rgba(255,90,60,.09)"); ctx.fillStyle = fog; ctx.fillRect(0, 300, 1000, 120);
        grit(ctx, 1000, 420, { grain: 0.12, scan: 0, vig: 0.6 }); }
    };
    raf = requestAnimationFrame(frame); return () => { cancelAnimationFrame(raf); removeEventListener("resize", rs); c.removeEventListener("pointerdown", down); io.disconnect(); };
  }, []);
  return (
    <Frame eyebrow="Defend the server" title="Survive the waves. Click attackers to ban them." note={null}>
      <div className="ar-btns"><button className="lb-btn" onClick={() => ctlReset()}>{h.over ? "Try again" : h.run ? "Restart" : "Start defending"}</button><button className="lb-btn red" disabled={!h.run || h.cd > 0} onClick={() => ctl.current.shock()}>{h.cd > 0 ? `Shockwave ${h.cd}s` : "Shockwave: wipe all attackers"}</button>
        <button className="lb-btn" aria-pressed={snOn} title="Turn the game sound effects on or off" onClick={() => { const v = !snOn; snd.setEnabled(v); setSnOn(v); }}>{snOn ? "Sound ON" : "Sound OFF"}</button>
        <label className={"lb-sw" + (lim ? " on" : "")}><input type="checkbox" checked={lim} onChange={(e) => setLim(e.target.checked)} /><i /><b>Rate limiter {lim ? "ON" : "OFF"}</b></label></div>
      <div className="dg-wp" role="group" aria-label="Weapons"><b>Weapons</b>
        {([["ban", "Ban hammer", "Click an attacker to ban its whole source", 0], ["tar", "Tarpit", "Click the field: slows attackers inside for 6s. 10 second cooldown", h.tc], ["laser", "Laser lane", "Click a lane: a wide beam destroys every attacker in it for 2 seconds. 2 charges, each recharges in 13 seconds", h.lc], ["honey", "Honeypot", "Click the field: lures attackers away for 6s. 20 second cooldown", h.hc]] as const).map(([k, n, t, c]) => <button key={k} className={"lb-btn dg-w" + (weapon === k ? " on" : "")} aria-pressed={weapon === k} title={t} disabled={!h.run && !h.over && false} onClick={() => setWeapon(k)}>{k === "laser" ? `${n} ${h.lq}/2${c > 0 ? ` \u00B7 ${c}s` : ""}` : `${n}${c > 0 ? ` ${c}s` : ""}`}</button>)}
        <span>{weapon === "ban" ? "Click red attackers to ban their source." : weapon === "tar" ? "Click the battlefield to drop a tarpit (10s cooldown)." : weapon === "laser" ? "Click a lane to fire a wide laser across it (2 charges, 13s recharge each)." : "Click the battlefield to place a honeypot (20s cooldown)."}</span></div>
      <div className="dg-wrap"><canvas ref={cv} className="dg-cv" aria-label="Defend the server game" />
        <div className="dg-hud"><b>{h.wave}</b><span>{h.tip}</span></div>{!h.run && !h.over && <div className="dg-ov"><b>Defend the server</b><span>The red, pink, orange and purple shapes are attackers. Click one to ban its whole source. They hammer the wall, then rush the server.<br />Teal dots are real visitors. Let them through.</span>
          <div className="dg-key"><em><i className="r" />Attacker: click to ban</em><em><i className="t" />Visitor: let through</em><em><i className="d" />Wall: stops most attackers, slows everyone</em><em><i className="w" />Cracked wall: click it to repair</em></div>
          <button className="lb-btn dg-go" onClick={() => ctlReset()}>{"\u25B6"} Start defending</button></div>}
        {h.over && <div className="dg-ov bad"><b>SERVER DOWN</b><span>You scored {h.score}. Banned {h.banned} sources.</span></div>}</div>
      <BugKey items={[["chip", "Visitor: let through", "#38e8d0"], [0, "Probe", "#ff4d6d"], [1, "Flood", "#ff3d8a"], [2, "Botnet", "#ff7a45"], [3, "Exploit", "#d56bff"]]} />
      <div className="ds-stats"><div><small>Server health</small><b className={h.health > 60 ? "g" : h.health > 30 ? "y" : "r"}>{h.health}%</b></div><div><small>Score</small><b>{h.score}</b></div><div><small>Wall integrity</small><b className={h.wall > 60 ? "g" : h.wall > 30 ? "y" : "r"}>{h.wall}%</b></div><div><small>Attackers on screen</small><b className="r">{h.rate}</b></div></div>
    </Frame>
  );
  function ctlReset() { ctl.current.reset(); }
}
