/* Drawing styles that give each game its own look, so they no longer share one glowing-orb style.
   Live Gauntlet: a circuit board with data envelopes.  (More games are added below as they get their own look.) */
import { mini, type MiniShape } from "./gritfx";

/* ───────── Live Gauntlet: circuit board lanes + data envelopes ───────── */

type Trace = { pts: [number, number][]; pad: boolean };
let board: { w: number; h: number; traces: Trace[] } | null = null;

/* A fixed set of right-angle and 45° traces with solder pads, laid out once with a seeded random so it never flickers. */
function makeBoard(W: number, H: number) {
  let s = 1337; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const traces: Trace[] = [];
  for (let i = 0; i < 46; i++) {
    let x = Math.round(r() * W / 20) * 20, y = Math.round(r() * H / 20) * 20; const pts: [number, number][] = [[x, y]];
    const n = 2 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) { const horiz = k % 2 === 0, d = (r() > 0.5 ? 1 : -1) * (40 + Math.floor(r() * 5) * 20); if (horiz) x += d; else y += d; pts.push([x, y]); if (r() > 0.6) { x += d > 0 ? 20 : -20; y += d > 0 ? 20 : -20; pts.push([x, y]); } }
    traces.push({ pts, pad: r() > 0.35 });
  }
  return { w: W, h: H, traces };
}

export function circuitBg(ctx: CanvasRenderingContext2D, W: number, H: number, lanes: number[], x0: number, x1: number, t: number) {
  if (!board || board.w !== W || board.h !== H) board = makeBoard(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#050c1f"); g.addColorStop(1, "#08183a"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.lineJoin = "round"; ctx.lineCap = "round";
  for (const tr of board.traces) {
    ctx.strokeStyle = "rgba(70,150,255,.11)"; ctx.lineWidth = 2; ctx.beginPath(); tr.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    if (tr.pad) { const [ex, ey] = tr.pts[tr.pts.length - 1]!; ctx.fillStyle = "rgba(90,170,255,.16)"; ctx.beginPath(); ctx.arc(ex, ey, 4.5, 0, 7); ctx.fill(); ctx.fillStyle = "#050c1f"; ctx.beginPath(); ctx.arc(ex, ey, 1.8, 0, 7); ctx.fill(); }
  }
  /* the five lanes the traffic travels along: brighter traces with pads and slow pulses running down them */
  for (let i = 0; i < lanes.length; i++) {
    const y = lanes[i]!; ctx.strokeStyle = "rgba(100,180,255,.26)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    ctx.strokeStyle = "rgba(160,215,255,.12)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y - 7); ctx.lineTo(x1, y - 7); ctx.moveTo(x0, y + 7); ctx.lineTo(x1, y + 7); ctx.stroke();
    ctx.fillStyle = "rgba(120,190,255,.3)"; for (let px = x0 + 40; px < x1; px += 110) { ctx.beginPath(); ctx.arc(px, y, 3.2, 0, 7); ctx.fill(); }
    const pp = ((t / 5 + i * 160) % (x1 - x0)) + x0; const pg = ctx.createLinearGradient(pp - 40, 0, pp, 0); pg.addColorStop(0, "rgba(140,210,255,0)"); pg.addColorStop(1, "rgba(160,225,255,.55)"); ctx.strokeStyle = pg; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(pp - 40, y); ctx.lineTo(pp, y); ctx.stroke();
  }
  ctx.restore();
}

const SEAL: Record<string, MiniShape | "check"> = { ok: "check", sql: "dart", xss: "tri", flood: "star", cookie: "hex" };

