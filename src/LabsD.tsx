import { useEffect, useRef, useState } from "react";
import { Frame } from "./LabFrame";

/* BIT BLASTER: an arcade game that teaches binary and subnet masks.
   Packets fall carrying a number. Flip the 8 bit switches so they add up to that number and your turret fires.
   Everything here runs in the browser; the numbers are generated randomly every game. */

const W = 1000, H = 560;
const fit = (c: HTMLCanvasElement) => { const dpr = Math.min(2, devicePixelRatio || 1); const r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * dpr); c.height = Math.max(2, (r.width * H) / W * dpr); return c.width / W; };
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const WEIGHTS = [128, 64, 32, 16, 8, 4, 2, 1];
const MASKS: Record<number, number> = { 25: 128, 26: 192, 27: 224, 28: 240, 29: 248, 30: 252 };

type Kind = "dec" | "mask" | "emp" | "slow" | "boss";
type P = { id: number; x: number; y: number; vy: number; val: number; label: string; kind: Kind; oct: number[]; step: number; r: number; wob: number; hit: number };
type Fx = { x: number; y: number; vx: number; vy: number; l: number; c: string; s: number };
type Pop = { x: number; y: number; t: number; text: string; c: string };
type Hud = { score: number; best: number; lives: number; level: number; combo: number; run: boolean; over: boolean; kills: number };

const bestGet = () => { try { return Number(localStorage.getItem("nexus-bitblaster-best") || 0); } catch { return 0; } };
const bestSet = (n: number) => { try { localStorage.setItem("nexus-bitblaster-best", String(n)); } catch { /* ignore */ } };

