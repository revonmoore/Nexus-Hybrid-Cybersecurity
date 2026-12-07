/* Voice understanding for the NEXUS assistant. Takes what a person said in ordinary speech
   ("I'm looking for something to play", "take me to the live traffic", "where can I learn about phishing")
   and works out where they want to go. Pure functions, no DOM access. Only the listed site pages and
   chat controls can be triggered. */

export type VPage = "home" | "about" | "tech" | "cyber" | "database" | "threat" | "architecture" | "botnet" | "ddos" | "xss" | "avatar" | "models" | "monitor" | "platform" | "paper" | "film";
export type VoiceResult =
  | { kind: "nav"; page: VPage; label: string; say: string; confidence: number; score: number }
  | { kind: "cmd"; cmd: "mute" | "unmute" | "scroll-down" | "scroll-up" | "top" | "close" | "stop"; say: string }
  | { kind: "ask"; say: string; options: { label: string; page: VPage }[] };

type Dest = { page: VPage; label: string; blurb: string; w: [string, number][] };
const DEST: Dest[] = [
  { page: "home", label: "Home", blurb: "the front page", w: [["home page", 3], ["homepage", 3], ["main page", 3], ["landing page", 3], ["front page", 3], ["start over", 2], ["home", 2], ["beginning", 1]] },
  { page: "platform", label: "Live Console", blurb: "live traffic, alerts and the incident feed", w: [["live console", 4], ["console", 3], ["live traffic", 3], ["real time", 2], ["realtime", 2], ["live data", 3], ["packets", 2], ["traffic", 1.5], ["network dashboard", 3], ["security dashboard", 3], ["dashboard", 2], ["live feed", 3], ["what is happening on the network", 3], ["alerts", 1.5]] },
  { page: "monitor", label: "Network Monitor", blurb: "the network map and service health", w: [["network monitor", 4], ["monitor", 2.5], ["monitoring", 2.5], ["topology", 3.5], ["network map", 3.5], ["map of the network", 3.5], ["service status", 3], ["services", 1.5], ["uptime", 2.5], ["is the site up", 3], ["health", 1.5], ["whats online", 2], ["connections", 1.5], ["status", 1.5]] },
  { page: "about", label: "About Me", blurb: "who built this and their background", w: [["about me", 4], ["about page", 4], ["about", 2], ["who made", 3], ["who built", 3], ["who created", 3], ["who are you", 2], ["creator", 2.5], ["resume", 3],  ["background", 1.5], ["revon", 3], ["biography", 3], ["the developer", 2.5], ["the author", 2.5]] },
  { page: "tech", label: "Technology Interests", blurb: "the arcade and the tech interests", w: [["technology interests", 4], ["tech interests", 4], ["technology", 2], ["arcade", 3.5], ["game", 3], ["games", 3], ["play", 1], ["shooter", 3.5], ["bit fighter", 4], ["something fun", 3], ["bored", 3], ["entertain", 3], ["fun", 2]] },
  { page: "cyber", label: "Cybersecurity Awareness", blurb: "phishing, fake accounts and password training", w: [["cybersecurity awareness", 4], ["cyber awareness", 4], ["cybersecurity page", 4], ["cybersecurity", 3], ["awareness", 3], ["phishing", 3.5], ["phish", 3.5], ["scam", 3], ["scammer", 3], ["spam", 2], ["email safety", 3.5], ["fake account", 3.5], ["fake email", 3.5], ["suspicious email", 3.5], ["password", 2], ["social engineering", 3.5], ["stay safe", 2.5], ["train", 1.5], ["training", 2], ["learn about security", 3], ["spot", 1.5], ["hacked", 2], ["safe online", 3]] },
  { page: "database", label: "Network Operations", blurb: "incidents, devices and the operations database", w: [["network operations", 4], ["operations center", 4], ["operations", 3], ["noc", 3], ["incidents", 2.5], ["incident", 2.5], ["tickets", 2.5], ["database", 3], ["devices", 2], ["inventory", 2.5], ["sign in", 1.5], ["log in", 1.5], ["login", 1.5], ["admin", 1.5]] },
  { page: "threat", label: "Threat Modeling", blurb: "the firewall siege game and STRIDE", w: [["threat modeling", 4], ["threat model", 4], ["threat modelling", 4], ["threats", 2.5], ["stride", 3.5], ["firewall", 3.5], ["attackers", 2.5], ["siege", 3.5], ["firewall game", 5], ["siege game", 5], ["defend", 2], ["bypass", 2.5], ["hackers attacking", 3]] },
  { page: "architecture", label: "Secure Architecture", blurb: "the layered security design", w: [["secure architecture", 4], ["architecture", 3.5], ["zero trust", 3.5], ["layers", 2], ["defense in depth", 3.5], ["how is it built", 3], ["system design", 3], ["design", 1.5], ["diagram", 2]] },
  { page: "botnet", label: "Botnet Detection", blurb: "the botnet machine-learning detector", w: [["botnet detection", 4], ["botnet", 3.5], ["bot net", 3.5], ["bots", 2], ["detect bots", 3], ["kaggle", 3], ["machine learning", 2.5], ["detector", 2.5], ["zombie", 2.5], ["command and control", 3]] },
  { page: "ddos", label: "DoS/DDoS Detection", blurb: "flood-attack detection", w: [["ddos detection", 5], ["dos detection", 5], ["dos ddos", 5], ["ddos", 4], ["d dos", 4], ["dos attack", 3.5], ["denial of service", 4], ["flood", 3], ["flooding", 3], ["overload", 2.5], ["availability", 2], ["takedown", 2]] },
  { page: "models", label: "Model Comparison", blurb: "how the two models compare", w: [["model comparison", 4], ["compare the models", 4], ["compare models", 4], ["models", 2.5], ["accuracy", 3], ["random forest", 3.5], ["xgboost", 3.5], ["which model", 3], ["precision", 2], ["recall", 2], ["results", 1.5]] },
  { page: "xss", label: "XSS Security Lab", blurb: "the cross-site scripting lab", w: [["xss", 4], ["cross site scripting", 4], ["cross-site scripting", 4], ["script injection", 3.5], ["injection", 2.5], ["sanitize", 2.5], ["sanitization", 2.5], ["payload", 2]] },
  { page: "avatar", label: "Digital Assistant", blurb: "the talking digital assistant", w: [["digital assistant", 4], ["digital person", 4], ["digital human", 4], ["avatar", 3.5], ["virtual assistant", 3.5], ["talking", 2], ["presenter", 2.5], ["video", 1.5]] },
  { page: "film", label: "The Last Lantern Film", blurb: "the short animated film made with AI", w: [["the last lantern", 4.5], ["last lantern", 4.5], ["lantern film", 4.5], ["lantern movie", 4.5], ["lantern", 3.5], ["short film", 4], ["animated film", 4], ["animated movie", 4], ["ai movie", 4], ["ai film", 4], ["ai video", 3.5], ["ai animation", 4], ["the film", 3.5], ["the movie", 3.5], ["film", 3], ["movie", 3], ["cartoon", 2.5], ["animation", 2.5], ["cinema", 2.5]] },
  { page: "paper", label: "Research Paper", blurb: "the written report, kept in Overleaf", w: [["research paper", 4.5], ["the paper", 3.5], ["written report", 4], ["final report", 3.5], ["overleaf", 4], ["latex", 3], ["paper", 3]] },
];


