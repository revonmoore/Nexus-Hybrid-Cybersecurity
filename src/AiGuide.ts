// Site guide for the NEXUS assistant: knows the current menus, what each page is about, and keeps the
// conversation going by asking a question and offering next steps. Pure functions, no DOM access.
// Page ids match the Page type in NexusAI.tsx and the pages in App.tsx.

import type { Page } from "./NexusAI";

export type GuideOut = {
  text: string;
  suggestions?: string[];
  navButton?: { label: string; page: Page };
  sectionId?: string;   // set when the reply describes one page, so a "yes" to its question can be answered
  rerun?: string;       // ask the assistant this question next (used to start a quiz, or an attack/defend choice)
};

type Group = "Top bar" | "Profile" | "Security Operations";

interface Sec {
  id: Page;
  label: string;
  group: Group;
  headline: string;   // the line at the top of the page
  what: string;       // plain-English summary of the page
  tryIt: string;      // one thing to do there
  ask: string;        // question the assistant asks back
  next: string[];     // suggestion chips (full phrases the assistant understands)
  keys: string[];     // extra words that mean this page
  admin?: boolean;
}

export const SECTIONS: Sec[] = [
  {
    id: "home", label: "Home", group: "Top bar",
    headline: "See every packet. Stop every threat.",
    what: "The front door. It shows what NEXUS does, a playground where you can launch an attack and watch the firewall respond, how an incident goes from a traffic spike to a closed ticket, who built the site, and the security controls behind every request.",
    tryIt: "Launch an attack in the playground and watch what the firewall lets through and what it blocks.",
    ask: "Want to try the playground, or see how the security controls work?",
    next: ["How is the site protected?", "Where should I start?", "Take me to Live Console"],
    keys: ["home page", "landing", "front page", "playground"],
  },
  {
    id: "platform", label: "Live Console", group: "Top bar",
    headline: "Live Operations Console",
    what: "A simulated traffic feed with a rotating globe, live charts, a packet stream you can filter and inspect, and a threat queue where you block, rate-limit or dismiss incidents. The traffic is a demo feed, so results differ every session.",
    tryIt: "Click a packet to inspect it, then block a source from the threat queue.",
    ask: "Do you want to know what the detectors are looking for?",
    next: ["What is a SIEM?", "What is IDS/IPS?", "Take me to Network Monitor"],
    keys: ["live console", "operations console", "live operations console", "console"],
  },
  {
    id: "monitor", label: "Network Monitor", group: "Top bar",
    headline: "Scanning link, signal quality and traffic in real time",
    what: "The real one. It measures latency, jitter, packet loss and link quality from your own browser, checks each service and raises alerts when a limit is crossed. It also shows machine-learning threat detection.",
    tryIt: "Run the connection test and watch the latency graph react.",
    ask: "Want me to run a quick connection test for you?",
    next: ["Test my connection", "Take me to Live Console", "Where should I start?"],
    keys: ["network monitor", "monitor page"],
  },
  {
    id: "database", label: "Network Operations", group: "Top bar", admin: true,
    headline: "Network Operations",
    what: "The administrator command center, with tabs for Overview, Traffic, Security and Admin tools. It reads the real database and includes a blocklist, tickets and an event queue. Only signed-in administrators can open it, and the server enforces that as well, so it cannot be reached by guessing addresses.",
    tryIt: "Sign in with the administrator account, then open the Security tab.",
    ask: "Are you an administrator, or are you just curious how it is protected?",
    next: ["Why can't I see Network Operations?", "How is the site protected?", "Take me to Network Monitor"],
    keys: ["network operations", "operations center", "operations centre", "noc"],
  },
  {
    id: "about", label: "About Me", group: "Profile",
    headline: "IT major with a Cybersecurity minor at Kean University",
    what: "Revon Moore's story: how he learns by building, breaking and fixing real systems, his hands-on IT experience, and his interests outside school.",
    tryIt: "Read it first if you are hiring or reviewing, since everything else on the site connects back to it.",
    ask: "Would you like the technical side next, or the hands-on projects?",
    next: ["Technology Interests", "Cybersecurity Awareness", "I want hands-on labs"],
    keys: ["about me", "about revon", "about page"],
  },
  {
    id: "tech", label: "Technology Interests", group: "Profile",
    headline: "What I use, what I want to get better at, and where my career is going",
    what: "The areas of IT Revon enjoys most (networking, systems administration, cloud, infrastructure and cybersecurity) and where he wants his career to go.",
    tryIt: "Pick the area closest to your own interests and use the links on the page to see related work.",
    ask: "Which area interests you most: networking, cloud or security?",
    next: ["Cybersecurity Awareness", "I like networking", "I like cloud", "I like hacking"],
    keys: ["technology interests", "tech interests", "tech page"],
  },
  {
    id: "cyber", label: "Cybersecurity Awareness", group: "Profile",
    headline: "How I think about protecting systems, networks and data",
    what: "A plain-English view of what cybersecurity means, why it matters, and what Revon is learning next.",
    tryIt: "Read it, then test yourself with a quiz.",
    ask: "Want a quick quiz to see where you stand?",
    next: ["Quiz me", "What is cybersecurity?", "What is phishing?", "Take me to XSS Security Lab"],
    keys: ["cybersecurity awareness", "cyber awareness", "cybersecurity page"],
  },
  {
    id: "threat", label: "Threat Modeling", group: "Security Operations",
    headline: "Threat Modeling",
    what: "A STRIDE threat model of this website: list what needs protecting, walk through six ways each asset can be attacked, and match each threat to a control that exists in the code today.",
    tryIt: "Follow the three steps (assets, threats, controls) and check the risk ratings.",
    ask: "Want a quick explanation of what the letters in STRIDE stand for?",
    next: ["Take me to Secure Architecture", "Take me to XSS Security Lab", "How is the site protected?"],
    keys: ["threat modeling", "threat model", "stride"],
  },
  {
    id: "architecture", label: "Secure Architecture", group: "Security Operations",
    headline: "Secure Architecture",
    what: "The layers of this website (browser, hosting, API and database) and the security control at each layer, drawn as a shield you can step through.",
    tryIt: "Step through the layers and watch where an attack gets stopped.",
    ask: "Want to see how a request is checked at each layer?",
    next: ["Take me to Threat Modeling", "What is a firewall?", "How is the site protected?"],
    keys: ["secure architecture", "architecture"],
  },
  {
    id: "botnet", label: "Botnet Detection", group: "Security Operations",
    headline: "Can a detector trained only on normal traffic spot botnet flows?",
    what: "A research page measured on 176,038 real network flows. Isolation Forest and One-Class SVM learn what normal traffic looks like, then are tested on botnet traffic. It includes a replay of real flows and an interactive demo where you infect machines and watch the botnet grow.",
    tryIt: "Run the infect-machines demo, then look at the detection results.",
    ask: "Do you want the plain-English version of how the detector works first?",
    next: ["Take me to Model Comparison", "Take me to DoS/DDoS Detection", "Take me to Research Paper"],
    keys: ["botnet detection", "botnet page", "botnet"],
  },
  {
    id: "ddos", label: "DoS/DDoS Detection", group: "Security Operations",
    headline: "DoS/DDoS Detection",
    what: "How normal traffic differs from denial-of-service traffic, and how well a simple rule, Isolation Forest and One-Class SVM catch it. It has an Attack lab with a real-users panel, so you can see how an attack affects regular visitors, and a Defend the server game where bots arrive in waves and you ban them before real users get locked out.",
    tryIt: "Start an attack in the Attack lab and watch the real users panel, then try Defend the server.",
    ask: "Do you prefer attacking or defending?",
    next: ["I prefer attacking", "I prefer defending", "What is a DDoS attack?"],
    keys: ["ddos detection", "dos detection", "ddos page", "dos ddos", "availability"],
  },
  {
    id: "models", label: "Model Comparison", group: "Security Operations",
    headline: "Many models, one dataset, one split, one scoreboard",
    what: "The same models tested on exactly the same botnet traffic, with sortable tables, ROC and precision-recall curves and an overfitting check. You can run them yourself in Google Colab.",
    tryIt: "Sort the table by different columns and compare the curves.",
    ask: "Want to see the botnet results these models are tested on?",
    next: ["Take me to Botnet Detection", "Take me to Research Paper", "I want the research and data"],
    keys: ["model comparison", "compare models", "models page"],
  },
  {
    id: "xss", label: "XSS Security Lab", group: "Security Operations",
    headline: "XSS Security Lab",
    what: "A safe, sandboxed demonstration of cross-site scripting: an attacker types script markup into an input, and you see how validation, escaping, a content security policy and logging each stop it.",
    tryIt: "Send the sample payload through each layer and see which one stops it.",
    ask: "Want to know why escaping is stronger than a blocklist?",
    next: ["What is XSS?", "Take me to Secure Architecture", "Quiz me"],
    keys: ["xss lab", "xss security lab", "xss page", "cross site scripting lab"],
  },
  {
    id: "avatar", label: "Digital Assistant", group: "Security Operations",
    headline: "Digital Assistant",
    what: "Upload a photo, create a digital person, then talk to it or give it commands.",
    tryIt: "Create a digital person and ask it about the site.",
    ask: "Want to create one now?",
    next: ["What can you do?", "Where should I start?"],
    keys: ["digital person", "digital assistant", "digital human", "avatar", "virtual assistant"],
  },
  {
    id: "paper", label: "Research Paper", group: "Security Operations",
    headline: "Research Paper",
    what: "Links to the written report for this project, kept in Overleaf.",
    tryIt: "Read the report after you have seen the Botnet Detection results.",
    ask: "Want to see the results the paper is based on first?",
    next: ["Take me to Botnet Detection", "Take me to Model Comparison"],
    keys: ["research paper", "the paper", "paper page", "overleaf", "research paper page", "the research", "paper", "about the paper"],
  },
  {
    id: "film", label: "The Last Lantern Film", group: "Top bar",
    headline: "The Last Lantern",
    what: "A short animated film made with AI, with captions built into the picture. A small masked wanderer carries the last lantern through the dark.",
    tryIt: "Press play. It is a short watch.",
    ask: "Want to see how the rest of the site is built after the film?",
    next: ["Where should I start?", "Take me to Home"],
    keys: ["last lantern", "the last lantern", "lantern", "film page", "short film", "the film", "film", "movie", "animated film", "about the film", "the animation"],
  },
];

