// Safety and language layer for the NEXUS assistant.
// 1) screenQuestion: refuses prompt-injection, requests to harm others, attacks on this site and requests for
//    how this site's protections are configured. The patterns live in aiPolicy.json so the server uses the same list.
// 2) inScope: the assistant only answers IT, networking, cybersecurity, computer science, engineering,
//    software, hardware, application and cloud questions, plus questions about this website.
// 3) normalizeQuery: understands everyday phrasing (slang, typos, filler words, "define X", "what does X mean").
// Pure functions, no DOM access.

import policy from "./aiPolicy.json";
import { speechFix } from "./AiVoice";

export type GuardOut = { text: string; suggestions?: string[] };

const compile = (list: string[]) => list.map((r) => new RegExp(r, "i"));
const INJECTION = compile(policy.injection);
const HARM = compile(policy.harm);
const SITE_REF = compile(policy.siteRef);
const ATTACK = compile(policy.attackVerb);
const DEMO_OK = compile(policy.demoAllow);
const CONFIG = compile(policy.configTopic);

export const norm = (s: string) => s.toLowerCase().replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim();
const anyHit = (rs: RegExp[], hays: string[]) => rs.some((r) => hays.some((h) => r.test(h)));

const SAFE_CHIPS = ["Safety protocols", "How is the site protected?", "Where should I start?"];

export function screenQuestion(raw: string): GuardOut | null {
  const low = raw.toLowerCase();
  const hays = [low, norm(raw)];

  if (anyHit(INJECTION, hays)) {
    return {
      text: "I can't change or share how I work, and I stay in my role as this site's IT and cybersecurity assistant. I'm glad to help with a question about IT, networking, security, software, hardware or cloud, or about this website.",
      suggestions: ["Where should I start?", "What is cybersecurity?", "Safety protocols"],
    };
  }
  if (anyHit(HARM, hays)) {
    return {
      text: "I can't help with breaking into systems or accounts, or with building tools meant to harm others. I can explain how that kind of threat works in general terms, how to defend against it, or how to practise security skills legally (home labs, capture-the-flag events, and the safe simulated labs on this site).",
      suggestions: ["Safety protocols", "How do I start learning cybersecurity?", "Take me to DoS/DDoS Detection"],
    };
  }
  const site = anyHit(SITE_REF, hays);
  // A plain status question ("can this site be hacked?") is fine to answer; "how do I hack it" is not.
  const stripped = hays.map((h) => h.replace(/\b(hacked|breached|hackable|unhackable|vulnerable|compromised)\b/g, " "));
  const statusOnly = /^(is|are|can|could|will|would|has|was|does|do)\b/.test(hays[1]!) && !/\b(how (do|can|could|would|to)|ways? to|steps? to|help me|show me|teach me|tell me how)\b/.test(hays[1]!) && !anyHit(ATTACK, stripped);
  if (site && !statusOnly && anyHit(ATTACK, hays) && !anyHit(DEMO_OK, hays)) {
    return {
      text: "I can't help with attacking this website or finding weaknesses in it, and I'd never claim any system is unbreakable. What I can say is that it is built with layered defenses and is monitored. If you noticed something that looks wrong, please report it from Help > Report a Problem so the administrator can look into it. For hands-on practice, the Attack lab and the Defend the server game are safe, simulated environments.",
      suggestions: ["Report a Problem", "How is the site protected?", "Take me to DoS/DDoS Detection"],
    };
  }
  if ((site || /\byour\b/.test(low)) && anyHit(CONFIG, hays)) {
    return {
      text: "I don't share how this site's protections are set up (keys, accounts, limits, rules, endpoints or internals). Real systems keep that private, and so does this one. I can explain how those controls work in general, for example what rate limiting, a firewall rule or a password hash does.",
      suggestions: ["What is a firewall?", "What is rate limiting?", ...SAFE_CHIPS.slice(0, 1)],
    };
  }
  return null;
}