// ---------- understanding speech ----------
// Speech recognition often hears the sound right but the spelling wrong ("live concert", "last land turn",
// "d d o s", "pro file"). So matching works on sounds and near-spellings, not only exact words, and it can
// look at several alternative transcripts of the same sentence.

const FILLER = /\b(um+|uh+|er+|erm|hmm+|like|you know|please|kindly|hey|hi|hello|ok|okay|alright|so|just|really|actually|basically|nexus|assistant|ai assistant|for me|thanks|thank you|can you|could you|would you|will you|i want to|i wanna|i would like to|i'd like to|i need to|i'm trying to|i am trying to)\b/g;
const NAVCUE = /\b(go|going|take|bring|navigate|open|show|visit|head|jump|switch|move|redirect|launch|load|find|looking|look|search|where|wanna|want|need|interested|check|see|view|play|watch|learn|teach|try|start|pull up|get me|let's|lets|can i|could i|how do i get|send me|put me)\b/;
const QUESTION = /^(what|wat|wut|wht|whats|what's|why|how|who|whom|when|explain|define|describe|tell me about|is it|are there|does|do you|can you explain|difference between|meaning of|help me understand)\b/;

const clean = (s: string) => ` ${s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' -]/g, " ").replace(/-/g, " ").replace(/\s+/g, " ").trim()} `;

// Words recognisers commonly produce for the names used on this site.
const HEARD: Array<[RegExp, string]> = [
  [/\blive (concert|consul|consol|conso|console's|constable)\b/g, "live console"],
  [/\b(consul|consol|conso|consoul)\b/g, "console"],
  [/\bnetwork (monitoring|monitors|monitored)\b/g, "network monitor"],
  [/\bnet work\b/g, "network"],
  [/\bcyber security\b/g, "cybersecurity"],
  [/\b(dee dos|dee doss|d dos|the dos|d do s|dee dee oh ess)\b/g, "ddos"],
  [/\b(ex ess ess|x s s|xs s|x ss)\b/g, "xss"],
  [/\bbot net\b/g, "botnet"],
  [/\b(pro file|pro files)\b/g, "profile"],
  [/\b(last land turn|last lance turn|last lantern's|last lanturn|last lanturns|last landturn|lost lantern|the last lantern's)\b/g, "last lantern"],
  [/\b(a i|ay eye)\b/g, "ai"],
  [/\bfishing\b/g, "phishing"],
  [/\bsecurity operation\b/g, "security operations"],
  [/\bnetwork operation\b/g, "network operations"],
];

/** Joins runs of single letters ("d d o s" -> "ddos") and fixes common mishearings. */
export function speechFix(raw: string): string {
  let t = clean(raw).trim().split(" ");
  const out: string[] = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i]!.length === 1 && /[a-z]/.test(t[i]!) && t[i] !== "a" && t[i] !== "i") {
      let j = i, run = "";
      while (j < t.length && t[j]!.length === 1 && /[a-z]/.test(t[j]!)) { run += t[j]; j++; }
      if (run.length >= 2) { out.push(run); i = j - 1; continue; }
    }
    out.push(t[i]!);
  }
  let s = ` ${out.join(" ")} `;
  for (const [re, to] of HEARD) s = s.replace(re, to);
  return s.replace(/\s+/g, " ").trim();
}

const soundex = (w: string): string => {
  const m: Record<string, string> = { b: "1", f: "1", p: "1", v: "1", c: "2", g: "2", j: "2", k: "2", q: "2", s: "2", x: "2", z: "2", d: "3", t: "3", l: "4", m: "5", n: "5", r: "6" };
  let out = w[0] ?? "", last = m[w[0] ?? ""] ?? "";
  for (let i = 1; i < w.length && out.length < 5; i++) {
    const c = m[w[i]!] ?? ""; if (c && c !== last) out += c; last = c;
  }
  return out;
};
const lev = (a: string, b: string, max: number): number => {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = p[0]!; p[0] = i; let mn = p[0]!;
    for (let j = 1; j <= b.length; j++) {
      const tmp = p[j]!; p[j] = Math.min(p[j]! + 1, p[j - 1]! + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1)); last = tmp; if (p[j]! < mn) mn = p[j]!;
    }
    if (mn > max) return max + 1;
  }
  return p[b.length]!;
};
const tokMatch = (a: string, b: string): boolean => {
  if (a === b) return true;
  if (b.length < 5 || a.length < 4) return false;
  const max = b.length >= 9 ? 2 : 1;
  if (lev(a, b, max) <= max) return true;
  return a[0] === b[0] && b.length >= 6 && soundex(a) === soundex(b);
};
/** Does the phrase appear in the sentence, allowing near-spellings and words split or joined differently? */
function fuzzyHas(toks: string[], phrase: string): boolean {
  const pt = phrase.split(" "), n = pt.length, pj = pt.join("");
  if (pj.length < 6) return false;                               // too short to trust a near match
  const tol = pj.length >= 10 ? 3 : 2;
  for (const L of [n, n + 1, n - 1, n + 2]) {
    if (L < 1) continue;
    for (let i = 0; i + L <= toks.length; i++) {
      const win = toks.slice(i, i + L), wj = win.join("");
      if (wj === pj) return true;
      if (L === n && win.every((w, k) => tokMatch(w, pt[k]!))) return true;
      if (lev(wj, pj, tol) <= tol && wj[0] === pj[0]) return true;
    }
  }
  return false;
}

