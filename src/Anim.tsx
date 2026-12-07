import { useEffect, useRef, useState } from "react";
import { asset } from "./base";
import { decodeCountries, drawLand, type Topo } from "./worldmap";

/* Smooth, purposeful motion for the site: a rotating traffic globe, one signature animation per page, and count-up numbers.
   Everything is compositor-friendly (canvas, SVG transforms, opacity), runs only while on screen, and stops for reduced-motion users. */

const css = (n: string, f: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || f;
const still = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function useVisible<T extends Element>() {
  const ref = useRef<T>(null); const vis = useRef(true);
  useEffect(() => { const el = ref.current; if (!el) return; const io = new IntersectionObserver(([e]) => { vis.current = !!e?.isIntersecting; }, { threshold: 0.01 }); io.observe(el); return () => io.disconnect(); }, []);
  return { ref, vis };
}

/* ---------- rotating globe with live-looking traffic arcs ---------- */
const CITIES: [number, number][] = [[40.7, -74], [51.5, -0.1], [50.1, 8.7], [1.35, 103.8], [35.7, 139.7], [-33.9, 151.2], [-23.5, -46.6], [37.8, -122.4], [25.2, 55.3], [19.1, 72.9], [30.0, 31.2], [55.8, 37.6], [19.4, -99.1], [22.3, 114.2], [-26.2, 28.0], [-36.8, 174.8],
  [41.0, 29.0], [39.9, 116.4], [37.6, 127.0], [-1.3, 36.8], [4.7, -74.1], [-34.6, -58.4], [41.9, -87.6], [25.8, -80.2], [-12.0, -77.0], [40.4, -3.7], [41.9, 12.5], [28.6, 77.2], [13.8, 100.5], [33.6, -7.6], [-33.9, 18.4], [49.3, -123.1], [44.6, -63.6], [9.0, -79.5], [14.6, -90.5]];
const CITY_NAMES = ["New York", "London", "Frankfurt", "Singapore", "Tokyo", "Sydney", "São Paulo", "San Francisco", "Dubai", "Mumbai", "Cairo", "Moscow", "Mexico City", "Hong Kong", "Johannesburg", "Auckland",
  "Istanbul", "Beijing", "Seoul", "Nairobi", "Bogotá", "Buenos Aires", "Chicago", "Miami", "Lima", "Madrid", "Rome", "Delhi", "Bangkok", "Casablanca", "Cape Town", "Vancouver", "Halifax", "Panama City", "Guatemala City"];
const PAIRS: [number, number][] = [[0, 1], [1, 2], [2, 8], [8, 9], [9, 3], [3, 4], [4, 7], [7, 0], [0, 6], [3, 5], [1, 6], [2, 4], [10, 0], [11, 2], [12, 7], [13, 3], [14, 10], [15, 5], [22, 0], [31, 7], [25, 1], [27, 9], [28, 3], [17, 18], [18, 4], [19, 10], [30, 14], [21, 6], [29, 25]];
const vec = (la: number, lo: number): [number, number, number] => { const p = la * Math.PI / 180, l = lo * Math.PI / 180; return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)]; };

export function GlobeViz({ className = "" }: { className?: string }) {
  const { ref, vis } = useVisible<HTMLCanvasElement>();
  useEffect(() => {
    const c = ref.current; if (!c) return; const ctx = c.getContext("2d"); if (!ctx) return;
    const N = 900, pts: [number, number, number][] = []; for (let i = 0; i < N; i++) { const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * 2.399963; pts.push([Math.cos(th) * r, y, Math.sin(th) * r]); }
    const nodes = CITIES.map(([a, b]) => vec(a, b));
    let land: Float32Array[] = []; let alive = true;
    fetch(asset("data/countries-110m.json")).then((r) => (r.ok ? r.json() : null)).then((t) => { if (alive && t && t.arcs) land = decodeCountries(t as Topo); }).catch(() => { /* no map file: dots only */ });
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => { const r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, r.height * dpr); };
    resize(); window.addEventListener("resize", resize);
    let raf = 0, pc = "#00d8c8", rc = "#ff4d6d", ac = "#9b5de5", f = 0; const t0 = performance.now(); const tilt = 0.38;
    const rot = (v: readonly number[], a: number) => { const x = v[0]! * Math.cos(a) - v[2]! * Math.sin(a), z0 = v[0]! * Math.sin(a) + v[2]! * Math.cos(a); const y = v[1]! * Math.cos(tilt) - z0 * Math.sin(tilt), z = v[1]! * Math.sin(tilt) + z0 * Math.cos(tilt); return [x, y, z] as const; };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!vis.current) return;
      if (f++ % 90 === 0) { pc = css("--primary", pc); ac = css("--accent-purple", ac); }
      const w = c.width, h = c.height, R = Math.min(w, h) * 0.4, cx = w / 2, cy = h / 2, t = still() ? 0 : now - t0, a = t * 0.00016 - 1.2;
      ctx.clearRect(0, 0, w, h);
      const g = ctx.createRadialGradient(cx, cy, R * 0.55, cx, cy, R * 1.22); g.addColorStop(0, pc + "00"); g.addColorStop(0.72, pc + "30"); g.addColorStop(1, pc + "00"); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      const body = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R); body.addColorStop(0, "rgba(26,46,96,.85)"); body.addColorStop(1, "rgba(3,7,20,.96)");
      ctx.fillStyle = body; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
      ctx.strokeStyle = pc; ctx.globalAlpha = 0.35; ctx.lineWidth = dpr; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip(); ctx.globalAlpha = 0.16; ctx.strokeStyle = pc; ctx.lineWidth = dpr * 0.8;
      for (let la = -60; la <= 60; la += 30) { ctx.beginPath(); let on = false; for (let lo = -180; lo <= 180; lo += 6) { const q = rot(vec(la, lo), a); if (q[2] > 0) { const x = cx + q[0] * R, y = cy - q[1] * R; on ? ctx.lineTo(x, y) : ctx.moveTo(x, y); on = true; } else on = false; } ctx.stroke(); }
      for (let lo = -180; lo < 180; lo += 30) { ctx.beginPath(); let on = false; for (let la = -90; la <= 90; la += 6) { const q = rot(vec(la, lo), a); if (q[2] > 0) { const x = cx + q[0] * R, y = cy - q[1] * R; on ? ctx.lineTo(x, y) : ctx.moveTo(x, y); on = true; } else on = false; } ctx.stroke(); }
      ctx.restore();
      ctx.fillStyle = pc;
      for (const p of pts) { const q = rot(p, a); if (q[2] <= 0) continue; ctx.globalAlpha = 0.18 + q[2] * 0.5; const s = (0.7 + q[2] * 1.1) * dpr; ctx.fillRect(cx + q[0] * R, cy - q[1] * R, s, s); }
      if (land.length) { drawLand(ctx, land, a, tilt, R, cx, cy, pc, dpr, 0.24, 0.7); }
      { const sh = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.3, R * 0.2, cx, cy, R); sh.addColorStop(0, "rgba(255,255,255,.07)"); sh.addColorStop(0.65, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,10,.5)"); ctx.globalAlpha = 1; ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill(); }
      { const rim = ctx.createRadialGradient(cx, cy, R * 0.94, cx, cy, R * 1.1); rim.addColorStop(0, pc + "00"); rim.addColorStop(0.45, pc + "55"); rim.addColorStop(1, pc + "00"); ctx.globalAlpha = 1; ctx.fillStyle = rim; ctx.beginPath(); ctx.arc(cx, cy, R * 1.1, 0, 7); ctx.fill(); }
      const P = nodes.map((n) => rot(n, a));
      PAIRS.forEach(([i, j], k) => {
        const A = nodes[i]!, B = nodes[j]!; const dot = A[0] * B[0] + A[1] * B[1] + A[2] * B[2]; const om = Math.acos(Math.max(-1, Math.min(1, dot))); const so = Math.sin(om) || 1;
        const pos = (u: number) => { const s1 = Math.sin((1 - u) * om) / so, s2 = Math.sin(u * om) / so; const lift = 1 + 0.22 * Math.sin(Math.PI * u) * (om / 1.6); return rot([(A[0] * s1 + B[0] * s2) * lift, (A[1] * s1 + B[1] * s2) * lift, (A[2] * s1 + B[2] * s2) * lift], a); };
        const threat = k === 5; ctx.strokeStyle = threat ? rc : k % 3 === 0 ? ac : pc; ctx.lineWidth = dpr * 1.2; let started = false; ctx.beginPath();
        for (let u = 0; u <= 1.001; u += 0.04) { const q = pos(u); if (q[2] < -0.05) { started = false; continue; } const x = cx + q[0] * R, y = cy - q[1] * R; if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y); }
        ctx.globalAlpha = 0.4; ctx.stroke();
        const u = ((t * 0.00022 + k * 0.17) % 1), q = pos(u);
        if (q[2] > -0.02) { ctx.globalAlpha = 1; ctx.fillStyle = threat ? rc : "#fff"; ctx.beginPath(); ctx.arc(cx + q[0] * R, cy - q[1] * R, 2.6 * dpr, 0, 7); ctx.fill(); }
      });
      P.forEach((q, i) => { if (q[2] <= 0) return; const x = cx + q[0] * R, y = cy - q[1] * R, pulse = (t * 0.0012 + i) % 3; ctx.globalAlpha = 1; ctx.fillStyle = pc; ctx.beginPath(); ctx.arc(x, y, 3.4 * dpr, 0, 7); ctx.fill(); if (pulse < 1.2) { ctx.globalAlpha = 0.5 * (1 - pulse / 1.2); ctx.strokeStyle = pc; ctx.lineWidth = dpr; ctx.beginPath(); ctx.arc(x, y, (3 + pulse * 11) * dpr, 0, 7); ctx.stroke(); } });
      ctx.font = `600 ${12 * dpr}px Inter, system-ui, sans-serif`; ctx.textBaseline = "middle";
      const placed: number[][] = [];
      P.forEach((q, i) => { if (q[2] < 0.22) return; const x = cx + q[0] * R, y = cy - q[1] * R; const nm = CITY_NAMES[i]!; const tw = ctx.measureText(nm).width; const right = q[0] >= 0; const lx = right ? x + 9 * dpr : x - 9 * dpr - tw;
        const bx0 = lx - 4 * dpr, bx1 = lx + tw + 4 * dpr, by0 = y - 9 * dpr, by1 = y + 9 * dpr; if (placed.some((b) => bx0 < b[2]! && bx1 > b[0]! && by0 < b[3]! && by1 > b[1]!)) return; placed.push([bx0, by0, bx1, by1]);
        ctx.globalAlpha = Math.min(1, (q[2] - 0.22) * 3) * 0.95; ctx.fillStyle = "rgba(4,8,22,.72)"; ctx.fillRect(lx - 4 * dpr, y - 9 * dpr, tw + 8 * dpr, 18 * dpr); ctx.fillStyle = "#fff"; ctx.fillText(nm, lx, y + dpr * 0.5); });
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, [ref, vis]);
  return <canvas ref={ref} className={"gv " + className} aria-label="Rotating globe showing network traffic between sites" role="img" />;
}

