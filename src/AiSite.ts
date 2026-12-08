// What the games and labs ON THIS SITE are, kept separate from the general concepts they are named after.
// "What is Firewall Siege?" is answered here (the game); "What is a firewall?" is answered by the general
// knowledge. Pure functions, no DOM access. Page ids match the Page type in NexusAI.tsx.

import type { Page } from "./NexusAI";

export type SiteOut = {
  text: string;
  suggestions?: string[];
  navButton?: { label: string; page: Page };
};

interface Item {
  id: string;
  name: string;
  page: Page;
  pageLabel: string;
  alias: RegExp;          // matched against the lower-case, punctuation-free question
  text: string;
  chips: string[];
}

const norm = (s: string) => s.toLowerCase().replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim();

const ITEMS: Item[] = [
  {
    id: "firewall-siege", name: "Firewall Siege", page: "threat", pageLabel: "Threat Modeling",
    alias: /\b(fire ?wall|firewell) (siege|seige|siedge|sedge|seize|siege game|game)\b|\bsiege( game)?\b/,
    text:
      "Firewall Siege is a real-time game on the Threat Modeling page. It is the game, not the firewall itself.\n\n" +
      "The six STRIDE threat families attack your firewall in waves, and you must hit the matching control before a probe gets through:\n" +
      "• Spoofing: MFA\n• Tampering: Signing\n• Repudiation: Audit log\n• Information disclosure: Encryption\n• Denial of service: Rate limit\n• Elevation of privilege: Least privilege\n\n" +
      "Press keys 1 to 6 or tap a control. Wave 1 sends only three kinds of threat, wave 2 five, and wave 3 all six. Your firewall starts with 100 health, and chaining correct blocks builds a combo and a higher score. The threats are random every run.",
    chips: ["What is a firewall?", "What is STRIDE?", "What is the Threat Modeling game?"],
  },
  {
    id: "threat-game", name: "the Threat Modeling game", page: "threat", pageLabel: "Threat Modeling",
    alias: /\bthreat model(l)?(ing)? (game|quiz)\b|\bpick the right defen[cs]e\b|\ban attacker is coming for your app\b/,
    text:
      "The Threat Modeling game is the second game on the Threat Modeling page. An attacker targets one part of the app (the Browser, the Admin panel, the API or the Database). You read the threat, pick the right defense from three choices, and it explains why that choice works. For example, a login with a leaked password is stopped by multi-factor login, not by a bigger server. It is slower and more thoughtful than Firewall Siege, which is the fast arcade version.",
    chips: ["What is Firewall Siege?", "What is STRIDE?"],
  },
  {
    id: "bit-fighter", name: "Bit Fighter", page: "tech", pageLabel: "Technology Interests",
    alias: /\bbit ?fighter\b|\bbit fight(er|ers)?\b|\bbit ?figh?ter\b|\bpatch ?jet\b/,
    text:
      "Bit Fighter is an arcade game on the Technology Interests page. It is a vertical shooter: you fly a patch-jet and clean the network of computer viruses across 5 levels, and each level ends with a different boss:\n" +
      "1. Worm Outbreak (Mega Worm)\n2. Trojan Horse (Trojan Horse)\n3. Ransom Zone (Ransomware)\n4. Botnet City (Botnet Queen)\n5. Rootkit Core (APT-Zero)\n\n" +
      "You pick Easy, Normal or Hard, you have lives and bombs, and your best score is saved in your own browser. The waves are random every run, and it all runs in your browser.",
    chips: ["What is Firewall Siege?", "What is ransomware?", "What is a botnet?"],
  },
  {
    id: "defend-server", name: "Defend the server", page: "ddos", pageLabel: "DoS/DDoS Detection",
    alias: /\bdefend the server\b|\bdefen[cs]e game\b|\bban the bots\b/,
    text:
      "Defend the server is a game on the DoS/DDoS Detection page. Waves of traffic hit your server, starting with a short Spike, then a Steady flood from three loud sources, then a Botnet swarm of many quiet sources. Click an attacker to ban it. Be careful: banning a real user locks them out, so you have to tell the bots from the real visitors. The rate limiter helps most against the quiet botnet swarm.",
    chips: ["What is the Attack lab?", "What is a DDoS attack?", "Take me to DoS/DDoS Detection"],
  },
  {
    id: "attack-lab", name: "the Attack lab", page: "ddos", pageLabel: "DoS/DDoS Detection",
    alias: /\battack lab\b/,
    text:
      "The Attack lab is on the DoS/DDoS Detection page. You send traffic at a server and watch the limiter react in real time. A real-users panel shows how the attack affects regular visitors, so you can see what a denial-of-service attack really costs normal people, not just the server.",
    chips: ["What is Defend the server?", "What is a DDoS attack?"],
  },
  {
    id: "gauntlet", name: "the Live gauntlet", page: "architecture", pageLabel: "Secure Architecture",
    alias: /\b(live )?gauntlet\b|\bfour (defensive )?gates\b|\bswitch (the )?gates off\b/,
    text:
      "The Live gauntlet is on the Secure Architecture page. Traffic never stops flowing through four defensive gates: Edge (TLS, headers and a content security policy), API (validation, rate limiting and authentication), Database (parameterized queries and least privilege) and Browser. The attacks include SQL injection, a script injection (XSS), a flood and a stolen session cookie. Switch gates off one at a time and watch what slips through, which shows why each layer is there.",
    chips: ["What is SQL injection?", "What is XSS?", "Take me to Secure Architecture"],
  },
  {
    id: "botnet-demo", name: "the botnet demo", page: "botnet", pageLabel: "Botnet Detection",
    alias: /\b(botnet|bot net) (lab|demo|game|simulation|simulator)\b|\binfect (the )?machines\b/,
    text:
      "The botnet demo is on the Botnet Detection page. You infect machines and watch the botnet grow, then look at the call-home rhythm: infected machines contact their controller at very regular intervals, which is what a detector can spot. Finally you can try to hide from the detector. It sits next to the research results measured on 176,038 real network flows.",
    chips: ["What is a botnet?", "What is a botnet beacon?", "Take me to Botnet Detection"],
  },
  {
    id: "ml-lab", name: "the Live machine learning lab", page: "models", pageLabel: "Model Comparison",
    alias: /\blive machine learning\b|\bml lab\b|\bsix (real )?models\b/,
    text:
      "The Live machine learning lab is on the Model Comparison page. Six real models are trained right now, from scratch, in your browser, and you can watch how each one draws its decision boundary on the same points. Below it, the comparison tables and ROC and precision-recall curves show how the same models do on the botnet traffic.",
    chips: ["What is machine learning?", "What is a ROC curve?", "Take me to Model Comparison"],
  },
  {
    id: "sim-hub", name: "the Simulation hub", page: "cyber", pageLabel: "Cybersecurity Awareness",
    alias: /\bsim(ulation)? hub\b/,
    text:
      "The Simulation hub is on the Cybersecurity Awareness page. It holds five games with fresh scenarios every time: Phish or legit, Spot the fake link, Password cracker, Fake account spotter and SOC analyst. Each one scores you and keeps a streak.",
    chips: ["What is Phish or legit?", "What is the SOC analyst game?", "What is the Password cracker?", "What is the Fake account spotter?"],
  },
  {
    id: "phish-or-legit", name: "Phish or legit", page: "cyber", pageLabel: "Cybersecurity Awareness",
    alias: /\bphish or legit\b|\bphish(ing)? (game|quiz|simulator|simulation|mail)\b/,
    text:
      "Phish or legit is a game in the Simulation hub on the Cybersecurity Awareness page. A shift is 10 emails built fresh from random templates. You can open them in any order, hover over links, expand the sender, read the raw headers and ask the analyst for a hint, then make the call: phishing or real. All names and brands in it are made up.",
    chips: ["What is phishing?", "What is the Simulation hub?", "What is the Fake link game?"],
  },
  {
    id: "fake-link", name: "Spot the fake link", page: "cyber", pageLabel: "Cybersecurity Awareness",
    alias: /\b(spot the )?fake link( game| spotter)?\b/,
    text:
      "Spot the fake link is a game in the Simulation hub. Each round shows several web addresses and exactly one of them is fake. Click it, and the game explains the clue, such as a look-alike domain or a misleading subdomain. You score points and build a streak.",
    chips: ["What is phishing?", "What is the Simulation hub?"],
  },
  {
    id: "password-cracker", name: "the Password cracker", page: "cyber", pageLabel: "Cybersecurity Awareness",
    alias: /\bpassword cracker\b|\bcrack(ing)? (a )?passwords? (game|demo)\b/,
    text:
      "The Password cracker is a tool in the Simulation hub. Type a password to test (nothing is sent anywhere) and it estimates the strength in bits of entropy and how long it would take to crack, both against a website with login limits and against a stolen hash on a fast GPU rig. You can also generate a strong passphrase. It shows why length beats clever symbols.",
    chips: ["What is a password manager?", "What is a strong password?", "What is the Simulation hub?"],
  },
  {
    id: "fake-account", name: "the Fake account spotter", page: "cyber", pageLabel: "Cybersecurity Awareness",
    alias: /\bfake account( spotter| game)?\b|\bscam account (game|spotter)\b/,
    text:
      "The Fake account spotter is a game in the Simulation hub. Each round builds a random profile or message (a DM, an SMS or a job offer) and you decide whether the account is trying to scam you. Tap the profile details to inspect them first, and you earn a bonus for checking two. Every name and brand is fictional.",
    chips: ["What is phishing?", "What is the Simulation hub?"],
  },
  {
    id: "soc-analyst", name: "the SOC analyst game", page: "cyber", pageLabel: "Cybersecurity Awareness",
    alias: /\bsoc (analyst|alert|alerts|triage|game)\b|\btriage game\b|\byou re the analyst\b/,
    text:
      "The SOC analyst game is in the Simulation hub. You are the analyst: each incoming alert has to be triaged before time runs out, by choosing Block, Escalate or Ignore. The timer gets faster as you improve, and your streak adds bonus points. After every answer it explains why that was the right call.",
    chips: ["What is a SOC?", "What is a SIEM?", "What is the Simulation hub?"],
  },
];

