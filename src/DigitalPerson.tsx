import { API_BASE } from "./apiBase";
import { useCallback, useEffect, useRef, useState } from "react";
import { asset } from "./base";

/* Digital person: upload a photo (or an avatar image made with an AI tool), turn it into an avatar,
   then talk to it by typing or speaking. The image never leaves this browser: it is read into memory,
   drawn on a canvas, and discarded when the page is closed. */

type Gesture = { name: "nod" | "shake" | "tilt" | "shrug"; t0: number; dur: number; dir: number };
const GEST_DUR = { nod: 1.15, shake: 1.3, tilt: 1.7, shrug: 1.2 } as const;
type Turn = { who: "you" | "avatar"; text: string };
type SR = { start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; lang: string; interimResults: boolean };

const MAX_BYTES = 5 * 1024 * 1024;
const OK_TYPES = ["image/png", "image/jpeg", "image/webp"];
const STARTERS = [
  "What is phishing and how can I spot it?",
  "What is the difference between DoS and DDoS?",
  "How can I create a strong password?",
  "What is SQL injection?",
  "What should I do if I think I was hacked?",
];

const DEFAULT_AVATAR =
  "data:image/svg+xml;utf8," + encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#0e2a5c'/><stop offset='1' stop-color='#0b6b78'/></linearGradient></defs>" +
    "<rect width='200' height='200' fill='url(#g)'/><circle cx='100' cy='78' r='34' fill='#cfe6ff'/><path d='M36 190 C40 136 70 118 100 118 C130 118 160 136 164 190 Z' fill='#cfe6ff'/>" +
    "<path d='M100 40 L122 48 V68 C122 82 112 90 100 96 C88 90 78 82 78 68 V48 Z' fill='#27d3c3' fill-opacity='.9'/></svg>");


