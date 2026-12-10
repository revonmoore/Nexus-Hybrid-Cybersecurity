import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import "./nettopo.css";

/* Live service topology for the Network Monitor.
   Node status, response times and the probe pulses come from the real checks run by MonitorHome.
   "Simulate outage" is a clearly marked what-if: it only changes this picture and raises a SIMULATED alert. */

export type Level = "ok" | "warn" | "bad" | "na";
export type TopoSvc = { level: Level; ms: number | null; note: string };

type Icon = "client" | "net" | "web" | "data" | "guard" | "db";
type N = { id: string; name: string; sub: string; x: number; y: number; icon: Icon; zone: number };
const W = 1000, H = 720;
const NODES: N[] = [
  { id: "browser", name: "YOUR BROWSER", sub: "client", x: 70, y: 345, icon: "client", zone: 0 },
  { id: "dns", name: "DNS LOOKUP", sub: "name lookup", x: 225, y: 165, icon: "net", zone: 1 },
  { id: "net", name: "NETWORK PATH", sub: "browser to site", x: 225, y: 345, icon: "net", zone: 1 },
  { id: "web", name: "WEB APP", sub: "static host", x: 410, y: 345, icon: "web", zone: 2 },
  { id: "speed", name: "SPEED FILE", sub: "2 MB payload", x: 410, y: 610, icon: "data", zone: 2 },
  { id: "botnet", name: "BOTNET DATA", sub: "detection results", x: 650, y: 75, icon: "data", zone: 3 },
  { id: "ddos", name: "DDOS DATA", sub: "detection results", x: 650, y: 180, icon: "data", zone: 3 },
  { id: "model", name: "MODEL DATA", sub: "model comparison", x: 650, y: 285, icon: "data", zone: 3 },
  { id: "auth", name: "SIGN-IN API", sub: "accounts + MFA", x: 650, y: 400, icon: "guard", zone: 3 },
  { id: "guard", name: "API GUARD", sub: "rate limit + validation", x: 650, y: 505, icon: "guard", zone: 3 },
  { id: "ops", name: "OPS API", sub: "network operations", x: 650, y: 610, icon: "web", zone: 3 },
  { id: "mysql", name: "MYSQL", sub: "device database", x: 890, y: 505, icon: "db", zone: 4 },
  { id: "sensor", name: "SENSOR", sub: "traffic sensor", x: 890, y: 625, icon: "client", zone: 4 },
];
const LINKS: [string, string][] = [["browser", "net"], ["net", "web"], ["browser", "dns"], ["dns", "net"], ["web", "speed"], ["web", "botnet"], ["web", "ddos"], ["web", "model"], ["web", "auth"], ["web", "guard"], ["web", "ops"], ["auth", "mysql"], ["guard", "mysql"], ["ops", "mysql"], ["sensor", "mysql"]];
const ZONES = ["CLIENT", "NETWORK", "APPLICATION", "SERVICES", "DATA"];
const ZX = [0, 150, 320, 530, 790, 1000];
const COL: Record<string, string> = { ok: "#22e58a", warn: "#ffb020", bad: "#ff4d6d", na: "#6f86b3", iso: "#ff9a3c" };
const idx = (id: string) => NODES.findIndex((n) => n.id === id);
const CHILD: Record<string, string[]> = {};
LINKS.forEach(([a, b]) => (CHILD[a] = [...(CHILD[a] ?? []), b]));
const downstream = (id: string, acc = new Set<string>()): Set<string> => { (CHILD[id] ?? []).forEach((c) => { if (!acc.has(c)) { acc.add(c); downstream(c, acc); } }); return acc; };

const bez = (a: N, b: N, t: number) => {
  const dx = (b.x - a.x) * 0.5;
  const x0 = a.x, y0 = a.y, x1 = a.x + dx, y1 = a.y, x2 = b.x - dx, y2 = b.y, x3 = b.x, y3 = b.y, u = 1 - t;
  return { x: u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, y: u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3 };
};

type Pk = { l: number; t: number; sp: number; probe: boolean; back: boolean; dead: boolean; seq: number };
const STEPS: [number, boolean][] = [[0, false], [1, false], [1, true], [0, true]];
type Ring = { id: string; t: number; col: string };