const norm = (s: string) => s.toLowerCase().replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim();
const has = (s: string, ...k: string[]) => k.some((x) => s.includes(x));
const sec = (id: Page) => SECTIONS.find((s) => s.id === id);
const take = (s: Sec) => "Take me to " + s.label.replace("The Last Lantern Film", "The Last Lantern");
const where = (s: Sec) => (s.group === "Top bar" ? "top bar" : `${s.group} menu`);

// ---------- menus and structure ----------

const MENU_TEXT =
  "Here is how the top bar is organised:\n\n" +
  "• Home, Live Console, Network Monitor: the main pages\n" +
  "• Network Operations: the administrator command center (shown only to signed-in administrators)\n" +
  "• Profile ▾ : About Me, Technology Interests, Cybersecurity Awareness\n" +
  "• Security Operations ▾ : Threat Modeling, Secure Architecture, Botnet Detection, DoS/DDoS Detection, Model Comparison, XSS Security Lab, Digital Assistant, Research Paper\n" +
  "• The Last Lantern Film: a short animated film\n\n" +
  "On a phone, everything lives behind the ☰ button. Which part do you want to look at?";

function menuReply(q: string): GuideOut | null {
  const asksMenu = /\b(menu|menus|dropdown|drop down|folder|categories|category|header|top bar|navigation|nav bar|navbar|site map|sitemap)\b/.test(q);
  const asksList = has(q, "what pages", "which pages", "list the pages", "list pages", "what sections", "what is on this site", "what s on this site", "what is on the site", "what s on the site", "everything on this site", "what is on this website", "what does this site have", "what does this website have");
  const explore = /^(explore|explore the website|explore the site|explore website|explore site|website overview|site overview|tour|give me a tour|show me around)$/.test(q);

  if (has(q, "profile") && asksMenu) {
    const p = SECTIONS.filter((s) => s.group === "Profile");
    return {
      text: "The Profile menu groups the pages about Revon:\n\n" + p.map((s) => `• ${s.label}: ${s.headline}`).join("\n") + "\n\nWhich one would you like to open?",
      suggestions: p.map((s) => s.label),
    };
  }
  if (has(q, "security operations") && (asksMenu || q === "security operations")) {
    const p = SECTIONS.filter((s) => s.group === "Security Operations");
    return {
      text: "The Security Operations menu holds the security work and labs:\n\n" + p.map((s) => `• ${s.label}`).join("\n") + "\n\nThe two most hands-on are DoS/DDoS Detection (attack and defend games) and the XSS Security Lab. Which would you like?",
      suggestions: ["DoS/DDoS Detection", "XSS Security Lab", "Botnet Detection", "Threat Modeling"],
    };
  }
  if (explore || asksList || (asksMenu && has(q, "site", "website", "page", "top", "header", "nav"))) {
    return { text: MENU_TEXT, suggestions: ["Profile menu", "Security Operations menu", "Where should I start?", "The Last Lantern Film"] };
  }
  return null;
}

