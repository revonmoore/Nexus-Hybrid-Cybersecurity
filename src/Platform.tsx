import { useEffect, useMemo, useRef, useState } from "react";
import "./platform.css";
import PageHero from "./PageHero";
import { asset } from "./base";
import { sim, useSim, refresh, NODES, KINDS, PROTOS, type Pkt, type Alert, type Proto, type Kind, type LogEv } from "./trafficSim";

const fmt = (n: number) => Math.round(n).toLocaleString();
const SEV: Record<string, string> = { low: "LOW", med: "MED", high: "HIGH", crit: "CRIT" };
const cssv = (n: string, fb: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || fb;

/* ---------- World map data: country outlines (Natural Earth, 1:110m) ----------
   Read from public/data/countries-110m.json (TopoJSON). Each outline is turned into 3D points on a unit sphere once,
   so the globe only has to rotate them every frame. If the file is missing the globe simply shows its grid. */
interface Topo { transform: { scale: number[]; translate: number[] }; arcs: number[][][]; objects: { countries: { geometries: { type: string; arcs: any }[] } } }
function decodeCountries(t: Topo): Float32Array[] {
  const { scale, translate } = t.transform;
  const arcs = t.arcs.map((arc) => { let x = 0, y = 0; return arc.map((d) => { x += d[0]!; y += d[1]!; return [x * scale[0]! + translate[0]!, y * scale[1]! + translate[1]!]; }); });
  const arcPts = (i: number) => (i >= 0 ? arcs[i]! : arcs[~i]!.slice().reverse());
  const rings: Float32Array[] = [];
  const addRing = (idx: number[]) => {
    const pts: number[][] = [];
    idx.forEach((ai, k) => { const a = arcPts(ai); pts.push(...(k ? a.slice(1) : a)); });
    const out = new Float32Array(pts.length * 3);
    pts.forEach((q, i) => { const la = q[1]! * Math.PI / 180, lo = q[0]! * Math.PI / 180; out[i * 3] = Math.cos(la) * Math.sin(lo); out[i * 3 + 1] = Math.sin(la); out[i * 3 + 2] = Math.cos(la) * Math.cos(lo); });
    rings.push(out);
  };
  for (const g of t.objects.countries.geometries) {
    const polys: number[][][] = g.type === "Polygon" ? [g.arcs] : g.type === "MultiPolygon" ? g.arcs : [];
    for (const poly of polys) for (const ring of poly) addRing(ring);
  }
  return rings;
}

/* ---------- Globe: draggable, rotating, live flow arcs ---------- */
export function Globe({ sel, onSel }: { sel: number | null; onSel: (n: number | null) => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const st = useRef({ rot: -1.2, drag: false, lx: 0, hover: -1, ox: 0 });
  const [tip, setTip] = useState<{ x: number; y: number; t: string } | null>(null);
  const [grab, setGrab] = useState(false);
  useEffect(() => {
    const c = cv.current!; const ctx = c.getContext("2d")!; let raf = 0; let pc = "#0ff", ac = "#f0f", rc = "#f44", frame = 0;
    const tilt = 0.45; const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const vec = (lat: number, lon: number) => { const p = lat * Math.PI / 180, l = lon * Math.PI / 180; return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)] as const; };
    const proj = (v: readonly number[], R: number, cx: number, cy: number, r0: number) => {
      const cr = Math.cos(r0), sr = Math.sin(r0); const x = v[0]! * cr - v[2]! * sr, z0 = v[0]! * sr + v[2]! * cr;
      const ct = Math.cos(tilt), stt = Math.sin(tilt); const y = v[1]! * ct - z0 * stt, z = v[1]! * stt + z0 * ct;
      return { x: cx + x * R, y: cy - y * R, z };
    };
    const resize = () => { const r = c.getBoundingClientRect(); c.width = r.width * devicePixelRatio; c.height = r.height * devicePixelRatio; };
    let land: Float32Array[] = []; let alive = true;
    fetch(asset("data/countries-110m.json")).then((r) => (r.ok ? r.json() : null)).then((t) => { if (alive && t && t.arcs) land = decodeCountries(t as Topo); }).catch(() => { /* no map file: keep the grid only */ });
    resize(); window.addEventListener("resize", resize);
    // the card can change size after first paint (flex layout, city list, timeline): re-fit the bitmap so the globe never gets stretched
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : null; ro?.observe(c);
    const draw = () => {
      if (frame++ % 60 === 0) { pc = cssv("--primary", "#0ff"); ac = cssv("--accent-purple", "#f0f"); rc = cssv("--accent-red", "#f44"); }
      const w = c.width, h = c.height, dpr = devicePixelRatio; const ah = h - 46 * dpr; const R = Math.min(w, ah) * 0.47, cx = w / 2, cy = ah / 2 + 6 * dpr; // keep the bottom strip free for the hint chips
      ctx.clearRect(0, 0, w, h);
      if (!st.current.drag && !still) st.current.rot += 0.0016;
      const r0 = st.current.rot;
      const g = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.25); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.8, pc + "22"); g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = pc; ctx.globalAlpha = 0.18; ctx.lineWidth = dpr;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
      for (let la = -60; la <= 60; la += 30) { ctx.beginPath(); let on = false; for (let lo = -180; lo <= 180; lo += 6) { const p = proj(vec(la, lo), R, cx, cy, r0); if (p.z > 0) { on ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); on = true; } else on = false; } ctx.stroke(); }
      for (let lo = -180; lo < 180; lo += 30) { ctx.beginPath(); let on = false; for (let la = -90; la <= 90; la += 6) { const p = proj(vec(la, lo), R, cx, cy, r0); if (p.z > 0) { on ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); on = true; } else on = false; } ctx.stroke(); }
      ctx.globalAlpha = 1;
      if (land.length) {
        const cr = Math.cos(r0), sr = Math.sin(r0), ct = Math.cos(tilt), stt = Math.sin(tilt);
        // land fill: points on the far side are pushed to the edge of the disc so shapes close up correctly at the horizon
        ctx.beginPath();
        for (const ring of land) {
          for (let i = 0; i < ring.length; i += 3) {
            const vx = ring[i]!, vy = ring[i + 1]!, vz = ring[i + 2]!;
            const x = vx * cr - vz * sr, z0 = vx * sr + vz * cr, y = vy * ct - z0 * stt, z = vy * stt + z0 * ct;
            let px = x, py = y;
            if (z < 0) { const d = Math.hypot(x, y) || 1; px = x / d; py = y / d; }
            if (i === 0) ctx.moveTo(cx + px * R, cy - py * R); else ctx.lineTo(cx + px * R, cy - py * R);
          }
          ctx.closePath();
        }
        ctx.fillStyle = pc; ctx.globalAlpha = 0.13; ctx.fill();
        // coastlines and country borders: only the visible side
        ctx.beginPath();
        for (const ring of land) {
          let on = false;
          for (let i = 0; i < ring.length; i += 3) {
            const vx = ring[i]!, vy = ring[i + 1]!, vz = ring[i + 2]!;
            const x = vx * cr - vz * sr, z0 = vx * sr + vz * cr, y = vy * ct - z0 * stt, z = vy * stt + z0 * ct;
            if (z > 0) { if (on) ctx.lineTo(cx + x * R, cy - y * R); else ctx.moveTo(cx + x * R, cy - y * R); on = true; } else on = false;
          }
        }
        ctx.strokeStyle = pc; ctx.globalAlpha = 0.5; ctx.lineWidth = 0.9 * dpr; ctx.lineJoin = "round"; ctx.stroke();
        ctx.globalAlpha = 1;
      }
      const pts = NODES.map((n) => proj(vec(n.lat, n.lon), R, cx, cy, r0));
      // live flows from the packet stream
      const now = sim.simT; const recent = sim.pkts.filter((p) => now - p.t < 3.2).slice(-46);
      for (const p of recent) {
        const a = vec(NODES[p.sn]!.lat, NODES[p.sn]!.lon), b = vec(NODES[p.dn]!.lat, NODES[p.dn]!.lon);
        const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; const om = Math.acos(Math.max(-1, Math.min(1, dot))); const prog = (now - p.t) / 3.2;
        const col = p.flag === "ok" ? pc : p.flag === "suspect" ? rc : ac;
        ctx.strokeStyle = col; ctx.globalAlpha = p.flag === "ok" ? 0.12 : 0.3; ctx.lineWidth = dpr; ctx.beginPath(); let on = false;
        for (let i = 0; i <= 24; i++) { const f = i / 24; const k1 = Math.sin((1 - f) * om) / Math.sin(om || 1), k2 = Math.sin(f * om) / Math.sin(om || 1); const lift = 1 + Math.sin(Math.PI * f) * 0.22;
          const v = [(a[0] * k1 + b[0] * k2) * lift, (a[1] * k1 + b[1] * k2) * lift, (a[2] * k1 + b[2] * k2) * lift]; const q = proj(v, R, cx, cy, r0); if (q.z > -0.05) { on ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); on = true; } else on = false; }
        ctx.stroke(); ctx.globalAlpha = 1;
        const f = Math.min(1, prog); const k1 = Math.sin((1 - f) * om) / Math.sin(om || 1), k2 = Math.sin(f * om) / Math.sin(om || 1); const lift = 1 + Math.sin(Math.PI * f) * 0.22;
        const q = proj([(a[0] * k1 + b[0] * k2) * lift, (a[1] * k1 + b[1] * k2) * lift, (a[2] * k1 + b[2] * k2) * lift], R, cx, cy, r0);
        if (q.z > 0) { ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8 * dpr; ctx.beginPath(); ctx.arc(q.x, q.y, (p.flag === "ok" ? 1.6 : 2.6) * dpr, 0, 7); ctx.fill(); ctx.shadowBlur = 0; }
      }
      const placed: number[][] = [];
      NODES.forEach((n, i) => { const p = pts[i]!; if (p.z <= 0) return; const hot = sim.scen.some((s) => s.sn === i) ; const col = n.home ? "#3dffa0" : hot ? rc : pc;
        const pulse = (Math.sin(performance.now() / 400 + i) + 1) / 2;
        ctx.strokeStyle = col; ctx.globalAlpha = 0.5 - pulse * 0.3; ctx.lineWidth = dpr; ctx.beginPath(); ctx.arc(p.x, p.y, (6 + pulse * 8 + (n.home ? 4 : 0)) * dpr, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y, (n.home ? 5 : 3.5) * dpr, 0, 7); ctx.fill();
        if (sel === i || st.current.hover === i) { ctx.strokeStyle = col; ctx.lineWidth = 2 * dpr; ctx.strokeRect(p.x - 9 * dpr, p.y - 9 * dpr, 18 * dpr, 18 * dpr); }
        ctx.font = `${12.5 * dpr}px JetBrains Mono, monospace`; const nm = n.name.split(" · ")[0]!; const tw = ctx.measureText(nm).width, th = 15 * dpr;
        // pick the first label spot that does not collide with an earlier label (right/up, right/down, left/up, left/down); hide it if none is free
        const spots: [number, number][] = [[9 * dpr, -8 * dpr], [9 * dpr, 14 * dpr], [-9 * dpr - tw, -8 * dpr], [-9 * dpr - tw, 14 * dpr]];
        const free = (lx: number, ly: number) => lx > 4 * dpr && lx + tw < c.width - 4 * dpr && !placed.some((b) => lx < b[2]! && lx + tw > b[0]! && ly - th < b[3]! && ly > b[1]!);
        const sp = spots.find(([dx, dy]) => free(p.x + dx, p.y + dy));
        if (sp) { const lx = p.x + sp[0], ly = p.y + sp[1]; placed.push([lx, ly - th, lx + tw, ly]); ctx.fillStyle = "#fff"; ctx.globalAlpha = 0.85; ctx.fillText(nm, lx, ly); ctx.globalAlpha = 1; } });
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { alive = false; cancelAnimationFrame(raf); window.removeEventListener("resize", resize); ro?.disconnect(); };
  }, [sel]);

  const hit = (e: React.MouseEvent) => {
    const c = cv.current!; const r = c.getBoundingClientRect(); const dpr = devicePixelRatio; const mx = (e.clientX - r.left) * dpr, my = (e.clientY - r.top) * dpr;
    const ah = c.height - 46 * dpr; const R = Math.min(c.width, ah) * 0.47, cx = c.width / 2, cy = ah / 2 + 6 * dpr, r0 = st.current.rot, tilt = 0.45;
    let best = -1, bd = 22 * dpr;
    NODES.forEach((n, i) => { const p = n.lat * Math.PI / 180, l = n.lon * Math.PI / 180; const v = [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)];
      const x = v[0]! * Math.cos(r0) - v[2]! * Math.sin(r0), z0 = v[0]! * Math.sin(r0) + v[2]! * Math.cos(r0); const y = v[1]! * Math.cos(tilt) - z0 * Math.sin(tilt), z = v[1]! * Math.sin(tilt) + z0 * Math.cos(tilt);
      if (z <= 0) return; const d = Math.hypot(cx + x * R - mx, cy - y * R - my); if (d < bd) { bd = d; best = i; } });
    return best;
  };
  return (
    <div className="pf-globe">
      <canvas ref={cv} style={{ cursor: grab ? "grabbing" : tip ? "pointer" : "grab" }} onMouseDown={(e) => { st.current.drag = true; setGrab(true); st.current.lx = e.clientX; }}
        onMouseUp={(e) => { st.current.drag = false; setGrab(false); if (Math.abs(e.clientX - st.current.lx) < 4) { const n = hit(e); onSel(n === sel ? null : n >= 0 ? n : null); } }}
        onMouseLeave={() => { st.current.drag = false; setGrab(false); st.current.hover = -1; setTip(null); }}
        onMouseMove={(e) => { if (st.current.drag) { st.current.rot += (e.clientX - st.current.lx) * 0.006; st.current.lx = e.clientX; return; }
          const n = hit(e); st.current.hover = n; const r = e.currentTarget.getBoundingClientRect(); setTip(n >= 0 ? { x: e.clientX - r.left, y: e.clientY - r.top, t: NODES[n]!.name } : null); }} />
      {tip && <div className="pf-tip" style={{ left: tip.x + 12, top: tip.y + 12 }}>{tip.t}</div>}
      <div className="pf-globe-hint"><span><i>↔</i>Drag to rotate</span><span><i>◉</i>Click a city to filter</span></div>
    </div>
  );
}

