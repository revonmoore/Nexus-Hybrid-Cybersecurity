import { asset } from "./base";
// Extra "brain" for the NEXUS assistant: real calculators and live checks that run in the browser,
// a quiz, and a fuzzy search over the built-in notes so questions phrased differently still get an answer.
// Nothing here is faked: every number is computed from the question or measured from this browser.

export type BrainOut = { text: string; suggestions?: string[]; topicKey?: string };
export type BrainTopic = { key: string; kw: string[]; text: string };

const fence = (s: string) => "```\n" + s + "\n```";

// ---------- IPv4 helpers ----------
const ipToInt = (ip: string): number | null => {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return ((p[0]! << 24) | (p[1]! << 16) | (p[2]! << 8) | p[3]!) >>> 0;
};
const intToIp = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");

function classify(ip: string): string {
  const n = ipToInt(ip);
  if (n == null) return "invalid";
  const a = n >>> 24, b = (n >>> 16) & 255;
  if (a === 10) return "private (RFC 1918, 10.0.0.0/8)";
  if (a === 172 && b >= 16 && b <= 31) return "private (RFC 1918, 172.16.0.0/12)";
  if (a === 192 && b === 168) return "private (RFC 1918, 192.168.0.0/16)";
  if (a === 127) return "loopback (this computer only)";
  if (a === 169 && b === 254) return "link-local (APIPA, no DHCP answered)";
  if (a === 100 && b >= 64 && b <= 127) return "carrier-grade NAT (100.64.0.0/10)";
  if (a >= 224 && a <= 239) return "multicast";
  if (a >= 240) return "reserved";
  if (a === 0) return "this-network / unspecified";
  return "public (routable on the internet)";
}

function subnetCalc(ip: string, cidr: number): string | null {
  const n = ipToInt(ip);
  if (n == null || cidr < 0 || cidr > 32) return null;
  const mask = cidr === 0 ? 0 : (0xffffffff << (32 - cidr)) >>> 0;
  const net = (n & mask) >>> 0;
  const bc = (net | (~mask >>> 0)) >>> 0;
  const total = 2 ** (32 - cidr);
  const usable = cidr >= 31 ? (cidr === 31 ? 2 : 1) : total - 2;
  const first = cidr >= 31 ? net : net + 1;
  const last = cidr >= 31 ? bc : bc - 1;
  return fence(
    [
      `Network      ${intToIp(net)}/${cidr}`,
      `Subnet mask  ${intToIp(mask)}`,
      `Wildcard     ${intToIp(~mask >>> 0)}`,
      `Broadcast    ${intToIp(bc)}`,
      `First host   ${intToIp(first)}`,
      `Last host    ${intToIp(last)}`,
      `Usable hosts ${usable.toLocaleString()} (of ${total.toLocaleString()} addresses)`,
      `Type         ${classify(intToIp(net))}`,
    ].join("\n"),
  );
}

function splitSubnet(ip: string, cidr: number, parts: number): string | null {
  const n = ipToInt(ip);
  if (n == null || parts < 2 || parts > 64) return null;
  const bits = Math.ceil(Math.log2(parts));
  const newCidr = cidr + bits;
  if (newCidr > 30) return "That network is too small to split that many ways (each piece would have fewer than 2 usable hosts).";
  const mask = cidr === 0 ? 0 : (0xffffffff << (32 - cidr)) >>> 0;
  const base = (n & mask) >>> 0;
  const size = 2 ** (32 - newCidr);
  const lines: string[] = [];
  const count = 2 ** bits;
  for (let i = 0; i < Math.min(count, 16); i++) {
    const s = (base + i * size) >>> 0;
    lines.push(`${intToIp(s)}/${newCidr}   hosts ${intToIp(s + 1)} - ${intToIp(s + size - 2)}`);
  }
  const note = count > 16 ? `\n... and ${count - 16} more` : "";
  return `Splitting into ${parts} needs ${count} subnets (a /${newCidr} each, ${size - 2} usable hosts):\n` + fence(lines.join("\n") + note);
}

