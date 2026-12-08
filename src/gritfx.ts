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

export function grit(ctx: CanvasRenderingContext2D, W: number, H: number, o: { grain?: number; scan?: number; vig?: number } = {}) {
  const grain = o.grain ?? 0.1, scan = o.scan ?? 0.06, vig = o.vig ?? 0.55;
  const pat = ctx.createPattern(getNoise(), "repeat");
  if (pat && grain > 0) { ctx.save(); ctx.globalAlpha = grain; ctx.fillStyle = pat; ctx.translate(-Math.random() * 128, -Math.random() * 128); ctx.fillRect(0, 0, W + 128, H + 128); ctx.restore(); }
  if (scan > 0) { ctx.save(); ctx.fillStyle = `rgba(0,0,0,${scan})`; for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1); ctx.restore(); }
  if (vig > 0) { ctx.save(); const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, Math.max(W, H) * 0.68); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,0,${vig})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore(); }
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

/* Distinct "orb" per traffic type so colours also differ by shape: ok = round glowing orb, sqli = spinning diamond, xss = spinning triangle, scan = crosshair ring, dos = spark star, bot = hexagon */
export type OrbKind = "ok" | "dos" | "scan" | "sqli" | "xss" | "bot";
export function orb(ctx: CanvasRenderingContext2D, kind: OrbKind, x: number, y: number, r: number, col: string, t: number) {
  ctx.save(); ctx.translate(x, y);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 3.4); g.addColorStop(0, col + "88"); g.addColorStop(1, col + "00"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 3.4, 0, 7); ctx.fill();
  ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 1.6;
  if (kind === "ok") {
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(0, 0, r * 1.7 + Math.sin(t / 250) * 0.6, 0, 7); ctx.stroke(); ctx.globalAlpha = 0.9; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.3, r * 0.35, 0, 7); ctx.fill();
  } else if (kind === "sqli") {
    ctx.rotate(t / 240); ctx.beginPath(); ctx.moveTo(0, -r * 1.7); ctx.lineTo(r * 0.85, 0); ctx.lineTo(0, r * 1.7); ctx.lineTo(-r * 0.85, 0); ctx.closePath(); ctx.fill(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, r * 0.35, 0, 7); ctx.fill();
  } else if (kind === "xss") {
    ctx.rotate(-t / 300); ctx.beginPath(); for (let i = 0; i < 3; i++) { const a = i * 2.0944 - 1.5708; i ? ctx.lineTo(Math.cos(a) * r * 1.6, Math.sin(a) * r * 1.6) : ctx.moveTo(Math.cos(a) * r * 1.6, Math.sin(a) * r * 1.6); } ctx.closePath(); ctx.fill(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, 7); ctx.fill();
  } else if (kind === "scan") {
    ctx.rotate(t / 500); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r * 1.1, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-r * 1.9, 0); ctx.lineTo(-r * 0.6, 0); ctx.moveTo(r * 0.6, 0); ctx.lineTo(r * 1.9, 0); ctx.moveTo(0, -r * 1.9); ctx.lineTo(0, -r * 0.6); ctx.moveTo(0, r * 0.6); ctx.lineTo(0, r * 1.9); ctx.stroke(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, r * 0.25, 0, 7); ctx.fill();
  } else if (kind === "dos") {
    ctx.rotate(t / 180); ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * 0.7854, rr = i % 2 ? r * 0.55 : r * 1.9; i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); ctx.fill();
  } else {
    ctx.rotate(t / 400); ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * 1.0472; i ? ctx.lineTo(Math.cos(a) * r * 1.4, Math.sin(a) * r * 1.4) : ctx.moveTo(Math.cos(a) * r * 1.4, Math.sin(a) * r * 1.4); } ctx.closePath(); ctx.fill(); ctx.fillStyle = "#1a0a05"; ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, 7); ctx.fill();
  }
  ctx.restore();
}