/* ---------- Bandwidth chart with crosshair ---------- */
export function Chart({ metric }: { metric: "mbps" | "pps" | "thr" }) {
  const s = sim; const d = s.hist; const [hv, setHv] = useState<number | null>(null);
  const W = 560, H = 160; const vals = d.map((x) => x[metric]); const max = Math.max(...vals, metric === "thr" ? 100 : 1) * 1.1; const min = metric === "thr" ? 0 : Math.min(...vals) * 0.9;
  const X = (i: number) => (i / Math.max(1, d.length - 1)) * W; const Y = (v: number) => H - ((v - min) / (max - min || 1)) * (H - 14) - 4;
  const line = vals.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const i = hv ?? d.length - 1; const unit = metric === "mbps" ? "Mbps" : metric === "pps" ? "pkt/s" : "/100";
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="pf-chart" onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHv(Math.round(((e.clientX - r.left) / r.width) * (d.length - 1))); }} onMouseLeave={() => setHv(null)}>
        <defs><linearGradient id={"pfg" + metric} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--primary)" stopOpacity=".35" /><stop offset="1" stopColor="var(--primary)" stopOpacity="0" /></linearGradient></defs>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="var(--primary)" strokeOpacity=".1" strokeDasharray="3 5" />)}
        <path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#pfg${metric})`} /><path d={line} fill="none" stroke="var(--primary)" strokeWidth="2" />
        {d[i] && <g><line x1={X(i)} x2={X(i)} y1="0" y2={H} stroke="var(--primary)" strokeOpacity=".5" /><circle cx={X(i)} cy={Y(d[i]![metric])} r="4" fill="var(--primary)" /></g>}
      </svg>
      <div className="pf-chart-read">{d[i] ? `${metric === "mbps" ? d[i]!.mbps.toFixed(1) : fmt(d[i]![metric])} ${unit}` : "—"}<span> · t+{d[i] ? d[i]!.t.toFixed(0) : 0}s</span></div>
    </div>
  );
}