// ---------- a short line for every page, and the founder ----------

const BLURB: Record<string, string> = {
  home: "what Nexus does, a live attack playground, how an incident is handled, and who built the site",
  platform: "a simulated live traffic feed with a globe, charts, a packet stream and a threat queue you can act on",
  monitor: "real latency, jitter and packet-loss measurements from your own browser, plus machine-learning threat detection",
  database: "the administrator command center with a blocklist, tickets and an event queue (administrators only)",
  about: "Revon's story, hands-on IT experience and interests outside school",
  tech: "the areas of IT Revon enjoys most and where he wants his career to go",
  cyber: "a plain-English look at what cybersecurity means and what Revon is learning next",
  threat: "a STRIDE threat model of this website, with each threat matched to a control in the code",
  architecture: "the layers of the site (browser, hosting, API, database) and the security control at each one",
  botnet: "research on 176,038 real network flows: models trained on normal traffic and tested on botnet traffic, plus an infection demo",
  ddos: "how denial-of-service traffic differs from normal traffic, with an Attack lab and a Defend the server game",
  models: "the same models on the same data, with sortable tables and ROC and precision-recall curves",
  xss: "a safe demo of cross-site scripting and the layers that stop it",
  avatar: "a digital assistant: upload a photo, create a digital person, then talk to it or give it commands",
  paper: "links to the written research report",
  film: "The Last Lantern, a short animated film made with AI",
};

