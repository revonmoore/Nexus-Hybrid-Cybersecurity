import { useEffect, useRef, useState } from "react";
import { Frame } from "./LabFrame";

const rnd = (n: number) => Math.floor(Math.random() * n);
const shuf = <T,>(a: readonly T[]): T[] => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = rnd(i + 1); [b[i], b[j]] = [b[j]!, b[i]!]; } return b; };
const fitCanvas = (c: HTMLCanvasElement, w: number, h: number) => { const dpr = Math.min(2, devicePixelRatio || 1); const r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, (r.width * h) / w * dpr); return c.width / w; };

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
export function ThreatGame() {
  const [deck, setDeck] = useState(() => shuf(SCS).slice(0, 8)); const [i, setI] = useState(0); const [lives, setLives] = useState(3); const [score, setScore] = useState(0);
  const [opts, setOpts] = useState<string[]>([]); const [pickd, setPickd] = useState<string | null>(null); const [fly, setFly] = useState(false); const [ready, setReady] = useState(false);
  const [shield, setShield] = useState<Record<string, boolean>>({}); const [hurt, setHurt] = useState<Record<string, boolean>>({});
  const sc = deck[i]; const over = lives <= 0 || i >= deck.length;
  useEffect(() => { if (!sc || over) return; setOpts(shuf([sc.ok, ...sc.bad])); setPickd(null); setFly(false); setReady(false); const a = setTimeout(() => setFly(true), 60), b = setTimeout(() => setReady(true), 1000); return () => { clearTimeout(a); clearTimeout(b); }; }, [i, deck]); // eslint-disable-line
  const choose = (o: string) => { if (!sc || pickd || !ready) return; setPickd(o); if (o === sc.ok) { setScore((s) => s + 100); setShield((h) => ({ ...h, [sc.node]: true })); } else { setLives((l) => l - 1); setHurt((h) => ({ ...h, [sc.node]: true })); } };
  const restart = () => { setDeck(shuf(SCS).slice(0, 8)); setI(0); setLives(3); setScore(0); setShield({}); setHurt({}); };
  const tgt = sc ? NODES[sc.node] : NODES.api;
  return (
    <Frame eyebrow="Threat modeling game" title="An attacker is coming for your app. Pick the right defense." note={null}>
      <div className="tg-top"><span>Score <b>{score}</b></span><span>Round <b>{Math.min(i + 1, deck.length)}/{deck.length}</b></span><span className="tg-lives" aria-label={`${lives} lives`}>{"♥".repeat(Math.max(0, lives))}<i>{"♥".repeat(3 - Math.max(0, lives))}</i></span></div>
      <div className="tg-map">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="tg-lines"><g stroke="rgba(255,255,255,.18)" strokeWidth=".4" fill="none"><path d="M34,20 L62,50 L90,50 M34,80 L62,50" /></g></svg>
        <div className="tg-atk" style={{ left: fly && !over ? tgt.x + "%" : "6%", top: fly && !over ? tgt.y + "%" : "50%", opacity: pickd ? 0 : 1 }}>💀</div>
        <div className="tg-src" style={{ left: "6%", top: "50%" }}><b>Attacker</b></div>
        {(Object.entries(NODES) as [NodeId, (typeof NODES)[NodeId]][]).map(([k, n]) => <div key={k} className={"tg-node" + (shield[k] ? " sh" : "") + (hurt[k] ? " hu" : "") + (sc?.node === k && !pickd && !over ? " tgt" : "")} style={{ left: n.x + "%", top: n.y + "%" }}><span>{n.i}</span><b>{n.n}</b>{shield[k] && <em>🛡️</em>}{hurt[k] && <em>💥</em>}</div>)}
      </div>
      {over ? <div className="tr-end"><b>{score}</b><span>{lives <= 0 ? "Breached. Your app fell." : score >= 700 ? "Fortress. Excellent threat modeling." : "Survived. Review the ones you missed."}</span><button className="lb-btn" onClick={restart}>New game (new threats)</button></div> : sc && <>
        <div className="tg-card"><small>{sc.cat} · attacking the {NODES[sc.node].n}</small><p>{sc.t}</p></div>
        <div className="tg-opts">{opts.map((o) => <button key={o} className={"lb-btn" + (pickd ? (o === sc.ok ? " ok" : o === pickd ? " red" : " ghost") : "")} disabled={!ready} onClick={() => choose(o)}>{o}</button>)}</div>
        {pickd && <><p className={"lb-out big " + (pickd === sc.ok ? "good" : "bad")}>{pickd === sc.ok ? "Blocked! " : "Breach! "}{sc.why}</p><div className="ar-btns"><button className="lb-btn" onClick={() => setI(i + 1)}>{i + 1 >= deck.length ? "Finish" : "Next threat"}</button></div></>}</>}
    </Frame>
  );
}

