/* Legends that match each game's own artwork (the shared OrbKey only shows the glowing orbs). */
import type { ReactNode } from "react";

/* Live Gauntlet: a small envelope with the same seal the canvas draws */
export function Env({ c, seal }: { c: string; seal: ReactNode }) {
  return (
    <svg viewBox="-14 -12 28 24" aria-hidden="true">
      <rect x="-11" y="-7.5" width="22" height="15" rx="2.4" fill="#0c1a38" stroke={c} strokeWidth="1.5" />
      <path d="M-10,-6.5 L0,1 L10,-6.5" fill="none" stroke={c} strokeWidth="1.2" opacity=".85" />
      <circle cx="5.5" cy="3" r="4.6" fill={c} stroke="#fff" strokeOpacity=".9" strokeWidth=".8" />
      <g transform="translate(5.5 3)">{seal}</g>
    </svg>
  );
}
const hexPts = (r: number) => Array.from({ length: 6 }, (_, i) => `${(Math.cos(i * 1.0472) * r).toFixed(1)},${(Math.sin(i * 1.0472) * r).toFixed(1)}`).join(" ");
const starPts = (r1: number, r2: number) => Array.from({ length: 16 }, (_, i) => { const a = i * 0.3927, r = i % 2 ? r2 : r1; return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`; }).join(" ");
const SEALS: Record<string, ReactNode> = {
  ok: <path d="M-2.2,0.2 L-0.6,1.9 L2.4,-1.8" fill="none" stroke="#04210f" strokeWidth="1.4" strokeLinecap="round" />,
  sql: <polygon points="2.6,0 -2,-1.9 -0.7,0 -2,1.9" fill="#1a0510" />,
  xss: <polygon points="0,-2.6 2.6,2 -2.6,2" fill="#1a0510" />,
  flood: <polygon points={starPts(3, 1.5)} fill="#1a0510" />,
  cookie: <polygon points={hexPts(2.6)} fill="#1a0510" />,
};
export function EnvKey({ items }: { items: [string, string, string][] }) {
  return (
    <div className="orb-key" aria-label="Traffic key">
      {items.map(([k, label, c]) => <span key={k}><Env c={c} seal={SEALS[k]} />{label}</span>)}
    </div>
  );
}

/* Firewall Siege: the same six craft the canvas draws, as small icons for the control buttons */
const pts = (n: number, r1: number, r2: number, off = 0) => Array.from({ length: n * 2 }, (_, i) => { const a = (i / (n * 2)) * 6.2832 + off, r = i % 2 ? r2 : r1; return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`; }).join(" ");
export function EnemyShape({ i, c }: { i: number; c: string }) {
  const o = { stroke: c, strokeWidth: 1.6, strokeLinejoin: "round" as const, fill: "#14070d" };
  switch (i) {
    case 0: return <><path d="M-9,-7 Q0,-11 9,-7 L7.5,2.5 Q0,11.5 -7.5,2.5 Z" {...o} /><path d="M-1.6,-1 L-6,-3.2 L-5.4,0.6 Z M1.6,-1 L6,-3.2 L5.4,0.6 Z" fill={c} /><path d="M-3.4,3.2 Q0,6 3.4,3.2" fill="none" stroke={c} strokeWidth="1.3" /></>;
    case 1: return <><polygon points={pts(8, 10, 7)} {...o} /><circle r="2.8" fill="none" stroke={c} strokeWidth="1.4" /><path d="M-1.2,-6.6 L1,-3.2 L-0.6,-1" fill="none" stroke="#fff" strokeWidth="1.1" /></>;
    case 2: return <path d="M-8,9 L-8,-1 A8,8 0 0 1 8,-1 L8,9 Q6,6.6 4,9 Q2,6.6 0,9 Q-2,6.6 -4,9 Q-6,6.6 -8,9 Z" {...o} />;
    case 3: return <><path d="M0,-11 Q9.5,2 0,9.5 Q-9.5,2 0,-11 Z" {...o} /><ellipse cx="-2.2" cy="1.2" rx="1.5" ry="3.4" fill={c} opacity=".5" /></>;
    case 4: return <><polygon points={pts(10, 11, 6.6)} {...o} /><circle r="2.6" fill={c} /></>;
    default: return <><path d="M0,-7 L9,3 L9,7 L0,0 L-9,7 L-9,3 Z" {...o} /><path d="M0,-12 L7,-4.5 L0,-9 L-7,-4.5 Z" fill={c} opacity=".55" /></>;
  }
}

