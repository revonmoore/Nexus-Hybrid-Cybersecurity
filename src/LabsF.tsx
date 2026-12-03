import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Frame } from "./LabFrame";

/* FIREWALL SIEGE: a real-time threat-model game.
   The six STRIDE threat families attack the firewall in waves, probing for a way through. Hit the matching
   control before the probe succeeds. A browser simulation; every threat is generated randomly each run. */

const W = 1000, H = 540, WALL = 470, SX = 820, SY = 270;
type Cat = { k: string; name: string; ctl: string; col: string; what: string; items: string[] };
const CATS: Cat[] = [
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
type Th = { id: number; cat: number; text: string; x: number; y: number; vx: number; state: "in" | "probe" | "through" | "dead"; t: number; chain: number[]; step: number; boss: boolean; jit: number; desc: string };
type Fx = { x: number; y: number; vx: number; vy: number; l: number; c: string };
type Hud = { health: number; score: number; wave: number; combo: number; run: boolean; over: boolean; blocked: number; missed: number[]; tip: string; cd: number[]; best: number; seen: number };
const bestGet = () => { try { return Number(localStorage.getItem("nexus-siege-best") || 0); } catch { return 0; } };
const bestSet = (n: number) => { try { localStorage.setItem("nexus-siege-best", String(n)); } catch { /* ignore */ } };
const fit = (c: HTMLCanvasElement) => { const dpr = Math.min(2, devicePixelRatio || 1); const r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, (r.width * H) / W * dpr); return c.width / W; };
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;