/* ───────── Secure architecture: a live gauntlet of four defensive gates ───────── */
type AK = "ok" | "sql" | "xss" | "flood" | "cookie";
const GATES = [{ id: "host", n: "Edge", d: "TLS · headers · CSP" }, { id: "api", n: "API", d: "validate · limit · auth" }, { id: "db", n: "Database", d: "parameterized · least privilege" }, { id: "br", n: "Browser", d: "output escaping" }];
const GX = [250, 430, 610, 790], VX = 930;
const STOPS: Record<AK, string[]> = { ok: [], sql: ["api", "db"], xss: ["api", "host", "br"], flood: ["api"], cookie: ["host", "api"] };
const ACOL: Record<AK, string> = { ok: "#38e8d0", sql: "#ff4d6d", xss: "#d56bff", flood: "#ffb020", cookie: "#ff7a45" };
const ALAB: Record<AK, string> = { ok: "", sql: "' OR 1=1--", xss: "<script>", flood: "", cookie: "stolen session" };
const BTN2: [AK, string][] = [["sql", "SQL injection"], ["xss", "XSS script"], ["flood", "Request flood"], ["cookie", "Stolen session"]];
export function ArchGate() {
  const cv = useRef<HTMLCanvasElement>(null); const onR = useRef<Record<string, boolean>>({ host: true, api: true, db: true, br: true }); const fire = useRef<(k: AK) => void>(() => {});
  const [on, setOn] = useState<Record<string, boolean>>({ host: true, api: true, db: true, br: true }); const [st, setSt] = useState({ served: 0, blocked: 0, breach: 0 });
  onR.current = on;
  useEffect(() => {
    const c = cv.current!; const ctx = c.getContext("2d")!; let s = fitCanvas(c, 1000, 400); const rs = () => { s = fitCanvas(c, 1000, 400); }; addEventListener("resize", rs);
    type P = { x: number; y: number; k: AK; big: boolean; dead: boolean }; let ps: P[] = []; let fx: { x: number; y: number; t: number; txt: string; c: string }[] = []; let sp: { x: number; y: number; vx: number; vy: number; l: number; c: string }[] = [];
    let served = 0, blocked = 0, breach = 0, vaultHit = 0, vaultOk = 0, last = performance.now(), nOk = 0, nAt = 600, hud = 0, vis = true, raf = 0, clock = 0; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }); io.observe(c);
    const add = (k: AK, big = false) => ps.push({ x: 30, y: 60 + rnd(5) * 70, k, big, dead: false });
    fire.current = (k) => { const n = k === "flood" ? 9 : 3; for (let i = 0; i < n; i++) setTimeout(() => add(k, true), i * (k === "flood" ? 70 : 260)); };
    const frame = (now: number) => { raf = requestAnimationFrame(frame); const dt = Math.min(50, now - last); last = now; if (!vis || document.hidden) return; clock += dt; nOk -= dt; nAt -= dt;
      if (nOk <= 0) { add("ok"); nOk = 260 + rnd(240); } if (nAt <= 0) { add((["sql", "xss", "flood", "cookie"] as AK[])[rnd(4)]!); nAt = 1100 + rnd(1300); }
      for (const p of ps) { const nx = p.x + (p.k === "flood" ? 360 : 280) * dt / 1000;
        for (let g = 0; g < 4; g++) if (p.x < GX[g]! && nx >= GX[g]!) { const gid = GATES[g]!.id; if (onR.current[gid] && STOPS[p.k].includes(gid)) { p.dead = true; blocked++; fx.push({ x: GX[g]!, y: p.y, t: clock, txt: "BLOCKED", c: "#3dffa0" }); for (let i = 0; i < 12; i++) { const a = Math.random() * 6.28, v = 40 + Math.random() * 130; sp.push({ x: GX[g]!, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 1, c: ACOL[p.k] }); } break; } }
        p.x = nx; if (!p.dead && p.x >= VX) { p.dead = true; if (p.k === "ok") { served++; vaultOk = clock; } else { breach++; vaultHit = clock; fx.push({ x: VX - 30, y: p.y, t: clock, txt: "BREACH", c: "#ff4d6d" }); } } }
      ps = ps.filter((p) => !p.dead); fx = fx.filter((f) => clock - f.t < 1200); for (const q of sp) { q.x += q.vx * dt / 1000; q.y += q.vy * dt / 1000; q.l -= dt / 500; } sp = sp.filter((q) => q.l > 0);
      if (clock - hud > 250) { hud = clock; setSt({ served, blocked, breach }); }
      const prim = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#00d8c8";
      ctx.setTransform(s, 0, 0, s, 0, 0); ctx.clearRect(0, 0, 1000, 400);
      ctx.strokeStyle = "rgba(255,255,255,.06)"; ctx.lineWidth = 1; for (let l = 0; l < 5; l++) { ctx.beginPath(); ctx.moveTo(30, 60 + l * 70); ctx.lineTo(VX, 60 + l * 70); ctx.stroke(); }
      GATES.forEach((g, i) => { const x = GX[i]!, live = onR.current[g.id]; const gr = ctx.createLinearGradient(x - 16, 0, x + 16, 0); gr.addColorStop(0, "#0000"); gr.addColorStop(0.5, live ? prim + "99" : "#ffffff18"); gr.addColorStop(1, "#0000"); ctx.fillStyle = gr; ctx.fillRect(x - 16, 24, 32, 352);
        ctx.strokeStyle = live ? prim : "rgba(255,255,255,.25)"; ctx.setLineDash(live ? [] : [6, 6]); ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x, 24); ctx.lineTo(x, 376); ctx.stroke(); ctx.setLineDash([]);
        ctx.textAlign = "center"; ctx.fillStyle = live ? "#fff" : "rgba(233,241,255,.45)"; ctx.font = "800 15px Inter,sans-serif"; ctx.fillText(g.n, x, 16); ctx.font = "500 10.5px Inter,sans-serif"; ctx.fillStyle = live ? prim : "rgba(233,241,255,.4)"; ctx.fillText(live ? "ON" : "OFF · click to enable", x, 392); });
      const vh = clock - vaultHit < 700, vo = clock - vaultOk < 300; ctx.fillStyle = vh ? "#ff4d6d" : "#0b1226"; ctx.strokeStyle = vh ? "#fff" : vo ? "#3dffa0" : "rgba(255,255,255,.4)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(VX, 120, 60, 160, 12); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#fff"; ctx.font = "700 12px Inter,sans-serif"; ctx.textAlign = "center"; ctx.fillText("YOUR", VX + 30, 190); ctx.fillText("DATA", VX + 30, 208);
      ctx.font = "700 12px Inter,sans-serif"; ctx.fillStyle = "rgba(233,241,255,.6)"; ctx.textAlign = "left"; ctx.fillText("INTERNET", 8, 40);
      for (const p of ps) { const col = ACOL[p.k]; ctx.strokeStyle = col; ctx.globalAlpha = 0.35; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(p.x - 30, p.y); ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y, p.big ? 7 : 5, 0, 7); ctx.fill(); if (p.k !== "ok" && ALAB[p.k] && p.x < 740) { ctx.font = "600 11px ui-monospace,monospace"; ctx.textAlign = "left"; ctx.fillText(ALAB[p.k], p.x + 10, p.y - 10); } }
      for (const q of sp) { ctx.globalAlpha = Math.max(0, q.l); ctx.fillStyle = q.c; ctx.fillRect(q.x, q.y, 3, 3); } ctx.globalAlpha = 1;
      for (const f of fx) { const a = 1 - (clock - f.t) / 1200; ctx.globalAlpha = a; ctx.fillStyle = f.c; ctx.font = "800 13px Inter,sans-serif"; ctx.textAlign = "center"; ctx.fillText(f.txt, f.x, f.y - 14 - (1 - a) * 18); } ctx.globalAlpha = 1; };
    raf = requestAnimationFrame(frame); return () => { cancelAnimationFrame(raf); removeEventListener("resize", rs); io.disconnect(); };
  }, []);
  const clickCanvas = (e: React.MouseEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * 1000; const g = GX.findIndex((gx) => Math.abs(gx - x) < 40); if (g >= 0) setOn((o) => ({ ...o, [GATES[g]!.id]: !o[GATES[g]!.id] })); };
  return (
    <Frame eyebrow="Live gauntlet" title="Traffic never stops. Switch gates off and watch what slips through." note={null}>
      <div className="ar-btns">{BTN2.map(([k, n]) => <button key={k} className="lb-btn red" onClick={() => fire.current(k)}>Send {n}</button>)}</div>
      <canvas ref={cv} className="ag-cv" onClick={clickCanvas} aria-label="Live traffic passing four defensive gates" />
      <div className="ds-stats ag-st"><div><small>Visitors served</small><b className="g">{st.served}</b></div><div><small>Attacks blocked</small><b className="y">{st.blocked}</b></div><div><small>Breaches</small><b className={st.breach ? "r" : "g"}>{st.breach}</b></div>
        <div className="ag-sw">{GATES.map((g) => <label key={g.id} className={"lb-sw" + (on[g.id] ? " on" : "")}><input type="checkbox" checked={on[g.id]} onChange={(e) => setOn({ ...on, [g.id]: e.target.checked })} /><i /><b>{g.n}</b></label>)}</div></div>
    </Frame>
  );
}

