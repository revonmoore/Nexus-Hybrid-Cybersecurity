import { useEffect, useRef, useState } from "react";

/* Voices for NEXUS AI. The site offers one UK female and one UK male voice, picked automatically from the best
   UK English voice this browser has (neural "Natural" voices in Edge first, then Chrome's Google UK voices,
   then the Windows UK voices). Browsers can only speak with voices installed on the device.
   The three character entries are style presets (pitch and speed on a base voice). They are inspired by the
   characters; they are not the real voices. */

export type VoiceChoice = { voice: SpeechSynthesisVoice | null; pitch: number; rate: number };
export type Gender = "F" | "M" | "?";

const FEMALE = /\b(zira|hazel|susan|libby|sonia|maisie|natasha|annette|clara|molly|neerja|emily|leah|ezinne|asilia|yan|luna|rosa|jenny|aria|michelle|ava|emma|karen|moira|tessa|victoria|fiona|serena|samantha|allison|catherine|heera|veena|elsa|sara|jane|nancy|amber|ashley|cora|elizabeth|monica|female)\b/i;
const MALE = /\b(david|mark|george|ryan|thomas|alfie|oliver|william|liam|mitchell|prabhat|connor|luke|abeo|chilemba|wayne|james|guy|davis|jason|tony|brandon|christopher|eric|steffan|roger|rishi|ravi|sean|daniel|alex|fred|male)\b/i;
const MARK = /\bmark\b/i; // never used

export function genderOf(v: SpeechSynthesisVoice): Gender {
  if (FEMALE.test(v.name)) return "F";
  if (MALE.test(v.name)) return "M";
  return "?";
}
const isUK = (v: SpeechSynthesisVoice) => /^en[-_]GB$/i.test(v.lang) || /UK English|United Kingdom/i.test(v.name);
export function shortName(v: SpeechSynthesisVoice): string {
  return v.name.replace(/^(Microsoft|Google)\s+/, "").replace(/\s+Online\s*\(Natural\)/i, "").replace(/\s+Desktop/i, "").replace(/\s*-\s*English.*$/i, "").trim();
}

const PREFER_F = ["sonia", "libby", "maisie", "hazel"];
const PREFER_M = ["ryan", "thomas", "george"];
function score(v: SpeechSynthesisVoice, prefer: string[]): number {
  let s = 0;
  if (/natural/i.test(v.name)) s += 100;           // neural voices sound far more human
  else if (/^Google/i.test(v.name)) s += 50;
  const i = prefer.findIndex((n) => v.name.toLowerCase().includes(n));
  if (i >= 0) s += 20 - i;
  return s;
}
/** The best UK voice for a gender, or the closest thing this device has (David is kept as the male fallback; Mark is never used). */
export function bestVoice(g: "F" | "M", voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const en = voices.filter((v) => /^en/i.test(v.lang) && !MARK.test(v.name));
  const prefer = g === "F" ? PREFER_F : PREFER_M;
  const rank = (list: SpeechSynthesisVoice[]) => [...list].sort((a, b) => score(b, prefer) - score(a, prefer))[0] ?? null;
  const same = en.filter((v) => genderOf(v) === g);
  return rank(same.filter(isUK)) ?? rank(same) ?? null;
}

export type Preset = { id: string; label: string; hint: string; gender: "F" | "M"; pitch: number; rate: number };
export const PRESETS: Preset[] = [
  { id: "holo", label: "Holographic AI", hint: "Cortana style: calm, bright", gender: "F", pitch: 1.12, rate: 1.02 },
  { id: "collective", label: "Machine Collective", hint: "Legion style: flat, synthetic", gender: "M", pitch: 0.72, rate: 0.92 },
  { id: "droid", label: "Sardonic Droid", hint: "HK-47 style: deep, polite menace", gender: "M", pitch: 0.62, rate: 0.96 },
];