const OVERVIEW =
  "Here are the games and labs on this site, and where to find each:\n\n" +
  "• Home: the attack playground\n" +
  "• Threat Modeling: Firewall Siege and the Threat Modeling game\n" +
  "• Secure Architecture: the Live gauntlet\n" +
  "• DoS/DDoS Detection: the Attack lab and Defend the server\n" +
  "• Botnet Detection: the botnet demo\n" +
  "• XSS Security Lab: type a payload and watch each defense\n" +
  "• Model Comparison: the Live machine learning lab\n" +
  "• Cybersecurity Awareness: the Simulation hub (Phish or legit, Spot the fake link, Password cracker, Fake account spotter, SOC analyst)\n" +
  "• Technology Interests: Bit Fighter, an arcade shooter\n\n" +
  "Ask about any of them by name, for example What is Firewall Siege? A general question like What is a firewall? gets the concept instead.";

/** A question about a game or lab on this site, or null if it is a general question. */
export function siteReply(raw: string): SiteOut | null {
  const q = norm(raw);
  if (!q || q.split(" ").length > 16) return null;
  if (/\b(what|which|list|show|tell)\b.{0,30}\b(games?|labs?|simulations?|arcade|things to (play|try)|activities)\b.{0,30}\b(site|website|here|nexus|have|are there|on)\b/.test(q)
    || /\b(games|labs|simulations) (on|in) (this|the) (site|website)\b/.test(q) || q === "games" || q === "what games are there" || q === "list the games" || q === "list all games") {
    return { text: OVERVIEW, suggestions: ["What is Firewall Siege?", "What is Bit Fighter?", "What is the Simulation hub?", "What is Defend the server?"] };
  }
  let best: { it: Item; len: number } | null = null;
  for (const it of ITEMS) {
    const m = it.alias.exec(q);
    if (m && (!best || m[0].length > best.len)) best = { it, len: m[0].length };
  }
  if (!best) return null;
  const it = best.it;
  return { text: it.text, suggestions: it.chips, navButton: { label: "OPEN " + it.pageLabel.toUpperCase(), page: it.page } };
}