function tourReply(q: string): GuideOut | null {
  const verb = /\b(describe|explain|tell me|tell us|what|walk me through|give me|list|summari[sz]e|talk about|overview|go through|go over|show me)\b/.test(q);
  const all = /\btour\b/.test(q) || /\b(every|each|all|all of the|all the)\b.{0,14}\b(page|pages|section|sections|tab|tabs|menu items)\b/.test(q)
    || has(q, "give me a tour", "tour of the website", "tour of the site", "tour of this website", "tour of nexus", "walk me through the site", "walk me through the website", "walk me through this site", "walk me through this website", "explain the website", "explain the site", "explain this website", "explain this site", "describe the website", "describe the site", "describe this website", "describe this site", "what is this website about", "what is this site about", "what is the website about", "what is the site about", "what does this website do", "what does this site do", "what is nexus about", "what is nexus hybrid", "what is nexus hybrid about", "overview of the website", "overview of the site", "overview of this website");
  if (!(verb && all)) return null;
  const line = (id: Page) => { const s = sec(id)!; return `• ${s.label}: ${BLURB[id] ?? s.headline}`; };
  const grp = (g: Group) => SECTIONS.filter((x) => x.group === g).map((x) => line(x.id));
  return {
    text:
      "NEXUS is a network security and monitoring website built by Revon Moore. Here is what each page is about.\n\n" +
      "Top bar\n" + grp("Top bar").join("\n") + "\n\n" +
      "Profile menu\n" + grp("Profile").join("\n") + "\n\n" +
      "Security Operations menu\n" + grp("Security Operations").join("\n") + "\n\n" +
      "Say or type a page name, like \"tell me about Botnet Detection\", to hear more, or \"take me to\" a page to open it. You can also ask who built the site.",
    suggestions: ["Who is the founder?", "Where should I start?", "Profile menu", "Security Operations menu"],
  };
}

const NAME_RE = /\b(re ?von|ray ?von|ra ?von|revan|revin|reevon|ray von)( moore| more)?\b/;
function founderReply(q: string): GuideOut | null {
  const who = /\b(who|tell me|about|describe|introduce|meet|learn about|information on|info on)\b/.test(q);
  const role = /\b(founder|creator|owner|author|developer|builder|designer|maker)\b/.test(q);
  const ask = (who && role)
    || /\bwho (is|are|was)\b.{0,14}\b(behind|the student|the person)\b/.test(q)
    || /\bwho (built|made|created|designed|developed|wrote|runs|owns|founded|started|programmed|coded)\b.{0,20}\b(this|nexus|(the )?(site|website|platform|project))\b/.test(q)
    || (NAME_RE.test(q) && who)
    || q === "revon moore" || q === "rayvon moore" || q === "founder" || q === "the founder";
  if (!ask) return null;
  return {
    text:
      "NEXUS was built by its founder, Revon Moore. The home page says \"Built by Revon Moore.\"\n\n" +
      "Revon is a senior at Kean University, majoring in Information Technology with a minor in Cybersecurity (class of December 2026), with four years of hands-on IT experience: technical support, computer setup, system configuration, and working across hardware and software.\n\n" +
      "Revon describes NEXUS as the network he wanted to be able to see: real traffic, honest results, and a clear path from an alert to a fix. His motto is \"A more secure tomorrow starts with a more informed today.\"\n\n" +
      "Would you like to read more about him, or see the technology he is interested in?",
    navButton: { label: "OPEN ABOUT ME", page: "about" },
    suggestions: ["Take me to About Me", "Technology Interests", "Where should I start?"],
  };
}

// ---------- one page ----------

function sectionAnswer(s: Sec): GuideOut {
  const where_ = s.group === "Top bar" ? "in the top bar" : `in the ${s.group} menu`;
  const text =
    `${s.label} (${where_}${s.admin ? ", administrators only" : ""})\n"${s.headline}"\n\n${s.what}\n\nTry this: ${s.tryIt}\n\n${s.ask}`;
  return {
    text,
    navButton: { label: "OPEN " + s.label.toUpperCase(), page: s.id },
    suggestions: s.next,
    sectionId: s.id,
  };
}

function matchSection(q: string): Sec | null {
  // exact page name, with or without "page"
  for (const s of SECTIONS) {
    const names = [norm(s.label), norm(s.label) + " page", norm(s.label) + " section", norm(s.label) + " module"];
    if (names.includes(q)) return s;
  }
  // "what is on / tell me about / describe / what can I do on <page>"
  const intent = /\b(what s on|what is on|whats on|what can i do|what do i do|what happens on|tell me about the|describe the|walk me through|show me what)\b/.test(q);
  const pageWord = /\b(page|section|module|tab)\b/.test(q);
  // "what is the Live Console", "what does the Network Monitor do", "explain the XSS lab": a named page, asked about with "the"
  const broad = /\b(what is|what s|whats|what does|how does|explain|describe|tell me about|talk about|what do you do on)\b/.test(q) && /\bthe\b/.test(q);
  if (!intent && !pageWord && !broad) return null;
  let best: { s: Sec; len: number } | null = null;
  for (const s of SECTIONS) {
    for (const w of [norm(s.label), ...s.keys.map(norm)]) {
      if (w.length > 3 && new RegExp(`\\b${w}\\b`).test(q) && (pageWord || w === norm(s.label) || (broad && w.includes(" "))) && (!best || w.length > best.len)) best = { s, len: w.length };
    }
  }
  return best ? best.s : null;
}