/** The name Revon is pronounced "Rayvon": spell it that way for every voice, while the screen keeps the real spelling. */
const forSpeech = (t: string) => t.replace(/\bRevon(?=\b|'s)/gi, "Rayvon");

/* ---------- characters ---------- */
type Glow = { x: number; y: number; r: number; c: string };
type Char = { id: string; name: string; src: string; mx: number; my: number; hw: number; vy: number; glows: Glow[]; voice: RegExp; pitch: number; rate: number; blurb: string; custom?: boolean; gender?: "feminine" | "masculine"; ring?: { x: number; y: number; r: number } };
const CHARS: Char[] = [
  {
    id: "zyra", name: "Zyra", src: "avatars/zyra.jpg",
    mx: 636, my: 542, hw: 49, vy: 410,                                    // mouth centre, mouth line, half width and visor height, in the 1254 px picture
    glows: [{ x: 632, y: 358, r: 90, c: "70,170,255" }, { x: 655, y: 905, r: 100, c: "70,170,255" }, { x: 425, y: 410, r: 75, c: "70,190,255" }, { x: 838, y: 410, r: 75, c: "70,190,255" }, { x: 95, y: 350, r: 170, c: "60,150,255" }, { x: 1165, y: 350, r: 170, c: "60,150,255" }],
    voice: /zira|aria|jenny|samantha|karen|natasha|libby|sonia|hazel|susan|female|woman/i, pitch: 1.05, rate: 1,
    blurb: "Cyber guide with a glowing visor", gender: "feminine",
  },
  {
    id: "david", name: "David", src: "avatars/david.jpg",
    mx: 633, my: 588, hw: 59, vy: 430,
    glows: [{ x: 632, y: 365, r: 90, c: "70,170,255" }, { x: 672, y: 975, r: 100, c: "70,170,255" }, { x: 372, y: 435, r: 75, c: "70,190,255" }, { x: 880, y: 435, r: 75, c: "70,190,255" }, { x: 100, y: 350, r: 170, c: "60,150,255" }, { x: 1150, y: 350, r: 170, c: "60,150,255" }],
    ring: { x: 627, y: 450, r: 530 },
    voice: /david|guy|mark|ryan|christopher|eric|james|male|man/i, pitch: 0.95, rate: 1,
    blurb: "Security analyst in cyber armor", gender: "masculine",
  },
  {
    id: "revon", name: "Revon", src: "avatars/revon.jpg",
    mx: 603, my: 428, hw: 50, vy: 282,
    glows: [{ x: 516, y: 868, r: 100, c: "70,170,255" }, { x: 858, y: 625, r: 80, c: "70,190,255" }, { x: 382, y: 638, r: 80, c: "70,190,255" }, { x: 675, y: 706, r: 70, c: "70,190,255" }, { x: 70, y: 330, r: 170, c: "60,150,255" }, { x: 1170, y: 330, r: 170, c: "60,150,255" }],
    ring: { x: 661, y: 314, r: 460 },
    voice: /^$/, pitch: 0.95, rate: 1,
    blurb: "Founder, in cyber armor", gender: "masculine",
  },
];

/** Draws a picture that moves: it breathes, leans and sways, glows and sparks drift, and while it speaks the head bobs and the mouth opens like a real one
    (the lower lip and chin are stretched downward, the gap shows the inside of the mouth, teeth and tongue). */
function AnimatedAvatar({ src, ch, speaking, beatRef, levelRef, gestureRef }: { src: string; ch: Char | null; speaking: boolean; beatRef: React.MutableRefObject<number>; levelRef: React.MutableRefObject<number>; gestureRef: React.MutableRefObject<Gesture | null> }) {
  const cv = useRef<HTMLCanvasElement | null>(null);
  const speakRef = useRef(false); speakRef.current = speaking;
  useEffect(() => {
    const c = cv.current; if (!c) return; const ctx = c.getContext("2d"); if (!ctx) return;
    let raf = 0, alive = true, vis = true, sp = 0, open = 0, last = performance.now() / 1000, nextAuto = last + 4;
    let img: HTMLImageElement | null = null, N = 1, fig: HTMLCanvasElement | null = null, back: HTMLCanvasElement | null = null;
    const sparks = Array.from({ length: 22 }, (_, i) => ({ x: (i * 0.618 % 1), y: (i * 0.37 % 1), s: 0.6 + (i % 5) * 0.35, v: 0.012 + (i % 7) * 0.004, ph: i * 1.7 }));
    const io = new IntersectionObserver(([e]) => { vis = !!e?.isIntersecting; }, { threshold: 0.05 }); io.observe(c);
    const im = new Image();
    im.onload = () => {
      if (!alive) return; img = im; N = Math.max(1, im.naturalWidth);
      fig = document.createElement("canvas"); fig.width = N; fig.height = N; const f = fig.getContext("2d")!;
      f.drawImage(im, 0, 0, N, N);
      back = document.createElement("canvas"); back.width = 256; back.height = 256; const b = back.getContext("2d")!;
      b.fillStyle = "#050a18"; b.fillRect(0, 0, 256, 256);
      try { b.filter = "blur(10px) brightness(.65)"; } catch { /* older browsers: plain dark */ }
      b.drawImage(im, -40, -40, 336, 336);
    };
    im.src = src;
    const sm = (x: number) => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v); };
    const draw = (t: number, dt: number) => {
      const W = c.width; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = "source-over";
      if (back) ctx.drawImage(back, 0, 0, W, W); else { ctx.fillStyle = "#050a18"; ctx.fillRect(0, 0, W, W); }
      if (!fig || !img) return;
      const talk = speakRef.current;
      sp += ((talk ? 1 : 0) - sp) * Math.min(1, dt * 6);
      let target = 0;
      if (talk && levelRef.current >= 0) target = Math.min(1, levelRef.current * 2.2);          // real voice loudness (Cartesia audio)
      else if (talk) {
        const since = t - beatRef.current; const env = since < 0.9 ? 0.55 + 0.45 * Math.exp(-since * 2.2) : 0.6;
        const syl = Math.abs(Math.sin(t * 8.6 + 1.7 * Math.sin(t * 2.9))) ** 0.8;
        target = Math.min(1, (0.12 + 0.88 * syl) * env * 1.2);
      }
      open += (target - open) * Math.min(1, dt * 16);
      const k = W / N;
      const zoom = 0.95 + 0.006 * Math.sin(t * 1.1) + sp * 0.01;
      const ang = 0.008 * Math.sin(t * 0.55) + sp * 0.01 * Math.sin(t * 2.1);
      const ox = 7 * Math.sin(t * 0.45) + sp * 4 * Math.sin(t * 1.7), oy = 5 * Math.sin(t * 0.8) + sp * 5 * Math.abs(Math.sin(t * 3.3));
      ctx.setTransform(k, 0, 0, k, 0, 0); ctx.translate(N / 2 + ox, N / 2 + oy); ctx.rotate(ang); ctx.scale(zoom, zoom); ctx.translate(-N / 2, -N / 2);
      // body: the head leans on the neck, the shoulders rise and fall with each breath
      if (!gestureRef.current && t > nextAuto) {                                     // small natural gestures while she talks, and now and then when she is idle
        const r = Math.random(), name = talk ? (r < 0.42 ? "tilt" : r < 0.82 ? "nod" : "shrug") : "tilt";
        gestureRef.current = { name, t0: t, dur: GEST_DUR[name], dir: Math.random() < 0.5 ? -1 : 1 };
        nextAuto = t + (talk ? 2.6 + Math.random() * 3.2 : 7 + Math.random() * 6);
      }
      let nod = 0, shake = 0, tiltG = 0, shrug = 0; const g = gestureRef.current;
      if (g) {
        const P = (t - g.t0) / g.dur;
        if (P >= 1) gestureRef.current = null;
        else {
          const env = Math.sin(Math.PI * P), hold = sm(P * 4) * sm((1 - P) * 4);
          if (g.name === "nod") nod = Math.sin(P * Math.PI * 4) * env;
          else if (g.name === "shake") shake = Math.sin(P * Math.PI * 5) * env;
          else if (g.name === "tilt") tiltG = hold * g.dir;
          else shrug = hold;
        }
      }
      const breathe = Math.sin(t * 1.25), lean = 0.012 * Math.sin(t * 0.6 + 0.4) + sp * 0.014 * Math.sin(t * 2.3 + 0.8) + tiltG * 0.055;
      const pivot = N * 0.62, S = 8;
      const headW = (y: number) => (y < pivot ? sm((pivot - y) / (pivot * 0.8)) : 0);
      const shrugW = (y: number) => (y < N * 0.65 ? 0.7 : 0.7 * (1 - sm((y - N * 0.65) / (N * 0.3))));
      const dxAt = (y: number) => (y < pivot ? lean * (pivot - y) : 0) + shake * N * 0.02 * headW(y);
      const dyAt = (y: number) => -breathe * N * 0.004 * sm((y - N * 0.5) / (N * 0.3)) + nod * N * 0.017 * headW(y) - shrug * N * 0.04 * shrugW(y);
      for (let y = 0; y < N; y += S) { const m = y + S / 2; ctx.drawImage(fig, 0, y, N, S + 1, dxAt(m), y + dyAt(m), N, S + 1.5); }
      if (ch && ch.glows.length) {
        ctx.globalCompositeOperation = "lighter";
        const cx = ch.ring ? ch.ring.x : N * 0.5, cy = ch.ring ? ch.ring.y : N * 0.455, R = ch.ring ? ch.ring.r : N * 0.465, ra = 0.07 + 0.05 * Math.sin(t * 1.6) + sp * 0.1;
        const ring = ctx.createRadialGradient(cx, cy, R - 40, cx, cy, R + 40); ring.addColorStop(0, "rgba(80,170,255,0)"); ring.addColorStop(0.5, `rgba(80,170,255,${ra})`); ring.addColorStop(1, "rgba(80,170,255,0)");
        ctx.fillStyle = ring; ctx.beginPath(); ctx.arc(cx, cy, R + 40, 0, 7); ctx.fill();
        for (let i = 0; i < ch.glows.length; i++) {
          const gl = ch.glows[i]!, a = Math.max(0, 0.10 + 0.07 * Math.sin(t * 2.2 + i * 1.3) + sp * (0.16 + 0.2 * open));
          const rg = ctx.createRadialGradient(gl.x, gl.y + dyAt(gl.y), 0, gl.x, gl.y + dyAt(gl.y), gl.r); rg.addColorStop(0, `rgba(${gl.c},${a})`); rg.addColorStop(1, `rgba(${gl.c},0)`); ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(gl.x, gl.y + dyAt(gl.y), gl.r, 0, 7); ctx.fill();
        }
        const sx = 632 + Math.sin(t * 0.9) * 150 + dxAt(ch.vy);
        const sw = ctx.createRadialGradient(sx, ch.vy, 0, sx, ch.vy, 55); sw.addColorStop(0, "rgba(150,210,255,.16)"); sw.addColorStop(1, "rgba(150,210,255,0)"); ctx.fillStyle = sw; ctx.beginPath(); ctx.arc(sx, ch.vy, 55, 0, 7); ctx.fill();
        for (const q of sparks) {                                                // light motes drifting up
          q.y -= q.v * dt; if (q.y < -0.05) { q.y = 1.05; q.x = (q.x + 0.37) % 1; }
          const a = 0.28 + 0.25 * Math.sin(t * 2 + q.ph), px = q.x * N + 14 * Math.sin(t * 0.7 + q.ph), py = q.y * N, rr = 5 * q.s;
          const g = ctx.createRadialGradient(px, py, 0, px, py, rr * 2.4); g.addColorStop(0, `rgba(170,225,255,${a})`); g.addColorStop(1, "rgba(120,190,255,0)"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, rr * 2.4, 0, 7); ctx.fill();
        }
        ctx.globalCompositeOperation = "source-over";
      }
      if (ch && ch.mx >= 0) {
        const { mx, my, hw } = ch, D0 = open * hw * 0.42;
        if (D0 > 0.8) {
          const mxs = mx + dxAt(my), mys = my + dyAt(my);
          const reach = hw * 1.05, H = hw * 2.4, x0 = Math.floor(mxs - reach), x1 = Math.ceil(mxs + reach);
          const Dat = (x: number) => { const cs = Math.cos(Math.min(1, Math.abs(x - mxs) / reach) * Math.PI / 2); return D0 * cs * cs; };
          ctx.save(); ctx.beginPath(); ctx.moveTo(x0, mys);
          for (let x = x0; x <= x1; x += 2) ctx.lineTo(x, mys + Dat(x));
          ctx.lineTo(x1, mys); ctx.closePath(); ctx.clip();
          const cg = ctx.createLinearGradient(0, mys, 0, mys + D0); cg.addColorStop(0, "#120305"); cg.addColorStop(0.5, "#33090f"); cg.addColorStop(1, "#1c0609"); ctx.fillStyle = cg; ctx.fillRect(x0, mys, x1 - x0, D0 + 2);
          const tg = ctx.createLinearGradient(0, mys + D0, 0, mys + D0 * 0.4); tg.addColorStop(0, "#7e2a36"); tg.addColorStop(1, "#b04a58"); ctx.fillStyle = tg; ctx.beginPath(); ctx.ellipse(mxs, mys + D0 * 1.02, hw * 0.52, D0 * 0.55, 0, Math.PI, 2 * Math.PI); ctx.fill();
          const th = Math.min(D0 * 0.6, hw * 0.22), teeth = ctx.createLinearGradient(0, mys, 0, mys + th);
          teeth.addColorStop(0, "rgba(240,235,228,.96)"); teeth.addColorStop(0.7, "rgba(212,206,200,.92)"); teeth.addColorStop(1, "rgba(160,150,150,0)");
          ctx.fillStyle = teeth; ctx.beginPath(); ctx.ellipse(mxs, mys, hw * 0.8, th, 0, 0, Math.PI); ctx.fill();
          const sh = ctx.createLinearGradient(0, mys, 0, mys + D0 * 0.5); sh.addColorStop(0, "rgba(0,0,0,.35)"); sh.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = sh; ctx.fillRect(x0, mys, x1 - x0, D0 * 0.5);
          ctx.restore();
          for (let x = x0; x <= x1; x += 2) {                       // the lower lip and chin stretch down smoothly, with no cut-out edge
            const D = Dat(x); if (D < 0.3) continue;
            ctx.drawImage(fig, x - dxAt(my), my, 3, H, x, mys + D, 3, H - D);
          }
        }
      }
    };
    const frame = () => {
      raf = requestAnimationFrame(frame); const now = performance.now() / 1000, dt = Math.min(0.05, now - last); last = now;
      if (!vis || document.hidden) return; draw(now, dt);
    };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); io.disconnect(); };
  }, [src, ch, beatRef, levelRef]);
  return <canvas ref={cv} width={640} height={640} role="img" aria-label={ch ? `${ch.name}, your digital person` : "Your digital person"}
    style={{ width: "min(100%, 340px)", aspectRatio: "1 / 1", borderRadius: 16, border: "2px solid var(--primary, #27d3c3)", display: "block", margin: "0 auto", boxShadow: speaking ? "0 0 26px rgba(39,211,195,.45)" : "0 0 14px rgba(39,211,195,.18)", background: "#050a18" }} />;
}