// ---------- ports ----------
const PORTS: Record<number, [string, string]> = {
  20: ["FTP data", "Unencrypted file transfer. Prefer SFTP."],
  21: ["FTP control", "Unencrypted logins. Prefer SFTP."],
  22: ["SSH", "Encrypted remote login. Use keys and disable password logins."],
  23: ["Telnet", "Unencrypted remote login. Should be off."],
  25: ["SMTP", "Mail delivery between servers."],
  53: ["DNS", "Name lookups. Often abused for amplification and tunneling."],
  67: ["DHCP server", "Hands out IP addresses."],
  68: ["DHCP client", "Receives IP addresses."],
  69: ["TFTP", "Trivial file transfer with no authentication."],
  80: ["HTTP", "Unencrypted web traffic."],
  110: ["POP3", "Mail download, unencrypted."],
  123: ["NTP", "Time sync. Can be abused for amplification."],
  135: ["MS RPC", "Windows remote procedure calls. Never expose to the internet."],
  137: ["NetBIOS", "Legacy Windows name service."],
  139: ["NetBIOS session", "Legacy Windows file sharing."],
  143: ["IMAP", "Mail access, unencrypted."],
  161: ["SNMP", "Device monitoring. Default community strings are a risk."],
  389: ["LDAP", "Directory lookups, unencrypted."],
  443: ["HTTPS", "Encrypted web traffic (TLS)."],
  445: ["SMB", "Windows file sharing. Famous for WannaCry. Never expose to the internet."],
  465: ["SMTPS", "Mail submission over TLS."],
  514: ["Syslog", "Log forwarding."],
  587: ["SMTP submission", "Mail submission from clients."],
  636: ["LDAPS", "Directory lookups over TLS."],
  993: ["IMAPS", "Mail access over TLS."],
  995: ["POP3S", "Mail download over TLS."],
  1433: ["MS SQL Server", "Database. Keep it off the public internet."],
  1521: ["Oracle DB", "Database listener."],
  3306: ["MySQL", "Database. Bind to localhost or a private network only."],
  3389: ["RDP", "Windows remote desktop. A top ransomware entry point."],
  5432: ["PostgreSQL", "Database. Keep private."],
  5900: ["VNC", "Remote desktop, weak by default."],
  6379: ["Redis", "In-memory database, often left open without a password."],
  8080: ["HTTP alternate", "Dev servers and proxies."],
  8443: ["HTTPS alternate", "Admin consoles and dev servers."],
  27017: ["MongoDB", "Database. Many breaches came from open instances."],
};

function portReply(q: string): BrainOut | null {
  const num = /\bport\s*(?:number\s*)?(\d{1,5})\b/.exec(q) ?? /\b(\d{1,5})\s*\/\s*(?:tcp|udp)\b/.exec(q);
  if (num) {
    const p = Number(num[1]);
    if (p > 65535) return { text: "Port numbers go from 0 to 65535." };
    const e = PORTS[p];
    if (e) return { text: `**Port ${p} is ${e[0]}.** ${e[1]}`, suggestions: ["Port 3389", "Port 22", "Port 445"] };
    const kind = p < 1024 ? "a well-known (system) port" : p < 49152 ? "a registered port" : "a dynamic / ephemeral port";
    return { text: `Port ${p} is ${kind}. I don't have a standard service listed for it, so check the IANA port registry before assuming what runs there.` };
  }
  const named = /\bwhat port (?:does|is|do)\s+(?:the\s+)?([a-z0-9 ]{2,20}?)\s*(?:use|running|listen)?\??$/.exec(q);
  if (named) {
    const name = named[1]!.trim();
    const hit = Object.entries(PORTS).find(([, v]) => v[0].toLowerCase().split(" ")[0] === name.split(" ")[0]);
    if (hit) return { text: `**${hit[1][0]}** uses port ${hit[0]}. ${hit[1][1]}` };
  }
  return null;
}

