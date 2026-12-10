import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "./noc.css";
import { LEVELS, SLA_MIN, type Snap, type NocApi, type Dev, type Ev, type Tk, type Site, type Act, type TStatus } from "./nocTypes";
import { liveApi } from "./nocDemo";
import { TrafficView, SecurityView } from "./NocReal";
import AdminConsole from "./components/DatabaseCenter";
import { asset } from "./base";
import { TicketsView, TicketDetails } from "./NocTickets";
import { decodeCountries, drawLand, type Topo } from "./worldmap";
import { orb, grit, type OrbKind } from "./gritfx";
import { OrbKey, Shape, LvIcon, LV_KIND } from "./OrbKey";
import "./nocart.css";
import { FilterBar, byKey, ipKey, has } from "./NocFilter";
import { useServerList } from "./NocList";
import { NODES } from "./trafficSim";
import { NOC_EVENT, type NocCmd, type NocReply } from "./NocVoice";

const lc = (n: number) => LEVELS[Math.min(5, Math.max(1, n)) - 1]!.color;
const ln = (n: number) => LEVELS[Math.min(5, Math.max(1, n)) - 1]!.name;
const ago = (iso: string) => { const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000); return s < 60 ? `${Math.floor(s)}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`; };
const bps = (n: number | null) => (n == null ? "—" : n > 1e9 ? (n / 1e9).toFixed(2) + " Gbps" : n > 1e6 ? (n / 1e6).toFixed(0) + " Mbps" : (n / 1e3).toFixed(0) + " Kbps");
const ST: Record<string, string> = { Online: "#3dffa0", Offline: "#ff3b5c", Maintenance: "#ffd24a", Unknown: "#8892a6" };
const TS_LABEL: Record<TStatus, string> = { new: "New", triaged: "Triaged", in_progress: "In progress", resolved: "Resolved", closed: "Closed" };
const NEXT: Record<TStatus, TStatus | null> = { new: "triaged", triaged: "in_progress", in_progress: "resolved", resolved: "closed", closed: null };
const JOB_TYPES = ["event.triage", "ticket.sla_check", "device.probe", "notify.oncall", "test.ok", "test.fail"];

/* ---------- data hook: live MySQL API, with automatic fallback to the in-browser demo engine ---------- */
function useNoc() {
  const [snap, setSnap] = useState<Snap | null>(null); const [msg, setMsg] = useState(""); const [offline, setOffline] = useState("");
  const api = useRef<NocApi>(liveApi()); const fails = useRef(0); const hist = useRef(new Map<number, number[]>());
  const load = useCallback(async () => {
    try {
      const s = await api.current.snapshot(); setSnap(s); fails.current = 0; setOffline("");
      s.devices.forEach((d) => { if (d.cpu_percent != null) { const a = hist.current.get(d.device_id) ?? []; a.push(d.cpu_percent); if (a.length > 40) a.shift(); hist.current.set(d.device_id, a); } });
    } catch (e) { fails.current++; if (fails.current >= 2) setOffline((e as Error).message || "Backend unreachable"); }
  }, []);
  useEffect(() => { void load(); const t = window.setInterval(load, 3000); return () => clearInterval(t); }, [load]);
  const act = useCallback(async (fn: (a: NocApi) => Promise<unknown>) => { try { await fn(api.current); setMsg(""); await load(); } catch (e) { setMsg((e as Error).message); } }, [load]);
  return { snap, offline, act, msg, setMsg, hist: hist.current, apiRef: api };
}
function useTick(ms = 1000) { const [, f] = useState(0); useEffect(() => { const t = setInterval(() => f((x) => x + 1), ms); return () => clearInterval(t); }, [ms]); }

/* ---------- small pieces ---------- */
const Lvl = ({ n }: { n: number }) => <span className="lv" style={{ ["--c" as string]: lc(n) }}><LvIcon n={n} s={14} />L{n} {ln(n)}</span>;
function Spark({ v, color = "var(--primary)" }: { v: number[]; color?: string }) {
  if (v.length < 2) return <svg className="spark" viewBox="0 0 100 24" />;
  const p = v.map((x, i) => `${i ? "L" : "M"}${(i / (v.length - 1)) * 100},${24 - (x / 100) * 22}`).join(" ");
  return <svg className="spark" viewBox="0 0 100 24" preserveAspectRatio="none"><path d={p} fill="none" stroke={color} strokeWidth="1.5" /></svg>;
}
function Gauge({ level }: { level: number }) {
  return (
    <div className="gauge" style={{ ["--c" as string]: level ? lc(level) : "#3dffa0" }}>
      <div className="gauge-n">{level || 0}</div><div className="gauge-t">{level ? ln(level).toUpperCase() : "ALL CLEAR"}</div>
      <div className="gauge-seg">{LEVELS.map((l) => <i key={l.n} className={l.n <= level ? "on" : ""} style={{ ["--c" as string]: l.color }} />)}</div>
      <div className="gauge-h">GLOBAL THREAT LEVEL · LAST HOUR</div>
    </div>
  );
}
const siteKind = (h: { off: number; hot: number }): OrbKind => (h.off > 0 || h.hot >= 5 ? "dos" : h.hot >= 4 ? "bot" : h.hot === 3 ? "xss" : "ok");
const LevelKey = () => <OrbKey items={LEVELS.map((l) => [LV_KIND[l.n]!, `L${l.n} ${l.name}`, l.color] as [OrbKind, string, string])} />;
const compact = (n: number) => (n > 999 ? (n / 1000).toFixed(1) + "k" : String(n));
function TopoBack({ W, H }: { W: number; H: number }) {
  return <><defs><pattern id="tg" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="var(--primary)" strokeOpacity=".1" /></pattern><radialGradient id="tv" cx="50%" cy="50%" r="72%"><stop offset="55%" stopColor="#000" stopOpacity="0" /><stop offset="100%" stopColor="#000" stopOpacity=".65" /></radialGradient></defs><rect width={W} height={H} fill="url(#tg)" /><rect width={W} height={H} fill="url(#tv)" /></>;
}
const siteHealth = (s: Site, devs: Dev[], evs: Ev[]) => { const d = devs.filter((x) => x.site_id === s.site_id); const off = d.filter((x) => x.status === "Offline").length; const hot = Math.max(0, ...evs.filter((e) => e.site_id === s.site_id && e.status === "open").map((e) => e.level)); return { off, hot, color: off > 0 || hot >= 5 ? "#ff3b5c" : hot >= 4 ? "#ff8a2a" : hot === 3 ? "#ffd24a" : "#3dffa0" }; };

