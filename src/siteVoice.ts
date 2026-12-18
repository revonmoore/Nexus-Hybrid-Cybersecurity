import { API_BASE } from "./apiBase";
/* The site voices (Zyra, David and Revon), shared by the chat box. The audio comes from the site's own server
   (/api/tts), which holds the keys and a monthly allowance; the browser never sees a voice ID. */

export type VoiceId = "zyra" | "david" | "mine";
export type VoiceStatus = { enabled: boolean; zyra: boolean; david: boolean; mine: boolean; remaining: number; mineLeft: number };

export const VOICE_NAMES: Record<VoiceId, string> = { zyra: "Zyra", david: "David", mine: "Revon" };

/** The name Revon is pronounced "Rayvon"; the screen keeps the real spelling. */
export const forSpeech = (t: string) => t.replace(/\bRevon(?=\b|'s)/gi, "Rayvon");

export async function loadVoiceStatus(): Promise<VoiceStatus | null> {
  try {
    const r = await fetch(API_BASE + "/api/tts/status", { credentials: "same-origin" });
    if (!r.ok) return null;
    const j = await r.json();
    if (!j || (!j.enabled && !j.mine)) return null;
    return { enabled: !!j.enabled, zyra: !!j.zyra, david: !!j.david, mine: !!j.mine, remaining: Number(j.remaining) || 0, mineLeft: Number(j.mineRemaining) || 0 };
  } catch { return null; }
}

export const hasVoice = (s: VoiceStatus | null, v: VoiceId) => !!s && (v === "mine" ? s.mine : v === "david" ? s.enabled && s.david : s.enabled && s.zyra);

let audio: HTMLAudioElement | null = null;
let url = "";
let ctl: AbortController | null = null;
let token = 0;
let busy = false;       // asking the server for audio, or playing it
let held = false;       // paused by the person

const release = () => {
  if (audio) { audio.onplay = audio.onended = audio.onerror = null; try { audio.pause(); } catch { /* ignore */ } audio = null; }
  if (url) { URL.revokeObjectURL(url); url = ""; }
};

export const siteVoice = {
  /** True while a site voice is being fetched or played (the browser's own speaking flag does not cover it). */
  active: () => busy,
  paused: () => busy && held,
  stop() { token++; try { ctl?.abort(); } catch { /* ignore */ } ctl = null; release(); busy = false; held = false; },
  pause() { if (audio && busy) { audio.pause(); held = true; } },
  resume() { if (audio && busy && held) { held = false; void audio.play().catch(() => {}); } },
  /** Speak with a site voice. onFail runs if the server cannot do it (allowance used up, not set up, offline), so the caller can use the browser voice. */
  async speak(text: string, who: VoiceId, h: { onStart: () => void; onEnd: () => void; onFail: () => void }) {
    siteVoice.stop();
    const my = token;
    busy = true;
    const t = text.length > 400 ? (text.slice(0, 400).replace(/[^.!?]*$/, "").trim() || text.slice(0, 400)) : text;   // the server speaks at most 400 characters
    ctl = new AbortController();
    try {
      const r = await fetch(API_BASE + "/api/tts/speak", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: t, who: who === "mine" ? "me" : who }), signal: ctl.signal });
      if (my !== token) return;
      if (!r.ok) throw new Error(String(r.status));
      const blob = await r.blob();
      if (my !== token) return;
      url = URL.createObjectURL(blob);
      const a = new Audio(url); audio = a;
      a.onplay = () => { if (my === token) h.onStart(); };
      a.onended = () => { if (my !== token) return; release(); busy = false; held = false; h.onEnd(); };
      a.onerror = () => { if (my !== token) return; release(); busy = false; held = false; h.onFail(); };
      await a.play();
    } catch {
      if (my !== token) return;                      // stopped on purpose
      release(); busy = false; held = false; h.onFail();
    }
  },
};

/** Split text for the site voices (400 characters at a time): whole sentences where possible, and very long sentences at commas. */
export function chunkSite(text: string, max = 370): { first: string; rest: string } {
  const pieces: string[] = [];
  for (const s of text.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean)) {
    if (s.length <= max) { pieces.push(s); continue; }
    for (const part of s.split(/(?<=[,;:])\s+/)) pieces.push(part);   // long sentence: small parts, joined again below up to the limit
  }
  let first = "", i = 0;
  while (i < pieces.length && (first === "" || (first + " " + pieces[i]).length <= max)) { first = first ? first + " " + pieces[i] : pieces[i]!; i++; }
  return { first: first.slice(0, max), rest: pieces.slice(i).join(" ").trim() };
}
