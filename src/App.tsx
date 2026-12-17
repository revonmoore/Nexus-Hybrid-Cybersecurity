import React, { useState, useEffect, useRef } from "react";
import MonitorHome from "./MonitorHome";
import { XssPage, DdosPage, ThreatModelPage, ArchitecturePage } from "./SecurityOps";
import { BotnetPage, ModelsPage } from "./ResearchPages";
import { PaperPage } from "./PaperPage";
import { FilmPage } from "./FilmPage";
import HudFrame from "./HudFrame";
import Motion from "./Motion";
import ConsolePage from "./Platform";
import Landing from "./Landing";
import PageHero from "./PageHero";
import CompanySections from "./Company";
import PageLab from "./PageLabs";
import NocCenter from "./Noc";
import { PACK_THEMES, PACK_IDS } from "./themePacks";
import NexusAI from "./NexusAI";
import MusicPlayer from "./MusicPlayer";
import { askAssistant } from "./NexusAI";
import SiteControlHost from "./SiteControlHost";
import DigitalPersonPage from "./DigitalPerson";
import NexusSecurity from "./NexusSecurity";
import SecurityStatusCenter from "./SecurityStatusCenter";
import UnifiedThreatStatus from "./components/UnifiedThreatStatus";
import { safeLocalGet, VALID_BG_STYLES, VALID_ANIM_SPEED } from "./NexusSecurity";
import AuthPanel from "./components/AuthPanel";
import AdminPanel from "./components/AdminPanel";
import DatabaseCenterPage from "./components/DatabaseCenter";
import type { Profile, NetworkEventRow } from "./types/database";
import { getRecentNetworkEvents } from "./services/database";
import { setupNetworkMonitor } from "./lib/networkMonitor";

type Page = "home" | "about" | "tech" | "cyber" | "network" | "database" | "monitor" | "platform" | "threat" | "architecture" | "botnet" | "ddos" | "xss" | "avatar" | "models" | "paper" | "film";

/* ══════════════════════════════════════════════════════
   CANVAS HOOK
   Manages a fullscreen canvas with requestAnimationFrame.
══════════════════════════════════════════════════════ */
function useAnimCanvas(
  drawFn: (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void,
  animate = false
) {
  const ref = useRef<HTMLCanvasElement>(null);
  const fnRef = useRef(drawFn);
  fnRef.current = drawFn;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    let raf = 0, t = 0;
    const resize = () => { el.width = window.innerWidth; el.height = window.innerHeight; };
    resize();
    window.addEventListener("resize", resize);
    const still = () => { fnRef.current(ctx, el.width, el.height, t++); }; /* default: a single static frame */
    if (!animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { still(); return () => { window.removeEventListener("resize", resize); }; }
    let last = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || now - last < 33) return; // about 30 frames per second, paused in background tabs
      last = now; still();
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, [animate]);
  return ref;
}

/* ══════════════════════════════════════════════════════
   CANVAS PALETTE — mutable, theme-driven, smoothly blended
   7 RGB tuples: [primary, secondary, aqua, hot, warm, cool, violet]
══════════════════════════════════════════════════════ */
type CP = [number,number,number];
const CANVAS_PALS: Record<string, readonly CP[]> = {
  ...Object.fromEntries(PACK_THEMES.map((p) => [p.id, p.pal as readonly CP[]])),
  aurora:  [[0,210,200],[155,93,229],[0,190,255],[220,70,110],[255,120,50],[0,160,240],[180,50,220]],
  cyber:   [[0,230,255],[0,88,210],[0,185,230],[0,120,255],[20,160,255],[0,60,195],[50,130,255]],
  void:    [[180,80,255],[120,40,220],[145,65,240],[100,30,200],[200,100,255],[80,20,185],[165,60,245]],
  inferno: [[255,80,30],[200,20,100],[255,50,55],[255,160,0],[255,100,20],[180,20,80],[255,40,80]],
  neon:    [[0,255,200],[230,0,255],[0,225,200],[255,0,190],[195,0,255],[0,200,180],[220,0,230]],
  crimson: [[255,35,65],[200,20,60],[255,80,50],[255,160,20],[210,40,20],[160,10,30],[255,60,30]],
  cosmic:  [[80,150,255],[200,40,240],[125,85,255],[255,45,185],[160,45,255],[40,100,240],[220,65,255]],
};
let _cpPrev: readonly CP[] = CANVAS_PALS["aurora"]!;
let _cpNext: readonly CP[] = CANVAS_PALS["aurora"]!;
let _cpBlend = 1.0;
let _cpRaf = 0;
function _lerp3(a: CP, b: CP, t: number): CP {
  return [Math.round(a[0]+(b[0]-a[0])*t), Math.round(a[1]+(b[1]-a[1])*t), Math.round(a[2]+(b[2]-a[2])*t)];
}
const _FB: CP = [0, 210, 200];
function getCP(): CP[] {
  const next = _cpNext as CP[];
  if (_cpBlend >= 1 || !next.length) return next.length ? next : CANVAS_PALS["aurora"] as CP[];
  const prev = _cpPrev as CP[];
  return next.map((b, i) => { const a = prev[i]; return a ? _lerp3(a, b, _cpBlend) : b; });
}
/** Safe palette lookup — never returns undefined */
function cp(pal: CP[], i: number): CP {
  return pal[((i % pal.length) + pal.length) % pal.length] ?? _FB;
}
function startCanvasBlend(id: string) {
  const tgt = CANVAS_PALS[id] ?? CANVAS_PALS["aurora"]!;
  _cpPrev = getCP();
  _cpNext = tgt;
  _cpBlend = 0;
  cancelAnimationFrame(_cpRaf);
  const tick = () => { _cpBlend = Math.min(1, _cpBlend + 0.025); if (_cpBlend < 1) _cpRaf = requestAnimationFrame(tick); else _cpPrev = _cpNext; };
  _cpRaf = requestAnimationFrame(tick);
}

/* ══════════════════════════════════════════════════════
   STARFIELD BASE CANVAS — always present on all pages
   Twinkling stars on dark space, some warm-tinted.
══════════════════════════════════════════════════════ */
type StarDot = { x: number; y: number; r: number; ph: number; spd: number; warm: boolean };

function StarfieldBase() {
  const data = useRef<StarDot[]>([]);
  const neb = useRef({ at: -9999, c1: "#00d2c8", c2: "#9b5de5", c3: "#ff5470" });
  const shoot = useRef<{ next: number; list: { x: number; y: number; vx: number; vy: number; born: number; life: number; len: number }[] }>({ next: 0, list: [] });
  const lastSize = useRef({ w: 0, h: 0 });

  const ref = useAnimCanvas((ctx, w, h, t) => {
    if (!data.current.length || Math.abs(lastSize.current.w - w) > 300) {
      lastSize.current = { w, h };
      data.current = Array.from({ length: 320 }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        r: Math.random() * 1.8 + 0.3,
        ph: Math.random() * Math.PI * 2,
        spd: Math.random() * 0.022 + 0.004,
        warm: Math.random() < 0.12,
      }));
    }
    // Deep space gradient base
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.35, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
    bg.addColorStop(0, "#040c22");
    bg.addColorStop(0.55, "#020810");
    bg.addColorStop(1, "#010407");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Drifting nebula clouds in the current theme colours (slow, soft, behind the stars)
    const tn = performance.now();
    if (tn - neb.current.at > 2000) {
      const cs = getComputedStyle(document.documentElement);
      neb.current = { at: tn, c1: cs.getPropertyValue("--primary").trim() || "#00d2c8", c2: cs.getPropertyValue("--accent-purple").trim() || "#9b5de5", c3: cs.getPropertyValue("--accent-red").trim() || "#ff5470" };
    }
    const R = Math.max(w, h);
    const clouds: [string, number, number, number, number, number, number][] = [
      [neb.current.c1, 0.22, 0.28, 0.16, 0.12, 0.00021, 0.55],
      [neb.current.c2, 0.78, 0.35, 0.18, 0.14, 0.00017, 0.60],
      [neb.current.c3, 0.55, 0.78, 0.20, 0.10, 0.00013, 0.45],
      [neb.current.c1, 0.90, 0.85, 0.12, 0.10, 0.00025, 0.35],
    ];
    clouds.forEach(([col, bx, by, ax, ay, sp, rad], i) => {
      const cx = (bx + Math.sin(tn * sp + i * 2) * ax) * w, cy = (by + Math.cos(tn * sp * 0.8 + i) * ay) * h, r = rad * R;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, col); g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = 0.11 + 0.04 * Math.sin(tn * sp * 1.7 + i); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
    ctx.globalAlpha = 1;
    // Shooting stars: one streaks across every few seconds
    const nowMs = performance.now();
    if (nowMs > shoot.current.next && shoot.current.list.length < 2) {
      const ang = (Math.PI / 180) * (20 + Math.random() * 25);
      shoot.current.list.push({ x: Math.random() * w * 0.8, y: Math.random() * h * 0.45, vx: Math.cos(ang), vy: Math.sin(ang), born: nowMs, life: 900 + Math.random() * 500, len: 90 + Math.random() * 90 });
      shoot.current.next = nowMs + 2500 + Math.random() * 4500;
    }
    shoot.current.list = shoot.current.list.filter((m) => nowMs - m.born < m.life);
    for (const m of shoot.current.list) {
      const k = (nowMs - m.born) / m.life, dist = k * Math.max(w, h) * 0.7;
      const hx = m.x + m.vx * dist, hy = m.y + m.vy * dist, fade = Math.sin(Math.PI * k);
      const g = ctx.createLinearGradient(hx, hy, hx - m.vx * m.len, hy - m.vy * m.len);
      g.addColorStop(0, `rgba(255,255,255,${0.95 * fade})`); g.addColorStop(1, "rgba(160,200,255,0)");
      ctx.strokeStyle = g; ctx.lineWidth = 1.8; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - m.vx * m.len, hy - m.vy * m.len); ctx.stroke();
      ctx.beginPath(); ctx.arc(hx, hy, 1.8, 0, Math.PI * 2); ctx.fillStyle = `rgba(255,255,255,${fade})`; ctx.fill();
    }
    // Stars
    for (const s of data.current) {
      const a = 0.2 + 0.8 * Math.abs(Math.sin(t * s.spd + s.ph));
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = s.warm ? `rgba(255,228,180,${a * 0.65})` : `rgba(200,222,255,${a})`;
      ctx.fill();
    }
  }, true);

  return <canvas ref={ref} style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none" }} />;
}

/* ══════════════════════════════════════════════════════
   HOME BG — module-level reactive state + all 10 background renderers
   Canvas reads these vars every frame — no prop drilling needed.
══════════════════════════════════════════════════════ */
type BgStyle = "space" | "particles" | "flow" | "cyberpunk-city" | "hyperspace" | "milky-way";
type AnimSpeed = "slower" | "normal" | "faster";

let _bgStyle: BgStyle   = safeLocalGet("hpBgStyle",  VALID_BG_STYLES,  "space");
let _animSpeed: AnimSpeed = safeLocalGet("hpAnimSpeed", VALID_ANIM_SPEED, "normal");
// Boolean flags stored as "0"/"1" — any non-"0" value is treated as true (safe default)
let _bgAnim:    boolean = (() => { try { return localStorage.getItem("hpBgAnim")    !== "0"; } catch { return true; } })();
let _particles: boolean = (() => { try { return localStorage.getItem("hpParticles") !== "0"; } catch { return true; } })();
let _ambient:   boolean = (() => { try { return localStorage.getItem("hpAmbient")   !== "0"; } catch { return true; } })();

// Set initial body class so CSS can hide HomeDecorLayer for non-space backgrounds
(function _initBgClass() {
  const all = ["hp-bg-space","hp-bg-particles","hp-bg-flow","hp-bg-cyberpunk-city","hp-bg-hyperspace","hp-bg-milky-way"];
  all.forEach(c => document.body.classList.remove(c));
  document.body.classList.add(`hp-bg-${_bgStyle}`);
  if (!_bgAnim) document.body.classList.add("hp-no-anim");
  if (!_particles) document.body.classList.add("hp-no-particles");
})();

// ── space ────────────────────────────────────────────────────────────────────
function _drawSpace(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, spd: number, pal: CP[], pts: boolean, amb: boolean, d: Record<string,any>) {
  type SS = { x: number; y: number; r: number; ph: number; spd: number; warm: boolean };
  if (!d.stars || d.sw !== w) {
    d.sw = w;
    d.stars = Array.from({ length: 350 }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: Math.random() * 1.8 + 0.3,
      ph: Math.random() * Math.PI * 2, spd: Math.random() * 0.02 + 0.004, warm: Math.random() < 0.1,
    }));
  }
  const bg = ctx.createRadialGradient(w*0.5, h*0.35, 0, w*0.5, h*0.5, Math.max(w,h)*0.9);
  bg.addColorStop(0, "#040c22"); bg.addColorStop(0.55, "#020810"); bg.addColorStop(1, "#010407");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  if (pts) {
    for (const s of d.stars as SS[]) {
      const a = 0.2 + 0.8 * Math.abs(Math.sin(t * spd * s.spd + s.ph));
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = s.warm ? `rgba(255,228,180,${a*0.65})` : `rgba(200,222,255,${a})`; ctx.fill();
    }
  }
  if (amb) {
    const c0 = cp(pal, 0);
    const ng = ctx.createRadialGradient(w*0.72, h*0.18, 0, w*0.72, h*0.18, w*0.55);
    ng.addColorStop(0, `rgba(${c0[0]},${c0[1]},${c0[2]},0.07)`); ng.addColorStop(1, "transparent");
    ctx.fillStyle = ng; ctx.fillRect(0, 0, w, h);
  }
}

// ── particles ────────────────────────────────────────────────────────────────
function _drawParticles(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, spd: number, pal: CP[], showPts: boolean, d: Record<string,any>) {
  type Pt = { x: number; y: number; vx: number; vy: number; r: number; ci: number; ph: number };
  if (!d.pts) {
    d.pts = Array.from({ length: 80 }, () => ({
      x: Math.random()*w, y: Math.random()*h,
      vx: (Math.random()-0.5)*0.5, vy: (Math.random()-0.5)*0.5,
      r: Math.random()*2.5+0.5, ci: Math.floor(Math.random()*7), ph: Math.random()*Math.PI*2,
    }));
  }
  ctx.fillStyle = "rgba(2,6,16,0.2)"; ctx.fillRect(0, 0, w, h);
  const pts2 = d.pts as Pt[];
  for (const p of pts2) {
    p.x += p.vx * spd; p.y += p.vy * spd;
    if (p.x < 0) p.x = w; if (p.x > w) p.x = 0;
    if (p.y < 0) p.y = h; if (p.y > h) p.y = 0;
  }
  for (let i = 0; i < pts2.length; i++) {
    for (let j = i+1; j < pts2.length; j++) {
      const dx = pts2[i].x - pts2[j].x, dy = pts2[i].y - pts2[j].y;
      const dist = Math.sqrt(dx*dx+dy*dy);
      if (dist < 155) {
        const ca = cp(pal, pts2[i].ci), cb = cp(pal, pts2[j].ci);
        ctx.beginPath(); ctx.moveTo(pts2[i].x, pts2[i].y); ctx.lineTo(pts2[j].x, pts2[j].y);
        ctx.strokeStyle = `rgba(${(ca[0]+cb[0])>>1},${(ca[1]+cb[1])>>1},${(ca[2]+cb[2])>>1},${(1-dist/155)*0.36})`;
        ctx.lineWidth = 0.75; ctx.stroke();
      }
    }
  }
  if (showPts) {
    for (const p of pts2) {
      const pulse = 0.72 + 0.28 * Math.sin(t*spd*0.04+p.ph);
      const dc = cp(pal, p.ci);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r*pulse, 0, Math.PI*2);
      ctx.fillStyle = `rgba(${dc[0]},${dc[1]},${dc[2]},0.85)`; ctx.fill();
    }
  }
}