// ---------- math (no eval) ----------
function calc(src: string): number | null {
  const s = src.replace(/\s+/g, "").replace(/x/gi, "*").replace(/\^/g, "**");
  if (!/^[\d+\-*/().%]+$/.test(s)) return null;
  let i = 0;
  const peek = () => s[i];
  const num = (): number => {
    if (peek() === "(") { i++; const v = expr(); if (peek() !== ")") throw Error("paren"); i++; return v; }
    if (peek() === "-") { i++; return -num(); }
    const m = /^\d+(?:\.\d+)?/.exec(s.slice(i));
    if (!m) throw Error("num");
    i += m[0].length;
    return Number(m[0]);
  };
  const pow = (): number => { const b = num(); if (s.startsWith("**", i)) { i += 2; return b ** pow(); } return b; };
  const term = (): number => {
    let v = pow();
    for (;;) {
      if (s.startsWith("**", i)) break;
      const c = peek();
      if (c === "*") { i++; v *= pow(); } else if (c === "/") { i++; v /= pow(); } else if (c === "%") { i++; v %= pow(); } else break;
    }
    return v;
  };
  function expr(): number {
    let v = term();
    for (;;) { const c = peek(); if (c === "+") { i++; v += term(); } else if (c === "-") { i++; v -= term(); } else break; }
    return v;
  }
  try { const v = expr(); return i === s.length && Number.isFinite(v) ? v : null; } catch { return null; }
}

// ---------- hash / base64 ----------
async function digest(algo: string, text: string): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null;
  const buf = await crypto.subtle.digest(algo, new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const b64e = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const b64d = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));

// ---------- live checks ----------
async function probe(): Promise<number | null> {
  const t0 = performance.now();
  try { await fetch(asset(`index.html?ai=${Math.random().toString(36).slice(2)}`), { method: "HEAD", cache: "no-store" }); return performance.now() - t0; } catch { return null; }
}
async function liveTest(): Promise<BrainOut> {
  const r: number[] = []; let lost = 0;
  for (let i = 0; i < 8; i++) { const m = await probe(); if (m == null) lost++; else r.push(m); }
  let api = "not reachable (the backend API may be stopped or this is a static host)";
  try { const t0 = performance.now(); const res = await fetch("/api/health", { cache: "no-store" }); api = res.ok ? `up (${(performance.now() - t0).toFixed(0)} ms)` : `answered with status ${res.status}`; } catch { /* keep default */ }
  if (!r.length) return { text: "All 8 probes to this site failed, so your browser can't reach the server right now.", suggestions: ["Open Network Monitor"] };
  const avg = r.reduce((a, b) => a + b, 0) / r.length;
  let jit = 0; for (let i = 1; i < r.length; i++) jit += Math.abs(r[i]! - r[i - 1]!);
  jit = r.length > 1 ? jit / (r.length - 1) : 0;
  return {
    text: "Measured just now from your browser to this site:\n" + fence(
      `Probes     8 sent, ${lost} lost (${((lost / 8) * 100).toFixed(0)}% loss)\nLatency    min ${Math.min(...r).toFixed(0)} / avg ${avg.toFixed(0)} / max ${Math.max(...r).toFixed(0)} ms\nJitter     ${jit.toFixed(1)} ms\nBackend    ${api}`,
    ) + "The Network Monitor page runs this continuously and charts it.",
    suggestions: ["Open Network Monitor", "What is jitter?"],
  };
}

