import { useEffect, useRef, useState } from "react";
import { PACK_BY_ID, PACK_THEMES } from "./themePacks";

/* Site-wide HUD overlay: corner brackets, live readouts, ambient FX per theme, reticle cursor,
   click pings, hotkeys. Everything shown is real (clock, online state, viewport, page, theme). */
const LABEL: Record<string, string> = {
  home: "COMMAND DECK", monitor: "NETWORK MONITOR", platform: "LIVE CONSOLE", about: "ABOUT", tech: "TECHNOLOGY", cyber: "CYBER OPS",
  network: "NETWORK OPS", database: "DATA VAULT", threat: "THREAT MODEL", architecture: "ARCHITECTURE",
  botnet: "BOTNET DETECTION", ddos: "DOS / DDOS", xss: "XSS DEFENSE", avatar: "DIGITAL PERSON", models: "MODEL COMPARISON",
};

function Ambient({ fx }: { fx: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = cv.getContext("2d"); if (!ctx) return;
    let w = 0, h = 0, raf = 0;
    const size = () => { w = cv.width = window.innerWidth; h = cv.height = window.innerHeight; };
    size(); window.addEventListener("resize", size);
    const css = getComputedStyle(document.documentElement);
    const col = (v: string) => css.getPropertyValue(v).trim() || "#0ff";
    const N = fx === "warp" ? 90 : fx === "rain" ? 70 : fx === "hex" ? 18 : 55;
    const P = Array.from({ length: N }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), s: 0.4 + Math.random() }));
    let t0 = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - t0) / 1000); t0 = now;
      ctx.clearRect(0, 0, w, h);
      const c1 = col("--primary"), c2 = col("--accent-purple"), c3 = col("--accent-red");
      for (const p of P) {
        if (fx === "rain") {
          p.y += dt * (0.5 + p.z); if (p.y > 1.1) { p.y = -0.1; p.x = Math.random(); }
          ctx.strokeStyle = p.s > 0.9 ? c1 : c2; ctx.globalAlpha = 0.10 + p.z * 0.2; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(p.x * w, p.y * h); ctx.lineTo(p.x * w - 2, p.y * h + 14 + p.z * 24); ctx.stroke();
        } else if (fx === "warp") {
          p.z += dt * 0.55; if (p.z > 1) { p.z = 0.02; p.x = Math.random(); p.y = Math.random(); }
          const cx = w / 2, cy = h / 2, dx = (p.x - 0.5) * w * 1.6, dy = (p.y - 0.5) * h * 1.6;
          const k = p.z * p.z, k2 = Math.min(1, (p.z + 0.07)) ** 2;
          ctx.strokeStyle = p.s > 1 ? c2 : c1; ctx.globalAlpha = 0.05 + p.z * 0.35; ctx.lineWidth = 0.6 + p.z * 1.4;
          ctx.beginPath(); ctx.moveTo(cx + dx * k, cy + dy * k); ctx.lineTo(cx + dx * k2, cy + dy * k2); ctx.stroke();
        } else if (fx === "sand") {
          p.x += dt * (0.05 + p.z * 0.14); p.y += Math.sin(now / 1500 + p.s * 9) * dt * 0.01; if (p.x > 1.05) { p.x = -0.05; p.y = Math.random(); }
          ctx.fillStyle = p.s > 1 ? c2 : c1; ctx.globalAlpha = 0.10 + p.z * 0.22;
          ctx.fillRect(p.x * w, p.y * h, 1 + p.z * 2.4, 1 + p.z);
        } else if (fx === "embers") {
          p.y -= dt * (0.04 + p.z * 0.09); p.x += Math.sin(now / 900 + p.s * 7) * dt * 0.02; if (p.y < -0.05) { p.y = 1.05; p.x = Math.random(); }
          ctx.fillStyle = p.s > 1.1 ? c3 : c1; ctx.globalAlpha = 0.12 + p.z * 0.4;
          ctx.beginPath(); ctx.arc(p.x * w, p.y * h, 0.8 + p.z * 1.8, 0, 7); ctx.fill();
        } else if (fx === "hex") {
          p.y -= dt * 0.015 * p.s; p.x += dt * 0.004; if (p.y < -0.1) { p.y = 1.1; p.x = Math.random(); }
          const r = 10 + p.z * 22; ctx.strokeStyle = p.s > 1 ? c2 : c1; ctx.globalAlpha = 0.07 + p.z * 0.12; ctx.lineWidth = 1;
          ctx.beginPath(); for (let i = 0; i < 6; i++) { const an = Math.PI / 3 * i + p.s; const px = p.x * w + Math.cos(an) * r, py = p.y * h + Math.sin(an) * r; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); ctx.stroke();
        } else if (fx === "search") {
          p.y += dt * (0.35 + p.z * 0.5); if (p.y > 1.1) { p.y = -0.1; p.x = Math.random(); }
          ctx.strokeStyle = "#9fb4cc"; ctx.globalAlpha = 0.06 + p.z * 0.12; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(p.x * w, p.y * h); ctx.lineTo(p.x * w - 1, p.y * h + 10 + p.z * 16); ctx.stroke();
        }
      }
      if (fx === "search") { // slow searchlight sweep
        const sx = (0.5 + 0.38 * Math.sin(now / 5200)) * w; const g = ctx.createRadialGradient(sx, h * 0.15, 0, sx, h * 0.15, h * 0.7);
        g.addColorStop(0, "rgba(255,212,0,0.10)"); g.addColorStop(1, "rgba(255,212,0,0)"); ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }
      ctx.globalAlpha = 1; /* static: drawn once per size change, no animation loop */
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", size); };
  }, [fx]);
  return <canvas ref={ref} className="hf-ambient" aria-hidden="true" />;
}