// ── abstract flow ────────────────────────────────────────────────────────────
function _drawFlow(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, spd: number, pal: CP[], amb: boolean) {
  ctx.fillStyle = "#020810"; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 5; i++) {
    const c = cp(pal, i);
    const ph = t*spd*0.007*(1+i*0.4)+i*2;
    const grad = ctx.createLinearGradient(w*(0.1+0.2*i+0.08*Math.sin(ph)), 0, w*(0.9-0.12*i+0.08*Math.cos(ph*0.7)), h);
    const alpha = amb ? 0.14 : 0.08;
    grad.addColorStop(0, "transparent");
    grad.addColorStop(0.3+0.1*Math.sin(ph*1.3), `rgba(${c[0]},${c[1]},${c[2]},${alpha})`);
    grad.addColorStop(0.7+0.1*Math.cos(ph*0.9), `rgba(${c[0]},${c[1]},${c[2]},${alpha*0.5})`);
    grad.addColorStop(1, "transparent");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  }
  for (let i = 0; i < 5; i++) {
    const c = cp(pal, i+1);
    const ph = t*spd*0.006+i*1.5;
    const yC = h*(0.15+i*0.18);
    ctx.beginPath(); ctx.moveTo(0, yC);
    for (let x = 0; x <= w; x += 6) ctx.lineTo(x, yC+Math.sin(x*0.003+ph)*80+Math.cos(x*0.005+ph*0.7)*35);
    ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${amb ? 0.38 : 0.22})`; ctx.lineWidth = 1.5; ctx.stroke();
  }
}

// ── cyberpunk city ───────────────────────────────────────────────────────────
function _drawCyberpunkCity(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, spd: number, pal: CP[], pts: boolean, amb: boolean, d: Record<string,any>) {
  if (!d.blds) {
    d.blds = Array.from({ length: 52 }, (_, i) => {
      const layer = i < 20 ? 2 : i < 38 ? 1 : 0;
      return {
        x: (i/52)*w*1.28-w*0.14, layer,
        bw: layer===0 ? 80+Math.random()*130 : layer===1 ? 50+Math.random()*85 : 28+Math.random()*55,
        bh: h*(layer===0 ? 0.38+Math.random()*0.42 : layer===1 ? 0.24+Math.random()*0.34 : 0.14+Math.random()*0.22),
        ci: Math.floor(Math.random()*3), neon: Math.random()>0.35,
        wins: Array.from({ length: 70 }, () => ({ wx: Math.random(), wy: Math.random(), on: Math.random()>0.38, ph: Math.random()*Math.PI*2 })),
      };
    });
    d.rain = Array.from({ length: 160 }, () => ({ x: Math.random()*w, y: Math.random()*h, l: 8+Math.random()*14, spd: 3.5+Math.random()*5 }));
    d.vehs = Array.from({ length: 6 }, (_, i) => ({ x: (i/6)*w, y: h*(0.28+Math.random()*0.22), spd: 0.4+Math.random()*0.9, dir: Math.random()>0.5?1:-1 }));
  }
  const c0 = cp(pal, 0), c1 = cp(pal, 1), c2 = cp(pal, 2);
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, `rgb(${c2[0]>>3},${c2[1]>>3},${c2[2]>>3})`); sky.addColorStop(0.45, "#010508"); sky.addColorStop(1, "#010307");
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  if (amb) {
    const haze = ctx.createLinearGradient(0, h*0.55, 0, h);
    haze.addColorStop(0, "transparent"); haze.addColorStop(1, `rgba(${c0[0]},${c0[1]},${c0[2]},0.22)`);
    ctx.fillStyle = haze; ctx.fillRect(0, 0, w, h);
    const bloom = ctx.createRadialGradient(w*0.32, h*0.82, 0, w*0.32, h*0.82, w*0.42);
    bloom.addColorStop(0, `rgba(${c1[0]},${c1[1]},${c1[2]},0.1)`); bloom.addColorStop(1, "transparent");
    ctx.fillStyle = bloom; ctx.fillRect(0, 0, w, h);
  }
  for (const layer of [2,1,0]) {
    for (const b of (d.blds as any[]).filter((b2: any) => b2.layer === layer)) {
      const plx = Math.sin(t*spd*0.0015+b.ci) * (layer===0 ? 2.2 : layer===1 ? 1.1 : 0.45);
      const bx = b.x + plx;
      const df = layer===2 ? 0.045 : layer===1 ? 0.08 : 0.12;
      const bc = cp(pal, b.ci as number);
      ctx.fillStyle = `rgb(${Math.round(bc[0]*df)},${Math.round(bc[1]*df)},${Math.round(bc[2]*df)})`; ctx.fillRect(bx, h-b.bh, b.bw, b.bh);
      for (const win of (b.wins as any[])) {
        if (win.wy > 0.94) continue;
        const wy = h-b.bh+win.wy*b.bh*0.88, wx = bx+win.wx*(b.bw-4);
        const flicker = Math.sin(t*spd*0.04+win.ph);
        const a = win.on ? (layer===0 ? 0.72+0.28*flicker : 0.5) : 0.07;
        ctx.fillStyle = `rgba(${bc[0]},${bc[1]},${bc[2]},${a})`;
        ctx.fillRect(wx, wy, layer===0 ? 4 : 3, layer===0 ? 6 : 4);
      }
      if (layer===0 && b.neon && amb) {
        const nc = cp(pal, ((b.ci as number)+2)%7);
        const signA = 0.65+0.35*Math.sin(t*spd*0.07+b.ci);
        ctx.shadowColor = `rgba(${nc[0]},${nc[1]},${nc[2]},0.85)`; ctx.shadowBlur = 12;
        ctx.fillStyle = `rgba(${nc[0]},${nc[1]},${nc[2]},${signA})`;
        ctx.fillRect(bx+b.bw*0.1, h-b.bh-4, b.bw*0.82, 4);
        ctx.shadowBlur = 0;
      }
    }
  }
  for (const v of d.vehs as any[]) {
    v.x += v.spd * v.dir * spd;
    if (v.x > w+50) v.x = -50; if (v.x < -50) v.x = w+50;
    ctx.fillStyle = `rgba(${c0[0]},${c0[1]},${c0[2]},0.72)`;
    ctx.fillRect(v.x-14, v.y-2, 28, 5);
    if (amb) {
      ctx.shadowColor = `rgba(${c0[0]},${c0[1]},${c0[2]},0.9)`; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(v.dir>0 ? v.x+14 : v.x-14, v.y, 2.5, 0, Math.PI*2); ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  if (pts) {
    ctx.lineWidth = 0.8;
    for (const r of d.rain as any[]) {
      r.y += r.spd * spd; if (r.y > h+r.l) { r.y = -r.l; r.x = Math.random()*w; }
      ctx.beginPath(); ctx.moveTo(r.x, r.y); ctx.lineTo(r.x+1, r.y+r.l);
      ctx.strokeStyle = `rgba(${c0[0]},${c0[1]},${c0[2]},0.16)`; ctx.stroke();
    }
  }
}

// ── hyperspace ───────────────────────────────────────────────────────────────
function _drawHyperspace(ctx: CanvasRenderingContext2D, w: number, h: number, _t: number, spd: number, pal: CP[], d: Record<string,any>) {
  type HS = { angle: number; r: number; spd: number; ci: number };
  if (!d.streaks) {
    d.streaks = Array.from({ length: 260 }, () => ({
      angle: Math.random()*Math.PI*2, r: Math.random()*70+5,
      spd: Math.random()*0.042+0.012, ci: Math.floor(Math.random()*7),
    }));
  }
  const cx = w*0.5, cy = h*0.5;
  const maxR = Math.sqrt(w*w+h*h)*0.72;
  ctx.fillStyle = "rgba(2,6,16,0.2)"; ctx.fillRect(0, 0, w, h);
  for (const s of d.streaks as HS[]) {
    const pr = s.r;
    s.r += (s.r*s.spd+0.28)*spd;
    if (s.r > maxR) { s.r = Math.random()*45; s.angle = Math.random()*Math.PI*2; continue; }
    const x1 = cx+Math.cos(s.angle)*pr, y1 = cy+Math.sin(s.angle)*pr;
    const x2 = cx+Math.cos(s.angle)*s.r, y2 = cy+Math.sin(s.angle)*s.r;
    const prog = s.r/maxR;
    const col = cp(pal, s.ci);
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},0)`);
    g.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},${Math.min(0.92,prog*2.2)})`);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.strokeStyle = g; ctx.lineWidth = Math.min(2.8, prog*3.2); ctx.stroke();
  }
}

// ── milky way ────────────────────────────────────────────────────────────────
function _drawMilkyWay(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, spd: number, pal: CP[], pts: boolean, amb: boolean, d: Record<string,any>) {
  if (!d.stars) {
    d.stars = Array.from({ length: 650 }, () => ({
      x: Math.random()*2000, y: Math.random()*1200,
      r: Math.random()*1.5+0.1, ph: Math.random()*Math.PI*2, spd2: Math.random()*0.01+0.002,
      layer: Math.floor(Math.random()*3),
    }));
    d.shooters = Array.from({ length: 3 }, () => ({
      x: Math.random()*2000, y: Math.random()*400, active: false,
      timer: Math.floor(Math.random()*280), vx: 0, vy: 0, life: 0,
    }));
  }
  const c6 = cp(pal, 6);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, `rgb(${c6[0]>>4},${c6[1]>>4},${c6[2]>>4})`); bg.addColorStop(0.5, "#010407"); bg.addColorStop(1, "#000205");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  if (amb) {
    const c0 = cp(pal, 0), c1 = cp(pal, 1);
    const bandY = h*0.42+Math.sin(t*spd*0.001)*h*0.04;
    const bandAngle = Math.sin(t*spd*0.0007)*0.12+0.12;
    for (let i = 0; i < 6; i++) {
      const yOff = (i-2.5)*38;
      const c = i%2===0 ? c0 : c1;
      const band = ctx.createLinearGradient(0, bandY+yOff-55, 0, bandY+yOff+55);
      band.addColorStop(0, "transparent");
      band.addColorStop(0.5, `rgba(${c[0]},${c[1]},${c[2]},${0.085-Math.abs(i-2.5)*0.012})`);
      band.addColorStop(1, "transparent");
      ctx.save(); ctx.translate(w/2, bandY); ctx.rotate(bandAngle);
      ctx.fillStyle = band; ctx.fillRect(-w, yOff-55, w*2, 110); ctx.restore();
    }
  }
  if (pts) {
    for (const s of d.stars as any[]) {
      const drift = (s.layer+1)*0.0003*spd;
      const sx = ((s.x+t*drift*w*0.02)%w+w)%w;
      const sy = (s.y/1200)*h;
      const a = 0.22+0.65*Math.abs(Math.sin(t*spd*s.spd2+s.ph));
      ctx.beginPath(); ctx.arc(sx, sy, Math.max(0.3, s.r*(0.7+0.3*a)), 0, Math.PI*2);
      const tintC = cp(pal, s.layer*2);
      ctx.fillStyle = s.layer===2 && s.r>1.0 ? `rgba(${tintC[0]},${tintC[1]},${tintC[2]},${a*0.65})` : `rgba(220,235,255,${a*0.78})`;
      ctx.fill();
    }
  }
  for (const sh of d.shooters as any[]) {
    sh.timer--;
    if (sh.timer <= 0 && !sh.active) {
      sh.active = true; sh.x = Math.random()*w; sh.y = Math.random()*h*0.42;
      sh.vx = 4+Math.random()*5; sh.vy = 1.2+Math.random()*2; sh.life = 38;
    }
    if (sh.active) {
      sh.x += sh.vx*spd; sh.y += sh.vy*spd; sh.life--;
      const sc = cp(pal, 0);
      ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(sh.x-sh.vx*6, sh.y-sh.vy*6);
      ctx.strokeStyle = `rgba(${sc[0]},${sc[1]},${sc[2]},${sh.life/38*0.75})`; ctx.lineWidth = 1.5; ctx.stroke();
      if (sh.life <= 0) { sh.active = false; sh.timer = 200+Math.floor(Math.random()*300); }
    }
  }
}

/* ══════════════════════════════════════════════════════
   HOME BG CANVAS — renders the active background style
══════════════════════════════════════════════════════ */
function HomeBgCanvas() {
  const dataRef = useRef<Record<string,any>>({});
  const lastStyleRef = useRef<string>("");
  const frozenRef = useRef(false);

  const ref = useAnimCanvas((ctx, w, h, t) => {
    const style = _bgStyle;
    const spd = _animSpeed === "slower" ? 0.45 : _animSpeed === "faster" ? 1.75 : 1.0;
    if (lastStyleRef.current !== style) {
      lastStyleRef.current = style; dataRef.current = {}; frozenRef.current = false;
    }
    if (!_bgAnim) {
      if (frozenRef.current) return;
      frozenRef.current = true;
    } else {
      frozenRef.current = false;
    }
    const d = dataRef.current;
    const pal = getCP();
    const pts = _particles, amb = _ambient;
    switch (style) {
      case "space":          _drawSpace(ctx, w, h, t, spd, pal, pts, amb, d); break;
      case "particles":      _drawParticles(ctx, w, h, t, spd, pal, pts, d); break;
      case "flow":           _drawFlow(ctx, w, h, t, spd, pal, amb); break;
      case "cyberpunk-city": _drawCyberpunkCity(ctx, w, h, t, spd, pal, pts, amb, d); break;
      case "hyperspace":     _drawHyperspace(ctx, w, h, t, spd, pal, d); break;
      case "milky-way":      _drawMilkyWay(ctx, w, h, t, spd, pal, pts, amb, d); break;
    }
  });

  return <canvas ref={ref} style={{ position: "fixed", inset: 0, zIndex: 1, pointerEvents: "none" }} />;
}

/* ══════════════════════════════════════════════════════
   TECH: PARTICLE NETWORK CANVAS
   Particles float and connect with lines when nearby.
   Cyan dominant, orange accents, subtle green nodes.
══════════════════════════════════════════════════════ */
type NetPt = { x: number; y: number; vx: number; vy: number; r: number; ci: number; ph: number };

function TechParticleCanvas() {
  const data = useRef<NetPt[]>([]);

  const ref = useAnimCanvas((ctx, w, h, t) => {
    // Reinit if empty or stale (e.g. after HMR with old hue-based structs)
    if (!data.current.length || (data.current[0] as any).hue !== undefined) {
      data.current = Array.from({ length: 80 }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.52,
        vy: (Math.random() - 0.5) * 0.52,
        r: Math.random() * 2.6 + 0.7,
        ci: Math.floor(Math.random() * 7),
        ph: Math.random() * Math.PI * 2,
      }));
    }

    ctx.fillStyle = "rgba(2, 6, 16, 0.2)";
    ctx.fillRect(0, 0, w, h);

    const pts = data.current;
    for (const p of pts) {
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0) p.x = w; if (p.x > w) p.x = 0;
      if (p.y < 0) p.y = h; if (p.y > h) p.y = 0;
    }
    // Lines
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const dx = pts[i].x - pts[j].x, dy = pts[i].y - pts[j].y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < 160) {
          const tpal = getCP();
          const ca = cp(tpal, pts[i].ci ?? 0), cb = cp(tpal, pts[j].ci ?? 0);
          const rm = (ca[0]+cb[0])>>1, gm = (ca[1]+cb[1])>>1, bm = (ca[2]+cb[2])>>1;
          ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[j].x, pts[j].y);
          ctx.strokeStyle = `rgba(${rm},${gm},${bm},${(1-d/160)*0.38})`;
          ctx.lineWidth = 0.75; ctx.stroke();
        }
      }
    }
    // Dots
    const dpal = getCP();
    for (const p of pts) {
      const pulse = 0.72 + 0.28 * Math.sin(t * 0.042 + p.ph);
      const dc = cp(dpal, p.ci ?? 0);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * pulse, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${dc[0]},${dc[1]},${dc[2]},0.88)`; ctx.fill();
    }
  });

  return <canvas ref={ref} style={{ position: "fixed", inset: 0, zIndex: 1, pointerEvents: "none" }} />;
}

/* ══════════════════════════════════════════════════════
   CYBER: DIGITAL RAIN CANVAS
   Multi-glyph alien-code data stream with aurora palette.
   Seven distinct glyph pools that rotate per-column so no
   two columns look alike; individual glyphs mutate randomly.
══════════════════════════════════════════════════════ */

// Seven thematic glyph pools — each column draws from one primary pool
// but occasionally borrows from others for variety.
const GLYPH_POOLS = [
  // 0 — binary / hex / numbers
  "01010110011010010110001001100101110100110100111001011001001100010010001101011",
  // 1 — Latin letters + code punctuation
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefg{}[]<>/\\|+=*&^%$#@!?~;:",
  // 2 — hex digits + code operators
  "0123456789ABCDEF01101010 {}[]<>=+-*/|&^~",
  // 3 — geometric / block / box-drawing
  "▓▒░█▄▀■□▪▫◆◇◈◉○●◎◐◑◒◓◔◕⬛⬜▲△▼▽◀▶◁▷⬡⬢⬣",
  // 4 — arrows / directional / circuit-like
  "↑↓←→↗↘↙↖↕↔⇒⇐⇑⇓⇔⇕⟵⟶⟷⤴⤵↺↻⟳⟲⇄⇅⇌⇍⇎⇏⊕⊗⊙⊚",
  // 5 — math / logic / scientific
  "∑∏∫∂∇∆∞≈≠≡≤≥±×÷√∛∜∝∈∉∩∪⊂⊃⊄⊅∀∃∄¬∧∨⊻⊼⊽⊕⊗∘∙",
  // 6 — runic / alien / sci-fi glyphs (Unicode misc)
  "ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟᛠᛡᛢᛣᛤᛥᛦ⌬⌭⌮⌯⌰⌱⌲⌳⌴⌵⎔⎕⏣⏥⏧⏩⏫⏬⏭⏮⟐⟑⟒⟓⟔⟕⟖⟗⟘⟙",
] as const;

// Aurora color palette as [r,g,b] tuples — columns pick a hue index
const RAIN_HUES: readonly [number,number,number][] = [
  [0,   210, 200],  // 0 teal-cyan
  [155,  93, 229],  // 1 purple
  [0,   190, 255],  // 2 aqua
  [220,  70, 110],  // 3 red-pink
  [255, 120,  50],  // 4 orange
  [0,   160, 240],  // 5 deep-blue cyan
  [180,  50, 220],  // 6 violet-purple
];

// Per-column state — richer than before
type RainCol2 = {
  x: number;
  y: number;
  spd: number;
  len: number;
  pool: number;       // primary glyph pool index
  hue: number;        // primary color index into RAIN_HUES
  hue2: number;       // secondary color for tail gradient
  fontSize: number;   // 11–16px for depth
  mutRate: number;    // how often glyphs mutate (0–1 probability per frame)
  glyphs: string[];   // current live glyph buffer for this column
  stagger: number;    // frame offset so columns don't all change together
};

function pickGlyph(pool: number, extra: number): string {
  // mix primary pool with a small chance from a random other pool
  const src = Math.random() < 0.12
    ? GLYPH_POOLS[Math.floor(Math.random() * GLYPH_POOLS.length)]
    : GLYPH_POOLS[pool];
  // extra ensures Unicode surrogate pairs don't break — spread to get real chars
  const chars = [...src];
  return chars[(extra + Math.floor(Math.random() * chars.length)) % chars.length] || "0";
}

function makeColumn(x: number, h: number): RainCol2 {
  const len = Math.floor(Math.random() * 28 + 6);
  const pool = Math.floor(Math.random() * GLYPH_POOLS.length);
  return {
    x,
    y: Math.random() * -h,
    spd: Math.random() * 1.8 + 0.3,
    len,
    pool,
    hue:  Math.floor(Math.random() * 7) % 7,
    hue2: Math.floor(Math.random() * 7) % 7,
    fontSize: Math.floor(Math.random() * 5) + 11,   // 11-15px
    mutRate: Math.random() * 0.06 + 0.01,
    glyphs: Array.from({ length: len }, (_, i) => pickGlyph(pool, i)),
    stagger: Math.floor(Math.random() * 60),
  };
}

function DigitalRainCanvas() {
  const cols = useRef<RainCol2[]>([]);
  const lastW = useRef(0);

  const ref = useAnimCanvas((ctx, w, h, t) => {
    const GRID = 20; // column spacing
    const palette = getCP();

    // Rebuild on width change
    if (Math.abs(lastW.current - w) > GRID * 4 || !cols.current.length) {
      lastW.current = w;
      const n = Math.floor(w / GRID) + 1;
      cols.current = Array.from({ length: n }, (_, i) => makeColumn(i * GRID + 4, h));
    }

    // Very faint trail — keep background visible but smear slightly
    ctx.fillStyle = "rgba(2, 5, 14, 0.06)";
    ctx.fillRect(0, 0, w, h);

    for (const c of cols.current) {
      // Advance column
      c.y += c.spd;
      const lineH = c.fontSize + 4;

      // Recycle when fully below viewport
      if (c.y - c.len * lineH > h) {
        const fresh = makeColumn(c.x, h);
        Object.assign(c, fresh);
        continue;
      }

      // Mutate random glyphs each frame based on mutRate + stagger
      if ((t + c.stagger) % 4 === 0) {
        const numMuts = Math.ceil(c.mutRate * c.len);
        for (let m = 0; m < numMuts; m++) {
          const gi = Math.floor(Math.random() * c.len);
          c.glyphs[gi] = pickGlyph(c.pool, gi + t);
        }
      }

      // Slowly drift hue — color shift over time
      if ((t + c.stagger) % 180 === 0) {
        c.hue2 = ((c.hue % 7) + 7) % 7;
        c.hue  = (c.hue2 + 1 + Math.floor(Math.random() * 3)) % 7;
      }

      ctx.save();
      ctx.font = `${c.fontSize}px 'JetBrains Mono', monospace`;

      for (let i = 0; i < c.len; i++) {
        const cy = c.y - i * lineH;
        if (cy < -lineH || cy > h + lineH) continue;

        const glyph = c.glyphs[i] ?? "0";
        const fade = Math.pow(1 - i / c.len, 1.2); // non-linear fade — bright head, dark tail

        // Blend between primary hue and secondary over the column length
        const blendT = i / c.len;
        const hi1 = ((c.hue  % 7) + 7) % 7;
        const hi2 = ((c.hue2 % 7) + 7) % 7;
        const h1 = palette[hi1 % palette.length]!, h2 = palette[hi2 % palette.length]!;
        const r = Math.round(h1[0] + (h2[0] - h1[0]) * blendT);
        const g = Math.round(h1[1] + (h2[1] - h1[1]) * blendT);
        const b = Math.round(h1[2] + (h2[2] - h1[2]) * blendT);

        if (i === 0) {
          // Head glyph — near-white flash
          ctx.fillStyle = `rgba(230, 250, 255, 0.96)`;
          ctx.shadowColor = `rgb(${r},${g},${b})`;
          ctx.shadowBlur = 10;
        } else if (i <= 2) {
          // Near-head — bright saturated color
          const alpha = fade * 0.92;
          ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
          ctx.shadowColor = `rgba(${r},${g},${b},0.6)`;
          ctx.shadowBlur = 6;
        } else if (i <= 5) {
          // Mid — moderate glow
          const alpha = fade * 0.72;
          ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
          ctx.shadowColor = `rgba(${r},${g},${b},0.3)`;
          ctx.shadowBlur = 3;
        } else {
          // Tail — dim, no glow
          const alpha = fade * 0.48;
          const dr = Math.round(r * 0.65), dg = Math.round(g * 0.65), db = Math.round(b * 0.65);
          ctx.fillStyle = `rgba(${dr},${dg},${db},${alpha})`;
          ctx.shadowBlur = 0;
        }

        ctx.fillText(glyph, c.x, cy);
      }
      ctx.restore();
    }
  });

  return <canvas ref={ref} style={{ position: "fixed", inset: 0, zIndex: 1, pointerEvents: "none" }} />;
}