/* A data envelope: dark body, coloured outline and flap, and a seal that shows what is inside. Visitors carry a green tick. */
export function envelope(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, s: number, col: string, t: number) {
  const w = s * 3.4, h = s * 2.4, bad = kind !== "ok";
  ctx.save(); ctx.translate(x, y); if (bad) ctx.rotate(Math.sin(t / 180 + x * 0.05) * 0.12);
  ctx.globalCompositeOperation = "lighter"; const gl = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 1.1); gl.addColorStop(0, col + (bad ? "55" : "33")); gl.addColorStop(1, col + "00"); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, 0, w * 1.1, 0, 7); ctx.fill(); ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#0c1a38"; ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 3); ctx.fill(); ctx.stroke();
  ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.moveTo(-w / 2 + 1, -h / 2 + 1); ctx.lineTo(0, h * 0.08); ctx.lineTo(w / 2 - 1, -h / 2 + 1); ctx.stroke(); ctx.globalAlpha = 1;
  const sx = w * 0.26, sy = h * 0.2, sr = s * 0.78; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(sx, sy, sr, 0, 7); ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 1; ctx.stroke();
  const sh = SEAL[kind] ?? "hex";
  if (sh === "check") { ctx.strokeStyle = "#04210f"; ctx.lineWidth = 1.7; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(sx - sr * 0.45, sy + sr * 0.02); ctx.lineTo(sx - sr * 0.1, sy + sr * 0.38); ctx.lineTo(sx + sr * 0.5, sy - sr * 0.35); ctx.stroke(); }
  else { ctx.fillStyle = "#1a0510"; mini(ctx, sh, sx, sy, sr * 0.5, 0, t); }
  ctx.restore();
}

/* a trail of data bits, in place of a comet tail */
export function dataTrail(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, col: string, t: number) {
  const dx = x1 - x0, dy = y1 - y0; ctx.save(); ctx.fillStyle = col;
  for (let i = 0; i < 7; i++) { const f = (i + ((t / 90) % 1)) / 7; ctx.globalAlpha = 0.12 + f * 0.55; ctx.fillRect(x0 + dx * f - 2, y0 + dy * f - 1.5 + (i % 2 ? 2 : -2), 3.4 - (1 - f) * 1.4, 3); }
  ctx.restore();
}

/* ───────── Firewall Siege: scorched battlefield + six distinct enemy craft ───────── */

type Crater = { x: number; y: number; rx: number; ry: number };
let craters: Crater[] | null = null;