/* ---------- globe of sites ---------- */
function SiteGlobe({ snap, site, onSite }: { snap: Snap; site: number | null; onSite: (id: number | null) => void }) {
  const cv = useRef<HTMLCanvasElement>(null); const live = useRef(snap); live.current = snap; const st = useRef({ rot: -1.1, drag: false, lx: 0, moved: 0 });
  const selRef = useRef(site); selRef.current = site; const [tip, setTip] = useState<{ x: number; y: number; t: string } | null>(null);
  useEffect(() => {
    const c = cv.current!; const ctx = c.getContext("2d")!; let raf = 0; const tilt = 0.4; const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let land: Float32Array[] = []; let alive = true;
    fetch(asset("data/countries-110m.json")).then((r) => (r.ok ? r.json() : null)).then((t) => { if (alive && t && t.arcs) land = decodeCountries(t as Topo); }).catch(() => { /* no map file: grid only */ });
    const V = (lat: number, lon: number) => { const p = lat * Math.PI / 180, l = lon * Math.PI / 180; return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)] as const; };
    const P = (v: readonly number[], R: number, cx: number, cy: number) => { const r = st.current.rot; const x = v[0]! * Math.cos(r) - v[2]! * Math.sin(r), z0 = v[0]! * Math.sin(r) + v[2]! * Math.cos(r); const y = v[1]! * Math.cos(tilt) - z0 * Math.sin(tilt), z = v[1]! * Math.sin(tilt) + z0 * Math.cos(tilt); return { x: cx + x * R, y: cy - y * R, z }; };
    const rs = () => { const r = c.getBoundingClientRect(); c.width = r.width * devicePixelRatio; c.height = r.height * devicePixelRatio; }; rs(); window.addEventListener("resize", rs);
    const draw = (now: number) => {
      const s = live.current; const dpr = devicePixelRatio; const w = c.width, h = c.height, R = Math.min(w, h) * 0.46, cx = w / 2, cy = h / 2; const pc = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#0ff";
      ctx.clearRect(0, 0, w, h); if (!st.current.drag && !still) st.current.rot += 0.0014;
      const g = ctx.createRadialGradient(cx, cy, R * 0.3, cx, cy, R * 1.3); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.82, pc + "26"); g.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = pc; ctx.lineWidth = dpr; ctx.globalAlpha = 0.2; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
      for (let la = -60; la <= 60; la += 30) { ctx.beginPath(); let on = false; for (let lo = -180; lo <= 180; lo += 6) { const p = P(V(la, lo), R, cx, cy); if (p.z > 0) { on ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); on = true; } else on = false; } ctx.stroke(); }
      for (let lo = -180; lo < 180; lo += 30) { ctx.beginPath(); let on = false; for (let la = -90; la <= 90; la += 6) { const p = P(V(la, lo), R, cx, cy); if (p.z > 0) { on ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); on = true; } else on = false; } ctx.stroke(); }
      ctx.globalAlpha = 1;
      drawLand(ctx, land, st.current.rot, tilt, R, cx, cy, pc, dpr);
      // orbit rings, tick ring and one satellite per threat level that has unresolved events (higher levels orbit faster)
      const Ro = Math.min(R * 1.5, w * 0.46), tl = -0.32, oc = Math.cos(tl), os = Math.sin(tl);
      const orbPt = (a: number, k: number) => { const ex = Math.cos(a) * Ro * k, ey = Math.sin(a) * Ro * 0.3 * k; return { x: cx + ex * oc - ey * os, y: cy + ex * os + ey * oc, z: Math.sin(a) }; };
      ctx.save(); ctx.strokeStyle = pc; ctx.lineWidth = dpr; ctx.setLineDash([3 * dpr, 7 * dpr]); ctx.lineDashOffset = -now / 80;
      for (const k of [1, 0.78]) { ctx.globalAlpha = k === 1 ? 0.32 : 0.18; ctx.beginPath(); for (let i = 0; i <= 90; i++) { const q = orbPt((i / 90) * 6.2832, k); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); } ctx.stroke(); }
      ctx.restore();
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(still ? 0 : now / 14000); ctx.strokeStyle = pc; ctx.globalAlpha = 0.38; ctx.lineWidth = dpr;
      for (let i = 0; i < 72; i++) { const a = (i / 72) * 6.2832, r1 = R * 1.07, r2 = R * (i % 6 === 0 ? 1.13 : 1.1); ctx.beginPath(); ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); ctx.stroke(); }
      ctx.restore();
      // where the issues are: each open event sits at its site; events with no site belong to the home network (first city on the Live Console globe)
      const HOME = NODES[0]!; const sById = new Map(s.sites.map((x) => [x.site_id, x]));
      const loc = new Map<string, { lat: number; lon: number; name: string; home: boolean; top: number; lv: Record<number, number> }>();
      s.events.filter((e) => e.status !== "resolved").forEach((e) => { const st = e.site_id != null ? sById.get(e.site_id) : undefined; const key = st ? "s" + st.site_id : "home";
        let o = loc.get(key); if (!o) { o = { lat: st ? st.latitude : HOME.lat, lon: st ? st.longitude : HOME.lon, name: st ? st.code : "Home network", home: !st, top: 0, lv: {} }; loc.set(key, o); }
        o.top = Math.max(o.top, e.level); o.lv[e.level] = (o.lv[e.level] ?? 0) + 1; });
      const locs = [...loc.values()];
      s.by_level.filter((b) => b.n > 0 && b.level >= 1 && b.level <= 5).forEach((b) => {
        const L = b.level; const a = L * 1.37 + (still ? 0 : now / (9000 - L * 1100)); const q = orbPt(a, L % 2 ? 1 : 0.78);
        if (q.z < 0 && Math.hypot(q.x - cx, q.y - cy) < R) return; const col = lc(L); ctx.globalAlpha = q.z < 0 ? 0.55 : 1;
        { const o = locs.find((m) => m.lv[L]) ?? locs[0]; const tp = o ? P(V(o.lat, o.lon), R, cx, cy) : null; // dashed line from the orbiting icon to where its issues are
          if (tp && tp.z > 0.05) { ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = 0.4; ctx.lineWidth = dpr; ctx.setLineDash([2 * dpr, 5 * dpr]); ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(tp.x, tp.y); ctx.stroke(); ctx.restore(); } }
        orb(ctx, LV_KIND[L]!, q.x, q.y, (2.4 + L * 0.5) * dpr * (q.z < 0 ? 0.8 : 1), col, now, a + 1.57);
        ctx.fillStyle = col; ctx.font = `700 ${12 * dpr}px JetBrains Mono, monospace`; const lt = `L${L} · ${compact(b.n)}`; const lw = ctx.measureText(lt).width, off = (11 + L * 1.6) * dpr;
        ctx.fillText(lt, q.x + off + lw > w - 4 * dpr ? q.x - off - lw : q.x + off, q.y + 4 * dpr); ctx.globalAlpha = 1; // flip to the left near the edge so it is never cut off
      });
      const devSite = new Map(s.devices.map((d) => [d.device_id, d])); const byId = new Map(s.sites.map((x) => [x.site_id, x]));
      const seen = new Set<string>();
      s.links.forEach((l, li) => { const a = devSite.get(l.a), b = devSite.get(l.b); if (!a?.site_id || !b?.site_id || a.site_id === b.site_id) return; const k = [a.site_id, b.site_id].sort().join("-"); if (seen.has(k)) return; seen.add(k);
        const sa = byId.get(a.site_id)!, sb = byId.get(b.site_id)!; const A = V(sa.latitude, sa.longitude), B = V(sb.latitude, sb.longitude); const om = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2]))); const down = a.status === "Offline" || b.status === "Offline";
        ctx.strokeStyle = down ? "#ff3b5c" : pc; ctx.globalAlpha = down ? 0.55 : 0.3; ctx.lineWidth = 1.4 * dpr; ctx.beginPath(); let on = false;
        const pt = (f: number) => { const k1 = Math.sin((1 - f) * om) / Math.sin(om || 1), k2 = Math.sin(f * om) / Math.sin(om || 1), lift = 1 + Math.sin(Math.PI * f) * 0.2; return P([(A[0] * k1 + B[0] * k2) * lift, (A[1] * k1 + B[1] * k2) * lift, (A[2] * k1 + B[2] * k2) * lift], R, cx, cy); };
        for (let i = 0; i <= 28; i++) { const q = pt(i / 28); if (q.z > -0.05) { on ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); on = true; } else on = false; } ctx.stroke(); ctx.globalAlpha = 1;
        if (!down) for (let n = 0; n < 2; n++) { const f = ((now / 2600 + li * 0.173 + n * 0.5) % 1); const q = pt(f); if (q.z > 0) { ctx.fillStyle = "#fff"; ctx.shadowColor = pc; ctx.shadowBlur = 8 * dpr; ctx.beginPath(); ctx.arc(q.x, q.y, 2.2 * dpr, 0, 7); ctx.fill(); ctx.shadowBlur = 0; } } });
      s.sites.forEach((x, i) => { const p = P(V(x.latitude, x.longitude), R, cx, cy); if (p.z <= 0) return; const hl = siteHealth(x, s.devices, s.events); const pulse = (Math.sin(now / 420 + i) + 1) / 2;
        ctx.strokeStyle = hl.color; ctx.globalAlpha = 0.55 - pulse * 0.35; ctx.lineWidth = dpr; ctx.beginPath(); ctx.arc(p.x, p.y, (7 + pulse * 10) * dpr, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
        orb(ctx, siteKind(hl), p.x, p.y, (x.is_hq ? 5.2 : 4) * dpr, hl.color, now);
        if (selRef.current === x.site_id) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 2 * dpr; ctx.strokeRect(p.x - 11 * dpr, p.y - 11 * dpr, 22 * dpr, 22 * dpr); }
        ctx.fillStyle = "#fff"; ctx.globalAlpha = 0.85; ctx.font = `${14 * dpr}px JetBrains Mono, monospace`; ctx.fillText(x.code, p.x + 10 * dpr, p.y - 8 * dpr); ctx.globalAlpha = 1; });
      { // issue markers and city names, same city set as the Home and Live Console globes
        const placed: number[][] = []; ctx.font = `${12 * dpr}px JetBrains Mono, monospace`; ctx.textBaseline = "alphabetic";
        const blocked = (x0: number, y0: number, x1: number, y1: number) => x0 < 4 * dpr || x1 > w - 4 * dpr || placed.some((b) => x0 < b[2]! && x1 > b[0]! && y0 < b[3]! && y1 > b[1]!);
        const label = (txt: string, px: number, py: number, col: string, bold: boolean, alpha: number) => { ctx.font = `${bold ? 700 : 400} ${12 * dpr}px JetBrains Mono, monospace`; const tw = ctx.measureText(txt).width, th = 16 * dpr;
          const spots: [number, number][] = [[9 * dpr, 0], [-9 * dpr - tw, 0], [9 * dpr, 17 * dpr], [-9 * dpr - tw, 17 * dpr], [9 * dpr, -17 * dpr], [-9 * dpr - tw, -17 * dpr]];
          const sp = spots.find(([dx, dy]) => !blocked(px + dx - 3 * dpr, py + dy - 12 * dpr, px + dx + tw + 3 * dpr, py + dy + 4 * dpr)); if (!sp) return false;
          const lx = px + sp[0], ly = py + sp[1]; placed.push([lx - 3 * dpr, ly - 12 * dpr, lx + tw + 3 * dpr, ly + 4 * dpr]); ctx.globalAlpha = alpha; ctx.fillStyle = "rgba(4,8,22,.7)"; ctx.fillRect(lx - 3 * dpr, ly - 12 * dpr, tw + 6 * dpr, th); ctx.fillStyle = col; ctx.fillText(txt, lx, ly); ctx.globalAlpha = 1; return true; };
        s.sites.forEach((x) => { const p = P(V(x.latitude, x.longitude), R, cx, cy); if (p.z > 0) placed.push([p.x + 6 * dpr, p.y - 24 * dpr, p.x + 14 * dpr + ctx.measureText(x.code).width, p.y - 4 * dpr]); });
        locs.forEach((o, i) => { const p = P(V(o.lat, o.lon), R, cx, cy); if (p.z <= 0.05) return; const col = lc(o.top); const pulse = (Math.sin(now / 380 + i) + 1) / 2;
          ctx.strokeStyle = col; ctx.globalAlpha = 0.6 - pulse * 0.4; ctx.lineWidth = 1.5 * dpr; ctx.beginPath(); ctx.arc(p.x, p.y, (9 + pulse * 12) * dpr, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
          orb(ctx, LV_KIND[o.top]!, p.x, p.y, 6.5 * dpr, col, now); placed.push([p.x - 9 * dpr, p.y - 9 * dpr, p.x + 9 * dpr, p.y + 9 * dpr]); label(`${o.name} · L${o.top}`, p.x, p.y, col, true, 1); });
        const homeHasIssue = locs.some((o) => o.home);
        NODES.map((n, i) => ({ n, i, p: P(V(n.lat, n.lon), R, cx, cy) })).filter((o) => o.p.z > 0.22).sort((a, b) => b.p.z - a.p.z).forEach(({ n, i, p }) => {
          if (s.sites.some((x) => Math.abs(x.latitude - n.lat) < 2 && Math.abs(x.longitude - n.lon) < 2)) return; if (i === 0 && homeHasIssue) return;
          const home = i === 0; const col = home ? "#3dffa0" : pc; const fade = Math.min(1, (p.z - 0.22) * 3);
          if (home) { const pulse = (Math.sin(now / 420) + 1) / 2; ctx.strokeStyle = col; ctx.globalAlpha = (0.5 - pulse * 0.3) * fade; ctx.lineWidth = dpr; ctx.beginPath(); ctx.arc(p.x, p.y, (7 + pulse * 9) * dpr, 0, 7); ctx.stroke(); }
          ctx.globalAlpha = 0.95 * fade; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y, (home ? 4.6 : 2.8) * dpr, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
          label(home ? "Home network" : n.name, p.x, p.y, home ? "#3dffa0" : "#fff", home, 0.9 * fade); });
        ctx.globalAlpha = 1;
      }
      grit(ctx, w, h, { grain: 0.06, scan: 0.08, vig: 0.5 });
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw); return () => { alive = false; cancelAnimationFrame(raf); window.removeEventListener("resize", rs); };
  }, []);
  const near = (e: React.MouseEvent) => { const c = cv.current!; const r = c.getBoundingClientRect(), dpr = devicePixelRatio; const mx = (e.clientX - r.left) * dpr, my = (e.clientY - r.top) * dpr; const R = Math.min(c.width, c.height) * 0.46; let best: Site | null = null, bd = 24 * dpr; const rot = st.current.rot, tilt = 0.4;
    live.current.sites.forEach((s) => { const p = s.latitude * Math.PI / 180, l = s.longitude * Math.PI / 180; const v = [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)]; const x = v[0]! * Math.cos(rot) - v[2]! * Math.sin(rot), z0 = v[0]! * Math.sin(rot) + v[2]! * Math.cos(rot); const y = v[1]! * Math.cos(tilt) - z0 * Math.sin(tilt), z = v[1]! * Math.sin(tilt) + z0 * Math.cos(tilt); if (z <= 0) return; const d = Math.hypot(c.width / 2 + x * R - mx, c.height / 2 - y * R - my); if (d < bd) { bd = d; best = s; } }); return best as Site | null; };
  return (
    <div className="sglobe"><canvas ref={cv}
      onMouseDown={(e) => { st.current.drag = true; st.current.lx = e.clientX; st.current.moved = 0; }}
      onMouseUp={(e) => { st.current.drag = false; if (st.current.moved < 4) { const s = near(e); onSite(s ? (s.site_id === selRef.current ? null : s.site_id) : null); } }}
      onMouseLeave={() => { st.current.drag = false; setTip(null); }}
      onMouseMove={(e) => { if (st.current.drag) { st.current.moved += Math.abs(e.clientX - st.current.lx); st.current.rot += (e.clientX - st.current.lx) * 0.006; st.current.lx = e.clientX; return; } const s = near(e); const r = e.currentTarget.getBoundingClientRect(); setTip(s ? { x: e.clientX - r.left, y: e.clientY - r.top, t: `${s.name} · ${s.country}` } : null); }} />
      {tip && <div className="pf-tip" style={{ left: tip.x + 12, top: tip.y + 12 }}>{tip.t}</div>}
    </div>
  );
}

