/* SOC Triage: a conveyor of web requests rolls toward the server. Decide ALLOW or BLOCK for the front request before it reaches the scanner.
   Blocking a bad request scores. Letting it through hurts the server. Blocking a normal customer hurts customer trust. Everything here runs in the browser. */
import { useEffect, useRef, useState } from "react";
import "./labs.css";
import "./playground.css";
import { grit } from "./gritfx";
import { dg as snd, pg, sg, useSound } from "./dgsound";

type Item = { m: string; path: string; who: string; body: string; bad: boolean; tag: string; why: string; ch?: boolean };
const ITEMS: Item[] = [
  { m: "GET", path: "/products?q=O'Brien", who: "198.51.100.23 · US", body: "customer searching a surname", bad: false, tag: "Look-alike", why: "A normal surname with an apostrophe. Real SQL injection needs more, like OR 1=1 or UNION SELECT." },
  { m: "POST", path: "/login", who: "203.0.113.40 · CA", body: "user=maria  pass=•••••••• (1st try)", bad: false, tag: "Look-alike", why: "One ordinary login attempt from a known customer." },
  { m: "POST", path: "/reviews", who: "192.0.2.77 · UK", body: "Love it! 5 stars <3 would buy again", bad: false, tag: "Look-alike", why: "A heart emoticon is not a script tag. Real XSS needs <script> or an event handler." },
  { m: "GET", path: "/search?q=select+size+10", who: "198.51.100.9 · US", body: "shopping for size 10 shoes", bad: false, tag: "Look-alike", why: "The word 'select' in plain shopping text is harmless on its own." },
  { m: "POST", path: "/contact", who: "203.0.113.88 · DE", body: "Hi, order #4417 has not arrived", bad: false, tag: "Look-alike", why: "A normal support message." },
  { m: "GET", path: "/docs/script-tutorial", who: "192.0.2.14 · US", body: "reading a tutorial page", bad: false, tag: "Look-alike", why: "The word 'script' in a URL path is fine." },
  { m: "GET", path: "/health", who: "10.0.0.5 · internal", body: "monitoring probe, every 30 s", bad: false, tag: "Look-alike", why: "A known internal health check. Blocking it would raise false alarms." },
  { m: "POST", path: "/checkout", who: "198.51.100.61 · US", body: "cart: 3 items, card on file", bad: false, tag: "Look-alike", why: "A normal purchase from a signed-in customer." },
  { m: "PUT", path: "/profile", who: "203.0.113.5 · FR", body: "bio: I love coding & coffee", bad: false, tag: "Look-alike", why: "An ampersand is just text." },
  { m: "GET", path: "/static/logo.png", who: "192.0.2.201 · US", body: "browser loading an image", bad: false, tag: "Look-alike", why: "A normal static file." },
  { m: "GET", path: "/products?id=1' OR '1'='1", who: "45.9.148.7 · ??", body: "always-true condition in the id", bad: true, tag: "SQL injection", why: "OR '1'='1' makes the database condition always true. That is SQL injection. A WAF blocks it." },
  { m: "POST", path: "/login", who: "45.9.148.7 · ??", body: "user=admin'--  pass=x", bad: true, tag: "SQL injection", why: "The '-- comments out the password check. Classic SQL injection." },
  { m: "GET", path: "/products?id=1 UNION SELECT card,cvv", who: "185.220.101.4 · ??", body: "tries to read the cards table", bad: true, tag: "SQL injection", why: "UNION SELECT bolts a second query on to steal other tables." },
  { m: "POST", path: "/reviews", who: "185.220.101.9 · ??", body: "<script>steal(document.cookie)</script>", bad: true, tag: "XSS", why: "A script in a review would run in every visitor's browser. A CSP and output encoding stop it." },
  { m: "GET", path: "/search?q=<img src=x onerror=…>", who: "185.220.101.9 · ??", body: "event handler hidden in an image tag", bad: true, tag: "XSS", why: "onerror runs code when the image fails. Another XSS trick." },
  { m: "GET", path: "/files?path=../../etc/passwd", who: "45.9.148.30 · ??", body: "climbing out of the web folder", bad: true, tag: "Path traversal", why: "../ walks up the folders to read system files." },
  { m: "POST", path: "/login ×40", who: "203.0.113.9 · ??", body: "40 attempts in 5 s, same IP", bad: true, tag: "Brute force", why: "Far too many logins, too fast. A rate limit and lockout stop it." },
  { m: "POST", path: "/login", who: "12 IPs · 12 accounts", body: "all use pass=Winter2026!", bad: true, tag: "Credential stuffing", why: "One password tried across many accounts. MFA stops it." },
  { m: "GET", path: "/admin", who: "91.240.118.2 · ??", body: "no session, no login", bad: true, tag: "Auth bypass", why: "An admin page with no login. Access control must refuse it." },
  { m: "POST", path: "/api/run", who: "45.9.148.7 · ??", body: "cmd=;cat /etc/shadow", bad: true, tag: "Command injection", why: "A ; lets the attacker run a second command on the server." },
  { m: "POST", path: "/upload", who: "185.220.101.4 · ??", body: "file: shell.php (a web shell)", bad: true, tag: "Web shell", why: "Uploading a script the server would run gives the attacker control." },
  { m: "GET", path: "/ping?id=7f3a", who: "45.9.148.99 · C2", body: "beacon every 60 s to a bad domain", bad: true, tag: "Botnet beacon", why: "A machine phoning home to a command server. Block it and find the infected host." },
  { m: "POST", path: "/login", who: "177.12.4.9 · BR (new)", body: "right password, new country and device", bad: false, ch: true, tag: "Risky login", why: "The password is right but the place and device are new. Ask for MFA: allowing risks theft, blocking locks out a real customer." },
  { m: "POST", path: "/transfer", who: "198.51.100.61 · US", body: "$4,900 to a brand-new payee at 3 a.m.", bad: false, ch: true, tag: "Risky payment", why: "Could be the customer or a thief with their session. Challenge with MFA." },
  { m: "GET", path: "/account/export", who: "10.0.4.22 · staff", body: "full customer list, 2 a.m., new laptop", bad: false, ch: true, tag: "Risky export", why: "A real staff login doing something unusual. Verify before releasing data." },
  { m: "POST", path: "/login", who: "104.28.9.3 · Tor exit", body: "known customer, but via an anonymiser", bad: false, ch: true, tag: "Risky login", why: "Privacy tools are not proof of attack. Ask for a second factor." },
  { m: "POST", path: "/password-reset", who: "203.0.113.50 · IN", body: "reset requested 6 times for one account", bad: false, ch: true, tag: "Risky reset", why: "Might be a forgetful user or an account takeover attempt. Verify identity." },
];
const W = 1000, H = 440, BY = 200, CW = 190, CH = 92, GATE = 770;
const mono = "'JetBrains Mono',ui-monospace,monospace";
type Cd = { id: number; x: number; it: Item };
type Ef = { id: number; x: number; y: number; vx: number; vy: number; rot: number; t: number; it: Item; kind: "allow" | "block" | "slip" | "chal" };
type Hud = { server: number; trust: number; score: number; best: number; wave: number; streak: number; run: boolean; over: boolean; why: string; good: boolean; done: number; wrong: Record<string, number>; reason: string; charge: number; rush: boolean; lock: boolean };
const bestGet = () => { try { return Number(localStorage.getItem("nexus-triage-best") || 0); } catch { return 0; } };
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;

