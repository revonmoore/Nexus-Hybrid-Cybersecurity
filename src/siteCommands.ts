/* Natural-language website control. Pure functions only: no DOM access here.
   A command can only trigger one of the actions listed in SiteAction. Nothing here can reach the
   operating system, files, or other applications. */

export type PageId =
  | "home" | "about" | "tech" | "cyber" | "network" | "database"
  | "threat" | "architecture" | "botnet" | "ddos" | "xss" | "avatar" | "models"
  | "platform" | "monitor" | "paper" | "film";

export type SiteAction =
  | { type: "background-color"; color: string; label: string }
  | { type: "background-image"; label: string }
  | { type: "text-size"; direction: "up" | "down" }
  | { type: "theme"; id: string; label: string }
  | { type: "music"; op: "play" | "pause" | "change" }
  | { type: "music-search"; query: string }
  | { type: "music-player"; op: "open" | "close" }
  | { type: "mic"; target: "chat" | "player"; op: "on" | "off" }
  | { type: "music-ctl"; op: "pause" | "resume" | "stop" | "mute" | "unmute" | "next" | "previous" | "cancel-search" | "volume-up" | "volume-down" }
  | { type: "video"; op: "play" | "stop" }
  | { type: "products"; query: string; maxPrice: number | null }
  | { type: "navigate"; page: PageId; label: string }
  | { type: "reset" };

export const COLORS: Record<string, string> = {
  "dark blue": "#0a1f4d", navy: "#0a1f4d", blue: "#14407f", "light blue": "#3b82c4",
  red: "#7a1620", "dark red": "#4d0d14", green: "#0f5a34", "dark green": "#0a3b22",
  purple: "#3d1a78", violet: "#3d1a78", black: "#05060a", gray: "#2a2f3a", grey: "#2a2f3a",
  teal: "#0d5c63", orange: "#8a4310", pink: "#8a2a5b", brown: "#4a2c17", white: "#f2f5fa",
};

const PAGES: { id: PageId; label: string; words: string[] }[] = [
  { id: "home", label: "Home", words: ["home", "home page", "main page", "start page"] },
  { id: "about", label: "About Me", words: ["about me", "about page", "about"] },
  { id: "tech", label: "Technology Interests", words: ["technology interests", "tech interests", "technology page", "tech page"] },
  { id: "cyber", label: "Cybersecurity Awareness", words: ["cybersecurity learning", "cybersecurity awareness", "cybersecurity section", "cybersecurity page", "learning section", "cyber awareness"] },
  { id: "network", label: "Network Security Dashboard", words: ["network security dashboard", "security dashboard", "network dashboard", "security monitoring", "dashboard"] },
  { id: "database", label: "Network Operations", words: ["network operations", "operations center", "operations centre"] },
  { id: "threat", label: "Threat Modeling", words: ["threat modeling", "threat model"] },
  { id: "architecture", label: "Secure Architecture", words: ["secure architecture", "architecture"] },
  { id: "botnet", label: "Botnet Detection", words: ["botnet detection", "botnet"] },
  { id: "ddos", label: "DoS/DDoS Detection", words: ["ddos detection", "dos detection", "ddos page", "dos ddos", "ddos module", "availability"] },
  { id: "models", label: "Model Comparison", words: ["model comparison", "compare models", "models page", "machine learning models"] },
  { id: "xss", label: "XSS Security Lab", words: ["xss lab", "xss security lab", "xss page", "cross site scripting lab"] },
  { id: "platform", label: "Live Console", words: ["live console", "live operations console", "operations console", "console"] },
  { id: "monitor", label: "Network Monitor", words: ["network monitor"] },
  { id: "paper", label: "Research Paper", words: ["research paper"] },
  { id: "film", label: "The Last Lantern Film", words: ["the last lantern", "last lantern"] },
  { id: "avatar", label: "Digital Assistant", words: ["digital person", "digital assistant", "digital human", "avatar", "virtual assistant"] },
];