/* ---------- topology ---------- */
function Topology({ snap, site, onSite, onDev }: { snap: Snap; site: number | null; onSite: (id: number | null) => void; onDev: (d: Dev) => void }) {
  const W = 960; const devs = snap.devices;
  const openBy = useMemo(() => { const m = new Map<number, number>(); snap.events.filter((e) => e.status === "open" && e.device_id).forEach((e) => m.set(e.device_id!, Math.max(m.get(e.device_id!) ?? 0, e.level))); return m; }, [snap.events]);
  if (site === null && snap.sites.length > 0) { // backbone view
    const H = 460, cx = W / 2, cy = H / 2; const pos = new Map<number, { x: number; y: number }>(); snap.sites.forEach((s, i) => { const a = (i / snap.sites.length) * Math.PI * 2 - Math.PI / 2; pos.set(s.site_id, { x: cx + Math.cos(a) * 340, y: cy + Math.sin(a) * 175 }); });
    const dm = new Map(devs.map((d) => [d.device_id, d])); const drawn = new Set<string>();
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="topo"><TopoBack W={W} H={H} />
        {snap.links.map((l) => { const a = dm.get(l.a), b = dm.get(l.b); if (!a?.site_id || !b?.site_id || a.site_id === b.site_id) return null; const k = [a.site_id, b.site_id].sort().join("-"); if (drawn.has(k)) return null; drawn.add(k); const p = pos.get(a.site_id)!, q = pos.get(b.site_id)!; const down = a.status === "Offline" || b.status === "Offline";
          return <g key={l.link_id}><line x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={"tl" + (down ? " down" : "")} /><text x={(p.x + q.x) / 2} y={(p.y + q.y) / 2 - 4} className="tt">{l.label}</text></g>; })}
        {snap.sites.map((s) => { const p = pos.get(s.site_id)!; const h = siteHealth(s, devs, snap.events); const n = devs.filter((d) => d.site_id === s.site_id).length;
          return <g key={s.site_id} className="tn" transform={`translate(${p.x},${p.y})`} onClick={() => onSite(s.site_id)}><circle r="26" fill="rgba(3,7,22,.9)" stroke={h.color} strokeWidth="2" /><circle r="34" fill="none" stroke={h.color} strokeOpacity=".3" className="ring" /><circle r="42" fill="none" stroke={h.color} strokeOpacity=".55" strokeDasharray="2 9" className="spin" /><text y="4" className="tc">{s.code}</text><text y="48" className="tl2">{s.city}</text><text y="62" className="tt">{n} devices{h.off ? ` · ${h.off} down` : ""}</text></g>; })}
      </svg>
    );
  }
  const sd = site === null ? devs : devs.filter((d) => d.site_id === site); const tier = (d: Dev) => d.hardware_type === "Router" ? 0 : d.hardware_type === "Firewall" ? 1 : d.hardware_type === "Switch" ? (/core/i.test(d.role ?? "") ? 2 : 3) : 4;
  const rows: Dev[][] = [[], [], [], [], []]; sd.forEach((d) => rows[tier(d)]!.push(d)); const pos = new Map<number, { x: number; y: number }>();
  const lines: { ti: number; ds: Dev[]; first: boolean }[] = []; rows.forEach((r, ti) => { for (let i = 0; i < r.length; i += 6) lines.push({ ti, ds: r.slice(i, i + 6), first: i === 0 }); });
  const H = Math.max(200, 40 + lines.length * 86);
  lines.forEach((l, li) => l.ds.forEach((d, i) => pos.set(d.device_id, { x: 210 + ((i + 0.5) / 6) * (W - 230), y: 50 + li * 86 })));
  const ids = new Set(sd.map((d) => d.device_id)); const dm = new Map(devs.map((d) => [d.device_id, d]));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="topo"><TopoBack W={W} H={H} />
      {snap.links.filter((l) => ids.has(l.a) && ids.has(l.b)).map((l) => { const p = pos.get(l.a)!, q = pos.get(l.b)!; const down = dm.get(l.a)!.status === "Offline" || dm.get(l.b)!.status === "Offline"; return <line key={l.link_id} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={"tl" + (down ? " down" : "")} />; })}
      {sd.map((d) => { const p = pos.get(d.device_id)!; const col = ST[d.status] ?? ST.Unknown!; const lvl = openBy.get(d.device_id) ?? 0; const icon = d.hardware_type === "Router" ? "◈" : d.hardware_type === "Firewall" ? "▣" : d.hardware_type === "Switch" ? "☰" : d.hardware_type === "Server" ? "▤" : "◉";
        return <g key={d.device_id} className="tn" transform={`translate(${p.x},${p.y})`} onClick={() => onDev(d)}><rect x="-26" y="-20" width="52" height="40" rx="6" fill="rgba(3,7,22,.92)" stroke={col} strokeWidth="2" className={d.status === "Offline" ? "blink" : ""} /><path d="M-29,-13 v-10 h10 M29,-13 v-10 h-10 M-29,13 v10 h10 M29,13 v10 h-10" stroke={col} strokeWidth="2" fill="none" opacity=".75" /><text y="6" className="ti" fill={col}>{icon}</text><text y="38" className="tl2"><title>{d.hostname}</title>{(() => { const n = d.hostname.replace(/^(nexus-)?(test-)?/i, "").replace(/^[a-z]+-(?=\d)/i, "") || d.hostname; return n.length > 13 ? n.slice(0, 12) + "…" : n; })()}</text>{lvl > 0 && <g transform="translate(26,-20) scale(1.1)"><title>{`Level ${lvl} threat`}</title><Shape k={LV_KIND[lvl]!} c={lc(lvl)} /></g>}</g>; })}
      {lines.map((l, li) => l.first ? <text key={li} x="8" y={54 + li * 86} className="tt side">{["WAN", "FIREWALL", "CORE", "ACCESS", "SERVERS"][l.ti]}</text> : null)}
    </svg>
  );
}