/* ---------- per-page signature animations (SVG, loop smoothly) ---------- */
export type Kind = "radar" | "layers" | "spike" | "shield" | "botnet" | "bars" | "pulse" | "topo" | "terminal" | "orbit" | "globe" | "network" | "bot" | "paper";
const P = "var(--primary)", R = "#ff4d6d", G = "#3dffa0";

export function SigViz({ kind }: { kind: Kind }) {
  const m = !still();
  const wl = useRef<SVGGElement>(null), wr = useRef<SVGGElement>(null);
  /* centre each side panel vertically inside the frame (frame inner area is y 14..146, so its middle is 80) */
  useEffect(() => {
    const fit = (g: SVGGElement | null, dx: number) => {
      if (!g) return; const b = g.getBBox(); if (!b.height) return;
      const dy = Math.max(0, Math.min(10, 80 - (b.y + b.height / 2), 138 - (b.y + b.height)));
      g.setAttribute("transform", `translate(${dx} ${dy.toFixed(1)})`);
    };
    fit(wl.current, 9); fit(wr.current, -10);
  }, [kind]);
  /* wide banner frame: artwork stays centred; each page gets its own tidy side panels (left + right) in the same grid so every banner is organised yet different */
  const T = (x: number, y: number, t: string, a: "start" | "middle" | "end" = "start", o = 0.65, c: string = P) => <text x={x} y={y} fontSize="9.2" fill={c} fillOpacity={o} textAnchor={a} letterSpacing=".6">{t}</text>;
  const chip = (x: number, y: number, w: number, t: string, c: string = P) => <g key={`${x}-${y}`}><rect x={x} y={y} width={w} height="14" rx="4" fill="#0b1226" stroke={c} strokeOpacity=".6" />{T(x + w / 2, y + 9.6, t, "middle", 0.9, c)}</g>;
  const dot = (x: number, y: number, c: string = G, d = 1.6) => <circle cx={x} cy={y} r="2.4" fill={c}>{m && <animate attributeName="opacity" values="1;.25;1" dur={`${d}s`} repeatCount="indefinite" />}</circle>;
  const bar = (x: number, base: number, w: number, h0: number, h1: number, d: number, c: string = P) => <rect key={x} x={x} y={base - h0} width={w} height={h0} rx="1.5" fill={c} fillOpacity=".6">{m && <><animate attributeName="height" values={`${h0};${h1};${h0}`} dur={`${d}s`} repeatCount="indefinite" /><animate attributeName="y" values={`${base - h0};${base - h1};${base - h0}`} dur={`${d}s`} repeatCount="indefinite" /></>}</rect>;
  const corners = [[-72, 14, 1, 1], [312, 14, -1, 1], [-72, 146, 1, -1], [312, 146, -1, -1]].map(([x, y, sx, sy]) => <path key={`${x}${y}`} d={`M${x! + sx! * 9},${y} L${x},${y} L${x},${y! + sy! * 9}`} fill="none" stroke={P} strokeOpacity=".45" strokeWidth="1.2" />);
  const wingsFor = (): [React.ReactNode, React.ReactNode] => {
    const rows = (n: number, y0: number, dy: number) => Array.from({ length: n }, (_, k) => y0 + k * dy);
    switch (kind) {
      case "topo": return [<g>{T(-74, 24, "DEVICES")}{["SWITCH", "ROUTER", "FIREWALL", "SERVER"].map((t, k) => <g key={t}>{chip(-74, 30 + k * 26, 62, t)}<line x1="-12" y1={37 + k * 26} x2="4" y2={37 + k * 26} stroke={P} strokeOpacity=".35" strokeDasharray="2 3" />{dot(-4, 37 + k * 26, k === 2 ? "#ffd24a" : G, 1.4 + k * 0.3)}</g>)}</g>,
        <g>{T(246, 24, "LINK LOAD")}{[0, 1, 2, 3, 4].map((k) => bar(248 + k * 13, 118, 8, 18 + k * 5, 50 - k * 4, 1.8 + k * 0.3))}<line x1="244" y1="119" x2="306" y2="119" stroke={P} strokeOpacity=".4" />{T(246, 132, "1  2  3  4  5")}</g>];
      case "terminal": return [<g>{rows(6, 28, 17).map((y, k) => <g key={y}>{T(-74, y + 4, String(k + 1), "start", 0.4)}<rect x="-62" y={y} width={[44, 58, 30, 52, 36, 50][k]} height="4.5" rx="2" fill={P} fillOpacity={k % 2 ? 0.28 : 0.5} /></g>)}</g>,
        <g>{["bio.md", "skills", "goals"].map((t, k) => chip(246, 28 + k * 20, 66, t, k === 0 ? G : P))}<rect x="250" y="100" width="5" height="9" fill={G}>{m && <animate attributeName="opacity" values="1;0;1" dur="1s" repeatCount="indefinite" />}</rect>{T(258, 108, "~/nexus $", "start", 0.6)}{T(246, 134, "EDIT  VIEW  RUN")}</g>];
      case "orbit": return [<g>{["AI", "IOT", "CLOUD"].map((t, k) => <g key={t}>{chip(-74, 32 + k * 30, 58, t)}<circle cx="-4" cy={39 + k * 30} r="3.2" fill="none" stroke={P}>{m && <animate attributeName="r" values="3;7;3" dur={`${2 + k * 0.6}s`} repeatCount="indefinite" />}</circle></g>)}{T(-74, 24, "TRENDS")}</g>,
        <g><circle cx="278" cy="80" r="26" fill="none" stroke={P} strokeOpacity=".3" strokeDasharray="3 4">{m && <animateTransform attributeName="transform" type="rotate" values="0 278 80;360 278 80" dur="14s" repeatCount="indefinite" />}</circle><circle cx="278" cy="80" r="15" fill="none" stroke={G} strokeOpacity=".6" /><circle cx="296" cy="72" r="3" fill="#ffd24a" />{T(278, 83, "SCAN", "middle", 0.85)}{T(278, 126, "WATCHLIST", "middle")}</g>];
      case "radar": return [<g>{T(-74, 24, "STRIDE")}{["S", "T", "R", "I", "D", "E"].map((c, k) => <g key={c}><rect x="-70" y={30 + k * 18} width="16" height="14" rx="3" fill="#0b1226" stroke={P} strokeOpacity=".6" />{T(-62, 40 + k * 18, c, "middle", 0.95)}<rect x="-48" y={35 + k * 18} width={[40, 28, 46, 22, 36, 30][k]} height="4" rx="2" fill={R} fillOpacity=".5">{m && <animate attributeName="fill-opacity" values=".25;.8;.25" dur={`${2.4 + k * 0.3}s`} repeatCount="indefinite" />}</rect></g>)}</g>,
        <g>{T(246, 24, "RISK LEVEL")}{[["LOW", G, 30], ["MED", "#ffd24a", 40], ["HIGH", R, 22]].map(([t, c, w], k) => <g key={t as string}>{T(246, 48 + k * 26, t as string)}<rect x="272" y={41 + k * 26} width={w as number} height="8" rx="3" fill={c as string} fillOpacity=".65" /></g>)}{T(246, 134, "TESTED LIVE", "start", 0.5)}</g>];
      case "layers": return [<g>{T(-74, 24, "TIERS")}{["WEB", "APP", "DATA"].map((t, k) => <g key={t}>{chip(-70, 32 + k * 34, 62, t)}{k < 2 && <path d={`M-39,${46 + k * 34} v14`} stroke={P} strokeOpacity=".5" markerEnd="none" strokeDasharray="2 2" />}</g>)}</g>,
        <g>{T(246, 24, "FIREWALL")}{rows(6, 30, 15).map((y, r) => Array.from({ length: 3 }, (_, c) => <rect key={`${r}${c}`} x={246 + c * 22 - (r % 2) * 11} y={y} width="20" height="12" rx="2" fill="#ff8a3d" fillOpacity={0.18 + ((r + c) % 3) * 0.08} stroke="#ff8a3d" strokeOpacity=".4" />))}</g>];
      case "spike": return [<g>{T(-74, 24, "NORMAL")}<polyline points="-72,100 -58,96 -44,102 -30,95 -16,99 -2,94" fill="none" stroke={G} strokeWidth="1.8" strokeLinejoin="round" />{m && <circle r="2.6" fill="#fff"><animateMotion dur="3s" repeatCount="indefinite" path="M-72,100 L-58,96 L-44,102 L-30,95 L-16,99 L-2,94" /></circle>}<line x1="-74" y1="114" x2="4" y2="114" stroke={P} strokeOpacity=".35" />{T(-74, 128, "TRAFFIC / TIME")}</g>,
        <g>{T(246, 24, "ATTACK")}<polyline points="244,108 262,104 274,44 290,98 304,40 312,62" fill="none" stroke={R} strokeWidth="1.8" strokeLinejoin="round" /><line x1="244" y1="72" x2="312" y2="72" stroke="#ffd24a" strokeDasharray="4 3" /><line x1="246" y1="116" x2="260" y2="116" stroke="#ffd24a" strokeDasharray="3 2" />{T(266, 119, "LIMIT", "start", 0.8, "#ffd24a")}{T(246, 132, "BLOCKED", "start", 0.7)}</g>];
      case "shield": return [<g>{T(-74, 24, "ESCAPE")}{[["<", "&lt;"], [">", "&gt;"], ["&", "&amp;"], ["\"", "&quot;"]].map(([a, b], k) => <g key={k}>{T(-70, 46 + k * 22, a as string, "start", 0.95)}{T(-52, 46 + k * 22, "→", "start", 0.5)}{T(-36, 46 + k * 22, b as string, "start", 0.95, G)}</g>)}</g>,
        <g>{T(246, 24, "CSP")}{[["all", "self"], ["script", "self"], ["object", "none"]].map(([a, b], k) => <g key={k}>{T(246, 44 + k * 32, a as string, "start", 0.8)}{chip(246, 49 + k * 32, 42, b as string, G)}</g>)}</g>];
      case "botnet": return [<g>{T(-74, 24, "COMMAND")}{chip(-70, 32, 40, "C2", R)}{[0, 1, 2].map((k) => <g key={k}><line x1="-30" y1="39" x2="-4" y2={62 + k * 26} stroke={R} strokeOpacity=".4" strokeDasharray="2 3" />{dot(-4, 62 + k * 26, R, 1.2 + k * 0.4)}</g>)}</g>,
        <g>{T(246, 24, "HOSTS")}{Array.from({ length: 12 }, (_, k) => <rect key={k} x={248 + (k % 4) * 17} y={34 + Math.floor(k / 4) * 20} width="12" height="12" rx="3" fill={[2, 5, 6, 9].includes(k) ? R : G} fillOpacity=".55">{m && [2, 5, 6, 9].includes(k) && <animate attributeName="fill-opacity" values=".3;.9;.3" dur="1.6s" repeatCount="indefinite" />}</rect>)}{T(246, 106, "OK  |  BOT", "start", 0.55)}</g>];
      case "network": return [<g>{T(-74, 24, "SITES")}{[["NYC", "40.7N"], ["LON", "51.5N"], ["FRA", "50.1N"], ["TYO", "35.7N"]].map(([a, b], k) => <g key={a as string}>{dot(-70, 40 + k * 24, G, 1.5 + k * 0.3)}{T(-62, 43 + k * 24, a as string, "start", 0.95)}{T(-34, 43 + k * 24, b as string, "start", 0.5)}</g>)}</g>,
        <g>{T(246, 24, "LATENCY")}{[0, 1, 2, 3].map((k) => <g key={k}>{T(246, 43 + k * 24, ["NYC", "LON", "FRA", "TYO"][k]!)}<rect x="272" y={36 + k * 24} width="30" height="7" rx="3" fill={P} fillOpacity=".6">{m && <animate attributeName="width" values={`${14 + k * 6};${36 - k * 4};${14 + k * 6}`} dur={`${2 + k * 0.4}s`} repeatCount="indefinite" />}</rect></g>)}</g>];
      case "bot": return [<g>{T(-74, 24, "REEL 01")}<rect x="-68" y="30" width="46" height="112" rx="4" fill="#0b1226" stroke={P} strokeOpacity=".5" />{rows(6, 34, 18).map((y) => <g key={y}><rect x="-65" y={y} width="4" height="8" rx="1" fill={P} fillOpacity=".5" /><rect x="-29" y={y} width="4" height="8" rx="1" fill={P} fillOpacity=".5" /></g>)}{[0, 1, 2].map((k) => <rect key={k} x="-57" y={36 + k * 34} width="24" height="28" rx="3" fill={P} fillOpacity={0.12 + k * 0.08} stroke={P} strokeOpacity=".35" />)}</g>,
        <g>{T(246, 24, "AUDIO")}{Array.from({ length: 11 }, (_, k) => bar(248 + k * 6.2, 90, 3.6, 8 + ((k * 7) % 5) * 5, 14 + ((k * 5) % 6) * 6, 0.9 + (k % 4) * 0.25, G))}<line x1="246" y1="92" x2="314" y2="92" stroke={P} strokeOpacity=".35" />{T(246, 108, "0:00 / 2:38", "start", 0.6)}<circle cx="252" cy="126" r="4" fill="none" stroke={P} /><path d="M251,124 l4,2 l-4,2 z" fill={P} />{T(262, 129, "PLAY")}</g>];
      case "paper": return [<g>{T(-74, 24, "REFERENCES")}{[1, 2, 3, 4, 5].map((k) => <g key={k}>{T(-72, 42 + k * 18 - 18, `[${k}]`, "start", 0.8)}<rect x="-52" y={37 + k * 18 - 18} width={[44, 52, 36, 48, 40][k - 1]} height="4" rx="2" fill={P} fillOpacity=".35" /></g>)}</g>,
        <g>{T(246, 24, "FIGURES")}{[0, 1, 2, 3].map((k) => bar(250 + k * 15, 90, 10, 16 + k * 8, 24 + ((k * 13) % 5) * 7, 2 + k * 0.3))}<line x1="246" y1="91" x2="312" y2="91" stroke={P} strokeOpacity=".4" />{T(246, 108, "TABLES")}{[0, 1].map((r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={246 + c * 22} y={114 + r * 12} width="20" height="9" rx="2" fill="none" stroke={P} strokeOpacity=".45" />))}</g>];
      case "bars": return [<g>{T(-74, 24, "LEGEND")}{[["A", G], ["B", "#ffd24a"], ["C", R], ["D", P]].map(([t, c], k) => <g key={t as string}><rect x="-70" y={34 + k * 22} width="10" height="10" rx="2" fill={c as string} fillOpacity=".75" />{T(-54, 42 + k * 22, `MODEL ${t}`, "start", 0.8)}</g>)}</g>,
        <g>{T(246, 24, "SCORES")}{rows(4, 34, 22).map((y, k) => <g key={y}><line x1="246" y1={y + 8} x2="312" y2={y + 8} stroke={P} strokeOpacity=".25" strokeDasharray="2 3" />{T(246, y + 6, ["PRECISION", "RECALL", "F1", "SPEED"][k]!, "start", 0.7)}</g>)}</g>];
      default: return [<g>{[34, 80, 126].map((y) => <g key={y}><line x1="4" y1={y} x2="-66" y2={y} stroke={P} strokeOpacity=".3" strokeDasharray="3 4" /><rect x="-70" y={y - 4} width="8" height="8" rx="2" fill="#0b1226" stroke={P} /></g>)}</g>,
        <g>{[34, 80, 126].map((y) => <g key={y}><line x1="236" y1={y} x2="306" y2={y} stroke={P} strokeOpacity=".3" strokeDasharray="3 4" /><rect x="302" y={y - 4} width="8" height="8" rx="2" fill="#0b1226" stroke={P} /></g>)}</g>];
    }
  };
  const [wingL, wingR] = wingsFor();
  const wings = <g>{corners}<g ref={wl} transform="translate(9 0)">{wingL}</g><g ref={wr} transform="translate(-10 0)">{wingR}</g></g>;
  const box = (children: React.ReactNode) => <svg className="sv" viewBox="-80 6 400 148" preserveAspectRatio="xMidYMid slice" role="img" aria-hidden="true">{wings}{children}</svg>;
  if (kind === "globe") return <GlobeViz className="sv-globe" />;
  if (kind === "topo") { const N: [number, number][] = [[30, 80], [90, 80], [150, 40], [150, 120], [210, 80]]; return box(<>
    {[[0, 1], [1, 2], [1, 3], [2, 4], [3, 4]].map(([i, j], k) => <g key={k}><line x1={N[i!]![0]} y1={N[i!]![1]} x2={N[j!]![0]} y2={N[j!]![1]} stroke={P} strokeOpacity=".4" />{m && <circle r="3.5" fill="#fff"><animateMotion dur={`${2.4 + k * 0.4}s`} repeatCount="indefinite" path={`M${N[i!]![0]},${N[i!]![1]} L${N[j!]![0]},${N[j!]![1]}`} /></circle>}</g>)}
    {N.map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r="9" fill="#0b1226" stroke={i === 3 ? "#ffd24a" : G} strokeWidth="2" />{m && <circle cx={x} cy={y} r="9" fill="none" stroke={i === 3 ? "#ffd24a" : G}><animate attributeName="r" values="9;20" dur="2.8s" begin={`${i * 0.5}s`} repeatCount="indefinite" /><animate attributeName="opacity" values=".6;0" dur="2.8s" begin={`${i * 0.5}s`} repeatCount="indefinite" /></circle>}</g>)}
  </>); }
  if (kind === "terminal") { const L = ["$ ping gateway", "reply 2 ms", "$ nmap -sV lab", "443/tcp open", "$ ssh admin@core", "access granted", "$ tail -f ids.log"]; return box(<>
    <rect x="14" y="12" width="212" height="136" rx="10" fill="rgba(0,0,0,.35)" stroke={P} strokeOpacity=".4" />
    <circle cx="28" cy="25" r="3" fill={R} /><circle cx="40" cy="25" r="3" fill="#ffd24a" /><circle cx="52" cy="25" r="3" fill={G} />
    <clipPath id="tcl"><rect x="20" y="36" width="200" height="106" /></clipPath>
    <g clipPath="url(#tcl)"><g>{m && <animateTransform attributeName="transform" type="translate" values="0 0;0 -112" dur="9s" repeatCount="indefinite" />}
      {[...L, ...L].map((t, i) => <text key={i} x="26" y={52 + i * 16} fontSize="10" fontFamily="ui-monospace,monospace" fill={t.startsWith("$") ? "var(--primary)" : "rgba(233,241,255,.7)"}>{t}</text>)}</g></g>
  </>); }
  if (kind === "orbit") return box(<>
    <circle cx="120" cy="80" r="14" fill={P} fillOpacity=".85" />
    {[34, 56, 76].map((r, i) => <g key={r}><ellipse cx="120" cy="80" rx={r * 1.35} ry={r * 0.8} fill="none" stroke={P} strokeOpacity=".3" /><g>{m && <animateTransform attributeName="transform" type="rotate" from="0 120 80" to={`${i % 2 ? -360 : 360} 120 80`} dur={`${9 + i * 4}s`} repeatCount="indefinite" />}<circle cx={120 + r * 1.35} cy="80" r="5" fill={i === 1 ? "#9b5de5" : G} /></g></g>)}
  </>);
  if (kind === "radar") return box(<>
    {[24, 48, 72].map((r) => <circle key={r} cx="120" cy="80" r={r} fill="none" stroke={P} strokeOpacity=".25" />)}
    <path d="M120,80 m-72,0 h144 M120,8 v144" stroke={P} strokeOpacity=".15" />
    <g>{m && <animateTransform attributeName="transform" type="rotate" from="0 120 80" to="360 120 80" dur="6s" repeatCount="indefinite" />}<path d="M120,80 L192,80 A72,72 0 0 0 171,29 Z" fill={P} fillOpacity=".28" /><line x1="120" y1="80" x2="192" y2="80" stroke={P} strokeWidth="2" /></g>
    {[[160, 50], [90, 38], [150, 112], [78, 104]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="4" fill={i % 2 ? R : G}>{m && <animate attributeName="opacity" values="1;.15;1" dur="3s" begin={`${i * 0.7}s`} repeatCount="indefinite" />}</circle>)}
  </>);
  if (kind === "layers") return box(<>
    {["Browser", "Hosting", "API", "Database"].map((t, i) => <g key={t}><rect x="50" y={18 + i * 34} width="140" height="24" rx="8" fill="rgba(255,255,255,.05)" stroke={P} strokeOpacity={i === 1 ? 0.9 : 0.45} /><text x="120" y={34 + i * 34} textAnchor="middle" fontSize="10" fill="rgba(233,241,255,.8)" fontFamily="inherit">{t}</text></g>)}
    {m && <><circle r="4.5" fill={G}><animateMotion dur="5s" repeatCount="indefinite" path="M30,30 H120 V64 H120 V98 H120 V132 H210" keyPoints="0;.5;1" keyTimes="0;.5;1" calcMode="linear" /></circle>
      <circle r="4.5" fill={R}><animateMotion dur="5s" begin="-2.5s" repeatCount="indefinite" path="M30,30 H120 V64" keyTimes="0;1" keyPoints="0;1" calcMode="linear" /><animate attributeName="opacity" values="1;1;0" keyTimes="0;.85;1" dur="5s" begin="-2.5s" repeatCount="indefinite" /></circle></>}
  </>);
  if (kind === "spike") return box(<>
    <line x1="14" y1="96" x2="226" y2="96" stroke={R} strokeDasharray="4 4" strokeOpacity=".7" /><text x="226" y="90" textAnchor="end" fontSize="10.5" fill={R}>limit</text>
    <path d="M14,122 L50,118 L80,121 L100,60 L120,22 L140,30 L160,94 L190,100 L226,98" fill="none" stroke={P} strokeWidth="2.5" strokeLinejoin="round" pathLength="100" strokeDasharray="100">{m && <animate attributeName="stroke-dashoffset" values="100;0;0;-100" keyTimes="0;.5;.8;1" dur="6s" repeatCount="indefinite" />}</path>
    <path d="M14,122 L50,118 L80,121 L100,60 L120,22 L140,30 L160,94 L190,100 L226,98 V140 H14Z" fill={P} fillOpacity=".12" />
  </>);
  if (kind === "shield") return box(<>
    <path d="M120,26 L168,44 V84 C168,112 148,130 120,142 C92,130 72,112 72,84 V44 Z" fill="rgba(255,255,255,.04)" stroke={G} strokeWidth="2" />
    <path d="M102,84 l14,14 l26,-30" fill="none" stroke={G} strokeWidth="3" strokeLinecap="round" />
    {m && ["<script>", "' OR 1=1", "onerror=", "../etc"].map((t, i) => <text key={t} x="30" opacity="0" y={50 + i * 24} fontSize="10" fill={R} fontFamily="ui-monospace,monospace">{t}<animate attributeName="x" values="30;90" dur="3.2s" begin={`${i * 0.8}s`} repeatCount="indefinite" /><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.15;.8;1" dur="3.2s" begin={`${i * 0.8}s`} repeatCount="indefinite" /></text>)}
    {m && <circle cx="120" cy="84" r="40" fill="none" stroke={G}><animate attributeName="r" values="40;78" dur="3s" repeatCount="indefinite" /><animate attributeName="opacity" values=".5;0" dur="3s" repeatCount="indefinite" /></circle>}
  </>);
  if (kind === "botnet") {
    const N: [number, number, boolean][] = [[120, 80, true], [60, 40, false], [180, 40, false], [40, 100, true], [200, 110, false], [100, 130, false], [150, 132, true], [120, 22, false]];
    return box(<>
      {N.slice(1).map(([x, y], i) => <line key={i} x1="120" y1="80" x2={x} y2={y} stroke={N[i + 1]![2] ? R : P} strokeOpacity=".5" strokeDasharray="5 5">{m && <animate attributeName="stroke-dashoffset" values="0;-20" dur="1.6s" repeatCount="indefinite" />}</line>)}
      {N.map(([x, y, bad], i) => <g key={i}><circle cx={x} cy={y} r={i === 0 ? 11 : 7} fill="#0b1226" stroke={bad ? R : P} strokeWidth="2" />{bad && m && <circle cx={x} cy={y} r="7" fill="none" stroke={R}><animate attributeName="r" values="7;22" dur="2.2s" begin={`${i * 0.3}s`} repeatCount="indefinite" /><animate attributeName="opacity" values=".7;0" dur="2.2s" begin={`${i * 0.3}s`} repeatCount="indefinite" /></circle>}</g>)}
    </>);
  }
  if (kind === "network") {
    const D: [number, number][] = [[36, 34], [204, 34], [36, 126], [204, 126]];
    return box(<>
      {D.map(([x, y], i) => (
        <g key={i}>
          <line x1={x} y1={y} x2="120" y2="80" stroke={P} strokeOpacity=".35" strokeWidth="1.5" />
          {m && <circle r="3" fill={i === 2 ? "#ffd24a" : "#fff"}><animateMotion dur={`${2 + i * 0.5}s`} repeatCount="indefinite" path={`M${x},${y} L120,80`} /></circle>}
          {m && <circle r="3" fill={G}><animateMotion dur={`${2.6 + i * 0.4}s`} begin={`-${i * 0.7}s`} repeatCount="indefinite" path={`M120,80 L${x},${y}`} /></circle>}
        </g>
      ))}
      <g transform="translate(36 34)"><rect x="-14" y="-10" width="28" height="18" rx="3" fill="#0b1226" stroke={P} strokeWidth="1.8" /><rect x="-18" y="10" width="36" height="3" rx="1.5" fill={P} /></g>
      <g transform="translate(204 34)">{[0, 1, 2].map((i) => <g key={i}><rect x="-14" y={-14 + i * 10} width="28" height="8" rx="2" fill="#0b1226" stroke={P} strokeWidth="1.5" /><circle cx="-8" cy={-10 + i * 10} r="1.6" fill={G}>{m && <animate attributeName="opacity" values="1;.2;1" dur="1.6s" begin={`${i * 0.4}s`} repeatCount="indefinite" />}</circle></g>)}</g>
      <g transform="translate(36 126)"><rect x="-8" y="-14" width="16" height="28" rx="4" fill="#0b1226" stroke={P} strokeWidth="1.8" /><line x1="-3" y1="10" x2="3" y2="10" stroke={P} strokeWidth="1.5" /></g>
      <g transform="translate(204 126)"><path d="M-14,6 a8,8 0 0 1 4,-15 a11,11 0 0 1 21,-2 a8,8 0 0 1 3,17 z" fill="#0b1226" stroke={P} strokeWidth="1.8" strokeLinejoin="round" /></g>
      <g transform="translate(120 80)">
        <line x1="-16" y1="-12" x2="-20" y2="-24" stroke={P} strokeWidth="2" /><line x1="16" y1="-12" x2="20" y2="-24" stroke={P} strokeWidth="2" />
        <rect x="-28" y="-12" width="56" height="24" rx="6" fill="#0b1226" stroke={P} strokeWidth="2" />
        {[-15, -5, 5, 15].map((x, i) => <circle key={x} cx={x} cy="0" r="2.4" fill={i === 3 ? "#ffd24a" : G}>{m && <animate attributeName="opacity" values="1;.25;1" dur="1.4s" begin={`${i * 0.35}s`} repeatCount="indefinite" />}</circle>)}
        {[10, 18].map((r, i) => <path key={r} d={`M${-r},-30 a${r},${r} 0 0 1 ${2 * r},0`} fill="none" stroke={P} strokeWidth="2" strokeLinecap="round">{m && <animate attributeName="opacity" values="0;1;0" dur="2.2s" begin={`${i * 0.3}s`} repeatCount="indefinite" />}</path>)}
      </g>
    </>);
  }
  if (kind === "bot") {
    /* four reactions, 2 s each, looping: 0 wave + smile, 1 heart eyes, 2 wink + thumbs up, 3 surprised and cheering */
    const vis = (r: number) => ({ opacity: m ? 0 : r === 0 ? 1 : 0 });
    const win = (r: number) => {
      if (!m) return null;
      const a = r * 0.25, b = a + 0.25, e = 0.02;
      return <animate attributeName="opacity" values="0;0;1;1;0;0" keyTimes={`0;${a};${a + e};${b - e};${b};1`} dur="8s" repeatCount="indefinite" />;
    };
    /* sticker-style motion: every reaction starts with a squash-and-stretch pop that overshoots and settles */
    const popT: number[] = [], popV: string[] = [];
    const pushPop = (t: number, v: string) => { popT.push(t); popV.push(v); };
    for (let r = 0; r < 4; r++) {
      const a = r * 0.25;
      if (a > 0) pushPop(a, "1 1"); else pushPop(0, "1 1");
      pushPop(a + 0.012, "0.84 1.18"); pushPop(a + 0.028, "1.12 0.88"); pushPop(a + 0.045, "0.96 1.05"); pushPop(a + 0.065, "1 1");
    }
    pushPop(1, "1 1");
    const burst = (r: number, i: number, x: number, col: string, ch: string) => {
      const s0 = r * 0.25 + 0.02 + i * 0.03, e0 = s0 + 0.16;
      return <text key={`${r}-${i}`} x={x} y="46" fontSize="11" textAnchor="middle" fill={col} opacity="0">{ch}
        <animate attributeName="opacity" values="0;0;1;1;0;0" keyTimes={`0;${s0};${s0 + 0.02};${e0 - 0.04};${e0};1`} dur="8s" repeatCount="indefinite" />
        <animate attributeName="y" values="62;62;18;18" keyTimes={`0;${s0};${e0};1`} dur="8s" repeatCount="indefinite" /></text>;
    };
    const rotAnim = (fr: [number, number][], k: number) => m ? <animateTransform attributeName="transform" type="rotate" values={fr.map(([, v]) => `${k * v} 0 0`).join(";")} keyTimes={fr.map(([t]) => t).join(";")} dur="8s" repeatCount="indefinite" /> : null;
    const RS: [number, number][] = [[0,105],[.25,105],[.3,18],[.5,18],[.55,60],[.75,60],[.8,150],[.85,160],[.9,150],[.95,160],[.97,150],[1,105]];
    const RE: [number, number][] = [[0,50],[.03,25],[.06,75],[.09,25],[.12,75],[.15,25],[.18,70],[.21,30],[.25,45],[.3,-150],[.5,-150],[.55,40],[.75,40],[.8,25],[.85,15],[.9,30],[.97,25],[1,50]];
    const LS: [number, number][] = [[0,8],[.125,14],[.25,8],[.3,10],[.5,10],[.55,35],[.75,35],[.8,150],[.85,160],[.9,150],[.97,155],[1,8]];
    const LE: [number, number][] = [[0,6],[.125,16],[.25,6],[.3,8],[.5,8],[.55,-80],[.75,-80],[.8,20],[.85,10],[.9,25],[.97,15],[1,6]];
    const LL: [number, number][] = [[0,0],[.0625,22],[.125,0],[.1875,22],[.25,0],[.3125,6],[.375,0],[.4375,6],[.5,0],[.75,0],[.76,0],[.81,32],[.86,6],[.91,32],[.97,6],[1,0]];
    const RL: [number, number][] = [[0,0],[.0625,0],[.125,22],[.1875,0],[.25,22],[.3125,0],[.375,6],[.4375,0],[.5,6],[.5625,0],[.625,35],[.6875,35],[.75,0],[.76,0],[.81,32],[.86,6],[.91,32],[.97,6],[1,0]];
    const arm = (x: number, sg: number, sh: [number, number][], el: [number, number][], thumb: boolean) => (
      <g transform={`translate(${x} 84)`}>
        <g>{rotAnim(sh, sg)}
          <line x1="0" y1="0" x2="0" y2="13" stroke="#2fb7c9" strokeWidth="5" strokeLinecap="round" />
          <g transform="translate(0 13)">
            <g>{rotAnim(el, sg)}
              <line x1="0" y1="0" x2="0" y2="12" stroke="#2fb7c9" strokeWidth="4.4" strokeLinecap="round" />
              <circle cx="0" cy="12" r="5" fill="url(#btL)" stroke="#d8fff0" strokeWidth=".8" />
              {thumb && <g {...vis(2)}>{win(2)}<rect x="2" y="9.8" width="6.5" height="3.8" rx="1.9" fill="url(#btL)" stroke="#d8fff0" strokeWidth=".8" /></g>}
            </g>
            <circle cx="0" cy="0" r="3.1" fill="#12304a" stroke={P} strokeWidth="1.1" />
          </g>
        </g>
      </g>
    );
    const leg = (x: number, sg: number, fr: [number, number][]) => (
      <g transform={`translate(${x} 111)`}>
        <g>{rotAnim(fr, sg)}
          <line x1="0" y1="0" x2="0" y2="9" stroke="#1c4b6b" strokeWidth="5" strokeLinecap="round" />
          <g transform="translate(0 9)">
            <g>{rotAnim(fr, -2 * sg)}
              <line x1="0" y1="0" x2="0" y2="9" stroke="#1c4b6b" strokeWidth="4.6" strokeLinecap="round" />
              <g transform="translate(0 9)">
                <g>{rotAnim(fr, sg)}
                  <rect x="-8" y="-3" width="16" height="9" rx="4.5" fill="url(#btA)" stroke="#e5d0ff" strokeWidth="1" />
                  <rect x="-8" y="2.6" width="16" height="3.4" rx="1.7" fill="#3d1f8a" />
                  <line x1="-5" y1="-.2" x2="-1" y2="-.2" stroke="#fff" strokeOpacity=".45" strokeWidth="1.2" strokeLinecap="round" />
                </g>
              </g>
            </g>
            <circle cx="0" cy="0" r="2.8" fill="#12304a" stroke={P} strokeWidth="1" />
          </g>
        </g>
        <circle cx="0" cy="0" r="3.3" fill="#12304a" stroke={P} strokeWidth="1.1" />
      </g>
    );
    return box(<>
      <line x1="30" y1="147" x2="210" y2="147" stroke={P} strokeOpacity=".2" strokeWidth="1" strokeLinecap="round" /><ellipse cx="120" cy="146.5" rx="30" ry="3.5" fill={P} fillOpacity=".15">{m && <animate attributeName="rx" values="30;26;32;30" keyTimes="0;.4;.7;1" dur=".8s" repeatCount="indefinite" />}</ellipse>
      <g transform="translate(120 150)">
       <g>
        {m && <animateTransform attributeName="transform" type="scale" values="1 1;1.06 .94;.97 1.04;1 1" keyTimes="0;.4;.7;1" calcMode="spline" keySplines=".3 0 .7 1;.3 0 .7 1;.3 0 .7 1" dur=".8s" repeatCount="indefinite" />}
        <g>
         {m && <animateTransform attributeName="transform" type="scale" values={popV.join(";")} keyTimes={popT.join(";")} dur="8s" repeatCount="indefinite" />}
         <g>
          {m && <animateTransform attributeName="transform" type="translate" values="0 0;0 0;0 -16;0 0;0 -16;0 0" keyTimes="0;.76;.81;.86;.91;1" calcMode="spline" keySplines="0 0 1 1;.2 .7 .4 1;.6 0 .8 .3;.2 .7 .4 1;.6 0 .8 .3" dur="8s" repeatCount="indefinite" />}
          <g>
           {m && <animateTransform attributeName="transform" type="rotate" values="-2.5 0 -5;3 0 -5;-2.5 0 -5" keyTimes="0;.5;1" calcMode="spline" keySplines=".4 0 .6 1;.4 0 .6 1" dur="1.6s" repeatCount="indefinite" />}
          <g transform="translate(-100 -140)">
            <defs>
              <linearGradient id="btH" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a4278" /><stop offset="1" stopColor="#0c1530" /></linearGradient>
              <linearGradient id="btB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1f5d7a" /><stop offset="1" stopColor="#0b1b30" /></linearGradient>
              <linearGradient id="btA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c28bff" /><stop offset="1" stopColor="#6a3fd0" /></linearGradient>
              <radialGradient id="btO" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#f2fff8" /><stop offset="1" stopColor="#3dffa0" /></radialGradient>
              <radialGradient id="btL" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#eaffff" /><stop offset="1" stopColor="#12b8b0" /></radialGradient>
            </defs>
            <line x1="100" y1="21" x2="100" y2="31" stroke={P} strokeWidth="2.5" strokeLinecap="round" />
            <rect x="95" y="29" width="10" height="3.4" rx="1.7" fill="#12304a" stroke={P} strokeWidth=".9" />
            <circle cx="100" cy="18" r="8" fill={G} fillOpacity=".18">{m && <animate attributeName="r" values="6;10;6" dur="1.8s" repeatCount="indefinite" />}</circle>
            <circle cx="100" cy="18" r="4.6" fill="url(#btO)" stroke="#d8fff0" strokeWidth=".8">{m && <animate attributeName="opacity" values="1;.55;1" dur="1.8s" repeatCount="indefinite" />}</circle>
            <rect x="64" y="42" width="12" height="20" rx="6" fill="url(#btA)" stroke="#e5d0ff" strokeWidth="1" /><rect x="124" y="42" width="12" height="20" rx="6" fill="url(#btA)" stroke="#e5d0ff" strokeWidth="1" />
            <circle cx="70" cy="52" r="2.2" fill="#f3e8ff" /><circle cx="130" cy="52" r="2.2" fill="#f3e8ff" />
            {[47, 57].map((y) => <g key={y}><line x1="67" y1={y} x2="73" y2={y} stroke="#f3e8ff" strokeOpacity=".55" strokeWidth="1.2" strokeLinecap="round" /><line x1="127" y1={y} x2="133" y2={y} stroke="#f3e8ff" strokeOpacity=".55" strokeWidth="1.2" strokeLinecap="round" /></g>)}
            <rect x="96" y="70" width="8" height="7" rx="2" fill="#12304a" stroke={P} strokeWidth="1.2" />
            <rect x="74" y="29" width="52" height="43" rx="17" fill="url(#btH)" stroke={P} strokeWidth="2.2" />
            <path d="M82,36 Q90,31 102,31" fill="none" stroke="#ffffff" strokeOpacity=".35" strokeWidth="2.2" strokeLinecap="round" />
            <rect x="81" y="37" width="38" height="30" rx="11" fill="#040916" stroke={P} strokeOpacity=".6" strokeWidth="1.4" />
            <circle cx="87" cy="59" r="3.6" fill="#ff6b9d" fillOpacity=".28" /><circle cx="113" cy="59" r="3.6" fill="#ff6b9d" fillOpacity=".28" />
            {[[79, 35], [121, 35], [79, 66], [121, 66]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.5" fill="#12304a" stroke={P} strokeWidth=".8" />)}
            {[92, 100, 108].map((x, i) => <circle key={x} cx={x} cy="69.6" r="1.2" fill={i === 1 ? "#ffd24a" : G}>{m && <animate attributeName="opacity" values="1;.2;1" dur="1.5s" begin={`${i * 0.5}s`} repeatCount="indefinite" />}</circle>)}
            {[41, 45, 49, 53, 57, 61, 65].map((y) => <line key={y} x1="83" y1={y} x2="117" y2={y} stroke="#9ff" strokeOpacity=".05" strokeWidth="1" />)}
            <path d="M85,41 Q89,38.8 97,38.6" fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="1.6" strokeLinecap="round" />

            {/* eyes */}
            <g {...vis(0)}>{win(0)}{[90, 110].map((x) => <ellipse key={x} cx={x} cy="49" rx="5" ry="6" fill={G}>{m && <animate attributeName="ry" values="6;6;.6;6;6" keyTimes="0;.9;.94;.97;1" dur="1.6s" repeatCount="indefinite" />}</ellipse>)}</g>
            <g {...vis(1)}>{win(1)}{[90, 110].map((x) => <text key={x} x={x} y="55" textAnchor="middle" fontSize="15" fill="#ff6b9d">♥</text>)}<circle cx="82" cy="60" r="3.5" fill="#ff6b9d" fillOpacity=".35" /><circle cx="118" cy="60" r="3.5" fill="#ff6b9d" fillOpacity=".35" /></g>
            <g {...vis(2)}>{win(2)}<path d="M84,50 Q90,44 96,50" fill="none" stroke={G} strokeWidth="2.5" strokeLinecap="round" /><ellipse cx="110" cy="49" rx="5" ry="6" fill={G} /></g>
            <g {...vis(3)}>{win(3)}{[90, 110].map((x) => <g key={x}><circle cx={x} cy="49" r="7.5" fill={G} /><circle cx={x} cy="49" r="2.6" fill="#0b1226" /></g>)}</g>

            <g {...vis(0)}>{win(0)}<path d="M85,42.5 Q90,40.2 95,42.5" fill="none" stroke={G} strokeWidth="1.8" strokeLinecap="round" /><path d="M105,42.5 Q110,40.2 115,42.5" fill="none" stroke={G} strokeWidth="1.8" strokeLinecap="round" /></g>
            <g {...vis(1)}>{win(1)}<path d="M84,42 Q90,38 96,42" fill="none" stroke="#ff6b9d" strokeWidth="1.8" strokeLinecap="round" /><path d="M104,42 Q110,38 116,42" fill="none" stroke="#ff6b9d" strokeWidth="1.8" strokeLinecap="round" /></g>
            <g {...vis(2)}>{win(2)}<path d="M104,41 Q110,37.5 116,41" fill="none" stroke={G} strokeWidth="1.8" strokeLinecap="round" /><path d="M84,46 Q90,43 96,45" fill="none" stroke={G} strokeWidth="1.8" strokeLinecap="round" /></g>
            <g {...vis(3)}>{win(3)}<path d="M84,40.5 Q90,37.5 96,40.5" fill="none" stroke="#ffd24a" strokeWidth="1.8" strokeLinecap="round" /><path d="M104,40.5 Q110,37.5 116,40.5" fill="none" stroke="#ffd24a" strokeWidth="1.8" strokeLinecap="round" /></g>
            {/* mouth */}
            <g {...vis(0)}>{win(0)}<path d="M90,60 Q100,69 110,60" fill="none" stroke={G} strokeWidth="2" strokeLinecap="round" /></g>
            <g {...vis(1)}>{win(1)}<path d="M89,59 Q100,75 111,59 Z" fill={G} /></g>
            <g {...vis(2)}>{win(2)}<path d="M91,61 Q100,67 112,58" fill="none" stroke={G} strokeWidth="2" strokeLinecap="round" /></g>
            <g {...vis(3)}>{win(3)}<ellipse cx="100" cy="63" rx="4.5" ry="5.5" fill={G} /></g>

            <rect x="80" y="76" width="40" height="36" rx="13" fill="url(#btB)" stroke={P} strokeWidth="2.2" />
            <path d="M86,81 Q92,78 100,78" fill="none" stroke="#ffffff" strokeOpacity=".3" strokeWidth="2" strokeLinecap="round" />
            <rect x="88" y="85" width="24" height="19" rx="7" fill="#040916" stroke={P} strokeOpacity=".55" strokeWidth="1.2" />
            {[94, 100, 106].map((x, i) => <circle key={x} cx={x} cy="88" r="1.3" fill={["#ff6b9d", "#ffd24a", G][i]}>{m && <animate attributeName="opacity" values=".3;1;.3" dur="1.2s" begin={`${i * 0.4}s`} repeatCount="indefinite" />}</circle>)}
            <text x="100" y="99.5" textAnchor="middle" fontSize="13" fill="#ff6b9d">♥{m && <animate attributeName="fontSize" values="13;15.5;13;14.5;13" keyTimes="0;.12;.25;.37;1" dur="1.2s" repeatCount="indefinite" />}</text>
            <rect x="84" y="104.5" width="32" height="3.2" rx="1.6" fill="#12304a" stroke={P} strokeOpacity=".7" strokeWidth=".8" />
            {[[85.5, 81], [114.5, 81], [85.5, 100], [114.5, 100]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" fill="#12304a" stroke={P} strokeWidth=".8" />)}
            <circle cx="80" cy="84" r="4.6" fill="#12304a" stroke={P} strokeWidth="1.3" /><circle cx="120" cy="84" r="4.6" fill="#12304a" stroke={P} strokeWidth="1.3" />

            {/* jointed arms: shoulder + elbow rotate, hands follow */}
            {arm(80, 1, LS, LE, false)}
            {arm(120, -1, RS, RE, true)}
            {/* jointed legs: hip + knee rotate, boots stay flat */}
            {leg(91, 1, LL)}
            {leg(109, -1, RL)}
          </g>
          </g>
         </g>
        </g>
       </g>
      </g>
      {m && <g>{[0, 1, 2].map((i) => burst(1, i, 100 + i * 20, "#ff6b9d", "♥"))}{[0, 1, 2].map((i) => burst(3, i, 90 + i * 30, "#ffd24a", "★"))}</g>}
      {m && [0, 1, 2].map((i) => <g key={i} opacity="0"><text x={52 + i * 70} y="100" fontSize="11" textAnchor="middle" fill={i === 1 ? G : "#ffd24a"}>✦</text><animate attributeName="opacity" values="0;0;1;0;0" keyTimes="0;.74;.82;.92;1" dur="8s" begin={`${i * 0.15}s`} repeatCount="indefinite" /></g>)}
    </>);
  }
  if (kind === "paper") return box(<>
    <path d="M72,14 H154 L172,32 V146 H72 Z" fill="rgba(255,255,255,.05)" stroke={P} strokeOpacity=".75" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M154,14 V32 H172" fill="none" stroke={P} strokeOpacity=".75" strokeWidth="1.5" />
    <rect x="84" y="24" width="54" height="5" rx="2.5" fill={P} />
    {[[38, 76], [46, 70], [54, 76], [62, 48]].map(([y, w]) => <rect key={y} x="84" y={y} width={w} height="3" rx="1.5" fill="rgba(255,255,255,.3)" />)}
    <line x1="84" y1="110" x2="160" y2="110" stroke="rgba(255,255,255,.3)" />
    {[14, 22, 18, 30, 38].map((h, i) => <rect key={i} x={88 + i * 14} y={110 - h} width="9" height={h} rx="2" fill={i === 4 ? "#ffd24a" : P} fillOpacity={i === 4 ? 1 : 0.7}>{m && <animate attributeName="height" values={`2;${h};${h}`} keyTimes="0;.4;1" dur="4.5s" begin={`${i * 0.2}s`} repeatCount="indefinite" />}{m && <animate attributeName="y" values={`108;${110 - h};${110 - h}`} keyTimes="0;.4;1" dur="4.5s" begin={`${i * 0.2}s`} repeatCount="indefinite" />}</rect>)}
    {[[118, 70], [126, 62], [134, 40]].map(([y, w]) => <rect key={y} x="84" y={y} width={w} height="3" rx="1.5" fill="rgba(255,255,255,.22)" />)}
    <text x="146" y="139" fontSize="9.5" fill={G} fontFamily="ui-monospace,monospace">[1]</text>
    <g>
      {m && <animateTransform attributeName="transform" type="translate" values="0 0;26 18;-10 28;0 0" dur="7s" repeatCount="indefinite" />}
      <circle cx="112" cy="66" r="15" fill="rgba(255,210,74,.08)" stroke="#ffd24a" strokeWidth="2.5" />
      <line x1="123" y1="77" x2="136" y2="90" stroke="#ffd24a" strokeWidth="4" strokeLinecap="round" />
    </g>
  </>);
  if (kind === "bars") return box(<>
    {[0.9, 0.75, 0.62, 0.5, 0.36, 0.24].map((v, i) => { const h = v * 110; return <rect key={i} x={26 + i * 33} y={134 - h} width="22" height={h} rx="5" fill={i === 0 ? P : "rgba(255,255,255,.18)"}>{m && <><animate attributeName="height" values={`${h * 0.35};${h};${h}`} keyTimes="0;.4;1" dur="4.5s" begin={`${i * 0.15}s`} repeatCount="indefinite" /><animate attributeName="y" values={`${134 - h * 0.35};${134 - h};${134 - h}`} keyTimes="0;.4;1" dur="4.5s" begin={`${i * 0.15}s`} repeatCount="indefinite" /></>}</rect>; })}
    <line x1="14" y1="136" x2="226" y2="136" stroke="rgba(255,255,255,.25)" />
  </>);
  return box(<>
    <g>{m && <animateTransform attributeName="transform" type="translate" from="0 0" to="-120 0" dur="3.5s" repeatCount="indefinite" />}
      <path d="M0,84 H20 L30,84 L38,48 L50,120 L58,84 H100 L110,84 L118,62 L126,84 H160 L170,84 L178,48 L190,120 L198,84 H240 L250,84 L258,48 L270,120 L278,84 H320 L330,84 L338,62 L346,84 H360" fill="none" stroke={P} strokeWidth="2.5" strokeLinejoin="round" /></g>
    <rect x="0" y="0" width="30" height="160" fill="url(#svfadeL)" /><rect x="210" y="0" width="30" height="160" fill="url(#svfadeR)" />
    <defs><linearGradient id="svfadeL"><stop offset="0" stopColor="#0a1020" /><stop offset="1" stopColor="#0a1020" stopOpacity="0" /></linearGradient><linearGradient id="svfadeR"><stop offset="0" stopColor="#0a1020" stopOpacity="0" /><stop offset="1" stopColor="#0a1020" /></linearGradient></defs>
  </>);
}

/* ---------- count-up numbers (runs once when scrolled into view) ---------- */
export function CountUp({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null); const [txt, setTxt] = useState(value);
  useEffect(() => {
    const m = /^(\D*)([\d,]*\.?\d+)(.*)$/.exec(value); const el = ref.current;
    if (!m || !el || still()) { setTxt(value); return; }
    const target = Number(m[2]!.replace(/,/g, "")), dec = (m[2]!.split(".")[1] ?? "").length, comma = m[2]!.includes(",");
    const fmt = (n: number) => { const s = n.toFixed(dec); return comma ? Number(s).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : s; };
    setTxt(m[1]! + fmt(0) + m[3]!);
    let raf = 0; const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return; io.disconnect(); const s = performance.now();
      const step = (n: number) => { const k = Math.min(1, (n - s) / 1300), v = target * (1 - Math.pow(1 - k, 3)); setTxt(m[1]! + fmt(v) + m[3]!); if (k < 1) raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step);
    }, { threshold: 0.4 });
    io.observe(el); return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value]);
  return <span ref={ref}>{txt}</span>;
}

/* ---------- site-wide backdrop: a slow constellation of network nodes with packets travelling between them ---------- */
export function NetBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return; const ctx = c.getContext("2d"); if (!ctx) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1); let W = 0, H = 0;
    type N = { x: number; y: number; vx: number; vy: number };
    let nodes: N[] = []; const pk: { a: number; b: number; u: number; s: number }[] = [];
    const seed = () => { pk.length = 0; W = innerWidth; H = innerHeight; c.width = W * dpr; c.height = H * dpr; const n = Math.round(Math.min(46, Math.max(18, W * H / 32000))); nodes = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .12, vy: (Math.random() - .5) * .12 })); };
    seed(); addEventListener("resize", seed);
    let raf = 0, pc = "#00d8c8", f = 0, last = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden || now - last < 33) return; last = now; // ~30 fps is plenty for slow drift
      if (f++ % 120 === 0) pc = css("--primary", pc);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      for (const n of nodes) { n.x += n.vx; n.y += n.vy; if (n.x < -20) n.x = W + 20; if (n.x > W + 20) n.x = -20; if (n.y < -20) n.y = H + 20; if (n.y > H + 20) n.y = -20; }
      const D = 190; ctx.lineWidth = 1;
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) { const dx = nodes[i]!.x - nodes[j]!.x, dy = nodes[i]!.y - nodes[j]!.y, d = Math.hypot(dx, dy); if (d < D) { ctx.globalAlpha = (1 - d / D) * 0.22; ctx.strokeStyle = pc; ctx.beginPath(); ctx.moveTo(nodes[i]!.x, nodes[i]!.y); ctx.lineTo(nodes[j]!.x, nodes[j]!.y); ctx.stroke(); if (pk.length < 7 && Math.random() < 0.0012) pk.push({ a: i, b: j, u: 0, s: 0.006 + Math.random() * 0.006 }); } }
      ctx.fillStyle = pc; for (const n of nodes) { ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(n.x, n.y, 1.8, 0, 7); ctx.fill(); }
      for (let k = pk.length - 1; k >= 0; k--) { const p = pk[k]!; p.u += p.s; const A = nodes[p.a], B = nodes[p.b]; if (!A || !B) { pk.splice(k, 1); continue; } if (p.u >= 1 || Math.hypot(A.x - B.x, A.y - B.y) > D) { pk.splice(k, 1); continue; } ctx.globalAlpha = 0.9; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(A.x + (B.x - A.x) * p.u, A.y + (B.y - A.y) * p.u, 2.2, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
    };
    if (!still()) raf = requestAnimationFrame(frame); else frame(100);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", seed); };
  }, []);
  return <canvas ref={ref} className="fx-net" aria-hidden="true" />;
}

