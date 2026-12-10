import { useEffect, useRef, useState } from "react";
import "./playground.css";
import { grit, Embers, orb, trail } from "./gritfx";
import { OrbKey } from "./OrbKey";
import { dg as snd, pg, useSound } from "./dgsound";

/* Interactive attack-and-defend simulation. It runs entirely in the visitor's browser: the packets, rates and
   detections below are generated and evaluated live by this component, and nothing here touches a real network. */

type Kind = "ok" | "dos" | "scan" | "sqli" | "xss" | "bot";
type Pk = { u: number; sp: number; cy: number; ty: number; kind: Kind; src: number; label: string; port: number; w: number; px: number; py: number; chk: boolean; hit: boolean; r: boolean };
type Sp = { x: number; y: number; vx: number; vy: number; life: number; c: string };
type Line = { id: number; lv: "info" | "warn" | "bad" | "good"; msg: string; base?: string; n?: number };
type Hud = { rate: number; reach: number; blocked: number; health: number; down: boolean; breach: number; level: number; log: Line[]; hist: number[]; def: boolean; active: Kind[] };

const W = 1000, H = 520, CX = 70, FW = 430, SX = 700, SY = 260, VX = 880;
const CLY = [60, 130, 200, 270, 340, 410, 480], ATT = [0, 2, 4, 6], USR = [1, 3, 5];
const SVC: [string, number][] = [["web", 130], ["api", 260], ["db", 390]];
const COL: Record<Kind, string> = { ok: "#38e8d0", dos: "#ff3d8a", scan: "#ffb020", sqli: "#ff4d6d", xss: "#d56bff", bot: "#ff7a45" };
const PAYLOAD = ["' OR 1=1--", "UNION SELECT *", "'; DROP TABLE", "admin'--"], XSSP = ["<script>", "onerror=alert", "<img src=x>", "javascript:"], PORTS = [21, 22, 23, 25, 53, 80, 110, 139, 443, 445, 3306, 3389, 5432, 8080];
const BTN: [Kind | "all", string, string][] = [["dos", "Flood it", "DDoS"], ["scan", "Port scan", "recon"], ["sqli", "SQL injection", "WAF"], ["xss", "XSS payload", "WAF"], ["bot", "Botnet beacon", "C2"], ["all", "Everything", "chaos"]];

