import { useCallback, useEffect, useRef, useState } from "react";
import { parseSiteCommands } from "./siteCommands";
import "./music.css";

/* Floating music player. Search by artist, band or song (the server asks YouTube), or paste a YouTube link.
   Playback uses YouTube's embedded player (youtube.com) inside a sandboxed frame.
   No YouTube script is loaded into this page; the player is steered with postMessage. */

type Track = { id: string; title: string; channel: string; thumb?: string };
type Source = { kind: "queue" } | { kind: "playlist"; list: string };

const EMBED = "https://www.youtube.com"; // the regular embed uses the visitor's own YouTube sign-in, which avoids the "confirm you're not a bot" wall
const STORE = "nexus-music-v1";

/** Letters, numbers and a few punctuation marks used in names; mirrors the server's cleaning. */
const cleanQuery = (s: string) => s.normalize("NFKC").replace(/[^\p{L}\p{N} .,'!&+:\-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);

/** Understands the usual YouTube link shapes. Returns null for anything else. */
export function parseYouTube(input: string): { video?: string; list?: string } | null {
  const t = input.trim();
  if (!/^(https?:\/\/)?([\w-]+\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)\//i.test(t)) return null;
  let u: URL;
  try { u = new URL(/^https?:/i.test(t) ? t : "https://" + t); } catch { return null; }
  const host = u.hostname.replace(/^www\./, "");
  const idOk = (s: string | null | undefined) => (s && /^[\w-]{11}$/.test(s) ? s : undefined);
  const listOk = (s: string | null | undefined) => (s && /^[\w-]{10,64}$/.test(s) ? s : undefined);
  let video: string | undefined;
  if (host === "youtu.be") video = idOk(u.pathname.slice(1).split("/")[0]);
  else {
    video = idOk(u.searchParams.get("v"));
    const m = /^\/(shorts|embed|live)\/([\w-]{11})/.exec(u.pathname);
    if (!video && m) video = m[2];
  }
  const list = listOk(u.searchParams.get("list"));
  return video || list ? { video, list } : null;
}

export default function MusicPlayer() {
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const [query, setQuery] = useState("");
  const [queue, setQueue] = useState<Track[]>([]);
  const [idx, setIdx] = useState(0);
  const [source, setSource] = useState<Source>({ kind: "queue" });
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok?: boolean; href?: string; hrefText?: string } | null>(null);
  const [nonce, setNonce] = useState(0);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const searchSeq = useRef(0);
  const listRef = useRef<HTMLUListElement | null>(null);
  const [listening, setListening] = useState(false);
  const [blocked, setBlocked] = useState<string[]>([]);           // songs YouTube refused to play here; marked in the list, never skipped for you
  const [autoNext, setAutoNext] = useState(false);                // off by default: the person chooses the next song
  const queueRef = useRef<Track[]>([]); const idxRef = useRef(0); const autoNextRef = useRef(false); const stepRef = useRef<(d: 1 | -1) => void>(() => {});
  queueRef.current = queue; idxRef.current = idx; autoNextRef.current = autoNext;
  const blockedRef = useRef<string[]>([]); blockedRef.current = blocked;
  const fbRef = useRef<{ ids: string[]; alts: Track[]; n: number; title: string } | null>(null);   // the song YouTube refused, and the other uploads we may try instead
  const skipRunRef = useRef(0); const fbBusyRef = useRef(false);
  const blockedHandlerRef = useRef<() => void>(() => {});
  const [local, setLocal] = useState<{ name: string; url: string }[]>([]);                      // the person's own audio files, played in their browser only
  const [lidx, setLidx] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const localRef = useRef<{ name: string; url: string }[]>([]); localRef.current = local;
  useEffect(() => () => { localRef.current.forEach((t) => URL.revokeObjectURL(t.url)); }, []);
  const recRef = useRef<any>(null);
  const wantRef = useRef(false);
  const restartsRef = useRef<number[]>([]);
  const startRef = useRef<() => void>(() => {});
  const playingRef = useRef(false);
  const canListen = typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);

  // Remember the last search for this browser session (never auto-plays)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORE); if (!raw) return;
      const s = JSON.parse(raw);
      if (Array.isArray(s.queue)) setQueue(s.queue.filter((t: Track) => t && /^[\w-]{11}$/.test(t.id)).slice(0, 30));
      if (typeof s.query === "string") setQuery(s.query.slice(0, 80));
    } catch { /* ignore */ }
  }, []);
  useEffect(() => { try { sessionStorage.setItem(STORE, JSON.stringify({ queue, query })); } catch { /* ignore */ } }, [queue, query]);

  const play = useCallback((list: Track[], at: number) => {
    audioRef.current?.pause(); fbRef.current = null; skipRunRef.current = 0;
    setQueue(list); setIdx(at); setSource({ kind: "queue" }); setStarted(true); setPlaying(true); setNonce((n) => n + 1);
  }, []);

  const runSearch = useCallback(async (raw: string, autoplay: boolean) => {
    const q = cleanQuery(raw);
    if (q.length < 2) { setMsg({ text: "Type an artist, band or song name (at least two letters)." }); return; }
    const seq = ++searchSeq.current;
    setBusy(true); setMsg({ text: `Searching YouTube for "${q}"...`, ok: true });
    try {
      const r = await fetch("/api/music/search?q=" + encodeURIComponent(q), { credentials: "include" });
      const d = await r.json().catch(() => ({}));
      if (seq !== searchSeq.current) return;
      if (!r.ok) {
        const href = "https://www.youtube.com/results?search_query=" + encodeURIComponent(q);
        const text = d.code === "not-configured"
          ? "Search needs a YouTube API key on the server, and none is set yet. You can search on YouTube, then paste the link of the song you pick."
          : d.code === "limit"
            ? "Today's search limit has been reached. You can search on YouTube, then paste the link of the song you pick."
            : r.status === 404
              ? "The server has not loaded the music search yet. Restart it (npm run up), or search on YouTube and paste the link."
              : "Search is unavailable right now. You can search on YouTube and paste the link of the song you pick.";
        setMsg({ text, href, hrefText: `Search "${q}" on YouTube` });
        return;
      }
      const results: Track[] = (Array.isArray(d.results) ? d.results : []).filter((t: Track) => t && /^[\w-]{11}$/.test(t.id)).slice(0, 30);
      if (!results.length) { setMsg({ text: `Nothing playable found for "${q}". Try another spelling or a song title.` }); return; }
      setQueue(results);
      setTimeout(() => listRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 80);
      setMsg({ text: `${results.length} results for "${q}". Pick one to play.`, ok: true });
      if (autoplay) play(results, 0);
    } catch {
      if (seq === searchSeq.current) setMsg({ text: "Could not reach the search service. You can search on YouTube and paste a link.", href: "https://www.youtube.com/results?search_query=" + encodeURIComponent(q), hrefText: `Search "${q}" on YouTube` });
    } finally { if (seq === searchSeq.current) setBusy(false); }
  }, [play]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const link = parseYouTube(query);
    if (link) {
      setMsg(null);
      if (link.list && !link.video) { setQueue([]); setSource({ kind: "playlist", list: link.list }); setStarted(true); setPlaying(true); setNonce((n) => n + 1); return; }
      if (link.video) { play([{ id: link.video, title: "YouTube video", channel: "From a link you pasted" }], 0); return; }
    }
    void runSearch(query, false);
  };

  // The chat and voice commands ("play songs by ...") open the player and search for you
  useEffect(() => {
    const onSearch = (e: Event) => {
      const q = String((e as CustomEvent).detail?.q ?? "").slice(0, 120);
      if (!q) return;
      setOpen(true); setCompact(false); setQuery(cleanQuery(q));
      const link = parseYouTube(q);
      if (link?.video) play([{ id: link.video, title: "YouTube video", channel: "From a link you pasted" }], 0);
      else void runSearch(q, false);          // show the results and let the person choose
    };
    window.addEventListener("nexus-music-search", onSearch);
    return () => window.removeEventListener("nexus-music-search", onSearch);
  }, [play, runSearch]);

  // "Open the music player" from the chat or a voice command
  useEffect(() => {
    const onOpen = (e: Event) => { const op = (e as CustomEvent).detail?.op; if (op === "close") close(); else { setOpen(true); setCompact(false); } };
    window.addEventListener("nexus-music-open", onOpen);
    return () => window.removeEventListener("nexus-music-open", onOpen);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hear what the embedded player reports (which video, playing or paused) so the buttons and title stay in step
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== EMBED || e.source !== frameRef.current?.contentWindow || typeof e.data !== "string") return;
      let d: any; try { d = JSON.parse(e.data); } catch { return; }
      if (d?.event === "onError") {
        // YouTube refused this song here (removed, private, or the owner blocked playback on other sites): mark it, try another upload of the same song, then move on.
        if (queueRef.current[idxRef.current]) { void blockedHandlerRef.current(); return; }
        setPlaying(false);
        setMsg({ text: "YouTube will not play that video on other websites (its owner has blocked it). Pick another one." });
        return;
      }
      const info = d?.info; if (!info) return;
      if (typeof info.playerState === "number") {
        setPlaying(info.playerState === 1 || info.playerState === 3);
        if (info.playerState === 1) { skipRunRef.current = 0; }
        if (info.playerState === 0) {
          if (autoNextRef.current) stepRef.current(1);
          else setMsg({ text: "The song finished. Pick the next one from the list.", ok: true });
        }
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const send = (func: string, args: unknown[] = []) => {
    try { frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), EMBED); } catch { /* ignore */ }
  };
  const onFrameLoad = () => {
    try { frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), EMBED); } catch { /* ignore */ }
  };

  const toggle = () => {
    if (!started) return; if (playing) { send("pauseVideo"); setPlaying(false); } else { send("playVideo"); setPlaying(true); } };
  const step = (dir: 1 | -1) => {
    if (source.kind === "playlist") { send(dir === 1 ? "nextVideo" : "previousVideo"); return; }
    let to = idx + dir; while (to >= 0 && to < queue.length && blocked.includes(queue[to]!.id)) to += dir;   // blocked songs are passed over when you press next/previous
    if (to < 0 || to >= queue.length) { setMsg({ text: dir === 1 ? "That was the last playable song in the list. Pick another from the list, or search again." : "That is the first song in the list.", ok: true }); return; }
    setIdx(to); setStarted(true); setPlaying(true); setNonce((n) => n + 1);
  };
  stepRef.current = step;

  /* A song YouTube will not play here: 1) look for up to three other uploads of the same song that allow embedding, 2) if none work, move on to the next playable song (at most three in a row), 3) otherwise say so. */
  const handleBlocked = async () => {
    const q = queueRef.current, i = idxRef.current, t = q[i];
    if (!t || fbBusyRef.current) return;
    setBlocked((b) => (b.includes(t.id) ? b : [...b, t.id])); blockedRef.current = [...blockedRef.current, t.id]; setPlaying(false);
    let fb = fbRef.current;
    if (!fb || !fb.ids.includes(t.id)) {
      fb = { ids: [t.id], alts: [], n: 0, title: t.title }; fbRef.current = fb;
      if (t.title !== "YouTube video" && skipRunRef.current === 0) {        // only the song the person chose gets an alternate search, not every song we skip to
        fbBusyRef.current = true; setMsg({ text: `"${t.title.slice(0, 60)}" is blocked by its owner. Looking for another upload...`, ok: true });
        try {
          const base = cleanQuery(t.title.replace(/\(.*?\)|\[.*?\]/g, " "));
          const r = await fetch("/api/music/search?q=" + encodeURIComponent(cleanQuery(base + " lyrics")), { credentials: "include" });
          const d = await r.json().catch(() => ({}));
          if (r.ok && Array.isArray(d.results)) fb.alts = (d.results as Track[]).filter((x) => x && /^[\w-]{11}$/.test(x.id) && !blockedRef.current.includes(x.id) && !q.some((z) => z.id === x.id)).slice(0, 3);
        } catch { /* no alternates: fall through to skipping */ }
        fbBusyRef.current = false;
      }
    }
    if (queueRef.current[idxRef.current]?.id !== t.id) return;          // the person picked something else meanwhile
    if (fb.n < fb.alts.length) {
      const alt: Track = { ...fb.alts[fb.n]!, channel: "Another upload of " + fb.title.slice(0, 50) }; fb.n++; fb.ids.push(alt.id);
      setQueue((cur) => [...cur.slice(0, i + 1), alt, ...cur.slice(i + 1)]); setIdx(i + 1); setStarted(true); setPlaying(true); setNonce((n) => n + 1);
      setMsg({ text: `"${fb.title.slice(0, 60)}" is blocked, so I am trying another upload (${fb.n} of ${fb.alts.length}).`, ok: true });
      return;
    }
    if (source.kind === "queue" && skipRunRef.current < 3) {
      let j = i + 1; while (j < queueRef.current.length && blockedRef.current.includes(queueRef.current[j]!.id)) j++;
      if (j < queueRef.current.length) {
        skipRunRef.current++; setIdx(j); setStarted(true); setPlaying(true); setNonce((n) => n + 1);
        setMsg({ text: `"${t.title.slice(0, 60)}" cannot be played here and no other upload worked, so I skipped to the next song.`, ok: true });
        return;
      }
    }
    setMsg({ text: `"${t.title.slice(0, 60)}" cannot be played here, and I could not find another version that plays. Try searching the song name, pick a different song, or play your own audio file below.` });
  };
  blockedHandlerRef.current = handleBlocked;

  const pickFiles = (files: FileList | null) => {
    if (!files) return;
    const ok = Array.from(files).filter((f) => f.type.startsWith("audio/") && f.size <= 150 * 1024 * 1024).slice(0, 30);
    if (!ok.length) { setMsg({ text: "Choose audio files (mp3, m4a, wav or ogg, up to 150 MB each)." }); return; }
    local.forEach((t) => URL.revokeObjectURL(t.url));
    setLocal(ok.map((f) => ({ name: f.name.replace(/\.[^.]+$/, "").slice(0, 80), url: URL.createObjectURL(f) }))); setLidx(0);
    setStarted(false); setPlaying(false);
    setMsg({ text: `${ok.length} file${ok.length > 1 ? "s" : ""} loaded. They play only in your browser and are never uploaded.`, ok: true });
  };

  // Controls shared by the buttons' voice commands, the chat and spoken requests
  const volRef = useRef(100);
  const doControl = (op: string) => {
    switch (op) {
      case "pause": if (started) { send("pauseVideo"); setPlaying(false); } break;
      case "resume": if (started) { send("playVideo"); setPlaying(true); } break;
      case "stop": if (started) { setStarted(false); setPlaying(false); setMsg({ text: "Stopped. Pick a song to play again.", ok: true }); } break;
      case "mute": send("mute"); setMsg({ text: "Music muted.", ok: true }); break;
      case "unmute": send("unMute"); setMsg({ text: "Music unmuted.", ok: true }); break;
      case "volume-up": case "volume-down": {
        volRef.current = Math.max(0, Math.min(100, volRef.current + (op === "volume-up" ? 20 : -20)));
        send("unMute"); send("setVolume", [volRef.current]); setMsg({ text: `Music volume ${volRef.current}%.`, ok: true }); break; }
      case "next": step(1); break;
      case "previous": step(-1); break;
      case "cancel-search": searchSeq.current++; setBusy(false); setMsg({ text: "Search cancelled.", ok: true }); break;
    }
  };
  const ctlRef = useRef(doControl); ctlRef.current = doControl;
  const micOnRef = useRef<() => void>(() => {}); const micOffRef = useRef<() => void>(() => {});
  useEffect(() => {
    const onCtl = (e: Event) => ctlRef.current(String((e as CustomEvent).detail?.op ?? ""));
    window.addEventListener("nexus-music-ctl", onCtl);
    return () => window.removeEventListener("nexus-music-ctl", onCtl);
  }, []);
  const micOn = () => { wantRef.current = true; restartsRef.current = []; if (!recRef.current || !listening) startRef.current(); };
  useEffect(() => {
    const onMic = (e: Event) => {
      const op = (e as CustomEvent).detail?.op;
      if (op === "on") { setOpen(true); setCompact(false); setTimeout(() => micOnRef.current(), 300); }
      else if (op === "off") micOffRef.current();
    };
    window.addEventListener("nexus-music-mic", onMic);
    return () => window.removeEventListener("nexus-music-mic", onMic);
  }, []);
  const micOff = () => { wantRef.current = false; setListening(false); try { recRef.current?.stop(); } catch { /* ignore */ } setMsg({ text: "Microphone off. Tap the mic to turn it back on.", ok: true }); };
  micOnRef.current = micOn; micOffRef.current = micOff;
  const close = () => { wantRef.current = false; try { recRef.current?.abort(); } catch { /* ignore */ } setListening(false); setOpen(false); setStarted(false); setPlaying(false); };

  // Voice: say an artist, a song or a kind of music ("jazz", "songs by Queen"), or "pause", "next", "previous"
  const handleSpoken = (said: string) => {
    const t = said.toLowerCase().trim().replace(/[.,!?]/g, "");
    if (/^(stop listening|mic off|microphone off|turn off (the )?(mic|microphone)|stop (the )?mic|stop (the )?microphone)$/.test(t)) { micOff(); return; }
    // Shut the player down completely (also turns off its microphone). These are strict commands and are never searched for.
    if (/^(please )?(close|exit|quit|dismiss|leave|shut down|shut it down|shut off|shut it off|turn off|turn it off|switch off|switch it off|power off|go away|done|goodbye|bye|that is all|thats all|that's all)( (the |this )?(music )?(player|music|youtube|everything|it|window|box))?( please)?$/.test(t)
      || /\b(close|exit|quit|dismiss|shut down|shut off|turn off|switch off|power off)\b.{0,20}\b(player|music|youtube)\b/.test(t)) { close(); return; }
    if (/^(pause|pause music|be quiet)$/.test(t)) { doControl("pause"); return; }
    if (/^(stop|stop music|stop playing)$/.test(t)) { doControl("stop"); return; }
    if (/^(resume|continue|keep playing|play|unpause)$/.test(t)) { doControl("resume"); return; }
    if (/^(next|next song|skip|skip this|next track)$/.test(t)) { doControl("next"); return; }
    if (/^(previous|previous song|go back|last song|back)$/.test(t)) { doControl("previous"); return; }
    if (/^(mute|mute music|silence)$/.test(t)) { doControl("mute"); return; }
    if (/^(unmute|unmute music)$/.test(t)) { doControl("unmute"); return; }
    if (/^(louder|volume up|turn it up|turn the volume up)$/.test(t)) { doControl("volume-up"); return; }
    if (/^(quieter|softer|volume down|turn it down|turn the volume down)$/.test(t)) { doControl("volume-down"); return; }
    if (/^(cancel|cancel search|stop searching|never mind|nevermind)$/.test(t)) { doControl("cancel-search"); return; }
    const ctlAct = parseSiteCommands(said).actions.find((a) => a.type === "music-ctl") as { op: string } | undefined;
    if (ctlAct) { doControl(ctlAct.op); return; }
    if (parseSiteCommands(said).actions.some((a) => a.type === "music-player" && a.op === "close")) { close(); return; }
    // A command word is never a song name: do not search for it
    if (/^(stop|pause|mute|unmute|close|exit|quit|shut|turn|switch|cancel|resume|skip|next|previous|volume|louder|quieter|mic|microphone|listening|dismiss|leave|power|end)\b/.test(t)) {
      setMsg({ text: "I heard a command but could not match it. Try \"pause\", \"next song\", \"mute\" or \"close the player\"." }); return;
    }
    const act = parseSiteCommands(said).actions.find((a) => a.type === "music-search") as { query: string } | undefined;
    const q = cleanQuery(act ? act.query : t.replace(/^(please\s+)?(play|find|search for|put on|i want to hear|listen to)\s+/, "").replace(/^(some|any)\s+/, ""));
    if (q.length < 2) { setMsg({ text: "I did not catch that. Try saying an artist, a song, or a kind of music." }); return; }
    setQuery(q); setCompact(false); void runSearch(q, false);
  };
  const listen = () => {
    if (listening) { wantRef.current = false; setListening(false); try { recRef.current?.stop(); } catch { /* ignore */ } setMsg({ text: "Microphone off.", ok: true }); return; }
    wantRef.current = true; restartsRef.current = [];
    startRef.current();
  };
  // The mic stays on until the person turns it off; the browser ends each session after a few seconds, so restart quietly
  startRef.current = () => {
    const SR = (("SpeechRecognition" in window ? (window as any).SpeechRecognition : (window as any).webkitSpeechRecognition)) as (new () => any) | undefined;
    if (!SR) { wantRef.current = false; setMsg({ text: "Voice input is not supported in this browser. Chrome and Edge support it." }); return; }
    try {
      const r = new SR(); recRef.current = r;
      r.lang = "en-US"; r.interimResults = false; r.maxAlternatives = 1; r.continuous = true;
      r.onstart = () => { setListening(true); setMsg((m) => (m && /^(Heard|Searching|\d+ results)/.test(m.text) ? m : { text: "Listening... it stays on until you tap the mic again.", ok: true })); };
      r.onresult = (e: any) => {
        const last = e.results?.[e.results.length - 1]; if (!last?.isFinal) return;
        const said = String(last[0]?.transcript ?? "").trim(); if (!said) return;
        const t = said.toLowerCase().replace(/[.,!?]/g, "").trim();
        // While a song is playing the mic can hear it, so only act on clear commands
        const isCmd = /^(pause|stop|resume|continue|next|skip|previous|back|play|find|search|put on|listen to|songs? by|nexus|mute|unmute|louder|quieter|volume|turn|cancel|never mind|nevermind|mic|microphone|close|exit|quit|shut|switch|dismiss|leave|done|goodbye|bye|power|that)\b/.test(t) && t.split(" ").length <= 12;
        if (playingRef.current && !isCmd) return;
        setMsg({ text: `Heard: "${said.slice(0, 80)}"`, ok: true }); handleSpokenRef.current(said);
      };
      r.onerror = (e: any) => {
        const err = e?.error;
        if (err === "no-speech" || err === "aborted") return;
        wantRef.current = false; setListening(false);
        setMsg({ text: err === "not-allowed" || err === "service-not-allowed" ? "The microphone is blocked. Allow it for this site in your browser, then try again." : err === "audio-capture" ? "No microphone was found." : "Voice input hit a problem. You can type instead." });
      };
      r.onend = () => {
        if (!wantRef.current) { setListening(false); return; }
        const now = Date.now(); restartsRef.current = restartsRef.current.filter((x) => now - x < 8000); restartsRef.current.push(now);
        if (restartsRef.current.length > 8) { wantRef.current = false; setListening(false); setMsg({ text: "Voice input kept stopping, so I turned it off. Tap the mic to try again." }); return; }
        setTimeout(() => { if (wantRef.current) startRef.current(); else setListening(false); }, 300);
      };
      r.start();
    } catch { wantRef.current = false; setListening(false); setMsg({ text: "Could not start the microphone. You can type instead." }); }
  };
  const handleSpokenRef = useRef(handleSpoken); handleSpokenRef.current = handleSpoken;
  useEffect(() => { playingRef.current = started && playing; (window as any).__nexusMusicPlaying = started && playing; }, [started, playing]);
  useEffect(() => () => { wantRef.current = false; (window as any).__nexusMusicPlaying = false; }, []);
  useEffect(() => () => { try { recRef.current?.abort(); } catch { /* ignore */ } }, []);

  const cur = queue[idx];
  const src = (() => {
    if (!started) return "";
    const base = "autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1&origin=" + encodeURIComponent(window.location.origin);
    if (source.kind === "playlist") return `${EMBED}/embed/videoseries?list=${encodeURIComponent(source.list)}&${base}`;
    if (!cur) return "";
    return `${EMBED}/embed/${cur.id}?${base}`;          // one song at a time: the next song is always your choice
  })();

  return (
    <>
      <button className={`nx-music-fab${started && playing ? " on" : ""}`} onClick={() => setOpen((o) => !o)} aria-label={open ? "Hide music player" : "Open music player"} aria-expanded={open}>♪</button>
      {open && (
        <section className="nx-music" role="region" aria-label="Music player">
          <div className="nx-music-head">
            <b>♪ Music</b>
            <button onClick={() => setCompact((c) => !c)} aria-label={compact ? "Show search and results" : "Hide search and results"} title={compact ? "Show search" : "Hide search"}>{compact ? "▴" : "▾"}</button>
            <button onClick={close} aria-label="Close player and stop music" title="Close and stop">✕</button>
          </div>
          <div className="nx-music-body">
            {src ? <div className="nx-music-video">
              {src ? (
                <iframe key={nonce} ref={frameRef} src={src} onLoad={onFrameLoad} title="YouTube music player"
                  allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin"
                  sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox" />
              ) : (
                null
              )}
            </div> : <p className="nx-music-note">Search for an artist, band or song, or paste a YouTube link, then pick a result to play.</p>}
            {started && (
              <div className="nx-music-now">
                <strong>{source.kind === "playlist" ? "YouTube playlist" : cur?.title ?? "Playing"}</strong>
                <span>{source.kind === "playlist" ? "From the link you pasted" : cur?.channel}</span>
                {source.kind !== "playlist" && cur?.id && (
                  <a className="nx-music-link" href={`https://www.youtube.com/watch?v=${cur.id}`} target="_blank" rel="noopener noreferrer">Video not loading? Open it on YouTube</a>
                )}
              </div>
            )}
            {local.length > 0 && (
              <div className="nx-music-local">
                <strong>{local[lidx]?.name}</strong>
                <audio ref={audioRef} src={local[lidx]?.url} controls autoPlay onEnded={() => setLidx((n) => (n + 1 < local.length ? n + 1 : n))} />
                {local.length > 1 && <ul>{local.map((t, i) => <li key={t.url}><button className={i === lidx ? "cur" : ""} onClick={() => setLidx(i)}>{t.name}</button></li>)}</ul>}
              </div>
            )}
            <div className="nx-music-ctl">
              <button onClick={() => step(-1)} disabled={!started || (source.kind === "queue" && idx <= 0)} aria-label="Previous">⏮</button>
              <button onClick={toggle} disabled={!started} aria-label={playing ? "Pause" : "Play"}>{playing ? "⏸" : "▶"}</button>
              <button onClick={() => step(1)} disabled={!started || (source.kind === "queue" && idx >= queue.length - 1)} aria-label="Next song">⏭</button>
            </div>
            {!compact && (
              <>
                <form className="nx-music-form" onSubmit={submit}>
                  <input value={query} onChange={(e) => setQuery(e.target.value.slice(0, 200))} placeholder="Artist, band, song, or a YouTube link" aria-label="Search for music or paste a YouTube link" maxLength={200} autoComplete="off" />
                  {canListen && <button type="button" className={`nx-music-mic${listening ? " live" : ""}`} onClick={listen} aria-label={listening ? "Stop listening" : "Speak to search for music"} aria-pressed={listening} title="Speak">{listening ? "●" : "🎤"}</button>}
                  <button type="submit" disabled={busy}>{busy ? "..." : "Search"}</button>
                </form>
                {msg && <p className={`nx-music-msg${msg.ok ? " ok" : ""}`} role="status">{msg.text}{msg.href && <> <a className="nx-music-link" href={msg.href} target="_blank" rel="noopener noreferrer">{msg.hrefText}</a></>}</p>}
                <label className="nx-music-file">Play my own audio file<input type="file" accept="audio/*" multiple onChange={(e) => { pickFiles(e.target.files); e.target.value = ""; }} /></label>
                {queue.length > 0 && (
                  <ul className="nx-music-list" ref={listRef}>
                    {queue.map((t, i) => (
                      <li key={t.id + i}>
                        <button className={(started && source.kind === "queue" && i === idx ? "cur" : "") + (blocked.includes(t.id) ? " bad" : "")} onClick={() => play(queue, i)} aria-label={`Play ${t.title} by ${t.channel}${blocked.includes(t.id) ? " (blocked by its owner)" : ""}`}>
                          {t.thumb && <img src={t.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                          <div><b>{t.title}</b><small>{blocked.includes(t.id) ? "Blocked by its owner - cannot play here" : t.channel}</small></div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {queue.length > 1 && (
                  <label className="nx-music-auto"><input type="checkbox" checked={autoNext} onChange={(e) => setAutoNext(e.target.checked)} /> Play the next song automatically</label>
                )}
                <p className="nx-music-note">Plays through YouTube's privacy-enhanced player. Results are songs YouTube allows to be embedded. If one is blocked, I try another upload, then skip to the next song.</p>
              </>
            )}
          </div>
        </section>
      )}
    </>
  );
}