/** Turn the saved choice ("auto", "uk:F", "uk:M" or "preset:<id>") into the voice, pitch and speed to speak with. */
export function resolveVoice(sel: string, voices: SpeechSynthesisVoice[], auto: () => SpeechSynthesisVoice | null): VoiceChoice {
  if (sel === "uk:F" || sel === "uk:M") {
    const v = bestVoice(sel === "uk:F" ? "F" : "M", voices);
    if (v) return { voice: v, pitch: 1, rate: 1 };
  }
  if (sel.startsWith("preset:")) {
    const p = PRESETS.find((x) => x.id === sel.slice(7));
    if (p) {
      // Local voices follow pitch changes, online ones often ignore them, so the character styles prefer a local voice.
      const en = voices.filter((v) => /^en/i.test(v.lang) && !MARK.test(v.name) && genderOf(v) === p.gender);
      const pick = en.find((v) => v.localService && isUK(v)) ?? en.find((v) => v.localService) ?? bestVoice(p.gender, voices) ?? auto();
      return { voice: pick, pitch: p.pitch, rate: p.rate };
    }
  }
  const direct = voices.find((x) => x.voiceURI === sel);
  return { voice: direct ?? auto(), pitch: 1, rate: 1 };
}

const ink = "rgba(220,235,255,0.92)";
const dim = "rgba(150,170,220,0.7)";
const teal = "rgba(0,210,200,";

export function VoicePicker({ voices, value, onChange }: { voices: SpeechSynthesisVoice[]; value: string; onChange: (sel: string) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const f = bestVoice("F", voices), m = bestVoice("M", voices);
  const note = (v: SpeechSynthesisVoice | null) => (v ? `${shortName(v)}${isUK(v) ? ", UK" : ""}${/natural/i.test(v.name) ? " (neural)" : ""}` : "none installed");

  const row = (id: string, label: string, sub: string | null) => {
    const on = value === id;
    return (
      <button key={id} type="button" onClick={() => onChange(id)} aria-pressed={on}
        style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 1, width: "100%", textAlign: "left", cursor: "pointer", padding: "9px 12px", borderRadius: 6, border: "1px solid " + (on ? teal + "0.55)" : "transparent"), background: on ? teal + "0.12)" : "transparent", color: on ? "#7ff5ee" : ink, fontSize: 15, lineHeight: 1.25 }}>
        <span>{on ? "● " : ""}{label}</span>
        {sub && <small style={{ color: dim, fontSize: 12.5 }}>{sub}</small>}
      </button>
    );
  };
  const head = (t: string) => <div style={{ font: "700 12px var(--font-mono,monospace)", letterSpacing: ".14em", textTransform: "uppercase", color: teal + "0.75)", padding: "10px 12px 4px" }}>{t}</div>;

  return (
    <div ref={root} style={{ position: "relative", flexShrink: 0 }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label="Choose Nexus voice" aria-expanded={open} title="Choose the voice Nexus speaks with"
        style={{ width: 34, height: 34, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 5, background: "rgba(255,255,255,0.03)", border: value !== "auto" || open ? "1px solid " + teal + "0.4)" : "1px solid rgba(100,120,180,0.22)" }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(150,170,220,0.85)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7" /></svg>
      </button>
      {open && (
        <div role="dialog" aria-label="Voices" style={{ position: "absolute", right: 0, bottom: 42, zIndex: 20, width: "min(300px, 80vw)", maxHeight: "min(380px, 52vh)", overflowY: "auto", padding: "4px 8px 10px", background: "rgba(6,11,26,0.99)", border: "1px solid " + teal + "0.35)", borderRadius: 10, boxShadow: "0 14px 40px rgba(0,0,0,.65)", color: ink, scrollbarWidth: "thin", scrollbarColor: teal + "0.4) transparent" }}>
          {head("Voices")}
          {row("auto", "Nexus (original)", null)}
          {f && row("uk:F", "Female, UK", note(f))}
          {m && row("uk:M", "Male, UK", note(m))}
          {head("Character styles")}
          {PRESETS.map((p) => row("preset:" + p.id, p.label, p.hint))}
          <div style={{ color: dim, fontSize: 12.5, padding: "8px 12px 2px", lineHeight: 1.4 }}>Character styles change pitch and speed on a base voice. They are inspired by the characters; they are not the real voices.</div>
        </div>
      )}
    </div>
  );
}