// ---------- questions back: "where should I start?" ----------

const PERSONAS = [
  "I'm hiring or reviewing Revon",
  "I'm learning cybersecurity",
  "I want hands-on labs",
  "I want the research and data",
  "I just want something fun",
];

const startAsk = (): GuideOut => ({
  text: "Happy to point you somewhere. First, a quick question: what best describes you?",
  suggestions: PERSONAS,
});

function personaReply(q: string): GuideOut | null {
  if (q === norm(PERSONAS[0]!) || has(q, "i am hiring", "i m hiring", "i am a recruiter", "i m a recruiter", "i am an employer", "reviewing revon")) {
    return {
      text: "Here is the fastest way to see what Revon can do:\n\n1. Profile > About Me for the background\n2. Botnet Detection for research with real numbers\n3. Live Console to see the hands-on work\n\nDo you want the technical depth (research and models) or the hands-on side (labs and demos)?",
      navButton: { label: "OPEN ABOUT ME", page: "about" },
      suggestions: ["I want the research and data", "I want hands-on labs", "Technology Interests"],
    };
  }
  if (q === norm(PERSONAS[1]!) || has(q, "i am learning", "i m learning", "i want to learn security", "teach me security", "new to cybersecurity")) {
    return {
      text: "A good order for learning:\n\n1. Cybersecurity Awareness for the plain-English basics\n2. XSS Security Lab to see an attack stopped layer by layer\n3. DoS/DDoS Detection to attack and defend a server\n\nWant a quick quiz first to see where you are?",
      navButton: { label: "OPEN CYBERSECURITY AWARENESS", page: "cyber" },
      suggestions: ["Quiz me", "Take me to XSS Security Lab", "Take me to DoS/DDoS Detection", "What is cybersecurity?"],
    };
  }
  if (q === norm(PERSONAS[2]!) || has(q, "hands on labs", "hands on", "labs to try", "something interactive")) {
    return {
      text: "These are the interactive ones:\n\n• Home: the playground, launch an attack and watch the firewall\n• DoS/DDoS Detection: the Attack lab and Defend the server game\n• Botnet Detection: infect machines and watch the botnet grow\n• Live Console: inspect packets and block sources\n• XSS Security Lab: send a payload through each defense\n\nDo you prefer attacking or defending?",
      navButton: { label: "OPEN DOS/DDOS DETECTION", page: "ddos" },
      suggestions: ["I prefer attacking", "I prefer defending", "Take me to Botnet Detection", "Take me to Live Console"],
    };
  }
  if (q === norm(PERSONAS[3]!) || has(q, "show me the research", "the research", "research and data", "show me the data")) {
    return {
      text: "The research path:\n\n1. Botnet Detection: models trained on normal traffic, tested on 176,038 real flows\n2. Model Comparison: the same models on the same data, with ROC and precision-recall curves\n3. Research Paper: the written report\n\nWant to start with the botnet results?",
      navButton: { label: "OPEN BOTNET DETECTION", page: "botnet" },
      suggestions: ["Take me to Model Comparison", "Take me to Research Paper", "I want hands-on labs"],
    };
  }
  if (q === norm(PERSONAS[4]!) || has(q, "something fun", "i m bored", "i am bored", "surprise me", "fun stuff")) {
    return {
      text: "Three fun ones:\n\n• The Last Lantern: a short animated film\n• Home playground: launch an attack and watch the firewall fight back\n• Defend the server (DoS/DDoS Detection): ban the bots before real users get locked out\n\nWhich sounds best?",
      navButton: { label: "OPEN THE LAST LANTERN", page: "film" },
      suggestions: ["Take me to The Last Lantern", "I prefer defending", "Take me to Home"],
    };
  }
  if (q === "i prefer attacking") {
    return {
      text: "Attacker's side: open DoS/DDoS Detection and start an attack in the Attack lab. Watch the real users panel to see how an attack hurts normal visitors. On Botnet Detection you can infect machines and watch a botnet grow. Some traffic can slip past a firewall at random, which is how real defenses behave too.\n\nWant to switch sides afterwards and defend?",
      navButton: { label: "OPEN DOS/DDOS DETECTION", page: "ddos" },
      suggestions: ["I prefer defending", "Take me to Botnet Detection", "What is a DDoS attack?"],
    };
  }
  if (q === "i prefer defending") {
    return {
      text: "Defender's side: open DoS/DDoS Detection and start Defend the server. Bots arrive in waves based on the attack type. Click a bot to ban it before the real users get locked out, but bans expire, so keep watching. Secure Architecture and Threat Modeling show the same ideas in a calmer way.\n\nWant to see how this site defends itself?",
      navButton: { label: "OPEN DOS/DDOS DETECTION", page: "ddos" },
      suggestions: ["Take me to Secure Architecture", "Take me to Threat Modeling", "How is the site protected?"],
    };
  }
  return null;
}

// ---------- interests ----------

