import { useEffect, useRef, useState } from "react";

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
const CITIES: [number, number][] = [[40.7, -74], [51.5, -0.1], [50.1, 8.7], [1.35, 103.8], [35.7, 139.7], [-33.9, 151.2], [-23.5, -46.6], [37.8, -122.4], [25.2, 55.3], [19.1, 72.9]];
const PAIRS: [number, number][] = [[0, 1], [1, 2], [2, 8], [8, 9], [9, 3], [3, 4], [4, 7], [7, 0], [0, 6], [3, 5], [1, 6], [2, 4]];
const vec = (la: number, lo: number): [number, number, number] => { const p = la * Math.PI / 180, l = lo * Math.PI / 180; return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)]; };

export function GlobeViz({ className = "" }: { className?: string }) {
  const { ref, vis } = useVisible<HTMLCanvasElement>();
  useEffect(() => {
    const c = ref.current; if (!c) return; const ctx = c.getContext("2d"); if (!ctx) return;
    const N = 900, pts: [number, number, number][] = []; for (let i = 0; i < N; i++) { const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * 2.399963; pts.push([Math.cos(th) * r, y, Math.sin(th) * r]); }
    const nodes = CITIES.map(([a, b]) => vec(a, b));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => { const r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, r.height * dpr); };
    resize(); window.addEventListener("resize", resize);
    let raf = 0, pc = "#00d8c8", rc = "#ff4d6d", ac = "#9b5de5", f = 0; const t0 = performance.now(); const tilt = 0.38;
    const rot = (v: readonly number[], a: number) => { const x = v[0]! * Math.cos(a) - v[2]! * Math.sin(a), z0 = v[0]! * Math.sin(a) + v[2]! * Math.cos(a); const y = v[1]! * Math.cos(tilt) - z0 * Math.sin(tilt), z = v[1]! * Math.sin(tilt) + z0 * Math.cos(tilt); return [x, y, z] as const; };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!vis.current) return;
      if (f++ % 90 === 0) { pc = css("--primary", pc); ac = css("--accent-purple", ac); }
      const w = c.width, h = c.height, R = Math.min(w, h) * 0.36, cx = w / 2, cy = h / 2, t = still() ? 0 : now - t0, a = t * 0.00016 - 1.2;
      ctx.clearRect(0, 0, w, h);
      const g = ctx.createRadialGradient(cx, cy, R * 0.55, cx, cy, R * 1.35); g.addColorStop(0, pc + "00"); g.addColorStop(0.72, pc + "30"); g.addColorStop(1, pc + "00"); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      const body = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R); body.addColorStop(0, "rgba(20,34,70,.65)"); body.addColorStop(1, "rgba(4,8,22,.9)");
      ctx.fillStyle = body; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
      ctx.strokeStyle = pc; ctx.globalAlpha = 0.35; ctx.lineWidth = dpr; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
      ctx.fillStyle = pc;
      for (const p of pts) { const q = rot(p, a); if (q[2] <= 0) continue; ctx.globalAlpha = 0.18 + q[2] * 0.5; const s = (0.7 + q[2] * 1.1) * dpr; ctx.fillRect(cx + q[0] * R, cy - q[1] * R, s, s); }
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
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, [ref, vis]);
  return <canvas ref={ref} className={"gv " + className} aria-label="Rotating globe showing network traffic between sites" role="img" />;
}

/* ---------- per-page signature animations (SVG, loop smoothly) ---------- */
export type Kind = "radar" | "layers" | "spike" | "shield" | "botnet" | "bars" | "pulse" | "topo" | "terminal" | "orbit" | "globe" | "network" | "bot" | "paper";
const P = "var(--primary)", R = "#ff4d6d", G = "#3dffa0";