export function BitGame() {
  const cv = useRef<HTMLCanvasElement>(null);
  const bitsRef = useRef<number[]>([0, 0, 0, 0, 0, 0, 0, 0]);
  const [bits, setBits] = useState<number[]>([0, 0, 0, 0, 0, 0, 0, 0]);
  const [hard, setHard] = useState(false);
  const [mute, setMute] = useState(false);
  const muteRef = useRef(false); muteRef.current = mute;
  const api = useRef({ start: () => {}, toggle: (_i: number) => {}, clear: () => {} });
  const [h, setH] = useState<Hud>({ score: 0, best: bestGet(), lives: 5, level: 1, combo: 1, run: false, over: false, kills: 0 });

  const value = bits.reduce((a, b, i) => a + b * WEIGHTS[i]!, 0);
  const setBitsBoth = (b: number[]) => { bitsRef.current = b; setBits(b); };
  api.current.toggle = (i) => { const b = [...bitsRef.current]; b[i] = b[i] ? 0 : 1; setBitsBoth(b); };
  api.current.clear = () => setBitsBoth([0, 0, 0, 0, 0, 0, 0, 0]);

  useEffect(() => {
    const c = cv.current!; const ctx = c.getContext("2d")!; let sc = fit(c);
    const onResize = () => { sc = fit(c); }; addEventListener("resize", onResize);
    let vis = true; const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }, { threshold: 0.1 }); io.observe(c);
    let ac: AudioContext | null = null;
    const beep = (f: number, d: number, type: OscillatorType = "square", vol = 0.04) => {
      if (muteRef.current || !ac) return;
      try { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.value = vol; g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + d); o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + d); } catch { /* ignore */ }
    };

    let ps: P[] = [], fx: Fx[] = [], pops: Pop[] = [], beams: { x: number; y: number; t: number }[] = [];
    let run = false, over = false, score = 0, lives = 5, level = 1, kills = 0, combo = 1, lastKill = 0, clock = 0, spawnT = 0, nextBoss = 12, bossOn = false, slowT = 0, shake = 0, flash = 0, matchT = 0, pid = 0, hudT = 0, best = bestGet(), raf = 0, last = performance.now();
    const cols = Array.from({ length: 36 }, (_, i) => ({ x: 14 + i * 28, y: Math.random() * H, v: 20 + Math.random() * 50, ch: Math.random() < 0.5 ? "0" : "1" }));

    const burst = (x: number, y: number, col: string, n: number, sp = 220) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 40 + Math.random() * sp; fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 0.7 + Math.random() * 0.6, c: col, s: 1.5 + Math.random() * 2.5 }); } };
    const pop = (x: number, y: number, text: string, col: string) => pops.push({ x, y, t: clock, text, c: col });

    const reset = () => { ps = []; fx = []; pops = []; beams = []; score = 0; lives = 5; level = 1; kills = 0; combo = 1; lastKill = 0; clock = 0; spawnT = 0.4; nextBoss = 12; bossOn = false; slowT = 0; shake = 0; flash = 0; matchT = 0; over = false; run = true; bitsRef.current = [0, 0, 0, 0, 0, 0, 0, 0]; setBits([0, 0, 0, 0, 0, 0, 0, 0]); };
    api.current.start = () => { if (!ac) { try { ac = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)(); } catch { ac = null; } } reset(); beep(520, 0.12, "triangle"); };

    const spawn = () => {
      const x = 90 + Math.random() * 820; if (ps.some((p) => Math.abs(p.x - x) < 90 && p.y < 120)) return;
      const speed = 34 + level * 6 + Math.random() * 12;
      const roll = Math.random();
      const maxBits = level === 1 ? 4 : level === 2 ? 6 : 8;
      let kind: Kind = "dec", val = rnd(1, 2 ** maxBits - 1), label = String(val);
      if (level >= 2 && roll < 0.22) { const p = rnd(25, 30); kind = "mask"; val = MASKS[p]!; label = "/" + p; }
      else if (roll > 0.955) { kind = "emp"; val = rnd(1, 15); label = String(val); }
      else if (roll > 0.915) { kind = "slow"; val = rnd(1, 15); label = String(val); }
      ps.push({ id: ++pid, x, y: -30, vy: speed, val, label, kind, oct: [], step: 0, r: 34, wob: Math.random() * 6, hit: 0 });
    };
    const spawnBoss = () => {
      bossOn = true; const oct = [rnd(1, 223), rnd(0, 255), rnd(0, 255), rnd(1, 254)];
      ps.push({ id: ++pid, x: 500, y: -60, vy: 15 + level * 2.5, val: oct[0]!, label: oct.join("."), kind: "boss", oct, step: 0, r: 70, wob: 0, hit: 0 });
      pop(500, 110, "ROOT PACKET INCOMING", "#ff4d6d"); beep(110, 0.5, "sawtooth", 0.06);
    };

    const kill = (p: P) => {
      const gain = Math.min(8, combo); const pts = (p.kind === "mask" ? 30 : 10 + Math.round(Math.log2(p.val + 1) * 3)) * (1 + Math.floor(gain / 3));
      beams.push({ x: p.x, y: p.y, t: clock }); burst(p.x, p.y, p.kind === "emp" ? "#ffd166" : p.kind === "slow" ? "#4cc9f0" : "#38e8d0", 26);
      if (p.kind === "boss") {
        p.step++; p.hit = clock; score += 40 * combo; burst(p.x, p.y, "#ff4d6d", 30, 300); beep(300 + p.step * 90, 0.15, "sawtooth"); pop(p.x, p.y - 80, `OCTET ${p.step}/4`, "#ff9a3c");
        if (p.step >= 4) { p.hit = -1; score += 400; lives = Math.min(5, lives + 1); bossOn = false; nextBoss = kills + 14; burst(p.x, p.y, "#ffd166", 80, 420); pop(p.x, p.y, "ROOT CLEARED +400", "#ffd166"); shake = 0.5; beep(880, 0.4, "triangle"); }
        else p.val = p.oct[p.step]!;
        bitsRef.current = [0, 0, 0, 0, 0, 0, 0, 0]; setBits([0, 0, 0, 0, 0, 0, 0, 0]); matchT = 0; return;
      }
      p.hit = -1; kills++; combo++; lastKill = clock; score += pts; pop(p.x, p.y, `+${pts}`, "#7ff3ea"); beep(660 + Math.min(combo, 10) * 40, 0.09, "square");
      if (p.kind === "emp") { for (const q of ps) if (q !== p && q.kind !== "boss" && q.hit !== -1) { q.hit = -1; score += 8; burst(q.x, q.y, "#ffd166", 14); } pop(500, 280, "EMP BLAST", "#ffd166"); shake = 0.4; beep(200, 0.3, "sawtooth"); }
      if (p.kind === "slow") { slowT = 6; pop(500, 280, "TIME SLOW", "#4cc9f0"); beep(300, 0.3, "triangle"); }
      if (kills % 10 === 0) { level++; pop(500, 200, `LEVEL ${level}`, "#ffffff"); beep(740, 0.3, "triangle"); }
      bitsRef.current = [0, 0, 0, 0, 0, 0, 0, 0]; setBits([0, 0, 0, 0, 0, 0, 0, 0]); matchT = 0;
    };

    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (!run || over || !vis) return;
      if (e.key >= "1" && e.key <= "8") { e.preventDefault(); api.current.toggle(Number(e.key) - 1); beep(900, 0.03, "square", 0.02); }
      else if (e.key === "Backspace" || e.key.toLowerCase() === "c") { e.preventDefault(); api.current.clear(); }
    };
    addEventListener("keydown", key);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!vis || document.hidden) return;
      clock += dt;
      const val = bitsRef.current.reduce((a, b, i) => a + b * WEIGHTS[i]!, 0);
      if (run && !over) {
        spawnT -= dt; const gap = Math.max(0.75, 2.3 - level * 0.16);
        if (spawnT <= 0 && !bossOn) { spawn(); spawnT = gap * (0.7 + Math.random() * 0.6); }
        if (!bossOn && kills >= nextBoss) spawnBoss();
        const slow = slowT > 0 ? 0.35 : 1; slowT = Math.max(0, slowT - dt);
        for (const p of ps) { if (p.hit === -1) continue; p.y += p.vy * dt * slow; p.wob += dt * 2; if (p.kind !== "boss") p.x += Math.sin(p.wob) * 12 * dt; if (p.y > H - 78) { p.hit = -2; lives--; flash = clock; shake = 0.35; combo = 1; burst(p.x, H - 70, "#ff4d6d", 34, 300); pop(p.x, H - 120, "CORE HIT", "#ff4d6d"); beep(110, 0.35, "sawtooth", 0.07); if (p.kind === "boss") { bossOn = false; nextBoss = kills + 14; } } }
        ps = ps.filter((p) => p.hit !== -1 && p.hit !== -2);
        if (clock - lastKill > 7 && combo > 1) combo = 1;
        // auto fire: value must stay matched briefly so building a number does not shoot early
        const tgt = val > 0 ? ps.filter((p) => p.val === val).sort((a, b) => b.y - a.y)[0] : undefined;
        if (tgt) { matchT += dt; if (matchT >= 0.22) kill(tgt); } else matchT = 0;
        ps = ps.filter((p) => p.hit !== -1);
        if (lives <= 0) { over = true; run = false; if (score > best) { best = Math.round(score); bestSet(best); } beep(80, 0.8, "sawtooth", 0.07); }
      }
      for (const f of fx) { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.985; f.vy *= 0.985; f.l -= dt; } fx = fx.filter((f) => f.l > 0);
      beams = beams.filter((b) => clock - b.t < 0.18); pops = pops.filter((q) => clock - q.t < 1.1); shake = Math.max(0, shake - dt);

      // ---- draw ----
      ctx.setTransform(sc, 0, 0, sc, 0, 0);
      const sx = shake > 0 ? (Math.random() - 0.5) * 14 * shake : 0, sy = shake > 0 ? (Math.random() - 0.5) * 14 * shake : 0;
      ctx.save(); ctx.translate(sx, sy);
      const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#04071a"); bg.addColorStop(1, "#0a0f2c"); ctx.fillStyle = bg; ctx.fillRect(-20, -20, W + 40, H + 40);
      ctx.font = "13px 'JetBrains Mono',monospace"; ctx.textAlign = "center";
      for (const k of cols) { k.y += k.v * dt; if (k.y > H + 20) { k.y = -20; k.ch = Math.random() < 0.5 ? "0" : "1"; } ctx.fillStyle = "rgba(56,232,208,.10)"; ctx.fillText(k.ch, k.x, k.y); ctx.fillStyle = "rgba(56,232,208,.05)"; ctx.fillText(k.ch === "0" ? "1" : "0", k.x, k.y - 22); }
      ctx.strokeStyle = "rgba(155,93,229,.16)"; ctx.lineWidth = 1; for (let i = -10; i <= 10; i++) { ctx.beginPath(); ctx.moveTo(500 + i * 40, H - 78); ctx.lineTo(500 + i * 190, H); ctx.stroke(); } for (let j = 0; j < 4; j++) { const y = H - 78 + j * j * 6 + j * 6; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      if (slowT > 0) { ctx.fillStyle = "rgba(76,201,240,.07)"; ctx.fillRect(0, 0, W, H); }
      // core line
      const cg = ctx.createLinearGradient(0, H - 82, 0, H); cg.addColorStop(0, flash && clock - flash < 0.3 ? "rgba(255,77,109,.5)" : "rgba(56,232,208,.28)"); cg.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = cg; ctx.fillRect(0, H - 82, W, 82);
      ctx.strokeStyle = "#38e8d0"; ctx.lineWidth = 2; ctx.shadowColor = "#38e8d0"; ctx.shadowBlur = 14; ctx.beginPath(); ctx.moveTo(0, H - 78); ctx.lineTo(W, H - 78); ctx.stroke(); ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(233,241,255,.5)"; ctx.font = "700 11px 'JetBrains Mono',monospace"; ctx.textAlign = "left"; ctx.fillText("CORE", 14, H - 60);
      for (let i = 0; i < 5; i++) { ctx.fillStyle = i < lives ? "#38e8d0" : "rgba(255,255,255,.1)"; ctx.shadowColor = "#38e8d0"; ctx.shadowBlur = i < lives ? 8 : 0; ctx.fillRect(60 + i * 24, H - 70, 18, 10); } ctx.shadowBlur = 0;
      // turret
      const tgt = val > 0 ? ps.filter((p) => p.val === val).sort((a, b) => b.y - a.y)[0] : undefined;
      if (tgt) { ctx.strokeStyle = `rgba(255,255,255,${0.25 + 0.5 * Math.min(1, matchT / 0.22)})`; ctx.setLineDash([6, 8]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(500, H - 44); ctx.lineTo(tgt.x, tgt.y); ctx.stroke(); ctx.setLineDash([]); }
      ctx.save(); ctx.translate(500, H - 44); ctx.shadowColor = "#38e8d0"; ctx.shadowBlur = 18; ctx.fillStyle = "#0c1a3a"; ctx.strokeStyle = "#38e8d0"; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(30, 16); ctx.lineTo(0, 8); ctx.lineTo(-30, 16); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.font = "800 22px 'JetBrains Mono',monospace"; ctx.fillText(String(val), 500, H - 8);
      for (const b of beams) { const a = 1 - (clock - b.t) / 0.18; ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 5 * a; ctx.shadowColor = "#38e8d0"; ctx.shadowBlur = 24; ctx.beginPath(); ctx.moveTo(500, H - 70); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.shadowBlur = 0; }
      // packets
      for (const p of ps) {
        const col = p.kind === "boss" ? "#ff4d6d" : p.kind === "emp" ? "#ffd166" : p.kind === "slow" ? "#4cc9f0" : p.kind === "mask" ? "#d56bff" : "#38e8d0";
        const danger = Math.max(0, (p.y - 280) / 200);
        ctx.save(); ctx.translate(p.x, p.y); ctx.shadowColor = col; ctx.shadowBlur = 16 + danger * 14;
        ctx.fillStyle = "rgba(6,10,28,.92)"; ctx.strokeStyle = danger > 0.7 ? "#ff4d6d" : col; ctx.lineWidth = p.kind === "boss" ? 3.4 : 2.4;
        ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6, rr = p.r * (clock - p.hit < 0.12 && p.kind === "boss" ? 1.08 : 1); const X = Math.cos(a) * rr, Y = Math.sin(a) * rr; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
        ctx.textAlign = "center"; ctx.fillStyle = "#fff";
        if (p.kind === "boss") {
          ctx.font = "700 11px 'JetBrains Mono',monospace"; ctx.fillStyle = "#ff9a8a"; ctx.fillText("ROOT PACKET", 0, -34);
          ctx.font = "800 24px 'JetBrains Mono',monospace"; let x0 = -ctx.measureText(p.label).width / 2;
          p.oct.forEach((o, i) => { const t = String(o) + (i < 3 ? "." : ""); ctx.fillStyle = i === p.step ? "#ffd166" : i < p.step ? "rgba(255,255,255,.25)" : "#fff"; ctx.textAlign = "left"; ctx.fillText(t, x0, 8); x0 += ctx.measureText(t).width; });
          ctx.textAlign = "center"; ctx.fillStyle = "#ffd166"; ctx.font = "700 11px 'JetBrains Mono',monospace"; ctx.fillText(`set octet ${p.step + 1} = ${p.oct[p.step]}`, 0, 38);
        } else {
          ctx.font = `800 ${p.label.length > 3 ? 20 : 26}px 'JetBrains Mono',monospace`; ctx.fillText(p.label, 0, p.kind === "mask" ? 2 : 9);
          if (p.kind !== "dec") { ctx.font = "700 9px 'JetBrains Mono',monospace"; ctx.fillStyle = col; ctx.fillText(p.kind === "mask" ? "MASK OCTET" : p.kind === "emp" ? "EMP" : "SLOW", 0, 20); }
          if (p.kind === "mask") { ctx.font = "700 8px 'JetBrains Mono',monospace"; ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.fillText("255.255.255.?", 0, -14); }
        }
        ctx.restore();
      }
      for (const f of fx) { ctx.globalAlpha = Math.max(0, Math.min(1, f.l)); ctx.fillStyle = f.c; ctx.fillRect(f.x, f.y, f.s, f.s); } ctx.globalAlpha = 1;
      for (const q of pops) { const a = 1 - (clock - q.t) / 1.1; ctx.globalAlpha = a; ctx.fillStyle = q.c; ctx.font = "800 18px 'JetBrains Mono',monospace"; ctx.textAlign = "center"; ctx.fillText(q.text, q.x, q.y - (clock - q.t) * 34); } ctx.globalAlpha = 1;
      ctx.restore();
      // scanlines
      ctx.fillStyle = "rgba(0,0,0,.08)"; for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);

      if (performance.now() - hudT > 200) { hudT = performance.now(); setH({ score: Math.round(score), best: Math.max(best, Math.round(score)), lives, level, combo, run, over, kills }); }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); removeEventListener("resize", onResize); removeEventListener("keydown", key); io.disconnect(); try { ac?.close(); } catch { /* ignore */ } };
  }, []);

  return (
    <Frame eyebrow="Arcade" title="Bit Blaster" note="A browser game. The numbers are random every run, and the turret only fires when your bits add up to a packet's number.">
      <div className="bb">
        <div className="bb-bar">
          <span><small>SCORE</small><b>{h.score.toLocaleString()}</b></span>
          <span><small>BEST</small><b>{h.best.toLocaleString()}</b></span>
          <span><small>LEVEL</small><b>{h.level}</b></span>
          <span><small>COMBO</small><b className={h.combo > 2 ? "hot" : ""}>x{1 + Math.floor(Math.min(8, h.combo) / 3)}</b></span>
          <span><small>CORE</small><b>{"▮".repeat(Math.max(0, h.lives))}<i>{"▮".repeat(Math.max(0, 5 - h.lives))}</i></b></span>
          <button className="bb-mini" onClick={() => setMute(!mute)} aria-pressed={mute}>{mute ? "Sound off" : "Sound on"}</button>
        </div>
        <div className="bb-stage">
          <canvas ref={cv} aria-label="Bit Blaster game" />
          {!h.run && (
            <div className={`bb-ov ${h.over ? "bad" : ""}`}>
              <b>{h.over ? "CORE BREACHED" : "BIT BLASTER"}</b>
              {h.over ? <span>Score {h.score.toLocaleString()} · {h.kills} packets destroyed{h.score >= h.best && h.score > 0 ? " · new best" : ""}</span>
                : <span>Packets fall with a number on them. <b style={{ color: "#7ff3ea" }}>Flip the bit switches so they add up to that number</b> and the turret fires. Purple packets are subnet masks: /26 means the last octet is 192. Every few levels a ROOT PACKET brings a full IP address, one octet at a time.</span>}
              <button className="lb-btn" onClick={() => api.current.start()}>{h.over ? "Play again" : "Start game"}</button>
              <small>Keys 1 to 8 flip switches · C clears · or tap the switches</small>
            </div>
          )}
        </div>
        <div className="bb-sw" role="group" aria-label="Bit switches">
          {bits.map((b, i) => (
            <button key={i} className={b ? "on" : ""} onClick={() => api.current.toggle(i)} aria-pressed={!!b} aria-label={`Bit ${WEIGHTS[i]}`}>
              <em>{i + 1}</em><strong>{b}</strong><small>{hard ? "?" : WEIGHTS[i]}</small>
            </button>
          ))}
          <div className="bb-val"><small>VALUE</small><b>{value}</b>
            <button className="bb-mini" onClick={() => api.current.clear()}>Clear</button>
            <button className="bb-mini" onClick={() => setHard(!hard)} aria-pressed={hard}>{hard ? "Hard: weights hidden" : "Hide weights"}</button>
          </div>
        </div>
      </div>
    </Frame>
  );
}
