import { useEffect, useRef, useState } from "react";
import { mini, type MiniShape } from "./gritfx";
import { ShapeIcon } from "./OrbKey";
import { da } from "./dgsound";

/* Attack lab for the DoS/DDoS page: nine different ways to attack a server, each with its own traffic pattern,
   the resource it exhausts, the signal a detector sees, and the defenses that work against it. Everything is a
   local simulation. Nothing here sends traffic to anything. */

type Res = "bw" | "conn" | "cpu" | "thr";
type Def = "rate" | "syn" | "timeout" | "scrub" | "waf" | "filter";
type Atk = {
  id: string; name: string; layer: string; col: string; src: "single" | "many" | "reflect"; vec: Record<Res, number>;
  how: string; signal: string; best: string; eff: Partial<Record<Def, number>>;
};
const RES: { k: Res; name: string }[] = [{ k: "bw", name: "Bandwidth" }, { k: "conn", name: "Connection table" }, { k: "cpu", name: "CPU" }, { k: "thr", name: "Worker threads" }];
const DEF: { k: Def; name: string; what: string }[] = [
  { k: "rate", name: "Rate limiting", what: "cap requests per client" },
  { k: "syn", name: "SYN cookies", what: "do not store half-open connections" },
  { k: "timeout", name: "Short timeouts", what: "drop slow or idle connections" },
  { k: "scrub", name: "Edge scrubbing / CDN", what: "absorb and filter far from the server" },
  { k: "waf", name: "WAF challenge", what: "make clients prove they are real" },
  { k: "filter", name: "Ingress filtering", what: "drop spoofed, unused or oversized traffic" },
];
const ATK: Atk[] = [
  { id: "syn", name: "SYN flood", layer: "Layer 4 (TCP)", col: "#ff6b6b", src: "many", vec: { bw: 25, conn: 150, cpu: 35, thr: 20 }, how: "Sends huge numbers of TCP connection requests and never finishes the handshake, so the server keeps waiting on half-open connections until its table is full.", signal: "Many SYN packets with almost no ACK replies. The half-open connection count climbs.", best: "SYN cookies stop the server from storing half-open connections.", eff: { syn: 0.92, scrub: 0.6, rate: 0.3, filter: 0.15 } },
  { id: "udp", name: "UDP flood", layer: "Layer 4 (UDP)", col: "#ffb020", src: "many", vec: { bw: 150, conn: 10, cpu: 45, thr: 10 }, how: "Blasts UDP packets at random ports. The server checks each port, finds nothing listening and sends back errors, wasting bandwidth and CPU.", signal: "Very high packets per second of UDP to many different ports from random sources.", best: "Ingress filtering and edge scrubbing. Close ports nothing uses.", eff: { filter: 0.8, scrub: 0.7, rate: 0.4 } },
  { id: "icmp", name: "ICMP (ping) flood", layer: "Layer 3", col: "#ffd166", src: "single", vec: { bw: 120, conn: 5, cpu: 50, thr: 10 }, how: "Floods the target with ping requests so the server spends its time answering them.", signal: "Sustained echo-request traffic far above normal, usually from few sources.", best: "Drop or rate-limit ICMP at the edge.", eff: { filter: 0.95, scrub: 0.6, rate: 0.5 } },
  { id: "dns", name: "DNS amplification", layer: "Layer 3/4 (reflection)", col: "#4cc9f0", src: "reflect", vec: { bw: 160, conn: 10, cpu: 30, thr: 10 }, how: "The attacker sends small DNS queries with the victim's address forged as the sender. Public resolvers reply with answers up to 50 times bigger, aimed at the victim.", signal: "A flood of large DNS responses the server never asked for, from thousands of real resolvers.", best: "Edge scrubbing, plus ingress filtering at networks that allow spoofing.", eff: { scrub: 0.88, filter: 0.6, rate: 0.2 } },
  { id: "ntp", name: "NTP / Memcached amplification", layer: "Layer 3/4 (reflection)", col: "#9b8cff", src: "reflect", vec: { bw: 175, conn: 10, cpu: 25, thr: 8 }, how: "Abuses misconfigured time or cache servers that answer a tiny spoofed request with a gigantic reply. The amplification can reach thousands of times.", signal: "Huge inbound volume from UDP port 123 or 11211, with traffic far larger than anything the server requested.", best: "Edge scrubbing absorbs the volume, and the reflecting servers must be locked down.", eff: { scrub: 0.92, filter: 0.6 } },
  { id: "get", name: "HTTP GET flood", layer: "Layer 7 (web)", col: "#ff8fab", src: "many", vec: { bw: 45, conn: 55, cpu: 135, thr: 90 }, how: "Many clients request real pages again and again. Each request looks valid, but the server runs the full page every time.", signal: "Request rate climbs, repeated URLs, uniform headers, low cache hit rate.", best: "A WAF challenge, caching, and per-client rate limits.", eff: { waf: 0.78, rate: 0.55, scrub: 0.6 } },
  { id: "slow", name: "Slowloris", layer: "Layer 7 (web)", col: "#7bf15a", src: "single", vec: { bw: 5, conn: 85, cpu: 10, thr: 150 }, how: "Opens many connections and sends headers painfully slowly, never finishing. Every worker thread is held waiting. It uses almost no bandwidth.", signal: "Very low traffic, but many long-lived, incomplete requests from a few clients.", best: "Short header timeouts and a reverse proxy that buffers requests.", eff: { timeout: 0.95, waf: 0.3, rate: 0.25 } },
  { id: "post", name: "Login / POST flood", layer: "Layer 7 (application)", col: "#d56bff", src: "many", vec: { bw: 30, conn: 40, cpu: 145, thr: 70 }, how: "Hammers sign-in or search endpoints that trigger expensive work such as password hashing or database queries.", signal: "Spike in POSTs to one endpoint, many failed logins, database CPU climbing.", best: "Per-client rate limits with a challenge or CAPTCHA on the endpoint.", eff: { waf: 0.82, rate: 0.62, scrub: 0.4 } },
  { id: "bot", name: "Botnet DDoS", layer: "Layer 7, distributed", col: "#ff4d6d", src: "many", vec: { bw: 120, conn: 110, cpu: 120, thr: 110 }, how: "Thousands of infected devices attack together, each at a modest rate. No single source looks suspicious, but together they swamp every resource.", signal: "Traffic from huge numbers of unrelated addresses, each under any simple limit, all at the same time.", best: "Edge scrubbing with behavior analysis. Per-IP limits barely help because each bot is quiet.", eff: { scrub: 0.8, waf: 0.7, rate: 0.2 } },
];
const SHAPE: Record<string, MiniShape> = { syn: "dart", udp: "star", icmp: "ring", dns: "hex", ntp: "diamond", get: "tri", slow: "capsule", post: "plus", bot: "x" };
const DCOL: Record<Def, string> = { rate: "#ffd166", syn: "#4cc9f0", timeout: "#7bf15a", scrub: "#9b8cff", waf: "#d56bff", filter: "#38e8d0" };
const DSHORT: Record<Def, string> = { rate: "RATE", syn: "SYN", timeout: "TIMEOUT", scrub: "EDGE", waf: "WAF", filter: "FILTER" };
const clamp = (n: number) => Math.max(0, Math.min(160, n));
const reduce = (a: Atk, on: Set<Def>) => 1 - [...on].reduce((p, d) => p * (1 - (a.eff[d] ?? 0)), 1);