export default function SocTriage() {
  const cv = useRef<HTMLCanvasElement>(null);
  const api = useRef({ start: () => {}, decide: (_a: "allow" | "block" | "chal") => {}, lockdown: () => {} });
  const [h, setH] = useState<Hud>({ server: 100, trust: 100, score: 0, best: bestGet(), wave: 1, streak: 0, run: false, over: false, why: "", good: true, done: 0, wrong: {}, reason: "", charge: 0, rush: false, lock: false });
  const [sOn, setSOn] = useSound();

  useEffect(() => {
    const c = cv.current!, ctx = c.getContext("2d")!;
    let sc = 1; const fit = () => { const dpr = Math.min(1.5, devicePixelRatio || 1), r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, (r.width * H) / W * dpr); sc = c.width / W; }; fit(); addEventListener("resize", fit);
    let vis = true; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }); io.observe(c);
    let cards: Cd[] = [], efs: Ef[] = [], run = false, over = false, server = 100, trust = 100, score = 0, done = 0, streak = 0, clock = 0, id = 0, best = bestGet(), last = performance.now(), hudT = 0, raf = 0, why = "", good = true, reason = "", flashS = -9, flashT = -9, wrong: Record<string, number> = {}, lastBad = false, charge = 0, rush = 0, lock = 0, nextRush = 14;
    const wave = () => 1 + Math.floor(done / 10);
    const spawn = () => { const amb = wave() >= 2 && Math.random() < 0.2; const bad = Math.random() < Math.min(0.62, 0.42 + wave() * 0.03) || (!lastBad && Math.random() < 0.15); lastBad = bad; cards.push({ id: ++id, x: -CW, it: amb ? pick(ITEMS.filter((q) => q.ch)) : pick(ITEMS.filter((q) => q.bad === bad && !q.ch)) }); };
    const start = () => { snd.start(); cards = []; efs = []; server = 100; trust = 100; score = 0; done = 0; streak = 0; clock = 0; wrong = {}; charge = 0; rush = 0; lock = 0; nextRush = 14; why = "A or → ALLOW · B or ← BLOCK · S or ↓ VERIFY with MFA"; good = true; reason = ""; over = false; run = true; spawn(); };
    api.current.start = start;
    const front = () => { let f: Cd | undefined; for (const q of cards) if (q.x > -CW * 0.3 && (!f || q.x > f.x)) f = q; return f; };
    const hurtServer = (n: number) => { server = Math.max(0, server - n); flashS = clock; sg.crack(1 - server / 100); };
    const decide = (act: "allow" | "block" | "chal") => {
      if (!run || over) return; const f = front(); if (!f) return; cards = cards.filter((q) => q !== f); done++;
      const it = f.it; let ok = false, kind: Ef["kind"] = act === "chal" ? "chal" : act;
      if (it.ch) {
        if (act === "chal") { ok = true; score += 20 * (1 + Math.floor(streak / 5)); streak++; good = true; why = "VERIFIED · " + it.tag + ": " + it.why; trust = Math.min(100, trust + 2); pg.detect(); }
        else if (act === "allow") { why = "ACCOUNT TAKEN · " + it.tag + " should have been verified. " + it.why; hurtServer(10); pg.leak(); }
        else { why = "LOCKED OUT A CUSTOMER · " + it.tag + ". " + it.why; trust = Math.max(0, trust - 8); flashT = clock; sg.miss(); }
      } else if (act === "chal") {
        if (it.bad) { score += 5; good = true; ok = true; why = "STOPPED, but slowly · " + it.tag + " was an obvious attack: just BLOCK it. Verifying wastes analyst time. " + it.why; pg.ban(); }
        else { trust = Math.max(0, trust - 3); good = false; streak = 0; why = "ANNOYED A CUSTOMER · a normal request did not need MFA. " + it.why; sg.miss(); }
        if (!ok && !it.bad) wrong["Over-checking"] = (wrong["Over-checking"] ?? 0) + 1;
      } else {
        ok = act === "allow" !== it.bad;
        if (ok) { streak++; score += 10 * (1 + Math.floor(streak / 5)); trust = Math.min(100, trust + 1); server = Math.min(100, server + 1); good = true; why = (it.bad ? "BLOCKED · " + it.tag + ": " : "ALLOWED · normal request: ") + it.why; if (act === "allow") pg.openPort(); else pg.ban(); }
        else if (act === "allow") { why = "BREACH · " + it.tag + " got through: " + it.why; hurtServer(it.tag === "Botnet beacon" || it.tag === "Web shell" ? 20 : 14); pg.leak(); }
        else { why = "WRONG BLOCK · a real customer was turned away. " + it.why; trust = Math.max(0, trust - 12); flashT = clock; sg.miss(); }
      }
      if (ok) { charge = Math.min(8, charge + 1); if (streak > 0 && streak % 5 === 0) sg.streak(); } else { streak = 0; wrong[it.tag] = (wrong[it.tag] ?? 0) + 1; good = false; }
      efs.push({ id: f.id, x: f.x, y: BY, vx: act === "allow" ? 520 : 0, vy: act === "block" ? 60 : act === "chal" ? -140 : 0, rot: 0, t: clock, it, kind });
      if (server <= 0 || trust <= 0) end(server <= 0 ? "SERVER BREACHED" : "CUSTOMERS GONE");
    };
    const lockdown = () => { if (!run || over || charge < 8 || lock > 0) return; charge = 0; lock = 5; pg.def(true); why = "LOCKDOWN: the belt slows for 5 seconds"; good = true; };
    api.current.lockdown = lockdown;
    api.current.decide = decide;
    const end = (r: string) => { over = true; run = false; reason = r; sg.shatter(); if (score > best) { best = score; try { localStorage.setItem("nexus-triage-best", String(best)); } catch { /* ignore */ } } };
    const keyH = (e: KeyboardEvent) => { const tg = e.target as HTMLElement | null; if (tg && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(tg.tagName)) return; if (!vis || !run) return; const k = e.key.toLowerCase(); if (k === "arrowright" || k === "a") { e.preventDefault(); decide("allow"); } else if (k === "arrowleft" || k === "b") { e.preventDefault(); decide("block"); } else if (k === "arrowdown" || k === "s") { e.preventDefault(); decide("chal"); } else if (k === " ") { e.preventDefault(); lockdown(); } };
    addEventListener("keydown", keyH);

    const card = (q: { x: number; it: Item }, y: number, alpha: number, focus: boolean, stamp?: "allow" | "block" | "chal") => {
      const it = q.it, x = q.x - CW / 2, col = it.m === "GET" ? "#4aa8ff" : it.m === "POST" ? "#ffb020" : "#c06bff";
      ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y - CH / 2);
      ctx.shadowColor = focus ? "#ffd166" : "rgba(0,0,0,.6)"; ctx.shadowBlur = focus ? 22 : 8; ctx.fillStyle = "#191108"; ctx.beginPath(); ctx.roundRect(0, 0, CW, CH, 8); ctx.fill(); ctx.shadowBlur = 0;
      ctx.strokeStyle = focus ? "#ffd166" : "rgba(255,200,120,.35)"; ctx.lineWidth = focus ? 2.5 : 1.5; ctx.stroke();
      ctx.fillStyle = col; ctx.fillRect(0, 8, 5, CH - 16);
      ctx.fillStyle = col; ctx.font = `800 12px ${mono}`; ctx.textAlign = "left"; ctx.fillText(it.m, 14, 20);
      ctx.fillStyle = "#fff3da"; ctx.font = `700 12px ${mono}`; ctx.fillText(it.path.length > 20 ? it.path.slice(0, 19) + "…" : it.path, 14 + ctx.measureText(it.m + " ").width + 4, 20);
      ctx.fillStyle = "rgba(255,225,170,.6)"; ctx.font = `600 11px ${mono}`; ctx.fillText(it.who, 14, 40);
      ctx.fillStyle = "#ffe2a8"; ctx.font = `600 11.5px ${mono}`; const words = it.body.split(" "); let line = "", ly = 62; for (const w of words) { const t = line ? line + " " + w : w; if (ctx.measureText(t).width > CW - 26 && line) { ctx.fillText(line, 14, ly); line = w; ly += 15; } else line = t; } ctx.fillText(line, 14, ly);
      if (stamp) { ctx.rotate(-0.18); ctx.translate(26, 52); ctx.font = `800 26px ${mono}`; ctx.lineWidth = 3; ctx.strokeStyle = stamp === "allow" ? "#2ee58a" : stamp === "chal" ? "#4aa8ff" : "#ff4d6d"; ctx.strokeText(stamp === "allow" ? "ALLOW" : stamp === "chal" ? "VERIFY" : "BLOCK", 0, 0); }
      ctx.restore();
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame); const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!vis || document.hidden) return; clock += dt;
      if (run && !over) {
        rush = Math.max(0, rush - dt); lock = Math.max(0, lock - dt); if (done >= nextRush && wave() >= 2 && rush <= 0) { rush = 6; nextRush = done + 12 + Math.floor(Math.random() * 6); pg.launch("dos"); why = "TRAFFIC SPIKE: requests are coming in fast"; good = false; }
        const v = Math.min(250, 100 + wave() * 16) * (rush > 0 ? 1.7 : 1) * (lock > 0 ? 0.35 : 1), gap = Math.max(215, 380 - wave() * 22) * (0.9 + Math.random() * 0.2);
        for (const q of cards) q.x += v * dt;
        const tail = cards.reduce((m, q) => Math.min(m, q.x), 9999); if (cards.length === 0 || tail > -CW + gap) spawn();
        for (const q of [...cards]) if (q.x - CW / 2 >= GATE - 90) {
          cards = cards.filter((z) => z !== q); done++; streak = 0;
          if (q.it.bad || q.it.ch) { good = false; wrong[q.it.tag] = (wrong[q.it.tag] ?? 0) + 1; why = "TOO SLOW · " + q.it.tag + " reached the scanner and was let in. " + q.it.why; hurtServer(q.it.ch ? 10 : 14); pg.leak(); efs.push({ id: q.id, x: q.x, y: BY, vx: 520, vy: 0, rot: 0, t: clock, it: q.it, kind: "slip" }); }
          else { good = true; why = "That customer waited too long, so the request went through unchecked."; efs.push({ id: q.id, x: q.x, y: BY, vx: 520, vy: 0, rot: 0, t: clock, it: q.it, kind: "allow" }); }
          if (server <= 0) end("SERVER BREACHED");
        }
      }
      for (const e of efs) { e.x += e.vx * dt; e.y += e.vy * dt; if (e.kind === "block") { e.vy += 900 * dt; e.rot += dt * 1.2; } } efs = efs.filter((e) => clock - e.t < 0.7);
      if (performance.now() - hudT > 160) { hudT = performance.now(); setH({ server: Math.round(server), trust: Math.round(trust), score, best, wave: wave(), streak, run, over, why, good, done, wrong: { ...wrong }, reason, charge, rush: rush > 0, lock: lock > 0 }); }

      /* ---- draw: an amber operations console with a conveyor ---- */
      ctx.setTransform(sc, 0, 0, sc, 0, 0); ctx.clearRect(0, 0, W, H);
      const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#150e06"); bg.addColorStop(1, "#080503"); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = "rgba(255,170,60,.06)"; ctx.lineWidth = 1; for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); } for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      ctx.fillStyle = "rgba(255,200,120,.55)"; ctx.font = `700 11px ${mono}`; ctx.textAlign = "left"; ctx.fillText("INBOUND TRAFFIC", 14, 24); ctx.textAlign = "right"; ctx.fillText("SCANNER", GATE, 24);
      /* belt */
      ctx.fillStyle = "#26190b"; ctx.fillRect(0, BY - 62, GATE + 60, 124); ctx.fillStyle = "#3a2810"; ctx.fillRect(0, BY - 62, GATE + 60, 6); ctx.fillRect(0, BY + 56, GATE + 60, 6);
      const off = (clock * (run ? Math.min(250, 100 + wave() * 16) * (rush > 0 ? 1.7 : 1) * (lock > 0 ? 0.35 : 1) : 40)) % 40; ctx.strokeStyle = "rgba(255,170,60,.12)"; ctx.lineWidth = 3; for (let x = -40 + off; x < GATE + 60; x += 40) { ctx.beginPath(); ctx.moveTo(x, BY - 54); ctx.lineTo(x + 14, BY); ctx.lineTo(x, BY + 54); ctx.stroke(); }
      /* quarantine floor */
      ctx.fillStyle = "#1a0709"; ctx.fillRect(0, 330, GATE + 60, 110); ctx.save(); ctx.beginPath(); ctx.rect(0, 330, GATE + 60, 110); ctx.clip(); ctx.strokeStyle = "rgba(255,77,109,.2)"; ctx.lineWidth = 8; for (let x = -120; x < GATE + 160; x += 34) { ctx.beginPath(); ctx.moveTo(x, 440); ctx.lineTo(x + 110, 330); ctx.stroke(); } ctx.restore();
      ctx.fillStyle = "rgba(255,120,140,.7)"; ctx.textAlign = "left"; ctx.font = `700 11px ${mono}`; ctx.fillText("QUARANTINE", 14, 424);
      /* scanner arch */
      const arch = (x: number) => { ctx.fillStyle = "#4a3414"; ctx.fillRect(x - 6, BY - 92, 12, 184); ctx.fillStyle = flashS === clock || clock - flashS < 0.3 ? "#ff4d6d" : "#ffb020"; ctx.fillRect(x - 6, BY - 92, 12, 6); }; arch(GATE - 90); arch(GATE + 12);
      ctx.strokeStyle = `rgba(255,190,70,${0.35 + 0.2 * Math.sin(clock * 6)})`; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.moveTo(GATE - 90, BY - 86); ctx.lineTo(GATE + 12, BY - 86); ctx.stroke(); ctx.setLineDash([]);
      /* server rack */
      const sx = 850, hc = over ? "#ff4d6d" : server > 55 ? "#2ee58a" : server > 25 ? "#ffb020" : "#ff4d6d"; ctx.save(); ctx.shadowColor = hc; ctx.shadowBlur = clock - flashS < 0.3 ? 36 : 12; ctx.fillStyle = "#120d06"; ctx.strokeStyle = hc; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(sx, 70, 130, 260, 8); ctx.fill(); ctx.stroke(); ctx.restore();
      for (let i = 0; i < 6; i++) { ctx.strokeStyle = "rgba(255,200,120,.3)"; ctx.lineWidth = 1.5; ctx.strokeRect(sx + 12, 84 + i * 38, 106, 28); ctx.fillStyle = (Math.floor(clock * 3 + i * 1.7) % 4 ? hc : "#3a2a10"); ctx.beginPath(); ctx.arc(sx + 104, 98 + i * 38, 3, 0, 6.3); ctx.fill(); }
      if (server < 60) { ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx + 40, 70); ctx.lineTo(sx + 58, 130); ctx.lineTo(sx + 44, 190); ctx.stroke(); } if (server < 30) { ctx.beginPath(); ctx.moveTo(sx + 110, 80); ctx.lineTo(sx + 86, 160); ctx.lineTo(sx + 112, 250); ctx.moveTo(sx + 58, 130); ctx.lineTo(sx + 90, 150); ctx.stroke(); }
      ctx.fillStyle = hc; ctx.textAlign = "center"; ctx.font = `800 13px ${mono}`; ctx.fillText(over ? "OFFLINE" : "SERVER " + Math.round(server) + "%", sx + 65, 354);
      /* cards */
      const f = run ? front() : undefined; for (const q of cards) card(q, BY, 1, q === f);
      for (const e of efs) { const k = (clock - e.t) / 0.7; ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.rot); ctx.translate(-e.x, -e.y); card({ x: e.x, it: e.it }, e.y, 1 - k, false, e.kind === "slip" ? "allow" : e.kind); ctx.restore(); }
      if (f) { ctx.fillStyle = "#ffd166"; ctx.font = `800 11px ${mono}`; ctx.textAlign = "center"; ctx.fillText("▼ DECIDE", f.x - CW / 2 + CW / 2, BY - CH / 2 - 14); }
      if (lock > 0) { ctx.fillStyle = "rgba(74,168,255,.1)"; ctx.fillRect(0, 0, W, H); ctx.fillStyle = "#8cc8ff"; ctx.font = `800 13px ${mono}`; ctx.textAlign = "center"; ctx.fillText("LOCKDOWN " + lock.toFixed(1) + "s", 420, 24); }
      if (rush > 0) { ctx.fillStyle = `rgba(255,77,109,${0.08 + 0.06 * Math.sin(clock * 12)})`; ctx.fillRect(0, 0, W, H); ctx.fillStyle = "#ff6b86"; ctx.font = `800 14px ${mono}`; ctx.textAlign = "center"; ctx.fillText("TRAFFIC SPIKE", 420, 24); }
      if (clock - flashT < 0.25) { ctx.fillStyle = `rgba(255,176,32,${0.2 * (1 - (clock - flashT) / 0.25)})`; ctx.fillRect(0, 0, W, H); }
      if (clock - flashS < 0.2) { ctx.fillStyle = `rgba(255,30,60,${0.25 * (1 - (clock - flashS) / 0.2)})`; ctx.fillRect(0, 0, W, H); }
      if (streak >= 3) { ctx.fillStyle = "#ffd166"; ctx.textAlign = "right"; ctx.font = `800 14px ${mono}`; ctx.fillText(`STREAK ${streak}  x${1 + Math.floor(streak / 5)}`, W - 14, 24); }
      grit(ctx, W, H, { grain: 0.08, scan: 0.06, vig: 0.5 });
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", fit); removeEventListener("keydown", keyH); io.disconnect(); };
  }, []);

  const worst = Object.entries(h.wrong).sort((a, b) => b[1] - a[1])[0];
  return (
    <section className="pg" aria-label="SOC Triage game">
      <div className="pg-top">
        <div><span className="pg-eyebrow">Hands-on</span><h2>SOC Triage: allow or block before it reaches the server</h2></div>
      </div>
      <div className="bb">
        <div className="bb-bar">
          <span><small>SCORE</small><b>{h.score.toLocaleString()}</b></span>
          <span><small>BEST</small><b>{h.best.toLocaleString()}</b></span>
          <span><small>WAVE</small><b>{h.wave}</b></span>
          <span><small>STREAK</small><b className={h.streak > 4 ? "hot" : ""}>{h.streak}</b></span>
          <span><small>CUSTOMER TRUST</small><b className={h.trust < 40 ? "hot" : ""}>{h.trust}%</b></span>
          <span><small>SERVER</small><b className={h.server < 40 ? "hot" : ""}>{h.server}%</b></span>
        </div>
        <div className="bb-stage">
          <canvas ref={cv} style={{ aspectRatio: "1000/440" }} aria-label="SOC Triage conveyor" />
          {!h.run && (
            <div className={`bb-ov ${h.over ? "bad" : ""}`}>
              <b>{h.over ? h.reason : "SOC TRIAGE"}</b>
              {h.over
                ? <span>Score {h.score.toLocaleString()} · {h.done} requests reviewed · reached wave {h.wave}{worst ? <><br />Most missed: <b style={{ color: "#ffd166" }}>{worst[0]}</b> ({worst[1]}×)</> : null}</span>
                : <span>Web requests roll toward your server. Decide on the front one before the scanner: <b style={{ color: "#2ee58a" }}>ALLOW</b> normal customers, <b style={{ color: "#ff4d6d" }}>BLOCK</b> attacks. Beware of look-alikes: a name like O'Brien is not SQL injection. Suspicious-but-maybe-real requests (new country, 3 a.m. transfer) need a <b style={{ color: "#4aa8ff" }}>VERIFY</b> with MFA. Blocking real customers drains trust. Letting an attack through cracks the server. Every 8 good calls charges a LOCKDOWN that slows the belt.</span>}
              <button className="lb-btn" onClick={() => api.current.start()}>{h.over ? "Play again" : "Start triage"}</button>
            </div>
          )}
        </div>
        <div className={`ts-tip ${h.run && !h.good ? "bad" : h.run && h.why.startsWith("BLOCKED") ? "good" : ""}`} aria-live="polite">{h.why || "A or → ALLOW · B or ← BLOCK · S or ↓ VERIFY (MFA) · Space LOCKDOWN. The reason shows here after every decision."}</div>
        <div className="ar-btns">
          <button className="lb-btn" style={{ borderColor: "#ff4d6d" }} disabled={!h.run} onClick={() => api.current.decide("block")}>Block (B / ←)</button>
          <button className="lb-btn" style={{ borderColor: "#4aa8ff" }} disabled={!h.run} onClick={() => api.current.decide("chal")}>Verify MFA (S / ↓)</button>
          <button className="lb-btn" style={{ borderColor: "#2ee58a" }} disabled={!h.run} onClick={() => api.current.decide("allow")}>Allow (A / →)</button>
          <button className="lb-btn" disabled={!h.run || h.charge < 8 || h.lock} style={h.charge >= 8 ? { borderColor: "#8cc8ff", boxShadow: "0 0 18px #8cc8ff66" } : undefined} onClick={() => api.current.lockdown()}>{h.charge >= 8 ? "LOCKDOWN READY (Space)" : `Lockdown ${h.charge}/8`}</button>
          <button className="lb-btn" aria-pressed={sOn} title="Turn the sound effects on or off" onClick={() => { const v = !sOn; snd.setEnabled(v); setSOn(v); }}>{sOn ? "Sound ON" : "Sound OFF"}</button>
        </div>
      </div>
    </section>
  );
}