/* ---------- main page ---------- */
/* Phones show Admin tables as stacked cards; this copies each column heading onto its cells so the card can label every value. */
function labelAdminTables(root: HTMLDivElement | null) {
  if (!root) return;
  const run = () => root.querySelectorAll("table").forEach((t) => {
    const heads = Array.from(t.querySelectorAll("thead th")).map((h) => (h.textContent || "").trim());
    t.querySelectorAll("tbody tr").forEach((tr) => Array.from(tr.children).forEach((td, i) => { const l = heads[i] || ""; if (td.getAttribute("data-label") !== l) td.setAttribute("data-label", l); }));
  });
  run();
  const mo = new MutationObserver(run);
  mo.observe(root, { childList: true, subtree: true });
}

type Tab = "overview" | "traffic" | "security" | "topology" | "threats" | "tickets" | "queues" | "inventory" | "admin";
const TABS: [Tab, string, string][] = [["overview", "Overview", "◉"], ["traffic", "Traffic", "≋"], ["security", "Security", "⛨"], ["topology", "Topology", "⌬"], ["threats", "Threats", "⚠"], ["tickets", "Tickets", "✎"], ["queues", "Queues", "⇉"], ["inventory", "Inventory", "▤"], ["admin", "Admin", "⚙"]];

export default function NocCenter() {
  const { snap, offline, act, msg, setMsg, hist } = useNoc(); useTick();
  const [tab, setTab] = useState<Tab>("overview"); const [site, setSite] = useState<number | null>(null);
  const [lvFilter, setLvFilter] = useState<number | null>(null); const [evStatus, setEvStatus] = useState("unresolved");
  const [evQ, setEvQ] = useState(""), [evCat, setEvCat] = useState("all"), [evSite, setEvSite] = useState("all"), [evSort, setEvSort] = useState("newest"), [evDesc, setEvDesc] = useState(true), [evLimit, setEvLimit] = useState(40);
  const evList = useServerList<Ev, { levels: { level: number; n: number }[]; categories: { category: string; n: number }[] }>("events", { q: evQ, status: evStatus, category: evCat, site: site !== null ? String(site) : evSite, level: lvFilter ?? 0, sort: evSort, dir: evDesc ? "desc" : "asc", limit: evLimit }, { refresh: snap?.now, enabled: tab === "threats" });
  const [invSort, setInvSort] = useState("status"), [invDesc, setInvDesc] = useState(false), [invSite, setInvSite] = useState("all"), [invLimit, setInvLimit] = useState(80);
  const [dev, setDev] = useState<Dev | null>(null); const [ticket, setTicket] = useState<number | null>(null); const [q, setQ] = useState(""); const [typeF, setTypeF] = useState("all"); const [statF, setStatF] = useState("all");
  const [now, setNow] = useState(new Date()); useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  // Voice and typed commands from NEXUS AI ("open the queues tab", "show critical events", "what is the threat level?")
  const snapRef = useRef(snap); snapRef.current = snap;
  useEffect(() => {
    const on = (e: Event) => {
      const { cmd, reply } = (e as CustomEvent<{ cmd: NocCmd; reply: NocReply }>).detail;
      const s = snapRef.current;
      if (!s) { reply("The Network Operations data is not loaded yet."); return; }
      const lvName = (n: number) => LEVELS.find((l) => l.n === n)?.name ?? String(n);
      const clip = (t: string, n = 90) => (t.length > n ? t.slice(0, n - 1) + "…" : t);
      if (cmd.kind === "tab") {
        setTab(cmd.tab);
        const label = TABS.find((x) => x[0] === cmd.tab)?.[1] ?? cmd.tab;
        reply(`Opening the ${label} tab.` + (["tickets", "queues", "security"].includes(cmd.tab) && s.tickets === null ? " That tab needs a SuperAdmin or SecurityAnalyst sign-in to show data." : ""));
        return;
      }
      if (cmd.kind === "events") {
        setTab("threats"); setEvLimit(40);
        if (cmd.clear) { setEvQ(""); setEvCat("all"); setEvSite("all"); setEvStatus("unresolved"); setLvFilter(null); setSite(null); reply("Filters cleared. Showing unresolved events."); return; }
        const bits: string[] = [];
        if (cmd.level !== undefined) { setLvFilter(cmd.level); bits.push(cmd.level ? `level ${cmd.level}, ${lvName(cmd.level)}` : "all levels"); }
        if (cmd.status) { setEvStatus(cmd.status); bits.push(cmd.status === "all" ? "all statuses" : cmd.status); }
        if (cmd.q !== undefined) { setEvQ(cmd.q); bits.push(`matching ${cmd.q}`); }
        reply(`Showing events: ${bits.join(", ") || "unresolved"}. Say clear filters to reset.`);
        return;
      }
      const open = s.events.filter((x) => x.status === "open");
      const active = s.tickets?.filter((t) => ["new", "triaged", "in_progress"].includes(t.status)) ?? [];
      const over = active.filter((t) => t.sla_due && Date.parse(t.sla_due) < Date.now()).length;
      const on_ = s.devices.filter((d) => d.status === "Online").length, off_ = s.devices.filter((d) => d.status === "Offline");
      const queued = s.queue_stats?.find((x) => x.status === "queued")?.n ?? 0, failed = s.queue_stats?.find((x) => x.status === "failed")?.n ?? 0;
      if (cmd.what === "level") { reply(`The overall threat level is ${s.top_level} of 5, ${lvName(s.top_level)}. ${LEVELS.find((l) => l.n === s.top_level)?.hint ?? ""}.`); return; }
      if (cmd.what === "alerts") {
        const top = [...open].sort((a, b) => b.level - a.level || Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, cmd.n ?? 3);
        reply(top.length ? `Top ${top.length} open alert${top.length > 1 ? "s" : ""} among the latest events. ` + top.map((x, i) => `${i + 1}. Level ${x.level}, ${x.category.replace(/-/g, " ")}: ${clip(x.message)}.`).join(" ") : "There are no open alerts in the latest events.");
        return;
      }
      if (cmd.what === "tickets") { reply(s.tickets === null ? "Sign in with a SuperAdmin or SecurityAnalyst account to see tickets." : `${active.length} active ticket${active.length === 1 ? "" : "s"}, ${over} overdue.`); return; }
      if (cmd.what === "devices") { reply(`${on_} of ${s.devices.length} devices are online.` + (off_.length ? ` Offline: ${off_.slice(0, 3).map((d) => d.hostname).join(", ")}${off_.length > 3 ? ` and ${off_.length - 3} more` : ""}.` : " None are offline.")); return; }
      if (cmd.what === "queues") { reply(s.queue_stats === null ? "Sign in with a SuperAdmin or SecurityAnalyst account to see the queues." : `${queued} job${queued === 1 ? "" : "s"} queued, ${failed} failed, ${s.error_stats?.unresolved ?? 0} unresolved in the error queue.`); return; }
      reply(`Threat level ${s.top_level} of 5, ${lvName(s.top_level)}. ${open.length} open event${open.length === 1 ? "" : "s"}, ${on_} of ${s.devices.length} devices online` + (s.tickets === null ? "." : `, ${active.length} active tickets with ${over} overdue.`));
    };
    window.addEventListener(NOC_EVENT, on);
    return () => window.removeEventListener(NOC_EVENT, on);
  }, []);
  if (!snap) return offline ? (
    <div className="noc"><section className="noc-card noc-offline">
      <h2>Network Operations is offline</h2>
      <p>The page could not reach its backend or database ({offline}). This screen shows live data only, so nothing is displayed until the backend is up.</p>
      <p>In PowerShell, from the project folder:</p>
      <pre>{"net start MySQL80\nnpm run up"}</pre>
      <p>This one command starts the API, the web page and the sensor that measures your real network.</p>
      <p>Database tables are created by <code>database/01–04_*.sql</code>. This page retries every few seconds.</p>
    </section></div>
  ) : <div className="noc"><div className="noc-boot">Connecting to the NOC…</div></div>;
  const demo = false; const canWrite = snap.user !== null;
  const devs = snap.devices.filter((d) => site === null || d.site_id === site); const evs = snap.events.filter((e) => (site === null || e.site_id === site));
  const online = devs.filter((d) => d.status === "Online").length, off = devs.filter((d) => d.status === "Offline").length;
  const openEv = evs.filter((e) => e.status === "open"); const tickets = snap.tickets; const activeT = tickets?.filter((t) => ["new", "triaged", "in_progress"].includes(t.status)) ?? [];
  const breached = activeT.filter((t) => t.sla_due && Date.parse(t.sla_due) < Date.now()).length; const qs = (s: string) => snap.queue_stats?.find((x) => x.status === s)?.n ?? 0;
  const byName = new Map(snap.devices.map((d) => [d.device_id, d])); const siteName = (id: number | null) => snap.sites.find((s) => s.site_id === id)?.code ?? "—";
  const sel = ticket !== null ? tickets?.find((t) => t.ticket_id === ticket) ?? null : null;
  const lock = (el: ReactNode) => (canWrite ? el : <span className="noc-lock" title="Sign in (top right) to use this control">🔒</span>);
  const guard = (p: ReactNode) => (tickets === null ? <div className="noc-card noc-empty">🔒 Sign in with a SuperAdmin or SecurityAnalyst account (top right) to view {p}.</div> : null);
  const sla = (t: Tk) => { if (!t.sla_due || t.status === "resolved" || t.status === "closed") return null; const s = (Date.parse(t.sla_due) - Date.now()) / 1000; const a = Math.abs(s); const txt = a > 3600 ? `${Math.floor(a / 3600)}h ${Math.floor((a % 3600) / 60)}m` : `${Math.floor(a / 60)}m ${Math.floor(a % 60)}s`; return <span className={"sla" + (s < 0 ? " over" : s < 600 ? " soon" : "")}>{s < 0 ? "OVERDUE " : "SLA "}{txt}</span>; };

  return (
    <div className="noc">
      <header className="noc-head"><span className="noc-radar" aria-hidden="true" />
        <div className="noc-brand"><span className="noc-logo">⬡</span><div><b>NEXUS NETWORK OPERATIONS CENTER</b><small>{snap.sites.length} sites · {snap.devices.length} devices · {site === null ? "global view" : snap.sites.find((s) => s.site_id === site)?.name}</small></div></div>
        <div className={"noc-mode " + (demo ? "demo" : "live")}><i />LIVE · MySQL</div>
        <div className="noc-clock">{now.toUTCString().slice(17, 25)} UTC</div>
        <Gauge level={snap.top_level} />
      </header>
      {msg && <div className="noc-msg" onClick={() => setMsg("")}>{msg} <em>(click to dismiss)</em></div>}
      <div className="noc-body">
        <nav className="noc-rail">{TABS.map(([id, name, ic]) => <button key={id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}><span>{ic}</span>{name}{id === "threats" && openEv.length > 0 && <em>{openEv.length}</em>}{id === "tickets" && activeT.length > 0 && <em>{activeT.length}</em>}{id === "queues" && (snap.error_stats?.unresolved ?? 0) > 0 && <em className="bad">{snap.error_stats!.unresolved}</em>}</button>)}
          <div className="noc-sites"><small>SITE FILTER</small><button className={site === null ? "on" : ""} onClick={() => setSite(null)}>All sites</button>{snap.sites.map((s) => { const h = siteHealth(s, snap.devices, snap.events); return <button key={s.site_id} className={site === s.site_id ? "on" : ""} onClick={() => setSite(s.site_id === site ? null : s.site_id)}><i style={{ background: h.color }} />{s.code}</button>; })}</div></nav>
        <main className="noc-main" key={tab}>
          {tab === "overview" && <>
            <div className="noc-kpis">
              <div className="nk"><span>DEVICES ONLINE</span><b>{online}<em>/{devs.length}</em></b><small className={off ? "bad" : ""}>{off} offline</small></div>
              <div className="nk"><span>OPEN THREATS</span><b style={{ color: openEv.length ? lc(Math.max(...openEv.map((e) => e.level))) : "#3dffa0" }}>{openEv.length}</b><small>{openEv.filter((e) => e.level >= 4).length} high or critical</small></div>
              <div className="nk"><span>ACTIVE TICKETS</span><b>{tickets ? activeT.length : "—"}</b><small className={breached ? "bad" : ""}>{tickets ? `${breached} past SLA` : "sign in"}</small></div>
              <div className="nk"><span>QUEUE DEPTH</span><b>{snap.queue_stats ? qs("queued") + qs("processing") : "—"}</b><small>{snap.queue_stats ? `${qs("processing")} processing` : "sign in"}</small></div>
              <div className="nk"><span>ERROR QUEUE</span><b className={(snap.error_stats?.unresolved ?? 0) ? "bad" : ""}>{snap.error_stats ? snap.error_stats.unresolved : "—"}</b><small>unresolved</small></div>
              <div className="nk"><span>TRAFFIC (SAMPLED)</span><b>{bps(devs.reduce((a, d) => a + (d.bandwidth_in_bps ?? 0), 0))}</b><small>inbound, all devices</small></div>
            </div>
            <div className="noc-grid2">
              <section className="noc-card"><h2>Global network</h2><SiteGlobe snap={snap} site={site} onSite={setSite} /><div className="noc-hint">{snap.sites.length ? "DRAG TO ROTATE · CLICK A SITE TO FILTER EVERYTHING · RED = OUTAGE OR LEVEL 5" : `ORBITING ICONS = OPEN ISSUES BY LEVEL · DASHED LINES POINT TO WHERE THEY ARE · NO SITES ADDED YET, SO ISSUES SHOW AT THE HOME NETWORK · ${snap.devices.length} DEVICES UNDER TOPOLOGY`}</div><LevelKey /></section>
              <section className="noc-card"><h2>Threat levels <small>unresolved</small></h2>
                <div className="lvbars">{LEVELS.slice().reverse().map((l) => { const n = snap.by_level.find((b) => b.level === l.n)?.n ?? 0; const max = Math.max(1, ...snap.by_level.map((b) => b.n)); return <button key={l.n} onClick={() => { setLvFilter(l.n); setTab("threats"); }} style={{ ["--c" as string]: l.color }}><b><LvIcon n={l.n} s={22} /></b><span>L{l.n} {l.name}</span><i><u style={{ width: (n / max) * 100 + "%" }} /></i><em>{n}</em></button>; })}</div>
                <h2 style={{ marginTop: 14 }}>Live events</h2>
                <div className="evfeed">{evs.slice(0, 7).map((e) => <div key={e.event_id} className="evrow" style={{ ["--c" as string]: lc(e.level) }}><b title={`Level ${e.level}`}><LvIcon n={e.level} s={18} /></b><span>{e.message}</span><em>{siteName(e.site_id)} · {ago(e.created_at)}</em></div>)}{!evs.length && <div className="noc-empty">No events.</div>}</div></section>
            </div>
          </>}

          {tab === "traffic" && <TrafficView />}
          {tab === "security" && (guard("security controls") ?? <SecurityView canWrite={canWrite} />)}
          {tab === "topology" && <section className="noc-card"><h2>{site === null ? (snap.sites.length ? "Global backbone" : "Device topology") : snap.sites.find((s) => s.site_id === site)?.name + " — site topology"} {site !== null && <button className="nbtn ghost" onClick={() => setSite(null)}>← Backbone</button>}</h2>
            <Topology snap={snap} site={site} onSite={setSite} onDev={setDev} /><div className="noc-hint">{site === null ? (snap.sites.length ? "CLICK A SITE TO DRILL IN · LINE LABELS ARE LINK CAPACITY" : "NO SITES REGISTERED YET · EVERY DISCOVERED DEVICE IS SHOWN BY ROLE · CLICK A DEVICE FOR DETAILS") : "CLICK A DEVICE FOR DETAILS · BADGE = HIGHEST OPEN THREAT LEVEL · RED BLINK = OFFLINE"}</div></section>}

          {tab === "threats" && <>
            <div className="lvtiles">{LEVELS.map((l) => { const n = (site !== null && evList.facets ? evList.facets.levels : snap.by_level).find((b) => b.level === l.n)?.n ?? 0; return <button key={l.n} className={lvFilter === l.n ? "on" : ""} style={{ ["--c" as string]: l.color }} onClick={() => setLvFilter(lvFilter === l.n ? null : l.n)}><LvIcon n={l.n} s={24} /><b>{l.n}</b><span>{l.name}</span><small>{l.hint}</small><em>{n}</em></button>; })}</div>
            <section className="noc-card"><div className="noc-row"><h2>Event stream</h2></div>
              {(() => {
                const list = evList.rows; const cats = evList.facets?.categories ?? []; const noSite = true;
                const active = evQ !== "" || evCat !== "all" || evSite !== "all" || evStatus !== "unresolved" || lvFilter !== null;
                return <>
                  <FilterBar q={evQ} setQ={(v) => { setEvQ(v); setEvLimit(40); }} placeholder="Search message, category, site, #ticket, L2…" noun="events" shown={list.length} total={evList.total} all={evList.all} active={active}
                    onClear={() => { setEvQ(""); setEvCat("all"); setEvSite("all"); setEvStatus("unresolved"); setLvFilter(null); setEvLimit(40); }}
                    selects={[{ label: "Status", value: evStatus, set: (v) => { setEvStatus(v); setEvLimit(40); }, options: [["unresolved", "Unresolved (open + acknowledged)"], ["open", "Open only"], ["acknowledged", "Acknowledged"], ["resolved", "Resolved"], ["all", "All statuses"]] },
                      { label: "Category", value: evCat, set: (v) => { setEvCat(v); setEvLimit(40); }, options: [["all", "All categories"], ...cats.map((c): [string, string] => [c.category, `${c.category} (${c.n})`])] },
                      { label: "Site", value: site !== null ? String(site) : evSite, set: (v) => { setSite(null); setEvSite(v); setEvLimit(40); }, options: [["all", "All sites"], ...snap.sites.map((x): [string, string] => [String(x.site_id), x.code]), ...(noSite ? [["0", "No site"] as [string, string]] : [])] }]}
                    sorts={[["newest", "Time"], ["level", "Threat level"], ["category", "Category"], ["site", "Site"], ["status", "Status"]]} sort={evSort} setSort={(v) => { setEvSort(v); setEvLimit(40); }} desc={evDesc} setDesc={setEvDesc} />
                  {evList.err && <div className="noc-msg">{evList.err}</div>}
                  <div className="ntable"><div className="nth ev"><span>LEVEL</span><span>SITE</span><span>CATEGORY</span><span>MESSAGE</span><span>AGE</span><span>ACTIONS</span></div>
                    {list.map((e) => <div key={e.event_id} className="ntr ev"><span><Lvl n={e.level} /></span><span>{siteName(e.site_id)}</span><span>{e.category}</span><span title={e.message}>{e.message}</span><span>{ago(e.created_at)}</span>
                  <span className="acts">{e.ticket_id ? <em className="tag">ticket #{e.ticket_id}</em> : lock(<button onClick={() => act((a) => a.createTicket(`[${ln(e.level)}] ${e.category}: ${e.message}`.slice(0, 160), e.message, e.level, e.device_id))}>Ticket</button>)}{e.status === "open" && lock(<button onClick={() => act((a) => a.setEvent(e.event_id, "acknowledged"))}>Ack</button>)}{e.status !== "resolved" && lock(<button onClick={() => act((a) => a.setEvent(e.event_id, "resolved"))}>Resolve</button>)}{e.status !== "open" && <em className="tag">{e.status}</em>}</span></div>)}
                    {list.length === 0 && <div className="noc-empty">{evList.loading ? "Loading events…" : "No events match these filters."}</div>}</div>
                  {evList.total > list.length && <button type="button" className="nbtn ghost nf-more" onClick={() => setEvLimit(evLimit + 40)}>Show more ({evList.total - list.length} left)</button>}
                </>;
              })()}
            </section>
            <RaiseForm snap={snap} canWrite={canWrite} act={act} />
          </>}

          {tab === "tickets" && (guard("the ticket queue") ?? <TicketsView snap={snap} tickets={tickets!} canWrite={canWrite} act={act} site={site} byName={byName} selId={ticket} onOpen={setTicket} sla={sla} />)}

          {tab === "queues" && (guard("the job and error queues") ?? <QueuesView snap={snap} canWrite={canWrite} act={act} />)}

          {tab === "inventory" && <section className="noc-card"><div className="noc-row"><h2>Device inventory <small>{devs.length}</small></h2></div>
            {(() => {
              const keyOf: Record<string, (d: Dev) => number | string> = { status: (d) => d.status, hostname: (d) => d.hostname, ip: (d) => ipKey(d.ip_address), type: (d) => d.hardware_type, site: (d) => siteName(d.site_id), cpu: (d) => d.cpu_percent ?? -1, mem: (d) => d.memory_percent ?? -1, latency: (d) => d.latency_ms == null ? -1 : Number(d.latency_ms) };
              const list = devs.filter((d) => (typeF === "all" || d.hardware_type === typeF) && (statF === "all" || d.status === statF) && (invSite === "all" || String(d.site_id ?? 0) === invSite) && has(`${d.hostname} ${d.ip_address} ${d.role ?? ""} ${d.vendor ?? ""} ${d.hardware_type} ${d.status} ${siteName(d.site_id)}`, q)).sort(byKey(keyOf[invSort]!, invDesc));
              const active = q !== "" || typeF !== "all" || statF !== "all" || invSite !== "all";
              return <>
                <FilterBar q={q} setQ={(v) => { setQ(v); setInvLimit(80); }} placeholder="Search hostname, IP, role, vendor…" noun="devices" shown={Math.min(list.length, invLimit)} total={list.length} all={devs.length} active={active} onClear={() => { setQ(""); setTypeF("all"); setStatF("all"); setInvSite("all"); setInvLimit(80); }}
                  selects={[{ label: "Type", value: typeF, set: setTypeF, options: [["all", "All types"], ...["Router", "Firewall", "Switch", "Server", "Access Point", "Workstation", "Other"].map((t): [string, string] => [t, t])] },
                    { label: "Status", value: statF, set: setStatF, options: [["all", "All status"], ...["Online", "Offline", "Maintenance", "Unknown"].map((t): [string, string] => [t, t])] },
                    ...(snap.sites.length ? [{ label: "Site", value: invSite, set: setInvSite, options: [["all", "All sites"], ...snap.sites.map((x): [string, string] => [String(x.site_id), x.code])] as [string, string][] }] : [])]}
                  sorts={[["status", "Status"], ["hostname", "Hostname"], ["ip", "IP address"], ["type", "Type"], ["site", "Site"], ["cpu", "CPU"], ["mem", "Memory"], ["latency", "Latency"]]} sort={invSort} setSort={setInvSort} desc={invDesc} setDesc={setInvDesc} />
                <div className="ntable"><div className="nth inv"><span>STATUS</span><span>HOSTNAME</span><span>IP</span><span>TYPE</span><span>SITE</span><span>CPU</span><span>MEM</span><span>LATENCY</span><span>PORTS</span></div>
                  {list.slice(0, invLimit).map((d) => <div key={d.device_id} className="ntr inv click" onClick={() => setDev(d)}><span style={{ color: ST[d.status] }}>● {d.status}</span><span>{d.hostname}</span><span>{d.ip_address}</span><span>{d.hardware_type}</span><span>{siteName(d.site_id)}</span><span><Bar v={d.cpu_percent} /></span><span><Bar v={d.memory_percent} /></span><span>{d.latency_ms == null ? "—" : Number(d.latency_ms).toFixed(1) + " ms"}</span><span>{d.ports_total ? `${d.ports_used}/${d.ports_total}` : "—"}</span></div>)}
                  {list.length === 0 && <div className="noc-empty">No devices match these filters.</div>}</div>
                {list.length > invLimit && <button type="button" className="nbtn ghost nf-more" onClick={() => setInvLimit(invLimit + 80)}>Show more ({list.length - invLimit} left)</button>}
              </>;
            })()}</section>}

          {tab === "admin" && <div className="noc-admin" ref={labelAdminTables}><AdminConsole /></div>}
        </main>
      </div>

      {dev && <aside className="drawer"><button className="x" onClick={() => setDev(null)}>✕</button>{(() => { const d = snap.devices.find((x) => x.device_id === dev.device_id) ?? dev; const de = snap.events.filter((e) => e.device_id === d.device_id).slice(0, 5); return <>
        <h2>{d.hostname}</h2><div className="dst" style={{ color: ST[d.status] }}>● {d.status}</div>
        <div className="pf-kv"><span>IP</span><b>{d.ip_address}</b><span>Type</span><b>{d.hardware_type}</b><span>Role</span><b>{d.role || "—"}</b><span>Site</span><b>{siteName(d.site_id)} · rack {d.rack || "—"}</b><span>OS</span><b>{d.os_version || "—"}</b><span>Criticality</span><b>{d.criticality ?? "—"}/5</b><span>Ports</span><b>{d.ports_total ? `${d.ports_used}/${d.ports_total} used` : "—"}</b><span>Traffic</span><b>{bps(d.bandwidth_in_bps)} in · {bps(d.bandwidth_out_bps)} out</b><span>Source</span><b>{d.source}</b></div>
        <h3>CPU history</h3><Spark v={hist.get(d.device_id) ?? []} /><h3>Recent events</h3>{de.length ? de.map((e) => <div key={e.event_id} className="evrow" style={{ ["--c" as string]: lc(e.level) }}><b title={`Level ${e.level}`}><LvIcon n={e.level} s={18} /></b><span>{e.message}</span><em>{ago(e.created_at)}</em></div>) : <div className="noc-empty">None.</div>}
        <div className="noc-row" style={{ marginTop: 14 }}>{lock(<button className="nbtn" onClick={() => act((a) => a.enqueue("device.probe", 3, { device_id: d.device_id }))}>Queue probe</button>)}{lock(<button className="nbtn ghost" onClick={() => act((a) => a.createTicket(`Investigate ${d.hostname}`, `Manual ticket for ${d.hostname} (${d.ip_address}).`, Math.max(2, d.criticality ? d.criticality - 1 : 2), d.device_id))}>Open ticket</button>)}</div></>; })()}</aside>}
      {sel && <TicketDrawer t={sel} snap={snap} canWrite={canWrite} act={act} close={() => setTicket(null)} />}
    </div>
  );
}
const Bar = ({ v }: { v: number | null }) => <span className="mbar"><i style={{ width: (v ?? 0) + "%", background: (v ?? 0) > 85 ? "#ff3b5c" : (v ?? 0) > 65 ? "#ffd24a" : "var(--primary)" }} /><em>{v == null ? "—" : Math.round(v) + "%"}</em></span>;

function RaiseForm({ snap, canWrite, act }: { snap: Snap; canWrite: boolean; act: (f: (a: NocApi) => Promise<unknown>) => Promise<void> }) {
  const [lv, setLv] = useState(3); const [cat, setCat] = useState("security"); const [m, setM] = useState(""); const [d, setD] = useState("");
  return <section className="noc-card"><h2>Raise an event</h2><div className="noc-row">
    <select className="nsel" value={lv} onChange={(e) => setLv(+e.target.value)}>{LEVELS.map((l) => <option key={l.n} value={l.n}>Level {l.n} — {l.name}</option>)}</select>
    <select className="nsel" value={cat} onChange={(e) => setCat(e.target.value)}>{["security", "availability", "performance", "config", "info"].map((c) => <option key={c}>{c}</option>)}</select>
    <select className="nsel" value={d} onChange={(e) => setD(e.target.value)}><option value="">No device</option>{snap.devices.slice(0, 200).map((x) => <option key={x.device_id} value={x.device_id}>{x.hostname}</option>)}</select>
    <input className="pf-in" style={{ flex: 1, minWidth: 220 }} placeholder="Describe what happened…" maxLength={300} value={m} onChange={(e) => setM(e.target.value)} />
    <button className="nbtn" disabled={!canWrite || !m.trim()} title={canWrite ? "" : "Sign in first"} onClick={async () => { await act((a) => a.raise(lv, cat, m.trim(), d ? Number(d) : null)); setM(""); }}>Raise</button></div>
    <div className="noc-hint">LEVEL 3 AND ABOVE OPENS A TICKET AUTOMATICALLY THROUGH THE QUEUE · LEVEL 5 ALSO PAGES ON-CALL</div></section>;
}
function TicketDrawer({ t, snap, canWrite, act, close }: { t: Tk; snap: Snap; canWrite: boolean; act: (f: (a: NocApi) => Promise<unknown>) => Promise<void>; close: () => void }) {
  const [acts, setActs] = useState<Act[]>([]); const [c, setC] = useState(""); const apiAct = useRef(act); apiAct.current = act;
  useEffect(() => { let on = true; const load = () => apiAct.current(async (a) => { const r = await a.activity(t.ticket_id); if (on) setActs(r); }); load(); const i = setInterval(load, 3000); return () => { on = false; clearInterval(i); }; }, [t.ticket_id]);
  const d = snap.devices.find((x) => x.device_id === t.device_id); const next = NEXT[t.status]; const me = snap.user?.name ?? null;
  return <aside className="drawer"><button className="x" onClick={close}>✕</button><h2>Ticket #{t.ticket_id}</h2><Lvl n={t.level} /><p className="dsub">{t.subject}</p>
    <div className="pf-kv"><span>Status</span><b>{TS_LABEL[t.status]}</b><span>Assignee</span><b>{t.assignee ?? "unassigned"}</b><span>Device</span><b>{d?.hostname ?? "—"}</b><span>Opened</span><b>{ago(t.created_at)} ago</b><span>SLA</span><b>{t.sla_due ? new Date(t.sla_due).toLocaleString() : "none"}{t.escalated ? ` · escalated ${t.escalated}×` : ""}</b></div>
    <div className="noc-row">{next && <button className="nbtn" disabled={!canWrite} onClick={() => act((a) => a.patchTicket(t.ticket_id, { status: next }))}>Move to {TS_LABEL[next]} →</button>}
      {me && t.assignee !== me && <button className="nbtn ghost" disabled={!canWrite} onClick={() => act((a) => a.patchTicket(t.ticket_id, { assignee: me }))}>Assign to me</button>}
      {t.level < 5 && <button className="nbtn ghost" disabled={!canWrite} onClick={() => act((a) => a.patchTicket(t.ticket_id, { level: t.level + 1 }))}>Escalate ▲</button>}{t.level > 1 && <button className="nbtn ghost" disabled={!canWrite} onClick={() => act((a) => a.patchTicket(t.ticket_id, { level: t.level - 1 }))}>De-escalate ▼</button>}</div>
    <TicketDetails t={t} /><h3>Activity</h3><div className="acts-log">{acts.map((a) => <div key={a.activity_id}><b>{a.actor}</b> <em>{a.kind}</em><p>{a.message}</p><small>{ago(a.created_at)} ago</small></div>)}{!acts.length && <div className="noc-empty">No activity yet.</div>}</div>
    <div className="noc-row"><input className="pf-in" style={{ flex: 1 }} placeholder="Add a comment…" maxLength={500} value={c} onChange={(e) => setC(e.target.value)} /><button className="nbtn" disabled={!canWrite || !c.trim()} onClick={async () => { await act((a) => a.comment(t.ticket_id, c.trim())); setC(""); }}>Post</button></div></aside>;
}
function QueuesView({ snap, canWrite, act }: { snap: Snap; canWrite: boolean; act: (f: (a: NocApi) => Promise<unknown>) => Promise<void> }) {
  const [type, setType] = useState("test.ok"); const [pr, setPr] = useState(3);
  const [jq, setJq] = useState(""), [jSt, setJSt] = useState("all"), [jQu, setJQu] = useState("all"), [jSort, setJSort] = useState("newest"), [jDesc, setJDesc] = useState(true), [jLim, setJLim] = useState(18);
  const [eq, setEq] = useState(""), [eSt, setESt] = useState("all"), [eLim, setELim] = useState(10);
  const jobList = useServerList<(typeof snap.jobs & {})[number], { queues: { queue: string; n: number }[]; lanes: { priority: number; n: number }[] }>("jobs", { q: jq, status: jSt, queue: jQu, sort: jSort, dir: jDesc ? "desc" : "asc", limit: jLim }, { refresh: snap.now });
  const errList = useServerList<(typeof snap.errors & {})[number]>("errors", { q: eq, status: eSt, limit: eLim }, { refresh: snap.now });
  const jobs = snap.jobs ?? [], errs = snap.errors ?? []; const n = (s: string) => snap.queue_stats?.find((x) => x.status === s)?.n ?? 0;
  const statCol: Record<string, string> = { queued: "#ffd24a", processing: "#3dd5f3", done: "#3dffa0", failed: "#ff3b5c" };
  return <>
    <div className="noc-kpis">{["queued", "processing", "done", "failed"].map((s) => <div key={s} className="nk" style={{ "--k": statCol[s] } as React.CSSProperties}><span>{s.toUpperCase()}</span><b style={{ color: statCol[s] }}>{n(s)}</b><small>jobs</small></div>)}<div className="nk" style={{ "--k": "#ff8a2a" } as React.CSSProperties}><span>ERROR QUEUE</span><b style={{ color: snap.error_stats?.unresolved ? "#ff8a2a" : "#fff" }}>{snap.error_stats?.unresolved ?? 0}</b><small>unresolved of {snap.error_stats?.total ?? 0}</small></div></div>
    <div className="noc-grid2">
      <section className="noc-card"><h2>Priority lanes <small>jobs waiting, highest first</small></h2><div className="qlanes">{[5, 4, 3, 2, 1].map((p) => { const cnt = (x: number) => jobList.facets?.lanes ? (jobList.facets.lanes.find((l) => l.priority === x)?.n ?? 0) : jobs.filter((j) => j.priority === x && (j.status === "queued" || j.status === "processing")).length; const mx = Math.max(1, ...[5, 4, 3, 2, 1].map(cnt)); return <div key={p} style={{ ["--c" as string]: lc(p) }}><b>P{p}</b><span>{ln(p)}</span><i><u style={{ width: (cnt(p) / mx) * 100 + "%" }} /></i><em>{cnt(p)}</em></div>; })}</div></section>
      <section className="noc-card"><h2>How the queue works</h2><ol className="qhow"><li><b>Enqueue</b><span>Work is added with a priority from 1 to 5.</span></li><li><b>Run</b><span>A worker always takes the highest priority job first.</span></li><li><b>Retry</b><span>A failing job waits 5 s, 10 s, 20 s, then tries again.</span></li><li><b>Error queue</b><span>After its last try it moves to the error queue to requeue or dismiss.</span></li></ol></section>
    </div>
    <section className="noc-card"><h2>Enqueue work</h2><div className="noc-row"><select className="nsel" value={type} onChange={(e) => setType(e.target.value)}>{JOB_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
      <select className="nsel" value={pr} onChange={(e) => setPr(+e.target.value)}>{[1, 2, 3, 4, 5].map((p) => <option key={p} value={p}>Priority {p}{p === 5 ? " (first)" : ""}</option>)}</select>
      <button className="nbtn" disabled={!canWrite} onClick={() => act((a) => a.enqueue(type, pr))}>Enqueue</button><button className="nbtn ghost" disabled={!canWrite} onClick={() => act((a) => a.enqueue("test.fail", 3, null, 2))}>⚡ Inject failing job</button>
      <button className="nbtn ghost" disabled={!canWrite} onClick={async () => { for (const p of [1, 5, 3, 4, 2]) await act((a) => a.enqueue("test.ok", p)); }}>＋ 5 mixed priorities</button></div>
      <div className="noc-hint">HIGHER PRIORITY RUNS FIRST · A FAILING JOB RETRIES AFTER 5 s, 10 s, 20 s … THEN MOVES TO THE ERROR QUEUE, WHERE YOU CAN REQUEUE OR DISMISS IT</div></section>
    <div className="noc-grid2">
      <section className="noc-card"><h2>Job queue</h2>
        {(() => {
          const list = jobList.rows; const queues = jobList.facets?.queues ?? []; const active = jq !== "" || jSt !== "all" || jQu !== "all";
          return <>
            <FilterBar q={jq} setQ={(v) => { setJq(v); setJLim(18); }} placeholder="Search id, type, queue, error, P3…" noun="jobs" shown={list.length} total={jobList.total} all={jobList.all} active={active} onClear={() => { setJq(""); setJSt("all"); setJQu("all"); setJLim(18); }}
              selects={[{ label: "Job status", value: jSt, set: (v) => { setJSt(v); setJLim(18); }, options: [["all", "All status"], ["queued", "Queued"], ["processing", "Processing"], ["done", "Done"], ["failed", "Failed"]] }, { label: "Queue", value: jQu, set: (v) => { setJQu(v); setJLim(18); }, options: [["all", "All queues"], ...queues.map((x): [string, string] => [x.queue, `${x.queue} (${x.n})`])] }]}
              sorts={[["newest", "Job number"], ["priority", "Priority"], ["status", "Status"], ["type", "Type"], ["tries", "Tries"]]} sort={jSort} setSort={(v) => { setJSort(v); setJLim(18); }} desc={jDesc} setDesc={setJDesc} />
            {jobList.err && <div className="noc-msg">{jobList.err}</div>}
            <div className="ntable"><div className="nth job"><span>ID</span><span>QUEUE</span><span>TYPE</span><span>PRI</span><span>STATUS</span><span>TRIES</span></div>
              {list.map((j) => <div key={j.job_id} className="ntr job" title={j.last_error ?? ""}><span>#{j.job_id}</span><span>{j.queue}</span><span>{j.type}</span><span>{j.priority}</span><span style={{ color: statCol[j.status] }}>● {j.status}{j.status === "queued" && j.attempts > 0 ? " (retry)" : ""}</span><span>{j.attempts}/{j.max_attempts}</span></div>)}{!list.length && <div className="noc-empty">{jobList.loading ? "Loading jobs…" : jobList.all ? "No jobs match these filters." : "Queue is empty."}</div>}</div>
            {jobList.total > list.length && <button type="button" className="nbtn ghost nf-more" onClick={() => setJLim(jLim + 18)}>Show more ({jobList.total - list.length} left)</button>}
          </>;
        })()}</section>
      <section className="noc-card"><h2>Error queue <small>dead letters</small></h2>
        {(() => {
          const list = errList.rows;
          return <>
            {(errList.all > 0 || errs.length > 0) && <FilterBar q={eq} setQ={(v) => { setEq(v); setELim(10); }} placeholder="Search job, type, error…" noun="failed jobs" shown={list.length} total={errList.total} all={errList.all} active={eq !== "" || eSt !== "all"} onClear={() => { setEq(""); setESt("all"); setELim(10); }}
              selects={[{ label: "Error status", value: eSt, set: (v) => { setESt(v); setELim(10); }, options: [["all", "All status"], ["unresolved", "Unresolved"], ["requeued", "Requeued"], ["dismissed", "Dismissed"]] }]} />}
            {errList.err && <div className="noc-msg">{errList.err}</div>}
            {errList.all === 0 && !errList.loading && <div className="noc-empty">No failed jobs. Try “Inject failing job” — it fails twice, then lands here.</div>}
            {errList.all > 0 && list.length === 0 && !errList.loading && <div className="noc-empty">No failed jobs match these filters.</div>}
            {list.map((e) => <div key={e.error_id} className={"errrow " + e.status}><div><b>#{e.job_id} {e.type}</b> <em>{e.queue} · {e.attempts} tries · {ago(e.failed_at)} ago</em><p>{e.error_message}</p></div>{e.status === "unresolved" ? <div className="acts">{canWrite && <button onClick={() => act((a) => a.requeue(e.error_id))}>Requeue</button>}{canWrite && <button onClick={() => act((a) => a.dismiss(e.error_id))}>Dismiss</button>}</div> : <em className="tag">{e.status}</em>}</div>)}
            {errList.total > list.length && <button type="button" className="nbtn ghost nf-more" onClick={() => setELim(eLim + 10)}>Show more ({errList.total - list.length} left)</button>}
          </>;
        })()}</section></div>
  </>;
}
