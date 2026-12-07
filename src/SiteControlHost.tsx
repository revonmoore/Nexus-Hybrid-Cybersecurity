import { useEffect, useRef, useState } from "react";
import { asset } from "./base";
import { CATALOG, filterProducts, type PageId, type SiteAction } from "./siteCommands";

/* Applies website-control actions sent by the chatbot or the digital person.
   Everything here changes only this web page: colours, text size, a music tone generator,
   a video overlay and a sample product list. */

export const CONTROL_EVENT = "nexus-control";
export function sendSiteAction(a: SiteAction) {
  window.dispatchEvent(new CustomEvent<SiteAction>(CONTROL_EVENT, { detail: a }));
}

const FILM_URL = asset("/media/security-operations-film.mp4");
const CAPTIONS_URL = asset("/media/security-operations-film.vtt");

const SECURITY_PATTERN =
  "url(\"data:image/svg+xml;utf8," +
  encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160' viewBox='0 0 160 160'>" +
    "<rect width='160' height='160' fill='#06122a'/>" +
    "<g fill='none' stroke='#1d6fb8' stroke-opacity='.45' stroke-width='1.5'>" +
    "<path d='M80 24 L116 38 V74 C116 98 100 114 80 124 C60 114 44 98 44 74 V38 Z'/>" +
    "<path d='M0 150 H40 L52 138 H108 L120 150 H160'/><path d='M0 10 H30 L42 22'/><path d='M160 10 H130 L118 22'/></g>" +
    "<g fill='#27d3c3' fill-opacity='.55'><circle cx='80' cy='74' r='5'/><circle cx='44' cy='38' r='2.5'/><circle cx='116' cy='38' r='2.5'/><circle cx='52' cy='138' r='2.5'/><circle cx='108' cy='138' r='2.5'/></g>" +
    "<path d='M72 74 H88 M80 66 V82' stroke='#27d3c3' stroke-opacity='.7' stroke-width='2'/></svg>"
  ) + "\") center / 160px 160px repeat";

const MUSIC_STYLES = [
  { name: "Calm", notes: [110, 164.81, 220, 261.63], wave: "sine" as OscillatorType },
  { name: "Focus", notes: [98, 146.83, 196, 246.94], wave: "triangle" as OscillatorType },
  { name: "Ambient", notes: [73.42, 110, 146.83, 220], wave: "sine" as OscillatorType },
];