/* Defend the Server: the same chip and four bugs the canvas draws */
export function BugShape({ k, c }: { k: "chip" | 0 | 1 | 2 | 3; c: string }) {
  const o = { stroke: c, strokeWidth: 1.5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const, fill: "#12060a" };
  const l = { stroke: c, strokeWidth: 1.2, strokeLinecap: "round" as const, fill: "none" };
  if (k === "chip") return <><rect x="-7.5" y="-7.5" width="15" height="15" rx="2.5" fill="#06261a" stroke={c} strokeWidth="1.5" /><rect x="-2.6" y="-3" width="5.2" height="6" fill={c} /></>;
  if (k === 0) return <><path d="M-3,-4 L-4,-9 M0,-4 L0,-9.5 M3,-4 L4,-9 M-3,4 L-4,9 M0,4 L0,9.5 M3,4 L4,9" {...l} /><ellipse rx="7.5" ry="5" {...o} /><path d="M-7,0 H5" {...l} /><circle cx="8.8" r="2.8" {...o} /><path d="M11,-1.5 Q15,-4.5 13.5,0 M11,1.5 Q15,4.5 13.5,0" {...l} /></>;
  if (k === 1) return <><ellipse cx="-1" cy="-6" rx="8" ry="2.4" fill={c} opacity=".5" transform="rotate(25 -1 -6)" /><ellipse cx="-1" cy="6" rx="8" ry="2.4" fill={c} opacity=".5" transform="rotate(-25 -1 6)" /><ellipse rx="9.5" ry="3.2" {...o} /><circle cx="10" r="2.5" {...o} /><path d="M-2,2 L-6,7 L-11,4 M-2,-2 L-6,-7 L-11,-4" {...l} /></>;
  if (k === 2) return <><path d="M0,0 L-5,-8 L-9,-12 M0,0 L-1,-9 L-2,-13 M0,0 L3,-8 L6,-12 M0,0 L8,-7 L12,-8 M0,0 L-5,8 L-9,12 M0,0 L-1,9 L-2,13 M0,0 L3,8 L6,12 M0,0 L8,7 L12,8" {...l} /><circle cx="-1.5" r="5" {...o} /><circle cx="5" r="2.8" {...o} /></>;
  return <><path d="M1.5,0 L-5,-11 L-9,-4.5 Z M1.5,0 L-5,11 L-9,4.5 Z" {...o} /><circle cx="-5.5" cy="-5.5" r="1.7" fill={c} /><circle cx="-5.5" cy="5.5" r="1.7" fill={c} /><ellipse rx="5.5" ry="2" {...o} /><path d="M5,-1 Q9,-4.5 11.5,-2.5 M5,1 Q9,4.5 11.5,2.5" {...l} /></>;
}
export function BugKey({ items }: { items: ["chip" | 0 | 1 | 2 | 3, string, string][] }) {
  return (
    <div className="orb-key" aria-label="Traffic key">
      {items.map(([k, label, c]) => <span key={label}><svg viewBox="-14 -14 28 28" aria-hidden="true"><BugShape k={k} c={c} /></svg>{label}</span>)}
    </div>
  );
}

/* Hands-on network: the small protocol cards the canvas draws */
export function ChipKey({ items }: { items: [string, string, string][] }) {
  return (
    <div className="orb-key" aria-label="Traffic key">
      {items.map(([txt, label, c]) => (
        <span key={label}>
          <svg viewBox="-17 -10 34 20" aria-hidden="true"><rect x="-15" y="-7.5" width="30" height="15" rx="3" fill="#0a1630" stroke={c} strokeWidth="1.4" /><path d="M-15,-4.5 a3,3 0 0 1 3,-3 h24 a3,3 0 0 1 3,3 v1 h-30 z" fill={c} />{txt && <text x="0" y="4.6" textAnchor="middle" fontSize="7.4" fontWeight="800" fontFamily="ui-monospace,monospace" fill="#e9f4ff">{txt}</text>}</svg>
          {label}
        </span>
      ))}
    </div>
  );
}
