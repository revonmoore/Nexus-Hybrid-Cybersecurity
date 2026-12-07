import { useCallback, useEffect, useRef, useState } from "react";
import { parseSiteCommands } from "./siteCommands";
import { TRACKS, createPlayer, type Player } from "./Soundtrack";
import "./music.css";

/* Floating music player. Search by artist, band or song (the server asks YouTube), or paste a YouTube link.
   Playback uses YouTube's privacy-enhanced embedded player (youtube-nocookie.com) inside a sandboxed frame.
   No YouTube script is loaded into this page; the player is steered with postMessage. */

type Track = { id: string; title: string; channel: string; thumb?: string };
type Source = { kind: "queue" } | { kind: "playlist"; list: string };

const EMBED = "https://www.youtube-nocookie.com";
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
  const [listening, setListening] = useState(false);
  // Nexus Soundtrack (original instrumental pieces composed in code)
  const [blocked, setBlocked] = useState<string[]>([]);           // songs YouTube refused to play here; marked in the list, never skipped for you
  const [autoNext, setAutoNext] = useState(false);                // off by default: the person chooses the next song
  const queueRef = useRef<Track[]>([]); const idxRef = useRef(0); const autoNextRef = useRef(false); const stepRef = useRef<(d: 1 | -1) => void>(() => {});
  const [ownKey, setOwnKey] = useState<string | null>(null);
  const [ownPlaying, setOwnPlaying] = useState(false);
  const ownRef = useRef<Player | null>(null);
  const ownKeyRef = useRef<string | null>(null);
  ownKeyRef.current = ownKey; queueRef.current = queue; idxRef.current = idx; autoNextRef.current = autoNext;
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
      if (Array.isArray(s.queue)) setQueue(s.queue.filter((t: Track) => t && /^[\w-]{11}$/.test(t.id)).slice(0, 12));
      if (typeof s.query === "string") setQuery(s.query.slice(0, 80));
    } catch { /* ignore */ }
  }, []);
  useEffect(() => { try { sessionStorage.setItem(STORE, JSON.stringify({ queue, query })); } catch { /* ignore */ } }, [queue, query]);

  const stopOwn = useCallback(() => { ownRef.current?.stop(); setOwnKey(null); setOwnPlaying(false); }, []);
  const playOwn = useCallback((key?: string) => {
    const track = TRACKS.find((t) => t.key === key) ?? TRACKS[0]!;
    if (!ownRef.current) ownRef.current = createPlayer(() => {
      // next piece when one finishes
      const at = TRACKS.findIndex((t) => t.key === ownKeyRef.current);
      const nx = TRACKS[(at + 1) % TRACKS.length]!;
      ownRef.current?.play(nx.key); setOwnKey(nx.key); setOwnPlaying(true);
    });
    setStarted(false); setPlaying(false);          // the YouTube player and the soundtrack never play together
    ownRef.current.play(track.key); setOwnKey(track.key); setOwnPlaying(true);
    setMsg(null);
  }, []);

  const play = useCallback((list: Track[], at: number) => {
    stopOwn();
    setQueue(list); setIdx(at); setSource({ kind: "queue" }); setStarted(true); setPlaying(true); setNonce((n) => n + 1);
  }, [stopOwn]);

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
      const results: Track[] = (Array.isArray(d.results) ? d.results : []).filter((t: Track) => t && /^[\w-]{11}$/.test(t.id)).slice(0, 12);
      if (!results.length) { setMsg({ text: `Nothing playable found for "${q}". Try another spelling or a song title.` }); return; }
      setQueue(results);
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
      if (link.list && !link.video) { stopOwn(); setQueue([]); setSource({ kind: "playlist", list: link.list }); setStarted(true); setPlaying(true); setNonce((n) => n + 1); return; }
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
        // YouTube refused this song here (removed, private, or the owner blocked playback on other sites). Mark it and let the person pick another.
        const id = queueRef.current[idxRef.current]?.id;
        if (id) setBlocked((b) => (b.includes(id) ? b : [...b, id]));
        setPlaying(false);
        setMsg({ text: "YouTube will not play that song on other websites (its owner has blocked it). It is marked in the list. Pick another one." });
        return;
      }
      const info = d?.info; if (!info) return;
      if (typeof info.playerState === "number") {
        setPlaying(info.playerState === 1 || info.playerState === 3);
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
    if (ownKey) { if (ownPlaying) { ownRef.current?.pause(); setOwnPlaying(false); } else { ownRef.current?.resume(); setOwnPlaying(true); } return; }
    if (!started) return; if (playing) { send("pauseVideo"); setPlaying(false); } else { send("playVideo"); setPlaying(true); } };
  const step = (dir: 1 | -1) => {
    if (ownKey) { const at = TRACKS.findIndex((t) => t.key === ownKey); playOwn(TRACKS[(at + dir + TRACKS.length) % TRACKS.length]!.key); return; }
    if (source.kind === "playlist") { send(dir === 1 ? "nextVideo" : "previousVideo"); return; }
    let to = idx + dir; while (to >= 0 && to < queue.length && blocked.includes(queue[to]!.id)) to += dir;   // blocked songs are passed over when you press next/previous
    if (to < 0 || to >= queue.length) { setMsg({ text: dir === 1 ? "That was the last playable song in the list. Pick another from the list, or search again." : "That is the first song in the list.", ok: true }); return; }
    setIdx(to); setStarted(true); setPlaying(true); setNonce((n) => n + 1);
  };
  stepRef.current = step;
  const close = () => { stopOwn(); wantRef.current = false; try { recRef.current?.abort(); } catch { /* ignore */ } setListening(false); setOpen(false); setStarted(false); setPlaying(false); };

  // Voice: say an artist, a song or a kind of music ("jazz", "songs by Queen"), or "pause", "next", "previous"
  const handleSpoken = (said: string) => {
    const t = said.toLowerCase().trim().replace(/[.,!?]/g, "");
    if (/^(pause|stop|stop music|pause music|be quiet)$/.test(t)) { if (started) { send("pauseVideo"); setPlaying(false); } return; }
    if (/^(resume|continue|keep playing|play|unpause)$/.test(t)) { if (started) { send("playVideo"); setPlaying(true); } return; }
    if (/^(next|next song|skip|skip this|next track)$/.test(t)) { step(1); return; }
    if (/^(previous|previous song|go back|last song|back)$/.test(t)) { step(-1); return; }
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
        const isCmd = /^(pause|stop|resume|continue|next|skip|previous|back|play|find|search|put on|listen to|songs? by|nexus)\b/.test(t) && t.split(" ").length <= 12;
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
  useEffect(() => { playingRef.current = (started && playing) || ownPlaying; (window as any).__nexusMusicPlaying = (started && playing) || ownPlaying; }, [started, playing, ownPlaying]);
  useEffect(() => () => { wantRef.current = false; (window as any).__nexusMusicPlaying = false; ownRef.current?.stop(); }, []);
  // "play the Nexus soundtrack" / "play Night Watch" from the chat or a voice command
  useEffect(() => {
    const onOwn = (e: Event) => { const key = (e as CustomEvent).detail?.key; setOpen(true); setCompact(false); playOwn(typeof key === "string" ? key : undefined); };
    window.addEventListener("nexus-music-own", onOwn);
    return () => window.removeEventListener("nexus-music-own", onOwn);
  }, [playOwn]);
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
            <div className="nx-music-video">
              {ownKey ? (
                <div className="nx-music-own" aria-live="polite">
                  <div className={`nx-eq${ownPlaying ? " on" : ""}`} aria-hidden="true"><i /><i /><i /><i /><i /></div>
                  <strong>{TRACKS.find((t) => t.key === ownKey)?.title}</strong>
                  <span>{TRACKS.find((t) => t.key === ownKey)?.mood}</span>
                </div>
              ) : src ? (
                <iframe key={nonce} ref={frameRef} src={src} onLoad={onFrameLoad} title="YouTube music player"
                  allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin"
                  sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox" />
              ) : (
                <div className="nx-music-empty">Search for an artist, band or song, or paste a YouTube link, then pick a result to play.</div>
              )}
            </div>
            {started && !ownKey && (
              <div className="nx-music-now">
                <strong>{source.kind === "playlist" ? "YouTube playlist" : cur?.title ?? "Playing"}</strong>
                <span>{source.kind === "playlist" ? "From the link you pasted" : cur?.channel}</span>
              </div>
            )}
            <div className="nx-music-ctl">
              <button onClick={() => step(-1)} disabled={!ownKey && (!started || (source.kind === "queue" && idx <= 0))} aria-label="Previous">⏮</button>
              <button onClick={toggle} disabled={!ownKey && !started} aria-label={(ownKey ? ownPlaying : playing) ? "Pause" : "Play"}>{(ownKey ? ownPlaying : playing) ? "⏸" : "▶"}</button>
              <button onClick={() => step(1)} disabled={!ownKey && (!started || (source.kind === "queue" && idx >= queue.length - 1))} aria-label="Next song">⏭</button>
            </div>
            {!compact && (
              <>
                <div className="nx-music-own-list" role="group" aria-label="Nexus Soundtrack">
                  <p className="nx-music-h">Nexus Soundtrack <small>original, no lyrics</small></p>
                  {TRACKS.map((t) => (
                    <button key={t.key} className={ownKey === t.key ? "cur" : ""} onClick={() => playOwn(t.key)} aria-label={`Play ${t.title}`}>
                      <b>{t.title}</b><small>{t.mood}</small>
                    </button>
                  ))}
                </div>
                <form className="nx-music-form" onSubmit={submit}>
                  <input value={query} onChange={(e) => setQuery(e.target.value.slice(0, 200))} placeholder="Artist, band, song, or a YouTube link" aria-label="Search for music or paste a YouTube link" maxLength={200} autoComplete="off" />
                  {canListen && <button type="button" className={`nx-music-mic${listening ? " live" : ""}`} onClick={listen} aria-label={listening ? "Stop listening" : "Speak to search for music"} aria-pressed={listening} title="Speak">{listening ? "●" : "🎤"}</button>}
                  <button type="submit" disabled={busy}>{busy ? "..." : "Search"}</button>
                </form>
                {msg && <p className={`nx-music-msg${msg.ok ? " ok" : ""}`} role="status">{msg.text}{msg.href && <> <a className="nx-music-link" href={msg.href} target="_blank" rel="noopener noreferrer">{msg.hrefText}</a></>}</p>}
                {queue.length > 0 && (
                  <ul className="nx-music-list">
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
                <p className="nx-music-note">Plays through YouTube's privacy-enhanced player. Results are songs YouTube allows to be embedded.</p>
              </>
            )}
          </div>
        </section>
      )}
    </>
  );
}