export function InOutChart() {
  const d = sim.hist; const [hv, setHv] = useState<number | null>(null);
  const W = 560, H = 190; const mx = Math.max(...d.map((x) => Math.max(x.inb, x.outb)), 1) * 1.15;
  const X = (i: number) => (i / Math.max(1, d.length - 1)) * W; const Y = (v: number) => H - (v / mx) * (H - 12) - 4;
  const path = (k: "inb" | "outb") => d.map((x, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(x[k]).toFixed(1)}`).join(" ");
  const i = hv ?? d.length - 1; const cur = d[i];
  return (
    <div>
      <div className="pf-io-leg"><span><i className="in" />Inbound <b>{cur ? cur.inb.toFixed(1) : "—"}</b> Mbps</span><span><i className="out" />Outbound <b>{cur ? cur.outb.toFixed(1) : "—"}</b> Mbps</span><em>{cur ? "t+" + cur.t.toFixed(0) + "s" : ""}</em></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="pf-chart" onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHv(Math.max(0, Math.min(d.length - 1, Math.round(((e.clientX - r.left) / r.width) * (d.length - 1))))); }} onMouseLeave={() => setHv(null)}>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="var(--primary)" strokeOpacity=".1" strokeDasharray="3 5" />)}
        <path d={path("inb")} fill="none" stroke="var(--primary)" strokeWidth="2" /><path d={path("outb")} fill="none" stroke="#a78bfa" strokeWidth="2" />
        {cur && <g><line x1={X(i)} x2={X(i)} y1="0" y2={H} stroke="#fff" strokeOpacity=".25" /><circle cx={X(i)} cy={Y(cur.inb)} r="4" fill="var(--primary)" /><circle cx={X(i)} cy={Y(cur.outb)} r="4" fill="#a78bfa" /></g>}
      </svg>
    </div>
  );
}

export function EventTimeline() {
  const [hv, setHv] = useState<LogEv | null>(null); const now = sim.simT, SPAN = 60;
  const ev = sim.log.filter((e) => now - e.t <= SPAN); const shown = hv ?? sim.log[0] ?? null;
  const lane = (l: LogEv["lvl"]) => (l === "crit" || l === "warn" ? 0 : l === "ok" ? 1 : 2);
  return (
    <div className="pf-tl">
      <div className="pf-tl-h"><h2>Event timeline</h2><span className="pf-tl-r">{shown ? <><time>{new Date(shown.ts).toLocaleTimeString("en-US", { hour12: false })}</time> {shown.text}</> : "No events yet"}</span></div>
      <div className="pf-tl-b" onMouseLeave={() => setHv(null)}>
        {[0, 1, 2].map((l) => <div key={l} className="pf-tl-lane" style={{ top: 8 + l * 22 }} />)}
        {ev.map((e) => <button key={e.id} className={"pf-tl-m " + e.lvl + (hv?.id === e.id ? " on" : "")} style={{ left: (100 - ((now - e.t) / SPAN) * 100) + "%", top: 8 + lane(e.lvl) * 22 }} onMouseEnter={() => setHv(e)} onFocus={() => setHv(e)} aria-label={e.text} />)}
        <div className="pf-tl-now" />
      </div>
      <div className="pf-tl-ax"><span>−60 s</span><span>−30 s</span><span>now</span></div>
    </div>
  );
}

function hexdump(p: Pkt) {
  let x = p.id * 2654435761 >>> 0; const rows: string[] = [];
  for (let r = 0; r < 4; r++) { const bytes: string[] = []; let asc = ""; for (let i = 0; i < 16; i++) { x = (x * 1664525 + 1013904223) >>> 0; const b = x >>> 24; bytes.push(b.toString(16).padStart(2, "0")); asc += b > 31 && b < 127 ? String.fromCharCode(b) : "."; } rows.push(`${(r * 16).toString(16).padStart(4, "0")}  ${bytes.join(" ")}  ${asc}`); }
  return rows.join("\n");
}
const kbytes = (b: number) => (b > 1e6 ? (b / 1e6).toFixed(2) + " MB" : b > 1e3 ? (b / 1e3).toFixed(1) + " KB" : b + " B");

/* ---------- Console page ---------- */
export function ConsolePage({ go }: { go: (id: string) => void }) {
  const s = useSim();
  const [q, setQ] = useState(""); const [pf, setPf] = useState<Proto | "ALL">("ALL"); const [node, setNode] = useState<number | null>(null);
  const [only, setOnly] = useState<"all" | "flagged">("all"); const [selPkt, setSelPkt] = useState<Pkt | null>(null); const [metric, setMetric] = useState<"mbps" | "pps" | "thr">("mbps");
  const [selAlert, setSelAlert] = useState<Alert | null>(null);
  const rows = useMemo(() => s.pkts.slice(-120).reverse().filter((p) => (pf === "ALL" || p.proto === pf) && (only === "all" || p.flag !== "ok") && (node === null || p.sn === node || p.dn === node) && (!q || (p.src + p.dst + p.proto + p.port + (p.tag ?? "")).toLowerCase().includes(q.toLowerCase()))).slice(0, 60), [s.simT, q, pf, only, node]); // eslint-disable-line
  const total = Object.values(s.proto).reduce((a, b) => a + b, 0) || 1;
  const talkers = [...s.talk.entries()].sort((a, b) => b[1].bytes - a[1].bytes).slice(0, 6);
  const tmax = talkers[0]?.[1].bytes || 1;
  // infrastructure health: derived from the simulation (demo data), so attacks visibly load the right component
  const lvl = (pct: number): [string, string] => pct >= 90 ? ["Overloaded", "bad"] : pct >= 70 ? ["Degraded", "warn"] : ["Healthy", "ok"];
  const webPct = Math.min(100, Math.round((s.pps / 20000) * 100)), upPct = Math.min(100, Math.round((s.mbps / 1000) * 100)), dnsQps = Math.round(s.base * 0.12), dnsPct = Math.min(100, Math.round((dnsQps / 3000) * 100));
  const fwRules = s.fwProtos.size + s.fwPorts.size;
  const infra: { name: string; note: string; pct: number; st: [string, string]; detail: string }[] = [
    { name: "Edge firewall", note: "perimeter", pct: Math.min(100, Math.round((s.dropRate / Math.max(s.pps, 1)) * 100)), st: s.edgeOn ? ["Active", "ok"] : ["Bypassed", "warn"], detail: `${fmt(s.fwBlocked)} dropped · ${fwRules} rule${fwRules === 1 ? "" : "s"}` },
    { name: "Intrusion detection", note: "IDS", pct: Math.min(100, s.alerts.filter((a) => a.status === "open").length * 25), st: s.idsOn ? ["Active", "ok"] : ["Off", "bad"], detail: `${s.alerts.length} detection${s.alerts.length === 1 ? "" : "s"} this session` },
    { name: "Web server", note: "load", pct: webPct, st: lvl(webPct), detail: `${fmt(s.pps)} req/s of 20k capacity` },
    { name: "DNS resolver", note: "load", pct: dnsPct, st: lvl(dnsPct), detail: `~${fmt(dnsQps)} queries/s` },
    { name: "Internet uplink", note: "1 Gbps", pct: upPct, st: lvl(upPct), detail: `${s.mbps.toFixed(0)} Mbps in use` },
  ];
  const svc: Record<number, string> = { 443: "HTTPS", 80: "HTTP", 53: "DNS", 22: "SSH", 25: "SMTP", 8080: "HTTP-alt", 0: "ICMP" };
  const portCt = new Map<number, number>(); const regCt = new Map<number, number>();
  for (const p of s.pkts) { portCt.set(p.port, (portCt.get(p.port) ?? 0) + 1); const r = p.sn === 0 ? p.dn : p.sn; regCt.set(r, (regCt.get(r) ?? 0) + 1); }
  const topPorts = [...portCt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5); const topRegs = [...regCt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const cityRank = NODES.map((_, i) => i).filter((i) => i > 0).map((i) => [i, regCt.get(i) ?? 0] as [number, number]).sort((x, y) => y[1] - x[1]); const cityMax = cityRank[0]?.[1] || 1;
  const pkN = s.pkts.length || 1; const portMax = topPorts[0]?.[1] || 1; const regMax = topRegs[0]?.[1] || 1;
  const sc = s.score; const scCol = sc > 66 ? "var(--accent-red)" : sc > 33 ? "var(--accent-orange)" : "#3dffa0";
  return (
    <div className="pf">
      <PageHero title="Live Operations Console" sub="Every panel below is interactive. Click a packet to inspect it, filter the stream, or block a source." />
      <div className="pf-badge" style={{ width: "fit-content", marginBottom: 4 }}><i className={s.running ? "live" : ""} />{s.running ? "LIVE FEED" : "PAUSED"}</div>
      <div className="pf-bar">
        <div className="pf-grp">
          <span className="pf-lbl">FEED</span>
          <div className="pf-row2">
            <button className="nm-btn" onClick={() => { s.running = !s.running; refresh(); }}>{s.running ? "❚❚ Pause" : "▶ Resume"}</button>
            <div className="pf-seg">{[1, 2, 4].map((n) => <button key={n} className={s.speed === n ? "on" : ""} onClick={() => { s.speed = n; refresh(); }}>{n}×</button>)}</div>
          </div>
        </div>
        <div className="pf-grp grow">
          <span className="pf-lbl">INJECT AN ATTACK</span>
          <div className="pf-row2">
            {KINDS.map((k) => <button key={k.id} className="nm-btn ghost" title={k.blurb} onClick={() => { s.inject(k.id as Kind); refresh(); }}>⚡ {k.label}</button>)}
          </div>
        </div>
        <div className="pf-grp">
          <span className="pf-lbl">OPTIONS</span>
          <div className="pf-row2">
            <label className="pf-chk"><input type="checkbox" checked={s.auto} onChange={(e) => { s.auto = e.target.checked; refresh(); }} /> Auto-mitigate</label>
            <label className="pf-chk"><input type="checkbox" checked={s.random} onChange={(e) => { s.random = e.target.checked; refresh(); }} /> Random incidents</label>
            <button className="nm-btn ghost" onClick={() => { s.reset(); setSelPkt(null); setSelAlert(null); refresh(); }}>↺ Reset</button>
          </div>
        </div>
      </div>

      <div className="pf-kpis">
        <div className="pf-k"><span>PACKETS / SEC</span><b>{fmt(s.pps)}</b><small>{fmt(s.pktsTotal)} analysed</small></div>
        <div className="pf-k"><span>BANDWIDTH</span><b>{s.mbps.toFixed(1)}<em> Mbps</em></b><small>inbound + outbound</small></div>
        <div className="pf-k"><span>OPEN THREATS</span><b style={{ color: s.openCount ? "var(--accent-red)" : "#3dffa0" }}>{s.openCount}</b><small>{s.alerts.length} raised this session</small></div>
        <div className="pf-k"><span>BLOCKED PACKETS</span><b>{fmt(s.blockedTotal)}</b><small>{s.block.size} sources blocked</small></div>
        <div className="pf-k"><span>MEAN TIME TO DETECT</span><b>{s.mttd.length ? s.avgMttd.toFixed(1) : "—"}<em>{s.mttd.length ? " s" : ""}</em></b><small>{s.mttd.length} incidents measured</small></div>
        <div className="pf-k"><span>THREAT SCORE</span><b style={{ color: scCol }}>{sc}</b><div className="pf-meter"><i style={{ width: sc + "%", background: scCol }} /></div></div>
      </div>

      <div className="pf-infra">
        <div className="pf-infra-h"><h2>Infrastructure health</h2><span>Simulated · updates live</span></div>
        <div className="pf-infra-g">{infra.map((c) => <div className={"pf-ic " + c.st[1]} key={c.name}>
          <div className="pf-ic-t"><b>{c.name}</b><em><i />{c.st[0]}</em></div>
          <div className="pf-ic-v">{c.pct}<small>%</small><span>{c.note}</span></div>
          <div className="pf-meter"><i style={{ width: c.pct + "%" }} /></div>
          <small className="pf-ic-d">{c.detail}</small></div>)}</div>
      </div>

      <div className="pf-grid">
        <section className="nm-card pf-pad pf-globecard"><h2>Global flow map</h2>{node !== null && <button className="pf-clear" onClick={() => setNode(null)}>Filter: {NODES[node]!.name} ✕</button>}<div className="pf-gwrap"><Globe sel={node} onSel={setNode} />
            <aside className="pf-cities"><div className="pf-cities-h"><b>Traffic by city</b><span>share</span></div>
              <div className="pf-cities-l">{cityRank.map(([r, n]) => <button key={r} className={"pf-city" + (node === r ? " on" : "")} onClick={() => setNode(node === r ? null : r)}>
                <span>{NODES[r]!.name.split(" · ")[0]}</span><i><u style={{ width: (n / cityMax) * 100 + "%" }} /></i><em>{((n / pkN) * 100).toFixed(1)}%</em></button>)}</div></aside></div>
          <EventTimeline /></section>
        <section className="nm-card pf-pad">
          <div className="pf-tabs">{([["mbps", "Bandwidth"], ["pps", "Packets/s"], ["thr", "Threat score"]] as const).map(([k, l]) => <button key={k} className={metric === k ? "on" : ""} onClick={() => setMetric(k)}>{l}</button>)}</div>
          <Chart metric={metric} />
          <h3>Protocol mix</h3>
          <div className="pf-protos">{PROTOS.map((p) => { const pct = (s.proto[p] / total) * 100; return (
            <button key={p} className={"pf-pr" + (pf === p ? " on" : "")} onClick={() => setPf(pf === p ? "ALL" : p)}><span>{p}</span><i><u style={{ width: pct + "%" }} /></i><em>{pct.toFixed(1)}%</em></button>); })}</div>
        </section>
      </div>

      <div className="pf-grid b">
        <section className="nm-card pf-pad">
          <div className="pf-row"><h2>Packet stream</h2>
            <input className="pf-in" placeholder="Search IP, port, protocol, tag…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="pf-seg"><button className={only === "all" ? "on" : ""} onClick={() => setOnly("all")}>All</button><button className={only === "flagged" ? "on" : ""} onClick={() => setOnly("flagged")}>Flagged</button></div></div>
          <div className="pf-table"><div className="pf-th"><span>TIME</span><span>SOURCE</span><span>DEST</span><span>PROTO</span><span>PORT</span><span>SIZE</span><span>STATUS</span></div>
            <div className="pf-scroll">{rows.map((p) => <button key={p.id} className={"pf-tr " + p.flag + (selPkt?.id === p.id ? " sel" : "")} onClick={() => setSelPkt(p)}>
              <span>{p.t.toFixed(2)}s</span><span>{p.src}</span><span>{p.dst}</span><span>{p.proto}</span><span>{p.port || "—"}</span><span>{kbytes(p.bytes)}</span><span>{p.flag === "ok" ? "clean" : p.flag === "blocked" ? "BLOCKED" : (p.tag ?? "suspect")}</span></button>)}
            {!rows.length && <div className="pf-empty">No packets match these filters yet.</div>}</div></div>
        </section>
        <section className="nm-card pf-pad">
          <h2>Threat queue <small>{s.openCount} open</small></h2>
          <div className="pf-alerts">
            {s.alerts.slice(0, 40).map((a) => <div key={a.id} className={"pf-al " + a.sev + " " + a.status} onClick={() => setSelAlert(a)}>
              <div className="pf-al-h"><b>{SEV[a.sev]}</b><span>{KINDS.find((k) => k.id === a.kind)!.label}</span><em>{a.t.toFixed(0)}s</em></div>
              <div className="pf-al-d">{a.detail}</div><div className="pf-al-s">{a.src} → {a.dst}</div>
              {a.status === "open" ? <div className="pf-al-a" onClick={(e) => e.stopPropagation()}>
                <button onClick={() => { s.mitigate(a.id, "block"); refresh(); }}>Block</button>
                {a.kind === "ddos" && <button onClick={() => { s.mitigate(a.id, "limit"); refresh(); }}>Rate-limit</button>}
                <button onClick={() => { s.setStatus(a.id, "ack"); refresh(); }}>Acknowledge</button>
                <button onClick={() => { s.setStatus(a.id, "dismissed"); refresh(); }}>False positive</button></div>
                : <div className="pf-al-r">✓ {a.action}</div>}
            </div>)}
            {!s.alerts.length && <div className="pf-empty">All quiet. Inject an attack above, or wait — incidents occur at random.</div>}
          </div>
        </section>
      </div>

      <div className="pf-grid c">
        <section className="nm-card pf-pad"><h2>Operations log <small>live</small></h2>
          <div className="pf-log">{s.log.map((e) => <div className={"pf-le " + e.lvl} key={e.id}><time>{new Date(e.ts).toLocaleTimeString("en-US", { hour12: false })}</time><i /><span>{e.text}</span></div>)}
            {!s.log.length && <div className="pf-empty">No events yet.</div>}</div>
        </section>
        <section className="nm-card pf-pad"><h2>Inbound vs outbound</h2><InOutChart /></section>
      </div>

      <div className="pf-grid c">
        <section className="nm-card pf-pad"><h2>Top talkers</h2>
          {talkers.map(([ipx, e]) => <div className="pf-tk" key={ipx}><span>{ipx}</span><i><u style={{ width: (e.bytes / tmax) * 100 + "%" }} /></i><em>{kbytes(e.bytes)}</em>
            {s.block.has(ipx) ? <button onClick={() => { s.unblock(ipx); refresh(); }}>Unblock</button> : <button onClick={() => { s.block.add(ipx); refresh(); }}>Block</button>}</div>)}
          {s.block.size > 0 && <div className="pf-bl">Blocklist ({s.block.size}): {[...s.block].slice(-5).join(" · ")}</div>}
        </section>
        <section className="nm-card pf-pad">
          <h2>Inspector</h2>
          {selPkt ? <div className="pf-insp"><div className="pf-kv"><span>Packet</span><b>#{selPkt.id}</b><span>Route</span><b>{NODES[selPkt.sn]!.name.split(" · ")[0]} → {NODES[selPkt.dn]!.name.split(" · ")[0]}</b><span>Flow</span><b>{selPkt.src} → {selPkt.dst}:{selPkt.port || "n/a"}</b><span>Protocol</span><b>{selPkt.proto}</b><span>Size</span><b>{kbytes(selPkt.bytes)}</b><span>Verdict</span><b className={selPkt.flag}>{selPkt.flag.toUpperCase()}{selPkt.tag ? " · " + selPkt.tag : ""}</b></div><pre>{hexdump(selPkt)}</pre><small>Synthetic payload bytes — demo data.</small></div>
            : selAlert ? <div className="pf-insp"><div className="pf-kv"><span>Incident</span><b>#{selAlert.id} {KINDS.find((k) => k.id === selAlert.kind)!.label}</b><span>Severity</span><b>{SEV[selAlert.sev]}</b><span>Detected</span><b>{selAlert.mttd.toFixed(1)} s after onset</b><span>Evidence</span><b>{selAlert.detail}</b><span>How it was caught</span><b>{KINDS.find((k) => k.id === selAlert.kind)!.blurb}</b></div></div>
              : <div className="pf-empty">Click any packet or threat to inspect it.</div>}
        </section>
      </div>
      <div className="pf-grid c">
        <section className="nm-card pf-pad"><h2>Top destination ports</h2>
          {topPorts.map(([port, n]) => <div className="pf-rk" key={port}><span>{port || "—"} <small>{svc[port] ?? "other"}</small></span><i><u style={{ width: (n / portMax) * 100 + "%" }} /></i><em>{((n / pkN) * 100).toFixed(1)}%</em></div>)}
        </section>
        <section className="nm-card pf-pad"><h2>Top traffic regions</h2>
          {topRegs.map(([r, n]) => <div className="pf-rk" key={r}><span>{NODES[r]!.name.split(" · ")[0]}</span><i><u style={{ width: (n / regMax) * 100 + "%" }} /></i><em>{((n / pkN) * 100).toFixed(1)}%</em></div>)}
        </section>
      </div>
      <div className="pf-foot">Want your own real measurements? <button className="nm-btn ghost" onClick={() => go("monitor")}>Open the Network Monitor →</button></div>
    </div>
  );
}
export default ConsolePage;