/* ---------- scroll reveal: cards and headings below the fold fade up once as they enter view ---------- */
export function FxReveal() {
  useEffect(() => {
    if (still() || !("IntersectionObserver" in window)) return;
    const SEL = ".nm-card,.glass-card,.glass-panel-bright,.home-panel,.hp-card,.ld-card,.ld-step,.ld-head,.ph-stats>div,.qa-card,.faq-item,.noc-card,.nk,.rt-card,.section-title,.cs-block";
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting || e.boundingClientRect.bottom < 0) { const t = e.target as HTMLElement; t.dataset.fx = "1"; io.unobserve(t); setTimeout(() => { t.style.transitionDelay = ""; }, 1400); } }, { threshold: 0.08, rootMargin: "0px 0px -6% 0px" });
    let timer = 0;
    const scan = () => {
      let i = 0;
      document.querySelectorAll<HTMLElement>(SEL).forEach((el) => {
        if (el.dataset.fx) return; const r = el.getBoundingClientRect();
        if (r.top > innerHeight * 0.92) { el.dataset.fx = "0"; el.style.transitionDelay = (i++ % 4) * 70 + "ms"; io.observe(el); } else el.dataset.fx = "1";
      });
    };
    const mo = new MutationObserver(() => { clearTimeout(timer); timer = window.setTimeout(scan, 120); });
    mo.observe(document.body, { childList: true, subtree: true }); scan();
    const safety = window.setInterval(() => document.querySelectorAll<HTMLElement>('[data-fx="0"]').forEach((el) => { const r = el.getBoundingClientRect(); if (r.top < innerHeight) el.dataset.fx = "1"; }), 1500);
    return () => { io.disconnect(); mo.disconnect(); clearInterval(safety); };
  }, []);
  return null;
}