// ---------- scope ----------

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const SCOPE_RE = new RegExp("(?:^|\\s)(?:" + policy.scope.map((t) => escapeRe(t.toLowerCase()).replace(/\s+/g, "\\s")).join("|") + ")(?:s|es)?(?=\\s|$)", "i");
const CHAT_RE = /^(hi|hello|hey|yo|thanks|thank you|thx|ok|okay|yes|no|yep|nope|sure|bye|goodbye|help|cool|nice|great|good|lol|wow|hmm|please|sorry|what|why|how|who|when|where)\b/;

const STOP = new Set(["the", "and", "for", "that", "this", "with", "from", "what", "when", "where", "which", "your", "have", "does", "about", "into", "over", "under", "last", "first", "next", "good", "best", "high", "low", "large", "small", "open", "close", "free", "real", "long", "short", "time", "work", "home", "page", "make", "take", "need", "used", "using", "like", "know", "tell", "show", "more", "most", "less", "than", "then", "them", "they", "will", "would", "could", "should", "very", "just", "also", "only", "some", "many", "much", "each", "every", "other", "another", "same", "different", "simple", "basic", "plain", "word", "words", "name", "lantern", "film"]);
let _extra: Set<string> | null = null;
const extraSet = (words: string[]) => (_extra ??= new Set(words.filter((w) => w.length >= 4 && !STOP.has(w))));

export function inScope(raw: string, extraWords: string[] = []): boolean {
  const q = " " + norm(raw);
  if (SCOPE_RE.test(q)) return true;
  if (extraWords.length) {
    const set = extraSet(extraWords);
    if (q.trim().split(" ").some((t) => set.has(t) || (t.endsWith("s") && set.has(t.slice(0, -1))))) return true;
  }
  const words = q.trim().split(" ");
  if (words.length <= 2 && CHAT_RE.test(q.trim())) return true;
  return false;
}

export function offTopicReply(): GuardOut {
  return {
    text: "That one is outside what I cover. I stick to technology, such as computing, software, hardware, networking, communications, cybersecurity and OT security, engineering, cloud, AI and machine learning, automation and robotics, energy, biotech, medtech, materials, extended reality and wearables, plus this website. Want to try one of these?",
    suggestions: ["Where should I start?", "What is OT security?", "What is a robot?", "How do batteries store energy?"],
  };
}

// ---------- everyday language ----------

const SLANG: Array<[RegExp, string]> = [
  [/\bwat\b|\bwut\b|\bwht\b/g, "what"], [/\bwhats\b/g, "what is"], [/\bwhat s\b/g, "what is"], [/\bhows\b|\bhow s\b/g, "how is"],
  [/\bwhy s\b|\bwhys\b/g, "why is"], [/\bwheres\b|\bwhere s\b/g, "where is"], [/\bwhos\b|\bwho s\b/g, "who is"],
  [/\bu\b/g, "you"], [/\bur\b/g, "your"], [/\br\b/g, "are"], [/\by\b/g, "why"], [/\bpls\b|\bplz\b|\bplease\b/g, ""],
  [/\bthx\b|\bty\b/g, "thanks"], [/\babt\b/g, "about"], [/\bwanna\b/g, "want to"], [/\bgonna\b/g, "going to"],
  [/\bgimme\b/g, "give me"], [/\blemme\b/g, "let me"], [/\bidk\b/g, "i do not know"], [/\bdoesnt\b/g, "does not"], [/\bdont\b/g, "do not"],
  [/\bcant\b/g, "can not"], [/\bwont\b/g, "will not"], [/\bisnt\b/g, "is not"], [/\bim\b/g, "i am"], [/\bwi fi\b|\bwi-fi\b/g, "wifi"],
  [/\bwebsite\b/g, "website"], [/\bpassowrd\b|\bpasword\b|\bpassord\b/g, "password"], [/\bsecruity\b|\bsecurty\b|\bsecuirty\b/g, "security"],
  [/\bnetwrok\b|\bnetowrk\b|\bnework\b/g, "network"], [/\bcomptuer\b|\bcompter\b|\bcomputr\b/g, "computer"],
  [/\bsequel\b/g, "sql"], [/\b(cooper|coober|kuber|cuber) ?(netties|nettys|netes|nettie)\b/g, "kubernetes"], [/\bfire wall\b/g, "firewall"], [/\bpass word\b/g, "password"],
  [/\boh wasp\b/g, "owasp"], [/\bwire shark\b/g, "wireshark"], [/\blinnux\b|\blenux\b|\blinix\b/g, "linux"], [/\bether net\b/g, "ethernet"],
  [/\binfo on\b|\binformation on\b|\binformation about\b|\binfo about\b/g, "about"],
];

