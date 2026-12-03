/* Voice understanding for the NEXUS assistant. Takes what a person said in ordinary speech
   ("I'm looking for something to play", "take me to the live traffic", "where can I learn about phishing")
   and works out where they want to go. Pure functions, no DOM access. Only the listed site pages and
   chat controls can be triggered. */

export type VPage = "home" | "about" | "tech" | "cyber" | "database" | "threat" | "architecture" | "botnet" | "ddos" | "xss" | "avatar" | "models" | "monitor" | "platform";
export type VoiceResult =
  | { kind: "nav"; page: VPage; label: string; say: string; confidence: number }
  | { kind: "cmd"; cmd: "mute" | "unmute" | "scroll-down" | "scroll-up" | "top" | "close" | "stop"; say: string }
  | { kind: "ask"; say: string; options: { label: string; page: VPage }[] };

type Dest = { page: VPage; label: string; blurb: string; w: [string, number][] };
const DEST: Dest[] = [
  { page: "home", label: "Home", blurb: "the front page", w: [["home page", 3], ["homepage", 3], ["main page", 3], ["landing page", 3], ["front page", 3], ["start over", 2], ["home", 2], ["beginning", 1]] },
  { page: "platform", label: "Live Console", blurb: "live traffic, alerts and the incident feed", w: [["live console", 4], ["console", 3], ["live traffic", 3], ["real time", 2], ["realtime", 2], ["live data", 3], ["packets", 2], ["traffic", 1.5], ["network dashboard", 3], ["security dashboard", 3], ["dashboard", 2], ["live feed", 3], ["what is happening on the network", 3], ["alerts", 1.5]] },
  { page: "monitor", label: "Network Monitor", blurb: "the network map and service health", w: [["network monitor", 4], ["monitor", 2.5], ["monitoring", 2.5], ["topology", 3.5], ["network map", 3.5], ["map of the network", 3.5], ["service status", 3], ["services", 1.5], ["uptime", 2.5], ["is the site up", 3], ["health", 1.5], ["whats online", 2], ["connections", 1.5], ["status", 1.5]] },
  { page: "about", label: "About Me", blurb: "who built this and their background", w: [["about me", 4], ["about page", 4], ["about", 2], ["who made", 3], ["who built", 3], ["who created", 3], ["who are you", 2], ["creator", 2.5], ["resume", 3], ["profile", 2], ["background", 1.5], ["revon", 3], ["biography", 3], ["the developer", 2.5], ["the author", 2.5]] },
  { page: "tech", label: "Technology Interests", blurb: "the arcade and the tech interests", w: [["technology interests", 4], ["tech interests", 4], ["technology", 2], ["arcade", 3.5], ["game", 3], ["games", 3], ["play", 2.5], ["shooter", 3.5], ["bit fighter", 4], ["something fun", 3], ["bored", 3], ["entertain", 3], ["fun", 2]] },
  { page: "cyber", label: "Cybersecurity Awareness", blurb: "phishing, fake accounts and password training", w: [["cybersecurity awareness", 4], ["awareness", 3], ["phishing", 3.5], ["phish", 3.5], ["scam", 3], ["scammer", 3], ["spam", 2], ["email safety", 3.5], ["fake account", 3.5], ["fake email", 3.5], ["suspicious email", 3.5], ["password", 2], ["social engineering", 3.5], ["stay safe", 2.5], ["train", 1.5], ["training", 2], ["learn about security", 3], ["spot", 1.5], ["hacked", 2], ["safe online", 3]] },
  { page: "database", label: "Network Operations", blurb: "incidents, devices and the operations database", w: [["network operations", 4], ["operations center", 4], ["operations", 3], ["noc", 3], ["incidents", 2.5], ["incident", 2.5], ["tickets", 2.5], ["database", 3], ["devices", 2], ["inventory", 2.5], ["sign in", 1.5], ["log in", 1.5], ["login", 1.5], ["admin", 1.5]] },
  { page: "threat", label: "Threat Modeling", blurb: "the firewall siege game and STRIDE", w: [["threat modeling", 4], ["threat model", 4], ["threat modelling", 4], ["threats", 2.5], ["stride", 3.5], ["firewall", 3.5], ["attackers", 2.5], ["siege", 3.5], ["firewall game", 5], ["siege game", 5], ["defend", 2], ["bypass", 2.5], ["hackers attacking", 3]] },
  { page: "architecture", label: "Secure Architecture", blurb: "the layered security design", w: [["secure architecture", 4], ["architecture", 3.5], ["zero trust", 3.5], ["layers", 2], ["defense in depth", 3.5], ["how is it built", 3], ["system design", 3], ["design", 1.5], ["diagram", 2]] },
  { page: "botnet", label: "Botnet Detection", blurb: "the botnet machine-learning detector", w: [["botnet detection", 4], ["botnet", 3.5], ["bot net", 3.5], ["bots", 2], ["detect bots", 3], ["kaggle", 3], ["machine learning", 2.5], ["detector", 2.5], ["zombie", 2.5], ["command and control", 3]] },
  { page: "ddos", label: "DoS/DDoS Detection", blurb: "flood-attack detection", w: [["ddos", 4], ["d dos", 4], ["dos attack", 3.5], ["denial of service", 4], ["flood", 3], ["flooding", 3], ["overload", 2.5], ["availability", 2], ["takedown", 2]] },
  { page: "models", label: "Model Comparison", blurb: "how the two models compare", w: [["model comparison", 4], ["compare the models", 4], ["compare models", 4], ["models", 2.5], ["accuracy", 3], ["random forest", 3.5], ["xgboost", 3.5], ["which model", 3], ["precision", 2], ["recall", 2], ["results", 1.5]] },
  { page: "xss", label: "XSS Security Lab", blurb: "the cross-site scripting lab", w: [["xss", 4], ["cross site scripting", 4], ["cross-site scripting", 4], ["script injection", 3.5], ["injection", 2.5], ["sanitize", 2.5], ["sanitization", 2.5], ["payload", 2]] },
  { page: "avatar", label: "Digital Assistant", blurb: "the talking digital assistant", w: [["digital assistant", 4], ["digital person", 4], ["digital human", 4], ["avatar", 3.5], ["virtual assistant", 3.5], ["talking", 2], ["presenter", 2.5], ["film", 2], ["video", 1.5]] },
];