/* ══════════════════════════════════════════════════════
   HOME DECORATIVE LAYER
   Large ringed planet (orange/blue), moons, nebulae,
   futuristic structures, spacecraft silhouettes.
══════════════════════════════════════════════════════ */
function HomeDecorLayer() {
  return (
    <div className="home-decor-layer" style={{ position: "fixed", inset: 0, zIndex: 2, pointerEvents: "none", overflow: "hidden" }}>

      {/* Deep purple nebula — upper right */}
      <div style={{
        position: "absolute", width: "75vw", height: "65vh", top: "-12%", right: "-12%",
        background: "radial-gradient(ellipse, var(--nebula-a) 0%, transparent 70%)",
        animation: "nebula-flow 30s ease-in-out infinite", borderRadius: "50%", filter: "blur(60px)",
      }} />
      {/* Teal-aqua nebula — lower left */}
      <div style={{
        position: "absolute", width: "55vw", height: "55vh", bottom: "8%", left: "-8%",
        background: "radial-gradient(ellipse, var(--nebula-b) 0%, transparent 70%)",
        animation: "nebula-flow-2 24s ease-in-out infinite", borderRadius: "50%", filter: "blur(55px)",
      }} />
      {/* Red-orange to purple nebula — center */}
      <div style={{
        position: "absolute", width: "65vw", height: "50vh", top: "25%", left: "18%",
        background: "radial-gradient(ellipse, var(--nebula-c) 0%, transparent 70%)",
        animation: "nebula-flow-3 38s ease-in-out infinite", borderRadius: "50%", filter: "blur(70px)",
      }} />

      {/* Large ringed planet — lower right */}
      <div style={{
        position: "absolute", bottom: "-14%", right: "-9%",
        width: "clamp(280px, 38vw, 560px)", height: "clamp(280px, 38vw, 560px)",
        borderRadius: "50%",
        background: "radial-gradient(circle at 38% 32%, #3a1a6a 0%, #1e0d48 28%, #120826 58%, #060310 100%)",
        animation: "planet-glow-pulse 9s ease-in-out infinite",
        overflow: "visible",
      }}>
        {/* Surface bands */}
        <div style={{
          position: "absolute", inset: 0, borderRadius: "50%",
          background: `
            repeating-linear-gradient(18deg, transparent 0px, rgba(210,85,22,0.07) 4px, transparent 8px),
            repeating-linear-gradient(198deg, transparent 0px, rgba(0,70,180,0.05) 6px, transparent 12px)
          `,
        }} />
        {/* Theme-reactive surface highlight */}
        <div style={{
          position: "absolute", inset: 0, borderRadius: "50%",
          background: "radial-gradient(circle at 32% 28%, var(--struct-glow) 0%, transparent 58%)",
        }} />
        {/* Equatorial belt — theme-reactive */}
        <div style={{
          position: "absolute", top: "37%", left: "8%", right: "8%", height: "14%",
          background: "linear-gradient(90deg, transparent, var(--nebula-b), var(--nebula-a), transparent)",
          borderRadius: "50%", filter: "blur(10px)",
        }} />
        {/* Ring system outer — theme-reactive */}
        <div style={{
          position: "absolute", width: "152%", height: "28%", top: "50%", left: "50%",
          transform: "translate(-50%,-50%) rotateX(70deg)",
          borderRadius: "50%", border: "18px solid var(--glass-border-col)",
          boxShadow: "0 0 28px var(--nebula-b)",
        }} />
        {/* Ring system inner */}
        <div style={{
          position: "absolute", width: "132%", height: "22%", top: "50%", left: "50%",
          transform: "translate(-50%,-50%) rotateX(70deg)",
          borderRadius: "50%", border: "7px solid var(--fog-warm)",
        }} />
      </div>

      {/* Moon 1 — upper left, drifting */}
      <div style={{
        position: "absolute", top: "8%", left: "7%",
        width: 88, height: 88, borderRadius: "50%",
        background: "radial-gradient(circle at 40% 35%, #3a4a70, #121828 65%)",
        boxShadow: "0 0 28px rgba(100,140,220,0.4), inset -10px -10px 20px rgba(0,0,0,0.7)",
        animation: "moon-drift 9s ease-in-out infinite",
      }} />
      {/* Moon 2 — upper area, smaller */}
      <div style={{
        position: "absolute", top: "20%", left: "16%",
        width: 30, height: 30, borderRadius: "50%",
        background: "radial-gradient(circle at 40% 35%, #2a2a4a, #080810)",
        boxShadow: "0 0 12px rgba(80,80,200,0.25)",
        animation: "moon-drift 13s 3s ease-in-out infinite",
      }} />

      {/* Futuristic tower silhouette — right horizon */}
      <div style={{ position: "absolute", bottom: 0, right: "7%", opacity: 0.22, animation: "city-light-glow 6s ease-in-out infinite" }}>
        <svg width="200" height="290" viewBox="0 0 200 290" fill="none">
          <rect x="90" y="75" width="20" height="215" fill="#cc4400" />
          <polygon points="90,75 100,35 110,75" fill="#cc4400" />
          <line x1="100" y1="35" x2="100" y2="8" stroke="#ff8020" strokeWidth="2" />
          <circle cx="100" cy="6" r="5" fill="#ff8020" />
          <rect x="58" y="130" width="84" height="10" fill="#aa3500" />
          <rect x="68" y="162" width="64" height="8" fill="#aa3500" />
          <rect x="48" y="185" width="14" height="105" fill="#993000" />
          <rect x="138" y="196" width="14" height="94" fill="#993000" />
          <rect x="28" y="282" width="144" height="8" fill="#772200" />
          <rect x="96" y="96" width="8" height="6" fill="rgba(255,120,40,0.8)" />
          <rect x="96" y="112" width="8" height="6" fill="rgba(255,100,30,0.6)" />
          <rect x="96" y="148" width="8" height="6" fill="rgba(255,80,20,0.7)" />
        </svg>
      </div>
      {/* Secondary structure — far left */}
      <div style={{ position: "absolute", bottom: 0, left: "4%", opacity: 0.16 }}>
        <svg width="120" height="190" viewBox="0 0 120 190" fill="#993300">
          <rect x="50" y="55" width="20" height="135" />
          <polygon points="50,55 60,25 70,55" />
          <rect x="18" y="108" width="84" height="8" />
          <rect x="26" y="134" width="12" height="56" />
          <rect x="82" y="144" width="12" height="46" />
          <rect x="0" y="186" width="120" height="4" />
        </svg>
      </div>

      {/* Spacecraft silhouette 1 — upper right area */}
      <div style={{
        position: "absolute", top: "11%", right: "14%",
        opacity: 0.28, transform: "rotate(8deg) scaleX(-1)", width: 88,
        filter: "drop-shadow(0 0 6px rgba(0,180,255,0.5))",
      }}>
        <svg viewBox="0 0 240 70" fill="#0080ff" width="88">
          <ellipse cx="120" cy="35" rx="110" ry="14" />
          <ellipse cx="155" cy="30" rx="25" ry="11" />
          <ellipse cx="55" cy="20" rx="38" ry="8" />
          <ellipse cx="55" cy="50" rx="38" ry="8" />
          <rect x="14" y="17" width="5" height="5" rx="2.5" fill="rgba(0,220,255,0.9)" />
          <rect x="14" y="47" width="5" height="5" rx="2.5" fill="rgba(0,220,255,0.9)" />
        </svg>
      </div>
      {/* Spacecraft silhouette 2 — distant, lower */}
      <div style={{
        position: "absolute", bottom: "36%", left: "24%",
        opacity: 0.16, transform: "rotate(-5deg)", width: 58,
        filter: "drop-shadow(0 0 4px rgba(255,160,60,0.4))",
      }}>
        <svg viewBox="0 0 240 70" fill="#aa5500" width="58">
          <ellipse cx="120" cy="35" rx="110" ry="14" />
          <ellipse cx="155" cy="30" rx="25" ry="11" />
          <ellipse cx="55" cy="20" rx="38" ry="8" />
          <ellipse cx="55" cy="50" rx="38" ry="8" />
        </svg>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════
   ABOUT DECORATIVE LAYER
   Dark industrial space-station: drifting fog in orange/blue,
   observation windows, flickering industrial lights,
   smoke, metal structures.
══════════════════════════════════════════════════════ */
function AboutDecorLayer() {
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1, pointerEvents: "none", overflow: "hidden" }}>

      {/* Orange-red industrial heat glow — lower left */}
      <div style={{
        position: "absolute", width: "65vw", height: "55vh", bottom: "-5%", left: "-12%",
        background: "radial-gradient(ellipse, var(--heat-glow) 0%, transparent 75%)",
        animation: "nebula-flow-2 22s ease-in-out infinite",
        borderRadius: "50%", filter: "blur(50px)",
      }} />
      {/* Purple-teal structural glow — upper right */}
      <div style={{
        position: "absolute", width: "48vw", height: "48vh", top: "-6%", right: "-4%",
        background: "radial-gradient(ellipse, var(--struct-glow) 0%, transparent 70%)",
        animation: "nebula-flow 32s ease-in-out infinite",
        borderRadius: "50%", filter: "blur(55px)",
      }} />

      {/* Fog layer A — drifting teal-red mist, lower half */}
      <div style={{
        position: "absolute", inset: 0,
        background: `radial-gradient(ellipse 85% 28% at 22% 82%, var(--fog-warm) 0%, transparent 60%), radial-gradient(ellipse 65% 22% at 78% 88%, var(--heat-glow) 0%, transparent 60%)`,
        animation: "fog-drift-a 26s ease-in-out infinite",
      }} />
      {/* Fog layer B — purple mist, upper half */}
      <div style={{
        position: "absolute", inset: 0,
        background: `radial-gradient(ellipse 72% 22% at 62% 14%, var(--fog-cool) 0%, transparent 60%), radial-gradient(ellipse 52% 16% at 10% 24%, var(--tech-glow) 0%, transparent 60%)`,
        animation: "fog-drift-b 34s ease-in-out infinite",
      }} />
      {/* Fog layer C — subtle aurora center */}
      <div style={{
        position: "absolute", inset: 0,
        background: "radial-gradient(ellipse 50% 30% at 50% 50%, var(--fog-cool) 0%, transparent 65%)",
        animation: "fog-drift-c 44s ease-in-out infinite",
      }} />

      {/* Large circular observation window — upper right */}
      <div style={{
        position: "absolute", top: "5%", right: "2%",
        width: "clamp(220px,22vw,300px)", height: "clamp(220px,22vw,300px)",
        borderRadius: "50%",
        border: "8px solid rgba(0,130,200,0.2)",
        boxShadow: "0 0 40px rgba(0,80,180,0.2), inset 0 0 60px rgba(0,20,60,0.7)",
        background: "radial-gradient(ellipse at 40% 35%, rgba(0,30,100,0.5) 0%, rgba(2,5,18,0.88) 100%)",
        overflow: "hidden",
      }}>
        {/* Planet in window */}
        <div style={{
          position: "absolute", bottom: "7%", left: "10%",
          width: "58%", height: "58%", borderRadius: "50%",
          background: "radial-gradient(circle at 35% 30%, #1e3a6a, #080e1e 60%)",
          boxShadow: "0 0 30px rgba(0,80,200,0.4)",
        }}>
          <div style={{ position: "absolute", inset: 0, borderRadius: "50%", background: "repeating-linear-gradient(22deg, transparent, rgba(200,80,20,0.06) 4px, transparent 8px)" }} />
        </div>
        {/* Stars in window */}
        {[[20,15],[55,28],[82,8],[125,20],[195,10],[245,36],[275,16],[288,52]].map(([x,y],i) => (
          <div key={i} style={{ position: "absolute", left: x, top: y, width: i%3===0?2:1, height: i%3===0?2:1, borderRadius: "50%", background: "rgba(255,255,255,0.9)" }} />
        ))}
        <div style={{ position: "absolute", top: "50%", left: 0, right: 0, height: 3, background: "rgba(0,130,200,0.18)", transform: "translateY(-50%)" }} />
        <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 3, background: "rgba(0,130,200,0.18)", transform: "translateX(-50%)" }} />
      </div>

      {/* Small porthole window — mid left */}
      <div style={{
        position: "absolute", top: "38%", left: "2%",
        width: 110, height: 110, borderRadius: "50%",
        border: "5px solid rgba(0,110,180,0.18)",
        boxShadow: "0 0 20px rgba(0,60,150,0.15), inset 0 0 30px rgba(0,15,50,0.7)",
        background: "radial-gradient(ellipse at 45% 40%, rgba(0,25,90,0.5) 0%, rgba(2,4,16,0.92) 100%)",
        overflow: "hidden",
      }}>
        <div style={{ position: "absolute", top: "20%", right: "15%", width: 40, height: 40, borderRadius: "50%", background: "radial-gradient(circle at 38% 32%, #3a1a6a, #0d0820)", boxShadow: "0 0 14px rgba(100,0,200,0.35)" }} />
        <div style={{ position: "absolute", top: "50%", left: 0, right: 0, height: 2, background: "rgba(0,120,200,0.16)", transform: "translateY(-50%)" }} />
        <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 2, background: "rgba(0,120,200,0.16)", transform: "translateX(-50%)" }} />
      </div>

      {/* Flickering industrial lights */}
      {[
        { l: "7%",  t: "44%", c: "rgba(255,75,18,0.9)",  s: 14, d: 0 },
        { l: "14%", t: "59%", c: "rgba(220,135,28,0.85)",s: 9,  d: 0.7 },
        { l: "4%",  t: "74%", c: "rgba(255,55,18,0.88)", s: 15, d: 0.3 },
        { l: "91%", t: "52%", c: "rgba(200,75,18,0.75)", s: 10, d: 1.1 },
        { l: "87%", t: "68%", c: "rgba(255,115,28,0.78)",s: 9,  d: 0.5 },
        { l: "96%", t: "38%", c: "rgba(240,60,20,0.7)",  s: 7,  d: 1.6 },
      ].map((l, i) => (
        <div key={i} style={{
          position: "absolute", left: l.l, top: l.t,
          width: l.s, height: l.s, borderRadius: "50%",
          background: l.c,
          boxShadow: `0 0 22px ${l.c}, 0 0 44px ${l.c.replace(",0.", ",0.")}`,
          animation: `light-flicker ${2.4 + i * 0.65}s ${l.d}s ease-in-out infinite`,
        }} />
      ))}

      {/* Industrial structure silhouette — left */}
      <div style={{ position: "absolute", bottom: 0, left: 0, opacity: 0.22, animation: "city-light-glow 7s ease-in-out infinite" }}>
        <svg width="165" height="350" viewBox="0 0 165 350" fill="none">
          <rect x="62" y="58" width="18" height="292" fill="#cc4400" />
          <polygon points="62,58 71,18 80,58" fill="#cc4400" />
          <line x1="71" y1="18" x2="71" y2="5" stroke="#ff8020" strokeWidth="2" />
          <circle cx="71" cy="3" r="4" fill="#ff8020" />
          <rect x="22" y="118" width="121" height="10" fill="#aa3300" />
          <rect x="34" y="158" width="97" height="8" fill="#aa3300" />
          <rect x="8" y="178" width="14" height="172" fill="#882200" />
          <rect x="143" y="190" width="14" height="160" fill="#882200" />
          <rect x="0" y="344" width="165" height="6" fill="#661100" />
          <ellipse cx="28" cy="205" rx="18" ry="28" fill="#771e00" />
          <ellipse cx="137" cy="220" rx="14" ry="22" fill="#771e00" />
          <rect x="67" y="80" width="8" height="5" fill="rgba(255,120,40,0.8)" />
          <rect x="67" y="96" width="8" height="5" fill="rgba(255,100,30,0.6)" />
          <rect x="67" y="135" width="8" height="5" fill="rgba(255,80,20,0.7)" />
        </svg>
      </div>
      {/* Industrial structure — right */}
      <div style={{ position: "absolute", bottom: 0, right: "1%", opacity: 0.18 }}>
        <svg width="105" height="250" viewBox="0 0 105 250" fill="#993300">
          <rect x="42" y="58" width="21" height="192" />
          <polygon points="42,58 52,28 63,58" />
          <rect x="10" y="112" width="85" height="8" />
          <rect x="22" y="144" width="61" height="6" />
          <rect x="16" y="170" width="13" height="80" />
          <rect x="76" y="180" width="13" height="70" />
          <rect x="0" y="246" width="105" height="4" />
        </svg>
      </div>

      {/* Smoke particles */}
      <div style={{ position: "absolute", bottom: "22%", left: "12%", width: 65, height: 65, borderRadius: "50%", background: "radial-gradient(circle, rgba(185,60,10,0.38) 0%, transparent 70%)", animation: "smoke-rise 9s ease-out infinite" }} />
      <div style={{ position: "absolute", bottom: "22%", left: "7%",  width: 85, height: 85, borderRadius: "50%", background: "radial-gradient(circle, rgba(150,48,10,0.26) 0%, transparent 70%)", animation: "smoke-rise-b 12s 2.5s ease-out infinite" }} />
      <div style={{ position: "absolute", bottom: "22%", left: "18%", width: 50, height: 50, borderRadius: "50%", background: "radial-gradient(circle, rgba(160,55,10,0.28) 0%, transparent 70%)", animation: "smoke-rise 7s 4s ease-out infinite" }} />

      {/* Floor heat glow */}
      <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 110, background: "linear-gradient(0deg, rgba(180,48,10,0.3) 0%, rgba(90,28,5,0.12) 45%, transparent 100%)" }} />

      {/* Spacecraft visible outside */}
      <div style={{ position: "absolute", top: "17%", left: "8%", opacity: 0.18, transform: "rotate(5deg)", width: 82, filter: "drop-shadow(0 0 5px rgba(0,160,255,0.5))" }}>
        <svg viewBox="0 0 240 70" fill="#0070cc" width="82">
          <ellipse cx="120" cy="35" rx="110" ry="14" />
          <ellipse cx="155" cy="30" rx="25" ry="11" />
          <ellipse cx="55" cy="20" rx="38" ry="8" />
          <ellipse cx="55" cy="50" rx="38" ry="8" />
          <rect x="14" y="17" width="5" height="5" rx="2.5" fill="rgba(0,200,255,0.8)" />
          <rect x="14" y="47" width="5" height="5" rx="2.5" fill="rgba(0,200,255,0.8)" />
        </svg>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════
   TECH DECORATIVE LAYER
   Holographic spinning rings, viewport window, server rack,
   data stream columns, rotating orbital rings.
══════════════════════════════════════════════════════ */
function TechDecorLayer() {
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 2, pointerEvents: "none", overflow: "hidden" }}>

      {/* Aqua-purple ambient — upper right */}
      <div style={{
        position: "absolute", width: "52vw", height: "52vh", top: "-6%", right: "-6%",
        background: "radial-gradient(ellipse, var(--tech-glow) 0%, transparent 70%)",
        animation: "nebula-flow 27s ease-in-out infinite", borderRadius: "50%", filter: "blur(40px)",
      }} />
      {/* Orange-red to purple accent — lower left */}
      <div style={{
        position: "absolute", width: "42vw", height: "42vh", bottom: "4%", left: "-6%",
        background: "radial-gradient(ellipse, var(--heat-glow) 0%, transparent 70%)",
        animation: "nebula-flow-2 21s ease-in-out infinite", borderRadius: "50%", filter: "blur(45px)",
      }} />

      {/* Holographic ring cluster — mid right */}
      <div style={{ position: "absolute", top: "28%", right: "4%", width: 210, height: 210 }}>
        {[
          { size: 210, dur: "13s", dir: "ring-spin",     col: "rgba(155,93,229,0.32)", dot: "rgba(0,220,210,0.9)"  },
          { size: 158, dur: "8s",  dir: "ring-spin-ccw", col: "rgba(0,200,190,0.24)",  dot: "rgba(255,120,60,0.85)" },
          { size: 95,  dur: "5s",  dir: "ring-spin",     col: "rgba(200,50,100,0.22)", dot: null },
        ].map((ring, i) => (
          <div key={i} style={{
            position: "absolute", top: "50%", left: "50%",
            width: ring.size, height: ring.size, borderRadius: "50%",
            border: `${i === 0 ? 1.5 : 1}px solid ${ring.col}`,
            animation: `${ring.dir} ${ring.dur} linear infinite`,
            transform: "translate(-50%,-50%)",
            boxShadow: i === 0 ? `0 0 22px ${ring.col}` : "none",
          }}>
            {ring.dot && (
              <div style={{ position: "absolute", top: -4, left: "50%", width: 8, height: 8, borderRadius: "50%", background: ring.dot, transform: "translateX(-50%)", boxShadow: `0 0 12px ${ring.dot}` }} />
            )}
          </div>
        ))}
        {/* Center node */}
        <div style={{ position: "absolute", top: "50%", left: "50%", width: 14, height: 14, borderRadius: "50%", background: "rgba(0,220,200,0.88)", transform: "translate(-50%,-50%)", boxShadow: "0 0 22px rgba(155,93,229,0.7)", animation: "holo-pulse 3.2s ease-in-out infinite" }} />
      </div>

      {/* Secondary ring set — lower left */}
      <div style={{ position: "absolute", bottom: "14%", left: "4%", width: 140, height: 140 }}>
        {[
          { size: 140, dur: "16s", dir: "ring-spin-ccw", col: "rgba(220,60,100,0.26)" },
          { size: 88,  dur: "9s",  dir: "ring-spin",     col: "rgba(0,200,190,0.22)" },
        ].map((ring, i) => (
          <div key={i} style={{ position: "absolute", top: "50%", left: "50%", width: ring.size, height: ring.size, borderRadius: "50%", border: `1px solid ${ring.col}`, animation: `${ring.dir} ${ring.dur} linear infinite`, transform: "translate(-50%,-50%)" }} />
        ))}
      </div>

      {/* Viewport window — upper left */}
      <div style={{
        position: "absolute", top: "6%", left: "1%",
        width: 230, height: 165, borderRadius: 6,
        border: "5px solid rgba(0,115,195,0.2)",
        background: "radial-gradient(ellipse at 60% 30%, rgba(0,22,78,0.52) 0%, rgba(2,5,18,0.9) 100%)",
        overflow: "hidden",
        boxShadow: "0 0 28px rgba(0,80,180,0.14), inset 0 0 40px rgba(0,18,55,0.6)",
      }}>
        <div style={{ position: "absolute", top: "18%", right: "10%", width: 68, height: 68, borderRadius: "50%", background: "radial-gradient(circle at 38% 32%, #1a3a7a, #080e22 65%)", boxShadow: "0 0 18px rgba(0,60,180,0.4)" }} />
        {[[18,18],[58,38],[100,10],[148,42],[188,18],[210,58]].map(([x,y],i) => (
          <div key={i} style={{ position: "absolute", left: x, top: y, width: 1, height: 1, borderRadius: "50%", background: "rgba(255,255,255,0.9)" }} />
        ))}
        <div style={{ position: "absolute", bottom: 5, left: 6, fontFamily: "var(--font-mono)", fontSize: 14.3, color: "rgba(0,180,255,0.5)", letterSpacing: "0.1em" }}>VIEWPORT-A</div>
      </div>

      {/* Server rack — right */}
      <div style={{ position: "absolute", top: "12%", right: "1%", opacity: 0.16 }}>
        <svg width="92" height="330" viewBox="0 0 92 330" fill="none">
          <rect x="4" y="0" width="84" height="330" rx="4" fill="rgba(0,48,120,0.6)" stroke="rgba(0,130,220,0.32)" strokeWidth="1.5" />
          {Array.from({ length: 9 }, (_, i) => (
            <g key={i}>
              <rect x="8" y={i * 35 + 6} width="76" height="27" rx="2" fill="rgba(0,34,90,0.82)" stroke="rgba(0,98,200,0.28)" strokeWidth="1" />
              <rect x="13" y={i * 35 + 12} width="8" height="15" rx="1" fill="rgba(0,68,158,0.52)" />
              <circle cx="68" cy={i * 35 + 20} r="3" fill={i % 3 === 0 ? "rgba(0,210,255,0.8)" : "rgba(0,58,128,0.5)"} />
              <circle cx="76" cy={i * 35 + 20} r="3" fill={i % 4 === 1 ? "rgba(255,140,0,0.7)" : "rgba(0,48,108,0.5)"} />
            </g>
          ))}
        </svg>
      </div>

      {/* Data stream columns */}
      {[
        { x: "1%",  delay: 0,   col: "rgba(0,200,190," },
        { x: "3%",  delay: 2.2, col: "rgba(155,93,229," },
        { x: "97%", delay: 1.1, col: "rgba(255,110,60," },
        { x: "99%", delay: 3.3, col: "rgba(0,190,220," },
      ].map((s, i) => (
        <div key={i} style={{ position: "absolute", left: s.x, top: 0, bottom: 0, width: 14, overflow: "hidden", opacity: 0.28 }}>
          {Array.from({ length: 18 }, (_, j) => (
            <div key={j} style={{
              position: "absolute", left: 0, right: 0,
              height: j % 3 === 0 ? 14 : 8,
              top: `${j * 5.5}%`,
              background: s.col + (0.28 + j * 0.018) + ")",
              borderRadius: 2,
              animation: `data-fall-anim ${5.5 + i * 1.4}s ${s.delay + j * 0.14}s linear infinite`,
            }} />
          ))}
        </div>
      ))}
    </div>
  );
}

/* ══════════════════════════════════════════════════════
   CYBER DECORATIVE LAYER
   Command-center HUD: network map, terminal, radar,
   waveform, scan line, pulsing nodes, red/orange alerts.
══════════════════════════════════════════════════════ */
function CyberDecorLayer() {
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 2, pointerEvents: "none", overflow: "hidden" }}>

      {/* Red-to-purple threat glow — lower left */}
      <div style={{
        position: "absolute", width: "48vw", height: "48vh", bottom: "-2%", left: "-12%",
        background: "radial-gradient(ellipse, var(--threat-glow) 0%, transparent 70%)",
        animation: "nebula-flow-2 20s ease-in-out infinite", borderRadius: "50%", filter: "blur(52px)",
      }} />
      {/* Teal-aqua tech glow — upper right */}
      <div style={{
        position: "absolute", width: "42vw", height: "42vh", top: "4%", right: "-2%",
        background: "radial-gradient(ellipse, var(--tech-glow) 0%, transparent 70%)",
        animation: "nebula-flow 26s ease-in-out infinite", borderRadius: "50%", filter: "blur(45px)",
      }} />

      {/* Network map panel — upper right */}
      <div style={{
        position: "absolute", top: "8%", right: "1%",
        width: "clamp(220px,22vw,270px)", height: "clamp(180px,18vw,210px)",
        border: "1px solid rgba(0,175,198,0.2)", borderRadius: 5,
        background: "rgba(0,7,24,0.82)", overflow: "hidden", opacity: 0.55,
      }}>
        {[0,1,2,3,4,5].map(i => <div key={i} style={{ position: "absolute", left: 0, right: 0, top: i*32+10, height: 1, background: "rgba(0,148,178,0.1)" }} />)}
        {[0,1,2,3,4,5,6].map(i => <div key={i} style={{ position: "absolute", top: 0, bottom: 0, left: i*38+6, width: 1, background: "rgba(0,148,178,0.08)" }} />)}
        <svg style={{ position: "absolute", inset: 0 }} width="270" height="210">
          {[[52,42],[128,72],[202,38],[88,128],[168,148],[44,172],[222,108]].map(([cx,cy],i) => (
            <circle key={i} cx={cx} cy={cy} r={i===0?9:6} fill="rgba(0,178,198,0.5)" stroke="rgba(0,218,238,0.72)" strokeWidth="1.5" />
          ))}
          {[[[52,42],[128,72]],[[128,72],[202,38]],[[128,72],[88,128]],[[88,128],[168,148]],[[88,128],[44,172]],[[168,148],[222,108]],[[202,38],[222,108]]].map(([[x1,y1],[x2,y2]],i) => (
            <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={i<2?"rgba(0,168,198,0.35)":"rgba(0,148,178,0.25)"} strokeWidth="1" />
          ))}
        </svg>
        <div style={{ position: "absolute", top: 5, left: 6, fontFamily: "var(--font-mono)", fontSize: 14.3, color: "rgba(0,198,218,0.62)", letterSpacing: "0.1em" }}>NETWORK MAP</div>
        <div style={{ position: "absolute", bottom: 5, right: 7, fontFamily: "var(--font-mono)", fontSize: 14.3, color: "rgba(0,158,178,0.42)", letterSpacing: "0.08em" }}>7 NODES ACTIVE</div>
      </div>

      {/* Terminal — lower left */}
      <div style={{
        position: "absolute", bottom: "10%", left: "1%",
        width: "clamp(180px,18vw,228px)", height: 168,
        border: "1px solid rgba(0,158,178,0.18)", borderRadius: 4,
        background: "rgba(0,5,20,0.88)", overflow: "hidden", opacity: 0.48,
        padding: "8px 10px",
        fontFamily: "var(--font-mono)", fontSize: 14.3, color: "rgba(0,188,200,0.72)",
        letterSpacing: "0.05em", lineHeight: 1.7,
      }}>
        <div style={{ color: "rgba(0,218,228,0.82)", marginBottom: 3 }}>DEFENSE TERMINAL v4.1</div>
        <div>&gt; scanning network...</div>
        <div>&gt; nodes detected: 7</div>
        <div style={{ color: "rgba(0,238,118,0.65)" }}>&gt; status: SECURE</div>
        <div>&gt; firewall: ACTIVE</div>
        <div>&gt; IDS: MONITORING</div>
        <div style={{ color: "rgba(255,178,0,0.58)" }}>&gt; alerts: 0 critical</div>
        <div>&gt; encryption: ON</div>
        <div>&gt; uptime: 99.97%</div>
        <div style={{ color: "rgba(0,198,218,0.38)" }}>&gt; _</div>
      </div>

      {/* Radar — lower right */}
      <div style={{ position: "absolute", bottom: "5%", right: "2%", width: 145, height: 145, opacity: 0.3 }}>
        <svg width="145" height="145" viewBox="0 0 145 145" fill="none">
          <circle cx="72" cy="72" r="68" stroke="rgba(0,168,198,0.3)" strokeWidth="1" />
          <circle cx="72" cy="72" r="48" stroke="rgba(0,148,178,0.22)" strokeWidth="1" />
          <circle cx="72" cy="72" r="28" stroke="rgba(0,128,158,0.18)" strokeWidth="1" />
          <circle cx="72" cy="72" r="9" fill="rgba(0,188,208,0.48)" />
          <line x1="72" y1="4" x2="72" y2="140" stroke="rgba(0,138,178,0.14)" strokeWidth="1" />
          <line x1="4" y1="72" x2="140" y2="72" stroke="rgba(0,138,178,0.14)" strokeWidth="1" />
          <line x1="72" y1="72" x2="130" y2="28" stroke="rgba(0,208,228,0.52)" strokeWidth="1.5" />
          <circle cx="102" cy="44" r="4" fill="rgba(0,208,228,0.78)" />
          <circle cx="52" cy="98" r="3" fill="rgba(0,178,208,0.58)" />
          <circle cx="90" cy="90" r="3" fill="rgba(255,78,78,0.75)" />
        </svg>
        <div style={{ textAlign: "center", fontFamily: "var(--font-mono)", fontSize: 14.3, color: "rgba(0,168,188,0.48)", letterSpacing: "0.1em", marginTop: 3 }}>THREAT RADAR</div>
      </div>

      {/* Waveform — mid left */}
      <div style={{
        position: "absolute", top: "28%", left: "1%",
        width: "clamp(150px,15vw,175px)", height: 112,
        border: "1px solid rgba(0,158,178,0.15)", borderRadius: 4,
        background: "rgba(0,5,20,0.75)", overflow: "hidden", opacity: 0.42,
      }}>
        <svg width="175" height="112" viewBox="0 0 175 112" fill="none" style={{ position: "absolute", inset: 0 }}>
          <polyline points="0,56 14,37 28,65 42,26 56,62 70,43 84,56 98,33 112,51 126,39 140,56 154,47 175,53" stroke="rgba(0,198,218,0.58)" strokeWidth="1.5" fill="none" />
          <polyline points="0,76 18,70 36,82 54,66 72,76 90,63 108,73 126,59 144,70 175,66" stroke="rgba(255,98,0,0.32)" strokeWidth="1" fill="none" />
          {[0,1,2,3].map(i => <line key={i} x1="0" y1={i*26+8} x2="175" y2={i*26+8} stroke="rgba(0,108,138,0.1)" strokeWidth="1" />)}
        </svg>
        <div style={{ position: "absolute", top: 4, left: 6, fontFamily: "var(--font-mono)", fontSize: 14.3, color: "rgba(0,178,198,0.58)", letterSpacing: "0.08em" }}>THREAT WAVEFORM</div>
      </div>

      {/* Red monitoring indicator */}
      <div style={{
        position: "absolute", top: "4%", right: "22%",
        fontFamily: "var(--font-mono)", fontSize: 14.3,
        color: "rgba(255,58,58,0.68)", letterSpacing: "0.15em", textTransform: "uppercase",
        animation: "light-flicker 4.2s ease-in-out infinite",
      }}>● MONITORING</div>

      {/* Orange alert — secondary */}
      <div style={{
        position: "absolute", top: "7%", right: "22%",
        fontFamily: "var(--font-mono)", fontSize: 14.3,
        color: "rgba(255,130,18,0.55)", letterSpacing: "0.12em",
        animation: "light-flicker 6s 1.5s ease-in-out infinite",
      }}>◆ FIREWALL ACTIVE</div>

      {/* Scan line — sweeps top to bottom */}
      <div style={{
        position: "absolute", left: 0, right: 0, height: 2,
        background: "linear-gradient(90deg, transparent, rgba(0,198,218,0.14), rgba(0,218,238,0.32), rgba(0,198,218,0.14), transparent)",
        animation: "scan-line-sweep 5.8s linear infinite", zIndex: 3,
      }} />

      {/* Floor panel glow */}
      <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 82, background: "linear-gradient(0deg, rgba(0,7,28,0.9) 0%, transparent 100%)", borderTop: "1px solid rgba(0,98,178,0.12)" }}>
        {[6,11,17,23,30,38,47,56,65,74,83,92].map((pct, i) => (
          <div key={i} style={{
            position: "absolute", bottom: 16, left: `${pct}%`,
            width: i % 4 === 0 ? 10 : 6, height: i % 4 === 0 ? 10 : 6,
            borderRadius: "50%",
            background: i % 5 === 0 ? "rgba(255,58,58,0.72)" : i % 4 === 0 ? "rgba(0,198,218,0.68)" : "rgba(0,78,158,0.42)",
            boxShadow: i % 5 === 0 ? "0 0 8px rgba(255,58,58,0.55)" : i % 4 === 0 ? "0 0 8px rgba(0,198,218,0.5)" : "none",
          }} />
        ))}
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════
   NAVBAR
