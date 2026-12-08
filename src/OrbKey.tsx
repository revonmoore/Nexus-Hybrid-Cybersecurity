import type { OrbKind, MiniShape } from "./gritfx";
import { LEVELS } from "./nocTypes";

const hex = (n: number, r: number, off: number) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.2832 + off; return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`; }).join(" ");
const star = (n: number, r1: number, r2: number) => Array.from({ length: n * 2 }, (_, i) => { const a = (i / (n * 2)) * 6.2832, r = i % 2 ? r2 : r1; return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`; }).join(" ");

export function Shape({ k, c }: { k: OrbKind; c: string }) {
  const o = { stroke: "#fff", strokeOpacity: 0.85, strokeWidth: 1, strokeLinejoin: "round" as const };
  switch (k) {
    case "ok": return <><circle r="7" fill={c} {...o} /><circle cx="-2.4" cy="-2.4" r="2" fill="#fff" /><circle cx="9" cy="-3" r="1.4" fill="#fff" /></>;
    case "sqli": return <polygon points="10,0 -7,-6.5 -2.5,0 -7,6.5" fill={c} {...o} />;
    case "xss": return <><polygon points="0,-9 9,7 -9,7" fill={c} {...o} /><rect x="-1" y="-3" width="2" height="6" fill="#1a0830" /><circle cy="5" r="1.2" fill="#1a0830" /></>;
    case "scan": return <><circle r="6" fill="#0a0a14" stroke={c} strokeWidth="2" /><path d="M6,0 A6,6 0 0 0 0,-6" fill="none" stroke="#fff" strokeWidth="2" /><path d="M-11,0 h3 M8,0 h3 M0,-11 v3 M0,8 v3" stroke={c} strokeWidth="1.2" /><circle r="1.6" fill={c} /></>;
    case "dos": return <><polygon points={star(8, 11, 6.5)} fill={c} {...o} /><circle r="2.8" fill="#fff" /></>;
    default: return <><polygon points={hex(6, 9, 0.5236)} fill={c} {...o} /><circle r="4.2" fill="#1a0a05" /><circle r="1.7" fill="#fff" /></>;
  }
}

/* Threat levels 1-5 each get their own silhouette: sphere, radar ring, warning triangle, hexagon, starburst */
export const LV_KIND: Record<number, OrbKind> = { 1: "ok", 2: "scan", 3: "xss", 4: "bot", 5: "dos" };
export function LvIcon({ n, s = 20 }: { n: number; s?: number }) {
  const l = LEVELS[Math.min(5, Math.max(1, n)) - 1]!;
  return <svg className="lvi" width={s} height={s} viewBox="-12 -12 24 24" aria-hidden="true"><Shape k={LV_KIND[l.n]!} c={l.color} /></svg>;
}

/* Small legend so the shapes are easy to read: one icon per traffic type */
export function OrbKey({ items }: { items: [OrbKind, string, string][] }) {
  return (
    <div className="orb-key" aria-label="Traffic key">
      {items.map(([k, label, c]) => <span key={k + label}><svg viewBox="-12 -12 24 24" aria-hidden="true"><Shape k={k} c={c} /></svg>{label}</span>)}
    </div>
  );
}

/* Tiny icon for the Attack Lab buttons: same silhouette the packets use */
export function ShapeIcon({ shape, c }: { shape: MiniShape; c: string }) {
  const f = { fill: c, stroke: "#fff", strokeOpacity: 0.6, strokeWidth: 0.8, strokeLinejoin: "round" as const };
  return (
    <svg className="shape-ico" viewBox="-12 -12 24 24" aria-hidden="true">
      {shape === "dart" && <polygon points="10,0 -6,-5.5 -2,0 -6,5.5" {...f} />}
      {shape === "star" && <polygon points={star(4, 10, 4)} {...f} />}
      {shape === "ring" && <circle r="6" fill="none" stroke={c} strokeWidth="2.6" />}
      {shape === "hex" && <polygon points={hex(6, 8.5, 0)} {...f} />}
      {shape === "diamond" && <polygon points="0,-10 7,0 0,10 -7,0" {...f} />}
      {shape === "tri" && <polygon points="10,0 -6,-7 -6,7" {...f} />}
      {shape === "capsule" && <rect x="-10" y="-3.5" width="20" height="7" rx="3.5" {...f} />}
      {shape === "plus" && <path d="M-2.5,-9 h5 v6.5 h6.5 v5 h-6.5 v6.5 h-5 v-6.5 h-6.5 v-5 h6.5z" {...f} />}
      {shape === "x" && <path transform="rotate(45)" d="M-2.5,-9 h5 v6.5 h6.5 v5 h-6.5 v6.5 h-5 v-6.5 h-6.5 v-5 h6.5z" {...f} />}
    </svg>
  );
}