export function SigViz({ kind }: { kind: Kind }) {
  const m = !still();
  const box = (children: React.ReactNode) => <svg className="sv" viewBox="0 0 240 160" role="img" aria-hidden="true">{children}</svg>;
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
    <line x1="14" y1="96" x2="226" y2="96" stroke={R} strokeDasharray="4 4" strokeOpacity=".7" /><text x="226" y="90" textAnchor="end" fontSize="9" fill={R}>limit</text>
    <path d="M14,122 L50,118 L80,121 L100,60 L120,22 L140,30 L160,94 L190,100 L226,98" fill="none" stroke={P} strokeWidth="2.5" strokeLinejoin="round" pathLength="100" strokeDasharray="100">{m && <animate attributeName="stroke-dashoffset" values="100;0;0;-100" keyTimes="0;.5;.8;1" dur="6s" repeatCount="indefinite" />}</path>
    <path d="M14,122 L50,118 L80,121 L100,60 L120,22 L140,30 L160,94 L190,100 L226,98 V140 H14Z" fill={P} fillOpacity=".12" />
  </>);
  if (kind === "shield") return box(<>
    <path d="M120,26 L168,44 V84 C168,112 148,130 120,142 C92,130 72,112 72,84 V44 Z" fill="rgba(255,255,255,.04)" stroke={G} strokeWidth="2" />
    <path d="M102,84 l14,14 l26,-30" fill="none" stroke={G} strokeWidth="3" strokeLinecap="round" />
    {m && ["<script>", "' OR 1=1", "onerror=", "../etc"].map((t, i) => <text key={t} y={50 + i * 24} fontSize="10" fill={R} fontFamily="ui-monospace,monospace">{t}<animate attributeName="x" values="0;60" dur="3.2s" begin={`${i * 0.8}s`} repeatCount="indefinite" /><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.15;.8;1" dur="3.2s" begin={`${i * 0.8}s`} repeatCount="indefinite" /></text>)}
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
  if (kind === "bot") return box(<>
    <ellipse cx="160" cy="124" rx="26" ry="4" fill="#ffd24a" fillOpacity=".18" />
    <g>
      {m && <animateTransform attributeName="transform" type="translate" values="0 0;0 -4;0 0" dur="3.2s" repeatCount="indefinite" />}
      <circle cx="160" cy="96" r="28" fill="#ffd24a" fillOpacity=".12">{m && <animate attributeName="r" values="24;34;24" dur="2.6s" repeatCount="indefinite" />}</circle>
      <line x1="100" y1="22" x2="100" y2="32" stroke={P} strokeWidth="2" />
      <circle cx="100" cy="19" r="4" fill={G}>{m && <animate attributeName="opacity" values="1;.3;1" dur="1.8s" repeatCount="indefinite" />}</circle>
      <rect x="70" y="44" width="6" height="14" rx="3" fill={P} /><rect x="124" y="44" width="6" height="14" rx="3" fill={P} />
      <rect x="76" y="32" width="48" height="38" rx="12" fill="#0b1226" stroke={P} strokeWidth="2" />
      {[90, 110].map((x) => <ellipse key={x} cx={x} cy="49" rx="5" ry="6" fill={G}>{m && <animate attributeName="ry" values="6;6;.6;6;6" keyTimes="0;.9;.94;.97;1" dur="4s" repeatCount="indefinite" />}</ellipse>)}
      <path d="M91,60 Q100,67 109,60" fill="none" stroke={G} strokeWidth="2" strokeLinecap="round" />
      <rect x="82" y="74" width="36" height="34" rx="9" fill="#0b1226" stroke={P} strokeWidth="2" />
      <circle cx="100" cy="91" r="4.5" fill={P}>{m && <animate attributeName="opacity" values="1;.4;1" dur="2s" repeatCount="indefinite" />}</circle>
      <path d="M82,84 L70,100" stroke={P} strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M118,84 L152,84" stroke={P} strokeWidth="3" strokeLinecap="round" fill="none" />
      <rect x="88" y="108" width="8" height="12" rx="3" fill={P} /><rect x="104" y="108" width="8" height="12" rx="3" fill={P} />
      <g transform="translate(160 98)">
        <path d="M-5,-14 a5,5 0 0 1 10,0" fill="none" stroke="#ffd24a" strokeWidth="2" />
        <rect x="-8" y="-12" width="16" height="4" rx="1.5" fill="#ffd24a" />
        <rect x="-8" y="-8" width="16" height="22" rx="3" fill="rgba(255,210,74,.22)" stroke="#ffd24a" strokeWidth="1.8" />
        <ellipse cx="0" cy="3" rx="3" ry="6" fill="#ffd24a">{m && <animate attributeName="ry" values="6;4.5;6.5;6" dur="1.3s" repeatCount="indefinite" />}</ellipse>
        <rect x="-9" y="14" width="18" height="3" rx="1.5" fill="#ffd24a" />
      </g>
      {m && [0, 1, 2].map((i) => <circle key={i} cx={150 + i * 10} cy="80" r="1.6" fill="#ffd24a"><animate attributeName="cy" values="82;52" dur="2.8s" begin={`${i * 0.9}s`} repeatCount="indefinite" /><animate attributeName="opacity" values="0;1;0" dur="2.8s" begin={`${i * 0.9}s`} repeatCount="indefinite" /></circle>)}
    </g>
  </>);
  if (kind === "paper") return box(<>
    <path d="M72,14 H154 L172,32 V146 H72 Z" fill="rgba(255,255,255,.05)" stroke={P} strokeOpacity=".75" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M154,14 V32 H172" fill="none" stroke={P} strokeOpacity=".75" strokeWidth="1.5" />
    <rect x="84" y="24" width="54" height="5" rx="2.5" fill={P} />
    {[[38, 76], [46, 70], [54, 76], [62, 48]].map(([y, w]) => <rect key={y} x="84" y={y} width={w} height="3" rx="1.5" fill="rgba(255,255,255,.3)" />)}
    <line x1="84" y1="110" x2="160" y2="110" stroke="rgba(255,255,255,.3)" />
    {[14, 22, 18, 30, 38].map((h, i) => <rect key={i} x={88 + i * 14} y={110 - h} width="9" height={h} rx="2" fill={i === 4 ? "#ffd24a" : P} fillOpacity={i === 4 ? 1 : 0.7}>{m && <animate attributeName="height" values={`2;${h};${h}`} keyTimes="0;.4;1" dur="4.5s" begin={`${i * 0.2}s`} repeatCount="indefinite" />}{m && <animate attributeName="y" values={`108;${110 - h};${110 - h}`} keyTimes="0;.4;1" dur="4.5s" begin={`${i * 0.2}s`} repeatCount="indefinite" />}</rect>)}
    {[[118, 70], [126, 62], [134, 40]].map(([y, w]) => <rect key={y} x="84" y={y} width={w} height="3" rx="1.5" fill="rgba(255,255,255,.22)" />)}
    <text x="146" y="139" fontSize="8" fill={G} fontFamily="ui-monospace,monospace">[1]</text>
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