══════════════════════════════════════════════════════ */
/* ══════════════════════════════════════════════════════
   COLOR THEME SELECTOR
══════════════════════════════════════════════════════ */
type ThemeDef = {
  id: string;
  name: string;
  desc: string;
  swatches: [string, string, string];
  vars: Record<string, string>;
};

const THEMES: ThemeDef[] = [
  {
    id: "aurora", name: "AURORA", desc: "Purple · Aqua · Teal · Cyan",
    swatches: ["#9b5de5", "#00d8c8", "#00d4ff"],
    vars: {
      "--primary": "#00d8c8", "--accent-purple": "#9b5de5", "--accent-teal": "#00c8a8",
      "--accent-aqua": "#00d4ff", "--accent-orange": "#ff7043", "--accent-red": "#e03060",
      "--secondary-foreground": "#9ab8e8", "--muted-foreground": "#7090c0",
      "--border": "rgba(120, 60, 220, 0.28)", "--ring": "#00d8c8",
      "--glass-border-col": "rgba(155, 93, 229, 0.32)",
      "--aurora-1": "rgba(100, 18, 180, 0.13)", "--aurora-2": "rgba(0, 180, 160, 0.09)",
      "--aurora-3": "rgba(200, 30, 80, 0.08)",  "--aurora-4": "rgba(0, 100, 200, 0.07)",
      "--aurora-5": "rgba(140, 40, 220, 0.11)", "--aurora-6": "rgba(0, 200, 180, 0.08)",
      "--aurora-7": "rgba(80, 20, 180, 0.12)",
      "--nebula-a": "rgba(140,40,220,0.28)", "--nebula-b": "rgba(0,190,168,0.22)",
      "--nebula-c": "rgba(200,40,80,0.14)",  "--heat-glow": "rgba(200,50,30,0.28)",
      "--struct-glow": "rgba(120,40,220,0.22)", "--fog-warm": "rgba(0,180,150,0.18)",
      "--fog-cool": "rgba(100,30,200,0.16)", "--threat-glow": "rgba(200,20,60,0.22)",
      "--tech-glow": "rgba(0,190,180,0.17)",
    },
  },
  {
    id: "cyber", name: "CYBER", desc: "Cyan · Aqua · Deep Blue",
    swatches: ["#00eeff", "#00aaff", "#0066cc"],
    vars: {
      "--primary": "#00eeff", "--accent-purple": "#0088ff", "--accent-teal": "#00ccee",
      "--accent-aqua": "#00aaff", "--accent-orange": "#00ccff", "--accent-red": "#44aaff",
      "--secondary-foreground": "#88ccff", "--muted-foreground": "#4488aa",
      "--border": "rgba(0, 160, 240, 0.28)", "--ring": "#00eeff",
      "--glass-border-col": "rgba(0, 150, 230, 0.32)",
      "--aurora-1": "rgba(0, 80, 200, 0.13)",  "--aurora-2": "rgba(0, 180, 220, 0.09)",
      "--aurora-3": "rgba(0, 60, 180, 0.08)",  "--aurora-4": "rgba(0, 140, 210, 0.07)",
      "--aurora-5": "rgba(0, 100, 220, 0.11)", "--aurora-6": "rgba(0, 190, 230, 0.08)",
      "--aurora-7": "rgba(0, 70, 190, 0.12)",
      "--nebula-a": "rgba(0,80,200,0.28)", "--nebula-b": "rgba(0,200,220,0.22)",
      "--nebula-c": "rgba(0,100,200,0.14)", "--heat-glow": "rgba(0,100,220,0.28)",
      "--struct-glow": "rgba(0,150,220,0.22)", "--fog-warm": "rgba(0,180,220,0.18)",
      "--fog-cool": "rgba(0,80,200,0.16)", "--threat-glow": "rgba(0,80,220,0.22)",
      "--tech-glow": "rgba(0,200,230,0.17)",
    },
  },
  {
    id: "void", name: "VOID", desc: "Purple · Violet · Deep Blue",
    swatches: ["#b060ff", "#7c3aed", "#6040d0"],
    vars: {
      "--primary": "#b060ff", "--accent-purple": "#7c3aed", "--accent-teal": "#6040d0",
      "--accent-aqua": "#9060f0", "--accent-orange": "#c080ff", "--accent-red": "#8040d0",
      "--secondary-foreground": "#c4b0f0", "--muted-foreground": "#8070c0",
      "--border": "rgba(130, 60, 250, 0.28)", "--ring": "#b060ff",
      "--glass-border-col": "rgba(140, 60, 240, 0.32)",
      "--aurora-1": "rgba(80, 20, 200, 0.14)",  "--aurora-2": "rgba(50, 15, 160, 0.10)",
      "--aurora-3": "rgba(100, 30, 220, 0.09)", "--aurora-4": "rgba(60, 20, 180, 0.08)",
      "--aurora-5": "rgba(110, 35, 230, 0.12)", "--aurora-6": "rgba(40, 15, 150, 0.09)",
      "--aurora-7": "rgba(90, 25, 210, 0.13)",
      "--nebula-a": "rgba(100,20,220,0.32)", "--nebula-b": "rgba(80,20,200,0.24)",
      "--nebula-c": "rgba(120,30,220,0.16)", "--heat-glow": "rgba(80,20,200,0.28)",
      "--struct-glow": "rgba(100,30,220,0.22)", "--fog-warm": "rgba(80,20,200,0.16)",
      "--fog-cool": "rgba(100,30,220,0.18)", "--threat-glow": "rgba(80,20,200,0.22)",
      "--tech-glow": "rgba(120,40,220,0.17)",
    },
  },
  {
    id: "inferno", name: "INFERNO", desc: "Red · Orange · Purple",
    swatches: ["#ff2040", "#ff6030", "#ff9900"],
    vars: {
      "--primary": "#ff5528", "--accent-purple": "#cc1888", "--accent-teal": "#ff8020",
      "--accent-aqua": "#ff3850", "--accent-orange": "#ff9900", "--accent-red": "#ff2040",
      "--secondary-foreground": "#ffaa88", "--muted-foreground": "#cc6644",
      "--border": "rgba(230, 70, 30, 0.28)", "--ring": "#ff5528",
      "--glass-border-col": "rgba(220, 60, 30, 0.32)",
      "--aurora-1": "rgba(180, 20, 20, 0.14)",  "--aurora-2": "rgba(220, 70, 10, 0.10)",
      "--aurora-3": "rgba(200, 40, 60, 0.09)",  "--aurora-4": "rgba(160, 20, 80, 0.08)",
      "--aurora-5": "rgba(200, 50, 10, 0.12)",  "--aurora-6": "rgba(220, 60, 20, 0.09)",
      "--aurora-7": "rgba(170, 20, 50, 0.13)",
      "--nebula-a": "rgba(180,20,20,0.30)", "--nebula-b": "rgba(220,70,10,0.22)",
      "--nebula-c": "rgba(200,40,60,0.14)", "--heat-glow": "rgba(200,50,20,0.32)",
      "--struct-glow": "rgba(180,20,80,0.22)", "--fog-warm": "rgba(200,60,20,0.18)",
      "--fog-cool": "rgba(160,20,80,0.16)", "--threat-glow": "rgba(200,20,40,0.22)",
      "--tech-glow": "rgba(220,60,10,0.17)",
    },
  },
  {
    id: "neon", name: "NEON", desc: "Teal · Aqua · Purple",
    swatches: ["#00ffcc", "#00ccff", "#ee00ff"],
    vars: {
      "--primary": "#00ffcc", "--accent-purple": "#ee00ff", "--accent-teal": "#00dda0",
      "--accent-aqua": "#00ccff", "--accent-orange": "#ff00cc", "--accent-red": "#ff4499",
      "--secondary-foreground": "#aaeecc", "--muted-foreground": "#44aa88",
      "--border": "rgba(0, 230, 180, 0.28)", "--ring": "#00ffcc",
      "--glass-border-col": "rgba(0, 220, 180, 0.32)",
      "--aurora-1": "rgba(0, 180, 140, 0.13)",  "--aurora-2": "rgba(180, 0, 200, 0.09)",
      "--aurora-3": "rgba(0, 160, 200, 0.08)",  "--aurora-4": "rgba(100, 0, 180, 0.07)",
      "--aurora-5": "rgba(0, 200, 160, 0.11)",  "--aurora-6": "rgba(180, 0, 220, 0.08)",
      "--aurora-7": "rgba(0, 160, 140, 0.12)",
      "--nebula-a": "rgba(180,0,220,0.28)", "--nebula-b": "rgba(0,200,180,0.22)",
      "--nebula-c": "rgba(0,180,200,0.14)", "--heat-glow": "rgba(0,200,180,0.28)",
      "--struct-glow": "rgba(180,0,220,0.22)", "--fog-warm": "rgba(0,200,180,0.18)",
      "--fog-cool": "rgba(180,0,220,0.16)", "--threat-glow": "rgba(200,0,220,0.22)",
      "--tech-glow": "rgba(0,220,200,0.17)",
    },
  },
  {
    id: "crimson", name: "CRIMSON", desc: "Deep Red · Red · Orange",
    swatches: ["#ff2240", "#cc0020", "#ff7700"],
    vars: {
      "--primary": "#ff2240", "--accent-purple": "#ff5020", "--accent-teal": "#cc0020",
      "--accent-aqua": "#ff5540", "--accent-orange": "#ff7700", "--accent-red": "#dd0030",
      "--secondary-foreground": "#ffbbaa", "--muted-foreground": "#cc6655",
      "--border": "rgba(220, 20, 40, 0.28)", "--ring": "#ff2240",
      "--glass-border-col": "rgba(210, 20, 40, 0.32)",
      "--aurora-1": "rgba(160, 10, 20, 0.15)",  "--aurora-2": "rgba(200, 30, 10, 0.11)",
      "--aurora-3": "rgba(180, 20, 30, 0.10)",  "--aurora-4": "rgba(140, 10, 15, 0.09)",
      "--aurora-5": "rgba(190, 25, 15, 0.13)",  "--aurora-6": "rgba(210, 15, 25, 0.10)",
      "--aurora-7": "rgba(150, 10, 20, 0.14)",
      "--nebula-a": "rgba(160,10,20,0.32)", "--nebula-b": "rgba(200,30,10,0.22)",
      "--nebula-c": "rgba(180,20,30,0.14)", "--heat-glow": "rgba(180,20,10,0.32)",
      "--struct-glow": "rgba(160,10,20,0.22)", "--fog-warm": "rgba(200,30,10,0.18)",
      "--fog-cool": "rgba(150,10,20,0.16)", "--threat-glow": "rgba(180,10,20,0.22)",
      "--tech-glow": "rgba(200,30,10,0.17)",
    },
  },
  {
    id: "cosmic", name: "COSMIC", desc: "Deep Blue · Purple · Magenta",
    swatches: ["#5599ff", "#cc22ee", "#8855ff"],
    vars: {
      "--primary": "#5599ff", "--accent-purple": "#cc22ee", "--accent-teal": "#2255cc",
      "--accent-aqua": "#8855ff", "--accent-orange": "#aa33ff", "--accent-red": "#ff22bb",
      "--secondary-foreground": "#aabbff", "--muted-foreground": "#6688cc",
      "--border": "rgba(80, 120, 255, 0.28)", "--ring": "#5599ff",
      "--glass-border-col": "rgba(100, 100, 255, 0.32)",
      "--aurora-1": "rgba(40, 60, 210, 0.14)",  "--aurora-2": "rgba(180, 20, 220, 0.10)",
      "--aurora-3": "rgba(20, 40, 190, 0.09)",  "--aurora-4": "rgba(120, 20, 210, 0.08)",
      "--aurora-5": "rgba(60, 80, 220, 0.12)",  "--aurora-6": "rgba(210, 30, 230, 0.09)",
      "--aurora-7": "rgba(50, 50, 210, 0.13)",
      "--nebula-a": "rgba(40,60,210,0.28)", "--nebula-b": "rgba(200,30,240,0.22)",
      "--nebula-c": "rgba(120,20,220,0.14)", "--heat-glow": "rgba(40,60,210,0.28)",
      "--struct-glow": "rgba(200,30,240,0.22)", "--fog-warm": "rgba(160,40,240,0.18)",
      "--fog-cool": "rgba(40,60,210,0.16)", "--threat-glow": "rgba(200,30,240,0.22)",
      "--tech-glow": "rgba(120,80,255,0.17)",
    },
  },
  ...PACK_THEMES.map((p) => ({ id: p.id, name: p.name, desc: p.desc, swatches: p.swatches, vars: p.vars })),
];

function getSavedTheme(): string {
  return safeLocalGet("siteTheme", new Set(["aurora","cyber","void","inferno","neon","crimson","cosmic", ...PACK_IDS]), "aurora");
}

function applyThemeVars(themeId: string, animate = true) {
  const theme = THEMES.find((t) => t.id === themeId) ?? THEMES[0]!;
  const root = document.documentElement;
  if (animate) {
    document.body.classList.add("theme-transitioning");
    setTimeout(() => document.body.classList.remove("theme-transitioning"), 700);
  }
  for (const [k, v] of Object.entries(theme.vars)) root.style.setProperty(k, v);
  try { localStorage.setItem("siteTheme", themeId); } catch { /* ignore */ }
  startCanvasBlend(themeId);
}