export default function HudFrame({ page, theme, onTheme }: { page: string; theme: string; onTheme: (id: string) => void }) {
  const [now, setNow] = useState(() => new Date());
  const [online, setOnline] = useState(() => navigator.onLine);
  const [on, setOn] = useState(() => { try { return localStorage.getItem("nx-hud") !== "off"; } catch { return true; } });
  const [dock, setDock] = useState(false);
  const [vp, setVp] = useState(() => `${window.innerWidth}×${window.innerHeight}`);
  const ret = useRef<HTMLDivElement>(null);
  const pack = PACK_BY_ID[theme];
  const fx = pack?.fx ?? "none";

  useEffect(() => { const i = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(i); }, []);
  useEffect(() => {
    const u = () => setOnline(navigator.onLine), r = () => setVp(`${window.innerWidth}×${window.innerHeight}`);
    window.addEventListener("online", u); window.addEventListener("offline", u); window.addEventListener("resize", r);
    return () => { window.removeEventListener("online", u); window.removeEventListener("offline", u); window.removeEventListener("resize", r); };
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => { document.documentElement.dataset.page = page; }, [page]);
  useEffect(() => { document.documentElement.dataset.hud = on ? "on" : "off"; try { localStorage.setItem("nx-hud", on ? "on" : "off"); } catch { /* ignore */ } }, [on]);

  // reticle follows the pointer, clicks emit a ping; hotkeys: Alt+H toggle HUD, Alt+T next theme pack
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const mv = (e: MouseEvent) => { const el = ret.current; if (el) el.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
      const t = e.target as Element | null; el?.classList.toggle("hot", !!t?.closest?.("button,a,[role=button],.hp-card,input,select")); };
    const ck = (e: MouseEvent) => { const p = document.createElement("div"); p.className = "hf-ping"; p.style.left = e.clientX + "px"; p.style.top = e.clientY + "px"; document.body.appendChild(p); setTimeout(() => p.remove(), 700); };
    const kd = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      if (e.key.toLowerCase() === "h") setOn((v) => !v);
      if (e.key.toLowerCase() === "t") { const ids = PACK_THEMES.map((t) => t.id); onTheme(ids[(ids.indexOf(theme) + 1) % ids.length]!); }
    };
    window.addEventListener("mousemove", mv); window.addEventListener("click", ck); window.addEventListener("keydown", kd);
    return () => { window.removeEventListener("mousemove", mv); window.removeEventListener("click", ck); window.removeEventListener("keydown", kd); };
  }, [theme, onTheme]);

  const t = now.toLocaleTimeString([], { hour12: false });
  const conn = (navigator as unknown as { connection?: { effectiveType?: string; downlink?: number } }).connection;
  const tick = [`SECTOR ${LABEL[page] ?? page.toUpperCase()}`, `LINK ${online ? "ONLINE" : "OFFLINE"}`, `VIEWPORT ${vp}`,
    conn?.effectiveType ? `NET ${conn.effectiveType.toUpperCase()}${conn.downlink ? " · " + conn.downlink + " Mbps est." : ""}` : "NET n/a",
    `THEME ${pack?.name ?? theme.toUpperCase()}`, `SCALE ${window.devicePixelRatio}x`, "ALT+H HUD  ·  ALT+T NEXT THEME"].join("   ◆   ");

  return (
    <>
      {on && fx !== "none" && <Ambient key={fx} fx={fx} />}
      {on && (
        <div className="hf-root" aria-hidden="true">
          <i className="hf-c tl" /><i className="hf-c tr" /><i className="hf-c bl" /><i className="hf-c br" />
          <div className="hf-scan" />
          <div className="hf-top"><b>{pack?.tag ?? "NEXUS LINK"}</b><span>{LABEL[page] ?? page}</span><em className={online ? "ok" : "bad"}>{online ? "● ONLINE" : "● OFFLINE"}</em><span>{t}</span></div>
          <div className="hf-bot"><div className="hf-tick"><span>{tick}   ◆   {tick}</span></div></div>
          <div className="hf-side l"><span /><span /><span /><span /><span /></div>
          <div className="hf-side r"><span /><span /><span /><span /><span /></div>
        </div>
      )}
      <div className="hf-dock">
        <button className="hf-dockbtn" onClick={() => setDock((d) => !d)} title="Theme packs · Alt+T cycles" aria-label="Theme packs">◈</button>
        {dock && (
          <div className="hf-dockmenu">
            {PACK_THEMES.map((p) => (
              <button key={p.id} className={p.id === theme ? "on" : ""} onClick={() => onTheme(p.id)}>
                <i style={{ background: p.swatches[0], boxShadow: `0 0 8px ${p.swatches[0]}` }} /><i style={{ background: p.swatches[1] }} />{p.name}
              </button>
            ))}
            <button onClick={() => setOn((v) => !v)}>{on ? "HUD OFF" : "HUD ON"}</button>
          </div>
        )}
      </div>
      <div className="hf-ret" ref={ret} aria-hidden="true"><i /></div>
    </>
  );
}