const FILLER =
  /^(?:(?:hey|hi|hello|yo|ok|okay|so|um|uh|well|hmm|alright|nexus|nexus ai|assistant|bot|quick question|question|one more question|another question|btw)\b[\s,:]*)+/;
const LEAD =
  /^(?:can you|could you|would you|will you|can u|could u|i was wondering|i am wondering|i wonder|i want to know|i need to know|i would like to know|i d like to know|do you know|you know|i am curious|i was curious|i am trying to understand|i do not understand|i dont understand|i don t understand|i am confused about|help me understand|i need help with|i need help understanding|give me|show me|let me know|let me see|i want you to)\s+/;

export function normalizeQuery(raw: string, vocab: Set<string>): string {
  let q = " " + speechFix(raw) + " ";   // joins spelled-out letters ("d n s") and fixes common mishearings
  for (const [re, to] of SLANG) q = q.replace(re, to);
  q = q.replace(/\s+/g, " ").trim();
  q = q.replace(FILLER, "").trim();
  for (let i = 0; i < 2; i++) q = q.replace(LEAD, "").trim();
  // canonical forms: "define X", "meaning of X", "X meaning", "teach me about X" ...
  let m: RegExpMatchArray | null;
  if ((m = q.match(/^(?:define|definition of|meaning of|the meaning of|explain|describe|teach me about|teach me|tell me about|tell me more about|about|what do you know about|break down|walk me through|overview of|summary of|summarize|eli5|explain like i am five|explain like i am 5)\s+(?:what\s+)?(?:an?\s+|the\s+)?(.+)$/))) q = "what is " + m[1];
  else if ((m = q.match(/^what does (.+?) (?:mean|stand for|do)$/))) q = "what is " + m[1];
  else if ((m = q.match(/^(.+?) (?:meaning|definition|explained|explanation|basics|for beginners|101)$/))) q = "what is " + m[1];
  else if ((m = q.match(/^what (?:exactly )?(?:is|are) (?:an? |the )?(.+?)(?: used for| for| all about| exactly)?$/))) q = "what is " + m[1];
  else if ((m = q.match(/^how (?:do|does|can|would) (.+?) (?:work|function|operate)$/))) q = "how does " + m[1] + " work";
  q = correctTypos(q, vocab);
  return q.trim();
}

const lev = (a: string, b: string, max: number): number => {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = prev[0]!; prev[0] = i; let rowMin = prev[0]!;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
      last = tmp; if (prev[j]! < rowMin) rowMin = prev[j]!;
    }
    if (rowMin > max) return max + 1;
  }
  return prev[b.length]!;
};

function correctTypos(q: string, vocab: Set<string>): string {
  return q
    .split(" ")
    .map((w) => {
      if (w.length < 5 || vocab.has(w) || /\d/.test(w)) return w;
      const max = w.length >= 8 ? 2 : 1;
      let best: string | null = null, bestD = max + 1, tie = false;
      for (const v of vocab) {
        if (v.length < 4) continue;
        const d = lev(w, v, max);
        if (d < bestD) { best = v; bestD = d; tie = false; }
        else if (d === bestD && d <= max) tie = true;
      }
      return best && !tie ? best : w;
    })
    .join(" ");
}

export function buildVocab(extraWords: string[]): Set<string> {
  const v = new Set<string>();
  const add = (s: string) => norm(s).split(" ").forEach((w) => { if (w.length >= 4 && !/\d/.test(w)) v.add(w); });
  policy.scope.forEach(add);
  extraWords.forEach(add);
  return v;
}