const FILLER = /\b(um+|uh+|er+|hmm+|like|you know|please|kindly|hey|hi|hello|ok|okay|so|just|really|actually|basically|nexus|assistant|ai|for me|thanks|thank you)\b/g;
const NAVCUE = /\b(go|going|take|bring|navigate|open|show|visit|head|jump|switch|move|redirect|launch|load|find|looking|look|search|where|wanna|want|need|interested|check|see|view|play|learn|teach|try|start|get me|let's|lets|can i|could i|how do i get)\b/;
const QUESTION = /^(what|whats|what's|why|how does|how do|how is|explain|define|describe|tell me about|is it|are there|does|do you|can you explain|difference between)\b/;

const clean = (s: string) => ` ${s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' -]/g, " ").replace(/\s+/g, " ").trim()} `;

export function voiceIntent(raw: string, current?: string): VoiceResult | null {
  const t = clean(raw); const tt = t.trim(); const words = tt.split(" ").length;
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
  const body = ` ${tt.replace(FILLER, " ").replace(/\s+/g, " ").trim()} `;
  const scored = DEST.map((d) => {
    let s = 0; let multi = 0;
    for (const [p, w] of d.w) { const re = new RegExp(`(^|[^a-z0-9])${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(s|es)?([^a-z0-9]|$)`); if (re.test(body)) { s += w; if (p.includes(" ")) multi++; } }
    return { d, s, multi };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  if (!scored.length) return null;
  const top = scored[0]!, second = scored[1];
  // A bare question ("what is a botnet?") is a request for an answer, not a trip somewhere
  if (isQ && !/\b(where|take me|open|show me the page|go to)\b/.test(tt)) return null;
  const spoken = words <= 5;               // a short phrase that names a place is a place request
  if (!cue && !(spoken && top.s >= 3)) return null;
  if (top.s < 2) return null;
  if (current && top.d.page === current && /^(go|take|open|show)/.test(tt)) return { kind: "nav", page: top.d.page, label: top.d.label, say: `You're already on ${top.d.label}.`, confidence: 1 };
  // Two close contenders: ask instead of guessing
  if (second && second.s >= top.s * 0.85 && second.d.page !== top.d.page) {
    return { kind: "ask", say: `Did you mean ${top.d.label} or ${second.d.label}?`, options: [{ label: top.d.label, page: top.d.page }, { label: second.d.label, page: second.d.page }] };
  }
  const conf = Math.min(1, top.s / 4);
  const open = ["Taking you to", "Opening", "Heading to", "Bringing up"][Math.floor(Math.random() * 4)];
  return { kind: "nav", page: top.d.page, label: top.d.label, confidence: conf, say: `${open} ${top.d.label}: ${top.d.blurb}.` };
}