// ---------- quiz ----------
type Q = { q: string; o: string[]; a: number; why: string };
const QUIZ: Q[] = [
  { q: "Which port does HTTPS use by default?", o: ["80", "443", "22", "3389"], a: 1, why: "HTTPS is HTTP over TLS on port 443." },
  { q: "What does a firewall primarily do?", o: ["Filters traffic by rules", "Encrypts disks", "Backs up files", "Cracks passwords"], a: 0, why: "A firewall allows or blocks traffic based on rules about source, destination and port." },
  { q: "A SYN flood abuses which protocol step?", o: ["DNS lookup", "TCP handshake", "TLS certificate check", "ARP reply"], a: 1, why: "It sends many SYNs and never finishes the handshake, filling the server's half-open connection table." },
  { q: "Which is the strongest protection against phishing-stolen passwords?", o: ["A longer password", "Multi-factor authentication", "Changing it monthly", "Hiding the username"], a: 1, why: "A stolen password alone no longer works when a second factor is required. Hardware keys resist phishing best." },
  { q: "How many usable hosts are in a /24 network?", o: ["254", "256", "255", "250"], a: 0, why: "256 addresses minus the network and broadcast addresses." },
  { q: "SQL injection is prevented best by:", o: ["Parameterized queries", "Hiding error pages", "Longer passwords", "A bigger server"], a: 0, why: "Parameters keep user input as data so it can never become part of the SQL command." },
  { q: "In STRIDE, what does the S stand for?", o: ["Scanning", "Spoofing", "Sniffing", "Staging"], a: 1, why: "Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege." },
  { q: "Which one is a DDoS rather than a DoS?", o: ["One laptop flooding a server", "Thousands of infected devices flooding a server", "A password guess", "A phishing email"], a: 1, why: "The D means distributed: many sources at once, usually a botnet." },
  { q: "What is beaconing in a botnet?", o: ["Regular check-ins to the controller", "A Wi-Fi name broadcast", "A port scan", "A firewall log"], a: 0, why: "Infected hosts call home on a timer. That regularity is what detectors look for." },
  { q: "What does the 'least privilege' principle say?", o: ["Give everyone admin", "Give only the access needed", "Block all access", "Share one account"], a: 1, why: "Less access means less damage when an account is compromised." },
  { q: "Which address is private?", o: ["8.8.8.8", "172.20.4.9", "1.1.1.1", "142.250.1.1"], a: 1, why: "172.16.0.0 to 172.31.255.255 is private space (RFC 1918)." },
  { q: "Stored XSS differs from reflected XSS because it:", o: ["Lives in the server's data and hits every viewer", "Only works offline", "Needs no browser", "Steals disks"], a: 0, why: "Stored XSS is saved (for example in a comment) and runs for everyone who loads it." },
];
let pendingQuiz: Q | null = null;

export function quizGrade(raw: string): BrainOut | null {
  if (!pendingQuiz) return null;
  const q = pendingQuiz;
  const t = raw.trim().toLowerCase();
  const idx = q.o.findIndex((o, i) => t === o.toLowerCase() || t === `${"abcd"[i]}) ${o}`.toLowerCase() || t === "abcd"[i]);
  if (idx < 0) { pendingQuiz = null; return null; }
  pendingQuiz = null;
  return { text: (idx === q.a ? "**Correct.** " : `**Not quite.** The answer is ${q.o[q.a]}. `) + q.why, suggestions: ["Quiz me", "Test my connection", "Help"] };
}

const JOKES = [
  "There are 10 kinds of people: those who understand binary and those who don't.",
  "Why did the hacker break up with the firewall? It kept blocking every advance.",
  "A SQL query walks into a bar, walks up to two tables and asks: can I join you?",
  "My password is the last 8 digits of pi. Nobody can guess it, and I can't either.",
  "The cloud is just someone else's computer with better marketing.",
  "I would tell you a UDP joke, but you might not get it.",
];