export function ThreatLive() {
  const cv = useRef<HTMLCanvasElement>(null);
  const api = useRef({ start: () => {}, fire: (_i: number) => {} });
  const [h, setH] = useState<Hud>({ health: 100, score: 0, wave: 1, combo: 0, run: false, over: false, blocked: 0, missed: [0, 0, 0, 0, 0, 0], tip: "", cd: [0, 0, 0, 0, 0, 0], best: bestGet(), seen: 0 });

  useEffect(() => {
    const c = cv.current!; const ctx = c.getContext("2d")!; let sc = fit(c);
    const rs = () => { sc = fit(c); }; addEventListener("resize", rs);
    let vis = true; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }, { threshold: 0.1 }); io.observe(c);
    let th: Th[] = [], fx: Fx[] = [], beams: { x: number; y: number; col: string; t: number }[] = [];
    const seen = new Set<string>(); let run = false, over = false, health = 100, score = 0, wave = 1, waveT = 0, combo = 0, blocked = 0, clock = 0, spawnT = 1, id = 0, tip = "", tipT = 0, flash = 0, wallFlash = 0, hudT = 0, best = bestGet(), raf = 0, last = performance.now(), bossDone = 0;
    let missed = [0, 0, 0, 0, 0, 0]; const cd = [0, 0, 0, 0, 0, 0]; let shake = 0; let misfire = -1, misfireT = 0;
    const lanes = [80, 150, 220, 290, 360, 430, 495];

    const burst = (x: number, y: number, col: string, n: number, sp = 200) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 30 + Math.random() * sp; fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 0.5 + Math.random() * 0.6, c: col }); } };
    const reset = () => { th = []; fx = []; beams = []; health = 100; score = 0; wave = 1; waveT = 0; combo = 0; blocked = 0; spawnT = 1; tip = "Match the colour: press 1-6 or tap a control"; tipT = clock + 4; over = false; run = true; missed = [0, 0, 0, 0, 0, 0]; bossDone = 0; };
    api.current.start = reset;

    const spawn = (boss = false) => {
      const maxCat = wave === 1 ? 3 : wave === 2 ? 5 : 6; const pool = wave === 1 ? [0, 3, 4] : wave === 2 ? [0, 1, 3, 4, 5] : [0, 1, 2, 3, 4, 5];
      const y = pick(lanes.filter((l) => !th.some((q) => q.state === "in" && Math.abs(q.y - l) < 30 && q.x < 140)));
      if (y === undefined) return;
      void maxCat;
      const cat = pick(pool);
      if (boss) {
        const chain = [rnd(0, 5), rnd(0, 5), rnd(0, 5)]; chain.forEach((v, i) => { if (i && v === chain[i - 1]) chain[i] = (v + 1) % 6; });
        th.push({ id: ++id, cat: chain[0]!, text: "ZERO-DAY EXPLOIT", x: -30, y: 270, vx: 38, state: "in", t: 0, chain, step: 0, boss: true, jit: 0, desc: "chained exploit: break all three layers in order" }); tip = "ZERO-DAY: break all three layers in order"; tipT = clock + 4; return;
      }
      const it = pick(CATS[cat]!.items).split("|"); seen.add(it[0]!); th.push({ id: ++id, cat, text: it[0]!, desc: it[1] ?? "", x: -30, y, vx: 52 + wave * 9 + Math.random() * 18, state: "in", t: 0, chain: [cat], step: 0, boss: false, jit: Math.random() * 6 });
    };

    const fire = (i: number) => {
      if (!run || over || cd[i]! > 0) return;
      const list = th.filter((q) => (q.state === "in" || q.state === "probe") && q.chain[q.step] === i).sort((a, b) => b.x - a.x);
      const t = list[0];
      cd[i] = 0.35;
      if (!t) { combo = 0; misfire = i; misfireT = clock; tip = `No ${CATS[i]!.name} threat right now. ${CATS[i]!.ctl} stops ${CATS[i]!.what}`; tipT = clock + 2.5; return; }
      beams.push({ x: t.x, y: t.y, col: CATS[i]!.col, t: clock }); burst(t.x, t.y, CATS[i]!.col, t.boss ? 30 : 18);
      if (t.boss) { t.step++; score += 60 * (1 + Math.floor(combo / 4)); if (t.step >= t.chain.length) { t.state = "dead"; burst(t.x, t.y, "#ffd166", 80, 400); shake = 0.5; health = Math.min(100, health + 20); score += 400; bossDone++; tip = "Zero-day neutralised +20 health"; tipT = clock + 3; } else { t.cat = t.chain[t.step]!; t.t = 0; t.state = "probe"; } return; }
      t.state = "dead"; tip = `STOPPED · ${t.text}: ${t.desc}`; tipT = clock + 3; blocked++; combo++; score += 10 * (1 + Math.floor(combo / 4)) * (t.state === "dead" ? 1 : 1);
    };
    api.current.fire = fire;
    const key = (e: KeyboardEvent) => { const tg = e.target as HTMLElement | null; if (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) return; if (!vis || !run) return; if (e.key >= "1" && e.key <= "6") { e.preventDefault(); fire(Number(e.key) - 1); } };
    addEventListener("keydown", key);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!vis || document.hidden) return;
      clock += dt;
      for (let i = 0; i < 6; i++) cd[i] = Math.max(0, cd[i]! - dt);
      if (run && !over) {
        waveT += dt; if (waveT > 28) { waveT = 0; wave++; tip = `WAVE ${wave}`; tipT = clock + 2.5; if (wave % 4 === 0) spawn(true); }
        spawnT -= dt; if (spawnT <= 0) { spawn(); if (wave >= 3 && Math.random() < 0.3) setTimeout(() => run && spawn(), 250); spawnT = Math.max(0.55, 2 - wave * 0.15) * (0.7 + Math.random() * 0.6); }
        const probeTime = Math.max(1.5, 3.2 - wave * 0.2);
        for (const q of th) {
          if (q.state === "in") { q.x += q.vx * dt; if (q.x >= WALL - 26) { q.x = WALL - 26; q.state = "probe"; q.t = 0; wallFlash = clock; } }
          else if (q.state === "probe") { q.t += dt; q.jit += dt * 14; if (q.t >= (q.boss ? probeTime * 2.4 : probeTime)) { q.state = "through"; shake = 0.4; flash = clock; combo = 0; missed[q.chain[q.step]!]!++; tip = `BREACH · ${q.text}: ${q.desc}. ${CATS[q.chain[q.step]!]!.ctl} would have stopped it`; tipT = clock + 3.5; burst(WALL, q.y, "#ff4d6d", 24); } }
          else if (q.state === "through") { q.x += 360 * dt; const dy = SY - q.y; q.y += dy * Math.min(1, dt * 3); if (q.x >= SX - 40) { q.state = "dead"; health -= q.boss ? 35 : 12; flash = clock; shake = 0.45; burst(SX, SY, "#ff4d6d", 36, 300); } }
        }
        th = th.filter((q) => q.state !== "dead");
        health = Math.min(100, health + dt * 0.4);
        if (health <= 0) { health = 0; over = true; run = false; if (score > best) { best = Math.round(score); bestSet(best); } }
      }
      for (const f of fx) { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.98; f.vy *= 0.98; f.l -= dt; } fx = fx.filter((f) => f.l > 0);
      beams = beams.filter((b) => clock - b.t < 0.2); shake = Math.max(0, shake - dt);

      // ---- draw ----
      ctx.setTransform(sc, 0, 0, sc, 0, 0);
      ctx.save(); if (shake > 0) ctx.translate((Math.random() - 0.5) * 12 * shake, (Math.random() - 0.5) * 12 * shake);
      const bg = ctx.createLinearGradient(0, 0, W, 0); bg.addColorStop(0, "#1a0610"); bg.addColorStop(0.47, "#0a0f26"); bg.addColorStop(1, "#04121a"); ctx.fillStyle = bg; ctx.fillRect(-20, -20, W + 40, H + 40);
      ctx.strokeStyle = "rgba(138,164,208,.08)"; ctx.lineWidth = 1; for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); } for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      ctx.font = "700 11px 'JetBrains Mono',monospace"; ctx.textAlign = "left"; ctx.fillStyle = "rgba(255,120,140,.55)"; ctx.fillText("THE INTERNET", 18, 24); ctx.fillStyle = "rgba(100,230,220,.6)"; ctx.fillText("YOUR APPLICATION", WALL + 60, 24);
      // lane guides
      ctx.strokeStyle = "rgba(255,255,255,.04)"; for (const l of lanes) { ctx.beginPath(); ctx.moveTo(0, l); ctx.lineTo(WALL, l); ctx.stroke(); }
      // firewall
      const wf = clock - wallFlash < 0.3;
      for (let y = 40; y < H - 20; y += 26) { const hot = th.some((q) => q.state === "probe" && Math.abs(q.y - y - 13) < 40); ctx.fillStyle = hot ? `rgba(255,${80 + Math.sin(clock * 20) * 40},90,.85)` : "rgba(56,232,208,.55)"; ctx.shadowColor = hot ? "#ff4d6d" : "#38e8d0"; ctx.shadowBlur = hot ? 18 : 8; ctx.fillRect(WALL - 6, y, 12, 22); ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fillRect(WALL - 6, y, 4, 22); }
      ctx.shadowBlur = 0; ctx.save(); ctx.translate(WALL, 270); ctx.rotate(-Math.PI / 2); ctx.fillStyle = wf ? "#fff" : "rgba(233,241,255,.7)"; ctx.font = "800 15px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.fillText("FIREWALL  /  WAF", 0, -16); ctx.restore();
      // server + db
      const hc = health > 55 ? "#22e58a" : health > 25 ? "#ffb020" : "#ff4d6d";
      ctx.save(); ctx.translate(SX, SY); ctx.shadowColor = hc; ctx.shadowBlur = clock - flash < 0.3 ? 40 : 18; ctx.fillStyle = "rgba(6,12,30,.95)"; ctx.strokeStyle = hc; ctx.lineWidth = 3; ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; ctx.lineTo(Math.cos(a) * 62, Math.sin(a) * 62); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
      ctx.strokeStyle = hc; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) ctx.strokeRect(-22, -26 + i * 18, 44, 14); ctx.fillStyle = hc; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(14, -19 + i * 18, 2.2, 0, 7); ctx.fill(); }
      ctx.restore(); ctx.textAlign = "center"; ctx.fillStyle = "#e4eeff"; ctx.font = "700 12px 'JetBrains Mono',monospace"; ctx.fillText("APP + DATABASE", SX, SY + 86); ctx.fillStyle = hc; ctx.fillText(`${Math.round(health)}% healthy`, SX, SY + 102);
      ctx.strokeStyle = hc; ctx.globalAlpha = 0.5; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(SX, SY, 80, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * health) / 100); ctx.stroke(); ctx.globalAlpha = 1;
      // beams
      for (const b of beams) { const a = 1 - (clock - b.t) / 0.2; ctx.strokeStyle = b.col; ctx.globalAlpha = a; ctx.lineWidth = 6 * a; ctx.shadowColor = b.col; ctx.shadowBlur = 20; ctx.beginPath(); ctx.moveTo(WALL + 8, b.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.shadowBlur = 0; ctx.globalAlpha = 1; }
      // threats
      for (const q of th) {
        const cat = CATS[q.chain[q.step]!]!; const col = cat.col; const R = q.boss ? 40 : 24;
        let X = q.x, Y = q.y; if (q.state === "probe") { X += Math.sin(q.jit) * 3; Y += Math.cos(q.jit * 1.3) * 7; }
        if (q.state === "probe") { ctx.strokeStyle = "rgba(255,77,109,.55)"; ctx.lineWidth = 1.5; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(X + R, Y); ctx.lineTo(WALL, Y + (Math.random() - 0.5) * 70); ctx.stroke(); } }
        ctx.save(); ctx.translate(X, Y); ctx.shadowColor = col; ctx.shadowBlur = 18; ctx.fillStyle = "rgba(8,10,26,.95)"; ctx.strokeStyle = col; ctx.lineWidth = q.boss ? 4 : 3;
        ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.rect(-R * 0.72, -R * 0.72, R * 1.44, R * 1.44); ctx.fill(); ctx.stroke(); ctx.rotate(-Math.PI / 4); ctx.shadowBlur = 0;
        ctx.fillStyle = col; ctx.font = `800 ${q.boss ? 28 : 20}px 'JetBrains Mono',monospace`; ctx.textAlign = "center"; ctx.fillText(cat.k, 0, q.boss ? 10 : 7);
        if (q.state === "probe") { const tot = q.boss ? Math.max(1.5, 3.2 - wave * 0.2) * 2.4 : Math.max(1.5, 3.2 - wave * 0.2); ctx.strokeStyle = "#ff4d6d"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, R + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, q.t / tot)); ctx.stroke(); }
        ctx.restore();
        ctx.textAlign = "center"; ctx.fillStyle = "#e4eeff"; ctx.font = "600 11px 'JetBrains Mono',monospace"; ctx.fillText(q.text, X, Y + R + 17);
        if (q.boss) { for (let s = 0; s < q.chain.length; s++) { ctx.fillStyle = s < q.step ? "rgba(255,255,255,.15)" : CATS[q.chain[s]!]!.col; ctx.beginPath(); ctx.arc(X - 22 + s * 22, Y - R - 14, s === q.step ? 8 : 5, 0, 7); ctx.fill(); } }
      }
      for (const f of fx) { ctx.globalAlpha = Math.max(0, Math.min(1, f.l * 1.6)); ctx.fillStyle = f.c; ctx.fillRect(f.x, f.y, 3, 3); } ctx.globalAlpha = 1;
      ctx.restore();
      if (clock < tipT && tip) { ctx.textAlign = "center"; ctx.font = "700 13px 'JetBrains Mono',monospace"; const mid = tip.length > 84 ? tip.lastIndexOf(" ", Math.floor(tip.length / 2) + 10) : -1; const lines = mid > 0 ? [tip.slice(0, mid), tip.slice(mid + 1)] : [tip]; const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 28; const bh = 14 + lines.length * 18, cx = WALL / 2 + 60, by = H - 22 - bh; ctx.fillStyle = "rgba(3,7,22,.88)"; ctx.fillRect(cx - w / 2, by, w, bh); ctx.strokeStyle = tip.startsWith("BREACH") ? "#ff4d6d" : tip.startsWith("STOPPED") ? "#3ddc97" : "#ffd166"; ctx.lineWidth = 1; ctx.strokeRect(cx - w / 2, by, w, bh); ctx.fillStyle = ctx.strokeStyle; lines.forEach((l, i) => ctx.fillText(l, cx, by + 19 + i * 18)); }
      void misfire; void misfireT; void bossDone;
      if (performance.now() - hudT > 160) { hudT = performance.now(); setH({ health: Math.round(health), score: Math.round(score), wave, combo, run, over, blocked, missed: [...missed], tip, cd: [...cd], best: Math.max(best, Math.round(score)), seen: seen.size }); }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", rs); removeEventListener("keydown", key); io.disconnect(); };
  }, []);

  const worst = h.missed.indexOf(Math.max(...h.missed));
  return (
    <Frame eyebrow="Live defence" title="Firewall Siege: stop the attack in real time" note="A browser simulation. Threat names are random every run. Press 1 to 6 or tap a control when you see the matching colour.">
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
        <div className="ts-ctl">
          {CATS.map((c, i) => (
            <button key={c.k} onClick={() => api.current.fire(i)} style={{ "--c": c.col } as CSSProperties} className={h.cd[i]! > 0 ? "cool" : ""}>
              <em>{i + 1}</em><b>{c.ctl}</b><small>stops {c.name}</small>
            </button>
          ))}
        </div>
      </div>
    </Frame>
  );
}