function useMusic() {
  const ctxRef = useRef<AudioContext | null>(null);
  const nodesRef = useRef<{ osc: OscillatorNode[]; gain: GainNode; lfo: OscillatorNode } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [styleIdx, setStyleIdx] = useState(0);

  const stop = () => {
    const n = nodesRef.current;
    const ctx = ctxRef.current;
    if (n && ctx) {
      n.gain.gain.cancelScheduledValues(ctx.currentTime);
      n.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      const stopAt = ctx.currentTime + 0.8;
      n.osc.forEach(o => { try { o.stop(stopAt); } catch { /* already stopped */ } });
      try { n.lfo.stop(stopAt); } catch { /* already stopped */ }
    }
    nodesRef.current = null;
    setPlaying(false);
  };

  const start = (idx: number) => {
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return false;
      if (!ctxRef.current) ctxRef.current = new AC();
      const ctx = ctxRef.current;
      void ctx.resume();
      if (nodesRef.current) stop();
      const st = MUSIC_STYLES[idx % MUSIC_STYLES.length];
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(ctx.destination);
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.18;
      lfoGain.gain.value = 0.02;
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      const osc = st.notes.map((f, i) => {
        const o = ctx.createOscillator();
        o.type = st.wave;
        o.frequency.value = f;
        o.detune.value = (i % 2 ? 1 : -1) * 4;
        o.connect(gain);
        o.start();
        return o;
      });
      lfo.start();
      gain.gain.setTargetAtTime(0.055, ctx.currentTime, 0.6);
      nodesRef.current = { osc, gain, lfo };
      setStyleIdx(idx % MUSIC_STYLES.length);
      setPlaying(true);
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => () => { stop(); try { void ctxRef.current?.close(); } catch { /* ignore */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { playing, styleIdx, start, stop };
}

const overlayBase: React.CSSProperties = {
  position: "fixed", inset: 0, zIndex: 9000, background: "rgba(3,8,20,0.82)", display: "flex",
  alignItems: "center", justifyContent: "center", padding: 16,
};
const cardBase: React.CSSProperties = {
  background: "#0b1730", border: "1px solid rgba(80,160,255,0.35)", borderRadius: 12, color: "#eaf2ff",
  boxShadow: "0 20px 60px rgba(0,0,0,.6)", maxHeight: "90vh", overflow: "auto", width: "min(860px, 100%)",
};
const closeBtn: React.CSSProperties = {
  background: "transparent", border: "1px solid rgba(255,255,255,.3)", color: "#eaf2ff", borderRadius: 6,
  padding: "4px 10px", cursor: "pointer", fontSize: 17.1,
};

export default function SiteControlHost({ setPage, onThemeChange }: {
  setPage: (p: PageId) => void;
  onThemeChange: (id: string) => void;
}) {
  const music = useMusic();
  const [videoOpen, setVideoOpen] = useState(false);
  const [videoMissing, setVideoMissing] = useState(false);
  const [products, setProducts] = useState<{ query: string; maxPrice: number | null } | null>(null);
  const zoomRef = useRef(1);
  const musicRef = useRef(music);
  musicRef.current = music;

  // style rules that let a chosen background show through the animated one
  useEffect(() => {
    const st = document.createElement("style");
    st.setAttribute("data-nexus-control", "1");
    st.textContent =
      "html.nx-custom-bg, html.nx-custom-bg body{background:var(--nx-bg) !important}" +
      "html.nx-custom-bg .aurora-overlay{display:none !important}" +
      "html.nx-custom-bg canvas[style*='position: fixed']{display:none !important}";
    document.head.appendChild(st);
    return () => { st.remove(); };
  }, []);

  useEffect(() => {
    const reset = () => {
      const root = document.documentElement;
      root.classList.remove("nx-custom-bg");
      root.style.removeProperty("--nx-bg");
      zoomRef.current = 1;
      (document.body.style as CSSStyleDeclaration & { zoom: string }).zoom = "";
      onThemeChange("aurora");
      musicRef.current.stop();
      setVideoOpen(false);
      setProducts(null);
    };
    const handler = (e: Event) => {
      const a = (e as CustomEvent<SiteAction>).detail;
      const root = document.documentElement;
      switch (a.type) {
        case "background-color":
          root.style.setProperty("--nx-bg", a.color); root.classList.add("nx-custom-bg"); break;
        case "background-image":
          root.style.setProperty("--nx-bg", SECURITY_PATTERN); root.classList.add("nx-custom-bg"); break;
        case "text-size": {
          const next = Math.min(1.5, Math.max(0.8, +(zoomRef.current + (a.direction === "up" ? 0.1 : -0.1)).toFixed(2)));
          zoomRef.current = next;
          (document.body.style as CSSStyleDeclaration & { zoom: string }).zoom = String(next);
          break;
        }
        case "theme": root.classList.remove("nx-custom-bg"); onThemeChange(a.id); break;
        case "music": {
          const m = musicRef.current;
          if (a.op === "pause") m.stop();
          else if (a.op === "change") m.start(m.styleIdx + 1);
          else m.start(m.styleIdx);
          break;
        }
        case "mic":
          if (a.target === "player") {
            if (a.op === "on") window.dispatchEvent(new CustomEvent("nexus-music-open", { detail: { op: "open" } }));
            window.dispatchEvent(new CustomEvent("nexus-music-mic", { detail: { op: a.op } }));
          } else window.dispatchEvent(new CustomEvent("nexus-chat-mic", { detail: { op: a.op } }));
          break;
        case "music-ctl":
          if (a.op === "pause" || a.op === "stop") musicRef.current.stop();   // also quiets the older tone generator
          window.dispatchEvent(new CustomEvent("nexus-music-ctl", { detail: { op: a.op } }));
          break;
        case "music-player":
          if (a.op === "close") musicRef.current.stop();      // also quiets the older tone generator
          window.dispatchEvent(new CustomEvent("nexus-music-open", { detail: { op: a.op } }));
          break;
        case "music-search":
          musicRef.current.stop();   // the tone generator and the YouTube player should not play at the same time
          window.dispatchEvent(new CustomEvent("nexus-music-search", { detail: { q: a.query } }));
          break;
        case "video":
          if (a.op === "play") { setVideoMissing(false); setVideoOpen(true); } else setVideoOpen(false);
          break;
        case "products": setProducts({ query: a.query, maxPrice: a.maxPrice }); break;
        case "navigate": setPage(a.page); window.scrollTo({ top: 0, behavior: "smooth" }); break;
        case "reset": reset(); break;
      }
    };
    window.addEventListener(CONTROL_EVENT, handler);
    return () => window.removeEventListener(CONTROL_EVENT, handler);
  }, [setPage, onThemeChange]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setVideoOpen(false); setProducts(null); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const shown = products ? filterProducts(products.query, products.maxPrice) : [];

  return (
    <>
      {music.playing && (
        <div role="status" style={{ position: "fixed", left: 16, bottom: 16, zIndex: 8000, display: "flex", gap: 10, alignItems: "center",
          background: "rgba(8,18,40,.92)", border: "1px solid rgba(80,160,255,.4)", borderRadius: 999, padding: "6px 8px 6px 14px", color: "#eaf2ff", fontSize: 17.1 }}>
          <span aria-hidden="true">♪</span> {MUSIC_STYLES[music.styleIdx].name} music
          <button style={closeBtn} onClick={() => music.stop()} aria-label="Pause music">Pause</button>
        </div>
      )}

      {videoOpen && (
        <div style={overlayBase} role="dialog" aria-modal="true" aria-label="Video player" onClick={() => setVideoOpen(false)}>
          <div style={{ ...cardBase, padding: 14 }} onClick={e => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <strong>Security operations film</strong>
              <button style={closeBtn} onClick={() => setVideoOpen(false)}>Close</button>
            </div>
            {videoMissing ? (
              <p style={{ margin: 0, padding: 20 }}>The film file has not been added to this site yet.</p>
            ) : (
              <video src={FILM_URL} controls autoPlay playsInline style={{ width: "100%", borderRadius: 8, background: "#000" }}
                onError={() => setVideoMissing(true)}>
                <track kind="captions" src={CAPTIONS_URL} srcLang="en" label="English" />
              </video>
            )}
          </div>
        </div>
      )}

      {products && (
        <div style={overlayBase} role="dialog" aria-modal="true" aria-label="Sample products" onClick={() => setProducts(null)}>
          <div style={{ ...cardBase, padding: 18 }} onClick={e => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <strong>Sample security shop</strong>
              <button style={closeBtn} onClick={() => setProducts(null)}>Close</button>
            </div>
            <p style={{ margin: "0 0 12px", fontSize: 17.1, opacity: 0.8 }}>
              Demonstration catalog with made-up products and prices. Nothing here can be bought and no payment details are collected.
            </p>
            {shown.length === 0 ? (
              <p>No sample products match{products.maxPrice !== null ? ` under $${products.maxPrice.toLocaleString("en-US")}` : ""}. Catalog size: {CATALOG.length}.</p>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 17.6 }}>
                <thead><tr style={{ textAlign: "left", borderBottom: "1px solid rgba(255,255,255,.2)" }}><th style={{ padding: 6 }}>Product</th><th style={{ padding: 6 }}>Type</th><th style={{ padding: 6 }}>Why it helps</th><th style={{ padding: 6, textAlign: "right" }}>Price</th></tr></thead>
                <tbody>
                  {shown.map(p => (
                    <tr key={p.name} style={{ borderBottom: "1px solid rgba(255,255,255,.08)" }}>
                      <td style={{ padding: 6 }}>{p.name}</td><td style={{ padding: 6 }}>{p.category}</td>
                      <td style={{ padding: 6 }}>{p.note}</td><td style={{ padding: 6, textAlign: "right" }}>${p.price.toLocaleString("en-US")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </>
  );
}