/* The enemy side of the field: warm scorched ground, craters, rubble and a hazard-striped strip along the wall. x0..WALL is the battlefield. */
export function battlefield(ctx: CanvasRenderingContext2D, WALL: number, H: number, t: number) {
  if (!craters) { let s = 99; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; craters = Array.from({ length: 16 }, () => ({ x: 30 + r() * (WALL - 120), y: 40 + r() * (H - 80), rx: 14 + r() * 26, ry: 6 + r() * 11 })); }
  ctx.save();
  const g = ctx.createLinearGradient(0, 0, WALL, 0); g.addColorStop(0, "rgba(140,45,15,.38)"); g.addColorStop(0.7, "rgba(90,25,12,.22)"); g.addColorStop(1, "rgba(40,10,10,0)"); ctx.fillStyle = g; ctx.fillRect(0, 0, WALL, H);
  for (const c of craters) {
    ctx.fillStyle = "rgba(10,3,3,.55)"; ctx.beginPath(); ctx.ellipse(c.x, c.y, c.rx, c.ry, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(255,150,70,.22)"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(c.x, c.y - 1, c.rx, c.ry, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    ctx.fillStyle = "rgba(255,120,40," + (0.1 + 0.07 * Math.sin(t * 2 + c.x)) + ")"; ctx.beginPath(); ctx.ellipse(c.x, c.y + 1, c.rx * 0.55, c.ry * 0.5, 0, 0, 7); ctx.fill();
  }
  ctx.fillStyle = "rgba(255,170,90,.2)"; for (let i = 0; i < 70; i++) { const x = (i * 97.3) % (WALL - 50), y = (i * 53.7) % H; ctx.fillRect(x, y, 2 + (i % 3), 1.6); }
  /* hazard stripes just in front of the wall */
  ctx.save(); ctx.beginPath(); ctx.rect(WALL - 34, 30, 16, H - 60); ctx.clip(); ctx.fillStyle = "rgba(255,190,40,.16)"; for (let y = -20; y < H; y += 24) { ctx.beginPath(); ctx.moveTo(WALL - 34, y + 16); ctx.lineTo(WALL - 18, y); ctx.lineTo(WALL - 18, y + 12); ctx.lineTo(WALL - 34, y + 28); ctx.closePath(); ctx.fill(); } ctx.restore();
  ctx.restore();
}

/* engine flame behind a marching enemy, in place of the comet trail */
export function flame(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, col: string, t: number) {
  const fl = 0.8 + 0.2 * Math.sin(t * 40 + y), L = len * fl; ctx.save(); ctx.globalCompositeOperation = "lighter";
  const g = ctx.createLinearGradient(x - L, y, x, y); g.addColorStop(0, col + "00"); g.addColorStop(1, col + "aa"); ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(x, y - len * 0.22); ctx.quadraticCurveTo(x - L * 0.55, y - len * 0.1, x - L, y + Math.sin(t * 25) * 3); ctx.quadraticCurveTo(x - L * 0.55, y + len * 0.1, x, y + len * 0.22); ctx.closePath(); ctx.fill(); ctx.restore();
}

/* Six craft, one per STRIDE family: a flickering mask, a spinning gear, a ghost, a leaking drop, a spiked mine and a rank chevron. */
export function enemy(ctx: CanvasRenderingContext2D, cat: number, x: number, y: number, s: number, col: string, t: number) {
  ctx.save(); ctx.translate(x, y);
  ctx.globalCompositeOperation = "lighter"; const gl = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 3.2); gl.addColorStop(0, col + "55"); gl.addColorStop(1, col + "00"); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, 0, s * 3.2, 0, 7); ctx.fill(); ctx.globalCompositeOperation = "source-over";
  ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.lineWidth = 2; ctx.strokeStyle = col; ctx.fillStyle = "#14070d";
  if (cat === 0) { /* spoofing: a mask that flickers like a bad disguise */
    ctx.globalAlpha = Math.sin(t * 17) > 0.85 ? 0.45 : 1;
    ctx.beginPath(); ctx.moveTo(-s * 1.4, -s * 1.15); ctx.quadraticCurveTo(0, -s * 1.8, s * 1.4, -s * 1.15); ctx.lineTo(s * 1.15, s * 0.4); ctx.quadraticCurveTo(0, s * 1.9, -s * 1.15, s * 0.4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(d * s * 0.25, -s * 0.15); ctx.lineTo(d * s * 0.95, -s * 0.5); ctx.lineTo(d * s * 0.85, s * 0.1); ctx.closePath(); ctx.fill(); }
    ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, s * 0.35, s * 0.55, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  } else if (cat === 1) { /* tampering: a gear with a crack through it */
    ctx.rotate(t * 0.9); ctx.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, r = i % 2 ? s * 1.1 : s * 1.55; const px = Math.cos(a) * r, py = Math.sin(a) * r; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, s * 0.45, 0, 7); ctx.stroke(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(-s * 0.2, -s * 1.05); ctx.lineTo(s * 0.15, -s * 0.5); ctx.lineTo(-s * 0.1, -s * 0.15); ctx.stroke();
  } else if (cat === 2) { /* repudiation: a ghost that fades in and out and leaves no trace */
    ctx.globalAlpha = 0.65 + 0.3 * Math.sin(t * 3); const w = s * 1.25;
    ctx.beginPath(); ctx.moveTo(-w, s * 1.4); ctx.lineTo(-w, -s * 0.2); ctx.arc(0, -s * 0.2, w, Math.PI, 0); ctx.lineTo(w, s * 1.4); for (let k = 0; k < 4; k++) { const bx = w - (k + 0.5) * (w * 2 / 4); ctx.quadraticCurveTo(bx + w / 4, s * (k % 2 ? 1.1 : 1.75), bx - w / 4, s * 1.4); } ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = 1.6; for (const d of [-1, 1]) { ctx.beginPath(); ctx.arc(d * s * 0.45, -s * 0.25, s * 0.26, 0, 7); ctx.stroke(); }
  } else if (cat === 3) { /* information disclosure: a drop that leaks */
    ctx.beginPath(); ctx.moveTo(0, -s * 1.8); ctx.quadraticCurveTo(s * 1.55, s * 0.3, 0, s * 1.5); ctx.quadraticCurveTo(-s * 1.55, s * 0.3, 0, -s * 1.8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.ellipse(-s * 0.35, s * 0.2, s * 0.25, s * 0.55, 0.3, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
    const p = (t * 1.4) % 1; ctx.globalAlpha = 1 - p; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(s * 0.15, s * 1.6 + p * s * 1.4, s * 0.2, 0, 7); ctx.fill();
  } else if (cat === 4) { /* denial of service: a spiked mine that pulses */
    ctx.rotate(t * 0.5); const sp = s * (1.75 + 0.2 * Math.sin(t * 6));
    ctx.beginPath(); for (let i = 0; i < 20; i++) { const a = i * Math.PI / 10, r = i % 2 ? s * 1.05 : sp; const px = Math.cos(a) * r, py = Math.sin(a) * r; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, s * (0.4 + 0.12 * Math.sin(t * 6)), 0, 7); ctx.fill();
  } else { /* elevation of privilege: rank chevrons climbing */
    ctx.translate(0, s * 0.2); const lift = (t * 1.2) % 1;
    for (let k = 0; k < 2; k++) { const oy = -k * s * 0.95 - lift * s * 0.3; ctx.globalAlpha = k === 0 ? 1 : 0.55; ctx.beginPath(); ctx.moveTo(0, -s * 1.1 + oy); ctx.lineTo(s * 1.5, s * 0.5 + oy); ctx.lineTo(s * 1.5, s * 1.15 + oy); ctx.lineTo(0, -s * 0.1 + oy); ctx.lineTo(-s * 1.5, s * 1.15 + oy); ctx.lineTo(-s * 1.5, s * 0.5 + oy); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  }
  ctx.restore();
}

/* ───────── Defend the Server: terminal bunker, bug swarm, steel wall ───────── */

const LOGS = ["GET /login 200", "POST /api/pay 429", "GET /admin 403", "SYN flood from 10.0.4.17", "SELECT * FROM users--", "GET /img/logo.png 304", "POST /search 500", "auth: 3 failed attempts", "GET /wp-login.php 404", "rate limit: bucket empty", "TLS handshake ok", "GET /health 200", "bot UA: python-requests", "POST /api/cart 200", "conn reset by peer", "WAF: blocked <script>", "GET /.env 404", "ACK 10.0.9.2:443", "dropped 4096 packets", "cache HIT /home", "GET /api/v2/orders 200", "port scan 22,80,443,3306", "uptime 41d 06:12", "session expired", "DNS query nexus.local", "POST /upload 413", "GET /robots.txt 200", "kernel: nf_conntrack full"];

/* the dark terminal behind the field: green-black glass with server logs scrolling up it, and bolted corner brackets */
export function terminalBg(ctx: CanvasRenderingContext2D, W: number, H: number, t: number) {
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#030d08"); g.addColorStop(1, "#06150d"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.font = "11px 'JetBrains Mono',ui-monospace,monospace"; ctx.textAlign = "left";
  for (let i = 0; i < 24; i++) { const y = ((i * 19 - t * 12) % (H + 40) + H + 40) % (H + 40) - 10, x = 14 + (i % 3) * 300 + (i % 5) * 14; ctx.fillStyle = `rgba(70,255,150,${0.06 + 0.04 * ((i * 7) % 3)})`; ctx.fillText("> " + LOGS[(i * 5) % LOGS.length], x, y); }
  ctx.strokeStyle = "rgba(120,160,140,.28)"; ctx.lineWidth = 3; const L = 26;
  for (const [cx, cy, sx, sy] of [[6, 6, 1, 1], [W - 6, 6, -1, 1], [6, H - 6, 1, -1], [W - 6, H - 6, -1, -1]] as const) { ctx.beginPath(); ctx.moveTo(cx + sx * L, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * L); ctx.stroke(); ctx.fillStyle = "rgba(200,220,210,.35)"; ctx.beginPath(); ctx.arc(cx + sx * 9, cy + sy * 9, 1.8, 0, 7); ctx.fill(); }
  ctx.restore();
}

/* Four bugs, one per attacker family: stinger beetle (SQL), locust (flood), spider (botnet), moth (script). They face the way they travel. */
export function bug(ctx: CanvasRenderingContext2D, sp: number, x: number, y: number, s: number, col: string, t: number, ang: number) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.globalCompositeOperation = "lighter"; const gl = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 3.4); gl.addColorStop(0, col + "44"); gl.addColorStop(1, col + "00"); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, 0, s * 3.4, 0, 7); ctx.fill(); ctx.globalCompositeOperation = "source-over";
  ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.strokeStyle = col; ctx.fillStyle = "#12060a"; ctx.lineWidth = 1.5;
  const w = Math.sin(t * 22 + x * 0.1) * s * 0.35;
  if (sp === 0) { /* stinger beetle */
    ctx.lineWidth = 1.2; for (let i = 0; i < 3; i++) for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * (0.6 - i * 0.7), d * s * 0.6); ctx.lineTo(s * (0.9 - i * 0.7), d * (s * 1.6 + (i % 2 ? w : -w))); ctx.stroke(); }
    ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(0, 0, s * 1.5, s * 1.0, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-s * 1.4, 0); ctx.lineTo(s * 1.0, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(s * 1.7, 0, s * 0.55, 0, 7); ctx.fill(); ctx.stroke(); for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 2.1, d * s * 0.3); ctx.quadraticCurveTo(s * 3.0, d * s * 0.9, s * 2.7, d * s * 0.1); ctx.stroke(); }
  } else if (sp === 1) { /* locust */
    ctx.globalAlpha = 0.55; ctx.fillStyle = col; for (const d of [-1, 1]) { ctx.beginPath(); ctx.ellipse(-s * 0.2, d * s * (1.0 + Math.abs(w) * 0.9), s * 1.7, s * 0.45, d * (0.45 + w * 0.07), 0, 7); ctx.fill(); } ctx.globalAlpha = 1; ctx.fillStyle = "#12060a";
    ctx.beginPath(); ctx.ellipse(0, 0, s * 1.9, s * 0.62, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(s * 2.0, 0, s * 0.48, 0, 7); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 1.1; for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-s * 0.4, d * s * 0.5); ctx.lineTo(-s * 1.3, d * s * 1.4); ctx.lineTo(-s * 2.3, d * s * 0.8); ctx.stroke(); }
  } else if (sp === 2) { /* spider */
    ctx.lineWidth = 1.1; for (let i = 0; i < 4; i++) for (const d of [-1, 1]) { const a = (i - 1.5) * 0.55, k = Math.sin(t * 18 + i * 1.7 + (d > 0 ? 1.5 : 0)) * 0.3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.sin(a) * s * 1.6, d * s * 1.3); ctx.lineTo(Math.sin(a + k) * s * 2.6, d * s * 2.3); ctx.stroke(); }
    ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(-s * 0.3, 0, s * 1.0, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(s * 0.95, 0, s * 0.55, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = col; for (const d of [-1, 1]) { ctx.beginPath(); ctx.arc(s * 1.2, d * s * 0.2, s * 0.13, 0, 7); ctx.fill(); }
  } else { /* moth */
    ctx.fillStyle = "#12060a"; for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 0.3, 0); ctx.lineTo(-s * 0.9, d * (s * 2.2 + w)); ctx.lineTo(-s * 1.8, d * s * 0.9); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(-s * 0.8, d * s * 1.2, s * 0.32, 0, 7); ctx.fill(); ctx.fillStyle = "#12060a"; }
    ctx.beginPath(); ctx.ellipse(0, 0, s * 1.1, s * 0.4, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.lineWidth = 1; for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 1.0, d * s * 0.2); ctx.quadraticCurveTo(s * 1.9, d * s * 0.9, s * 2.3, d * s * 0.5); ctx.stroke(); }
  }
  ctx.restore();
}