// ---------- what the person has taught us ----------
const KEY = "nexus-voice-learned";
type Learned = Record<string, VPage>;
const readLearned = (): Learned => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };
export function learnPhrase(said: string, page: VPage) {
  const p = speechFix(said).replace(/^(take me to|go to|open|show me|bring me to|navigate to|pull up|the|a)\s+/g, "").trim();
  if (!p || p.split(" ").length > 6) return;
  try { const l = readLearned(); l[p] = page; const keys = Object.keys(l); if (keys.length > 60) delete l[keys[0]!]; localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* ignore */ }
}
export function pageByLabel(label: string): { page: VPage; label: string } | null {
  const d = DEST.find((x) => x.label.toLowerCase() === label.toLowerCase().trim()); return d ? { page: d.page, label: d.label } : null;
}

const PROFILE_OPTIONS: { label: string; page: VPage }[] = [{ label: "About Me", page: "about" }, { label: "Technology Interests", page: "tech" }, { label: "Cybersecurity Awareness", page: "cyber" }];
const SECOPS_OPTIONS: { label: string; page: VPage }[] = [{ label: "Threat Modeling", page: "threat" }, { label: "Secure Architecture", page: "architecture" }, { label: "Botnet Detection", page: "botnet" }, { label: "DoS/DDoS Detection", page: "ddos" }, { label: "Model Comparison", page: "models" }, { label: "XSS Security Lab", page: "xss" }, { label: "Digital Assistant", page: "avatar" }, { label: "Research Paper", page: "paper" }];
/** Main pages, offered when a request to go somewhere could not be understood. */
export const MAIN_CHOICES: { label: string; page: VPage }[] = [{ label: "Live Console", page: "platform" }, { label: "Network Monitor", page: "monitor" }, { label: "About Me", page: "about" }, { label: "The Last Lantern Film", page: "film" }];