const THEMES: Record<string, string> = {
  aurora: "aurora", cyber: "cyber", void: "void", inferno: "inferno", neon: "neon", crimson: "crimson", cosmic: "cosmic",
  neoncity: "neoncity", "neon city": "neoncity", cyberpunk: "neoncity", wing: "wing", "star fox": "wing", starfox: "wing", galactic: "galactic", "star wars": "galactic", arrakis: "arrakis", dune: "arrakis", grimdark: "grimdark", warhammer: "grimdark", armor: "armor", armored: "armor", "iron man": "armor", gotham: "gotham", batman: "gotham", "dark knight": "gotham",
};

export interface Product { name: string; category: string; price: number; note: string }
export const CATALOG: Product[] = [
  { name: "StudentBook 14 Laptop", category: "laptop", price: 649, note: "Everyday coursework, 8 GB memory" },
  { name: "SecureBook Ultrabook 14", category: "laptop", price: 899, note: "Hardware TPM, fingerprint sign-in" },
  { name: "DevStation 16 Laptop", category: "laptop", price: 1299, note: "Virtual-machine lab ready, 32 GB memory" },
  { name: "USB-C Security Key (FIDO2)", category: "security key", price: 29, note: "Phishing-resistant sign-in" },
  { name: "Security Key Duo Bundle", category: "security key", price: 55, note: "Primary key plus a backup" },
  { name: "Password Manager (1 year)", category: "software", price: 36, note: "Unique password for every account" },
  { name: "Home Router WPA3", category: "networking", price: 129, note: "WPA3, automatic firmware updates" },
  { name: "Encrypted Backup SSD 1 TB", category: "storage", price: 89, note: "Offline copy for the 3-2-1 backup rule" },
  { name: "Webcam Privacy Cover (3 pack)", category: "accessory", price: 5, note: "Simple physical privacy control" },
];

export function filterProducts(query: string, maxPrice: number | null): Product[] {
  const q = query.toLowerCase().trim();
  const words = q.split(/\s+/).filter(w => w.length > 2 && !["the", "for", "and", "available", "products", "product", "all", "show", "find"].includes(w));
  return CATALOG.filter(p => {
    if (maxPrice !== null && p.price > maxPrice) return false;
    if (!words.length) return true;
    const hay = (p.name + " " + p.category + " " + p.note).toLowerCase();
    return words.some(w => hay.includes(w.replace(/s$/, "")));
  });
}