function ThemeSelector({ activeId, onSelect }: { activeId: string; onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const dotsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (!(e.target as Element).closest(".theme-sel-root")) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const select = (id: string) => {
    onSelect(id);
    setOpen(false);
    if (dotsRef.current) {
      dotsRef.current.classList.remove("theme-dot-pulse");
      void dotsRef.current.offsetWidth;
      dotsRef.current.classList.add("theme-dot-pulse");
    }
  };

  const active = THEMES.find((t) => t.id === activeId) ?? THEMES[0]!;

  return (
    <div className="theme-sel-root" style={{ position: "relative", display: "flex", alignItems: "center", marginLeft: 10, marginRight: 4, flexShrink: 0 }}>
      <button
        onClick={() => setOpen((o) => !o)}
        title="Change interface theme"
        aria-label="Change interface theme"
        style={{
          background: open ? "rgba(100,50,200,0.14)" : "rgba(255,255,255,0.04)",
          border: `1px solid ${open ? "rgba(155,93,229,0.55)" : "rgba(120,60,200,0.28)"}`,
          borderRadius: 5,
          cursor: "pointer",
          padding: "6px 10px",
          display: "flex",
          alignItems: "center",
          gap: 7,
          transition: "background 0.2s, border-color 0.2s",
        }}
      >
        <div ref={dotsRef} style={{ display: "flex", alignItems: "center", gap: 4 }}>
          {active.swatches.map((col, i) => (
            <span key={i} style={{
              display: "inline-block", width: 8, height: 8, borderRadius: "50%",
              background: col, boxShadow: `0 0 7px ${col}bb`,
              marginTop: i === 1 ? -4 : 0,
            }} />
          ))}
        </div>
        <span style={{ fontFamily: "var(--font-display)", fontSize: 14.3, fontWeight: 700, color: "var(--primary)", letterSpacing: "0.12em", whiteSpace: "nowrap" }}>
          {active.name}
        </span>
        <span style={{ color: "rgba(140,160,220,0.5)", fontSize: 14.3, lineHeight: 1, marginTop: 1 }}>{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div className="theme-pop" style={{
          position: "fixed", top: 78, right: 14, maxHeight: "calc(100vh - 96px)", overflowY: "auto",
          width: 272,
          background: "rgba(4, 7, 28, 0.97)",
          backdropFilter: "blur(28px)",
          WebkitBackdropFilter: "blur(28px)",
          border: "1px solid rgba(140, 60, 220, 0.32)",
          borderRadius: 6,
          padding: "14px 12px 12px",
          zIndex: 300,
          boxShadow: "0 12px 60px rgba(0,0,0,0.75), 0 0 0 1px rgba(100,40,200,0.08)",
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, paddingBottom: 10, borderBottom: "1px solid rgba(100,50,200,0.18)" }}>
            <span style={{ fontFamily: "var(--font-display)", fontSize: 14.3, fontWeight: 700, color: "var(--primary)", letterSpacing: "0.22em" }}>INTERFACE THEME</span>
            <span className="theme-pop-sub" style={{ fontFamily: "var(--font-mono)", fontSize: 14.3, color: "rgba(100,130,200,0.45)", letterSpacing: "0.06em" }}>SELECT PROFILE</span>
          </div>
          <div className="theme-pop-list" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {THEMES.map((theme) => {
              const isActive = theme.id === activeId;
              return (
                <button key={theme.id} onClick={() => select(theme.id)} style={{
                  display: "flex", alignItems: "center", gap: 11,
                  background: isActive ? "rgba(100,50,200,0.13)" : "transparent",
                  border: isActive ? "1px solid rgba(155,93,229,0.4)" : "1px solid transparent",
                  borderRadius: 4, padding: "9px 10px", cursor: "pointer", width: "100%", textAlign: "left",
                  transition: "background 0.18s, border-color 0.18s",
                }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 3, flexShrink: 0 }}>
                    {theme.swatches.map((col, i) => (
                      <span key={i} style={{
                        display: "inline-block", width: 9, height: 9, borderRadius: "50%",
                        background: col, boxShadow: `0 0 5px ${col}88`,
                      }} />
                    ))}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontFamily: "var(--font-display)", fontSize: 14.9, fontWeight: 700, letterSpacing: "0.1em", color: isActive ? "var(--primary)" : "rgba(210,225,255,0.82)" }}>{theme.name}</div>
                    <div className="theme-pop-desc" style={{ fontFamily: "var(--font-mono)", fontSize: 14.3, color: "rgba(110,140,200,0.5)", marginTop: 2, letterSpacing: "0.05em" }}>{theme.desc}</div>
                  </div>
                  {isActive && <span style={{ color: "var(--primary)", fontSize: 14.9, flexShrink: 0, textShadow: "0 0 8px var(--primary)" }}>◆</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}


function NavBar({ page, setPage, activeTheme, onThemeChange, onProfileChange, profile, onAdminOpen }: {
  page: Page; setPage: (p: Page) => void;
  activeTheme: string; onThemeChange: (id: string) => void;
  onProfileChange: (p: Profile | null) => void;
  profile: Profile | null;
  onAdminOpen: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (!menuOpen) return;
    const away = (e: PointerEvent) => { const t = e.target as HTMLElement | null; if (t && !t.closest(".mobile-nav, .hamburger")) setMenuOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [menuOpen]);
  const [courseworkOpen, setCourseworkOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  useEffect(() => {
    if (!courseworkOpen && !profileOpen && !projectsOpen) return;
    const away = (e: MouseEvent) => { if (!(e.target as HTMLElement | null)?.closest(".nexus-coursework-menu")) { setCourseworkOpen(false); setProfileOpen(false); setProjectsOpen(false); } };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setCourseworkOpen(false); setProfileOpen(false); setProjectsOpen(false); } };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [courseworkOpen, profileOpen, projectsOpen]);

  const mainLinks: { label: string; id: Page }[] = [
    { label: "Home", id: "home" },
    { label: "Live Console", id: "platform" },
    { label: "Network Monitor", id: "monitor" },
    { label: "About Me", id: "about" },
    { label: "Technology Interests", id: "tech" },
    { label: "Cybersecurity Awareness", id: "cyber" },
  ];

  const profileIds: Page[] = ["about", "tech", "cyber"];
  const profileLinks = mainLinks.filter((l) => profileIds.includes(l.id));
  const topLinks = mainLinks.filter((l) => !profileIds.includes(l.id));

  const securityLinks: { label: string; id: Page }[] = [
    { label: "Network Operations", id: "database" },
  ];

  const moduleLinks: { label: string; id: Page }[] = [
    { label: "Threat Modeling", id: "threat" },
    { label: "Secure Architecture", id: "architecture" },
    { label: "Botnet Detection", id: "botnet" },
    { label: "DoS/DDoS Detection", id: "ddos" },
    { label: "Model Comparison", id: "models" },
    { label: "XSS Security Lab", id: "xss" },
    { label: "Digital Assistant", id: "avatar" },
    { label: "Research Paper", id: "paper" },
    { label: "The Last Lantern Film", id: "film" },
  ];

  const projectIds: Page[] = ["botnet", "models", "paper", "avatar", "film"];
  const dropLinks = moduleLinks.filter((l) => !projectIds.includes(l.id));
  const projectLinks = projectIds.map((id) => moduleLinks.find((l) => l.id === id)!);
  const opsLink = securityLinks[0]!;
  const isAdmin = profile?.role === "admin";
  // Top-bar order for admins: Home, Live Console, Network Operations, Network Monitor.
  const navLinks = (() => {
    const list = [...topLinks];
    if (isAdmin) {
      const at = list.findIndex((l) => l.id === "platform");
      list.splice(at >= 0 ? at + 1 : list.length, 0, opsLink);
    }
    return list;
  })();

  const handleNav = (id: Page) => {
    setPage(id);
    setMenuOpen(false);
    setCourseworkOpen(false);
    setProfileOpen(false);
    setProjectsOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <>
      <nav className="nav-bar">
        <div className="nexus-nav-inner">
          <button
            className="nav-brand"
            onClick={() => handleNav("home")}
            style={{ background: "none", border: "none", cursor: "pointer", textAlign: "left" }}
          >
            <span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 2 3 7v10l9 5 9-5V7z" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="M8 15V9l8 6V9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
            <span className="brand-text"><b>NEXUS</b><small>Network Intelligence</small></span>
          </button>

          <div className="desktop-nav nexus-primary-links">
            {navLinks.map((l) => (
              <button
                key={l.id}
                className={`nav-link${page === l.id ? " active" : ""}`}
                onClick={() => handleNav(l.id)}
              >
                {l.label}
              </button>
            ))}

            <div className="nexus-coursework-menu">
              <button
                className={`nav-link${profileIds.includes(page as Page) ? " active" : ""}`}
                aria-expanded={profileOpen}
                aria-haspopup="true"
                onClick={() => { setProfileOpen(!profileOpen); setCourseworkOpen(false); setProjectsOpen(false); }}
              >
                Profile ▾
              </button>

              {profileOpen && (
                <div className="nexus-coursework-dropdown nexus-profile-dropdown">
                  {profileLinks.map((l) => (
                    <button
                      key={l.id}
                      className={`nav-link${page === l.id ? " active" : ""}`}
                      onClick={() => handleNav(l.id)}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="nexus-coursework-menu">
              <button
                className="nav-link"
                aria-expanded={courseworkOpen}
                aria-haspopup="true"
                onClick={() => { setCourseworkOpen(!courseworkOpen); setProfileOpen(false); setProjectsOpen(false); }}
              >
                Security Operations ▾
              </button>

              {courseworkOpen && (
                <div className="nexus-coursework-dropdown">
                  {dropLinks.map((l) => (
                    <button
                      key={l.id}
                      className={`nav-link${page === l.id ? " active" : ""}`}
                      onClick={() => handleNav(l.id)}
                    >
                      {l.label}
                    </button>
                  ))}

                </div>
              )}
            </div>

            <div className="nexus-coursework-menu">
              <button
                className={`nav-link${projectIds.includes(page as Page) ? " active" : ""}`}
                aria-expanded={projectsOpen}
                aria-haspopup="true"
                onClick={() => { setProjectsOpen(!projectsOpen); setCourseworkOpen(false); setProfileOpen(false); }}
              >
                Projects ▾
              </button>

              {projectsOpen && (
                <div className="nexus-coursework-dropdown">
                  {projectLinks.map((l) => (
                    <button
                      key={l.id}
                      className={`nav-link${page === l.id ? " active" : ""}`}
                      onClick={() => handleNav(l.id)}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="nexus-nav-controls">
            <ThemeSelector activeId={activeTheme} onSelect={onThemeChange} />

            <div className="nexus-account-controls">
              <AuthPanel onProfileChange={onProfileChange} />
              {profile?.role === "admin" && (
                <button
                  onClick={onAdminOpen}
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 14.3,
                    letterSpacing: "0.08em",
                    padding: "5px 10px",
                    borderRadius: 5,
                    cursor: "pointer",
                    border: "1px solid rgba(245,158,11,0.5)",
                    background: "rgba(245,158,11,0.07)",
                    color: "#f59e0b",
                  }}
                >
                  ADMIN
                </button>
              )}
            </div>

            <button
              className={`hamburger${menuOpen ? " open" : ""}`}
              onClick={() => {
                setMenuOpen(!menuOpen);
                setCourseworkOpen(false);
              }}
              aria-label="Toggle navigation"
              aria-expanded={menuOpen}
            >
              <span /><span /><span />
            </button>
          </div>
        </div>
      </nav>

      <div className={`mobile-nav${menuOpen ? " open" : ""}`}>
        <div className="mn-group">
          <div className="mn-items">
            {navLinks.map((l) => (
              <button
                key={l.id}
                className={`nav-link${page === l.id ? " active" : ""}`}
                onClick={() => handleNav(l.id)}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
        <div className="mn-group">
          <div className="mn-head">Profile</div>
          <div className="mn-items">
            {profileLinks.map((l) => (
              <button
                key={l.id}
                className={`nav-link${page === l.id ? " active" : ""}`}
                onClick={() => handleNav(l.id)}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
        <div className="mn-group">
          <div className="mn-head">Security Operations</div>
          <div className="mn-items">
            {dropLinks.map((l) => (
              <button
                key={l.id}
                className={`nav-link${page === l.id ? " active" : ""}`}
                onClick={() => handleNav(l.id)}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
        <div className="mn-group">
          <div className="mn-head">Projects</div>
          <div className="mn-items">
            {projectLinks.map((l) => (
              <button
                key={l.id}
                className={`nav-link${page === l.id ? " active" : ""}`}
                onClick={() => handleNav(l.id)}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function OpsLocked({ go }: { go: (id: string) => void }) {
  return (
    <div style={{ maxWidth: 640, margin: "120px auto", padding: "0 20px" }}>
      <section className="noc-card" style={{ padding: 28, textAlign: "center" }}>
        <h2 style={{ marginTop: 0 }}>Network Operations is for administrators</h2>
        <p style={{ lineHeight: 1.6, opacity: 0.85 }}>This area shows private device and incident data, so it is only available to a signed-in admin account. Sign in from the top right if you are the site admin.</p>
        <button className="nbtn" onClick={() => go("home")}>Back to home</button>
      </section>
    </div>
  );
}

/* ══════════════════════════════════════════════════════
   FOOTER
══════════════════════════════════════════════════════ */
function Footer({ go, ops }: { go?: (id: string) => void; ops?: boolean }) {
  const L = (id: string, t: string) => (
    <button type="button" className="ft-link" onClick={() => { go?.(id); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{t}</button>
  );
  return (
    <footer className="site-footer">
      <div className="ft-grid">
        <div className="ft-col ft-about">
          <div className="ft-brand"><b>NEXUS</b> <small>Network Intelligence</small></div>
          <p>Network traffic monitoring, threat detection and incident operations in one place.</p>
        </div>
        <div className="ft-col"><h4>Platform</h4>{L("platform", "Live Console")}{L("monitor", "Network Monitor")}{ops && L("database", "Network Operations")}</div>
        <div className="ft-col"><h4>Security</h4>{L("threat", "Threat Modeling")}{L("architecture", "Secure Architecture")}{L("ddos", "DoS / DDoS Detection")}{L("xss", "XSS Lab")}</div>
        <div className="ft-col"><h4>Research</h4>{L("botnet", "Botnet Detection")}{L("models", "Model Comparison")}{L("cyber", "Security Awareness")}{L("avatar", "Digital Assistant")}</div>
        <div className="ft-col"><h4>Company</h4>{L("about", "About")}{L("tech", "Technology")}{L("home", "Home")}</div>
      </div>
      <div className="ft-bar"><span>&copy; 2026 Nexus Hybrid. Built by Revon Moore. <a href="https://github.com/revonmoore/Nexus-Hybrid-Cybersecurity" target="_blank" rel="noopener noreferrer" style={{ color: "inherit", textDecoration: "underline" }}>Source code on GitHub</a></span><span className="ft-stat"><i /> Systems nominal</span></div>
    </footer>
  );
}

/* ══════════════════════════════════════════════════════
   HOME PAGE — HOODED FIGURE
   Original anonymous cyber-tech operator — large portrait.
   All glowing elements use var(--primary) for theme sync.
══════════════════════════════════════════════════════ */
function HoodedFigure() {
  return (
    <svg
      viewBox="0 0 320 460"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ width: "100%", height: "100%", display: "block" }}
      aria-label="Anonymous hooded cyber-tech operator"
    >
      <defs>
        <radialGradient id="hfbg" cx="50%" cy="40%" r="54%">
          <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.22" />
          <stop offset="100%" stopColor="transparent" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hffade" x1="0" y1="0.7" x2="0" y2="1">
          <stop offset="0%" stopColor="#020610" stopOpacity="0" />
          <stop offset="100%" stopColor="#020610" stopOpacity="1" />
        </linearGradient>
      </defs>
      {/* Atmospheric glow */}
      <ellipse cx="160" cy="195" rx="148" ry="188" fill="url(#hfbg)" />
      {/* ── CLOAK / BODY ── */}
      <path d="M5 460 C2 385 10 325 38 292 C60 266 96 252 160 245 C224 252 260 266 282 292 C310 325 318 385 315 460 Z" fill="#030810" />
      <path d="M140 460 C138 388 142 330 150 300 C153 284 156 272 160 267 C164 272 167 284 170 300 C178 330 182 388 180 460 Z" fill="#020608" />
      <path d="M52 460 C50 398 58 342 76 308 C88 286 108 272 146 266 Z" fill="#01040c" />
      <path d="M268 460 C270 398 262 342 244 308 C232 286 212 272 174 266 Z" fill="#01040c" />
      {/* Shoulder edge glows */}
      <path d="M38 292 C60 266 96 252 160 245" fill="none" stroke="var(--primary)" strokeOpacity="0.14" strokeWidth="1.5" />
      <path d="M282 292 C260 266 224 252 160 245" fill="none" stroke="var(--primary)" strokeOpacity="0.14" strokeWidth="1.5" />
      {/* ── SHOULDER PAULDRONS ── */}
      <path d="M38 292 C30 274 42 252 72 242 C94 235 118 236 138 242 L133 255 C116 249 94 248 76 254 C56 261 48 276 52 291 Z" fill="#060e22" />
      <path d="M38 292 C30 274 42 252 72 242 C94 235 118 236 138 242" fill="none" stroke="var(--primary)" strokeOpacity="0.28" strokeWidth="1" />
      <path d="M282 292 C290 274 278 252 248 242 C226 235 202 236 182 242 L187 255 C204 249 226 248 244 254 C264 261 272 276 268 291 Z" fill="#060e22" />
      <path d="M282 292 C290 274 278 252 248 242 C226 235 202 236 182 242" fill="none" stroke="var(--primary)" strokeOpacity="0.28" strokeWidth="1" />
      {/* Pauldron tech lines */}
      <line x1="46" y1="270" x2="78" y2="254" stroke="var(--primary)" strokeOpacity="0.22" strokeWidth="1" />
      <circle cx="42" cy="277" r="3.5" fill="var(--primary)" fillOpacity="0.4" />
      <line x1="274" y1="270" x2="242" y2="254" stroke="var(--primary)" strokeOpacity="0.22" strokeWidth="1" />
      <circle cx="278" cy="277" r="3.5" fill="var(--primary)" fillOpacity="0.4" />
      {/* ── CHEST ARMOR ── */}
      <rect x="116" y="262" width="88" height="62" rx="7" fill="#060e22" />
      <rect x="116" y="262" width="88" height="62" rx="7" fill="none" stroke="var(--primary)" strokeOpacity="0.4" strokeWidth="1.2" />
      <line x1="119" y1="272" x2="201" y2="272" stroke="var(--primary)" strokeOpacity="0.12" strokeWidth="0.6" />
      <line x1="119" y1="282" x2="201" y2="282" stroke="var(--primary)" strokeOpacity="0.09" strokeWidth="0.6" />
      <line x1="119" y1="292" x2="201" y2="292" stroke="var(--primary)" strokeOpacity="0.07" strokeWidth="0.6" />
      <line x1="119" y1="304" x2="201" y2="304" stroke="var(--primary)" strokeOpacity="0.05" strokeWidth="0.6" />
      <circle cx="160" cy="291" r="14" fill="var(--primary)" fillOpacity="0.08" />
      <circle cx="160" cy="291" r="14" fill="none" stroke="var(--primary)" strokeOpacity="0.52" strokeWidth="1.3" />
      <circle cx="160" cy="291" r="7.5" fill="var(--primary)" fillOpacity="0.48" />
      <circle cx="160" cy="291" r="4" fill="var(--primary)" />
      <rect x="122" y="265" width="24" height="3" rx="1.5" fill="var(--primary)" fillOpacity="0.22" />
      <rect x="174" y="265" width="24" height="3" rx="1.5" fill="var(--primary)" fillOpacity="0.22" />
      {/* ── NECK / COLLAR ── */}
      <rect x="137" y="245" width="46" height="26" rx="4" fill="#040a18" />
      <rect x="141" y="250" width="38" height="16" rx="3" fill="#060f22" />
      <rect x="145" y="253" width="30" height="9" rx="2" fill="var(--primary)" fillOpacity="0.1" stroke="var(--primary)" strokeOpacity="0.24" strokeWidth="0.5" />
      {/* ── HOOD ── */}
      <ellipse cx="160" cy="115" rx="98" ry="100" fill="#030810" />
      <ellipse cx="160" cy="126" rx="72" ry="82" fill="#020508" />
      <ellipse cx="160" cy="140" rx="58" ry="66" fill="#010306" />
      <ellipse cx="160" cy="115" rx="98" ry="100" fill="none" stroke="var(--primary)" strokeOpacity="0.08" strokeWidth="2" />
      <path d="M108 70 Q122 30 160 18 Q198 30 212 70" fill="none" stroke="var(--primary)" strokeOpacity="0.08" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M122 84 Q134 54 160 44 Q186 54 198 84" fill="none" stroke="var(--primary)" strokeOpacity="0.05" strokeWidth="1.5" strokeLinecap="round" />
      {/* ── MASK ── */}
      <rect x="108" y="128" width="104" height="80" rx="10" fill="#060e22" />
      <rect x="108" y="128" width="104" height="80" rx="10" fill="none" stroke="var(--primary)" strokeOpacity="0.55" strokeWidth="2" />
      <rect x="111" y="131" width="98" height="74" rx="8" fill="none" stroke="var(--primary)" strokeOpacity="0.1" strokeWidth="0.5" />
      {/* Visor */}
      <rect x="111" y="131" width="98" height="33" rx="7" fill="#040a1c" />
      {/* ── EYES ── */}
      <ellipse cx="138" cy="148" rx="20" ry="6.5" fill="var(--primary)" fillOpacity="0.18" />
      <ellipse cx="182" cy="148" rx="20" ry="6.5" fill="var(--primary)" fillOpacity="0.18" />
      <ellipse cx="138" cy="148" rx="15" ry="5" fill="var(--primary)" fillOpacity="0.76" />
      <ellipse cx="182" cy="148" rx="15" ry="5" fill="var(--primary)" fillOpacity="0.76" />
      <ellipse cx="138" cy="148" rx="8" ry="2.8" fill="var(--primary)" />
      <ellipse cx="182" cy="148" rx="8" ry="2.8" fill="var(--primary)" />
      <rect x="153" y="144" width="14" height="8" fill="#040a1c" />
      {/* ── LOWER MASK / RESPIRATOR ── */}
      <rect x="111" y="167" width="98" height="38" rx="7" fill="#050c1e" />
      <line x1="119" y1="174" x2="201" y2="174" stroke="var(--primary)" strokeOpacity="0.2" strokeWidth="0.7" />
      <line x1="119" y1="180" x2="201" y2="180" stroke="var(--primary)" strokeOpacity="0.16" strokeWidth="0.7" />
      <line x1="119" y1="186" x2="201" y2="186" stroke="var(--primary)" strokeOpacity="0.12" strokeWidth="0.7" />
      <line x1="119" y1="192" x2="201" y2="192" stroke="var(--primary)" strokeOpacity="0.08" strokeWidth="0.7" />
      <line x1="119" y1="198" x2="201" y2="198" stroke="var(--primary)" strokeOpacity="0.05" strokeWidth="0.7" />
      <circle cx="119" cy="184" r="5" fill="var(--primary)" fillOpacity="0.32" />
      <circle cx="201" cy="184" r="5" fill="var(--primary)" fillOpacity="0.32" />
      <circle cx="112" cy="158" r="3" fill="var(--primary)" fillOpacity="0.58" />
      <circle cx="208" cy="158" r="3" fill="var(--primary)" fillOpacity="0.58" />
      <rect x="128" y="165" width="64" height="3.5" rx="1.5" fill="var(--primary)" fillOpacity="0.14" />
      {/* ── HUD CORNER BRACKETS ── */}
      <path d="M108 136 L108 128 L118 128" stroke="var(--primary)" strokeOpacity="0.65" strokeWidth="2.2" fill="none" strokeLinecap="square" />
      <path d="M212 136 L212 128 L202 128" stroke="var(--primary)" strokeOpacity="0.65" strokeWidth="2.2" fill="none" strokeLinecap="square" />
      <path d="M108 200 L108 208 L118 208" stroke="var(--primary)" strokeOpacity="0.65" strokeWidth="2.2" fill="none" strokeLinecap="square" />
      <path d="M212 200 L212 208 L202 208" stroke="var(--primary)" strokeOpacity="0.65" strokeWidth="2.2" fill="none" strokeLinecap="square" />
      {/* Bottom fade */}
      <rect x="5" y="378" width="310" height="82" fill="url(#hffade)" />
    </svg>
  );
}

/* ══════════════════════════════════════════════════════
   HOME CUSTOMIZE PANEL
   All controls wire directly to module-level _bg* vars
   so the canvas reads the updated values next frame.
══════════════════════════════════════════════════════ */
function HomeCustomize() {
  const [open, setOpen] = useState(false);
  const [bgStyle, setBgStyle] = useState<BgStyle>(() => _bgStyle);
  const [animSpeed, setAnimSpeed] = useState<AnimSpeed>(() => _animSpeed);
  const [bgAnim, setBgAnim] = useState(() => _bgAnim);
  const [particles, setParticles] = useState(() => _particles);
  const [ambient, setAmbient] = useState(() => _ambient);

  const applyAll = (bs: BgStyle, as2: AnimSpeed, ba: boolean, pa: boolean, am: boolean) => {
    _bgStyle = bs; _animSpeed = as2; _bgAnim = ba; _particles = pa; _ambient = am;
    localStorage.setItem("hpBgStyle", bs); localStorage.setItem("hpAnimSpeed", as2);
    localStorage.setItem("hpBgAnim", ba ? "1" : "0"); localStorage.setItem("hpParticles", pa ? "1" : "0");
    localStorage.setItem("hpAmbient", am ? "1" : "0");
    document.documentElement.style.setProperty("--anim-scale", as2 === "slower" ? "1.8" : as2 === "faster" ? "0.4" : "1");
    document.body.classList.toggle("hp-no-anim", !ba);
    document.body.classList.toggle("hp-no-particles", !pa);
    const allBg = ["hp-bg-space","hp-bg-particles","hp-bg-flow","hp-bg-cyberpunk-city","hp-bg-hyperspace","hp-bg-milky-way"];
    allBg.forEach(c => document.body.classList.remove(c));
    document.body.classList.add(`hp-bg-${bs}`);
  };

  const setBS = (v: BgStyle)    => { setBgStyle(v);    applyAll(v, animSpeed, bgAnim, particles, ambient); };
  const setAS = (v: AnimSpeed)  => { setAnimSpeed(v);  applyAll(bgStyle, v, bgAnim, particles, ambient); };
  const setBA = (v: boolean)    => { setBgAnim(v);     applyAll(bgStyle, animSpeed, v, particles, ambient); };
  const setPa = (v: boolean)    => { setParticles(v);  applyAll(bgStyle, animSpeed, bgAnim, v, ambient); };
  const setAm = (v: boolean)    => { setAmbient(v);    applyAll(bgStyle, animSpeed, bgAnim, particles, v); };
  const reset = () => {
    setBgStyle("space"); setAnimSpeed("normal"); setBgAnim(true); setParticles(true); setAmbient(true);
    applyAll("space", "normal", true, true, true);
  };

  const bgOptions: { id: BgStyle; label: string }[] = [
    { id: "space",          label: "Space" },
    { id: "particles",      label: "Particles" },
    { id: "flow",           label: "Abstract Flow" },
    { id: "cyberpunk-city", label: "Cyberpunk City" },
    { id: "hyperspace",     label: "Hyperspace" },
    { id: "milky-way",      label: "Milky Way" },
  ];

  const rowStyle: React.CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 };
  const lblStyle: React.CSSProperties = { fontFamily: "var(--font-mono)", fontSize: 14.3, letterSpacing: "0.1em", color: "var(--muted-foreground)", textTransform: "uppercase" as const };
  const chip = (active: boolean): React.CSSProperties => ({
    fontFamily: "var(--font-mono)", fontSize: 14.3, letterSpacing: "0.06em",
    padding: "4px 9px", borderRadius: 4,
    border: `1px solid ${active ? "var(--primary)" : "var(--glass-border-col)"}`,
    background: active ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.02)",
    cursor: "pointer", color: active ? "var(--primary)" : "var(--muted-foreground)",
    transition: "border-color 0.15s, color 0.15s, background 0.15s",
  });

  return (
    <div style={{ position: "relative" }}>
      <button className="hp-cust-btn" onClick={() => setOpen(o => !o)} style={{ fontSize: 14.3 }} aria-label="Customize home page appearance">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="3" /><path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 4.93a10 10 0 0 0 0 14.14" />
        </svg>
        CUSTOMIZE
      </button>
      {open && (
        <div className="hp-cust-panel">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 14.3, color: "var(--primary)", letterSpacing: "0.1em" }}>// CUSTOMIZE</span>
            <button onClick={() => setOpen(false)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--muted-foreground)", fontSize: 17.6, lineHeight: 1, padding: 0 }}>&#x2715;</button>
          </div>

          <p style={{ ...lblStyle, marginBottom: 6 }}>BACKGROUND STYLE</p>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5, marginBottom: 14 }}>
            {bgOptions.map(o => (
              <button key={o.id} onClick={() => setBS(o.id)} style={chip(bgStyle === o.id)}>{o.label}</button>
            ))}
          </div>

          <p style={{ ...lblStyle, marginBottom: 6 }}>ANIMATION SPEED</p>
          <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
            {(["slower","normal","faster"] as AnimSpeed[]).map(s => (
              <button key={s} onClick={() => setAS(s)} style={{ ...chip(animSpeed === s), flex: 1, textAlign: "center" as const }}>
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>

          <p style={{ ...lblStyle, marginBottom: 8 }}>TOGGLES</p>
          {([
            { label: "Background Animation", val: bgAnim,    set: setBA },
            { label: "Particles",            val: particles,  set: setPa },
            { label: "Ambient Effects",      val: ambient,    set: setAm },
          ] as { label: string; val: boolean; set: (v: boolean) => void }[]).map(({ label: lb, val, set }) => (
            <div key={lb} style={{ ...rowStyle }}>
              <span style={{ fontFamily: "var(--font-body)", fontSize: 16, color: "var(--card-foreground)" }}>{lb}</span>
              <button onClick={() => set(!val)} style={{ width: 36, height: 20, borderRadius: 10, border: "1px solid var(--glass-border-col)", background: val ? "var(--primary)" : "rgba(255,255,255,0.06)", cursor: "pointer", transition: "background 0.2s" }} />
            </div>
          ))}

          <button onClick={reset} style={{ ...chip(false), width: "100%", marginTop: 12, textAlign: "center" as const }}>
            RESET TO DEFAULT
          </button>
        </div>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════════════
   HOME PAGE
══════════════════════════════════════════════════════ */
function HomePage({ setPage }: { setPage: (p: Page) => void }) {
  const nav = (p: Page) => { setPage(p); window.scrollTo({ top: 0, behavior: "smooth" }); };

  const profileFields = [
    { label: "SCHOOL",     value: "Kean University" },
    { label: "MAJOR",      value: "Information Technology" },
    { label: "MINOR",      value: "Cybersecurity" },
    { label: "EXPERIENCE", value: "4 years" },
    { label: "GOAL",       value: "Continue building a career in IT, systems, networking, infrastructure, and cybersecurity" },
    { label: "STATUS",     value: "Senior — Expected December 2026" },
  ];

  const quickCards: { page: Page; title: string; desc: string; accent: string; icon: React.ReactNode }[] = [
    {
      page: "about",
      title: "About Me",
      desc: "Background, experience, and goals.",
      accent: "var(--primary)",
      icon: (
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="8" r="4" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.5" />
          <path d="M4 20C4 16.5 7.6 13.5 12 13.5s8 3 8 6.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" />
        </svg>
      ),
    },
    {
      page: "tech",
      title: "Technology Interests",
      desc: "Systems, networking, infrastructure, cloud, hardware, software, and technology interests.",
      accent: "var(--struct-glow)",
      icon: (
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
          <rect x="7" y="7" width="10" height="10" rx="1" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.5" />
          <line x1="7" y1="10" x2="3" y2="10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="7" y1="14" x2="3" y2="14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="17" y1="10" x2="21" y2="10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="17" y1="14" x2="21" y2="14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="10" y1="7" x2="10" y2="3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="14" y1="7" x2="14" y2="3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="10" y1="17" x2="10" y2="21" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="14" y1="17" x2="14" y2="21" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      page: "cyber",
      title: "Cybersecurity Awareness",
      desc: "Learning and developing cybersecurity awareness.",
      accent: "var(--threat-glow)",
      icon: (
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
          <path d="M12 2L3 6.5V12C3 16.55 7.08 20.74 12 22C16.92 20.74 21 16.55 21 12V6.5L12 2Z" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.5" />
          <path d="M9 12L11 14L15 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      page: "network",
      title: "Network Security Dashboard",
      desc: "Monitor and explore the educational network security simulation.",
      accent: "var(--tech-glow)",
      icon: (
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.5" />
          <circle cx="12" cy="12" r="5" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.75" />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
          <line x1="12" y1="3" x2="12" y2="7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="12" y1="17" x2="12" y2="21" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="3" y1="12" x2="7" y2="12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="17" y1="12" x2="21" y2="12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      ),
    },
  ];

  const skills = [
    "Technical Support", "Hardware & Software", "System Configuration",
    "Troubleshooting", "Networking", "Windows / Linux",
    "Cybersecurity Fundamentals", "Documentation", "Problem Solving",
  ];

  const focusItems = [
    "Complete my B.S. in Information Technology",
    "Continue developing hands-on technical skills",
    "Expand my knowledge of networking, systems, infrastructure, cloud technologies, and cybersecurity",
    "Work on technical projects and simulations",
    "Prepare for higher-level technical and future leadership opportunities",
  ];

  const interests = [
    { icon: "🎮", label: "Gaming" },
    { icon: "🖥️", label: "Building Computers" },
    { icon: "📚", label: "Reading Comics" },
    { icon: "📖", label: "Reading Books" },
    { icon: "📺", label: "Watching TV Shows" },
    { icon: "✨", label: "Watching Anime" },
    { icon: "💡", label: "Learning About New Technology" },
  ];

  return (
    <div className="page-fade">
      <HomeBgCanvas />
      <HomeDecorLayer />

      <div className="home-pg">

        {/* ── HEADER LABEL + SECURITY STATUS + CUSTOMIZE ── */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14, gap: 10 }}>
          <p className="section-label" style={{ margin: 0, flex: 1, minWidth: 0 }}>
            Kean University &middot; Information Technology &amp; Cybersecurity
          </p>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexShrink: 0 }}>
            <SecurityStatusCenter setPage={nav} />
            <HomeCustomize />
          </div>
        </div>

        {/* ══════════════════════════════════
            TOP PROFILE ROW  1fr · 2fr · 1fr
        ══════════════════════════════════ */}
        <div className="hp-profile">

          {/* LEFT — Large portrait */}
          <div className="home-panel" style={{ padding: "18px 14px 14px", display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div className="hud-tl hud-corner" />
            <div className="hud-tr hud-corner" />
            <div className="hud-bl hud-corner" />
            <div className="hud-br hud-corner" />
            <p className="section-label" style={{ marginBottom: 10, width: "100%", textAlign: "center", fontSize: 14.3 }}>Profile</p>
            {/* SVG fills all available height — portrait panel expands to match center */}
            <div style={{ flex: 1, width: "100%", minHeight: 320, display: "flex", alignItems: "stretch" }}>
              <HoodedFigure />
            </div>
            <p style={{ fontFamily: "var(--font-mono)", fontSize: 17.6, color: "var(--muted-foreground)", textAlign: "center", marginTop: 8, lineHeight: 1.55, letterSpacing: "0.03em" }}>
              &ldquo;Progress through knowledge,<br />discipline, and purpose.&rdquo;
            </p>
          </div>

          {/* CENTER — Hero */}
          <div className="home-panel hp-hero" style={{ padding: "clamp(22px,3.5vw,42px) clamp(18px,3vw,38px)", display: "flex", flexDirection: "column", justifyContent: "center" }}>
            <div className="hud-tl hud-corner" />
            <div className="hud-tr hud-corner" />
            <div className="hud-bl hud-corner" />
            <div className="hud-br hud-corner" />
            <p className="section-label" style={{ marginBottom: 12 }}>Welcome</p>
            <div style={{ fontFamily: "var(--font-body)", fontSize: "clamp(13px,1.4vw,16px)", color: "var(--muted-foreground)", marginBottom: 3, letterSpacing: "0.02em" }}>
              Hello, I&rsquo;m
            </div>
            <h1 className="hero-title" style={{ marginBottom: 16 }}>Revon Moore</h1>
            <p className="hero-body" style={{ marginBottom: 28, maxWidth: 560, fontSize: 23.1 }}>
              I&rsquo;m currently a senior at Kean University majoring in Information Technology with a minor
              in Cybersecurity. I have several years of hands-on experience in IT, including technical support,
              computer setup, system configuration, and working with different types of hardware and software.
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 20 }}>
              <button className="btn-glow btn-glow-purple" onClick={() => nav("about")}>LEARN MORE ABOUT ME</button>
              <button className="btn-glow" onClick={() => nav("tech")}>VIEW MY INTERESTS</button>
            </div>
            <div style={{ borderTop: "1px solid var(--glass-border-col)", paddingTop: 14, marginTop: "auto" }}>
              <p style={{ fontFamily: "var(--font-mono)", fontSize: 17.6, color: "var(--muted-foreground)", letterSpacing: "0.03em", lineHeight: 1.55, margin: 0 }}>
                &ldquo;A more secure tomorrow starts with a more informed today.&rdquo;
              </p>
            </div>
          </div>

          {/* RIGHT — Profile data */}
          <div className="home-panel" style={{ padding: "18px 16px", display: "flex", flexDirection: "column" }}>
            <div className="hud-tl hud-corner" />
            <div className="hud-tr hud-corner" />
            <div className="hud-bl hud-corner" />
            <div className="hud-br hud-corner" />
            <p className="section-label" style={{ marginBottom: 16 }}>At a glance</p>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 11 }}>
              {profileFields.map(({ label, value }) => (
                <div key={label}>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 17.6, color: "var(--primary)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 4 }}>
                    {label}
                  </div>
                  <div style={{ fontFamily: "var(--font-body)", fontSize: 18.7, color: "var(--card-foreground)", lineHeight: 1.55, paddingLeft: 8, borderLeft: "2px solid var(--glass-border-col)" }}>
                    {value}
                  </div>
                </div>
              ))}
            </div>
            <div style={{ borderTop: "1px solid var(--glass-border-col)", paddingTop: 12, marginTop: 14 }}>
              <p style={{ fontFamily: "var(--font-mono)", fontSize: 18.2, color: "var(--muted-foreground)", letterSpacing: "0.03em", lineHeight: 1.65, margin: 0 }}>
                &ldquo;Consistent progress leads to bigger opportunities.&rdquo;
              </p>
            </div>
          </div>

        </div>

        {/* ══════════════════════════════════
            QUICK ACCESS CARDS  — 4 columns
        ══════════════════════════════════ */}
        <div className="hp-cards">
          {quickCards.map((card) => (
            <div
              key={card.page}
              className="hp-card"
              role="button"
              tabIndex={0}
              onClick={() => nav(card.page)}
              onKeyDown={(e) => e.key === "Enter" && nav(card.page)}
              style={{ borderTop: `3px solid ${card.accent}` }}
            >
              {/* Icon box */}
              <div className="hp-card-icon" style={{ background: `${card.accent}18`, borderColor: `${card.accent}30` }}>
                <div style={{ color: card.accent, display: "flex" }}>{card.icon}</div>
              </div>
              <div style={{ fontFamily: "var(--font-display)", fontSize: 20.9, color: "var(--foreground)", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase" }}>
                {card.title}
              </div>
              <div style={{ fontFamily: "var(--font-body)", fontSize: 17.6, color: "var(--muted-foreground)", lineHeight: 1.55, flex: 1 }}>
                {card.desc}
              </div>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: 17.6, color: card.accent, letterSpacing: "0.1em", marginTop: 4 }}>
                OPEN &rsaquo;&rsaquo;
              </div>
            </div>
          ))}
        </div>

        {/* ══════════════════════════════════
            BOTTOM ROW  — 3 equal panels
        ══════════════════════════════════ */}
        <div className="hp-bottom">

          {/* CORE SKILLS */}
          <div className="home-panel" style={{ padding: "18px 18px 16px" }}>
            <div className="hud-tl hud-corner" />
            <div className="hud-tr hud-corner" />
            <p className="section-label" style={{ marginBottom: 12, fontSize: 18.2 }}>Core Skills</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
              {skills.map((skill) => (
                <span key={skill} style={{
                  display: "inline-block", padding: "5px 12px", borderRadius: 20,
                  border: "1px solid var(--glass-border-col)", background: "rgba(255,255,255,0.03)",
                  fontFamily: "var(--font-mono)", fontSize: 16, color: "var(--primary)",
                  letterSpacing: "0.04em", whiteSpace: "nowrap",
                }}>
                  {skill}
                </span>
              ))}
            </div>
          </div>

          {/* CURRENT FOCUS */}
          <div className="home-panel" style={{ padding: "18px 18px 16px" }}>
            <div className="hud-tl hud-corner" />
            <div className="hud-tr hud-corner" />
            <p className="section-label" style={{ marginBottom: 12, fontSize: 18.2 }}>Current Focus</p>
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
              {focusItems.map((item) => (
                <li key={item} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <span style={{ color: "var(--primary)", fontSize: 14.3, marginTop: 5, flexShrink: 0 }}>&#x25B6;</span>
                  <span style={{ fontFamily: "var(--font-body)", fontSize: 17.6, color: "var(--card-foreground)", lineHeight: 1.55 }}>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* PERSONAL INTERESTS */}
          <div className="home-panel" style={{ padding: "18px 18px 16px" }}>
            <div className="hud-tl hud-corner" />
            <div className="hud-tr hud-corner" />
            <p className="section-label" style={{ marginBottom: 12, fontSize: 18.2 }}>Personal Interests</p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
              {interests.map(({ icon, label }) => (
                <div key={label} style={{
                  display: "flex", alignItems: "center", gap: 8,
                  padding: "8px 10px", borderRadius: 6,
                  background: "rgba(255,255,255,0.025)", border: "1px solid var(--glass-border-col)",
                }}>
                  <span style={{ fontSize: 17.6 }}>{icon}</span>
                  <span style={{ fontFamily: "var(--font-body)", fontSize: 17.1, color: "var(--card-foreground)", lineHeight: 1.3 }}>{label}</span>
                </div>
              ))}
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════
   ABOUT ME PAGE
══════════════════════════════════════════════════════ */
function AboutPage() {
  const areas = [
    { icon: "⚙️", title: "Systems Administration", desc: "Managing and configuring operating systems, servers, and computing environments." },
    { icon: "🌐", title: "Networking",              desc: "Understanding how systems communicate, routing, protocols, and network infrastructure." },
    { icon: "🛡️", title: "Cybersecurity",           desc: "Protecting systems and data through security principles studied as part of my IT degree." },
    { icon: "☁️", title: "Cloud Technologies",      desc: "Working with cloud platforms and understanding how cloud infrastructure is deployed and managed." },
    { icon: "🔧", title: "Troubleshooting",         desc: "Diagnosing and resolving hardware and software issues through hands-on IT experience." },
    { icon: "🐍", title: "Python",                  desc: "Programming experience with Python through coursework and technology projects." },
    { icon: "🐧", title: "Linux",                   desc: "Working with Linux systems including command-line operations and system configuration." },
    { icon: "🗄️", title: "Databases",               desc: "Experience with database concepts and technologies through academic coursework." },
    { icon: "🖥️", title: "Web Development",         desc: "Exposure to web development technologies and practices through IT coursework." },
  ];

  return (
    <div className="page-fade" style={{ position: "relative" }}>
      <AboutDecorLayer />

      <div style={{ maxWidth: 1560, margin: "0 auto", padding: "60px 24px 100px", position: "relative", zIndex: 10 }}>
        <PageHero title="About Me" sub="IT major with a Cybersecurity minor at Kean University. I learn by building, breaking and fixing real systems." />

        {/* Bio panel */}
        <div className="glass-panel-bright glow-top" style={{ padding: "44px 44px", marginBottom: 52, position: "relative" }}>
          <div className="hud-tl hud-corner" />
          <div className="hud-tr hud-corner" />
          <div className="hud-bl hud-corner" />
          <div className="hud-br hud-corner" />
          <p className="section-label" style={{ marginBottom: 20 }}>Background</p>
          <p style={{ fontSize: 22, lineHeight: 1.85, color: "var(--card-foreground)", margin: 0 }}>
            I have always preferred learning technology by actually working with it and figuring out
            how things operate. I enjoy setting up systems, solving problems, and learning how
            different parts of an IT environment connect with each other. Through school and my
            experience, I have worked with technologies such as Python, Linux, databases, and web
            development.
          </p>
          <p style={{ fontSize: 22, lineHeight: 1.85, color: "var(--card-foreground)", margin: 0 }}>
            Outside of school, I enjoy gaming, watching TV shows and anime, reading comics and books,
            building computers, and learning about different subjects that interest me.
          </p>
        </div>

        <div className="cyber-divider" style={{ marginBottom: 44 }} />
        <p className="section-label" style={{ marginBottom: 12 }}>Technology Areas</p>
        <h2 className="section-title" style={{ marginBottom: 40 }}>Areas of Experience</h2>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 22 }}>
          {areas.map((area) => (
            <div key={area.title} className="tech-card" style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14 }}>
                <div style={{ width: 52, height: 52, borderRadius: 6, flexShrink: 0, background: "rgba(0,55,155,0.38)", border: "1px solid rgba(0,170,255,0.28)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 26, boxShadow: "0 0 14px rgba(0,100,220,0.15)" }}>
                  {area.icon}
                </div>
                <h3 className="tech-card-title" style={{ fontSize: 22, margin: 0, lineHeight: 1.2 }}>{area.title}</h3>
              </div>
              <p style={{ fontSize: 19.8, color: "var(--card-foreground)", lineHeight: 1.75, margin: 0 }}>{area.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════
   SHARED Q&A PANEL — aurora-colored borders per index
══════════════════════════════════════════════════════ */
const QA_BORDERS = [
  "rgba(0,210,200,0.58)",
  "rgba(155,93,229,0.58)",
  "rgba(0,190,220,0.55)",
  "rgba(220,80,120,0.52)",
] as const;
const QA_BADGE_BG = [
  "rgba(0,160,160,0.2)",
  "rgba(120,50,200,0.2)",
  "rgba(0,140,200,0.2)",
  "rgba(180,40,100,0.18)",
] as const;
const QA_BADGE_BD = [
  "rgba(0,210,200,0.52)",
  "rgba(155,93,229,0.52)",
  "rgba(0,190,220,0.5)",
  "rgba(220,80,120,0.48)",
] as const;

type QAItem = { icon: string; q: string; a: string };
function QAPanel({ idx, item }: { idx: number; item: QAItem }) {
  const i = idx % 4;
  return (
    <div className="glass-panel-bright" style={{ padding: "36px 36px 36px 40px", position: "relative", borderLeft: `3px solid ${QA_BORDERS[i]}` }}>
      <div className="hud-tr hud-corner" />
      <div className="hud-br hud-corner" />
      <div style={{ position: "absolute", top: 32, left: -18, width: 34, height: 34, borderRadius: "50%", background: QA_BADGE_BG[i], border: `1.5px solid ${QA_BADGE_BD[i]}`, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "var(--font-display)", fontSize: 17.1, fontWeight: 700, color: "var(--primary)", boxShadow: `0 0 14px ${QA_BADGE_BG[i]}` }}>
        {String(idx + 1).padStart(2, "0")}
      </div>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 18, marginBottom: 18 }}>
        <span style={{ fontSize: 32, flexShrink: 0, marginTop: 2 }}>{item.icon}</span>
        <div>
          <p style={{ fontFamily: "var(--font-mono)", fontSize: 17.1, color: "var(--primary)", letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 10 }}>&#x25BA;&nbsp; QUERY</p>
          <h3 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(18px,2.2vw,22px)", fontWeight: 700, color: "#ffffff", letterSpacing: "0.03em", lineHeight: 1.3, margin: 0, textShadow: "0 0 14px rgba(0,200,200,0.3)" }}>
            {item.q}
          </h3>
        </div>
      </div>
      <div style={{ marginLeft: 50, borderTop: "1px solid rgba(120,60,200,0.18)", paddingTop: 18 }}>
        <p style={{ fontFamily: "var(--font-mono)", fontSize: 16, color: "var(--muted-foreground)", letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 10 }}>&#x25BA;&nbsp; RESPONSE</p>
        <p style={{ fontSize: 20.9, lineHeight: 1.85, color: "var(--card-foreground)", margin: 0 }}>{item.a}</p>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════
   TECH INTERESTS PAGE
══════════════════════════════════════════════════════ */
type InfoCard = { icon: string; title: string; desc: string; go?: string; cta?: string };
function InfoSection({ label, title, cards, go }: { label: string; title: string; cards: InfoCard[]; go?: (id: string) => void }) {
  return (
    <section style={{ marginTop: 72 }}>
      <p className="section-label" style={{ marginBottom: 12 }}>{label}</p>
      <h2 className="section-title" style={{ marginBottom: 32 }}>{title}</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 20 }}>
        {cards.map((c) => (
          <div key={c.title} className="glass-panel" style={{ padding: "26px 24px", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontSize: 26 }} aria-hidden="true">{c.icon}</div>
            <h3 style={{ fontSize: 18.7, fontWeight: 700, margin: 0, color: "var(--card-foreground)" }}>{c.title}</h3>
            <p style={{ fontSize: 18.2, lineHeight: 1.7, margin: 0, color: "var(--muted-foreground, #9fb3d9)", flex: 1 }}>{c.desc}</p>
            {c.go && go && <button type="button" onClick={() => go(c.go!)} style={{ alignSelf: "flex-start", background: "none", border: "1px solid rgba(56,232,208,.45)", color: "#38e8d0", borderRadius: 8, padding: "6px 12px", cursor: "pointer", fontSize: 17.1 }}>{c.cta ?? "Open"}</button>}
          </div>
        ))}
      </div>
    </section>
  );
}

function TechPage({ go }: { go?: (id: string) => void }) {
  const qa = [
    { icon: "🖥️", q: "What technology do you use most often?",            a: "I mostly use computers and various software applications for school, personal use, and IT-related tasks." },
    { icon: "📈", q: "What technology skill would you like to improve?",   a: "I want to get better at networking and systems administration. I also want to build more experience with cloud technologies and learn how to work with larger, more complex environments." },
    { icon: "🏗️", q: "What technology career interests you?",              a: "I am interested in roles focused on systems administration, networking, and IT infrastructure. Eventually I would like to move into a position with more responsibility and leadership." },
    { icon: "🔧", q: "Why are you interested in this area?",               a: "I am interested in this area because technology continues to change and there is always something new to learn. It also gives me different directions I can grow into throughout my career instead of being limited to one specific area." },
  ];

  return (
    <div className="page-fade" style={{ position: "relative" }}>
      <TechParticleCanvas />
      <TechDecorLayer />

      <div style={{ maxWidth: 1560, margin: "0 auto", padding: "60px 24px 100px", position: "relative", zIndex: 10 }}>
        <PageHero title="Technology Interests" sub="What I use, what I want to get better at, and where I want my career in IT to go." />

        {/* Main content panel */}
        <div className="glass-panel-bright glow-top" style={{ padding: "44px 44px", marginBottom: 60, position: "relative" }}>
          <div className="hud-tl hud-corner" />
          <div className="hud-tr hud-corner" />
          <div className="hud-bl hud-corner" />
          <div className="hud-br hud-corner" />
          <p className="section-label" style={{ marginBottom: 20 }}>Beyond the keyboard</p>
          <p style={{ fontSize: 22, lineHeight: 1.85, color: "var(--card-foreground)", marginBottom: 28 }}>
            These experiences have helped me learn which areas of technology interest me the most.
            The areas of technology that interest me the most are networking, systems administration,
            cloud technologies, infrastructure, and cybersecurity. I would like to continue improving
            my knowledge in these areas and better understand how modern systems and networks are
            built, managed, and protected.
          </p>
          <p style={{ fontSize: 22, lineHeight: 1.85, color: "var(--card-foreground)", margin: 0 }}>
            My long-term goal is to continue developing my technical experience and eventually move
            into a higher-level technical or leadership position. I am also interested in continuing
            my education after completing my bachelor's degree.
          </p>
        </div>

        <div className="cyber-divider" style={{ marginBottom: 44 }} />
        <p className="section-label" style={{ marginBottom: 12 }}>Areas of inquiry</p>
        <h2 className="section-title" style={{ marginBottom: 44 }}>Q &amp; A</h2>

        <div style={{ display: "flex", flexDirection: "column", gap: 28, paddingLeft: 22 }}>
          {qa.map((item, idx) => (
            <QAPanel key={idx} idx={idx} item={item} />
          ))}
        </div>

        <InfoSection label="Focus areas" title="Where I am building skills" go={go} cards={[
          { icon: "🌐", title: "Networking", desc: "Routing, switching, addressing and how traffic moves between systems. Practiced in Packet Tracer and on the Network Monitor page." , go: "monitor", cta: "Network Monitor" },
          { icon: "⚙️", title: "Systems administration", desc: "Operating systems, users and permissions, services and keeping machines healthy and patched." },
          { icon: "☁️", title: "Cloud", desc: "How hosted infrastructure is deployed and managed. This site itself is published through GitHub Pages." },
          { icon: "🛡️", title: "Security", desc: "Detecting and defending against attacks, from botnets to injection. See the research and defense pages.", go: "botnet", cta: "Botnet research" },
        ]} />

        <InfoSection label="Behind this site" title="The stack it is built on" go={go} cards={[
          { icon: "⚛️", title: "Front end", desc: "React and TypeScript with Vite. Every page and interactive lab runs in the browser." },
          { icon: "🧩", title: "API", desc: "Express with rate limiting, input validation and session cookies protecting sign-in." },
          { icon: "🗄️", title: "Database", desc: "MySQL stores accounts, devices and events behind the API.", go: "architecture", cta: "Architecture" },
        ]} />
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════
   CYBERSECURITY AWARENESS PAGE
══════════════════════════════════════════════════════ */
function CyberPage({ go }: { go?: (id: string) => void }) {
  const qa = [
    { icon: "🛡️", q: "What does cybersecurity mean to you?",                     a: "I am still learning about cybersecurity and do not know everything about it yet. To me, it means understanding how to protect systems, networks, and data from people who should not have access to them." },
    { icon: "🔒", q: "Why is cybersecurity important?",                           a: "Cybersecurity is important because a security problem can cause real damage. If someone gains access to a system or personal information they are not supposed to have, it can affect individuals and entire organizations." },
    { icon: "🔑", q: "What is one cybersecurity habit you currently practice?",   a: "I have not developed a strong cybersecurity routine yet. As I learn more this semester and identify areas that interest me, I hope to start applying better security practices in a more consistent way." },
    { icon: "📡", q: "What cybersecurity topic do you want to learn this semester?", a: "I would like to learn more about how threats are detected and responded to. I am also curious about network security and how attackers find weaknesses in systems so defenders can better protect against them." },
  ];

  return (
    <div className="page-fade" style={{ position: "relative" }}>
      <DigitalRainCanvas />
      <CyberDecorLayer />

      <div style={{ maxWidth: 1560, margin: "0 auto", padding: "60px 24px 100px", position: "relative", zIndex: 10 }}>
        <PageHero title="Cybersecurity Awareness" sub="How I think about protecting systems, networks and data, and what I am learning next." />

        <p className="section-label" style={{ marginBottom: 12 }}>Key takeaways</p>
        <h2 className="section-title" style={{ marginBottom: 44 }}>Q &amp; A</h2>

        <div style={{ display: "flex", flexDirection: "column", gap: 28, paddingLeft: 22 }}>
          {qa.map((item, idx) => (
            <QAPanel key={idx} idx={idx} item={item} />
          ))}
        </div>

        <InfoSection label="Core ideas" title="Security principles I keep coming back to" go={go} cards={[
          { icon: "🔐", title: "Confidentiality, integrity, availability", desc: "The CIA triad: keep data private, keep it accurate, and keep it reachable when it is needed." },
          { icon: "🧱", title: "Defense in depth", desc: "Stack several controls so one failure does not expose everything.", go: "architecture", cta: "See the layers" },
          { icon: "🎯", title: "Least privilege", desc: "Give each account and service only the access its job requires, nothing more." },
          { icon: "🪪", title: "Strong authentication", desc: "Hashed passwords plus a second factor make stolen credentials far less useful." },
        ]} />

        <InfoSection label="Put to practice" title="Where to see it on this site" go={go} cards={[
          { icon: "🧭", title: "Threat model", desc: "Six STRIDE threats, each paired with a control and a live test.", go: "threat", cta: "Open" },
          { icon: "🛑", title: "XSS defenses", desc: "Type a payload and watch each layer stop it.", go: "xss", cta: "Open" },
          { icon: "📈", title: "DoS and DDoS detection", desc: "Traffic baselines and a rate rule applied to real attack data.", go: "ddos", cta: "Open" },
        ]} />
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════
   NETWORK DASHBOARD: SOC BACKGROUND CANVAS
   Network topology map — stable nodes, packet travel,
   ping rings, alert flashes.
══════════════════════════════════════════════════════ */
type SOCNode = { x: number; y: number; kind: number; ph: number; pingT: number; alertT: number };
type SOCPacket = { edge: number; t: number; spd: number; col: readonly [number,number,number] };

const SOC_COLORS: readonly (readonly [number,number,number])[] = [
  [0,  200, 190],   // teal
  [0,  150, 220],   // blue-cyan
  [155, 93, 229],   // purple
  [220, 60,  80],   // red-alert
  [0,  185, 255],   // aqua
  [255,120,  50],   // orange
] as const;

function buildSOC(w: number, h: number): { nodes: SOCNode[]; edges: [number,number][]; packets: SOCPacket[] } {
  const nodes: SOCNode[] = [];
  const cols = 7, rows = 4;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      nodes.push({
        x: (c + 0.9) * w / (cols + 0.8) + (Math.random() - 0.5) * w * 0.06,
        y: (r + 0.9) * h / (rows + 0.8) + (Math.random() - 0.5) * h * 0.08,
        kind: Math.random() < 0.1 ? 3 : Math.random() < 0.18 ? 2 : Math.random() < 0.28 ? 0 : 1,
        ph: Math.random() * Math.PI * 2,
        pingT: -999,
        alertT: 0,
      });
    }
  }
  // Extra scatter nodes
  for (let i = 0; i < 8; i++) {
    nodes.push({
      x: Math.random() * w * 0.92 + w * 0.04,
      y: Math.random() * h * 0.92 + h * 0.04,
      kind: Math.random() < 0.12 ? 3 : 1,
      ph: Math.random() * Math.PI * 2,
      pingT: -999,
      alertT: 0,
    });
  }

  const edges: [number,number][] = [];
  const thresh = Math.min(w, h) * 0.26;
  for (let i = 0; i < nodes.length && edges.length < 70; i++) {
    for (let j = i + 1; j < nodes.length && edges.length < 70; j++) {
      const dx = nodes[i].x - nodes[j].x, dy = nodes[i].y - nodes[j].y;
      if (Math.sqrt(dx * dx + dy * dy) < thresh) edges.push([i, j]);
    }
  }

  const colOpts: readonly (readonly [number,number,number])[] = [
    [0,200,190],[155,93,229],[0,185,255],[255,120,50]
  ] as const;
  const packets: SOCPacket[] = Array.from({ length: 28 }, () => ({
    edge: Math.floor(Math.random() * edges.length),
    t: Math.random(),
    spd: Math.random() * 0.007 + 0.002,
    col: colOpts[Math.floor(Math.random() * colOpts.length)],
  }));

  return { nodes, edges, packets };
}

function NetworkSOCCanvas() {
  const soc = useRef<ReturnType<typeof buildSOC> | null>(null);
  const lastSize = useRef({ w: 0, h: 0 });

  const ref = useAnimCanvas((ctx, w, h, t) => {
    if (!soc.current || Math.abs(lastSize.current.w - w) > 220) {
      lastSize.current = { w, h };
      soc.current = buildSOC(w, h);
    }
    const { nodes, edges, packets } = soc.current;
    const pal = getCP();
    const sp0 = cp(pal, 0), sp1 = cp(pal, 1);

    // Very faint clear — long persistence for a "persistent glow" feel
    ctx.fillStyle = "rgba(2,5,18,0.14)";
    ctx.fillRect(0, 0, w, h);

    // Background grid
    ctx.lineWidth = 1;
    const gs = 55;
    for (let x = gs / 2; x < w; x += gs) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h);
      ctx.strokeStyle = `rgba(${sp0[0]},${sp0[1]},${sp0[2]},0.035)`; ctx.stroke();
    }
    for (let y = gs / 2; y < h; y += gs) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y);
      ctx.strokeStyle = `rgba(${sp1[0]},${sp1[1]},${sp1[2]},0.028)`; ctx.stroke();
    }

    // Periodic events
    if (t % 88 === 0 && nodes.length) nodes[Math.floor(Math.random() * nodes.length)].pingT = t;
    if (t % 220 === 0 && nodes.length) {
      const ni = Math.floor(Math.random() * nodes.length);
      if (nodes[ni].kind !== 3) nodes[ni].alertT = t;
    }

    // Edges
    for (const [a, b] of edges) {
      const na = nodes[a], nb = nodes[b];
      if (!na || !nb) continue;
      ctx.beginPath(); ctx.moveTo(na.x, na.y); ctx.lineTo(nb.x, nb.y);
      ctx.strokeStyle = `rgba(${sp0[0]},${sp0[1]},${sp0[2]},0.1)`; ctx.lineWidth = 1; ctx.stroke();
    }

    // Packets
    const pColOpts: readonly (readonly [number,number,number])[] = [[0,200,190],[155,93,229],[0,185,255],[255,120,50]] as const;
    for (const p of packets) {
      p.t += p.spd;
      if (p.t > 1) {
        p.t = 0;
        p.edge = Math.floor(Math.random() * edges.length);
        if (Math.random() < 0.3) (p as SOCPacket & { col: (typeof SOC_COLORS)[number] }).col = pColOpts[Math.floor(Math.random() * pColOpts.length)];
      }
      const e = edges[p.edge]; if (!e) continue;
      const na = nodes[e[0]], nb = nodes[e[1]]; if (!na || !nb) continue;
      const px = na.x + (nb.x - na.x) * p.t, py = na.y + (nb.y - na.y) * p.t;
      const pc = cp(pal, Math.abs(p.edge ?? 0));
      ctx.beginPath(); ctx.arc(px, py, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${pc[0]},${pc[1]},${pc[2]},0.82)`;
      ctx.shadowColor = `rgba(${pc[0]},${pc[1]},${pc[2]},0.5)`;
      ctx.shadowBlur = 7; ctx.fill(); ctx.shadowBlur = 0;
    }

    // Nodes
    for (const n of nodes) {
      const isAlert = n.alertT > 0 && (t - n.alertT) < 130;
      const col = cp(pal, isAlert ? 3 : Math.min(n.kind, pal.length - 1));
      const pulse = 0.72 + 0.28 * Math.sin(t * 0.038 + n.ph);
      // Ping ring
      const pd = t - n.pingT;
      if (pd < 65) {
        ctx.beginPath(); ctx.arc(n.x, n.y, pd * 1.6, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${(1 - pd / 65) * 0.45})`;
        ctx.lineWidth = 1; ctx.stroke();
      }
      // Node dot
      ctx.beginPath(); ctx.arc(n.x, n.y, (isAlert ? 5.5 : 4) * pulse, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},0.78)`;
      ctx.shadowColor = `rgba(${col[0]},${col[1]},${col[2]},0.5)`;
      ctx.shadowBlur = 12; ctx.fill(); ctx.shadowBlur = 0;
      if (isAlert && (t - n.alertT) > 130) n.alertT = 0;
    }
  });

  return <canvas ref={ref} style={{ position: "fixed", inset: 0, zIndex: 1, pointerEvents: "none" }} />;
}

/* ══════════════════════════════════════════════════════
   NETWORK DASHBOARD: ACTIVITY CHART CANVAS
   Contained (not fullscreen) animated line chart.
══════════════════════════════════════════════════════ */
function NetworkActivityChart() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const state = useRef({ bufIn: [] as number[], bufOut: [] as number[], bufSec: [] as number[], t: 0, raf: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const s = state.current;

    const setSize = () => {
      canvas.width  = canvas.offsetWidth  || 800;
      canvas.height = canvas.offsetHeight || 210;
    };
    setSize();
    const ro = new ResizeObserver(setSize);
    ro.observe(canvas);

    const draw = () => {
      const pal = getCP();
      const p0 = cp(pal,0), p1 = cp(pal,1), p4 = cp(pal,4);
      s.t++;
      const tt = s.t;
      if (tt % 3 === 0) {
        const inV  = 54 + 18 * Math.sin(tt / 90) + 11 * Math.sin(tt / 28) + 7 * Math.sin(tt / 14 + 1) + (Math.random() - 0.5) * 8;
        const outV = 29 + 12 * Math.sin(tt / 70 + 1.2) + 8 * Math.sin(tt / 22 + 2.8) + (Math.random() - 0.5) * 6;
        const secV = 15 + 6  * Math.sin(tt / 55 + 0.6) + 4 * Math.sin(tt / 18 + 1.5) + (Math.random() - 0.5) * 4;
        s.bufIn.push( Math.max(3, Math.min(97, inV )));
        s.bufOut.push(Math.max(3, Math.min(97, outV)));
        s.bufSec.push(Math.max(2, Math.min(60, secV)));
        if (s.bufIn.length  > 90) s.bufIn.shift();
        if (s.bufOut.length > 90) s.bufOut.shift();
        if (s.bufSec.length > 90) s.bufSec.shift();
      }

      const w = canvas.width, h = canvas.height;
      const pad = { t: 28, r: 18, b: 32, l: 48 };
      const cw = w - pad.l - pad.r, ch = h - pad.t - pad.b;

      ctx.clearRect(0, 0, w, h);

      // Grid
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        const y = pad.t + (ch / 4) * i;
        ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + cw, y);
        ctx.strokeStyle = `rgba(${p0[0]},${p0[1]},${p0[2]},0.1)`; ctx.stroke();
        ctx.fillStyle = `rgba(${p0[0]},${p0[1]},${p0[2]},0.4)`;
        ctx.font = "10px 'JetBrains Mono', monospace";
        ctx.textAlign = "right";
        ctx.fillText(String(100 - i * 25), pad.l - 5, y + 4);
      }
      for (let i = 0; i <= 6; i++) {
        const x = pad.l + (cw / 6) * i;
        ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, pad.t + ch);
        ctx.strokeStyle = `rgba(${p0[0]},${p0[1]},${p0[2]},0.06)`; ctx.stroke();
        if (i > 0) {
          ctx.fillStyle = `rgba(${p0[0]},${p0[1]},${p0[2]},0.3)`; ctx.textAlign = "center";
          ctx.fillText(`-${(6 - i) * 10}s`, x, pad.t + ch + 16);
        }
      }
      ctx.fillStyle = `rgba(${p0[0]},${p0[1]},${p0[2]},0.3)`; ctx.textAlign = "center";
      ctx.fillText("0s", pad.l + cw, pad.t + ch + 16);
      // Y label
      ctx.save(); ctx.translate(12, pad.t + ch / 2); ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = `rgba(${p0[0]},${p0[1]},${p0[2]},0.35)`; ctx.textAlign = "center";
      ctx.fillText("Mbps", 0, 0); ctx.restore();

      const drawLine = (buf: number[], r: number, g: number, b: number, fillAlpha: number, lineW: number) => {
        if (buf.length < 2) return;
        const pts = buf.map((v, i) => ({
          x: pad.l + (i / (buf.length - 1)) * cw,
          y: pad.t + ch - (v / 100) * ch,
        }));
        if (fillAlpha > 0) {
          const grad = ctx.createLinearGradient(0, pad.t, 0, pad.t + ch);
          grad.addColorStop(0, `rgba(${r},${g},${b},${fillAlpha})`);
          grad.addColorStop(1, `rgba(${r},${g},${b},0.01)`);
          ctx.beginPath(); ctx.moveTo(pts[0].x, pad.t + ch);
          for (const p of pts) ctx.lineTo(p.x, p.y);
          ctx.lineTo(pts[pts.length - 1].x, pad.t + ch);
          ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
        }
        ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
        for (const p of pts) ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = `rgba(${r},${g},${b},0.92)`;
        ctx.lineWidth = lineW; ctx.lineJoin = "round";
        ctx.shadowColor = `rgba(${r},${g},${b},0.45)`; ctx.shadowBlur = 5;
        ctx.stroke(); ctx.shadowBlur = 0;
        const last = pts[pts.length - 1];
        ctx.beginPath(); ctx.arc(last.x, last.y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${r},${g},${b},0.96)`;
        ctx.shadowColor = `rgba(${r},${g},${b},0.7)`; ctx.shadowBlur = 8;
        ctx.fill(); ctx.shadowBlur = 0;
        return buf[buf.length - 1];
      };

      drawLine(s.bufIn,  p0[0], p0[1], p0[2], 0.22, 2);
      drawLine(s.bufOut, p4[0], p4[1], p4[2], 0,    1.6);
      drawLine(s.bufSec, p1[0], p1[1], p1[2], 0,    1.4);

      // Legend
      ctx.font = "10px 'JetBrains Mono', monospace"; ctx.textAlign = "left";
      const leg = [
        { r:p0[0], g:p0[1], b:p0[2], label:`IN  ${s.bufIn.length  ? s.bufIn[s.bufIn.length-1].toFixed(1)   : "--"} Mbps` },
        { r:p4[0], g:p4[1], b:p4[2], label:`OUT ${s.bufOut.length ? s.bufOut[s.bufOut.length-1].toFixed(1)  : "--"} Mbps` },
        { r:p1[0], g:p1[1], b:p1[2], label:`SEC ${s.bufSec.length ? s.bufSec[s.bufSec.length-1].toFixed(1)  : "--"} Mbps` },
      ];
      leg.forEach((l, i) => {
        const lx = pad.l + i * 165;
        ctx.fillStyle = `rgba(${l.r},${l.g},${l.b},0.88)`;
        ctx.fillRect(lx, 9, 14, 3);
        ctx.fillText(l.label, lx + 18, 14);
      });

      s.raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(s.raf); ro.disconnect(); };
  }, []);

  return <canvas ref={canvasRef} style={{ width: "100%", height: 210, display: "block" }} />;
}

/* ══════════════════════════════════════════════════════
   NETWORK SECURITY DASHBOARD PAGE
══════════════════════════════════════════════════════ */

type DevEntry = { name: string; ip: string; type: string; status: string; security: string };

const DEVICES: DevEntry[] = [
  { name:"SERVER-01",      ip:"192.168.1.10",  type:"Server",      status:"Online", security:"Secure"   },
  { name:"ROUTER-01",      ip:"192.168.1.1",   type:"Router",      status:"Online", security:"Secure"   },
  { name:"SWITCH-01",      ip:"192.168.1.2",   type:"Switch",      status:"Online", security:"Secure"   },
  { name:"FIREWALL-01",    ip:"192.168.1.254", type:"Firewall",    status:"Online", security:"Active"   },
  { name:"WORKSTATION-01", ip:"192.168.1.20",  type:"Workstation", status:"Online", security:"Secure"   },
  { name:"WORKSTATION-02", ip:"192.168.1.21",  type:"Workstation", status:"Online", security:"Warning"  },
  { name:"LAPTOP-01",      ip:"192.168.1.30",  type:"Laptop",      status:"Online", security:"Secure"   },
  { name:"LAPTOP-02",      ip:"192.168.1.31",  type:"Laptop",      status:"Online", security:"Scanning" },
];

function timeAgo(iso: string): string {
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 12) return "Just now";
  if (d < 60) return `${Math.floor(d)}s ago`;
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  return `${Math.floor(d / 3600)}h ago`;
}

const SEC_COL: Record<string, string> = {
  Secure:   "rgba(0,210,190,1)",
  Active:   "rgba(0,185,255,1)",
  Warning:  "rgba(255,140,40,1)",
  Scanning: "rgba(155,93,229,1)",
};
const SEV_COL: Record<string, string> = {
  CRITICAL:      "rgba(220,50,70,1)",
  HIGH:          "rgba(255,90,40,1)",
  MODERATE:      "rgba(255,160,40,1)",
  LOW:           "rgba(0,185,255,1)",
  INFORMATIONAL: "rgba(0,210,190,1)",
};
const SEV_BG: Record<string, string> = {
  CRITICAL:      "rgba(200,30,50,0.1)",
  HIGH:          "rgba(255,70,30,0.08)",
  MODERATE:      "rgba(255,140,20,0.08)",
  LOW:           "rgba(0,150,210,0.07)",
  INFORMATIONAL: "rgba(0,180,165,0.05)",
};
const STATUS_COL: Record<string, string> = {
  BLOCKED:   "rgba(220,50,70,1)",
  OBSERVED:  "rgba(255,160,40,1)",
  ALLOWED:   "rgba(0,210,190,1)",
  MONITORED: "rgba(155,93,229,1)",
};

function computeThreat(events: NetworkEventRow[]): { level: string; score: number; col: string; pct: number } {
  if (events.length === 0) return { level: "LOW", score: 0, col: "rgba(0,210,190,1)", pct: 5 };
  const critCount = events.filter(e => e.severity === "CRITICAL").length;
  const highCount = events.filter(e => e.severity === "HIGH").length;
  const modCount  = events.filter(e => e.severity === "MODERATE").length;
  const score = Math.min(100, critCount * 25 + highCount * 15 + modCount * 8);
  if (score >= 70) return { level: "CRITICAL", score, col: "rgba(220,50,70,1)",  pct: 92 };
  if (score >= 50) return { level: "HIGH",     score, col: "rgba(255,90,40,1)",  pct: 78 };
  if (score >= 30) return { level: "MODERATE", score, col: "rgba(255,160,40,1)", pct: 55 };
  if (score >= 10) return { level: "GUARDED",  score, col: "rgba(0,185,255,1)",  pct: 28 };
  return { level: "LOW", score, col: "rgba(0,210,190,1)", pct: 12 };
}

/* ── Reusable proposal panel card ── */
function ProposalPanel({
  number, label, icon, accentCol, accentBg, wide, children,
}: {
  number: string;
  label: string;
  icon: string;
  accentCol: string;
  accentBg: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  const borderRgba = accentCol.replace(",1)", ",0.32)");
  const glowRgba   = accentCol.replace(",1)", ",0.14)");
  return (
    <div style={{
      background: "rgba(4,8,30,0.88)",
      backdropFilter: "blur(22px)",
      WebkitBackdropFilter: "blur(22px)",
      border: `1px solid ${borderRgba}`,
      borderLeft: `3px solid ${accentCol}`,
      borderRadius: "0 6px 6px 0",
      padding: wide ? "32px 36px" : "28px 28px",
      position: "relative",
      transition: "box-shadow 0.28s ease, transform 0.28s ease",
      cursor: "default",
    }}
      onMouseEnter={e => {
        const el = e.currentTarget as HTMLDivElement;
        el.style.boxShadow = `0 6px 40px ${glowRgba}, 0 0 0 1px ${borderRgba}`;
        el.style.transform = "translateY(-2px)";
      }}
      onMouseLeave={e => {
        const el = e.currentTarget as HTMLDivElement;
        el.style.boxShadow = "none";
        el.style.transform = "none";
      }}
    >
      {/* Top-right hud corner */}
      <div style={{ position: "absolute", top: 8, right: 8, width: 18, height: 18,
        borderTop: `2px solid ${accentCol.replace(",1)", ",0.45)")}`,
        borderRight: `2px solid ${accentCol.replace(",1)", ",0.45)")}` }} />

      {/* Number badge */}
      <div style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        width: 32, height: 32, borderRadius: "50%",
        background: accentBg, border: `1.5px solid ${accentCol.replace(",1)", ",0.45)")}`,
        fontFamily: "var(--font-display)", fontSize: 16, fontWeight: 700,
        color: accentCol, marginBottom: 16,
        boxShadow: `0 0 12px ${accentCol.replace(",1)", ",0.2)")}`,
      }}>{number}</div>

      {/* Header row */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        <span style={{ fontSize: 26 }}>{icon}</span>
        <p style={{
          fontFamily: "var(--font-display)", fontSize: 17.6, fontWeight: 700,
          color: accentCol, letterSpacing: "0.1em", textTransform: "uppercase",
          textShadow: `0 0 12px ${accentCol.replace(",1)", ",0.4)")}`,
          margin: 0,
        }}>{label}</p>
      </div>

      {/* Divider */}
      <div style={{
        height: 1, marginBottom: 18,
        background: `linear-gradient(90deg, ${accentCol.replace(",1)", ",0.4)")}, transparent)`,
      }} />

      {/* Body text */}
      <p style={{ fontSize: 19.8, lineHeight: 1.82, color: "rgba(200,218,248,0.9)", margin: 0 }}>
        {children}
      </p>
    </div>
  );
}

function NetworkDashboardPage() {
  const [events, setEvents] = useState<NetworkEventRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      let rows: NetworkEventRow[] = []; try { rows = await getRecentNetworkEvents(20); } catch { /* signed out: the event list needs a sign-in */ }
      if (active) { setEvents(rows); setLoading(false); }
    }
    load();
    const id = setInterval(load, 30000);
    return () => { active = false; clearInterval(id); };
  }, []);

  const threat = computeThreat(events);
  const critCount     = events.filter(e => e.severity === "CRITICAL").length;
  const highCount     = events.filter(e => e.severity === "HIGH").length;
  const blockedCount  = events.filter(e => e.status === "BLOCKED").length;
  const totalCount    = events.length;

  // Panel style helpers
  const panel = (extra?: React.CSSProperties): React.CSSProperties => ({
    background: "rgba(4,8,28,0.88)",
    backdropFilter: "blur(22px)",
    WebkitBackdropFilter: "blur(22px)",
    border: "1px solid rgba(140,60,220,0.28)",
    borderRadius: 6,
    padding: "24px 26px",
    position: "relative",
    ...extra,
  });

  return (
    <div className="page-fade" style={{ position: "relative" }}>
      <NetworkSOCCanvas />

      <div style={{ maxWidth: 1680, margin: "0 auto", padding: "60px 24px 100px", position: "relative", zIndex: 10 }}>

        <PageHero title="Network Security Dashboard" sub="Security incidents, network errors and device warnings from your database, with every status marked unverified until a real check passes." />

        <div style={{ marginBottom: 20 }}>
          <UnifiedThreatStatus />
        </div>

        {/* ── ROW 1: System Status + Threat Level ── */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr minmax(260px,320px)", gap: 20, marginBottom: 20, alignItems: "start" }}>

          {/* System Status */}
          <div style={panel()}>
            <div className="hud-tl hud-corner" /><div className="hud-tr hud-corner" />
            <div className="hud-bl hud-corner" /><div className="hud-br hud-corner" />
            <p className="section-label" style={{ marginBottom: 20, fontSize: 16 }}>System Status</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px,1fr))", gap: 14 }}>
              {[
                { label: "Network",            value: "NOT VERIFIED", col: "rgba(255,160,40,1)" },
                { label: "Firewall",           value: "NOT VERIFIED", col: "rgba(255,160,40,1)" },
                { label: "Monitoring",         value: "EVENT LOGGING", col: "rgba(0,210,190,1)" },
                { label: "Demo Devices",       value: String(DEVICES.length), col: "rgba(155,93,229,1)" },
              ].map((item) => (
                <div key={item.label} style={{
                  background: "rgba(0,10,40,0.55)", border: "1px solid rgba(100,50,200,0.2)",
                  borderRadius: 5, padding: "14px 16px",
                  transition: "border-color 0.25s, box-shadow 0.25s",
                }}
                  onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.borderColor = "rgba(0,200,185,0.45)"; (e.currentTarget as HTMLDivElement).style.boxShadow = "0 0 18px rgba(0,180,170,0.12)"; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.borderColor = "rgba(100,50,200,0.2)"; (e.currentTarget as HTMLDivElement).style.boxShadow = "none"; }}
                >
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 14.9, color: "rgba(130,150,200,0.65)", letterSpacing: "0.12em", marginBottom: 8, textTransform: "uppercase" }}>{item.label}</div>
                  <div style={{ fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 700, color: item.col, textShadow: `0 0 12px ${item.col.replace(",1)", ",0.5)")}` }}>
                    {item.label === "Network" || item.label === "Monitoring"
                      ? <><span style={{ fontSize: 14.3, verticalAlign: "middle", marginRight: 6 }}>●</span>{item.value}</>
                      : item.value
                    }
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Threat Level */}
          <div style={panel()}>
            <div className="hud-tl hud-corner" /><div className="hud-tr hud-corner" />
            <p className="section-label" style={{ marginBottom: 18, fontSize: 16 }}>Recorded Event Severity</p>
            <div style={{ position: "relative", height: 22, borderRadius: 3, overflow: "hidden", marginBottom: 10,
              background: "linear-gradient(90deg, #00d0b8 0%, #00aaff 22%, #9b5de5 44%, #ff7043 68%, #e03060 100%)" }}>
              <div style={{ position: "absolute", top: 0, bottom: 0, left: `${threat.pct}%`, width: 3,
                background: "white", boxShadow: "0 0 8px rgba(255,255,255,0.9)", borderRadius: 1 }} />
              <div style={{ position: "absolute", inset: 0, background: "rgba(2,5,18,0.18)" }} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-mono)", fontSize: 14.3, color: "rgba(130,160,200,0.45)", marginBottom: 18, letterSpacing: "0.06em" }}>
              <span>LOW</span><span>GUARDED</span><span>MODERATE</span><span>HIGH</span><span>CRITICAL</span>
            </div>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontFamily: "var(--font-display)", fontSize: 28, fontWeight: 900, color: threat.col,
                textShadow: `0 0 20px ${threat.col.replace(",1)", ",0.55)")}`, letterSpacing: "0.1em", marginBottom: 6 }}>
                {threat.level}
              </div>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: 14.9, color: "rgba(130,160,200,0.55)", letterSpacing: "0.1em" }}>
                EVENT SEVERITY SCORE: {threat.score} / 100
              </div>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: 14.3, color: threat.col.replace(",1)", ",0.45)"), marginTop: 6, letterSpacing: "0.08em" }}>
                {events.filter(e => e.severity === "HIGH" || e.severity === "CRITICAL").length} HIGH-SEVERITY RECORDS
              </div>
              <p style={{ fontSize: 14.3, color: "rgba(150,175,210,0.75)", marginTop: 12, lineHeight: 1.6, textAlign: "center" }}>
                Recorded severity includes network errors; it does not establish a verified attack.
              </p>
            </div>
          </div>
        </div>

        {/* ── ROW 2: Devices + Events ── */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr minmax(280px,420px)", gap: 20, marginBottom: 20, alignItems: "start" }}>

          {/* Network Devices */}
          <div style={panel()}>
            <div className="hud-tl hud-corner" /><div className="hud-bl hud-corner" />
            <p className="section-label" style={{ marginBottom: 18, fontSize: 16 }}>Sample network devices ({DEVICES.length}, predefined)</p>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: "var(--font-mono)", fontSize: 17.1 }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid rgba(100,50,200,0.22)" }}>
                    {["Demo Device","Sample IP","Type","Sample Status","Sample Security"].map(h => (
                      <th key={h} style={{ textAlign: "left", padding: "6px 12px 10px", color: "rgba(0,200,185,0.55)", fontWeight: 400, letterSpacing: "0.1em", fontSize: 14.9, textTransform: "uppercase", whiteSpace: "nowrap" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {DEVICES.map((d, i) => (
                    <tr key={d.name}
                      style={{ borderBottom: "1px solid rgba(80,40,160,0.12)", cursor: "default",
                        background: i % 2 === 0 ? "rgba(0,5,20,0.25)" : "transparent",
                        transition: "background 0.2s" }}
                      onMouseEnter={e => (e.currentTarget as HTMLTableRowElement).style.background = "rgba(0,150,170,0.08)"}
                      onMouseLeave={e => (e.currentTarget as HTMLTableRowElement).style.background = i % 2 === 0 ? "rgba(0,5,20,0.25)" : "transparent"}
                    >
                      <td style={{ padding: "10px 12px", color: "rgba(200,220,255,0.88)", fontWeight: 500, whiteSpace: "nowrap" }}>{d.name}</td>
                      <td style={{ padding: "10px 12px", color: "rgba(130,160,220,0.55)", whiteSpace: "nowrap" }}>{d.ip}</td>
                      <td style={{ padding: "10px 12px", color: "rgba(130,160,220,0.65)", whiteSpace: "nowrap" }}>{d.type}</td>
                      <td style={{ padding: "10px 12px", whiteSpace: "nowrap" }}>
                        <span style={{ color: "rgba(0,210,190,0.9)", fontSize: 14.3, marginRight: 5 }}>●</span>
                        <span style={{ color: "rgba(0,210,190,0.75)" }}>{d.status}</span>
                      </td>
                      <td style={{ padding: "10px 12px", whiteSpace: "nowrap" }}>
                        <span style={{ color: SEC_COL[d.security] ?? "rgba(200,220,255,0.7)", fontWeight: 600 }}>
                          <span style={{ fontSize: 14.3, marginRight: 5 }}>◆</span>{d.security}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Network Events */}
          <div style={panel()}>
            <div className="hud-tr hud-corner" /><div className="hud-br hud-corner" />
            <p className="section-label" style={{ marginBottom: 18, fontSize: 16 }}>Network Events</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 360, overflowY: "auto" }}>
              {loading && (
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 16, color: "rgba(130,160,200,0.5)", textAlign: "center", padding: "32px 0", letterSpacing: "0.1em" }}>
                  LOADING...
                </div>
              )}
              {!loading && events.length === 0 && (
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 16, color: "rgba(130,160,200,0.5)", textAlign: "center", padding: "32px 0", letterSpacing: "0.1em" }}>
                  NO NETWORK EVENTS RECORDED
                </div>
              )}
              {!loading && events.map(evt => {
                const col = SEV_COL[evt.severity] ?? SEV_COL["LOW"]!;
                const bg  = SEV_BG[evt.severity]  ?? SEV_BG["LOW"]!;
                const stCol = STATUS_COL[evt.status] ?? "rgba(130,160,200,0.6)";
                return (
                  <div key={evt.id} style={{
                    background: bg,
                    border: `1px solid ${col.replace(",1)", ",0.22)")}`,
                    borderLeft: `3px solid ${col}`,
                    borderRadius: "0 4px 4px 0",
                    padding: "9px 12px",
                    cursor: "default",
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                      <span style={{ fontFamily: "var(--font-mono)", fontSize: 14.9, fontWeight: 600, color: col }}>
                        {evt.event_type.replace(/_/g, " ")}
                      </span>
                      <span style={{ fontFamily: "var(--font-mono)", fontSize: 14.3, color: "rgba(130,160,200,0.45)", letterSpacing: "0.06em", whiteSpace: "nowrap", marginLeft: 8 }}>
                        {timeAgo(evt.created_at)}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                      <span style={{ fontFamily: "var(--font-mono)", fontSize: 14.3, color: stCol, letterSpacing: "0.08em", fontWeight: 600 }}>
                        {evt.status}
                      </span>
                      {evt.destination && (
                        <span style={{ fontFamily: "var(--font-mono)", fontSize: 14.3, color: "rgba(130,150,200,0.55)", letterSpacing: "0.06em" }}>
                          → {evt.destination.slice(0, 40)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* ── ROW 3: Event Summary ── */}
        <div style={{ marginBottom: 20 }}>
          <div style={panel()}>
            <div className="hud-tl hud-corner" /><div className="hud-tr hud-corner" />
            <p className="section-label" style={{ marginBottom: 20, fontSize: 16 }}>Event Summary &mdash; Recent Recorded Events</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px,1fr))", gap: 14 }}>
              {[
                { label: "Critical Events",  value: critCount,    col: "rgba(220,50,70,1)",   bg: "rgba(200,30,50,0.1)"   },
                { label: "High Severity",    value: highCount,    col: "rgba(255,90,40,1)",   bg: "rgba(255,70,30,0.08)"  },
                { label: "Blocked",          value: blockedCount, col: "rgba(155,93,229,1)",  bg: "rgba(120,50,200,0.1)"  },
                { label: "Total Recorded",   value: totalCount,   col: "rgba(0,185,255,1)",   bg: "rgba(0,150,210,0.07)"  },
              ].map((item) => (
                <div key={item.label} style={{
                  background: item.bg, border: `1px solid ${item.col.replace(",1)", ",0.25)")}`,
                  borderRadius: 5, padding: "18px 20px", textAlign: "center",
                  transition: "box-shadow 0.25s, transform 0.25s", cursor: "default",
                }}
                  onMouseEnter={e => { const el = e.currentTarget as HTMLDivElement; el.style.boxShadow = `0 0 22px ${item.col.replace(",1)", ",0.2)")}`; el.style.transform = "translateY(-2px)"; }}
                  onMouseLeave={e => { const el = e.currentTarget as HTMLDivElement; el.style.boxShadow = "none"; el.style.transform = "none"; }}
                >
                  <div style={{ fontFamily: "var(--font-display)", fontSize: 38, fontWeight: 900,
                    color: item.col, textShadow: `0 0 16px ${item.col.replace(",1)", ",0.55)")}`,
                    lineHeight: 1, marginBottom: 8 }}>{item.value}</div>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: 14.9, color: item.col.replace(",1)", ",0.6)"),
                    letterSpacing: "0.1em", textTransform: "uppercase" }}>{item.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ── ROW 4: Network Activity Chart ── */}
        <div style={panel({ padding: "24px 26px 16px" })}>
          <div className="hud-tl hud-corner" /><div className="hud-tr hud-corner" />
          <div className="hud-bl hud-corner" /><div className="hud-br hud-corner" />
          <p className="section-label" style={{ marginBottom: 8, fontSize: 16 }}>
            // NETWORK TRAFFIC VISUALIZATION
          </p>
          <NetworkActivityChart />
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 14.3, color: "rgba(130,150,200,0.35)", letterSpacing: "0.1em" }}>
              VISUALIZATION ONLY — DOES NOT REPRESENT REAL TRAFFIC
            </span>
          </div>
        </div>

        {/* ── PROJECT PROPOSAL ── */}
        <div style={{ marginTop: 52 }}>
          <div className="cyber-divider" style={{ marginBottom: 44 }} />
          <p className="section-label" style={{ marginBottom: 10 }}>Documentation</p>
          <h2 className="section-title" style={{ marginBottom: 44, fontSize: "clamp(24px,3.5vw,38px)" }}>
            PROJECT PROPOSAL
          </h2>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 20 }}>

            {/* 1 — Website Concept */}
            <ProposalPanel
              number="01"
              label="WEBSITE CONCEPT"
              icon="🌐"
              accentCol="rgba(0,210,195,1)"
              accentBg="rgba(0,180,165,0.08)"
            >
              My website will be a Network Security Monitoring and Threat Awareness website. The purpose is to demonstrate how network activity can be monitored and how potential cybersecurity threats can be identified. The website uses an interactive dashboard to display devices, network activity, security alerts, and simulated threats.
            </ProposalPanel>

            {/* 2 — Target Users */}
            <ProposalPanel
              number="02"
              label="TARGET USERS"
              icon="👥"
              accentCol="rgba(155,93,229,1)"
              accentBg="rgba(120,60,200,0.08)"
            >
              The target users are students, beginning IT professionals, and people interested in learning about networking and cybersecurity. The website is designed to make network security information easier to understand.
            </ProposalPanel>

            {/* 3 — Functional Requirements */}
            <ProposalPanel
              number="03"
              label="FUNCTIONAL REQUIREMENTS"
              icon="⚙️"
              accentCol="rgba(0,185,255,1)"
              accentBg="rgba(0,150,220,0.08)"
            >
              The website will display simulated network devices, system status, network activity, security alerts, threat levels, and cybersecurity events. Users can interact with the dashboard and run educational threat simulations.
            </ProposalPanel>

            {/* 4 — Security Requirements */}
            <ProposalPanel
              number="04"
              label="SECURITY REQUIREMENTS"
              icon="🔒"
              accentCol="rgba(0,210,195,1)"
              accentBg="rgba(0,180,165,0.08)"
            >
              The website will not collect sensitive personal information. Network information, devices, security events, and other information displayed by the dashboard are simulated. No real network scanning or attacks are performed.
            </ProposalPanel>

            {/* 5 — Potential Threats */}
            <ProposalPanel
              number="05"
              label="POTENTIAL THREATS"
              icon="⚠️"
              accentCol="rgba(255,130,50,1)"
              accentBg="rgba(220,100,30,0.08)"
            >
              The website demonstrates potential threats including unauthorized login attempts, brute-force attempts, port scanning, suspicious network traffic, malware, phishing, and unauthorized devices.
            </ProposalPanel>

            {/* 6 — Research Question */}
            <ProposalPanel
              number="06"
              label="RESEARCH QUESTION"
              icon="🔍"
              accentCol="rgba(220,70,110,1)"
              accentBg="rgba(200,40,90,0.08)"
            >
              How can network monitoring help identify and prevent common cybersecurity threats?
            </ProposalPanel>

            {/* 7 — Project Objectives — full width */}
            <div style={{ gridColumn: "1 / -1" }}>
              <ProposalPanel
                number="07"
                label="PROJECT OBJECTIVES"
                icon="🎯"
                accentCol="rgba(155,93,229,1)"
                accentBg="rgba(120,60,200,0.08)"
                wide
              >
                The objective is to create an interactive website that demonstrates basic network monitoring and cybersecurity concepts. The project will show how administrators can monitor devices, recognize suspicious activity, identify potential threats, and understand the importance of protecting network infrastructure.
              </ProposalPanel>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════
   SECURITY OPERATIONS MODULES (same-origin pages shown inside the app)
══════════════════════════════════════════════════════ */
function ModulePage({ title, src }: { title: string; src: string }) {
  return (
    <section aria-label={title} style={{ width: "100%", maxWidth: 1680, margin: "0 auto", padding: "0 12px" }}>
      <iframe
        title={title}
        src={src}
        style={{ width: "100%", height: "calc(100vh - 84px)", minHeight: 620, border: 0, borderRadius: 10, background: "#070e1e" }}
      />
    </section>
  );
}

/* ══════════════════════════════════════════════════════
   ROOT APP
══════════════════════════════════════════════════════ */
export default function App() {
  const [page, setPageRaw]      = useState<Page>("home");
  const setPage = (p: Page) => setPageRaw(p === "network" ? "platform" : p); // the old Security Dashboard now lives in the Live Console
  const [siteTheme, setSiteTheme] = useState<string>(getSavedTheme);
  const [authProfile, setAuthProfile] = useState<Profile | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);

  useEffect(() => {
    const saved = getSavedTheme();
    if (saved !== "aurora") { applyThemeVars(saved, false); setSiteTheme(saved); }
    setupNetworkMonitor();
  }, []);

  const go = (id: string) => setPage(id as Page);

  const handleThemeChange = (id: string) => {
    applyThemeVars(id);
    setSiteTheme(id);
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <Motion page={page} />
      <HudFrame page={page} theme={siteTheme} onTheme={handleThemeChange} />
      <StarfieldBase />
      <div className="aurora-overlay" />
      <NavBar
        page={page} setPage={setPage}
        activeTheme={siteTheme} onThemeChange={handleThemeChange}
        onProfileChange={setAuthProfile}
        profile={authProfile}
        onAdminOpen={() => {
          // the header button opens the real Admin tab in Network Operations (the old bare overlay duplicated it)
          setPage("database");
          [150, 600, 1200].forEach(ms => window.setTimeout(() => window.dispatchEvent(new CustomEvent("nexus-noc", { detail: { cmd: { kind: "tab", tab: "admin" }, reply: () => {} } })), ms));
        }}
      />
      <div className="page-content" key={page} style={{ flex: 1 }}>
        {page === "home"     && <Landing go={go} avatar={<img src={`${import.meta.env.BASE_URL}avatars/founder.jpg`} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 20%", display: "block" }} />} ops={authProfile?.role === "admin"} />}
        {page === "home"     && <CompanySections go={go} />}
        {page === "platform" && <ConsolePage go={go} />}
        {page === "monitor"  && <MonitorHome go={go} ops={authProfile?.role === "admin"} />}
        {page === "about"    && <AboutPage />}
        {page === "tech"     && <TechPage go={go} />}
        {page === "cyber"    && <CyberPage go={go} />}
        {page === "network"  && <NetworkDashboardPage />}
        {page === "database" && (authProfile?.role === "admin" ? <NocCenter /> : <OpsLocked go={go} />)}
        {page === "threat"       && <ThreatModelPage go={go} />}
        {page === "architecture" && <ArchitecturePage go={go} />}
        {page === "botnet"       && <BotnetPage go={go} />}
        {page === "ddos"         && <DdosPage go={go} />}
        {page === "models"       && <ModelsPage go={go} />}
        {page === "paper"        && <PaperPage go={go} />}
        {page === "film"         && <FilmPage />}
        {page === "xss"          && <XssPage go={go} />}
        {page === "avatar"       && <DigitalPersonPage ask={(q: string) => askAssistant(q, page)} />}
      </div>
      <PageLab page={page === "database" ? "" : page} />
      <Footer go={go} ops={authProfile?.role === "admin"} />
      <NexusAI page={page} setPage={setPage} activeTheme={siteTheme} onThemeChange={handleThemeChange} />
      <MusicPlayer />
      <NexusSecurity activeTheme={siteTheme} />
      <SiteControlHost setPage={setPage} onThemeChange={handleThemeChange} />
      {adminOpen && authProfile?.role === "admin" && (
        <AdminPanel profile={authProfile} onClose={() => setAdminOpen(false)} />
      )}
    </div>
  );
}

/* Previous profile-style home layout, kept for reference. */
export { HomePage };