export function voiceIntent(raw: string, current?: string): VoiceResult | null {
  const tt = speechFix(raw); const t = ` ${tt} `; const words = tt ? tt.split(" ").length : 0;
  if (!tt) return null;
  // Chat controls spoken aloud
  if (/\b(stop listening|stop talking|be quiet|shut up|stop speaking|stop)\b/.test(tt) && words <= 4) return { kind: "cmd", cmd: "stop", say: "Okay, I'll stop." };
  if (/\b(mute|turn off (the )?(voice|sound)|stop (the )?voice|silence)\b/.test(tt) && words <= 6) return { kind: "cmd", cmd: "mute", say: "Voice replies are off." };
  if (/\b(unmute|turn on (the )?(voice|sound)|speak to me|talk to me|read (it )?(to me|aloud|out loud))\b/.test(tt) && words <= 7) return { kind: "cmd", cmd: "unmute", say: "Voice replies are on." };
  if (/\b(scroll down|page down|go down|further down)\b/.test(tt)) return { kind: "cmd", cmd: "scroll-down", say: "Scrolling down." };
  if (/\b(scroll up|page up|go up|further up)\b/.test(tt)) return { kind: "cmd", cmd: "scroll-up", say: "Scrolling up." };
  if (/\b(back to the top|scroll to the top|go to the top|top of the page)\b/.test(tt)) return { kind: "cmd", cmd: "top", say: "Back to the top." };
  if (/\b(close (the )?(chat|assistant|window)|hide (the )?(chat|assistant)|minimi[sz]e)\b/.test(tt)) return { kind: "cmd", cmd: "close", say: "Closing the chat." };

  const cue = NAVCUE.test(tt);
  const isQ = QUESTION.test(tt.replace(/^(and |ok |so )/, ""));
  const body = ` ${tt.replace(FILLER, " ").replace(/\b(the|a|an|to|my|me|of|up)\b/g, " ").replace(/\s+/g, " ").trim()} `;
  const toks = body.trim().split(" ").filter(Boolean);
  const wantsPlace = /\b(where|take me|open|show me the page|go to|bring me|navigate|head to|send me|pull up|get to|get me to|find the)\b/.test(tt);
  if (isQ && !wantsPlace) return null;
  const spokenShort = words <= 6;

  // Something the person has corrected before wins
  const learned = readLearned(); const lp = tt.replace(/^(take me to|go to|open|show me|bring me to|navigate to|pull up|the|a)\s+/g, "").trim();
  if (learned[lp]) { const d = DEST.find((x) => x.page === learned[lp]); if (d) return { kind: "nav", page: d.page, label: d.label, confidence: 1, score: 9, say: `Opening ${d.label}.` }; }

  // Menus: ask which page inside them
  const mentionsProfile = /\bprofile\b/.test(t) || fuzzyHas(toks, "profile");
  if (mentionsProfile && !/\babout me\b/.test(t) && (cue || spokenShort)) return { kind: "ask", say: "Profile has three pages: About Me, Technology Interests and Cybersecurity Awareness. Which one?", options: PROFILE_OPTIONS };
  if ((/\bsecurity operations?\b/.test(t) || /\b(coursework|labs? menu|the labs|security labs)\b/.test(t) || fuzzyHas(toks, "security operations")) && (cue || spokenShort)) return { kind: "ask", say: "The Security Operations menu has the security work and labs. Which one would you like?", options: SECOPS_OPTIONS.slice(0, 6) };

  const scored = DEST.map((d) => {
    let s = 0;
    for (const [p, w] of d.w) {
      const re = new RegExp(`(^|[^a-z0-9])${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(s|es)?([^a-z0-9]|$)`);
      if (re.test(body)) s += w;
      else if (p.length >= 6 && fuzzyHas(toks, p)) s += w * 0.8;
    }
    return { d, s };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  if (!scored.length) return null;
  const top = scored[0]!, second = scored[1];
  if (!cue && !(words <= 4 && top.s >= 3)) return null;   // with no "take me to", only a short phrase that is mostly the page name counts
  if (top.s < 2) return null;
  if (current && top.d.page === current && /^(go|take|open|show)/.test(tt)) return { kind: "nav", page: top.d.page, label: top.d.label, say: `You're already on ${top.d.label}.`, confidence: 1, score: top.s };
  // Two close contenders: ask instead of guessing
  if (second && second.s >= top.s * 0.85 && second.d.page !== top.d.page) {
    return { kind: "ask", say: `Did you mean ${top.d.label} or ${second.d.label}?`, options: [{ label: top.d.label, page: top.d.page }, { label: second.d.label, page: second.d.page }] };
  }
  const conf = Math.min(1, top.s / 4);
  const open = ["Taking you to", "Opening", "Heading to", "Bringing up"][Math.floor(Math.random() * 4)];
  return { kind: "nav", page: top.d.page, label: top.d.label, confidence: conf, score: top.s, say: `${open} ${top.d.label}: ${top.d.blurb}.` };
}

/** Tries each alternative transcript the recogniser offered and keeps the most confident reading. */
export function voiceIntentBest(alts: string[], current?: string): VoiceResult | null {
  let best: VoiceResult | null = null, bestScore = -1;
  for (const a of alts) {
    const r = voiceIntent(a, current); if (!r) continue;
    const sc = r.kind === "nav" ? r.score : r.kind === "cmd" ? 20 : 3;
    if (sc > bestScore) { best = r; bestScore = sc; }
  }
  return best;
}

/** True when a sentence is clearly a request to go somewhere, even if no page name was recognised. */
export function looksLikeGoTo(raw: string): boolean {
  const tt = speechFix(raw);
  return /^(take me to|go to|open|show me|bring me to|bring up|navigate to|pull up|send me to|head to|i want to go to|i wanna go to|let me see|let's go to|lets go to|switch to|i want to see|i want to watch|watch)\b/.test(tt) && tt.split(" ").length <= 8 && !/\b(what|how|why|explain|difference|mean|means)\b/.test(tt);
}

/** Spoken controls for the assistant's own voice and microphone. Tolerant of polite filler ("please", "hey nexus", "can you ...").
 *  Returns what the person wants, or null when the sentence is something else (an ordinary question or command). */
export type VoiceControl = "mic-off" | "stop-speech" | "pause-speech" | "resume-speech";
export function voiceControl(raw: string): VoiceControl | null {
  let t = raw.toLowerCase().replace(/[.,!?'"]/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(/^((hey|ok|okay|hi|yo) )?(nexus|nexus ai)? ?/, "")
    .replace(/^(please |can you |could you |would you |will you |i want you to |i need you to |go ahead and |just )+/, "")
    .replace(/( please| now| right now| for me| thanks| thank you| nexus| ok| okay)+$/g, "").trim();
  if (!t || t.split(" ").length > 6) return null;
  const MIC = "(?:the |my |this |your )?(?:mic|mike|microphone|listening|voice input|voice recognition|speech recognition)";
  if (new RegExp(`^(?:stop|turn off|switch off|shut off|shut down|disable|kill|end|cut|close|mute|deactivate)(?: ${MIC.slice(0)})$`).test(t) || new RegExp(`^(?:${MIC}) (?:off|stop)$`).test(t) || /^(stop listening( to me)?|no more listening|dont listen|do not listen|mic off|microphone off)$/.test(t)) return "mic-off";
  if (/^(stop|quit|cease|end|cut off|cut|shut up|be quiet|quiet|silence|enough|hush|that is enough|thats enough|stop it|stop that|stop speaking|stop talking|stop reading|stop reading it|stop the voice|stop the speech|stop the audio|stop the reply|stop the response|stop the answer|stop talking to me|stop speaking to me|mute yourself|be silent|stop reading aloud|stop reading out loud)$/.test(t)) return "stop-speech";
  if (/^(pause|pause it|pause that|pause speaking|pause talking|pause reading|pause the voice|pause the speech|hold on|hold up|wait|wait a second|wait a moment|one moment|just a moment)$/.test(t)) return "pause-speech";
  if (/^(resume|continue|go on|keep going|unpause|keep talking|keep reading|carry on|continue speaking|continue talking|resume speaking|resume talking|resume reading)$/.test(t)) return "resume-speech";
  return null;
}
