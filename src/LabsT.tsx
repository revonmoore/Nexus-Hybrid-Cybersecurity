/* Fortress: real Tetris, with a security twist. Every block is a security control (colour + icon).
   Attacks are announced as a glowing beam over one column of the well, then strike straight down onto the TOP block of that column.
   If that block is the matching control, the attack is stopped. Any other block cracks, and a column with no block lets the attack hit the server below.
   Clear rows like normal Tetris to keep the stack low and heal the server. */
import { useEffect, useRef, useState } from "react";
import { Frame } from "./LabFrame";
import { grit } from "./gritfx";
import { dg as snd, sg, ft, useSound } from "./dgsound";

const COLS = 10, ROWS = 20, CS = 30, BX = 205, BY = 24, W = 760, H = 672, SY = BY + ROWS * CS + 10;
const mono = "'JetBrains Mono',ui-monospace,monospace";
const TYPES = [
  { k: "WAF", atk: "SQL injection", col: "#4aa8ff" },
  { k: "CSP", atk: "XSS script", col: "#c06bff" },
  { k: "Rate limit", atk: "Request flood", col: "#ffb020" },
  { k: "MFA", atk: "Stolen session", col: "#ff6b4a" },
  { k: "PATCH", atk: "Zero-day", col: "#ffe066" },
];
const SHAPES: number[][][] = [
  [[0, 0], [0, 1], [0, 2], [0, 3]], [[0, 0], [0, 1], [1, 0], [1, 1]], [[0, 1], [1, 0], [1, 1], [1, 2]],
  [[0, 1], [0, 2], [1, 0], [1, 1]], [[0, 0], [0, 1], [1, 1], [1, 2]], [[0, 0], [1, 0], [1, 1], [1, 2]], [[0, 2], [1, 0], [1, 1], [1, 2]],
];
type Cell = { t: number; hp: number; fl: number } | null;
type Pc = { s: number; t: number };
type Piece = { cells: number[][]; r: number; c: number; t: number; s: number };
type Tele = { id: number; col: number; kind: number; t: number; dur: number; lead: boolean };
type Strike = { col: number; kind: number; y: number; t: number };
type Fx = { x: number; y: number; vx: number; vy: number; l: number; c: string; w: number; g: boolean };
const norm = (cs: number[][]) => { const mr = Math.min(...cs.map((q) => q[0]!)), mc = Math.min(...cs.map((q) => q[1]!)); return cs.map(([r, c]) => [r! - mr, c! - mc]); };
const rotate = (cs: number[][]) => norm(cs.map(([r, c]) => [c!, -r!]));
const bestGet = () => { try { return Number(localStorage.getItem("nexus-fortress-best") || 0); } catch { return 0; } };
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;
type Hud = { score: number; best: number; wave: number; hp: number; stopped: number; rows: number; run: boolean; over: boolean; patch: number; reason: string };