/* ───────── DoS: defend the server, click attackers to ban them ───────── */
type Dot = { x: number; y: number; vx: number; vy: number; src: number; bad: boolean };
const WAVES: { n: string; tip: string }[] = [{ n: "Spike", tip: "A short, brutal burst" }, { n: "Steady flood", tip: "Three loud sources. Ban them!" }, { n: "Botnet swarm", tip: "Many quiet sources. The limiter helps most" }, { n: "Pulse attack", tip: "On and off to dodge detection" }, { n: "Slow ramp", tip: "Starts gentle and keeps growing" }];
export function DosGame() {
  const cv = useRef<HTMLCanvasElement>(null); const ctl = useRef({ lim: true, run: false, shock: () => {}, reset: () => {} }); const [lim, setLim] = useState(true);
  const [h, setH] = useState({ health: 100, score: 0, wave: "Ready", tip: "Press Start", cd: 0, banned: 0, over: false, run: false, rate: 0 });
  ctl.current.lim = lim;
  useEffect(() => {
    const c = cv.current!; const ctx = c.getContext("2d")!; let s = fitCanvas(c, 1000, 420); const rs = () => { s = fitCanvas(c, 1000, 420); }; addEventListener("resize", rs);
    const SX = 900, SY = 210, LX = 690; let dots: Dot[] = []; const banned = new Set<number>(); let sp: { x: number; y: number; vx: number; vy: number; l: number; c: string }[] = []; let rings: { x: number; y: number; t: number }[] = []; let amb: { x: number; y: number; vx: number; vy: number; bad: boolean }[] = []; let pops: { x: number; y: number; t: number; txt: string }[] = []; const banUntil = new Map<number, number>(); let curW = 0; const botSeen = new Map<number, { x: number; y: number; t: number }>(); const node = (w: number, src: number): [number, number] => w === 0 ? [30, 140 + src * 28] : w === 1 ? [26, 80 + src * 130] : w === 2 ? [16 + (src % 4) * 30, 34 + ((src * 0.618) % 1) * 352] : w === 3 ? [28, 60 + src * 60] : [22, 50 + src * 64]; let lastWave = "Ready", bannerT = -9, bannerTxt = "";
    let health = 100, score = 0, clock = 0, wi = 0, wt = 0, waveName = "Ready", tip = "Press Start", cdT = 0, over = false, flash = 0, last = performance.now(), sAcc = 0, bAcc = 0, hud = 0, vis = true, raf = 0, hitT = -9999, atkRate = 0; const rateQ: number[] = []; let order = shuf(WAVES.map((_, i) => i));
    const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }); io.observe(c);
    const burst = (x: number, y: number, col: string, n: number) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 40 + Math.random() * 150; sp.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 1, c: col }); } };
    const mk = (bad: boolean, src: number) => { if (bad && banned.has(src)) { bAcc++; return; } if (bad) { const [nx, ny] = node(curW, src); const y = ny + (Math.random() - 0.5) * 10; const sp_ = (200 + Math.random() * 90) * (curW === 0 ? 1.3 : curW === 1 ? 0.85 : 1); const a = Math.atan2(SY - y, SX - nx); botSeen.set(src, { x: nx, y: ny, t: clock }); dots.push({ x: nx, y, vx: Math.cos(a) * sp_, vy: Math.sin(a) * sp_, src, bad }); return; }
      const y = 20 + Math.random() * 380; const sp_ = 150 + Math.random() * 60; const a = Math.atan2(SY - y, SX); dots.push({ x: -8, y, vx: Math.cos(a) * sp_, vy: Math.sin(a) * sp_, src, bad }); };
    const reset = () => { dots = []; banned.clear(); banUntil.clear(); botSeen.clear(); sp = []; health = 100; score = 0; clock = 0; wi = 0; wt = 0; over = false; sAcc = 0; bAcc = 0; cdT = 0; order = shuf(WAVES.map((_, i) => i)); ctl.current.run = true; };
    ctl.current.reset = reset; ctl.current.shock = () => { if (cdT > 0 || over) return; cdT = 14; rings.push({ x: SX, y: SY, t: clock }); for (const d of dots) if (d.bad) { burst(d.x, d.y, "#ff4d6d", 4); score += 3; } dots = dots.filter((d) => !d.bad); };
    const pos = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 1000, ((e.clientY - r.top) / r.height) * 420] as const; };
    const down = (e: PointerEvent) => { if (!ctl.current.run || over) return; const [x, y] = pos(e); let best: Dot | null = null, bd = 28; for (const d of dots) if (d.bad) { const q = Math.hypot(d.x - x, d.y - y); if (q < bd) { bd = q; best = d; } } if (best) { banned.add(best.src); banUntil.set(best.src, clock + (curW === 2 ? 6 : 9)); let n = 0; pops.push({ x: best.x, y: best.y, t: clock, txt: "BANNED ." + best.src }); for (const d of dots) if (d.src === best.src && d.bad) { burst(d.x, d.y, "#ffd24a", 5); n++; } dots = dots.filter((d) => !(d.src === best!.src && d.bad)); score += 10 + n * 2; } };
    c.addEventListener("pointerdown", down);
    const frame = (now: number) => { raf = requestAnimationFrame(frame); const dt = Math.min(50, now - last) / 1000; last = now; if (!vis || document.hidden) return;
      if (ctl.current.run && !over) {
        clock += dt; wt += dt; cdT = Math.max(0, cdT - dt); const rest = wt > 10; const w = order[wi % order.length]!; curW = w; waveName = rest ? "Breather" : WAVES[w]!.n; tip = rest ? "Quiet moment. Legit users only" : WAVES[w]!.tip;
        if (wt > 13) { wt = 0; wi++; if (wi % order.length === 0) order = shuf(order); }
        if (Math.random() < dt * 4.5) mk(false, 100 + rnd(8));
        if (!rest) { let rate = 0; const lvl = 1 + wi * 0.18; if (w === 0) rate = wt < 3.5 ? 45 * lvl : 0; if (w === 1) rate = 26 * lvl; if (w === 2) rate = 34 * lvl; if (w === 3) rate = Math.floor(wt) % 2 === 0 ? 70 * lvl : 4; if (w === 4) rate = 8 + wt * 6 * lvl;
          const n = rate * dt; const k = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); for (let i = 0; i < k; i++) mk(true, w === 1 ? rnd(3) : w === 2 ? rnd(16) : rnd(6)); }
        for (const d of dots) { d.x += d.vx * dt; d.y += d.vy * dt; if (!(d as Dot & { c?: boolean }).c && d.x >= LX) { (d as Dot & { c?: boolean }).c = true; if (ctl.current.lim) { if (d.bad ? Math.random() < 0.72 : Math.random() < 0.07) { burst(LX, d.y, d.bad ? "#fff" : "#38e8d0", 3); (d as Dot & { z?: boolean }).z = true; if (d.bad) bAcc++; else score = Math.max(0, score - 1); } } } }
        let hit = 0; for (const d of dots) { if ((d as Dot & { z?: boolean }).z) continue; if (Math.hypot(d.x - SX, d.y - SY) < 38) { (d as Dot & { z?: boolean }).z = true; if (d.bad) { hit++; burst(d.x, d.y, "#ff4d6d", 3); } else { sAcc++; score += 1; } } }
        if (hit) { health -= hit * 0.95; flash = clock; hitT = clock; } else if (clock - hitT > 1.2) health = Math.min(100, health + 4 * dt);
        dots = dots.filter((d) => !(d as Dot & { z?: boolean }).z && d.x < 1010); rateQ.push(clock); while (rateQ.length && clock - rateQ[0]! > 1) rateQ.shift(); atkRate = dots.filter((d) => d.bad).length;
        score += dt * 5; if (health <= 0) { over = true; health = 0; ctl.current.run = false; }
      }
      for (const q of sp) { q.x += q.vx * dt; q.y += q.vy * dt; q.l -= dt * 2; } sp = sp.filter((q) => q.l > 0); rings = rings.filter((r) => clock - r.t < 1);
      if (performance.now() - hud > 200) { hud = performance.now(); setH({ health: Math.round(health), score: Math.round(score), wave: waveName, tip, cd: Math.ceil(cdT), banned: banned.size, over, run: ctl.current.run, rate: atkRate }); }
      const prim = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#00d8c8";
      ctx.setTransform(s, 0, 0, s, 0, 0); ctx.clearRect(0, 0, 1000, 420); if (ctl.current.run && clock - hitT < 0.18) ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
      { if (ctl.current.run) banUntil.forEach((t, k) => { if (clock >= t) { banUntil.delete(k); banned.delete(k); const b = botSeen.get(k); if (b) pops.push({ x: b.x + 70, y: b.y, t: clock, txt: "BOT BACK ONLINE" }); } }); /* backdrop: lanes, glow around the server, direction cue, and demo traffic while idle */
        const gl = ctx.createRadialGradient(SX, SY, 10, SX, SY, 230); gl.addColorStop(0, "rgba(61,255,160,.10)"); gl.addColorStop(1, "rgba(61,255,160,0)"); ctx.fillStyle = gl; ctx.fillRect(SX - 230, 0, 330, 420);
        ctx.strokeStyle = "rgba(255,255,255,.035)"; ctx.lineWidth = 1; for (let y = 60; y < 420; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1000, y); ctx.stroke(); } for (let x = 100; x < 1000; x += 100) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 420); ctx.stroke(); }
        ctx.fillStyle = "rgba(233,241,255,.38)"; ctx.font = "700 12px ui-monospace,monospace"; ctx.textAlign = "left"; ctx.fillText("INCOMING TRAFFIC  \u2192", 16, 408);
        ctx.textAlign = "right"; ctx.fillText("PROTECTED ZONE", 984, 408); ctx.textAlign = "left";
        if (!ctl.current.run) { if (Math.random() < dt * 5) { const y = 30 + Math.random() * 360, bad = Math.random() < 0.28, v = 120 + Math.random() * 60, an = Math.atan2(SY - y, SX); amb.push({ x: -8, y, vx: Math.cos(an) * v, vy: Math.sin(an) * v, bad }); } } else amb = [];
        amb.forEach((d) => { d.x += d.vx * dt; d.y += d.vy * dt; }); amb = amb.filter((d) => d.x < LX);
        amb.forEach((d) => { ctx.globalAlpha = 0.5; ctx.fillStyle = d.bad ? "#ff4d6d" : "#38e8d0"; ctx.beginPath(); ctx.arc(d.x, d.y, d.bad ? 5.5 : 4, 0, 7); ctx.fill(); }); ctx.globalAlpha = 1; }
      { // grit: limiter barrier, attacker glow, radar sweep
        if (ctl.current.lim) { const fl = 0.10 + 0.05 * Math.sin(clock * 9 + Math.sin(clock * 31)); const bg2 = ctx.createLinearGradient(LX - 26, 0, LX + 26, 0); bg2.addColorStop(0, "rgba(255,122,69,0)"); bg2.addColorStop(0.5, `rgba(255,122,69,${fl + 0.08})`); bg2.addColorStop(1, "rgba(255,122,69,0)"); ctx.fillStyle = bg2; ctx.fillRect(LX - 26, 24, 52, 386); }
        for (const d of dots) if (d.bad) { ctx.fillStyle = "rgba(255,77,109,.16)"; ctx.beginPath(); ctx.arc(d.x, d.y, 14, 0, 7); ctx.fill(); }
        botSeen.forEach((b, k) => { const age = clock - b.t; const off = banned.has(k); ctx.save(); ctx.globalAlpha = off ? 0.55 : age < 0.8 ? 1 : 0.6; ctx.shadowColor = off ? "#888" : "#ff4d6d"; ctx.shadowBlur = off ? 0 : 10; ctx.fillStyle = off ? "#161a26" : "#2a0f18"; ctx.strokeStyle = off ? "#7a8199" : "#ff4d6d"; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(b.x - 10, b.y - 8, 20, 16, 4); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(b.x, b.y - 8); ctx.lineTo(b.x, b.y - 13); ctx.stroke(); ctx.shadowBlur = 0; ctx.fillStyle = off ? "#7a8199" : "#ffd24a"; ctx.fillRect(b.x - 6, b.y - 3, 4, 4); ctx.fillRect(b.x + 2, b.y - 3, 4, 4); if (off) { const left = Math.max(0, Math.ceil((banUntil.get(k) ?? 0) - clock)); ctx.fillStyle = "#ffd24a"; ctx.font = "700 12px ui-monospace,monospace"; ctx.textAlign = "left"; ctx.fillText("BANNED " + left + "s", b.x + 16, b.y + 4); } ctx.restore(); });
        if (ctl.current.run && !over) { const ang = clock * 1.6; ctx.fillStyle = "rgba(61,255,160,.10)"; ctx.beginPath(); ctx.moveTo(SX, SY); ctx.arc(SX, SY, 78, ang, ang + 0.7); ctx.closePath(); ctx.fill(); ctx.strokeStyle = "rgba(61,255,160,.18)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(SX, SY, 78, 0, 7); ctx.stroke(); } }
      ctx.strokeStyle = ctl.current.lim ? prim : "rgba(255,255,255,.25)"; ctx.setLineDash([8, 7]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(LX, 28); ctx.lineTo(LX, 410); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = ctl.current.lim ? prim : "rgba(233,241,255,.45)"; ctx.font = "700 12px Inter,sans-serif"; ctx.textAlign = "center"; ctx.fillText(ctl.current.lim ? "RATE LIMITER" : "LIMITER OFF", LX, 18);
      const hc = health > 60 ? "#3dffa0" : health > 30 ? "#ffd24a" : "#ff4d6d"; const fl = clock - flash < 0.25; ctx.fillStyle = fl ? "#3a0f1a" : "#0b1226"; ctx.beginPath(); ctx.arc(SX, SY, 40, 0, 7); ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,.12)"; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(SX, SY, 40, 0, 7); ctx.stroke(); ctx.strokeStyle = hc; ctx.lineCap = "round"; ctx.beginPath(); ctx.arc(SX, SY, 40, -Math.PI / 2, -Math.PI / 2 + (health / 100) * 6.283); ctx.stroke(); ctx.lineCap = "butt"; ctx.fillStyle = hc; ctx.font = "800 20px Inter,sans-serif"; ctx.fillText(Math.round(health) + "%", SX, SY + 7); ctx.fillStyle = "rgba(233,241,255,.7)"; ctx.font = "700 11px Inter,sans-serif"; ctx.fillText("YOUR SERVER", SX, SY + 64);
      for (const d of dots) { ctx.fillStyle = d.bad ? "#ff4d6d" : "#38e8d0"; ctx.globalAlpha = 0.3; ctx.beginPath(); ctx.arc(d.x - d.vx * 0.04, d.y - d.vy * 0.04, d.bad ? 5 : 4, 0, 7); ctx.fill(); ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(d.x, d.y, d.bad ? 6 : 4.5, 0, 7); ctx.fill(); if (d.bad && d.x < LX - 20) { ctx.fillStyle = "rgba(255,200,210,.85)"; ctx.font = "600 12px ui-monospace,monospace"; ctx.textAlign = "left"; ctx.fillText("." + d.src, d.x + 8, d.y - 7); } }
      for (const q of sp) { ctx.globalAlpha = Math.max(0, q.l); ctx.fillStyle = q.c; ctx.fillRect(q.x, q.y, 3, 3); } ctx.globalAlpha = 1;
      for (const r of rings) { const k = (clock - r.t); ctx.strokeStyle = `rgba(255,255,255,${1 - k})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(r.x, r.y, k * 900, 0, 7); ctx.stroke(); }
      { // grit overlays: wave banner, ban pop-ups, low-health vignette, scanlines
        if (waveName !== lastWave) { botSeen.clear(); if (ctl.current.run && waveName !== "Breather" && waveName !== "Ready") { bannerT = clock; bannerTxt = "INCOMING: " + waveName.toUpperCase(); } lastWave = waveName; }
        const bk = clock - bannerT; if (bk < 1.8) { const al = bk < 0.25 ? bk / 0.25 : Math.max(0, 1 - (bk - 1.1) / 0.7); ctx.save(); ctx.globalAlpha = Math.min(1, al); ctx.fillStyle = "rgba(255,77,109,.14)"; ctx.fillRect(0, 168, 1000, 84); ctx.fillStyle = "rgba(255,77,109,.7)"; ctx.fillRect(0, 168, 1000, 2); ctx.fillRect(0, 250, 1000, 2); ctx.textAlign = "center"; ctx.font = "800 34px ui-monospace,monospace"; ctx.shadowColor = "#ff4d6d"; ctx.shadowBlur = 18; ctx.fillStyle = "#ffd6dd"; ctx.fillText(bannerTxt, 500, 222); ctx.restore(); }
        pops = pops.filter((q) => clock - q.t < 1); for (const q of pops) { const k = clock - q.t; ctx.globalAlpha = 1 - k; ctx.fillStyle = "#ffd24a"; ctx.font = "800 15px ui-monospace,monospace"; ctx.textAlign = "center"; ctx.fillText(q.txt, q.x, q.y - 14 - k * 28); } ctx.globalAlpha = 1; ctx.textAlign = "left";
        if (ctl.current.run && health < 55) { const vg = ctx.createRadialGradient(500, 210, 220, 500, 210, 620); vg.addColorStop(0, "rgba(255,0,40,0)"); vg.addColorStop(1, `rgba(255,0,40,${(0.18 + 0.12 * Math.sin(clock * 6)) * (1 - health / 55) + 0.05})`); ctx.fillStyle = vg; ctx.fillRect(0, 0, 1000, 420); }
        ctx.fillStyle = "rgba(255,255,255,.025)"; for (let y = 0; y < 420; y += 4) ctx.fillRect(0, y, 1000, 1); }
    };
    raf = requestAnimationFrame(frame); return () => { cancelAnimationFrame(raf); removeEventListener("resize", rs); c.removeEventListener("pointerdown", down); io.disconnect(); };
  }, []);
  return (
    <Frame eyebrow="Defend the server" title="Survive the waves. Click attackers to ban them." note={null}>
      <div className="ar-btns"><button className="lb-btn" onClick={() => ctlReset()}>{h.over ? "Try again" : h.run ? "Restart" : "Start defending"}</button><button className="lb-btn red" disabled={!h.run || h.cd > 0} onClick={() => ctl.current.shock()}>{h.cd > 0 ? `Shockwave ${h.cd}s` : "Shockwave: wipe all attackers"}</button>
        <label className={"lb-sw" + (lim ? " on" : "")}><input type="checkbox" checked={lim} onChange={(e) => setLim(e.target.checked)} /><i /><b>Rate limiter {lim ? "ON" : "OFF"}</b></label></div>
      <div className="dg-wrap"><canvas ref={cv} className="dg-cv" aria-label="Defend the server game" />
        <div className="dg-hud"><b>{h.wave}</b><span>{h.tip}</span></div>{!h.run && !h.over && <div className="dg-ov"><b>Defend the server</b><span>Red dots are attackers. Click them to ban the whole source.<br />Teal dots are real visitors. Let them through.</span>
          <div className="dg-key"><em><i className="r" />Attacker: click to ban</em><em><i className="t" />Visitor: let through</em><em><i className="d" />Rate limiter: slows everyone</em></div>
          <button className="lb-btn dg-go" onClick={() => ctlReset()}>{"\u25B6"} Start defending</button></div>}
        {h.over && <div className="dg-ov bad"><b>SERVER DOWN</b><span>You scored {h.score}. Banned {h.banned} sources.</span></div>}</div>
      <div className="ds-stats"><div><small>Server health</small><b className={h.health > 60 ? "g" : h.health > 30 ? "y" : "r"}>{h.health}%</b></div><div><small>Score</small><b>{h.score}</b></div><div><small>Sources banned</small><b className="y">{h.banned}</b></div><div><small>Attackers on screen</small><b className="r">{h.rate}</b></div></div>
    </Frame>
  );
  function ctlReset() { ctl.current.reset(); }
}