function interestReply(q: string): GuideOut | null {
  if (!/\b(i like|i love|i enjoy|i m into|i am into|interested in|i want to learn|i m curious about|i am curious about)\b/.test(q)) return null;
  const pick = (ids: Page[], intro: string, ask: string): GuideOut => {
    const secs = ids.map((id) => sec(id)!).filter(Boolean);
    return {
      text: `${intro}\n\n${secs.map((x) => `• ${x.label} (${where(x)}): ${x.tryIt}`).join("\n")}\n\n${ask}`,
      navButton: { label: "OPEN " + secs[0]!.label.toUpperCase(), page: secs[0]!.id },
      suggestions: secs.map(take).slice(0, 4),
    };
  };
  if (has(q, "hack", "attack", "red team", "offensive", "pentest", "penetration"))
    return pick(["ddos", "botnet", "xss"], "Offense is a good way to learn defense. These pages let you attack safely, inside demos:", "Want to try one, or see how each attack gets stopped?");
  if (has(q, "defen", "blue team", "protect") || /\b(soc|secure|security)\b/.test(q))
    return pick(["ddos", "architecture", "threat"], "On the defense side:", "Do you want a game, or a calmer walkthrough?");
  if (has(q, "machine learning", "data science", "model", "research") || /\bai\b/.test(q))
    return pick(["botnet", "models", "paper"], "For machine learning and data:", "Want to start with the botnet results?");
  if (has(q, "network", "router", "switch", "traffic", "packet"))
    return pick(["platform", "monitor", "ddos"], "For networking:", "Want me to run a connection test or open the packet stream?");
  if (has(q, "cloud", "server", "sysadmin", "system admin", "infrastructure"))
    return pick(["architecture", "monitor", "tech"], "For servers and infrastructure:", "Which layer do you want to start with?");
  if (has(q, "film", "movie", "animation", "story"))
    return pick(["film", "home"], "For something creative:", "Want to see the rest of the site after the film?");
  return null;
}

// ---------- the page you are on ----------

export function pageTips(page: Page): GuideOut {
  const s = sec(page);
  if (!s) {
    return { text: "Nothing special to try on this page yet. Want a suggestion for where to go next?", suggestions: ["Where should I start?", "Explore the website"] };
  }
  return { text: `On ${s.label}: ${s.tryIt}\n\n${s.ask}`, suggestions: s.next };
}

// ---------- access and protection ----------

function accessReply(q: string): GuideOut | null {
  if (has(q, "why can t i see network operations", "why cant i see network operations", "where is network operations", "network operations missing", "network operations is gone", "how do i get to network operations", "who can see network operations", "who can open network operations", "who can access network operations", "is network operations public", "is network operations private")) {
    return {
      text: "Network Operations is private. It only appears in the top bar for signed-in administrators, and the server checks the same thing on every request, so someone who knows the address still gets \"sign in required\" or \"administrator access required\". Everyone else can use the Live Console and the Network Monitor, which are public.",
      suggestions: ["Take me to Network Monitor", "Take me to Live Console", "How is the site protected?"],
    };
  }
  if (has(q, "how is the site protected", "how is this site protected", "how is the website protected", "how is the site secured", "how does the site protect", "what protects this site", "what protects this website")) {
    return {
      text: "In general terms, protection is layered, as the Secure Architecture page shows: checks on input in the browser, filtering on the server, sign-in with role-based access, and logging and monitoring behind it. The specific settings are kept private, as they would be on any real system, and no system can be called unbreakable. The NEXUS Security shield (bottom-left) shows the status of the checks. Want to see the architecture page?",
      navButton: { label: "OPEN SECURE ARCHITECTURE", page: "architecture" },
      suggestions: ["Open NEXUS Security", "What protection is active?", "Take me to Threat Modeling"],
    };
  }
  return null;
}

// ---------- entry point ----------


// ---------- answers to the question each page description ends with ----------

type Fu = { yes?: string; alts?: [RegExp, string][]; nav?: Page; chips?: string[]; rerun?: string; rerunAlts?: [RegExp, string][] };
const DETECTORS =
  "The Live Console runs five detectors on the packet stream. Each one tells you exactly why it fired:\n\n" +
  "• DDoS flood: compares packets per second with a rolling baseline of normal traffic, and raises an alert when the rate is several standard deviations above it (a z-score)\n" +
  "• Port scan: one source touching 12 or more different ports within 10 seconds\n" +
  "• SSH brute force: 8 or more failed SSH logins from one source within 10 seconds\n" +
  "• Botnet beacon: an internal machine calling out at a very regular rhythm (7 or more calls, timing varying by less than 8%), which is how malware checks in with its controller\n" +
  "• Data exfiltration: more than 5 MB leaving an internal host in 10 seconds\n\n" +
  "Every alert gets a level (low, medium, high or critical). You can Block the source, Rate-limit a flood, Acknowledge it, or mark it a False positive. Turn on Auto-mitigate and the console blocks sources for you.";