export function Fortress() {
  const cv = useRef<HTMLCanvasElement>(null);
  const api = useRef({ start: () => {}, key: (_k: string) => {} });
  const [h, setH] = useState<Hud>({ score: 0, best: bestGet(), wave: 1, hp: 100, stopped: 0, rows: 0, run: false, over: false, patch: 0, reason: "" });
  const [sOn, setSOn] = useSound();

  useEffect(() => {
    const c = cv.current!, ctx = c.getContext("2d")!;
    let sc = 1; const fit = () => { const dpr = Math.min(1.5, devicePixelRatio || 1), r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, (r.width * H) / W * dpr); sc = c.width / W; }; fit(); addEventListener("resize", fit);
    let vis = true; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }); io.observe(c);
    let grid: Cell[][] = Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(null)), cur: Piece | null = null, queue: Pc[] = [], holdP: Pc | null = null, holdUsed = false, tele: Tele[] = [], strikes: Strike[] = [], fx: Fx[] = [], pops: { x: number; y: number; t: number; txt: string; c: string }[] = [], feed: { t: number; txt: string; c: string }[] = [], bag: number[] = [];
    let run = false, over = false, hp = 100, score = 0, stopped = 0, rows = 0, patch = 0, clock = 0, grav = 0, lockT = 0, lockMoves = 0, nextAtk = 3, atkId = 0, shake = 0, flash = -9, best = bestGet(), last = performance.now(), hudT = 0, raf = 0, reason = "", lastWave = 1, bannerT = -9;
    const wave = () => 1 + Math.floor(clock / 20);
    const say = (txt: string, c: string) => { feed.unshift({ t: clock, txt, c }); if (feed.length > 6) feed.pop(); };
    const nextShape = () => { if (!bag.length) bag = [0, 1, 2, 3, 4, 5, 6].sort(() => Math.random() - 0.5); return bag.pop()!; };
    const nextType = () => { const want = tele.filter((q) => q.kind < 4).map((q) => q.kind); return want.length && Math.random() < 0.6 ? pick(want) : Math.floor(Math.random() * 4); };
    const mk = (): Pc => ({ s: nextShape(), t: nextType() });
    const valid = (cs: number[][], r: number, cc: number) => cs.every(([a, b]) => { const rr = r + a!, c2 = cc + b!; return c2 >= 0 && c2 < COLS && rr < ROWS && (rr < 0 || !grid[rr]![c2]); });
    const burst = (x: number, y: number, col: string, n: number, g = false) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = 40 + Math.random() * 190; fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (g ? 90 : 0), l: 1, c: col, w: g ? 4 + Math.random() * 4 : 3, g }); } };
    const end = (why: string) => { if (over) return; over = true; run = false; reason = why; if (score > best) { best = Math.round(score); try { localStorage.setItem("nexus-fortress-best", String(best)); } catch { /* ignore */ } } shake = 1; burst(BX + COLS * CS / 2, SY + 12, "#ff4d6d", 50, true); sg.shatter(); };
    const spawn = (from?: Pc) => { const src = from ?? queue.shift()!; if (!from) queue.push(mk()); const cs = norm(SHAPES[src.s]!), w = Math.max(...cs.map((q) => q[1]!)) + 1; cur = { cells: cs, r: 0, c: Math.floor((COLS - w) / 2), t: src.t, s: src.s }; lockT = 0; lockMoves = 0; grav = 0; if (!valid(cur.cells, cur.r, cur.c)) end("STACKED OUT"); };
    const reset = () => { snd.start(); grid = Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(null)); tele = []; strikes = []; fx = []; pops = []; feed = []; bag = []; hp = 100; score = 0; stopped = 0; rows = 0; patch = 0; clock = 0; nextAtk = 3.5; shake = 0; holdP = null; holdUsed = false; lastWave = 1; over = false; run = true; queue = [mk(), mk(), mk()]; spawn(); say("Match the TOP block of a glowing column to the attack", "#9fd8ff"); };
    api.current.start = reset;
    const sweep = () => {
      const full: number[] = []; for (let r = 0; r < ROWS; r++) if (grid[r]!.every(Boolean)) full.push(r); if (!full.length) return;
      for (const r of full) for (let cc = 0; cc < COLS; cc++) { const b = grid[r]![cc]; if (b) burst(BX + cc * CS + CS / 2, BY + r * CS + CS / 2, TYPES[b.t]!.col, 3, true); }
      for (const r of full.sort((a, b) => a - b)) { grid.splice(r, 1); grid.unshift(Array<Cell>(COLS).fill(null)); }
      const n = full.length; rows += n; score += [0, 100, 300, 500, 800][Math.min(4, n)]! * wave(); hp = Math.min(100, hp + 3 * n); patch = Math.min(6, patch + 2 * n); shake = Math.max(shake, 0.15 * n);
      pops.push({ x: BX + COLS * CS / 2, y: BY + full[0]! * CS, t: clock, txt: n === 4 ? "TETRIS! +800" : n + (n > 1 ? " ROWS CLEARED" : " ROW CLEARED"), c: "#7ff3ea" }); say(`${n} row${n > 1 ? "s" : ""} cleared · server +${3 * n}%`, "#7ff3ea"); sg.streak();
    };
    const land = () => { if (!cur) return; for (const [a, b] of cur.cells) { const rr = cur.r + a!, cc = cur.c + b!; if (rr >= 0) grid[rr]![cc] = { t: cur.t, hp: 3, fl: -9 }; } score += 8; burst(BX + (cur.c + 1) * CS, BY + (cur.r + 1) * CS, TYPES[cur.t]!.col, 5); ft.lock(); cur = null; holdUsed = false; sweep(); if (!over) spawn(); };
    const kick = () => { lockMoves++; if (lockMoves < 12) lockT = 0; };
    const move = (dc: number) => { if (cur && valid(cur.cells, cur.r, cur.c + dc)) { cur.c += dc; ft.move(); kick(); } };
    const turn = () => { if (!cur) return; const rc = rotate(cur.cells); for (const k of [0, -1, 1, -2, 2]) if (valid(rc, cur.r, cur.c + k)) { cur.cells = rc; cur.c += k; ft.rotate(); kick(); return; } };
    const down = () => { if (cur && valid(cur.cells, cur.r + 1, cur.c)) { cur.r++; grav = 0; return true; } return false; };
    const slam = () => { if (!cur) return; let n = 0; while (down()) n++; score += n; ft.slam(); shake = Math.max(shake, 0.1); land(); };
    const hold = () => { if (!cur || holdUsed) return; const mine = { s: cur.s, t: cur.t }, prev = holdP; holdP = mine; ft.rotate(); if (prev) spawn(prev); else spawn(); holdUsed = true; };
    const doPatch = () => { if (patch < 6 || !run) return; patch = 0; for (let r = 0; r < ROWS; r++) for (let cc = 0; cc < COLS; cc++) { const b = grid[r]![cc]; if (b) { b.hp = 3; b.fl = clock; } } tele = tele.filter((q) => q.kind !== 4); sg.bossDown(); shake = Math.max(shake, 0.3); pops.push({ x: BX + COLS * CS / 2, y: BY + 80, t: clock, txt: "PATCHED: every block repaired", c: "#ffe066" }); say("PATCH deployed: blocks repaired, zero-days cancelled", "#ffe066"); };
    api.current.key = (k) => { if (!run || over) return; if (k === "L") move(-1); else if (k === "R") move(1); else if (k === "U") turn(); else if (k === "D") { if (!down()) land(); else score += 1; } else if (k === "S") slam(); else if (k === "H") hold(); else if (k === "P") doPatch(); };
    const keyH = (e: KeyboardEvent) => { const tg = e.target as HTMLElement | null; if (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) return; if (!vis || !run) return; const m: Record<string, string> = { ArrowLeft: "L", a: "L", A: "L", ArrowRight: "R", d: "R", D: "R", ArrowUp: "U", w: "U", W: "U", x: "U", X: "U", ArrowDown: "D", s: "D", S: "D", " ": "S", c: "H", C: "H", e: "P", E: "P" }; const k = m[e.key]; if (k) { e.preventDefault(); api.current.key(k); } };
    addEventListener("keydown", keyH);

    const topRow = (cc: number) => { for (let r = 0; r < ROWS; r++) if (grid[r]![cc]) return r; return -1; };
    const strike = (q: Tele) => {
      const cc = q.col, T = TYPES[q.kind]!, X = BX + cc * CS + CS / 2; let r = topRow(cc);
      if (r < 0) { const dmg = q.kind === 4 ? 18 : q.kind === 3 ? 14 : q.kind === 2 ? 5 : 12; hp = Math.max(0, hp - dmg); flash = clock; shake = Math.max(shake, 0.5); strikes.push({ col: cc, kind: q.kind, y: SY, t: clock }); burst(X, SY, "#ff4d6d", 14); pops.push({ x: X, y: SY - 30, t: clock, txt: "-" + dmg + "% SERVER", c: "#ff4d6d" }); say(`${T.atk} hit the SERVER (empty column)`, "#ff6b86"); sg.crack(1 - hp / 100); if (hp <= 0) end("SERVER BREACHED"); return; }
      const b = grid[r]![cc]!, Y = BY + r * CS + CS / 2; strikes.push({ col: cc, kind: q.kind, y: Y, t: clock });
      if (q.kind !== 4 && b.t === q.kind) { b.fl = clock; stopped++; patch = Math.min(6, patch + 0.5); score += 25 * wave(); burst(X, Y, T.col, 12); pops.push({ x: X, y: Y - 16, t: clock, txt: "STOPPED", c: T.col }); say(`${TYPES[b.t]!.k} STOPPED ${T.atk}`, T.col); ft.stop(); return; }
      let dmg = q.kind === 4 ? 2 : 1, hits = q.kind === 4 ? 2 : 1;
      while (hits-- > 0 && r >= 0) { const cell = grid[r]?.[cc]; if (!cell) break; cell.hp -= dmg; cell.fl = clock; burst(X, BY + r * CS + CS / 2, "#ffffff", 5); if (cell.hp <= 0) { grid[r]![cc] = null; burst(X, BY + r * CS + CS / 2, TYPES[cell.t]!.col, 8, true); pops.push({ x: X, y: BY + r * CS, t: clock, txt: "BLOCK LOST", c: "#ff6b86" }); ft.crumble(); r = topRow(cc); } else { ft.hit(); break; } dmg = 1; }
      say(q.kind === 4 ? `Zero-day tore through the column. Only PATCH (E) cancels it` : `${b.t < 4 ? TYPES[b.t]!.k : "Block"} was the wrong control for ${T.atk}`, "#ffb0a0"); shake = Math.max(shake, 0.12);
    };
    const addAttack = () => {
      const w = wave(), id = ++atkId, kind = w >= 4 && Math.random() < 0.18 ? 4 : Math.floor(Math.random() * 4), dur = Math.max(1.3, 2.5 - w * 0.12);
      const colBias = () => Math.floor(Math.random() * COLS);
      if (kind === 2 && w >= 3) { const mid = 1 + Math.floor(Math.random() * (COLS - 2)); for (const d of [-1, 0, 1]) tele.push({ id, col: mid + d, kind, t: 0, dur, lead: d === 0 }); }
      else tele.push({ id, col: colBias(), kind, t: 0, dur, lead: true });
      ft.warn();
    };

    const icon = (k: number, x: number, y: number, s: number, col: string) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 2.2; ctx.lineJoin = "round"; ctx.lineCap = "round";
      if (k === 0) { ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(7, -5); ctx.lineTo(6, 3); ctx.lineTo(0, 8); ctx.lineTo(-6, 3); ctx.lineTo(-7, -5); ctx.closePath(); ctx.stroke(); }
      else if (k === 1) { ctx.beginPath(); ctx.moveTo(-3, -6); ctx.lineTo(-8, 0); ctx.lineTo(-3, 6); ctx.moveTo(3, -6); ctx.lineTo(8, 0); ctx.lineTo(3, 6); ctx.moveTo(1.5, -7); ctx.lineTo(-1.5, 7); ctx.stroke(); }
      else if (k === 2) { ctx.beginPath(); ctx.arc(0, 3, 8, Math.PI, 0); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, 3); ctx.lineTo(4, -4); ctx.stroke(); }
      else if (k === 3) { ctx.beginPath(); ctx.arc(-3, -2, 4, 0, 6.3); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, 1); ctx.lineTo(8, 8); ctx.moveTo(5, 5); ctx.lineTo(8, 2); ctx.stroke(); }
      else { ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-1, 6); ctx.lineTo(7, -6); ctx.stroke(); }
      ctx.restore();
    };
    const block = (x: number, y: number, t: number, hpv: number, fl: number, a = 1, sz = CS) => {
      const T = TYPES[t]!; ctx.save(); ctx.globalAlpha = a; const r = Math.max(2, sz / 8);
      ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.beginPath(); ctx.roundRect(x + 1, y + 2, sz - 2, sz - 2, r); ctx.fill();
      const g = ctx.createLinearGradient(x, y, x, y + sz); g.addColorStop(0, T.col); g.addColorStop(1, T.col + "99"); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x + 1, y + 1, sz - 2, sz - 2, r); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x + 3, y + sz - 3); ctx.lineTo(x + 3, y + 3); ctx.lineTo(x + sz - 3, y + 3); ctx.stroke();
      if (sz >= 26) icon(t, x + sz / 2, y + sz / 2, sz / 34, "rgba(8,10,22,.7)");
      if (sz >= 26) { ctx.strokeStyle = "rgba(0,0,0,.75)"; ctx.lineWidth = 1.6; if (hpv <= 2) { ctx.beginPath(); ctx.moveTo(x + 5, y + 3); ctx.lineTo(x + 12, y + 14); ctx.lineTo(x + 8, y + 21); ctx.stroke(); } if (hpv <= 1) { ctx.beginPath(); ctx.moveTo(x + 25, y + 4); ctx.lineTo(x + 18, y + 15); ctx.lineTo(x + 23, y + 26); ctx.moveTo(x + 4, y + 26); ctx.lineTo(x + 12, y + 21); ctx.stroke(); } }
      if (clock - fl < 0.18) { ctx.fillStyle = "rgba(255,255,255,.65)"; ctx.fillRect(x + 1, y + 1, sz - 2, sz - 2); } ctx.restore();
    };
    const mini = (p: Pc, x: number, y: number, sz: number) => { const cs = norm(SHAPES[p.s]!); for (const [a, b] of cs) block(x + b! * sz, y + a! * sz, p.t, 3, -9, 1, sz); };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame); const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!vis || document.hidden) return;
      if (run && !over) {
        clock += dt; grav += dt; const w = wave(); if (w !== lastWave) { lastWave = w; bannerT = clock; sg.wave(); say(`WAVE ${w}: faster and heavier`, "#ffd166"); }
        const gi = Math.max(0.1, 0.8 - w * 0.06);
        if (cur) { const grounded = !valid(cur.cells, cur.r + 1, cur.c); if (grounded) { lockT += dt; if (lockT > 0.5) land(); } else { lockT = 0; if (grav >= gi) down(); } }
        nextAtk -= dt; if (nextAtk <= 0) { addAttack(); if (w >= 3 && Math.random() < 0.35) addAttack(); if (w >= 6 && Math.random() < 0.3) addAttack(); nextAtk = Math.max(1.1, 4.6 - w * 0.45) * (0.8 + Math.random() * 0.4); }
        for (const q of tele) q.t += dt; const due = tele.filter((z) => z.t >= z.dur); tele = tele.filter((q) => q.t < q.dur); for (const q of due) { try { strike(q); } catch { /* a bad strike must never repeat every frame */ } }
        score += dt;
      }
      for (const q of fx) { q.x += q.vx * dt; q.y += q.vy * dt; if (q.g) q.vy += 600 * dt; q.l -= dt * (q.g ? 0.9 : 2); } fx = fx.filter((q) => q.l > 0 && q.y < H + 20); if (fx.length > 500) fx = fx.slice(-500);
      pops = pops.filter((q) => clock - q.t < 1.1 || over); strikes = strikes.filter((s) => clock - s.t < 0.3); if (shake > 0) shake = Math.max(0, shake - dt * 2.2);
      if (performance.now() - hudT > 200) { hudT = performance.now(); setH({ score: Math.round(score), best, wave: wave(), hp: Math.round(hp), stopped, rows, run, over, patch: Math.floor(patch), reason }); }

      /* ---- draw ---- */
      ctx.setTransform(sc, 0, 0, sc, 0, 0); ctx.clearRect(0, 0, W, H); ctx.save(); if (shake > 0) ctx.translate((Math.random() - 0.5) * shake * 14, (Math.random() - 0.5) * shake * 14);
      const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#0a1022"); bg.addColorStop(1, "#0d1830"); ctx.fillStyle = bg; ctx.fillRect(-20, -20, W + 40, H + 40);
      ctx.fillStyle = "rgba(255,255,255,.03)"; for (let y = 0; y < H; y += 24) for (let x = (y / 24) % 2 ? 12 : 0; x < W; x += 24) ctx.fillRect(x, y, 2, 2);
      ctx.fillStyle = "#060a16"; ctx.fillRect(BX - 4, BY - 4, COLS * CS + 8, ROWS * CS + 8); ctx.strokeStyle = "rgba(140,170,220,.4)"; ctx.lineWidth = 3; ctx.strokeRect(BX - 4, BY - 4, COLS * CS + 8, ROWS * CS + 8);
      ctx.strokeStyle = "rgba(255,255,255,.05)"; ctx.lineWidth = 1; ctx.beginPath(); for (let i = 0; i <= COLS; i++) { ctx.moveTo(BX + i * CS, BY); ctx.lineTo(BX + i * CS, BY + ROWS * CS); } for (let i = 0; i <= ROWS; i++) { ctx.moveTo(BX, BY + i * CS); ctx.lineTo(BX + COLS * CS, BY + i * CS); } ctx.stroke();
      /* telegraphed attacks: a beam down the column to the top block */
      for (const q of tele) { const T = TYPES[q.kind]!, p = q.t / q.dur, x = BX + q.col * CS, tr = topRow(q.col), yEnd = tr < 0 ? BY + ROWS * CS : BY + tr * CS, pulse = 0.5 + 0.5 * Math.sin(q.t * 16);
        ctx.save(); const g = ctx.createLinearGradient(0, BY, 0, yEnd); g.addColorStop(0, T.col + "00"); g.addColorStop(1, T.col + (p > 0.7 ? "66" : "33")); ctx.fillStyle = g; ctx.fillRect(x + 1, BY, CS - 2, yEnd - BY);
        ctx.strokeStyle = T.col; ctx.globalAlpha = 0.55 + 0.4 * pulse; ctx.lineWidth = 2; ctx.strokeRect(x + 1, BY - 2, CS - 2, 8); ctx.globalAlpha = 1;
        ctx.fillStyle = T.col; ctx.beginPath(); ctx.moveTo(x + CS / 2, yEnd - 2); ctx.lineTo(x + CS / 2 - 8, yEnd - 14 - 4 * pulse); ctx.lineTo(x + CS / 2 + 8, yEnd - 14 - 4 * pulse); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(x + 2, BY + 10, CS - 4, 4); ctx.fillStyle = T.col; ctx.fillRect(x + 2, BY + 10, (CS - 4) * p, 4);
        if (q.lead) { ctx.fillStyle = "rgba(6,10,22,.85)"; const lw = 124, lx = Math.max(BX, Math.min(BX + COLS * CS - lw, x + CS / 2 - lw / 2)); ctx.beginPath(); ctx.roundRect(lx, BY + 20, lw, 38, 6); ctx.fill(); ctx.strokeStyle = T.col; ctx.lineWidth = 1.5; ctx.stroke(); ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.font = `800 12px ${mono}`; ctx.fillText(T.atk, lx + lw / 2, BY + 35); ctx.fillStyle = T.col; ctx.font = `700 11px ${mono}`; ctx.fillText("needs " + T.k, lx + lw / 2, BY + 51); }
        ctx.restore(); }
      for (let r = 0; r < ROWS; r++) for (let cc = 0; cc < COLS; cc++) { const b = grid[r]![cc]; if (b) block(BX + cc * CS, BY + r * CS, b.t, b.hp, b.fl); }
      /* ghost + falling piece */
      if (cur && run) { let gr = cur.r; while (valid(cur.cells, gr + 1, cur.c)) gr++; ctx.strokeStyle = TYPES[cur.t]!.col; ctx.globalAlpha = 0.4; ctx.lineWidth = 2; for (const [a, b] of cur.cells) ctx.strokeRect(BX + (cur.c + b!) * CS + 3, BY + (gr + a!) * CS + 3, CS - 6, CS - 6); ctx.globalAlpha = 1; for (const [a, b] of cur.cells) block(BX + (cur.c + b!) * CS, BY + (cur.r + a!) * CS, cur.t, 3, -9); }
      for (const s of strikes) { const k = (clock - s.t) / 0.3, T = TYPES[s.kind]!, x = BX + s.col * CS + CS / 2; ctx.save(); ctx.globalAlpha = 1 - k; ctx.shadowColor = T.col; ctx.shadowBlur = 22; ctx.strokeStyle = "#fff"; ctx.lineWidth = 7 * (1 - k) + 2; ctx.beginPath(); ctx.moveTo(x, BY); ctx.lineTo(x, s.y); ctx.stroke(); ctx.strokeStyle = T.col; ctx.lineWidth = 12 * (1 - k); ctx.globalAlpha = 0.5 * (1 - k); ctx.stroke(); ctx.restore(); }
      /* server platform under the well */
      { const hc = hp > 60 ? "#3dffa0" : hp > 30 ? "#ffd24a" : "#ff4d6d"; ctx.save(); ctx.shadowColor = hc; ctx.shadowBlur = clock - flash < 0.3 ? 32 : 12; ctx.fillStyle = clock - flash < 0.3 ? "#3a0f1a" : "#0b1830"; ctx.strokeStyle = hc; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(BX - 4, SY, COLS * CS + 8, 30, 8); ctx.fill(); ctx.stroke(); ctx.restore();
        ctx.fillStyle = hc; ctx.font = `800 12px ${mono}`; ctx.textAlign = "left"; ctx.fillText(over ? "SERVER OFFLINE" : "SERVER", BX + 10, SY + 19); ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fillRect(BX + 90, SY + 10, COLS * CS - 150, 10); ctx.fillStyle = hc; ctx.fillRect(BX + 90, SY + 10, (COLS * CS - 150) * hp / 100, 10); ctx.textAlign = "right"; ctx.fillText(Math.round(hp) + "%", BX + COLS * CS - 8, SY + 19); }
      for (const q of fx) { ctx.globalAlpha = Math.max(0, q.l); ctx.fillStyle = q.c; ctx.fillRect(q.x, q.y, q.w, q.w); } ctx.globalAlpha = 1;
      for (const q of pops) { const k = Math.min(1, clock - q.t); ctx.globalAlpha = 1 - k; ctx.fillStyle = q.c; ctx.font = `800 13px ${mono}`; ctx.textAlign = "center"; ctx.fillText(q.txt, q.x, q.y - k * 26); } ctx.globalAlpha = 1;
      /* left panel: hold + patch + rules */
      ctx.textAlign = "left"; ctx.fillStyle = "rgba(233,241,255,.7)"; ctx.font = `700 12px ${mono}`; ctx.fillText("HOLD (C)", 18, 40); ctx.strokeStyle = "rgba(140,170,220,.3)"; ctx.lineWidth = 1.5; ctx.strokeRect(18, 50, 150, 78); if (holdP) mini(holdP, 30 + (holdP.s === 0 ? 0 : 14), 62 + (holdP.s === 0 ? 14 : 0), 24);
      ctx.fillStyle = patch >= 6 ? "#ffe066" : "rgba(233,241,255,.7)"; ctx.fillText(patch >= 6 ? "PATCH READY (E)" : "PATCH (E)", 18, 160); ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fillRect(18, 170, 150, 10); ctx.fillStyle = "#ffe066"; ctx.fillRect(18, 170, 150 * Math.min(1, patch / 6), 10);
      ctx.fillStyle = "rgba(233,241,255,.7)"; ctx.fillText("CONTROLS", 18, 214); TYPES.forEach((T, i) => { const y = 232 + i * 40; ctx.fillStyle = T.col; ctx.beginPath(); ctx.roundRect(18, y, 26, 26, 5); ctx.fill(); icon(i, 31, y + 13, 0.8, "rgba(8,10,22,.75)"); ctx.fillStyle = "#e9f1ff"; ctx.font = `700 12px ${mono}`; ctx.fillText(T.k, 52, y + 11); ctx.fillStyle = "rgba(233,241,255,.6)"; ctx.font = `600 11px ${mono}`; ctx.fillText("stops " + T.atk.toLowerCase(), 52, y + 25); });
      /* right panel: next queue + threat feed */
      ctx.fillStyle = "rgba(233,241,255,.7)"; ctx.font = `700 12px ${mono}`; ctx.fillText("NEXT", 540, 40); queue.slice(0, 3).forEach((p, i) => mini(p, 546 + (p.s === 0 ? 0 : 10), 54 + i * 52 + (p.s === 0 ? 10 : 0), 20));
      ctx.fillStyle = "rgba(233,241,255,.7)"; ctx.fillText("THREAT FEED", 540, 236); feed.forEach((f, i) => { ctx.globalAlpha = Math.max(0.35, 1 - i * 0.14); ctx.fillStyle = f.c; ctx.font = `600 11px ${mono}`; const words = f.txt.split(" "); let line = "", yy = 256 + i * 46, n = 0; for (const wd of words) { const t = line ? line + " " + wd : wd; if (ctx.measureText(t).width > 205 && line) { if (n < 2) ctx.fillText(line, 540, yy + n * 14); n++; line = wd; } else line = t; } if (n < 2) ctx.fillText(line, 540, yy + n * 14); ctx.globalAlpha = 1; });
      if (clock - bannerT < 1.4 && run) { const k = (clock - bannerT) / 1.4; ctx.globalAlpha = 1 - k; ctx.fillStyle = "#ffd166"; ctx.font = `800 30px ${mono}`; ctx.textAlign = "center"; ctx.fillText("WAVE " + wave(), BX + COLS * CS / 2, BY + 300 - k * 30); ctx.globalAlpha = 1; }
      ctx.restore();
      if (hp < 40 && run) { const pu = 0.5 + 0.5 * Math.sin(clock * 6); ctx.fillStyle = `rgba(255,30,60,${0.04 + pu * 0.06})`; ctx.fillRect(0, 0, W, H); }
      grit(ctx, W, H, { grain: 0.07, scan: 0.04, vig: 0.5 });
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", fit); removeEventListener("keydown", keyH); io.disconnect(); };
  }, []);

  return (
    <Frame eyebrow="Build the fortress" title="Stack security controls. Match the top block to the attack." note={null}>
      <div className="bb">
        <div className="bb-bar">
          <span><small>SCORE</small><b>{h.score.toLocaleString()}</b></span>
          <span><small>BEST</small><b>{h.best.toLocaleString()}</b></span>
          <span><small>WAVE</small><b>{h.wave}</b></span>
          <span><small>ROWS</small><b>{h.rows}</b></span>
          <span><small>STOPPED</small><b>{h.stopped}</b></span>
          <span><small>SERVER</small><b className={h.hp < 40 ? "hot" : ""}>{h.hp}%</b></span>
        </div>
        <div className="bb-stage" style={{ maxWidth: 760, margin: "0 auto", width: "100%" }}>
          <canvas ref={cv} style={{ aspectRatio: "760/672" }} aria-label="Fortress Tetris defence game" />
          {!h.run && (
            <div className={`bb-ov ${h.over ? "bad" : ""}`}>
              <b>{h.over ? h.reason : "FORTRESS"}</b>
              <span>{h.over ? `Score ${h.score.toLocaleString()} · ${h.rows} rows cleared · ${h.stopped} attacks stopped · wave ${h.wave}` : "Classic Tetris, but every block is a security control. A glowing column warns where the next attack lands. It strikes the TOP block of that column: the matching control stops it, any other block cracks, and an empty column lets it hit the server. Clear rows to keep the stack low and heal the server."}</span>
              <button className="lb-btn" onClick={() => api.current.start()}>{h.over ? "Build again" : "Start building"}</button>
            </div>
          )}
        </div>
        <div className="ar-btns" style={{ justifyContent: "center" }}>
          <button className="lb-btn" onClick={() => api.current.key("L")} aria-label="Move left">◀</button>
          <button className="lb-btn" onClick={() => api.current.key("U")} aria-label="Rotate">⟳ Rotate</button>
          <button className="lb-btn" onClick={() => api.current.key("R")} aria-label="Move right">▶</button>
          <button className="lb-btn" onClick={() => api.current.key("D")} aria-label="Drop one row">▼ Down</button>
          <button className="lb-btn red" onClick={() => api.current.key("S")} aria-label="Drop to the bottom">⤓ Slam</button>
          <button className="lb-btn" onClick={() => api.current.key("H")} aria-label="Hold piece">Hold</button>
          <button className="lb-btn" disabled={h.patch < 6} style={h.patch >= 6 ? { borderColor: "#ffe066", boxShadow: "0 0 18px #ffe06666" } : undefined} onClick={() => api.current.key("P")} aria-label="Emergency patch">{h.patch >= 6 ? "PATCH READY" : `Patch ${h.patch}/6`}</button>
          <button className="lb-btn" aria-pressed={sOn} title="Turn the sound effects on or off" onClick={() => { const v = !sOn; snd.setEnabled(v); setSOn(v); }}>{sOn ? "Sound ON" : "Sound OFF"}</button>
        </div>
        <p className="lb-out">Keys: ← → move · ↑ or X rotate · ↓ soft drop · Space slam · C hold · E patch. From wave 4 a gold zero-day ignores block types: only a PATCH cancels it.</p>
      </div>
    </Frame>
  );
}