/* a real visitor: a tidy green terminal chip, nothing like the bugs */
export function chip(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, col: string, t: number) {
  ctx.save(); ctx.translate(x, y); ctx.fillStyle = "#06261a"; ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.roundRect(-s * 1.3, -s * 1.3, s * 2.6, s * 2.6, 2.5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = col; ctx.globalAlpha = Math.sin(t * 5 + x * 0.05) > 0 ? 1 : 0.5; ctx.fillRect(-s * 0.45, -s * 0.5, s * 0.9, s * 1.0); ctx.restore();
}

/* riveted steel plates for the rate-limiter wall: seams, rivets and scratches, drawn inside the segment's clip */
export function steelDetail(ctx: CanvasRenderingContext2D, x0: number, y0: number, ww: number, hh: number, hp: number) {
  ctx.save();
  for (let by = y0 + 24; by < y0 + hh - 8; by += 24) {
    ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x0, by); ctx.lineTo(x0 + ww, by); ctx.stroke();
    ctx.strokeStyle = "rgba(210,225,245,.22)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, by + 1.5); ctx.lineTo(x0 + ww, by + 1.5); ctx.stroke();
  }
  ctx.fillStyle = "rgba(225,235,250,.5)"; for (let by = y0 + 7; by < y0 + hh - 3; by += 24) for (const rx of [x0 + 4, x0 + ww - 4]) { ctx.beginPath(); ctx.arc(rx, by, 1.5, 0, 7); ctx.fill(); }
  ctx.strokeStyle = "rgba(255,255,255,.12)"; ctx.lineWidth = 1; for (let k = 0; k < 3; k++) { const sy = y0 + ((y0 * 7 + k * 53) % Math.max(10, hh - 14)) + 4; ctx.beginPath(); ctx.moveTo(x0 + 3, sy); ctx.lineTo(x0 + ww - 4, sy + 6 + k * 2); ctx.stroke(); }
  if (hp < 65) { ctx.fillStyle = "rgba(255,150,60,.35)"; for (let k = 0; k < 4; k++) { const ry = y0 + hh * (0.15 + k * 0.22); ctx.beginPath(); ctx.ellipse(x0 + 4 + (k % 2) * 9, ry, 3.5, 2.2, 0.4, 0, 7); ctx.fill(); } }
  ctx.restore();
}