// A general concept answer gets one line pointing at the matching game, so the two are never confused.
const CROSS: [RegExp, string, string][] = [
  [/\bfire ?wall\b/, "Firewall Siege", "a game on the Threat Modeling page where you defend a firewall against waves of threats"],
  [/\b(stride|threat model(l)?(ing)?)\b/, "Firewall Siege", "a game on the Threat Modeling page where the six STRIDE threats attack in waves"],
  [/\b(phishing|phish|smishing|social engineering)\b/, "Phish or legit", "a game on the Cybersecurity Awareness page where you sort real email from phishing"],
  [/\b(ddos|dos|denial of service|rate limit(ing)?)\b/, "Defend the server", "a game on the DoS/DDoS Detection page where you ban attackers without locking out real users"],
  [/\b(botnet|botnets|command and control)\b/, "the botnet demo", "a demo on the Botnet Detection page where you infect machines and watch the call-home rhythm"],
  [/\b(sql injection|defense in depth|defence in depth|layered security|tls|content security policy|csp)\b/, "the Live gauntlet", "a game on the Secure Architecture page where you switch security gates off and see what slips through"],
  [/\b(malware|virus|viruses|worm|trojan|ransomware|rootkit)\b/, "Bit Fighter", "an arcade game on the Technology Interests page where you fight viruses across 5 levels"],
  [/\b(password|passwords|passphrase|entropy)\b/, "the Password cracker", "a tool on the Cybersecurity Awareness page that shows how long a password would take to crack"],
  [/\b(soc|siem|alert triage|security operations)\b/, "the SOC analyst game", "a game on the Cybersecurity Awareness page where you triage alerts against a timer"],
  [/\b(machine learning|isolation forest|one class svm|classifier|decision boundary)\b/, "the Live machine learning lab", "a lab on the Model Comparison page that trains six models in your browser"],
];

/** If a general answer matches a game on this site, return a hint line and chip for it. */
export function siteHint(raw: string): { line: string; chip: string } | null {
  const q = norm(raw);
  if (!q || q.split(" ").length > 14) return null;
  for (const [re, name, what] of CROSS) {
    if (re.test(q)) return { line: `On this site: ${name} is ${what}.`, chip: `What is ${name}?` };
  }
  return null;
}