// ---------- tool dispatcher ----------
export async function toolReply(raw: string): Promise<BrainOut | null> {
  const q = raw.trim();
  const low = q.toLowerCase();

  const sub = /(\d{1,3}(?:\.\d{1,3}){3})\s*\/\s*(\d{1,2})\b/.exec(q);
  if (sub) {
    const into = /\b(?:into|in)\s+(\d{1,2})\s+(?:equal\s+)?(?:sub)?nets?\b/i.exec(q) ?? /\bsplit\b.*\/\d{1,2}\D+(\d{1,2})\b/i.exec(q);
    const parts = into ? Number(into[1]) : 0;
    const out = parts ? splitSubnet(sub[1]!, Number(sub[2]), parts) : subnetCalc(sub[1]!, Number(sub[2]));
    if (out) return { text: out, suggestions: ["Subnet 10.0.0.0/22", "Split 192.168.1.0/24 into 4 subnets", "What is subnetting?"] };
  }

  const ipOnly = /\b(\d{1,3}(?:\.\d{1,3}){3})\b/.exec(q);
  if (ipOnly && /\b(private|public|internal|routable|classify|what kind|what type|is this ip|loopback)\b/i.test(q)) {
    const c = classify(ipOnly[1]!);
    if (c !== "invalid") return { text: `**${ipOnly[1]}** is ${c}.` };
  }

  const h = /\b(sha-?1|sha-?256|sha-?384|sha-?512)\b[^"'`]*?(?:of|for|:)\s*["'`]?(.+?)["'`]?\s*$/i.exec(q);
  if (h) {
    const algo = h[1]!.toUpperCase().replace("SHA", "SHA-").replace("SHA--", "SHA-");
    const d = await digest(algo, h[2]!);
    if (d) return { text: `${algo} of "${h[2]}":\n` + fence(d) + "Hashes are one-way: you can check a match but not reverse it." };
  }

  const b = /\bbase64\s+(encode|decode)\s*:?\s*(.+)$/i.exec(q) ?? /\b(encode|decode)\s+(.+?)\s+(?:in|to|from|as)\s+base64\b/i.exec(q);
  if (b) {
    try {
      const out = b[1]!.toLowerCase() === "encode" ? b64e(b[2]!) : b64d(b[2]!.trim());
      return { text: `Base64 ${b[1]!.toLowerCase()}d:\n` + fence(out) + "Base64 is an encoding, not encryption. Anyone can decode it." };
    } catch { return { text: "That isn't valid Base64, so it can't be decoded." }; }
  }

  const pr = /\bport\b|\b\d{1,5}\s*\/\s*(?:tcp|udp)\b/i.test(q) ? portReply(low) : null;
  if (pr) return pr;

  const dl = /(\d+(?:\.\d+)?)\s*(kb|mb|gb|tb)\b.*?(?:at|over|on|with)\s*(\d+(?:\.\d+)?)\s*(kbps|mbps|gbps)/i.exec(q);
  if (dl) {
    const mult: Record<string, number> = { kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12 };
    const bits = Number(dl[1]) * mult[dl[2]!.toLowerCase()]! * 8;
    const bps = Number(dl[3]) * ({ kbps: 1e3, mbps: 1e6, gbps: 1e9 } as Record<string, number>)[dl[4]!.toLowerCase()]!;
    const s = bits / bps;
    const t = s < 90 ? `${s.toFixed(1)} seconds` : s < 5400 ? `${(s / 60).toFixed(1)} minutes` : `${(s / 3600).toFixed(2)} hours`;
    return { text: `${dl[1]} ${dl[2]!.toUpperCase()} at ${dl[3]} ${dl[4]!.replace("bps", "bps")} takes about **${t}** (ideal case, no overhead or congestion).` };
  }
  const conv = /(\d+(?:\.\d+)?)\s*(mbps|gbps|kbps)\s*(?:in|to|=)\s*(mb\/s|gb\/s|kb\/s|mbyte|megabytes)/i.exec(q);
  if (conv) {
    const bps = Number(conv[1]) * ({ kbps: 1e3, mbps: 1e6, gbps: 1e9 } as Record<string, number>)[conv[2]!.toLowerCase()]!;
    return { text: `${conv[1]} ${conv[2]} = **${(bps / 8 / 1e6).toFixed(2)} MB/s**. Divide megabits by 8 to get megabytes.` };
  }

  const m = /^(?:what is|what's|calculate|calc|compute|solve)?\s*([\d\s+\-*/().%^x]{3,})\s*\??$/i.exec(q);
  if (m && /\d\s*[+\-*/^%x]\s*\d|\(/.test(m[1]!)) {
    const v = calc(m[1]!);
    if (v != null) return { text: `**${Number.isInteger(v) ? v.toLocaleString() : +v.toPrecision(12)}**` };
  }

  if (/\b(test|check|measure|run|ping)\b.*\b(my |the )?(connection|latency|network|internet|site|website|api|server|speed)\b/i.test(q) && !/\bwhat is\b/i.test(q)) return liveTest();

  if (/\b(what time is it|what'?s the time|current time|what day is it|today'?s date|what is the date)\b/i.test(q)) {
    const d = new Date();
    return { text: `It is ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} on ${d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", year: "numeric" })} (your device's clock).` };
  }

  if (/\bjoke\b/i.test(q)) return { text: JOKES[Math.floor(Math.random() * JOKES.length)]!, suggestions: ["Another joke", "Quiz me"] };

  if (/^(quiz me|another question|quiz|test me|ask me a question|another quiz)\b/i.test(q) || /\bquiz me\b/i.test(q)) {
    return quizQuestion();
  }

  return null;
}

