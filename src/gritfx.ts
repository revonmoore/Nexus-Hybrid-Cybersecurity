/* Shared texture layer for the canvas games and simulations: film grain, scanlines, a dark vignette and rising embers.
   Everything is drawn in the caller's own coordinate space (W x H), so it works with whatever scale the canvas uses. */

let noise: HTMLCanvasElement | null = null;
function getNoise(): HTMLCanvasElement {
  if (noise) return noise;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d")!; const id = x.createImageData(128, 128);
  for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = Math.random() < 0.55 ? 0 : 150; }
  x.putImageData(id, 0, 0); noise = c; return c;
}

const overlayCache = new Map<string, HTMLCanvasElement>();
const patCache = new WeakMap<CanvasRenderingContext2D, CanvasPattern>();
export function grit(ctx: CanvasRenderingContext2D, W: number, H: number, o: { grain?: number; scan?: number; vig?: number } = {}) {
  const grain = o.grain ?? 0.1, scan = o.scan ?? 0.06, vig = o.vig ?? 0.55;
  let pat = patCache.get(ctx); if (!pat) { const p = ctx.createPattern(getNoise(), "repeat"); if (p) { patCache.set(ctx, p); pat = p; } }
  if (pat && grain > 0) { ctx.save(); ctx.globalAlpha = grain; ctx.fillStyle = pat; ctx.translate(-Math.random() * 128, -Math.random() * 128); ctx.fillRect(0, 0, W + 128, H + 128); ctx.restore(); }
  /* scanlines and vignette never change, so they are drawn once into a cached layer and stamped in a single call */
  if (scan > 0 || vig > 0) {
    const s = ctx.getTransform().a || 1, key = `${W}|${H}|${Math.round(s * 100)}|${scan}|${vig}`;
    let oc = overlayCache.get(key);
    if (!oc) {
      oc = document.createElement("canvas"); oc.width = Math.max(1, Math.ceil(W * s)); oc.height = Math.max(1, Math.ceil(H * s)); const x = oc.getContext("2d")!; x.scale(s, s);
      if (scan > 0) { x.fillStyle = `rgba(0,0,0,${scan})`; for (let y = 0; y < H; y += 3) x.fillRect(0, y, W, 1); }
      if (vig > 0) { const g = x.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, Math.max(W, H) * 0.68); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,0,${vig})`); x.fillStyle = g; x.fillRect(0, 0, W, H); }
      if (overlayCache.size > 16) overlayCache.delete(overlayCache.keys().next().value as string);
      overlayCache.set(key, oc);
    }
    ctx.drawImage(oc, 0, 0, W, H);
  }
}

type Ember = { x: number; y: number; vx: number; vy: number; l: number; s: number; ph: number };
export class Embers {
  private p: Ember[] = []; private acc = 0;
  constructor(private x0: number, private x1: number, private y0: number, private y1: number, private rate = 18, private rgb = "255,150,70") {}
  step(dt: number) {
    this.acc += this.rate * dt; while (this.acc >= 1) { this.acc -= 1; if (this.p.length < 160) this.p.push({ x: this.x0 + Math.random() * (this.x1 - this.x0), y: this.y1 - Math.random() * (this.y1 - this.y0), vx: (Math.random() - 0.5) * 24, vy: -(18 + Math.random() * 46), l: 1, s: 1 + Math.random() * 1.8, ph: Math.random() * 6.28 }); }
    for (const e of this.p) { e.y += e.vy * dt; e.x += e.vx * dt + Math.sin(e.l * 9 + e.ph) * 0.35; e.l -= dt * 0.55; }
    this.p = this.p.filter((e) => e.l > 0);
  }
  draw(ctx: CanvasRenderingContext2D) {
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    for (const e of this.p) { ctx.fillStyle = `rgba(${this.rgb},${Math.max(0, e.l) * (0.55 + 0.4 * Math.sin(e.ph + e.l * 20))})`; ctx.fillRect(e.x, e.y, e.s, e.s); }
    ctx.restore();
  }
}

type Puff = { x: number; y: number; vx: number; vy: number; l: number; r: number };
export class Smoke {
  private p: Puff[] = []; private acc = 0;
  constructor(private rate = 10) {}
  step(dt: number, x: number, y: number, on: boolean) {
    if (on) { this.acc += this.rate * dt; while (this.acc >= 1) { this.acc -= 1; if (this.p.length < 70) this.p.push({ x: x + (Math.random() - 0.5) * 30, y, vx: (Math.random() - 0.3) * 16, vy: -(14 + Math.random() * 20), l: 1, r: 6 + Math.random() * 6 }); } }
    for (const q of this.p) { q.x += q.vx * dt; q.y += q.vy * dt; q.r += dt * 9; q.l -= dt * 0.42; }
    this.p = this.p.filter((q) => q.l > 0);
  }
  draw(ctx: CanvasRenderingContext2D) { for (const q of this.p) { ctx.fillStyle = `rgba(70,76,92,${Math.max(0, q.l) * 0.32})`; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 7); ctx.fill(); } }
}

/* Traffic orbs: every type has its own silhouette, outline, motion and trail so they read apart even without colour.
   ok = shaded sphere with orbiting satellite, sqli = forward-pointing dart, xss = warning triangle, scan = radar ring with sweep, dos = starburst, bot = hexagon with blinking core */
export type OrbKind = "ok" | "dos" | "scan" | "sqli" | "xss" | "bot";
export function orb(ctx: CanvasRenderingContext2D, kind: OrbKind, x: number, y: number, r0: number, col: string, t: number, rot = 0) {
  const r = r0 * 1.3; ctx.save(); ctx.translate(x, y);
  ctx.globalCompositeOperation = "lighter"; const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 3.6); g.addColorStop(0, col + "77"); g.addColorStop(1, col + "00"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 3.6, 0, 7); ctx.fill();
  ctx.globalCompositeOperation = "source-over"; ctx.lineJoin = "round"; ctx.lineWidth = 1.4; ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.fillStyle = col;
  if (kind === "ok") {
    const s = ctx.createRadialGradient(-r * 0.35, -r * 0.35, 0, 0, 0, r); s.addColorStop(0, "#ffffff"); s.addColorStop(0.45, col); s.addColorStop(1, "rgba(0,50,50,.95)"); ctx.fillStyle = s; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.stroke();
    const a = t / 300; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 1.9, Math.sin(a) * r * 1.9, r * 0.28, 0, 7); ctx.fill();
  } else if (kind === "sqli") {
    ctx.rotate(rot); ctx.beginPath(); ctx.moveTo(r * 2, 0); ctx.lineTo(-r, -r * 0.95); ctx.lineTo(-r * 0.35, 0); ctx.lineTo(-r, r * 0.95); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(r * 0.35, 0, r * 0.28, 0, 7); ctx.fill();
  } else if (kind === "xss") {
    ctx.rotate(Math.sin(t / 220) * 0.25); ctx.beginPath(); ctx.moveTo(0, -r * 1.6); ctx.lineTo(r * 1.5, r * 1.1); ctx.lineTo(-r * 1.5, r * 1.1); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#1a0830"; ctx.fillRect(-r * 0.14, -r * 0.65, r * 0.28, r * 1.0); ctx.beginPath(); ctx.arc(0, r * 0.65, r * 0.17, 0, 7); ctx.fill();
  } else if (kind === "scan") {
    ctx.fillStyle = "rgba(10,10,20,.8)"; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.rotate(t / 350); ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(0, 0, r, 0, 1.4); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(-r * 1.9, 0); ctx.lineTo(-r * 1.25, 0); ctx.moveTo(r * 1.25, 0); ctx.lineTo(r * 1.9, 0); ctx.moveTo(0, -r * 1.9); ctx.lineTo(0, -r * 1.25); ctx.moveTo(0, r * 1.25); ctx.lineTo(0, r * 1.9); ctx.stroke(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, 7); ctx.fill();
  } else if (kind === "dos") {
    ctx.rotate(t / 260); ctx.beginPath(); for (let i = 0; i < 16; i++) { const a = i * 0.3927, rr = i % 2 ? r * 1.1 : r * 2; i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, r * 0.5, 0, 7); ctx.fill();
  } else {
    ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * 1.0472 + 0.5236; i ? ctx.lineTo(Math.cos(a) * r * 1.5, Math.sin(a) * r * 1.5) : ctx.moveTo(Math.cos(a) * r * 1.5, Math.sin(a) * r * 1.5); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#1a0a05"; ctx.beginPath(); ctx.arc(0, 0, r * 0.7, 0, 7); ctx.fill(); ctx.fillStyle = Math.floor(t / 280) % 2 ? "#fff" : col; ctx.beginPath(); ctx.arc(0, 0, r * 0.28, 0, 7); ctx.fill();
  }
  ctx.restore();
}
export function trail(ctx: CanvasRenderingContext2D, kind: OrbKind, x0: number, y0: number, x1: number, y1: number, col: string, t: number) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L; ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineCap = "round";
  if (kind === "ok") { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, col + "00"); g.addColorStop(1, col + "cc"); ctx.strokeStyle = g; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
  else if (kind === "sqli") { ctx.lineWidth = 1.8; ctx.globalAlpha = 0.85; const n = Math.max(3, Math.floor(L / 6)); ctx.beginPath(); for (let i = 0; i <= n; i++) { const f = i / n, o = (i % 2 ? -1 : 1) * 3.2 * f; const px = x0 + dx * f + nx * o, py = y0 + dy * f + ny * o; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.stroke(); }
  else if (kind === "xss") { const n = Math.max(2, Math.floor(L / 8)); for (let i = 0; i < n; i++) { const f = i / n; ctx.globalAlpha = 0.15 + f * 0.7; ctx.fillRect(x0 + dx * f - 2, y0 + dy * f - 2, 4, 4); } }
  else if (kind === "scan") { ctx.setLineDash([4, 5]); ctx.lineDashOffset = -t / 60; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
  else if (kind === "dos") { for (let i = 0; i < 7; i++) { const f = (i * 0.14 + (t / 500) % 0.14) % 1, o = Math.sin(i * 7 + t / 90) * 6; ctx.globalAlpha = f; ctx.fillRect(x0 + dx * f + nx * o, y0 + dy * f + ny * o, 2.6, 2.6); } }
  else { ctx.globalAlpha = 0.25; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); const n = Math.max(2, Math.floor(L / 9)); for (let i = 0; i < n; i++) { const f = i / n; ctx.globalAlpha = 0.2 + f * 0.7; ctx.beginPath(); ctx.arc(x0 + dx * f, y0 + dy * f, 1.9, 0, 7); ctx.fill(); } }
  ctx.restore();
}

/* Cheap shapes for crowds of packets (Attack Lab): one silhouette per attack type */
export type MiniShape = "dart" | "star" | "ring" | "hex" | "diamond" | "tri" | "plus" | "capsule" | "x";
export function mini(ctx: CanvasRenderingContext2D, shape: MiniShape, x: number, y: number, s: number, rot: number, t: number) {
  ctx.save(); ctx.translate(x, y); ctx.beginPath();
  if (shape === "dart") { ctx.rotate(rot); ctx.moveTo(s * 1.5, 0); ctx.lineTo(-s * 0.9, -s * 0.8); ctx.lineTo(-s * 0.3, 0); ctx.lineTo(-s * 0.9, s * 0.8); ctx.closePath(); ctx.fill(); }
  else if (shape === "star") { ctx.rotate(t / 300); for (let i = 0; i < 8; i++) { const a = i * 0.7854, r = i % 2 ? s * 0.6 : s * 1.6; i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); }
  else if (shape === "ring") { ctx.strokeStyle = ctx.fillStyle as string; ctx.lineWidth = Math.max(1.2, s * 0.35); ctx.arc(0, 0, s * 0.9, 0, 7); ctx.stroke(); }
  else if (shape === "hex") { for (let i = 0; i < 6; i++) { const a = i * 1.0472; i ? ctx.lineTo(Math.cos(a) * s * 1.15, Math.sin(a) * s * 1.15) : ctx.moveTo(Math.cos(a) * s * 1.15, Math.sin(a) * s * 1.15); } ctx.closePath(); ctx.fill(); }
  else if (shape === "diamond") { ctx.moveTo(0, -s * 1.4); ctx.lineTo(s * 0.95, 0); ctx.lineTo(0, s * 1.4); ctx.lineTo(-s * 0.95, 0); ctx.closePath(); ctx.fill(); }
  else if (shape === "tri") { ctx.rotate(rot); ctx.moveTo(s * 1.4, 0); ctx.lineTo(-s * 0.9, -s); ctx.lineTo(-s * 0.9, s); ctx.closePath(); ctx.fill(); }
  else if (shape === "capsule") { ctx.rotate(rot); ctx.roundRect(-s * 1.6, -s * 0.5, s * 3.2, s, s * 0.5); ctx.fill(); }
  else { ctx.rotate(shape === "x" ? 0.7854 + t / 500 : t / 500); ctx.rect(-s * 0.32, -s, s * 0.64, s * 2); ctx.rect(-s, -s * 0.32, s * 2, s * 0.64); ctx.fill(); }
  ctx.restore();
}