/* ───────── Hands-on network: a blueprint ops-center with labelled protocol packets ───────── */

/* blueprint paper: fine grid, heavier grid every 100 units, ruler ticks along the edges and a slow radar sweep */
export function blueprint(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, cx: number, cy: number) {
  ctx.save(); const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#04122a"); g.addColorStop(1, "#06203a"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.lineWidth = 1; ctx.strokeStyle = "rgba(110,175,255,.07)"; ctx.beginPath(); for (let x = 0; x <= W; x += 25) { ctx.moveTo(x, 0); ctx.lineTo(x, H); } for (let y = 0; y <= H; y += 25) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke();
  ctx.strokeStyle = "rgba(130,190,255,.13)"; ctx.beginPath(); for (let x = 0; x <= W; x += 100) { ctx.moveTo(x, 0); ctx.lineTo(x, H); } for (let y = 0; y <= H; y += 100) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke();
  ctx.strokeStyle = "rgba(160,205,255,.3)"; ctx.beginPath(); for (let x = 0; x <= W; x += 25) { const L = x % 100 === 0 ? 9 : 4; ctx.moveTo(x, H); ctx.lineTo(x, H - L); ctx.moveTo(x, 0); ctx.lineTo(x, L); } for (let y = 0; y <= H; y += 25) { const L = y % 100 === 0 ? 9 : 4; ctx.moveTo(0, y); ctx.lineTo(L, y); ctx.moveTo(W, y); ctx.lineTo(W - L, y); } ctx.stroke();
  ctx.strokeStyle = "rgba(120,190,255,.1)"; for (let r = 90; r < 420; r += 90) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke(); }
  const a = t / 2500; const sw = ctx.createConicGradient(a, cx, cy); sw.addColorStop(0, "rgba(120,200,255,.10)"); sw.addColorStop(0.12, "rgba(120,200,255,0)"); sw.addColorStop(1, "rgba(120,200,255,0)"); ctx.fillStyle = sw; ctx.beginPath(); ctx.arc(cx, cy, 440, 0, 7); ctx.fill();
  ctx.restore();
}