const norm = (s: string) => s.toLowerCase().replace(/[^\w\s$']/g, " ").replace(/\s+/g, " ").trim();

function pageFrom(clause: string): { id: PageId; label: string } | null {
  let best: { id: PageId; label: string; len: number } | null = null;
  for (const p of PAGES) for (const w of p.words) {
    if (new RegExp(`\\b${w}\\b`).test(clause) && (!best || w.length > best.len)) best = { id: p.id, label: p.label, len: w.length };
  }
  return best;
}

const MUSIC_GENERIC = /^(some |any |a |the |my |more )?(music|songs?|tracks?|tunes?|audio|sound|sounds|something|anything|it|that|this|again|next|previous|background music|relaxing music|chill music|something relaxing)$/;
const MUSIC_NOT = /\b(video|film|movie|game|games|demo|attack|defend|console|monitor|lab|page|theme|background|tone|ambient|synth|generator|dashboard|lantern)\b/;
function parseMusicSearch(c: string): string | null {
  const yt = /\b(youtube|you tube)\b/.test(c);
  if (MUSIC_NOT.test(c) && !yt) return null;
  const tidy = (s: string) => s.replace(/^(some|any|a|the|more)\b\s*/, "").replace(/\b(please|now|for me|on youtube|from youtube|in youtube|on you tube)\b/g, " ").replace(/\s+/g, " ").trim();
  let m = c.match(/\b(?:play|put on|find|search(?: for)?|look up|listen to|queue|i want to hear|i wanna hear|let me hear)\s+(?:me\s+)?(?:some\s+|any\s+|a\s+|the\s+)?(?:songs?|music|tracks?|tunes?|albums?|playlist|hits|something|anything)?\s*(?:by|from|of)\s+(.{2,60})$/);
  if (m) { const q = tidy(m[1]); return q.length >= 2 ? q : null; }
  m = c.match(/\b(?:search|find|look up)\s+(?:youtube|you tube)\s+(?:for\s+)?(.{2,60})$/) || c.match(/^(?:youtube|you tube)\s+(.{2,60})$/);
  if (m) { const q = tidy(m[1]); return q.length >= 2 ? q : null; }
  m = c.match(/^(?:please\s+)?(?:play|put on|listen to)\s+(.{2,60})$/);
  if (m) { const q = tidy(m[1]); if (q.length >= 2 && !MUSIC_GENERIC.test(q)) return q; }
  return null;
}

// Controls for the YouTube music player: "pause the music", "mute the song", "skip this song", "stop searching", "turn the music down"
type MusicCtl = Extract<SiteAction, { type: "music-ctl" }>["op"];
function parseMusicCtl(c: string): MusicCtl | null {
  if (/\b(stop|cancel|quit|abort|end)\b.{0,15}\b(search|searching|searches)\b/.test(c)) return "cancel-search";
  if (!/\b(music|song|songs|track|player|youtube|playing)\b/.test(c)) return null;
  if (/\bunmute\b/.test(c)) return "unmute";
  if (/\b(mute|silence)\b/.test(c)) return "mute";
  if (/\blouder\b|\b(volume|turn|make)\b.*\b(up|higher)\b/.test(c)) return "volume-up";
  if (/\bquieter\b|\bsofter\b|\b(volume|turn|make)\b.*\b(down|lower)\b/.test(c)) return "volume-down";
  if (/\b(next|skip)\b/.test(c)) return "next";
  if (/\b(previous|go back|last (song|track))\b/.test(c)) return "previous";
  if (/\b(resume|unpause|continue|keep playing)\b/.test(c)) return "resume";
  if (/\bpause\b/.test(c)) return "pause";
  if (/\b(stop|end)\b/.test(c)) return "stop";
  return null;
}

// "turn on the mic", "turn on the microphone for the music player", "stop listening", "turn off the mic"
function parseMic(c: string): { target: "chat" | "player"; op: "on" | "off" } | null {
  if (!(/\b(mic|microphone|mike|voice input)\b/.test(c) || /\blistening\b(?!\s+to)/.test(c))) return null;
  const off = /\b(turn off|switch off|shut off|stop|disable|close|kill|end|mute)\b/.test(c);
  const on = /\b(turn on|switch on|start|enable|activate|open|use|begin|fire up)\b/.test(c);
  if (!off && !on) return null;
  return { target: /\b(music|player|song|songs|youtube)\b/.test(c) ? "player" : "chat", op: off && !on ? "off" : "on" };
}

function parseClause(c: string): SiteAction | null {
  const mic = parseMic(c);
  if (mic) return { type: "mic", ...mic };
  // reset
  if (/\b(restore|reset|revert|undo)\b.*\b(appearance|original|default|website|site|look|everything|settings)\b/.test(c) || /\bback to (normal|default|original)\b/.test(c)) return { type: "reset" };

  // The Last Lantern film (and "the AI movie") is a page, not the demo video player
  if (/\b(last lantern|lantern|ai movie|ai film|ai video|short film|animated film|the film|the movie)\b/.test(c) && /\b(open|go to|take me|show|watch|play|see|view|bring|visit|navigate|head|launch|start|pull up)\b/.test(c) && !/\b(stop|pause|close|hide|end)\b/.test(c))
    return { type: "navigate", page: "film", label: "The Last Lantern Film" };

  // background colour / image
  if (/\b(background|backdrop)\b/.test(c)) {
    if (/\b(computer security|cyber ?security|security)\b.*\b(image|picture|photo|pattern)\b|\b(image|picture|pattern)\b.*\bsecurity\b/.test(c)) return { type: "background-image", label: "computer security pattern" };
    const names = Object.keys(COLORS).sort((a, b) => b.length - a.length);
    for (const n of names) if (new RegExp(`\\b${n}\\b`).test(c)) return { type: "background-color", color: COLORS[n], label: n };
  }

  // text size
  if (/\b(text|font|words|writing|letters|everything)\b.*\b(larger|bigger|big|increase|grow)\b|\b(larger|bigger|increase|enlarge|zoom in)\b.*\b(text|font)\b|\bzoom in\b/.test(c)) return { type: "text-size", direction: "up" };
  if (/\b(text|font|words|writing|letters)\b.*\b(smaller|small|decrease|shrink)\b|\b(smaller|decrease|reduce|shrink)\b.*\b(text|font)\b|\bzoom out\b/.test(c)) return { type: "text-size", direction: "down" };

  // dark mode / themes
  if (/\bdark mode\b/.test(c)) return { type: "theme", id: "void", label: "dark mode" };
  const t = c.match(/\b(?:switch|change|set|use|apply)\b.*\b(aurora|cyber|void|inferno|neon|crimson|cosmic|neon city|neoncity|cyberpunk|wing|star ?fox|galactic|star wars|arrakis|dune|grimdark|warhammer|armored|iron man|gotham|batman|dark knight)\b.*\btheme\b|\b(aurora|cyber|void|inferno|neon|crimson|cosmic|neon city|neoncity|cyberpunk|wing|star ?fox|galactic|star wars|arrakis|dune|grimdark|warhammer|armored|iron man|gotham|batman|dark knight) theme\b/);
  if (t) { const id = THEMES[(t[1] || t[2]).replace("starfox","star fox")]; return { type: "theme", id, label: id + " theme" }; }

  // open or close the floating music player itself
  // Shutting it down completely (these never become a song search): close, exit, quit, shut down, turn off, switch off, dismiss
  if (/\b(close|hide|turn off|switch off|power off|shut down|shut off|shut|exit|quit|leave|dismiss|kill|end|get rid of)\b.{0,20}\b(music player|youtube player|youtube music|jukebox|music box|music widget|music app|player|music|songs?)\b/.test(c) && !/\b(open|start|turn on)\b/.test(c)) return { type: "music-player", op: "close" };
  const mp = c.match(/\b(open|show|launch|start|bring up|pull up|display|turn on)\b.{0,25}\b(music player|youtube player|youtube music|jukebox|music box|music widget|music app)\b/);
  const mp2 = !mp && c.match(/^(?:please\s+)?(open|show|launch|bring up|pull up)\s+(?:me\s+)?(?:the\s+|my\s+)?(?:music|songs)(?:\s+please)?$/);
  if (mp2 || mp) return { type: "music-player", op: "open" };

  const ctl = parseMusicCtl(c);
  if (ctl) return { type: "music-ctl", op: ctl };

  // play an artist, band or song from YouTube in the music player
  const ms = parseMusicSearch(c);
  if (ms) return { type: "music-search", query: ms };

  // music
  if (/\b(music|song|soundtrack|audio)\b/.test(c)) {
    if (/\b(pause|stop|mute|turn off|silence|quiet)\b/.test(c)) return { type: "music", op: "pause" };
    if (/\b(change|switch|different|another|next)\b/.test(c)) return { type: "music", op: "change" };
    if (/\b(play|start|put on|turn on|resume|begin)\b/.test(c)) return { type: "music", op: "play" };
  }

  // video
  if (/\b(video|film|movie|clip|training)\b/.test(c)) {
    if (/\b(stop|close|pause|hide|end)\b/.test(c)) return { type: "video", op: "stop" };
    if (/\b(play|show|watch|start|open|run|launch)\b/.test(c)) return { type: "video", op: "play" };
  }

  // shopping (demonstration catalog only)
  if (/\b(products?|catalog|catalogue|shop|store|laptops?|security keys?|router|ssd|password manager)\b/.test(c) && /\b(show|find|list|see|browse|search|available|looking|get me|what)\b/.test(c)) {
    const m = c.match(/\b(?:under|below|less than|cheaper than|up to|max(?:imum)?|within)\s*\$?\s*(\d[\d,]*)/);
    const maxPrice = m ? Number(m[1].replace(/,/g, "")) : null;
    const kind = c.match(/\b(laptops?|security keys?|router|ssd|backup|password manager|webcam|storage|networking|software)\b/);
    return { type: "products", query: kind ? kind[1] : "", maxPrice };
  }

  // navigation
  if (/\b(open|go to|take me|navigate|bring up|visit|switch to|show me|show)\b/.test(c)) {
    const pg = pageFrom(c);
    if (pg && !/\b(what is|what are|explain|tell me about|how does)\b/.test(c)) return { type: "navigate", page: pg.id, label: pg.label };
  }
  return null;
}

export interface ParsedCommands { actions: SiteAction[]; rest: string }

export function parseSiteCommands(raw: string): ParsedCommands {
  raw = raw.replace(/(\d),(\d{3})/g, "$1$2");
  const q = norm(raw);
  // Split into clauses on commas, "and", "then", ";" and sentence ends.
  const clauses = raw.split(/[,;.!?]|\band then\b|\bthen\b|\band\b(?=\s+(?:play|pause|stop|show|open|change|set|make|switch|restore|reset|find|take|go|turn|teach|explain|tell))/i)
    .map(s => norm(s)).filter(Boolean);
  const actions: SiteAction[] = [];
  const rest: string[] = [];
  for (const c of clauses) {
    const a = parseClause(c);
    if (a) actions.push(a);
    else if (!/^(hello|hi|hey|please|ok|okay|thanks|thank you)$/.test(c)) rest.push(c.replace(/^(hello|hi|hey|please)\s+/, ""));
  }
  if (!actions.length) return { actions: [], rest: q };
  return { actions, rest: rest.join(" and ").trim() };
}

export function describeAction(a: SiteAction): string {
  switch (a.type) {
    case "background-color": return `background changed to ${a.label}`;
    case "background-image": return `background set to a ${a.label}`;
    case "text-size": return a.direction === "up" ? "text made larger" : "text made smaller";
    case "theme": return `switched to ${a.label}`;
    case "mic": return `turning the microphone ${a.op}${a.target === "player" ? " for the music player" : ""}`;
    case "music-ctl": return ({ pause: "pausing the music", resume: "resuming the music", stop: "stopping the music", mute: "muting the music", unmute: "unmuting the music", next: "skipping to the next song", previous: "going back a song", "cancel-search": "cancelling the search", "volume-up": "turning the music up", "volume-down": "turning the music down" } as Record<string, string>)[a.op] ?? "controlling the music";
    case "music-player": return a.op === "open" ? "opening the music player" : "closing the music player";
    case "music-search": return `searching YouTube for "${a.query}"`;
    case "music": return a.op === "play" ? "music started" : a.op === "pause" ? "music paused" : "music changed";
    case "video": return a.op === "play" ? "video opened" : "video closed";
    case "products": {
      const n = filterProducts(a.query, a.maxPrice).length;
      return `showing ${n} sample product${n === 1 ? "" : "s"}${a.maxPrice !== null ? ` under $${a.maxPrice.toLocaleString("en-US")}` : ""}`;
    }
    case "navigate": return `opened ${a.label}`;
    case "reset": return "original appearance restored";
  }
}