export default function NetTopo({ online, svcs, probeN, probeMs, kb, onFault }: {
  online: boolean; svcs: TopoSvc[]; probeN: number; probeMs: number | null; kb: number; onFault: (text: string, level: Level) => void;
}) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [sel, setSel] = useState<string>("web");
  const [hov, setHov] = useState<string | null>(null);
  const [faults, setFaults] = useState<string[]>([]);
  const [dns, setDns] = useState<{ ms: number | null; done: boolean }>({ ms: null, done: false });
  useEffect(() => {
    if (!online) return; let dead = false; const t0 = performance.now(); const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 5000);
    fetch("https://dns.google/resolve?name=example.com&type=A&cd=1&_=" + Date.now(), { signal: ac.signal, cache: "no-store" })
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then(() => { if (!dead) setDns({ ms: performance.now() - t0, done: true }); })
      .catch(() => { if (!dead) setDns({ ms: null, done: true }); })
      .finally(() => clearTimeout(to));
    return () => { dead = true; ac.abort(); };
  }, [probeN, online]);

  // status of every node from real checks, then the what-if faults on top
  const status = useMemo(() => {
    const s = (i: number): TopoSvc => svcs[i] ?? { level: "na", ms: null, note: "Not checked yet" };
    const base: Record<string, { lv: Level; ms: number | null; note: string }> = {
      browser: { lv: online ? "ok" : "bad", ms: null, note: online ? "Browser reports it is online" : "Browser reports no connection" },
      dns: { lv: dns.ms == null ? (dns.done ? "bad" : "na") : dns.ms > 400 ? "warn" : "ok", ms: dns.ms, note: dns.ms == null ? (dns.done ? "Lookup got no answer" : "Checking…") : "Time for a public DNS resolver to answer (DNS over HTTPS)" },
      net: { lv: !online ? "bad" : probeMs == null ? "bad" : probeMs > 250 ? "warn" : "ok", ms: probeMs, note: probeMs == null ? "Last probe got no reply" : "Round trip of the last probe" },
      web: { lv: online ? s(0).level : "bad", ms: s(0).ms, note: s(0).note },
      botnet: { lv: s(1).level, ms: s(1).ms, note: s(1).note },
      ddos: { lv: s(2).level, ms: s(2).ms, note: s(2).note },
      model: { lv: s(3).level, ms: s(3).ms, note: s(3).note },
      guard: { lv: s(4).level, ms: s(4).ms, note: s(4).note },
      speed: { lv: s(5).level, ms: s(5).ms, note: s(5).note },
      auth: { lv: s(6).level, ms: s(6).ms, note: s(6).note },
      ops: { lv: s(7).level, ms: s(7).ms, note: s(7).note },
      mysql: { lv: s(4).level, ms: null, note: s(4).level === "na" ? "Reached through the API once it is running" : "Reached through the API" },
      sensor: { lv: s(7).level, ms: null, note: s(7).level === "ok" ? "Reporting through the Operations API" : "Reports once the Operations API is running" },
    };
    const iso = new Set<string>();
    faults.forEach((f) => downstream(f).forEach((d) => iso.add(d)));
    const out: Record<string, { lv: Level | "iso"; ms: number | null; note: string; sim: boolean }> = {};
    for (const n of NODES) {
      const b = base[n.id]!;
      if (faults.includes(n.id)) out[n.id] = { lv: "bad", ms: null, note: "SIMULATED outage (what-if)", sim: true };
      else if (iso.has(n.id)) out[n.id] = { lv: "iso", ms: null, note: "Unreachable: something upstream is down (simulated)", sim: true };
      else out[n.id] = { ...b, ms: b.lv === "na" ? null : b.ms, sim: false };
    }
    return out;
  }, [online, svcs, probeMs, faults, dns]);

  const st = useRef(status); st.current = status;
  const kbRef = useRef(kb); kbRef.current = kb;
  const hovRef = useRef<string | null>(null); hovRef.current = hov;
  const selRef = useRef(sel); selRef.current = sel;
  const probeRef = useRef(0);
  const spawnProbe = useRef<(ms: number | null) => void>(() => {});
  useEffect(() => { if (probeN !== probeRef.current) { probeRef.current = probeN; spawnProbe.current(probeMs); } }, [probeN, probeMs]);

  useEffect(() => {
    const c = cv.current; if (!c) return; const ctx = c.getContext("2d"); if (!ctx) return;
    const dpr = Math.min(1.5, devicePixelRatio || 1);
    const fit = () => { const r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, r.width * (H / W) * dpr); };
    fit(); addEventListener("resize", fit);
    let vis = true; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }, { threshold: 0.05 }); io.observe(c);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let pk: Pk[] = [], rings: Ring[] = [], label: { t: number; text: string } | null = null;
    let raf = 0, last = performance.now(), clock = 0, acc: number[] = LINKS.map(() => Math.random());

    spawnProbe.current = (ms) => {
      pk.push({ l: 0, t: 0, sp: 0.8, probe: true, back: false, dead: ms == null, seq: 0 });
      label = { t: clock, text: ms == null ? "PROBE LOST" : `PROBE ${ms.toFixed(0)} ms` };
    };

    const hexPath = (x: number, y: number, r: number) => { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); };
    const glyph = (icon: Icon, x: number, y: number, col: string) => {
      ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.8; ctx.lineJoin = "round"; ctx.lineCap = "round";
      if (icon === "client") { ctx.strokeRect(x - 11, y - 9, 22, 14); ctx.beginPath(); ctx.moveTo(x - 6, y + 10); ctx.lineTo(x + 6, y + 10); ctx.moveTo(x, y + 5); ctx.lineTo(x, y + 10); ctx.stroke(); }
      else if (icon === "net") { ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.ellipse(x, y, 5, 11, 0, 0, 7); ctx.moveTo(x - 11, y); ctx.lineTo(x + 11, y); ctx.stroke(); }
      else if (icon === "web") { for (let i = 0; i < 3; i++) { ctx.strokeRect(x - 11, y - 12 + i * 9, 22, 7); ctx.beginPath(); ctx.arc(x + 7, y - 8.5 + i * 9, 1.3, 0, 7); ctx.fill(); } }
      else if (icon === "guard") { ctx.beginPath(); ctx.moveTo(x, y - 12); ctx.lineTo(x + 10, y - 8); ctx.lineTo(x + 9, y + 3); ctx.quadraticCurveTo(x + 6, y + 10, x, y + 13); ctx.quadraticCurveTo(x - 6, y + 10, x - 9, y + 3); ctx.lineTo(x - 10, y - 8); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x - 1, y + 4); ctx.lineTo(x + 5, y - 4); ctx.stroke(); }
      else { ctx.beginPath(); ctx.ellipse(x, y - 8, 10, 4, 0, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - 10, y - 8); ctx.lineTo(x - 10, y + 8); ctx.moveTo(x + 10, y - 8); ctx.lineTo(x + 10, y + 8); ctx.stroke(); ctx.beginPath(); ctx.ellipse(x, y + 8, 10, 4, 0, 0, Math.PI); ctx.stroke(); ctx.beginPath(); ctx.ellipse(x, y, 10, 4, 0, 0, Math.PI); ctx.stroke(); }
      ctx.restore();
    };
    const lvCol = (id: string) => { const s = st.current[id]!; return s.lv === "iso" ? COL.iso! : COL[s.lv]!; };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!vis) return;
      clock += dt;
      const sc = c.width / W; ctx.setTransform(sc, 0, 0, sc, 0, 0); ctx.clearRect(0, 0, W, H);
      // zones
      for (let z = 0; z < 5; z++) {
        const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, z % 2 ? "rgba(0,216,200,.045)" : "rgba(155,93,229,.05)"); g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g; ctx.fillRect(ZX[z]!, 0, ZX[z + 1]! - ZX[z]!, H);
        ctx.strokeStyle = "rgba(138,164,208,.12)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ZX[z]!, 0); ctx.lineTo(ZX[z]!, H); ctx.stroke();
        ctx.fillStyle = "rgba(138,164,208,.55)"; ctx.font = "600 10px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.fillText(ZONES[z]!, (ZX[z]! + ZX[z + 1]!) / 2, H - 12);
      }
      // dot grid
      ctx.fillStyle = "rgba(138,164,208,.13)"; for (let x = 20; x < W; x += 40) for (let y = 40; y < H; y += 40) ctx.fillRect(x, y, 1.4, 1.4);
      // radar sweep from the browser
      if (!reduce) { const a = (clock * 0.5) % (Math.PI * 2); const g = ctx.createRadialGradient(70, 345, 0, 70, 345, 300); g.addColorStop(0, "rgba(0,216,200,.12)"); g.addColorStop(1, "rgba(0,216,200,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(70, 345); ctx.arc(70, 345, 300, a - 0.35, a); ctx.closePath(); ctx.fill(); }

      // links
      LINKS.forEach(([ai, bi], li) => {
        const A = NODES[idx(ai)]!, B = NODES[idx(bi)]!;
        const sa = st.current[ai]!, sb = st.current[bi]!;
        const dead = sb.lv === "bad" || sa.lv === "bad" || sa.lv === "iso" || sb.lv === "iso";
        const na = sa.lv === "na" || sb.lv === "na";
        const col = dead ? COL.bad! : na ? COL.na! : sb.lv === "warn" ? COL.warn! : COL.ok!;
        const hot = hovRef.current === ai || hovRef.current === bi || selRef.current === ai || selRef.current === bi;
        ctx.save();
        ctx.lineWidth = hot ? 3 : 2; ctx.strokeStyle = col; ctx.globalAlpha = na ? 0.3 : hot ? 0.9 : 0.5; ctx.shadowColor = col; ctx.shadowBlur = na ? 0 : 8;
        if (dead || na) ctx.setLineDash([6, 7]);
        ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.bezierCurveTo(A.x + (B.x - A.x) / 2, A.y, B.x - (B.x - A.x) / 2, B.y, B.x, B.y); ctx.stroke();
        ctx.restore();
        // ambient packets
        if (!dead && !na) {
          const rate = 1.1 + Math.min(2.6, kbRef.current / 40);
          acc[li] = (acc[li] ?? 0) + dt * rate;
          while ((acc[li] ?? 0) >= 1) { acc[li]! -= 1; pk.push({ l: li, t: 0, sp: 0.28 + Math.random() * 0.18, probe: false, back: Math.random() < 0.4, dead: false, seq: 0 }); }
        }
      });

      // packets
      pk = pk.filter((p) => {
        if (p.probe) { const st0 = STEPS[p.seq]!; p.l = st0[0]; p.back = st0[1]; }
        const [ai, bi] = LINKS[p.l]!; const A = NODES[idx(ai)]!, B = NODES[idx(bi)]!;
        p.t += dt * p.sp;
        const tt = p.back ? 1 - Math.min(1, p.t) : Math.min(1, p.t);
        const pt = bez(A, B, tt);
        const col = p.probe ? "#ffffff" : p.back ? "#9b5de5" : "#00d8c8";
        if (p.probe && p.dead && p.seq === 1 && p.t > 0.55) {
          rings.push({ id: "net", t: 0, col: COL.bad! });
          return false;
        }
        ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = p.probe ? 16 : 8; ctx.fillStyle = col; ctx.globalAlpha = p.probe ? 1 : 0.85;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, p.probe ? 4.4 : 2.4, 0, 7); ctx.fill();
        for (let k = 1; k <= 4; k++) { const tp = bez(A, B, Math.max(0, Math.min(1, tt + (p.back ? 1 : -1) * k * 0.018))); ctx.globalAlpha = (p.probe ? 0.45 : 0.3) / k; ctx.beginPath(); ctx.arc(tp.x, tp.y, (p.probe ? 3.6 : 2) - k * 0.3, 0, 7); ctx.fill(); }
        ctx.restore();
        if (p.t >= 1) {
          if (p.probe) {
            rings.push({ id: p.seq === 0 ? "net" : p.seq === 1 ? "web" : p.seq === 2 ? "net" : "browser", t: 0, col: "#ffffff" });
            if (p.seq < 3) { p.seq++; p.t = 0; return true; }
            return false;
          }
          if (!p.back && st.current[bi]!.lv === "ok") rings.push({ id: bi, t: 0, col: "#00d8c8" });
          return false;
        }
        return true;
      });

      // nodes
      NODES.forEach((n) => {
        const s = st.current[n.id]!; const col = lvCol(n.id);
        const isSel = selRef.current === n.id, isHov = hovRef.current === n.id;
        const r = 33 + (isHov ? 3 : 0);
        ctx.save();
        // pulse for healthy nodes
        if (s.lv === "ok" && !reduce) { const k = (clock * 0.6 + n.x * 0.003) % 1; ctx.globalAlpha = 0.35 * (1 - k); ctx.strokeStyle = col; ctx.lineWidth = 1.4; hexPath(n.x, n.y, r + k * 20); ctx.stroke(); }
        if (s.lv === "bad" && !reduce) { const k = (clock * 1.4) % 1; ctx.globalAlpha = 0.5 * (1 - k); ctx.strokeStyle = col; ctx.lineWidth = 1.6; hexPath(n.x, n.y, r + k * 24); ctx.stroke(); }
        ctx.globalAlpha = 1; ctx.shadowColor = col; ctx.shadowBlur = isSel || isHov ? 26 : 14;
        const g = ctx.createLinearGradient(n.x, n.y - r, n.x, n.y + r); g.addColorStop(0, "rgba(14,22,48,.98)"); g.addColorStop(1, "rgba(4,8,22,.98)");
        ctx.fillStyle = g; hexPath(n.x, n.y, r); ctx.fill();
        ctx.shadowBlur = 0; ctx.strokeStyle = col; ctx.lineWidth = isSel ? 3 : 2; if (s.lv === "na") ctx.setLineDash([4, 4]); hexPath(n.x, n.y, r); ctx.stroke(); ctx.setLineDash([]);
        glyph(n.icon, n.x, n.y, col);
        // status LED
        ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(n.x + r * 0.78, n.y - r * 0.5, 3.4, 0, 7); ctx.fill();
        ctx.restore();
        // labels
        ctx.textAlign = "center"; ctx.fillStyle = "#e4eeff"; ctx.font = "700 12px 'JetBrains Mono',monospace"; ctx.fillText(n.name, n.x, n.y + r + 17);
        ctx.fillStyle = s.sim ? "#ff9a8a" : "#8aa4d0"; ctx.font = "11px 'JetBrains Mono',monospace";
        const sub = s.sim ? "SIMULATED" : s.lv === "na" ? "no data yet" : s.ms != null ? `${s.ms.toFixed(0)} ms` : n.sub;
        ctx.fillText(sub, n.x, n.y + r + 31);
      });

      // rings (arrival pulses)
      rings = rings.filter((rg) => {
        rg.t += dt * 1.6; if (rg.t >= 1) return false;
        const n = NODES[idx(rg.id)]; if (!n) return false;
        ctx.save(); ctx.globalAlpha = 0.7 * (1 - rg.t); ctx.strokeStyle = rg.col; ctx.lineWidth = 2; hexPath(n.x, n.y, 33 + rg.t * 26); ctx.stroke(); ctx.restore();
        return true;
      });
      if (label && clock - label.t < 2.2) {
        const a = Math.min(1, (2.2 - (clock - label.t)) / 0.8);
        ctx.save(); ctx.globalAlpha = a; ctx.font = "700 11px 'JetBrains Mono',monospace"; ctx.textAlign = "center";
        const m = ctx.measureText(label.text).width + 20; ctx.fillStyle = "rgba(3,7,22,.85)"; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1;
        ctx.fillRect(225 - m / 2, 277 - (clock - label.t) * 6, m, 22); ctx.strokeRect(225 - m / 2, 277 - (clock - label.t) * 6, m, 22);
        ctx.fillStyle = label.text.includes("LOST") ? "#ff4d6d" : "#ffffff"; ctx.fillText(label.text, 225, 292 - (clock - label.t) * 6); ctx.restore();
      }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", fit); io.disconnect(); spawnProbe.current = () => {}; };
  }, []);

  const hit = (e: RPE<HTMLCanvasElement>): string | null => {
    const r = e.currentTarget.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H;
    const n = NODES.find((m) => Math.hypot(m.x - x, m.y - y) < 42);
    return n ? n.id : null;
  };

  const toggleFault = (id: string) => {
    const nd = NODES[idx(id)]!;
    if (faults.includes(id)) { setFaults(faults.filter((f) => f !== id)); onFault(`SIMULATED outage cleared: ${nd.name}`, "ok"); return; }
    const n = downstream(id).size;
    setFaults([...faults, id]);
    onFault(`SIMULATED outage: ${nd.name} is down, ${n} downstream ${n === 1 ? "service is" : "services are"} unreachable (what-if, nothing real changed)`, "bad");
  };

  const real = NODES.filter((n) => !status[n.id]!.sim);
  const healthy = real.filter((n) => status[n.id]!.lv === "ok").length;
  const s = status[sel]!; const sn = NODES[idx(sel)]!;
  const lvTxt = (lv: string) => ({ ok: "HEALTHY", warn: "SLOW", bad: "DOWN", na: "N/A", iso: "UNREACHABLE" } as Record<string, string>)[lv]!;

  return (
    <div className="nt">
      <div className="nt-stage">
        <canvas ref={cv} aria-label="Live service topology"
          onPointerMove={(e) => setHov(hit(e))} onPointerLeave={() => setHov(null)} onClick={(e) => { const id = hit(e as unknown as RPE<HTMLCanvasElement>); if (id) setSel(id); }}
          style={{ cursor: hov ? "pointer" : "default" }} />
        <div className="nt-hud tl"><b>LIVE TOPOLOGY</b><span>{healthy} of {real.length} nodes healthy</span></div>
        <div className="nt-hud tr"><i className={faults.length ? "sim" : online ? "ok" : "bad"} />{faults.length ? "WHAT-IF ACTIVE" : online ? "MEASURING" : "OFFLINE"}</div>
        <div className="nt-legend">
          <span><i style={{ background: COL.ok }} />healthy</span><span><i style={{ background: COL.warn }} />slow</span><span><i style={{ background: COL.bad }} />down</span><span><i style={{ background: COL.na }} />no data yet</span>
          <span><i className="dot" />probe (real)</span>
        </div>
      </div>
      <aside className="nt-side">
        <div className="nt-sel" style={{ borderColor: s.lv === "iso" ? COL.iso : COL[s.lv] }}>
          <small>SELECTED NODE</small>
          <h3>{sn.name}</h3>
          <div className={`nt-badge ${s.lv}`}>{lvTxt(s.lv)}{s.sim ? " · SIMULATED" : ""}</div>
          <div className="nt-kv"><span>Response</span><b>{s.ms == null ? "--" : `${s.ms.toFixed(0)} ms`}</b><span>Detail</span><b>{s.note}</b></div>
          <button className={`nt-btn ${faults.includes(sel) ? "on" : ""}`} onClick={() => toggleFault(sel)}>
            {faults.includes(sel) ? "Clear simulated outage" : "Simulate outage (what-if)"}
          </button>
          <p>Takes this node down in the picture only and shows which services would become unreachable. Nothing real is changed.</p>
        </div>
        {faults.length > 0 && <button className="nt-btn ghost" onClick={() => { setFaults([]); onFault("All simulated outages cleared", "ok"); }}>Clear all what-ifs</button>}
      </aside>
      <div className="nt-list">
        {NODES.map((n) => { const x = status[n.id]!; return (
          <button key={n.id} className={sel === n.id ? "on" : ""} onClick={() => setSel(n.id)} onMouseEnter={() => setHov(n.id)} onMouseLeave={() => setHov(null)}>
            <i style={{ background: x.lv === "iso" ? COL.iso : COL[x.lv] }} /><span>{n.name}</span><em>{x.sim ? "SIM" : x.ms != null ? `${x.ms.toFixed(0)} ms` : x.lv === "na" ? "n/a" : ""}</em>
          </button>); })}
      </div>
    </div>
  );
}