export default function DigitalPersonPage({ ask }: { ask: (q: string) => Promise<string> }) {
  const [source, setSource] = useState<string | null>(null);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const recRef = useRef<SR | null>(null);
  const [ch, setCh] = useState<Char | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [mouth, setMouth] = useState<{ x: number; y: number } | null>(null);
  const [mw, setMw] = useState(0.045);
  const [found, setFound] = useState("");
  const zoomRef = useRef<HTMLCanvasElement | null>(null);
  const srcImg = useRef<HTMLImageElement | null>(null);
  const zoomWin = () => { const S = 1024, w = Math.max(120, mw * S * 5), h = w * 0.55; return { w, h }; };
  useEffect(() => {                                              // a close-up of the marked spot, so the mouth can be placed precisely
    const z = zoomRef.current; if (!z || !source || !mouth) return; const g = z.getContext("2d"); if (!g) return;
    const draw = () => {
      const im = srcImg.current; if (!im) return; const { w, h } = zoomWin(), S = 1024, cx = mouth.x * S, cy = mouth.y * S;
      g.clearRect(0, 0, z.width, z.height); g.drawImage(im, cx - w / 2, cy - h / 2, w, h, 0, 0, z.width, z.height);
      g.strokeStyle = "rgba(39,211,195,.95)"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, z.height / 2); g.lineTo(z.width, z.height / 2); g.stroke();
      g.beginPath(); g.moveTo(z.width / 2, z.height / 2 - 14); g.lineTo(z.width / 2, z.height / 2 + 14); g.stroke();
    };
    if (srcImg.current && srcImg.current.src === source) draw(); else { const im = new Image(); im.onload = () => { srcImg.current = im; draw(); }; im.src = source; }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, mouth, mw]);
  const gestureRef = useRef<Gesture | null>(null);
  const move = (name: Gesture["name"]) => { gestureRef.current = { name, t0: performance.now() / 1000, dur: GEST_DUR[name], dir: Math.random() < 0.5 ? -1 : 1 }; };
  const levelRef = useRef(-1);                                       // loudness of the Cartesia voice, or -1 when the browser voice is used
  const [cv, setCv] = useState<{ enabled: boolean; david: boolean; zyra: boolean; remaining: number; mine: boolean; mineLeft: number }>({ enabled: false, david: false, zyra: false, remaining: 0, mine: false, mineLeft: 0 });
  const [voiceNote, setVoiceNote] = useState("");
  const audioRef = useRef<{ a: HTMLAudioElement; url: string; ctx: AudioContext | null; timer: number } | null>(null);
  const beatRef = useRef(-10);                                       // when the voice last started a word, so the mouth can follow it
  const [voiceUri, setVoiceUri] = useState("");
  const voiceKey = "nexus.dp.voice." + (ch?.id ?? "custom");
  const endRef = useRef<HTMLDivElement | null>(null);

  const ttsOk = typeof window !== "undefined" && "speechSynthesis" in window;
  const SRClass = typeof window !== "undefined"
    ? ((window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition
      || (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition)
    : undefined;

  useEffect(() => {
    let off = false;
    fetch(API_BASE + "/api/tts/status", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!off && j && (j.enabled || j.mine)) setCv({ enabled: !!j.enabled, david: !!j.david, zyra: !!j.zyra, remaining: Number(j.remaining) || 0, mine: !!j.mine, mineLeft: Number(j.mineRemaining) || 0 }); }).catch(() => { /* browser voices only */ });
    return () => { off = true; };
  }, []);
  useEffect(() => { try { setVoiceUri(localStorage.getItem(voiceKey) || ""); } catch { setVoiceUri(""); } }, [voiceKey]);
  const pickVoice = (uri: string) => { setVoiceUri(uri); try { if (uri) localStorage.setItem(voiceKey, uri); else localStorage.removeItem(voiceKey); } catch { /* ignore */ } };
  const chosenVoice = useCallback((): SpeechSynthesisVoice | null => {
    const all = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en"));
    if (voiceUri) { const m = all.find((v) => v.voiceURI === voiceUri); if (m) return m; }
    if (ch) { const m = all.find((v) => ch.voice.test(v.name) && /en[-_]us/i.test(v.lang)) || all.find((v) => ch.voice.test(v.name)); if (m) return m; }
    return all.find((v) => /en[-_]us/i.test(v.lang)) || all[0] || null;
  }, [voiceUri, ch]);

  const stopAudio = useCallback(() => {
    const cur = audioRef.current; audioRef.current = null; levelRef.current = -1;
    if (!cur) return; window.clearInterval(cur.timer); cur.a.pause(); try { cur.ctx?.close(); } catch { /* ignore */ } URL.revokeObjectURL(cur.url);
  }, []);
  const have = (v: string) => (v === "mine" ? cv.mine : v === "david" ? cv.david && ch?.id !== "zyra" && ch?.id !== "revon" : v === "zyra" ? cv.zyra && ch?.id !== "david" && ch?.id !== "revon" : false);   // Zyra offers her own voice and Revon's; David offers his own and Revon's
  const wanted = voiceUri === "zyra" || voiceUri === "mine" || voiceUri === "david" ? voiceUri : ch?.id === "zyra" ? "zyra" : ch?.id === "david" ? "david" : "mine";   // Revon always starts with his own voice
  //   // the voices: Zyra's, David's and Revon's
  const pick = have(wanted) ? wanted : ["david", "zyra", "mine"].find(have) || wanted;                                                   // if one is not set up, use one that is
  const serverWho = pick === "mine" && cv.mine ? "me" : pick === "zyra" && cv.zyra ? "zyra" : pick === "david" && cv.david ? "david" : "";   // "" means no site voice is set up, so the browser voice is the fallback
  const useCartesia = serverWho !== "";

  const browserSay = useCallback((text: string) => {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(forSpeech(text).slice(0, 600));
    const bv = chosenVoice(); if (bv) { u.voice = bv; u.lang = bv.lang; } else u.lang = "en-US";
    u.rate = ch?.rate ?? 1; u.pitch = Math.max(0.5, Math.min(2, (ch?.pitch ?? 1)));
    u.onstart = () => { beatRef.current = performance.now() / 1000; setSpeaking(true); };
    u.onboundary = () => { beatRef.current = performance.now() / 1000; };
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
  }, [chosenVoice, ch]);

  const say = useCallback((text: string) => {
    if (!voiceOn) return;
    if (ttsOk) window.speechSynthesis.cancel();
    stopAudio();
    if (!useCartesia) { if (ttsOk) browserSay(text); return; }
    text = forSpeech(text);
    const spoken = text.length > 400 ? (text.slice(0, 400).replace(/[^.!?]*$/, "").trim() || text.slice(0, 400)) : text;   // the server speaks at most 400 characters
    setSpeaking(true); setVoiceNote("");
    fetch(API_BASE + "/api/tts/speak", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: spoken, who: serverWho }) })
      .then(async (r) => {
        const left = Number(r.headers.get("X-Voice-Remaining")); if (Number.isFinite(left) && r.headers.has("X-Voice-Remaining")) setCv((c) => (serverWho === "me" ? { ...c, mineLeft: left } : { ...c, remaining: left }));
        if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || "error"); }
        return r.blob();
      })
      .then((blob) => {
        const url = URL.createObjectURL(blob), a = new Audio(url); const entry = { a, url, ctx: null as AudioContext | null, timer: 0 };
        audioRef.current = entry;
        try {                                                          // measure the loudness so the mouth follows the real voice
          const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AC) {
            const ctx = new AC(), src = ctx.createMediaElementSource(a), an = ctx.createAnalyser(); an.fftSize = 512; src.connect(an); an.connect(ctx.destination); entry.ctx = ctx;
            const buf = new Uint8Array(an.fftSize);
            entry.timer = window.setInterval(() => { an.getByteTimeDomainData(buf); let sum = 0; for (let i = 0; i < buf.length; i++) { const v = (buf[i]! - 128) / 128; sum += v * v; } levelRef.current = Math.sqrt(sum / buf.length); }, 33);
          }
        } catch { levelRef.current = -1; }
        a.onended = () => { setSpeaking(false); stopAudio(); };
        a.onerror = () => { setSpeaking(false); stopAudio(); };
        return a.play();
      })
      .catch((e: Error) => {
        stopAudio(); setSpeaking(false);
        setVoiceNote(e.message === "budget" ? "The monthly Cartesia voice allowance is used up, so the browser voice is speaking instead." : "The Cartesia voice could not be reached, so the browser voice is speaking instead.");
        if (ttsOk) browserSay(text);
      });
  }, [voiceOn, ttsOk, stopAudio, useCartesia, serverWho, browserSay, ch]);

  useEffect(() => () => { if (ttsOk) window.speechSynthesis.cancel(); stopAudio(); recRef.current?.stop(); }, [ttsOk, stopAudio]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [turns]);

  const onFile = (f: File | undefined) => {
    setError("");
    if (!f) return;
    if (!OK_TYPES.includes(f.type)) { setError("Please choose a PNG, JPEG or WebP image."); return; }
    if (f.size > MAX_BYTES) { setError("That image is larger than 5 MB. Please choose a smaller one."); return; }
    const r = new FileReader();
    r.onerror = () => setError("The image could not be read.");
    r.onload = () => {
      const im = new Image();
      im.onerror = () => setError("The image could not be opened.");
      im.onload = () => {
        const S = 1024, cc = document.createElement("canvas"); cc.width = S; cc.height = S; const g = cc.getContext("2d");
        if (!g) { setError("Your browser could not process the image."); return; }
        const side = Math.min(im.width, im.height), sx = (im.width - side) / 2, sy = Math.max(0, Math.min(im.height - side, (im.height - side) * 0.3));
        g.drawImage(im, sx, sy, side, side, 0, 0, S, S);
        setSource(cc.toDataURL("image/jpeg", 0.92)); setMouth({ x: 0.5, y: 0.62 }); setMw(0.045); setFound("");
        const FD = (window as unknown as { FaceDetector?: new (o?: object) => { detect: (c: HTMLCanvasElement) => Promise<{ boundingBox: DOMRectReadOnly; landmarks?: { type: string; locations: { x: number; y: number }[] }[] }[]> } }).FaceDetector;
        if (FD) new FD({ fastMode: true, maxDetectedFaces: 1 }).detect(cc).then((faces) => {
          const f0 = faces[0]; if (!f0) return;
          const m = f0.landmarks?.find((l) => l.type === "mouth")?.locations, b = f0.boundingBox;
          let x = b.x + b.width / 2, y = b.y + b.height * 0.78, w = b.width * 0.2;
          if (m && m.length) { x = m.reduce((a, p) => a + p.x, 0) / m.length; y = m.reduce((a, p) => a + p.y, 0) / m.length; const xs = m.map((p) => p.x); w = (Math.max(...xs) - Math.min(...xs)) / 2; }
          setMouth({ x: x / S, y: y / S }); setMw(Math.max(0.025, Math.min(0.1, w / S))); setFound("The mouth was found automatically. Click on the picture if it is in the wrong place.");
        }).catch(() => { /* manual marking still works */ });
      };
      im.src = String(r.result);
    };
    r.readAsDataURL(f);
  };

  const sayRef = useRef<(t: string) => void>(() => {}); sayRef.current = say;
  const begin = (c: Char | null, url: string) => {
    setCh(c); setAvatar(url);
    const hello = (c && !c.custom ? `Hello, I am ${c.name}, your digital security guide.` : "Hello, I am your digital security guide.") + " Ask me about phishing, passwords, denial of service attacks, or anything on this website.";
    setTurns([{ who: "avatar", text: hello }]);
    setTimeout(() => sayRef.current(hello), 400);
  };
  const chooseChar = (c: Char) => begin(c, asset(c.src));
  const startCustom = () => {
    if (!source || !mouth) return;
    const S = 1024;
    begin({ id: "custom", name: "Your digital person", src: "", mx: mouth.x * S, my: mouth.y * S, hw: mw * S, vy: 0, glows: [], voice: /^$/, pitch: 1, rate: 1, blurb: "", custom: true }, source);
  };

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setInput("");
    setTurns(t => [...t, { who: "you", text: q }]);
    setBusy(true);
    let a: string;
    try { a = await ask(q); } catch { a = "I could not answer that just now."; }
    setBusy(false);
    setTurns(t => [...t, { who: "avatar", text: a }]);
    if (/^\s*(yes|yeah|yep|correct|sure|absolutely|of course)\b/i.test(a)) move("nod");
    else if (/^\s*(no|nope|never|not really)\b/i.test(a)) move("shake");
    else if (/^\s*(i am not sure|i could not|i don'?t know)/i.test(a)) move("shrug");
    say(a);
  };

  const listen = () => {
    if (!SRClass) return;
    if (listening) { recRef.current?.stop(); return; }
    const r = new SRClass();
    r.lang = "en-US"; r.interimResults = false;
    r.onresult = e => { const t = e.results[0]?.[0]?.transcript; if (t) void send(t); };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recRef.current = r;
    setListening(true);
    try { r.start(); } catch { setListening(false); }
  };

  const panel: React.CSSProperties = { background: "rgba(8,18,40,.75)", border: "1px solid rgba(80,160,255,.3)", borderRadius: 12, padding: 18 };
  const btn: React.CSSProperties = { background: "var(--primary, #27d3c3)", color: "#031018", border: 0, borderRadius: 8, padding: "9px 16px", fontWeight: 600, cursor: "pointer" };
  const btn2: React.CSSProperties = { background: "transparent", color: "#eaf2ff", border: "1px solid rgba(255,255,255,.35)", borderRadius: 8, padding: "9px 16px", cursor: "pointer" };

  return (
    <section style={{ maxWidth: 1000, margin: "0 auto", padding: "28px 16px 60px", color: "#eaf2ff" }} aria-label="Digital assistant">
      <style>{"@keyframes nxPulse{0%{box-shadow:0 0 0 0 rgba(39,211,195,.6)}100%{box-shadow:0 0 0 22px rgba(39,211,195,0)}}@keyframes nxBar{0%,100%{height:5px}50%{height:22px}}"}</style>
      <h1 style={{ margin: "0 0 8px", fontSize: "clamp(28px,2.6vw,38px)", lineHeight: 1.1, fontWeight: 800, letterSpacing: "-.02em" }}>Digital Assistant</h1>
      <p style={{ margin: "0 0 18px", opacity: 0.85 }}>Create a digital person from a photo, then talk to it. Ask about computer security, or tell it to change the site: &ldquo;set the background to dark blue&rdquo;.</p>

      {!avatar ? (
        <>
        <div style={{ ...panel, marginBottom: 16 }}>
          <h2 style={{ marginTop: 0, fontSize: 19.8 }}>Choose a character</h2>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
            {CHARS.map((c) => (
              <button key={c.id} onClick={() => chooseChar(c)} aria-label={`Talk to ${c.name}`} style={{ background: "rgba(255,255,255,.05)", border: "1px solid rgba(80,160,255,.35)", borderRadius: 12, padding: 10, color: "#eaf2ff", cursor: "pointer", textAlign: "center", width: 170 }}>
                <img src={asset(c.src)} alt="" loading="lazy" style={{ width: 150, height: 150, objectFit: "cover", borderRadius: 10, display: "block", margin: "0 auto 8px" }} />
                <strong style={{ display: "block", fontSize: 17.6 }}>{c.name}</strong><span style={{ fontSize: 14.9, opacity: 0.75 }}>{c.blurb}</span>
              </button>
            ))}
          </div>
          <p style={{ fontSize: 16, opacity: 0.7, marginBottom: 0 }}>Or use your own picture below, and it will move and talk too. The character moves, talks and answers questions out loud.</p>
        </div>
        <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))" }}>
          <div style={panel}>
            <h2 style={{ marginTop: 0, fontSize: 19.8 }}>1. Upload your own photo</h2>
            <p style={{ fontSize: 17.6, opacity: 0.85 }}>Choose any clear picture of a face from your computer or phone, such as a photo of yourself or an avatar made with an AI tool. PNG, JPEG or WebP, up to 5 MB.</p>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload a photo" style={{ display: "none" }} onChange={e => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button style={btn} onClick={() => fileRef.current?.click()}>{source ? "Choose a different photo" : "Choose a photo from my computer"}</button>
              <button style={btn2} onClick={() => begin(null, DEFAULT_AVATAR)}>Use the default avatar</button>
            </div>
            {error && <p role="alert" style={{ color: "#ff9a9a" }}>{error}</p>}
            <p style={{ fontSize: 16, opacity: 0.7, marginBottom: 0 }}>Privacy: the photo stays in this browser. It is not uploaded or saved, and it disappears when you close or reload the page.</p>
          </div>
          <div style={panel}>
            <h2 style={{ marginTop: 0, fontSize: 19.8 }}>2. Mark the mouth and start</h2>
            {!source || !mouth ? (
              <p style={{ fontSize: 17.6, opacity: 0.85, marginBottom: 0 }}>After you choose a photo it appears here. Click on the middle of the mouth, so the face knows where to open when it talks. Then pick a voice on the next screen.</p>
            ) : (
              <>
                <div style={{ position: "relative", width: "min(100%, 300px)", margin: "0 auto" }}>
                  <img src={source} alt="Your photo. Click on the mouth." style={{ width: "100%", aspectRatio: "1 / 1", display: "block", borderRadius: 12, cursor: "crosshair" }}
                    onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMouth({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }); setFound(""); }} />
                  <div aria-hidden="true" style={{ position: "absolute", left: `${mouth.x * 100}%`, top: `${mouth.y * 100}%`, width: `${mw * 200}%`, height: `${mw * 70}%`, transform: "translate(-50%,-50%)", border: "2px solid #27d3c3", borderRadius: "50%", pointerEvents: "none", boxShadow: "0 0 8px rgba(39,211,195,.8)" }} />
                </div>
                <p style={{ fontSize: 16, opacity: 0.8, margin: "8px 0" }}>{found || "Click on the middle of the mouth, where the lips meet."}</p>
                <canvas ref={zoomRef} width={360} height={198} aria-label="Close-up of the marked spot. Click to move it."
                  style={{ width: "min(100%, 300px)", display: "block", margin: "0 auto 8px", borderRadius: 10, border: "1px solid rgba(255,255,255,.3)", cursor: "crosshair" }}
                  onClick={e => { const r = e.currentTarget.getBoundingClientRect(), { w, h } = zoomWin(), S = 1024; setMouth({ x: (mouth.x * S + ((e.clientX - r.left) / r.width - 0.5) * w) / S, y: (mouth.y * S + ((e.clientY - r.top) / r.height - 0.5) * h) / S }); setFound(""); }} />
                <p style={{ fontSize: 15, opacity: 0.7, margin: "0 0 8px" }}>The line in the close-up should sit where the lips meet. Click the close-up to fine tune it.</p>
                <label style={{ display: "block", fontSize: 16 }}>Mouth width
                  <input type="range" min={0.025} max={0.1} step={0.0025} value={mw} onChange={e => setMw(Number(e.target.value))} aria-label="Mouth width" style={{ width: "100%" }} />
                </label>
                <button style={{ ...btn, marginTop: 10 }} onClick={startCustom}>Make it talk</button>
              </>
            )}
          </div>
        </div>
        </>
      ) : (
        <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))", alignItems: "start" }}>
          <div style={{ ...panel, textAlign: "center" }}>
            <AnimatedAvatar src={avatar} ch={ch} speaking={speaking} beatRef={beatRef} levelRef={levelRef} gestureRef={gestureRef} />
            <div aria-hidden="true" style={{ height: 26, display: "flex", gap: 4, alignItems: "flex-end", justifyContent: "center", marginTop: 10 }}>
              {[0, 1, 2, 3, 4].map(i => <span key={i} style={{ width: 5, height: 5, background: "var(--primary, #27d3c3)", borderRadius: 3, animation: speaking ? `nxBar .${6 + i}s infinite` : "none" }} />)}
            </div>
            <p style={{ margin: "8px 0", fontSize: 17.1, opacity: 0.8 }}>{speaking ? "Speaking…" : listening ? "Listening…" : "Ready"}</p>
            <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
              <button style={btn2} onClick={() => { setVoiceOn(v => !v); if (ttsOk) window.speechSynthesis.cancel(); stopAudio(); setSpeaking(false); }} aria-pressed={voiceOn}>{voiceOn ? "Voice on" : "Voice off"}</button>
              <button style={btn2} onClick={() => { setAvatar(null); setCh(null); setSource(null); setMouth(null); setTurns([]); setSpeaking(false); stopAudio(); if (ttsOk) window.speechSynthesis.cancel(); }}>{ch ? "Change character" : "Change photo"}</button>
            </div>
            {(have("zyra") || have("david") || cv.mine) && (
              <label style={{ display: "block", marginTop: 12, fontSize: 15.5, textAlign: "left" }}>
                <span style={{ opacity: 0.8 }}>Voice</span>
                <select value={pick} onChange={(e) => { pickVoice(e.target.value); }} aria-label="Choose the voice"
                  style={{ width: "100%", marginTop: 4, background: "rgba(0,0,0,.35)", color: "#eaf2ff", border: "1px solid rgba(255,255,255,.3)", borderRadius: 8, padding: "8px 10px" }}>
                  {have("zyra") && <option value="zyra">Zyra&apos;s voice</option>}
                  {have("david") && <option value="david">David&apos;s voice</option>}
                  {cv.mine && <option value="mine">Revon&apos;s voice</option>}
                </select>
                <button type="button" style={{ ...btn2, marginTop: 8, padding: "6px 12px", fontSize: 15.5 }} onClick={() => say(`Hello, I am ${ch?.name ?? "your digital person"}. This is how I sound.`)}>Test this voice</button>
              </label>
            )}
            {serverWho !== "" && <p style={{ fontSize: 14.9, opacity: 0.7, margin: "8px 0 0", textAlign: "left" }}>The natural voice uses a small monthly allowance (about {(serverWho === "me" ? cv.mineLeft : cv.remaining).toLocaleString()} characters left this month). Choosing a browser voice in the list is unlimited.</p>}
            {voiceNote && <p role="status" style={{ fontSize: 14.9, color: "#ffd27a", margin: "6px 0 0", textAlign: "left" }}>{voiceNote}</p>}
            {!ttsOk && !cv.enabled && <p style={{ fontSize: 16, opacity: 0.7 }}>This browser cannot speak aloud, so answers appear as text.</p>}
          </div>

          <div style={panel}>
            <div style={{ maxHeight: 340, overflowY: "auto", display: "grid", gap: 8 }} aria-live="polite">
              {turns.map((t, i) => (
                <div key={i} style={{ justifySelf: t.who === "you" ? "end" : "start", maxWidth: "92%", background: t.who === "you" ? "rgba(39,211,195,.18)" : "rgba(255,255,255,.07)", borderRadius: 10, padding: "8px 12px", fontSize: 17.6, whiteSpace: "pre-wrap" }}>
                  <strong style={{ fontSize: 14.9, opacity: 0.7, display: "block" }}>{t.who === "you" ? "You" : (ch?.name ?? "Digital person")}</strong>{t.text}
                </div>
              ))}
              {busy && <div style={{ fontSize: 17.1, opacity: 0.7 }}>Thinking…</div>}
              <div ref={endRef} />
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "12px 0" }}>
              {STARTERS.map(s => <button key={s} style={{ ...btn2, padding: "5px 10px", fontSize: 16 }} onClick={() => void send(s)}>{s}</button>)}
            </div>
            <form onSubmit={e => { e.preventDefault(); void send(input); }} style={{ display: "flex", gap: 8 }}>
              <input value={input} onChange={e => setInput(e.target.value)} maxLength={400} placeholder="Type a question or a command" aria-label="Message to the digital person"
                style={{ flex: 1, minWidth: 0, background: "rgba(0,0,0,.35)", border: "1px solid rgba(255,255,255,.3)", color: "#eaf2ff", borderRadius: 8, padding: "9px 12px" }} />
              <button type="submit" style={btn} disabled={busy}>Send</button>
              {SRClass && <button type="button" style={btn2} onClick={listen} aria-pressed={listening}>{listening ? "Stop" : "Speak"}</button>}
            </form>
            <p style={{ fontSize: 16, opacity: 0.65, marginBottom: 0 }}>Answers come from this site&rsquo;s stored security notes and can be incomplete or wrong. For real incidents, contact your IT or security team.</p>
          </div>
        </div>
      )}
    </section>
  );
}