const FOLLOW: Record<string, Fu> = {
  home: {
    yes: "Two good places to start on the Home page:\n\n• The playground: pick an attack, launch it, and watch the firewall decide what to let through and what to block\n• The security controls: every request passes through several layers (security headers, input checks, rate limiting, and database queries that never mix in user text). The Secure Architecture page lets you step through them.",
    alts: [[/\b(playground|attack|try|launch)\b/, "In the playground, choose an attack type and launch it. You will see the traffic arrive, which packets the firewall lets through, and which it blocks. Try a few different attacks and compare the results."], [/\b(control|controls|security|protect|work)\b/, "Every request to NEXUS is checked in layers: secure headers and a content security policy in the browser, input checks and rate limiting in the API, and database queries that keep user text separate from the SQL. The Secure Architecture page walks through each layer."]],
    chips: ["Take me to Secure Architecture", "Take me to Live Console"],
  },
  platform: { yes: DETECTORS, alts: [[/\b(detector|detectors|look|looking|detect|alert|alerts|rules)\b/, DETECTORS]], nav: "platform", chips: ["What is a DDoS attack?", "Take me to DoS/DDoS Detection", "Where should I start?"] },
  monitor: { yes: "The connection test is on the Network Monitor page. It measures your real latency, jitter and packet loss from your own browser, then draws them as a live graph. I can't run it from the chat, but one click on the page starts it. If a value crosses its limit, the monitor raises an alert.", nav: "monitor", chips: ["What is jitter?", "What is packet loss?", "Take me to Live Console"] },
  database: {
    yes: "Both answers:\n\n• If you are an administrator: sign in at the top right, then open Network Operations. It has Overview, Traffic, Security and Admin tools tabs, with a blocklist, tickets and an event queue.\n• If you are just curious how it is protected: the page is hidden from everyone who is not signed in as an administrator, and the server checks the sign-in on every request as well, so typing the address does not get you in.",
    alts: [[/\b(admin|administrator)\b/, "As an administrator, sign in at the top right and open Network Operations. Start on the Security tab to see the blocklist and open threats, then Tickets and Queues for the workflow."], [/\b(curious|protect|protected|secure|security)\b/, "The page is hidden unless you are signed in as an administrator, and the server checks your session on every request, so guessing the address does not help. Sessions use a random token in a cookie, passwords are hashed, and admin actions are written to an audit log."]],
    chips: ["How is the site protected?", "Take me to Secure Architecture"],
  },
  about: {
    yes: "Here are both:\n\n• Technical side: Botnet Detection (models tested on 176,038 real network flows) and Model Comparison\n• Hands-on projects: the Live Console, the DoS/DDoS Defend the server game, and the XSS Security Lab",
    alts: [[/\b(technical|research|data|models?)\b/, "The technical side is Botnet Detection, where Isolation Forest and One-Class SVM learn normal traffic and are tested on 176,038 real flows, followed by Model Comparison with ROC and precision-recall curves."], [/\b(hands on|projects?|labs?|games?|build)\b/, "The hands-on projects are the Live Console (block and rate-limit incidents), the Defend the server game on DoS/DDoS Detection, and the XSS Security Lab."]],
    nav: "botnet", chips: ["Take me to Botnet Detection", "Take me to Live Console", "I want hands-on labs"],
  },
  tech: {
    yes: "Pick one and I will point you to it:\n\n• Networking: Network Monitor and Live Console\n• Cloud and infrastructure: the Secure Architecture layers (hosting, API, database)\n• Security: the whole Security Operations menu",
    alts: [[/\b(network|networking)\b/, "For networking, open the Network Monitor (real latency, jitter and packet loss from your browser) and the Live Console (a packet stream you can filter and inspect)."], [/\b(cloud|infrastructure|hosting|systems)\b/, "For cloud and infrastructure, Secure Architecture shows each layer of this site (browser, hosting, API and database) and the control at each one."], [/\b(security|cyber|cybersecurity)\b/, "For security, the Security Operations menu holds Threat Modeling, Secure Architecture, Botnet Detection, DoS/DDoS Detection, Model Comparison and the XSS Security Lab."]],
    chips: ["Take me to Network Monitor", "Take me to Secure Architecture", "Security Operations menu"],
  },
  cyber: { yes: "Starting a quick quiz.", rerun: "quiz me" },
  threat: {
    yes: "STRIDE is a checklist of six ways something can be attacked:\n\n• S: Spoofing (pretending to be someone else)\n• T: Tampering (changing data or code)\n• R: Repudiation (denying you did something, when nothing was logged)\n• I: Information disclosure (data leaking out)\n• D: Denial of service (making it unavailable)\n• E: Elevation of privilege (gaining more access than allowed)\n\nThe page walks each asset of this site through all six.",
    nav: "threat", chips: ["Take me to Secure Architecture", "What is a DDoS attack?"],
  },
  architecture: {
    yes: "Here is what checks a request at each layer of NEXUS:\n\n• Browser: a content security policy that blocks injected scripts, plus input checks\n• Hosting: security headers on every page\n• API: secure headers (Helmet), a 64 KB request size limit, rate limiting, origin checks and a sign-in check on protected routes\n• Database: queries use placeholders, so user text is never run as SQL, and passwords are stored hashed\n\nThe page lets you step through them one by one.",
    nav: "architecture", chips: ["Take me to Threat Modeling", "Take me to XSS Security Lab"],
  },
  botnet: {
    yes: "In plain English: a botnet is a group of infected machines that obey one controller. The detector never sees a labelled botnet while learning. It studies only normal traffic, then flags flows that look unlike it. Isolation Forest does this by seeing how easily a flow can be separated from the rest, and One-Class SVM draws a boundary around normal. They were then tested on 176,038 real flows that include botnet traffic.",
    nav: "botnet", chips: ["Take me to Model Comparison", "What is a botnet?"],
  },
  ddos: { yes: "Which would you like: attacking or defending?", chips: ["I prefer attacking", "I prefer defending"], rerunAlts: [[/\b(attack|attacking)\b/, "i prefer attacking"], [/\b(defend|defending|defence|defense)\b/, "i prefer defending"]] },
  models: { yes: "The models are tested on the same botnet traffic as on the Botnet Detection page: 176,038 real network flows. That page explains how the data was collected, how each detector learns normal traffic, and shows the infect-machines demo.", nav: "botnet", chips: ["Take me to Botnet Detection", "Take me to Research Paper"] },
  xss: {
    yes: "A blocklist lists known-bad strings, like the word script. Attackers get around it by changing case, adding encodings or using other tags, so the list is never finished. Escaping works the other way. It turns characters such as < > and quote marks into harmless text before the page shows them, so the browser can never read them as code, whatever the attacker types. That is why this lab treats escaping as the strong layer and uses validation, a content security policy and logging as extra layers.",
    nav: "xss", chips: ["What is XSS?", "Take me to Secure Architecture"],
  },
  avatar: { yes: "Open the Digital Assistant page, upload a photo, and press create. Then you can talk to the digital person or give it commands.", nav: "avatar", chips: ["Take me to Digital Assistant"] },
  paper: { yes: "The paper builds on the Botnet Detection results: Isolation Forest and One-Class SVM tested on 176,038 real flows. Read that page first, then the report makes more sense.", nav: "botnet", chips: ["Take me to Botnet Detection", "Take me to Research Paper"] },
  film: { yes: "NEXUS is a React and TypeScript front end built with Vite, talking to an Express API backed by a MySQL database. The Secure Architecture page shows the security at each layer, and Threat Modeling shows the risks and the controls that cover them.", nav: "architecture", chips: ["Take me to Secure Architecture", "Take me to Threat Modeling"] },
};