// ---------- fuzzy search over the notes ----------
const STOP = new Set("a an the is are was were be been of to in on for and or with what whats how why does do did can could would should you your me my i it its this that these those about tell explain define please give some more between difference vs versus mean means work works used use using".split(" "));
const stem = (w: string) => w.replace(/(ing|ed|es|s)$/, (m, _x, off: number) => (off >= 3 ? "" : m));
const toks = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);

let cache: { n: number; docs: { t: BrainTopic; head: Set<string>; body: Set<string> }[]; idf: Map<string, number> } | null = null;
function index(topics: BrainTopic[]) {
  if (cache && cache.n === topics.length) return cache;
  const docs = topics.map((t) => ({ t, head: new Set(toks(t.key + " " + t.kw.join(" "))), body: new Set(toks(t.text)) }));
  const df = new Map<string, number>();
  docs.forEach((d) => new Set([...d.head, ...d.body]).forEach((w) => df.set(w, (df.get(w) ?? 0) + 1)));
  const idf = new Map<string, number>();
  df.forEach((c, w) => idf.set(w, Math.log(1 + docs.length / c)));
  cache = { n: topics.length, docs, idf };
  return cache;
}

function best(q: string, topics: BrainTopic[], n = 3): { t: BrainTopic; cov: number }[] {
  const { docs, idf } = index(topics);
  const qt = [...new Set(toks(q))];
  if (!qt.length) return [];
  const total = qt.reduce((a, w) => a + (idf.get(w) ?? 1.5), 0);
  return docs
    .map((d) => {
      let s = 0;
      for (const w of qt) {
        const wt = idf.get(w) ?? 1.5;
        if (d.head.has(w)) s += wt * 1.6; else if (d.body.has(w)) s += wt * 0.6;
      }
      return { t: d.t, cov: s / (total * 1.6) };
    })
    .sort((a, b) => b.cov - a.cov)
    .slice(0, n);
}

const short = (s: string) => (s.length > 420 ? s.slice(0, s.lastIndexOf(". ", 420) + 1 || 420) : s);

export function compareReply(raw: string, topics: BrainTopic[]): BrainOut | null {
  const q = raw.trim();
  if (!/difference between|compare|\bvs\.?\b|versus/i.test(q)) return null;
  return closestReply(q, topics, true);
}

export function closestReply(raw: string, topics: BrainTopic[], compareOnly = false): BrainOut | null {
  const q = raw.trim();
  const cmp = /(?:difference between|compare)\s+(.+?)\s+(?:and|with|to)\s+(.+?)\??$/i.exec(q) ?? /^(.+?)\s+(?:vs\.?|versus)\s+(.+?)\??$/i.exec(q);
  if (cmp) {
    const a = best(cmp[1]!, topics, 1)[0], b = best(cmp[2]!, topics, 1)[0];
    if (a && b && a.cov >= 0.7 && b.cov >= 0.7 && a.t.key !== b.t.key)
      return { text: `**${a.t.key}**\n${short(a.t.text)}\n\n**${b.t.key}**\n${short(b.t.text)}`, topicKey: b.t.key, suggestions: [`Explain ${a.t.key} simply`, `Explain ${b.t.key} simply`] };
  }
  if (compareOnly) return null;
  const r = best(q, topics, 3);
  const top = r[0];
  if (!top || top.cov < 0.4) return null;
  const sug = r.slice(1).filter((x) => x.cov >= 0.25).map((x) => `What is ${x.t.key}?`);
  return {
    text: (top.cov >= 0.7 ? "" : `Closest topic in my notes is **${top.t.key}**:\n`) + top.t.text,
    topicKey: top.t.key,
    suggestions: [...sug, "Go deeper", "Quiz me"].slice(0, 4),
  };
}

/** Start a quiz question (used by "Quiz me" and by a "yes" to a page's quiz offer). */
export function quizQuestion() {
  const item = QUIZ[Math.floor(Math.random() * QUIZ.length)]!;
  pendingQuiz = item;
  return { text: "**Quick question:** " + item.q, suggestions: item.o };
}
