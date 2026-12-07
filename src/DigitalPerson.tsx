import { useCallback, useEffect, useRef, useState } from "react";

/* Digital person: upload a photo (or an avatar image made with an AI tool), turn it into an avatar,
   then talk to it by typing or speaking. The image never leaves this browser: it is read into memory,
   drawn on a canvas, and discarded when the page is closed. */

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

function stylize(img: HTMLImageElement): string {
  const size = 480;
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const g = c.getContext("2d");
  if (!g) return "";
  const s = Math.min(img.width, img.height);
  g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
  const d = g.getImageData(0, 0, size, size);
  const px = d.data;
  const levels = 5;
  for (let i = 0; i < px.length; i += 4) {
    for (let k = 0; k < 3; k++) {
      const v = px[i + k] / 255;
      const q = Math.round(v * (levels - 1)) / (levels - 1);
      px[i + k] = Math.min(255, Math.max(0, (q - 0.5) * 1.25 * 255 + 128));
    }
    // cool tint so it reads as an illustrated avatar
    px[i + 2] = Math.min(255, px[i + 2] * 1.08 + 8);
  }
  g.putImageData(d, 0, 0);
  return c.toDataURL("image/png");
}

const DEFAULT_AVATAR =
  "data:image/svg+xml;utf8," + encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#0e2a5c'/><stop offset='1' stop-color='#0b6b78'/></linearGradient></defs>" +
    "<rect width='200' height='200' fill='url(#g)'/><circle cx='100' cy='78' r='34' fill='#cfe6ff'/><path d='M36 190 C40 136 70 118 100 118 C130 118 160 136 164 190 Z' fill='#cfe6ff'/>" +
    "<path d='M100 40 L122 48 V68 C122 82 112 90 100 96 C88 90 78 82 78 68 V48 Z' fill='#27d3c3' fill-opacity='.9'/></svg>");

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
  const endRef = useRef<HTMLDivElement | null>(null);

  const ttsOk = typeof window !== "undefined" && "speechSynthesis" in window;
  const SRClass = typeof window !== "undefined"
    ? ((window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition
      || (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition)
    : undefined;

  const say = useCallback((text: string) => {
    if (!ttsOk || !voiceOn) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.slice(0, 600));
    u.lang = "en-US"; u.rate = 1;
    u.onstart = () => setSpeaking(true);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
  }, [ttsOk, voiceOn]);

  useEffect(() => () => { if (ttsOk) window.speechSynthesis.cancel(); recRef.current?.stop(); }, [ttsOk]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [turns]);

  const onFile = (f: File | undefined) => {
    setError("");
    if (!f) return;
    if (!OK_TYPES.includes(f.type)) { setError("Please choose a PNG, JPEG or WebP image."); return; }
    if (f.size > MAX_BYTES) { setError("That image is larger than 5 MB. Please choose a smaller one."); return; }
    const r = new FileReader();
    r.onload = () => setSource(String(r.result));
    r.onerror = () => setError("The image could not be read.");
    r.readAsDataURL(f);
  };

  const create = (useDefault: boolean) => {
    const finish = (url: string) => {
      setAvatar(url);
      const hello = "Hello, I am your digital security guide. Ask me about phishing, passwords, denial of service attacks, or anything on this website.";
      setTurns([{ who: "avatar", text: hello }]);
      setTimeout(() => say(hello), 200);
    };
    if (useDefault || !source) { finish(DEFAULT_AVATAR); return; }
    const img = new Image();
    img.onload = () => { const out = stylize(img); if (out) finish(out); else setError("Your browser could not process the image."); };
    img.onerror = () => setError("The image could not be opened.");
    img.src = source;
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
        <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))" }}>
          <div style={panel}>
            <h2 style={{ marginTop: 0, fontSize: 19.8 }}>1. Upload a photo</h2>
            <p style={{ fontSize: 17.6, opacity: 0.85 }}>Use a photo of yourself, or an avatar image you made with an AI avatar tool. PNG, JPEG or WebP, up to 5 MB.</p>
            <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload a photo" onChange={e => onFile(e.target.files?.[0])} />
            {error && <p role="alert" style={{ color: "#ff9a9a" }}>{error}</p>}
            {source && <img src={source} alt="Your uploaded photo" style={{ width: 160, height: 160, objectFit: "cover", borderRadius: 12, marginTop: 12, display: "block" }} />}
            <p style={{ fontSize: 16, opacity: 0.7, marginBottom: 0 }}>Privacy: the photo stays in this browser. It is not uploaded or saved, and it disappears when you close or reload the page.</p>
          </div>
          <div style={panel}>
            <h2 style={{ marginTop: 0, fontSize: 19.8 }}>2. Create the digital person</h2>
            <p style={{ fontSize: 17.6, opacity: 0.85 }}>The photo is cropped and turned into an illustrated avatar on this page. This uses image processing in your browser. If you want an AI-generated avatar, make it in an AI avatar tool first and upload that image in step 1.</p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button style={{ ...btn, opacity: source ? 1 : 0.5 }} disabled={!source} onClick={() => create(false)}>Create from my photo</button>
              <button style={btn2} onClick={() => create(true)}>Use the default avatar</button>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,280px),1fr))", alignItems: "start" }}>
          <div style={{ ...panel, textAlign: "center" }}>
            <img src={avatar} alt="Your digital person" style={{ width: 200, height: 200, borderRadius: "50%", objectFit: "cover", border: "3px solid var(--primary, #27d3c3)", animation: speaking ? "nxPulse 1.1s infinite" : "none" }} />
            <div aria-hidden="true" style={{ height: 26, display: "flex", gap: 4, alignItems: "flex-end", justifyContent: "center", marginTop: 10 }}>
              {[0, 1, 2, 3, 4].map(i => <span key={i} style={{ width: 5, height: 5, background: "var(--primary, #27d3c3)", borderRadius: 3, animation: speaking ? `nxBar .${6 + i}s infinite` : "none" }} />)}
            </div>
            <p style={{ margin: "8px 0", fontSize: 17.1, opacity: 0.8 }}>{speaking ? "Speaking…" : listening ? "Listening…" : "Ready"}</p>
            <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
              <button style={btn2} onClick={() => { setVoiceOn(v => !v); if (ttsOk) window.speechSynthesis.cancel(); }} aria-pressed={voiceOn}>{voiceOn ? "Voice on" : "Voice off"}</button>
              <button style={btn2} onClick={() => { setAvatar(null); setTurns([]); if (ttsOk) window.speechSynthesis.cancel(); }}>Change photo</button>
            </div>
            {!ttsOk && <p style={{ fontSize: 16, opacity: 0.7 }}>This browser cannot speak aloud, so answers appear as text.</p>}
          </div>

          <div style={panel}>
            <div style={{ maxHeight: 340, overflowY: "auto", display: "grid", gap: 8 }} aria-live="polite">
              {turns.map((t, i) => (
                <div key={i} style={{ justifySelf: t.who === "you" ? "end" : "start", maxWidth: "92%", background: t.who === "you" ? "rgba(39,211,195,.18)" : "rgba(255,255,255,.07)", borderRadius: 10, padding: "8px 12px", fontSize: 17.6, whiteSpace: "pre-wrap" }}>
                  <strong style={{ fontSize: 14.9, opacity: 0.7, display: "block" }}>{t.who === "you" ? "You" : "Digital person"}</strong>{t.text}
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