const PROTO: Record<string, string> = { ok: "HTTP", scan: "TCP", sqli: "SQL", xss: "JS", bot: "C2", dos: "" };
/* a protocol packet: a small card with a coloured header strip and its protocol name. Flood packets are tiny, unlabelled cards. */
export function protoChip(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, col: string, t: number) {
  ctx.save(); ctx.translate(x, y);
  if (kind === "dos") { ctx.fillStyle = "#1a0a14"; ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.fillRect(-4.5, -3, 9, 6); ctx.strokeRect(-4.5, -3, 9, 6); ctx.fillStyle = col; ctx.fillRect(-4.5, -3, 9, 1.8); ctx.restore(); return; }
  const w = 30, h = 15; ctx.shadowColor = col; ctx.shadowBlur = kind === "ok" ? 4 : 9; ctx.fillStyle = "#0a1630"; ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 3); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
  ctx.fillStyle = col; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, 4, [3, 3, 0, 0]); ctx.fill(); ctx.globalAlpha = 1;
  ctx.fillStyle = "#e9f4ff"; ctx.font = "800 8.5px ui-monospace,monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(PROTO[kind] ?? "", 0, 2.6 + (kind !== "ok" ? Math.sin(t / 90 + x) * 0.3 : 0)); ctx.restore();
}

/* a thin wire pulse behind each packet, in place of the comet tail */
export function wireTrail(ctx: CanvasRenderingContext2D, kind: string, x0: number, y0: number, x1: number, y1: number, col: string) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, col + "00"); g.addColorStop(1, col + (kind === "dos" ? "55" : "bb")); ctx.save(); ctx.strokeStyle = g; ctx.lineWidth = kind === "dos" ? 1 : 2; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.restore();
}