const AFFIRM = /^(yes|yeah|yep|yup|sure|ok|okay|please|yes please|sure thing|go ahead|go on|do it|sounds good|definitely|absolutely|of course|why not|let s do it|let s go|tell me|tell me more|show me|i do|i would|i want to|i d like that|yes i do|yes i would|yes i want to)\b/;

export function followUpReply(raw: string, id: string): GuideOut | null {
  const f = FOLLOW[id]; if (!f) return null;
  const q = norm(raw);
  if (!q || q.split(" ").length > 14) return null;
  const sec_ = sec(id as Page);
  const done = (text: string, extra: Partial<GuideOut> = {}): GuideOut => ({
    text, navButton: f.nav && sec_ ? { label: "OPEN " + (f.nav === id ? sec_.label : sec(f.nav)?.label ?? "").toUpperCase(), page: f.nav } : undefined, suggestions: f.chips, ...extra,
  });
  if (f.rerun && (AFFIRM.test(q))) return { text: f.yes!, rerun: f.rerun };
  for (const [re, to] of f.rerunAlts ?? []) if (re.test(q)) return { text: "", rerun: to };
  for (const [re, text] of f.alts ?? []) if (re.test(q) && !/^(no|nope|no thanks|not now)\b/.test(q)) return done(text);
  if (AFFIRM.test(q) && f.yes) return done(f.yes);
  return null;
}

export function guideReply(raw: string, page: Page): GuideOut | null {
  const q = norm(raw);

  const short = q.split(" ").length <= 8;
  if (short && has(q, "where should i start", "where do i start", "where to start", "what should i look at", "what should i try", "what should i do first", "what should i do here", "recommend something", "recommend a page", "suggest something", "suggest a page", "any suggestions", "give me a suggestion", "guide me", "point me somewhere", "what do you recommend", "what would you recommend") || q === "suggestions" || q === "recommend" || q === "suggest") {
    return startAsk();
  }
  if (short && has(q, "what can i do here", "what can i do on this page", "what should i try here", "anything to try here", "tips for this page", "what is there to do here", "what s there to do here", "what next", "what now", "what else is there to do", "where next", "where to next")) {
    return pageTips(page);
  }

  return (
    founderReply(q) ||
    tourReply(q) ||
    personaReply(q) ||
    accessReply(q) ||
    menuReply(q) ||
    interestReply(q) ||
    (() => {
      const s = matchSection(q);
      return s ? sectionAnswer(s) : null;
    })()
  );
}

/** Chips for the first message in a fresh chat. */
export const WELCOME_CHIPS = ["Where should I start?", ...PERSONAS.slice(0, 3), "Explore the website", "Quiz me", "Help"];