export default function Playground() {
  const cv = useRef<HTMLCanvasElement>(null);
  const defRef = useRef(true), intRef = useRef(1);
  const api = useRef<{ start: (k: Kind | "all") => void; reset: () => void; reboot: () => void }>({ start() {}, reset() {}, reboot() {} });
  const [def, setDef] = useState(true), [inten, setInten] = useState(1); const [sOn, setSOn] = useSound();
  const [hud, setHud] = useState<Hud>({ rate: 0, reach: 0, blocked: 0, health: 100, down: false, breach: 0, level: 1, log: [], hist: [], def: true, active: [] });
  const [seen, setSeen] = useState(false);
  defRef.current = def; intRef.current = inten;

  useEffect(() => {
    const c = cv.current; if (!c) return; const ctx = c.getContext("2d"); if (!ctx) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const fit = () => { const r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, r.width * (H / W) * dpr); };
    fit(); addEventListener("resize", fit);
    let vis = true; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }, { threshold: 0.05 }); io.observe(c);

    let pk: Pk[] = [], sp: Sp[] = []; const banned = new Map<number, number>(); const atk: Partial<Record<Kind, number>> = {};
    let later: { t: number; fn: () => void }[] = []; let arr: { t: number; w: number }[] = []; let log: Line[] = []; let lid = 0;
    let health = 100, down = false, blocked = 0, reach = 0, breach = 0, mean = 45, vr = 36, thr = 70, dosFlag = false, throttle = false, strikes = 0, beats: Record<number, number> = {}, scanPorts = new Set<number>(), openSeen = new Set<number>(), c2 = false;
    let nextOk = 0, nextDos = 0, nextScan = 0, nextSql = 0, nextXss = 0, nextBot = 0, fwFlash: { y: number; t: number }[] = [], dbFlash = 0, hist: number[] = [], rate = 0, loadW: { t: number; w: number }[] = [];
    let clock = 0, lastHud = 0, tick = 0, last = performance.now(); let ft: { x: number; y: number; t: number; txt: string; c: string }[] = []; const embers = new Embers(FW - 7, FW + 7, 26, H - 26, 26); const cracks = Array.from({ length: 7 }, () => { let x = Math.random() * W, y = Math.random() * H; return Array.from({ length: 6 }, () => { x += (Math.random() - 0.5) * 70; y += (Math.random() - 0.3) * 50; return [x, y] as const; }); });
    const say = (lv: Line["lv"], msg: string) => { const top = log[0]; if (top && top.base === msg) { log = [{ ...top, id: ++lid, n: (top.n ?? 1) + 1, msg: `${msg} ×${(top.n ?? 1) + 1}` }, ...log.slice(1)]; return; } log = [{ id: ++lid, lv, msg, base: msg, n: 1 }, ...log].slice(0, 40); };
    const burst = (x: number, y: number, col: string, n: number) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = 40 + Math.random() * 160; sp.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, c: col }); } };
    const ban = (src: number, secs: number) => { pg.ban(); banned.set(src, clock + secs * 1000); };
    const spawn = (kind: Kind, src: number, label = "", port = 0) => {
      const ty = kind === "sqli" ? 390 : kind === "ok" ? SVC[Math.floor(Math.random() * 3)]![1] : kind === "xss" ? 130 : 260;
      const w = kind === "ok" || kind === "dos" ? 10 : 1;
      pk.push({ u: 0, sp: kind === "dos" ? 480 + Math.random() * 120 : kind === "scan" ? 520 : 330 + Math.random() * 60, cy: CLY[src]!, ty, kind, src, label, port, w, px: CX, py: CLY[src]!, chk: false, hit: false, r: false });
      if (kind === "ok" || kind === "dos") arr.push({ t: clock, w });
    };
    const place = (p: Pk) => { const a = FW - CX, b = Math.hypot(SX - FW, SY - p.cy), cc = VX - SX; const u = p.u; if (u <= a) return [CX + u, p.cy, 0] as const; if (u <= a + b) { const k = (u - a) / b; return [FW + (SX - FW) * k, p.cy + (SY - p.cy) * k, 1] as const; } const k = Math.min(1, (u - a - b) / cc); return [SX + (VX - SX) * k, SY + (p.ty - SY) * k, 2] as const; };
    const total = (p: Pk) => (FW - CX) + Math.hypot(SX - FW, SY - p.cy) + (VX - SX);
    const start = (k: Kind | "all") => { pg.launch(k); const ks: Kind[] = k === "all" ? ["dos", "scan", "sqli", "xss", "bot"] : [k]; const names: Record<string, string> = { dos: "DDoS flood", scan: "Port scan", sqli: "SQL injection", xss: "XSS payloads", bot: "Botnet beacons" }; for (const x of ks) { atk[x] = clock + (x === "dos" ? 9000 : 10000); if (x === "bot") { beats = {}; c2 = false; } if (x === "scan") scanPorts = new Set(); if (x === "sqli" || x === "xss") strikes = 0; say("bad", `Attack started: ${names[x]}`); } };
    api.current = { start, reset: () => { pk = []; sp = []; banned.clear(); for (const k of Object.keys(atk)) delete atk[k as Kind]; health = 100; down = false; blocked = 0; reach = 0; breach = 0; dosFlag = false; throttle = false; later = []; log = []; hist = []; pg.reset(); say("info", "Simulation reset"); }, reboot: () => { pg.reboot(); health = 100; down = false; pk = []; say("good", "Server rebooted"); } };
    say("info", "Network online. Pick an attack.");

    const block = (p: Pk, why: string) => { pg.block(p.kind); blocked++; burst(FW, p.cy, "#ffffff", p.kind === "dos" ? 2 : 9); fwFlash.push({ y: p.cy, t: clock }); if (p.kind !== "dos" || Math.random() < 0.04) ft.push({ x: FW + 12, y: p.cy - 12, t: clock, txt: p.kind === "dos" ? "DROPPED" : p.kind === "scan" ? "PORT CLOSED" : "BLOCKED", c: COL[p.kind] }); p.hit = true; if (why) say("good", why); };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(50, now - last); last = now; if (!vis || document.hidden) return; clock += dt; tick += dt;
      const def = defRef.current, I = intRef.current;
      for (const k of Object.keys(atk) as Kind[]) if (atk[k]! < clock) { delete atk[k]; if (k === "dos") { dosFlag = false; throttle = false; say("info", "Flood ended. Traffic back to normal."); } }
      for (const [s, t] of banned) if (t < clock) { banned.delete(s); }
      later = later.filter((l) => { if (l.t <= clock) { l.fn(); return false; } return true; });
      // spawning
      if (clock > nextOk) { spawn("ok", USR[Math.floor(Math.random() * 3)]!); nextOk = clock + 170 + Math.random() * 120; }
      if (atk.dos && clock > nextDos) { spawn("dos", ATT[Math.floor(Math.random() * 4)]!); nextDos = clock + 16 / I; }
      if (atk.scan && clock > nextScan) { const port = PORTS[Math.floor((clock - (atk.scan - 10000)) / 650) % PORTS.length]!; spawn("scan", 0, ":" + port, port); nextScan = clock + 110 / I * 1.4; }
      if (atk.sqli && clock > nextSql) { spawn("sqli", 2, PAYLOAD[Math.floor(Math.random() * 4)]!); nextSql = clock + 700 / I; }
      if (atk.xss && clock > nextXss) { spawn("xss", 4, XSSP[Math.floor(Math.random() * 4)]!); nextXss = clock + 800 / I; }
      if (atk.bot && clock > nextBot) { for (const s of ATT) spawn("bot", s); nextBot = clock + 1500; }
      // packets
      for (const p of pk) {
        p.u += p.sp * dt / 1000; const [x, y, seg] = place(p); p.px = x; p.py = y;
        if (!p.chk && p.u >= FW - CX) {
          p.chk = true;
          if (p.kind !== "ok" && def) {
            if (banned.has(p.src)) block(p, p.kind === "dos" ? "" : `Dropped: source ${p.src + 1} is banned`);
            else if (p.kind === "sqli" || p.kind === "xss") { block(p, `WAF blocked ${p.kind === "sqli" ? "SQL injection" : "XSS"}: ${p.label}`); if (++strikes >= 3) { strikes = 0; ban(p.src, 20); say("warn", `Source ${p.src + 1} auto-banned after 3 strikes`); } }
            else if (p.kind === "dos" && throttle && Math.random() < 0.85) block(p, "");
            else if (p.kind === "scan") { scanPorts.add(p.port); if (scanPorts.size >= 8) { ban(p.src, 20); say("warn", `Port scan caught: ${scanPorts.size} ports in seconds. Source banned`); scanPorts = new Set(); } }
            else if (p.kind === "bot") { beats[p.src] = (beats[p.src] ?? 0) + 1; if (beats[p.src]! >= 4) { for (const s of ATT) ban(s, 20); say("warn", "Beacon pattern: 4 hosts calling home every 1.5 s. All banned"); beats = {}; } }
          } else if (p.kind === "bot" && !def) { beats[p.src] = (beats[p.src] ?? 0) + 1; if (beats[p.src] === 4 && !c2) { c2 = true; say("bad", "Botnet channel established. Nobody noticed."); } }
        }
        if (!p.hit && seg >= 1 && !p.chk) p.chk = true;
        if (!p.hit && p.u >= FW - CX + Math.hypot(SX - FW, SY - p.cy) && p.chk) {
          { if (!p.r) { p.r = true; reach++; if (p.kind === "ok" || p.kind === "dos") loadW.push({ t: clock, w: p.w }); burst(SX, SY, COL[p.kind], p.kind === "dos" ? 1 : 4);
            if (p.kind === "sqli") { pg.leak(); breach++; dbFlash = clock; health = Math.max(0, health - 10); say("bad", "DATA LEAKED: attacker read the users table"); }
            if (p.kind === "xss") { pg.inject(); health = Math.max(0, health - 4); say("bad", "Script injected into a page served to visitors"); }
            if (p.kind === "scan" && !def && !openSeen.has(p.port) && [22, 80, 443, 3306, 3389].includes(p.port)) { openSeen.add(p.port); pg.openPort(); say("bad", `Scanner found open port ${p.port}`); } } }
        }
        if (p.u >= total(p)) p.hit = true;
      }
      pk = pk.filter((p) => !p.hit);
      // metrics every 250ms
      if (tick > 250) {
        tick = 0; arr = arr.filter((a) => clock - a.t < 1000); rate = arr.reduce((s, a) => s + a.w, 0);
        loadW = loadW.filter((a) => clock - a.t < 1000); const load = loadW.reduce((s, a) => s + a.w, 0);
        if (!atk.dos && !dosFlag) { mean = mean * 0.9 + rate * 0.1; vr = vr * 0.9 + (rate - mean) ** 2 * 0.1; }
        thr = Math.max(20, mean + 4 * Math.max(6, Math.sqrt(vr)));
        if (def && atk.dos && !dosFlag && rate > thr) { dosFlag = true; pg.detect(); say("warn", `DDoS detected: ${rate} req/s vs normal ${Math.round(mean)}. Throttling.`); later.push({ t: clock + 1500, fn: () => { if (atk.dos) { for (const s of ATT) ban(s, 20); say("warn", "4 attacking sources auto-banned"); } } }); throttle = true; }
        if (!def) { dosFlag = false; throttle = false; }
        const cap = 160; if (!down) { if (load > cap) health = Math.max(0, health - ((load - cap) / cap) * 7); else health = Math.min(100, health + 2.5); if (health <= 0) { down = true; pg.down(); say("bad", "SERVICE DOWN. Visitors can't reach the site."); } }
        hist = [...hist, rate].slice(-48);
      }
      for (const s of sp) { s.x += s.vx * dt / 1000; s.y += s.vy * dt / 1000; s.life -= dt / 600; } sp = sp.filter((s) => s.life > 0);
      // HUD snapshot
      if (clock - lastHud > 250) {
        lastHud = clock; const act = Object.keys(atk) as Kind[];
        const unm = act.length > 0 && (!def || (act.includes("dos") && !throttle) || act.some((k) => k !== "dos" && k !== "scan" && !def));
        const level = down || breach > 0 && !def ? 5 : unm ? 4 : act.length ? 2 : 1;
        setHud({ rate, reach, blocked, health: Math.round(health), down, breach, level, log, hist, def, active: act });
      }
      draw(def);
    };

    const draw = (def: boolean) => {
      const s = c.width / W; ctx.setTransform(s, 0, 0, s, 0, 0); ctx.clearRect(0, 0, W, H);
      const prim = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#00d8c8";
      ctx.lineWidth = 1.5;
      // backdrop: faint grid of nodes and drifting data motes
      ctx.fillStyle = "rgba(255,255,255,.06)"; for (let gx = 25; gx < W; gx += 50) for (let gy = 25; gy < H; gy += 50) ctx.fillRect(gx, gy, 1.6, 1.6);
      for (let k = 0; k < 14; k++) { const mx = (k * 137 + clock * 0.012 * (1 + (k % 3))) % W, my = (k * 89) % H; ctx.fillStyle = `rgba(56,232,208,${0.06 + (k % 4) * 0.025})`; ctx.fillRect(mx, my, 2, 2); }
      // links
      ctx.strokeStyle = "rgba(255,255,255,.08)"; for (const y of CLY) { ctx.beginPath(); ctx.moveTo(CX, y); ctx.lineTo(FW, y); ctx.lineTo(SX, SY); ctx.stroke(); }
      for (const [, y] of SVC) { ctx.beginPath(); ctx.moveTo(SX, SY); ctx.lineTo(VX, y); ctx.stroke(); }
      // firewall
      const fl = fwFlash.filter((f) => clock - f.t < 350); fwFlash = fl;
      const g = ctx.createLinearGradient(FW - 14, 0, FW + 14, 0); g.addColorStop(0, def ? prim + "00" : "#ffffff00"); g.addColorStop(0.5, def ? prim + "aa" : "#ffffff22"); g.addColorStop(1, def ? prim + "00" : "#ffffff00");
      ctx.fillStyle = g; ctx.fillRect(FW - 14, 20, 28, H - 40);
      ctx.strokeStyle = def ? prim : "rgba(255,255,255,.25)"; ctx.setLineDash(def ? [] : [6, 6]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(FW, 20); ctx.lineTo(FW, H - 20); ctx.stroke(); ctx.setLineDash([]);
      for (const f of fl) { const a = 1 - (clock - f.t) / 350; ctx.fillStyle = `rgba(255,255,255,${a * 0.35})`; ctx.fillRect(FW - 10, f.y - 14, 20, 28); }
      ctx.font = "700 13px Inter,system-ui,sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = def ? prim : "#ff8a8a"; ctx.fillText(def ? "FIREWALL ON" : "FIREWALL OFF", FW, 14);
      { // energy wall: brick courses, a travelling scan pulse and impact ripples
        for (let by = 24, r = 0; by < H - 24; by += 14, r++) { ctx.strokeStyle = def ? prim + "55" : "rgba(255,255,255,.1)"; ctx.lineWidth = 1; ctx.strokeRect(FW - 9 + (r % 2) * 4, by, 14, 10); }
        if (def) { const sy = 20 + ((clock * 0.18) % (H - 40)); const sg = ctx.createLinearGradient(0, sy - 30, 0, sy + 30); sg.addColorStop(0, prim + "00"); sg.addColorStop(0.5, prim + "ff"); sg.addColorStop(1, prim + "00"); ctx.fillStyle = sg; ctx.fillRect(FW - 12, sy - 30, 24, 60); }
        for (const f of fl) { const k = (clock - f.t) / 350; ctx.strokeStyle = `rgba(255,255,255,${(1 - k) * 0.55})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(FW, f.y, 6 + k * 34, 0, 7); ctx.stroke(); }
        ft = ft.filter((q) => clock - q.t < 800); for (const q of ft) { const k = (clock - q.t) / 800; ctx.globalAlpha = 1 - k; ctx.fillStyle = q.c; ctx.font = "800 11px ui-monospace,monospace"; ctx.textAlign = "left"; ctx.fillText(q.txt, q.x, q.y - k * 18); } ctx.globalAlpha = 1; ctx.textAlign = "center"; }
      // clients
      for (let i = 0; i < CLY.length; i++) { const att = ATT.includes(i), hot = att && Object.keys(atk).length > 0, bn = banned.has(i), y = CLY[i]!; const col = bn ? "#888" : hot ? "#ff4d6d" : att ? "#7b8bb0" : "#38e8d0";
        if (hot && !bn) { const r = 14 + ((clock / 60) % 14); ctx.strokeStyle = `rgba(255,77,109,${1 - (r - 14) / 14})`; ctx.beginPath(); ctx.arc(CX, y, r, 0, 7); ctx.stroke(); }
        { const w = 24, h = 16, gx = CX - w / 2, gy = y - h / 2 - 2; ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = hot ? 18 : 9; ctx.fillStyle = "#0b1226"; ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(gx, gy, w, h, 3); ctx.fill(); ctx.stroke(); ctx.restore();
          ctx.fillStyle = col; ctx.globalAlpha = 0.6; for (let k = 0; k < 3; k++) ctx.fillRect(gx + 3, gy + 3 + k * 4, 6 + ((k * 5 + Math.floor(clock / 300 + i)) % 3) * 5, 2); ctx.globalAlpha = 1; ctx.fillRect(CX - 2, gy + h, 4, 3); ctx.fillRect(CX - 8, gy + h + 3, 16, 2);
          if (bn) { ctx.strokeStyle = "#ff4d6d"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(gx - 2, gy - 2); ctx.lineTo(gx + w + 2, gy + h + 2); ctx.moveTo(gx + w + 2, gy - 2); ctx.lineTo(gx - 2, gy + h + 2); ctx.stroke(); } }
        ctx.fillStyle = col; ctx.font = "600 11px Inter,system-ui,sans-serif"; ctx.textAlign = "right"; ctx.fillText(bn ? "BANNED" : att ? "host " + (i + 1) : "user", CX - 20, y + 4); }
      // server
      const hc = down ? "#ff3b5c" : health > 60 ? "#3dffa0" : health > 30 ? "#ffd24a" : "#ff4d6d";
      { const aura = ctx.createRadialGradient(SX, SY, 30, SX, SY, 92); aura.addColorStop(0, hc + (down ? "44" : "30")); aura.addColorStop(1, hc + "00"); ctx.fillStyle = aura; ctx.beginPath(); ctx.arc(SX, SY, 92 + (health < 100 ? Math.sin(clock / 120) * 4 : 0), 0, 7); ctx.fill();
        if (def && !down) { ctx.save(); ctx.strokeStyle = prim; ctx.globalAlpha = 0.55; ctx.lineWidth = 2; ctx.setLineDash([10, 8]); ctx.lineDashOffset = -clock / 40; ctx.beginPath(); ctx.arc(SX, SY, 52, 0, 7); ctx.stroke(); ctx.restore(); } }
      ctx.save(); ctx.strokeStyle = hc; ctx.globalAlpha = 0.5; ctx.lineWidth = 1.5; for (let k = 0; k < 36; k++) { const a = k / 36 * 6.2832 + clock / 3000, r0 = 46, r1 = k % 3 === 0 ? 55 : 50; ctx.beginPath(); ctx.moveTo(SX + Math.cos(a) * r0, SY + Math.sin(a) * r0); ctx.lineTo(SX + Math.cos(a) * r1, SY + Math.sin(a) * r1); ctx.stroke(); } ctx.restore();
      ctx.fillStyle = "#0b1226"; ctx.beginPath(); ctx.arc(SX, SY, 38, 0, 7); ctx.fill();
      { const sw = clock / 700; const g2 = ctx.createConicGradient(sw, SX, SY); g2.addColorStop(0, hc + "55"); g2.addColorStop(0.18, hc + "00"); g2.addColorStop(1, hc + "00"); ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(SX, SY, 38, 0, 7); ctx.fill(); } ctx.strokeStyle = "rgba(255,255,255,.12)"; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(SX, SY, 38, 0, 7); ctx.stroke();
      ctx.strokeStyle = hc; ctx.lineCap = "round"; ctx.beginPath(); ctx.arc(SX, SY, 38, -Math.PI / 2, -Math.PI / 2 + (health / 100) * 6.283); ctx.stroke(); ctx.lineCap = "butt";
      ctx.fillStyle = hc; ctx.font = "800 18px Inter,system-ui,sans-serif"; ctx.textAlign = "center"; ctx.fillText(down ? "DOWN" : Math.round(health) + "%", SX, SY + 6); ctx.font = "600 11px Inter,system-ui,sans-serif"; ctx.fillStyle = "rgba(233,241,255,.7)"; ctx.fillText("YOUR SERVER", SX, SY + 62);
      for (const [n, y] of SVC) { const hurt = n === "db" && clock - dbFlash < 900; ctx.save(); ctx.shadowColor = hurt ? "#ff4d6d" : "#38e8d0"; ctx.shadowBlur = hurt ? 20 : 8; ctx.fillStyle = hurt ? "#ff4d6d" : "#0b1226"; ctx.strokeStyle = hurt ? "#fff" : "rgba(56,232,208,.55)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.roundRect(VX - 6, y - 18, 78, 36, 9); ctx.fill(); ctx.stroke(); ctx.restore();
        for (let k = 0; k < 3; k++) { ctx.fillStyle = hurt ? "#fff" : Math.floor(clock / (240 + k * 110)) % 2 ? "#3dffa0" : "rgba(61,255,160,.25)"; ctx.fillRect(VX + 2, y - 9 + k * 7, 5, 3); }
        ctx.fillStyle = "#e9f1ff"; ctx.font = "700 12px Inter,system-ui,sans-serif"; ctx.textAlign = "center"; ctx.fillText(n.toUpperCase(), VX + 38, y + 4); }
      // packets (additive light so overlapping traffic burns bright)
      ctx.globalCompositeOperation = "lighter";
      for (const p of pk) { const col = COL[p.kind]; { const bx = place({ ...p, u: Math.max(0, p.u - 38) }); trail(ctx, p.kind, bx[0], bx[1], p.px, p.py, col, clock); } orb(ctx, p.kind, p.px, p.py, p.kind === "dos" ? 3.4 : 4.6, col, clock);
        if (p.label && p.px < SX) { ctx.fillStyle = col; ctx.font = "600 11px ui-monospace,monospace"; ctx.textAlign = "left"; ctx.fillText(p.label, p.px + 8, p.py - 8); } }
      for (const q of sp) { ctx.globalAlpha = Math.max(0, q.life); ctx.fillStyle = q.c; ctx.fillRect(q.x, q.y, 2.5, 2.5); } ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      if (def) { embers.step(0.016); embers.draw(ctx); }
      if (health < 55) { const dmg = (1 - health / 55); ctx.save(); ctx.strokeStyle = `rgba(255,70,90,${0.18 + dmg * 0.4})`; ctx.lineWidth = 1.2; for (const c of cracks.slice(0, 2 + Math.ceil(dmg * 5))) { ctx.beginPath(); c.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); } ctx.restore(); }
      if (down) { ctx.fillStyle = "rgba(255,40,70,.12)"; ctx.fillRect(0, 0, W, H); }
      grit(ctx, W, H, { grain: 0.13, scan: 0.07, vig: 0.62 });
    };
    let raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", fit); io.disconnect(); };
  }, []);

  const spark = hud.hist.length > 1 ? hud.hist.map((v, i) => `${(i / 47) * 100},${30 - Math.min(30, (v / 520) * 30)}`).join(" ") : "";
  const lv = ["", "Calm", "Alert", "Elevated", "High", "Critical"][hud.level]!;
  return (
    <section className="pg" aria-label="Interactive attack and defense simulation" >
      <div className="pg-top">
        <div><span className="pg-eyebrow">Hands-on</span><h2>Attack this network. Watch it defend itself.</h2></div>
        <label className={"pg-switch" + (def ? " on" : "")}><input type="checkbox" checked={def} onChange={(e) => { pg.def(e.target.checked); setDef(e.target.checked); }} /><i /><b>{def ? "Defenses ON" : "Defenses OFF"}</b></label>
      </div>
      <div className="pg-btns">
        {BTN.map(([k, n, t]) => <button key={k} className={"pg-atk" + (hud.active.includes(k as Kind) ? " live" : "")} onClick={() => { setSeen(true); api.current.start(k); }}><span>{n}</span><small>{t}</small></button>)}
        <label className="pg-int">Intensity<input type="range" min={1} max={3} step={0.5} value={inten} onChange={(e) => setInten(Number(e.target.value))} /></label>
        <button className="pg-ghost" onClick={() => api.current.reset()}>Reset</button>
        <button className="pg-ghost" aria-pressed={sOn} title="Turn the sound effects on or off" onClick={() => { const v = !sOn; snd.setEnabled(v); setSOn(v); }}>{sOn ? "Sound ON" : "Sound OFF"}</button>
      </div>
      <div className="pg-stage">
        <div className="pg-canvas"><canvas ref={cv} />
          {hud.down && <div className="pg-down"><b>SERVICE DOWN</b><span>Your visitors can't get in. Turn defenses on and try again.</span><button onClick={() => api.current.reboot()}>Reboot server</button></div>}
          {!seen && <div className="pg-hint">Press an attack ↑</div>}
        </div>
        <aside className="pg-side">
          <div className={"pg-lvl l" + hud.level}><small>Threat level</small><b>{hud.level} · {lv}</b></div>
          <div className="pg-rate"><small>Requests per second</small><b>{hud.rate}</b><svg viewBox="0 0 100 30" preserveAspectRatio="none"><polyline points={spark} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" /></svg></div>
          <div className="pg-two"><div><small>Blocked</small><b className="g">{hud.blocked}</b></div><div><small>Data leaked</small><b className={hud.breach ? "r" : ""}>{hud.breach}</b></div></div>
          <ul className="pg-log" aria-live="polite">{hud.log.map((l) => <li key={l.id} className={l.lv}>{l.msg}</li>)}</ul>
        </aside>
      </div>
      <OrbKey items={[["ok", "Visitor", "#38e8d0"], ["dos", "Flood", "#ff3d8a"], ["scan", "Port scan", "#ffb020"], ["sqli", "SQL injection", "#ff4d6d"], ["xss", "XSS", "#d56bff"], ["bot", "Botnet beacon", "#ff7a45"]]} />
      <p className="pg-note">Simulation running in your browser. Nothing here touches a real network. Flip Defenses OFF and launch a flood to see what happens without protection.</p>
    </section>
  );
}