export function AttackLab() {
  const cv = useRef<HTMLCanvasElement>(null);
  const [atk, setAtk] = useState<Atk | null>(null);
  const [on, setOn] = useState<Set<Def>>(new Set());
  const [mystery, setMystery] = useState(false);
  const [opts, setOpts] = useState<Atk[]>([]);
  const [guess, setGuess] = useState<string | null>(null);
  const [score, setScore] = useState({ s: 0, streak: 0, tot: 0 });
  const [meters, setMeters] = useState<Record<Res, number>>({ bw: 8, conn: 6, cpu: 10, thr: 8 });
  const st = useRef({ atk: null as Atk | null, on: new Set<Def>(), m: { bw: 8, conn: 6, cpu: 10, thr: 8 } as Record<Res, number>, mystery: false });
  st.current.atk = atk; st.current.on = on; st.current.mystery = mystery;

  const launch = (a: Atk | null, hide = false) => { if (a && !hide) da.launch(a.id); setAtk(a); setMystery(hide); setGuess(null); if (!hide) setOn(new Set()); };
  const surprise = () => {
    const a = ATK[Math.floor(Math.random() * ATK.length)]!;
    const wrong = ATK.filter((x) => x.id !== a.id).sort(() => Math.random() - 0.5).slice(0, 3);
    setOpts([a, ...wrong].sort(() => Math.random() - 0.5)); setOn(new Set()); launch(a, true);
  };
  const answer = (id: string) => { if (guess || !atk) return; setGuess(id); const ok = id === atk.id; setScore((x) => ({ s: x.s + (ok ? 100 : 0), streak: ok ? x.streak + 1 : 0, tot: x.tot + 1 })); };
  const flip = (d: Def) => setOn((s) => { const n = new Set(s); if (n.has(d)) n.delete(d); else n.add(d); return n; });

  useEffect(() => {
    const c = cv.current!; const ctx = c.getContext("2d")!; const W = 900, H = 300;
    const fit = () => { const dpr = Math.min(1.5, devicePixelRatio || 1); const r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, (r.width * H) / W * dpr); return c.width / W; };
    let sc = fit(); const rs = () => { sc = fit(); }; addEventListener("resize", rs);
    let vis = true; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }, { threshold: 0.1 }); io.observe(c);
    type P = { x: number; y: number; vx: number; vy: number; col: string; big: boolean; fromRef?: boolean; cut: boolean };
    let ps: P[] = []; let sparks: { x: number; y: number; vx: number; vy: number; l: number; c: string }[] = []; let flashes: { y: number; t: number; c: string }[] = []; let raf = 0, last = performance.now(), hudT = 0, clock = 0;
    const att = Array.from({ length: 28 }, () => ({ x: 40 + Math.random() * 250, y: 28 + Math.random() * 250 }));
    const refl = Array.from({ length: 8 }, (_, i) => ({ x: 330 + (i % 2) * 70, y: 30 + i * 32 }));
    const SX = 660, SY = 150;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame); if (now - last < 12) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
      if (!vis || document.hidden) return;
      const { atk: a, on: d, m } = st.current; const red = a ? reduce(a, d) : 0;
      // meter targets
      const tgt: Record<Res, number> = { bw: 8, conn: 6, cpu: 10, thr: 8 };
      if (a) (Object.keys(tgt) as Res[]).forEach((k) => { tgt[k] = clamp(tgt[k] + a.vec[k] * (1 - red)); });
      (Object.keys(m) as Res[]).forEach((k) => { m[k] += (tgt[k] - m[k]) * Math.min(1, dt * 2.5); });
      // packets
      if (a) {
        const n = a.id === "slow" ? 0.4 : a.id === "bot" ? 6 : 3.5;
        const rate = n * (a.id === "slow" ? 1 : 1 + (1 - red) * 2) * dt * 60 * (a.src === "single" && a.id !== "slow" ? 0.6 : 1);
        for (let i = 0; i < rate; i++) {
          const cut = Math.random() < red;
          if (a.src === "reflect") { const r = refl[Math.floor(Math.random() * refl.length)]!; const s = att[Math.floor(Math.random() * 6)]!; ps.push({ x: s.x, y: s.y, vx: (r.x - s.x) * 1.4, vy: (r.y - s.y) * 1.4, col: a.col, big: false, cut: false, fromRef: true }); }
          else { const s = a.src === "single" ? att[0]! : att[Math.floor(Math.random() * att.length)]!; const dx = SX - s.x - 60, dy = SY - s.y + (Math.random() - 0.5) * 40; const sp = a.id === "slow" ? 130 : 260 + Math.random() * 90; const L = Math.hypot(dx, dy); ps.push({ x: s.x, y: s.y, vx: dx / L * sp, vy: dy / L * sp, col: a.col, big: a.id === "udp" || a.id === "icmp", cut }); }
        }
      }
      ps.forEach((p) => {
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.fromRef) { const r = refl.find((q) => Math.hypot(q.x - p.x, q.y - p.y) < 14); if (r && a) { p.fromRef = false; p.big = true; const dx = SX - 60 - r.x, dy = SY - r.y; const L = Math.hypot(dx, dy); p.vx = dx / L * 300; p.vy = dy / L * 300; p.cut = Math.random() < reduce(a, st.current.on); } }
        { const lay = DEF.filter((q) => st.current.on.has(q.k)); const wl = 566 - Math.max(1, lay.length) * 15; if (p.cut && lay.length && p.x > wl + 4) { const c = DCOL[lay[Math.floor(Math.random() * lay.length)]!.k]; for (let k = 0; k < 3; k++) sparks.push({ x: p.x, y: p.y, vx: -40 - Math.random() * 120, vy: (Math.random() - 0.5) * 160, l: 1, c }); if (Math.random() < 0.3) flashes.push({ y: p.y, t: clock, c }); p.x = 99999; } }
      });
      ps = ps.filter((p) => p.x < SX - 50 && p.x > -20 && p.y > -20 && p.y < H + 20); if (ps.length > 600) ps = ps.slice(-600);
      // draw
      ctx.setTransform(sc, 0, 0, sc, 0, 0); ctx.fillStyle = "#050818"; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = "rgba(255,255,255,.04)"; ctx.lineWidth = 1; for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      ctx.font = "700 11px 'JetBrains Mono',monospace"; ctx.textAlign = "left"; ctx.fillStyle = "rgba(255,120,120,.6)"; ctx.fillText(a ? (a.src === "single" ? "ONE SOURCE" : a.src === "reflect" ? "SPOOFED SOURCE + REFLECTORS" : "MANY SOURCES") : "TRAFFIC SOURCES", 12, 16); if (!a) { ctx.textAlign = "center"; ctx.fillStyle = "rgba(233,241,255,.75)"; ctx.font = "600 17px Inter,sans-serif"; ctx.fillText("Pick an attack above to start the simulation", W * 0.42, SY - 4); ctx.fillStyle = "rgba(233,241,255,.5)"; ctx.font = "500 13px Inter,sans-serif"; ctx.fillText("Then switch on defenses and watch the server meters", W * 0.42, SY + 20); ctx.textAlign = "left"; }
      ctx.fillStyle = "rgba(76,201,240,.6)"; ctx.fillText("YOUR SERVER", SX - 40, 16);
      // shield (edge defenses)
      { // defense wall: one brick layer per active defense, each in its own colour
        const lay = DEF.filter((q) => d.has(q.k)); const n = lay.length; const wl = 566 - Math.max(1, n) * 15;
        if (!n) { ctx.strokeStyle = "rgba(255,255,255,.22)"; ctx.setLineDash([6, 8]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(552, 30); ctx.lineTo(552, H - 20); ctx.stroke(); ctx.setLineDash([]); ctx.textAlign = "center"; ctx.fillStyle = "rgba(255,255,255,.4)"; ctx.font = "700 10px 'JetBrains Mono',monospace"; ctx.fillText("NO DEFENSES: WIDE OPEN", 552, H - 4); }
        else { lay.forEach((q, li) => { const x0 = wl + li * 15, col = DCOL[q.k]; ctx.save(); ctx.beginPath(); ctx.rect(x0, 28, 12, H - 50); ctx.clip(); ctx.fillStyle = "rgba(8,14,30,.95)"; ctx.fillRect(x0, 28, 12, H - 50); ctx.globalAlpha = 0.38 + 0.08 * Math.sin(clock * 2 + li); ctx.fillStyle = col; ctx.fillRect(x0, 28, 12, H - 50); ctx.globalAlpha = 1; ctx.strokeStyle = "rgba(0,0,0,.5)"; ctx.lineWidth = 1; for (let by = 28, r = 0; by < H - 22; by += 14, r++) { ctx.beginPath(); ctx.moveTo(x0, by); ctx.lineTo(x0 + 12, by); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x0 + (r % 2 ? 4 : 8), by); ctx.lineTo(x0 + (r % 2 ? 4 : 8), by + 14); ctx.stroke(); }
            for (const f of flashes) { const k = clock - f.t; if (k < 0.25) { ctx.globalAlpha = (1 - k / 0.25) * 0.4; ctx.fillStyle = "#fff"; ctx.fillRect(x0, f.y - 7, 12, 14); } } ctx.globalAlpha = 1; ctx.restore();
            ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.strokeRect(x0, 28, 12, H - 50); ctx.shadowBlur = 0;
            ctx.save(); ctx.translate(x0 + 6, 28 + (H - 50) / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.font = "800 9px 'JetBrains Mono',monospace"; ctx.fillText(DSHORT[q.k], 0, 3); ctx.restore(); });
          for (let t = 0; t < 4; t++) { const ty = 28 + t * ((H - 50) / 3); ctx.fillStyle = "#cfd8f5"; ctx.fillRect(wl - 4, ty - 3, 4, 6); ctx.fillRect(566 + 1, ty - 3, 4, 6); }
          ctx.textAlign = "center"; ctx.fillStyle = "rgba(233,241,255,.7)"; ctx.font = "700 10px 'JetBrains Mono',monospace"; ctx.fillText("DEFENSE WALL \u00B7 " + n + (n === 1 ? " LAYER" : " LAYERS"), wl + (n * 15) / 2, H - 4); }
        flashes = flashes.filter((f) => clock - f.t < 0.3); for (const q of sparks) { q.x += q.vx * dt; q.y += q.vy * dt; q.l -= dt * 2.2; } sparks = sparks.filter((q) => q.l > 0); for (const q of sparks) { ctx.globalAlpha = Math.max(0, q.l); ctx.fillStyle = q.c; ctx.fillRect(q.x, q.y, 2.5, 2.5); } ctx.globalAlpha = 1; }
      if (a && a.src !== "reflect") { ctx.strokeStyle = "rgba(255,255,255,.06)"; ctx.lineWidth = 1; att.forEach((s, i) => { if (i < (a.src === "single" ? 1 : 28)) { ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(SX - 52, SY); ctx.stroke(); } }); }
      att.forEach((s, i) => { if (a && (a.src !== "single" || i === 0)) { ctx.fillStyle = a.col; ctx.globalAlpha = i < (a.src === "single" ? 1 : 28) ? 0.9 : 0; } else { ctx.fillStyle = "rgba(255,255,255,.2)"; ctx.globalAlpha = i < 4 ? 1 : 0; } ctx.beginPath(); ctx.arc(s.x, s.y, 5, 0, 7); ctx.fill(); }); ctx.globalAlpha = 1;
      if (a?.src === "reflect") refl.forEach((r) => { ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineWidth = 2; ctx.strokeRect(r.x - 9, r.y - 9, 18, 18); });
      ctx.shadowBlur = 8; ps.forEach((p) => { ctx.shadowColor = p.col; ctx.fillStyle = p.col; mini(ctx, SHAPE[a?.id ?? "syn"] ?? "dart", p.x, p.y, p.big ? 6.5 : 3.8, Math.atan2(p.vy, p.vx), clock); }); ctx.shadowBlur = 0;
      const worst = Math.max(m.bw, m.conn, m.cpu, m.thr); const col = worst >= 100 ? "#ff4d6d" : worst >= 70 ? "#ffb020" : "#3ddc97";
      ctx.save(); ctx.translate(SX, SY); ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 18 + (worst >= 100 ? Math.sin(clock * 20) * 8 : 0); ctx.lineWidth = 3; ctx.fillStyle = "rgba(8,12,30,.95)"; ctx.beginPath(); for (let i = 0; i < 6; i++) { const t = Math.PI / 3 * i + Math.PI / 6; ctx.lineTo(Math.cos(t) * 52, Math.sin(t) * 52); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0; ctx.fillStyle = col; ctx.textAlign = "center"; ctx.font = "800 13px 'JetBrains Mono',monospace"; ctx.fillText(worst >= 100 ? "DOWN" : worst >= 70 ? "DEGRADED" : "ONLINE", 0, 5); ctx.restore();
      { // real users panel (right of server)
        const px = 742, pw = 146, py = 52, ph = 196; const served = Math.max(0, Math.min(100, Math.round(100 - Math.max(0, worst - 40) * (100 / 60)))); const sc2 = worst >= 100 ? "#ff4d6d" : worst >= 70 ? "#ffb020" : "#3ddc97";
        ctx.save(); ctx.fillStyle = "rgba(255,255,255,.03)"; ctx.strokeStyle = "rgba(255,255,255,.1)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 10); ctx.fill(); ctx.stroke();
        ctx.textAlign = "center"; ctx.font = "700 11px 'JetBrains Mono',monospace"; ctx.fillStyle = "rgba(233,241,255,.6)"; ctx.fillText("REAL USERS", px + pw / 2, py + 22);
        for (let i = 0; i < 3; i++) { const ux = px + 28 + i * 45, uy = py + 52; ctx.fillStyle = served > 50 ? "#38e8d0" : "rgba(255,255,255,.25)"; ctx.beginPath(); ctx.arc(ux, uy - 7, 7, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(ux, uy + 16, 12, Math.PI, 0); ctx.fill(); }
        ctx.fillStyle = sc2; ctx.font = "800 30px 'JetBrains Mono',monospace"; ctx.fillText(served + "%", px + pw / 2, py + 116);
        ctx.font = "600 12px Inter,sans-serif"; ctx.fillStyle = "rgba(233,241,255,.75)"; ctx.fillText("can still get in", px + pw / 2, py + 136);
        ctx.fillStyle = sc2; ctx.font = "700 12px Inter,sans-serif"; ctx.fillText(worst >= 100 ? "Locked out" : worst >= 70 ? "Slow, timing out" : "Pages load fine", px + pw / 2, py + 168);
        ctx.restore(); }
      if (performance.now() - hudT > 160) { hudT = performance.now(); setMeters({ ...m }); }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", rs); io.disconnect(); };
  }, []);

  const worst = Math.max(...Object.values(meters));
  const status = worst >= 100 ? "DOWN" : worst >= 70 ? "DEGRADED" : "ONLINE";
  const hide = mystery && !guess;
  const red = atk ? Math.round(reduce(atk, on) * 100) : 0;
  return (
    <div className="nm-card">
      <h2>Attack lab: nine ways to attack a server</h2>
      <div className="sub">Pick an attack and watch what it does to the server. Then turn on defenses and see which ones actually help. This is a local simulation: no traffic is sent anywhere.</div>
      <div className="dx-tabs">
        {ATK.map((a) => <button key={a.id} className={"dx-tab" + (atk?.id === a.id && !mystery ? " on" : "")} style={{ "--c": a.col } as React.CSSProperties} onClick={() => launch(a)}><ShapeIcon shape={SHAPE[a.id] ?? "dart"} c={a.col} />{a.name}</button>)}
        <button className="dx-tab dx-sur" onClick={surprise}>Surprise attack: identify it</button>
        {atk && <button className="dx-tab" onClick={() => { setAtk(null); setMystery(false); setOn(new Set()); }}>Stop attack</button>}
      </div>
      <canvas ref={cv} className="dx-cv" aria-label="Attack simulation" />
      <div className="dx-meters">
        {RES.map((r) => { const v = meters[r.k]; const col = v >= 100 ? "#ff4d6d" : v >= 70 ? "#ffb020" : "#3ddc97"; return (
          <div key={r.k} className="dx-m"><span>{r.name}</span><div><i style={{ width: `${Math.min(100, v / 1.6)}%`, background: col }} /></div><b style={{ color: col }}>{Math.round(Math.min(160, v))}%</b></div>); })}
        <div className="dx-m"><span>Server</span><b style={{ color: status === "ONLINE" ? "#3ddc97" : status === "DEGRADED" ? "#ffb020" : "#ff4d6d" }}>{status}</b></div>
      </div>
      <div className="dx-def">
        <b>Defenses</b>
        {DEF.map((d) => <button key={d.k} className={"dx-chip" + (on.has(d.k) ? " on" : "")} aria-pressed={on.has(d.k)} onClick={() => flip(d.k)} title={d.what}>{d.name}</button>)}
        {atk && <span className="dx-red">Traffic stopped: <b>{red}%</b></span>}
      </div>
      {atk && hide && (
        <div className="dx-guess"><p className="lb-out big">The server is under attack. Look at which resources are spiking, then pick the attack.</p>
          <div className="ar-btns">{opts.map((o) => <button key={o.id} className="lb-btn ghost" onClick={() => answer(o.id)}>{o.name}</button>)}</div></div>
      )}
      {atk && !hide && (
        <div className="dx-info" style={{ borderColor: atk.col }}>
          {mystery && <p className={"lb-out big " + (guess === atk.id ? "good" : "bad")}>{guess === atk.id ? "Correct." : "Not quite."} It was a {atk.name}.</p>}
          <h3 style={{ color: atk.col }}>{atk.name} <small>{atk.layer}</small></h3>
          <p><b>How it works:</b> {atk.how}</p>
          <p><b>What the detector sees:</b> {atk.signal}</p>
          <p><b>Best defense:</b> {atk.best}</p>
          {!mystery && red < 60 && <p className="dx-hint">Try turning on the best defense above.</p>}
        </div>
      )}
      {!atk && <div className="nm-note">Each attack exhausts something different. Floods use up bandwidth, SYN floods fill the connection table, and slow or application attacks use threads and CPU with little traffic. That is why no single defense stops them all.</div>}
      <div className="nm-note">Surprise score: {score.s} · streak {score.streak} · {score.tot} played</div>
    </div>
  );
}
