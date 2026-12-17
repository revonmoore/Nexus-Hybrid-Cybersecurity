import { useState, useEffect, useRef, useCallback } from "react";
import { addSecurityEvent, checkRateLimit, validateAndLog, getSecurityEvents, getSecurityStatus, subscribeNexusQuery, subscribeNexusOpen } from "./NexusSecurity";
import { createSystemActivity } from "./services/database";

import { parseSiteCommands, describeAction } from "./siteCommands";
import { sendSiteAction } from "./SiteControlHost";
import { toolReply, closestReply, compareReply, quizGrade, quizQuestion } from "./AiBrain";
import { Streamed, FRESH } from "./AiRich";
import { VoicePicker, resolveVoice, type VoiceChoice, type VoiceOption } from "./NexusVoices";
import { siteVoice, chunkSite, loadVoiceStatus, hasVoice, forSpeech, VOICE_NAMES, type VoiceId, type VoiceStatus } from "./siteVoice";
import { parseNocCommand, sendNocCommand } from "./NocVoice";
import { pronounce, splitForSpeech, chunkForSpeech, wantsMore } from "./NexusSpeech";
import { voiceControl, voiceIntent, voiceIntentBest, learnPhrase, pageByLabel, looksLikeGoTo, MAIN_CHOICES } from "./AiVoice";
import { guideReply, followUpReply, pageTips, WELCOME_CHIPS } from "./AiGuide";
import { humanize } from "./AiHuman";
import { siteReply, siteHint } from "./AiSite";
import { screenQuestion, inScope, offTopicReply, normalizeQuery, buildVocab, norm as normQ } from "./AiGuard";
import { ALL_KNOW, knowledgeReply, KNOW_WORDS } from "./AiKnowledge2";
export type Page = "home" | "about" | "tech" | "cyber" | "network" | "database" | "threat" | "architecture" | "botnet" | "ddos" | "xss" | "avatar" | "models" | "monitor" | "platform" | "paper" | "film";

interface NexusAIProps {
  page: Page;
  setPage: (p: Page) => void;
  activeTheme: string;
  onThemeChange: (id: string) => void;
}

interface ChatMsg {
  id: string;
  role: "user" | "ai";
  text: string;
  time: string;
  navButton?: { label: string; page: Page };
  themeButtons?: boolean;
  clearConfirm?: boolean;
  suggestions?: string[];
  copied?: boolean;
  full?: boolean; // speak the whole message aloud, not just the first part
}

type Reply = {
  text: string;
  navButton?: { label: string; page: Page };
  themeButtons?: boolean;
  clearConfirm?: boolean;
  themeAction?: string;
  suggestions?: string[];
  topicKey?: string;
};

// ── Helpers ────────────────────────────────────────────────────────────────────

// Does the question contain this topic keyword? Short keywords such as "api", "ai" or "ip" must be whole words,
// otherwise "capital" would match "api" and "explain" would match "ai". Longer keywords still match inside words ("encrypt" in "encryption").
const KW_RE = new Map<string, RegExp>();
function kwIn(q: string, k: string): boolean {
  if (k.length >= 5) return q.includes(k);
  let re = KW_RE.get(k);
  if (!re) { re = new RegExp("(?:^|[^a-z0-9])" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?:s|es)?(?![a-z0-9])"); KW_RE.set(k, re); }
  return re.test(q);
}

function has(s: string, ...kws: string[]): boolean {
  return kws.some(k => s.includes(k));
}

function ts(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

// ── Knowledge base ─────────────────────────────────────────────────────────────

const TOPIC_IDS = ["aurora", "cyber", "void", "inferno", "neon", "crimson", "cosmic", "neoncity","wing","galactic","arrakis","grimdark","armor","gotham"] as const;

const PAGE_DESCS: Record<Page, string> = {
  home: "You're on the Home page: \"See every packet. Stop every threat.\" It shows what NEXUS does, a playground where you can launch an attack and watch the firewall respond, how an incident goes from a traffic spike to a closed ticket, who built it (Revon Moore, a senior at Kean University studying IT with a Cybersecurity minor), and the security controls behind every request.",
  about: "You're on the About Me page. This page covers Revon's approach to learning technology, hands-on IT experience, and personal interests including gaming, watching anime, reading comics and books, and building computers.",
  tech: "You're on the Technology Interests page. This page describes the areas of technology Revon finds most interesting: networking, systems administration, cloud technologies, infrastructure, and cybersecurity. It also reflects Revon's interest in continuing to learn and grow in the IT field.",
  cyber: "You're on the Cybersecurity Awareness page. This page shares Revon's current understanding of cybersecurity — what it means, why it matters, and the specific cybersecurity topics they are interested in learning more about.",
  platform: "You're on the Live Operations Console: a simulated traffic feed with a rotating globe, live charts, a packet stream you can filter and inspect, and a threat queue where you can block, rate-limit or dismiss incidents. Detectors run on the stream, so results differ every session.",
  monitor: "You're on the Network Monitor: live latency, jitter, packet loss, a link quality score, a connection test, service health checks and automatic alerts, all measured from your browser.",
  network: "You're on the Live Console, which replaced the old Security Dashboard: a live demo traffic feed, globe, packet inspector and threat queue.",
  database: "You're on Network Operations, the administrator command center. It has Overview, Traffic, Security and Admin tabs that read the real database, plus a blocklist, tickets and an event queue. Only signed-in administrators can open it.",
  threat: "You're on the Threat Modeling module — a STRIDE threat model of this website's architecture, with threats, risk ratings and mitigations.",
  architecture: "You're on the Secure Architecture module — the layers of this website (browser, server, application, database) and the security controls at each layer.",
  botnet: "You're on the Botnet Detection module — Isolation Forest and One-Class SVM trained on benign CIC-IDS2017 traffic and tested on botnet traffic, with results and a replay of real test flows.",
  ddos: "You're on the DoS/DDoS Detection module — how normal traffic differs from DoS and DDoS traffic in CIC-IDS2017, and how well a rule, Isolation Forest and One-Class SVM detect it.",
  xss: "You're on the XSS Security Lab — a safe, sandboxed demonstration of cross-site scripting, blocklist filters and output encoding.",
  avatar: "You're on the Digital Assistant page — upload a photo, create a digital person, then talk to it or give it commands.",
  paper: "You're on the Research Paper page, which links to the written report kept in Overleaf.",
  film: "You're on The Last Lantern film page: a short animated film made with AI, with captions built into the picture. Press play to watch it.",
  models: "You're on the Model Comparison module — the same set of models tested on exactly the same botnet traffic, with tables, ROC and precision-recall curves, and an overfitting check. The exact models and numbers are on the page.",
};

// Time-sensitive keywords — NEXUS does not claim live web access
const TIME_SENSITIVE_RE = /\b(latest|current version|most recent|right now|today.s|this week|this month|newest|just released|just announced|current release|current patch|live (cve|exploit|threat|news)|active exploit|recent (breach|attack|vuln))\b/i;

interface Topic {
  chip?: string;
  kw: string[];
  text: string;
  key: string;
}

const TOPICS: Topic[] = [

  // ── Security questions and project modules (added for site control + offline answers) ──
  {
    key: "model comparison",
    kw: ["model comparison", "compare models", "compare the models", "which model is best", "ten models", "10 models", "overfitting", "roc curve", "precision recall", "confusion matrix"],
    text: "The Model Comparison module tests every model on exactly the same botnet traffic from CIC-IDS2017, split by blocks so near-duplicate flows never land on both sides. It reports precision, recall, F1, ROC and precision-recall curves, confusion matrices, training-versus-test scores to detect overfitting, and training time. You can run the same models yourself in Google Colab and drop the result file on the page. The page lists the exact models and numbers, so I do not repeat them here.",
  },
  {
    key: "mfa how it works",
    kw: ["multi factor authentication", "multifactor authentication", "multi-factor authentication", "two factor", "two-factor", "2fa", "mfa"],
    text: "Multi-factor authentication (MFA) asks for two or more different kinds of proof before it lets you in: something you know (a password or PIN), something you have (a phone prompt, authenticator app code or hardware security key), and something you are (a fingerprint or face scan). After you enter your password, the site asks for the second factor, so a stolen password alone is not enough. Hardware keys and authenticator apps are stronger than text-message codes, which can be intercepted or redirected. Turn MFA on for email, banking and school accounts first.",
  },
  {
    key: "dos vs ddos",
    kw: ["difference between dos and ddos", "dos vs ddos", "dos versus ddos", "dos and ddos difference", "difference between dos"],
    text: "A DoS (denial-of-service) attack comes from a single source that tries to overwhelm a service so real users cannot use it. A DDoS (distributed denial-of-service) attack does the same from many sources at once, often devices in a botnet. Blocking one address stops a DoS but not a DDoS, which is why DDoS attacks are harder to stop and can deliver far more traffic. Defenses include rate limiting, traffic filtering, content delivery networks, extra capacity, and monitoring that detects unusual traffic early.",
  },
  {
    key: "sql injection",
    kw: ["sql injection", "sqli", "sql injections"],
    text: "SQL injection happens when an application builds a database query by pasting in text typed by a user. An attacker types SQL code instead of normal data, which can bypass a login, expose other people's records, or change data. The main defense is parameterized queries (prepared statements), which keep user input separate from the query. Also validate input, give the database account only the permissions it needs, hide detailed database errors from users, and keep software updated.",
  },
  {
    key: "xss",
    kw: ["xss", "cross site scripting", "cross-site scripting"],
    text: "Cross-site scripting (XSS) happens when a website shows user-supplied text as part of a page without making it safe, so an attacker's script runs in other visitors' browsers. It can steal session data, change what the page shows, or send people to fake pages. Defenses: encode output so text stays text, avoid inserting raw HTML, use a Content-Security-Policy, set HttpOnly on session cookies, and validate input. A blocklist filter alone is not enough, because attackers find variations. The XSS Security Lab on this site demonstrates this safely in sandboxed frames.",
  },
  {
    key: "hacked",
    kw: ["been hacked", "got hacked", "was hacked", "is hacked", "computer hacked", "account hacked", "suspect my computer", "compromised"],
    text: "If you think your computer or account has been hacked: 1) Disconnect from the internet (unplug Ethernet or turn off Wi-Fi) to stop further access. 2) From a different, trusted device, change the password for the affected account and for any account that reused it. 3) Turn on multi-factor authentication. 4) Run a full scan with up-to-date security software. 5) Check for unknown programs, forwarding rules, and recent sign-ins. 6) Tell your IT or security team or your school or employer, and report fraud to your bank if money is involved. If the machine stays suspicious, back up your files and reinstall the operating system.",
  },
  {
    key: "suspicious website",
    kw: ["suspicious website", "fake website", "unsafe website", "spot a fake website", "identify a suspicious"],
    text: "Signs of a suspicious website: a web address with small misspellings or extra words (for example a bank name followed by unrelated text), no HTTPS padlock (though a padlock alone does not prove safety), pressure to act immediately, requests for passwords or payment by unusual methods, poor spelling and design, and pop-ups demanding downloads. Type the address yourself or use a saved bookmark instead of clicking links in messages, and check the site's domain carefully before signing in.",
  },
  {
    key: "personal information",
    kw: ["protect my personal information", "protect personal information", "personal information online", "online privacy", "protect my privacy"],
    text: "To protect personal information online: share only what is needed, never post your address, phone number, student ID or financial details publicly, use a unique strong password for each account with a password manager, turn on multi-factor authentication, review privacy settings on social media, be careful with links and attachments, use HTTPS sites, keep devices updated, and use public Wi-Fi only with a VPN or avoid sensitive logins on it.",
  },
  {
    key: "malware protection",
    kw: ["protect my computer from malware", "protect from malware", "prevent malware", "malware protection", "avoid malware"],
    text: "To protect a computer from malware: install updates for the operating system and apps, use reputable security software, download software only from official sources, do not open unexpected attachments or links, use a standard (non-administrator) account for daily work, keep backups following the 3-2-1 rule, and enable the firewall. If you suspect infection, disconnect from the network and scan.",
  },
  {
    key: "botnet project",
    kw: ["botnet detection", "botnet detection module", "botnet research", "botnet project", "your botnet", "botnet page"],
    text: "The Botnet Detection module tests whether two anomaly-detection models, Isolation Forest and One-Class SVM, can spot botnet traffic after learning only from normal traffic. They train on Monday benign flows from the CIC-IDS2017 dataset and are tested on Friday botnet flows. It also reports an improvement experiment (fewer features and a validated alert threshold). Open the Botnet Detection page to see the measured results and replay real test flows.",
  },
  {
    key: "ddos project",
    kw: ["ddos detection", "dos detection", "dos ddos detection module", "ddos research", "ddos project", "your ddos"],
    text: "The DoS/DDoS Detection module compares normal and attack traffic in CIC-IDS2017 and tests three detectors that never see attacks during training: a packet-rate rule, Isolation Forest and One-Class SVM. In the measured results the One-Class SVM was best (F1 84.5% on DoS Wednesday and 68.4% on DDoS Friday), but on DDoS Friday it also raised false alarms on 30.6% of normal flows, so the conclusion is partial: learning from normal traffic helps as one signal, not as a complete defense. No attacks were launched against any real system.",
  },
  {
    key: "threat model project",
    kw: ["threat modeling module", "threat model project", "stride", "threat modeling page", "your threat model"],
    text: "The Threat Modeling module analyzes this website with the STRIDE method (Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege) across the browser, web server, application and database, and lists threats such as authentication attacks, SQL injection, XSS, denial of service, credential attacks and data leakage with mitigations.",
  },
  {
    key: "architecture project",
    kw: ["secure architecture module", "secure web architecture", "architecture project", "your architecture", "secure architecture page"],
    text: "The Secure Architecture module explains how security is built into each layer of this site: the frontend, web server, application layer, database, authentication, authorization, encryption, session management and input validation. Open the Secure Architecture page to select each component and see its controls.",
  },
  {
    key: "digital person help",
    kw: ["digital person", "digital assistant page", "avatar help", "how do i use the digital"],
    text: "On the Digital Assistant page you upload a photo (or an avatar image made with an AI tool), create the digital person, and then talk to it by typing or using the Speak button. It answers security questions with its voice and text, and it can also change the site when you give it commands such as 'set the background to dark blue' or 'play the film'. The photo stays in your browser and is not uploaded.",
  },
  {
    key: "site commands",
    kw: ["what commands", "voice commands", "what can you control", "what can i say", "site control", "control the website", "control on this website", "control this website"],
    text: "You can control this website by typing or speaking. Examples: 'Change the background to dark blue', 'Set the background to a computer security image', 'Make the text larger', 'Switch to dark mode', 'Play music', 'Pause the music', 'Change the music', 'Play the film', 'Show me the available products', 'Find a laptop under $1,000', 'Open the cybersecurity learning section', 'Take me to the botnet detection page', and 'Restore the original appearance'. Commands only change this web page; they cannot access your computer, files or other apps.",
  },
  {
    key: "project overview",
    kw: ["project overview", "overall project", "how does the project fit together", "how do the modules connect", "relationship between the assignments", "how are the assignments related", "assignments relate", "the assignments", "all assignments"],
    text: "This site is one security operations project. It starts with a proposed web application and its threat model, then a secure architecture, sign-in with user and administrator roles, and a monitoring dashboard. Research modules add botnet detection and DoS/DDoS detection using real network-flow data, and a safe XSS lab. The assistant and the digital person answer security questions and control the site. Each module builds on the same question: how can data and good design help protect a service and its users?",
  },

  // ── Existing cybersecurity foundations ──────────────────────────────────────
  {
    key: "cybersecurity",
    kw: ["cybersecurity", "cyber security", "what is cybersecurity", "define cybersecurity"],
    text: "Cybersecurity is the practice of protecting computer systems, networks, and data from unauthorized access, damage, or attacks. It spans personal device security all the way up to defending critical national infrastructure.",
  },
  {
    key: "network security",
    kw: ["network security", "what is network security"],
    text: "Network security involves the practices and technologies used to protect computer networks from unauthorized access, misuse, and cyberattacks. It includes firewalls, intrusion detection systems, access controls, and network segmentation.",
  },
  {
    key: "firewall",
    kw: ["firewall", "what is a firewall", "explain firewall"],
    text: "A firewall is a security system that monitors and controls network traffic based on predefined rules. It acts as a barrier between trusted internal networks and untrusted external ones, blocking unauthorized access while allowing legitimate traffic through.",
  },
  {
    key: "malware",
    kw: ["malware", "what is malware", "virus", "ransomware", "spyware"],
    text: "Malware (malicious software) refers to programs designed to damage, disrupt, or gain unauthorized access to systems. Examples include viruses, ransomware, trojans, worms, and spyware. Keeping software updated and using endpoint protection helps prevent infections.",
  },
  {
    key: "phishing",
    kw: ["phishing", "what is phishing", "phish attack"],
    text: "Phishing is a social engineering attack where an attacker impersonates a trusted source — such as a bank, employer, or IT department — through emails, texts, or fake websites to trick someone into revealing sensitive information like passwords or financial data.",
  },
  {
    key: "brute-force",
    kw: ["brute force", "brute-force", "brute force attack"],
    text: "A brute-force attack systematically tries every possible password or encryption key combination until the correct one is found. Defenses include strong passwords, account lockout policies, and MFA.",
  },
  {
    key: "port scanning",
    kw: ["port scan", "port scanning", "what is port scanning"],
    text: "Port scanning discovers which TCP/UDP ports on a system are open and potentially accepting connections. Network administrators use it for authorized security audits; it can also be used by attackers to identify potential entry points.",
  },
  {
    key: "failed login",
    kw: ["failed login", "failed login attempt", "login attempt"],
    text: "A failed login attempt occurs when incorrect credentials are submitted to a system. Multiple consecutive failures in a short period can indicate a brute-force or credential-stuffing attack and should trigger alerts or temporary lockouts.",
  },
  {
    key: "suspicious traffic",
    kw: ["suspicious traffic", "unusual traffic", "suspicious network"],
    text: "Suspicious network traffic refers to activity that deviates from established baselines — such as unusual data volumes, unexpected outbound connections, or traffic from unknown sources — which may indicate a security threat or compromised device.",
  },
  {
    key: "unauthorized access",
    kw: ["unauthorized access", "what is unauthorized access"],
    text: "Unauthorized access means gaining entry to a computer system, network, or data without proper permission. It is a central concern of cybersecurity and is addressed through strong authentication, access controls, and monitoring.",
  },
  {
    key: "authentication",
    kw: ["authentication", "what is authentication", "explain authentication"],
    text: "Authentication is the process of verifying the identity of a user or system before granting access. Common methods include passwords, biometrics, hardware tokens, and certificate-based authentication.",
  },
  {
    key: "mfa",
    kw: ["multi-factor", "mfa", "two-factor", "2fa", "multifactor"],
    text: "Multi-factor authentication (MFA) requires two or more verification factors — such as a password and a one-time code — to access an account. It significantly reduces the risk of account compromise even when passwords are stolen.",
  },
  {
    key: "encryption",
    kw: ["encryption", "what is encryption", "explain encryption"],
    text: "Encryption converts data into a coded format readable only by someone with the correct decryption key. It protects information both in transit (TLS/HTTPS) and at rest (disk encryption). Common algorithms include AES, RSA, and ECC.",
  },
  {
    key: "vpn",
    kw: ["vpn", "virtual private network", "what is a vpn"],
    text: "A VPN (Virtual Private Network) creates an encrypted tunnel over a public network, protecting data from interception and masking the user's IP address. VPNs are commonly used for remote work and privacy.",
  },
  {
    key: "password security",
    kw: ["password security", "strong password", "what is password security"],
    text: "Password security involves creating strong, unique passwords and managing them safely. Best practices: use long passphrases, avoid reusing passwords across accounts, and store them in a password manager. Enable MFA wherever possible.",
  },
  {
    key: "threat detection",
    kw: ["threat detection", "what is threat detection"],
    text: "Threat detection is the process of identifying potentially malicious activity, vulnerabilities, or anomalous behavior in a system or network. It relies on tools like SIEMs, IDS/IPS, and behavioral analytics.",
  },
  {
    key: "security monitoring",
    kw: ["security monitoring", "what is security monitoring"],
    text: "Security monitoring involves continuously observing systems and networks to detect and respond to threats, anomalies, and security events in real time. It is typically managed by a Security Operations Center (SOC).",
  },
  {
    key: "vulnerability",
    kw: ["vulnerability", "vulnerabilities", "what is a vulnerability"],
    text: "A vulnerability is a weakness in a system, application, or network configuration that could be exploited by an attacker. Regular patching, configuration reviews, and vulnerability scanning are core defenses.",
  },

  // ── Networking ──────────────────────────────────────────────────────────────
  {
    key: "ip address",
    kw: ["ip address", "what is an ip", "what is ip", "what is an ip address"],
    text: "An IP address is a unique numerical label assigned to each device on a network for identification and communication. IPv4 uses 32-bit addresses (e.g. 192.168.1.1); IPv6 uses 128-bit hexadecimal addresses to accommodate the growing number of connected devices.",
  },
  {
    key: "ipv4",
    kw: ["ipv4", "what is ipv4", "explain ipv4"],
    text: "IPv4 (Internet Protocol version 4) uses 32-bit addresses, allowing roughly 4.3 billion unique addresses. It uses dotted-decimal notation (e.g. 10.0.0.1). Private address ranges (192.168.x.x, 10.x.x.x, 172.16-31.x.x) are used in internal networks, with NAT translating to public IPs.",
  },
  {
    key: "ipv6",
    kw: ["ipv6", "what is ipv6", "explain ipv6"],
    text: "IPv6 (Internet Protocol version 6) uses 128-bit addresses written in hexadecimal (e.g. 2001:0db8::1), providing an essentially unlimited address space. It was developed to replace IPv4 as public IPv4 addresses became exhausted.",
  },
  {
    key: "subnetting",
    kw: ["subnetting", "subnet", "subnet mask", "what is subnetting"],
    text: "Subnetting divides a large IP network into smaller logical segments (subnets) to improve performance, security, and manageability. A subnet mask (or CIDR prefix like /24) defines which portion of an IP address identifies the network vs. the host.",
  },
  {
    key: "nat",
    kw: ["nat", "network address translation", "what is nat"],
    text: "NAT (Network Address Translation) maps private IP addresses used inside a network to a single public IP address when communicating with the internet. It conserves public IP addresses and adds a layer of obscurity to internal network structure.",
  },
  {
    key: "vlan",
    kw: ["vlan", "vlans", "virtual lan", "what is a vlan"],
    text: "A VLAN (Virtual Local Area Network) logically segments a physical network into isolated broadcast domains without requiring separate physical hardware. VLANs improve security and reduce congestion by separating traffic — for example, keeping employee devices separate from servers.",
  },
  {
    key: "tcp/ip",
    kw: ["tcp ip", "tcp/ip", "what is tcp", "what is tcp ip", "explain tcp"],
    text: "TCP/IP is the foundational protocol suite of the internet. TCP (Transmission Control Protocol) ensures reliable, ordered delivery of data using handshakes and acknowledgments. IP (Internet Protocol) handles addressing and routing packets across networks.",
  },
  {
    key: "osi model",
    kw: ["osi model", "osi", "osi layers", "what is the osi model"],
    text: "The OSI (Open Systems Interconnection) model describes network communication in 7 layers: Physical, Data Link, Network, Transport, Session, Presentation, and Application. It provides a framework for understanding where protocols operate and where problems occur during troubleshooting.",
  },
  {
    key: "routing",
    kw: ["routing", "what is routing", "explain routing", "network routing"],
    text: "Routing is the process of selecting paths for data packets to travel across networks. Routers use routing protocols (like OSPF, BGP, or RIP) and routing tables to determine the best path to a destination.",
  },
  {
    key: "switching",
    kw: ["switching", "what is switching", "network switching"],
    text: "Network switching forwards data frames within a local network based on MAC addresses. Switches operate at Layer 2 of the OSI model, learning which devices are on which ports and directing traffic only to the intended recipient.",
  },
  {
    key: "dns",
    kw: ["dns", "domain name system", "what is dns", "explain dns"],
    text: "DNS (Domain Name System) translates human-readable domain names (e.g. google.com) into IP addresses computers use to communicate. It operates like a phonebook for the internet, using a hierarchy of DNS servers for resolution.",
  },
  {
    key: "dhcp",
    kw: ["dhcp", "dynamic host configuration", "what is dhcp"],
    text: "DHCP (Dynamic Host Configuration Protocol) automatically assigns IP addresses, subnet masks, default gateways, and DNS servers to devices joining a network. Without DHCP, administrators would need to manually configure each device.",
  },
  {
    key: "router",
    kw: ["what is a router", "explain router", "what does a router do"],
    text: "A router is a networking device that forwards data packets between different networks. It connects your local network to the internet, uses routing tables to determine the best path for packets, and typically provides NAT and DHCP services for home or small office networks.",
  },
  {
    key: "network switch",
    kw: ["network switch", "what is a switch", "what does a switch do", "explain switch"],
    text: "A network switch connects multiple devices within a LAN and forwards frames only to the correct destination port using MAC address tables. Managed switches support VLANs, port security, and traffic monitoring.",
  },
  {
    key: "wireless networking",
    kw: ["wireless", "wifi", "wi-fi", "wireless networking", "what is wifi"],
    text: "Wireless networking uses radio waves to connect devices without physical cables. Wi-Fi standards (802.11a/b/g/n/ac/ax) define speeds and frequencies. Security protocols like WPA3 encrypt wireless traffic. Wireless networks require careful security configuration to prevent unauthorized access.",
  },
  {
    key: "ethernet",
    kw: ["ethernet", "what is ethernet", "explain ethernet"],
    text: "Ethernet is the standard wired networking technology for LANs, defined by IEEE 802.3. It uses cables (Cat5e, Cat6, fiber) to connect devices at speeds from 10 Mbps to 100 Gbps. It is generally faster and more reliable than wireless.",
  },
  {
    key: "load balancing",
    kw: ["load balancing", "load balancer", "what is load balancing"],
    text: "Load balancing distributes incoming network traffic across multiple servers to prevent any single server from becoming overwhelmed. It improves availability, reliability, and scalability of applications and services.",
  },
  {
    key: "proxy server",
    kw: ["proxy server", "proxy", "what is a proxy", "what is a proxy server"],
    text: "A proxy server acts as an intermediary between clients and the internet, forwarding requests on behalf of clients. It can provide caching, content filtering, anonymity, and access control. A reverse proxy sits in front of servers to distribute load and protect them.",
  },
  {
    key: "lan",
    kw: ["what is lan", "local area network", "explain lan"],
    text: "A LAN (Local Area Network) connects devices within a limited area such as a home, office, or campus, allowing them to share resources, communicate, and access the internet through a common gateway.",
  },
  {
    key: "wan",
    kw: ["what is wan", "wide area network", "explain wan"],
    text: "A WAN (Wide Area Network) spans large geographic areas, connecting multiple LANs across cities or countries using leased lines, MPLS, or the internet. The internet itself is the world's largest WAN.",
  },
  {
    key: "man",
    kw: ["man network", "metropolitan area network", "what is a man"],
    text: "A MAN (Metropolitan Area Network) connects networks across a city or metropolitan region — larger than a LAN but smaller than a WAN. Universities, city governments, and ISPs often operate MANs.",
  },
  {
    key: "sd-wan",
    kw: ["sd-wan", "software defined wan", "what is sd-wan"],
    text: "SD-WAN (Software-Defined Wide Area Network) uses software to intelligently manage and optimize traffic across WAN connections. It allows organizations to use multiple connection types (broadband, MPLS, LTE) dynamically and centrally manage routing policies.",
  },
  {
    key: "network segmentation",
    kw: ["network segmentation", "what is network segmentation"],
    text: "Network segmentation divides a network into isolated zones to limit lateral movement in the event of a breach. If one segment is compromised, the attacker cannot easily access others. It is a fundamental principle of defense-in-depth architecture.",
  },
  {
    key: "zero trust networking",
    kw: ["zero trust", "zero trust network", "what is zero trust"],
    text: "Zero Trust is a security model based on the principle of 'never trust, always verify.' Every user, device, and connection is authenticated and authorized regardless of whether it is inside or outside the network perimeter. It replaces the traditional 'trusted internal network' assumption.",
  },
  {
    key: "network ports",
    kw: ["network port", "tcp port", "udp port", "what are network ports", "ports and protocols"],
    text: "Network ports are logical endpoints for communication, identified by numbers (0–65535). Well-known ports include 80 (HTTP), 443 (HTTPS), 22 (SSH), 25 (SMTP), and 53 (DNS). Ports allow multiple services to run on the same IP address simultaneously.",
  },

  // ── Systems Administration ──────────────────────────────────────────────────
  {
    key: "windows",
    kw: ["windows os", "microsoft windows", "what is windows", "explain windows"],
    text: "Windows is Microsoft's graphical operating system, widely used on personal computers and enterprise workstations. It includes features like Active Directory integration, Group Policy management, PowerShell, and Hyper-V virtualization for enterprise environments.",
  },
  {
    key: "windows server",
    kw: ["windows server", "what is windows server", "explain windows server"],
    text: "Windows Server is Microsoft's server operating system for enterprise environments. It provides Active Directory, DNS, DHCP, file sharing (SMB), IIS web hosting, Hyper-V virtualization, and centralized management through Server Manager and PowerShell.",
  },
  {
    key: "active directory",
    kw: ["active directory", "what is active directory", "explain active directory", "ad"],
    text: "Active Directory (AD) is Microsoft's directory service for managing users, computers, and resources in a Windows network. It handles authentication (Kerberos), authorization, Group Policy, and organizational unit structure. It is fundamental to most enterprise IT environments.",
  },
  {
    key: "group policy",
    kw: ["group policy", "gpo", "what is group policy", "explain group policy"],
    text: "Group Policy is a Windows feature that allows administrators to centrally manage settings for users and computers in an Active Directory environment. GPOs can enforce security settings, software installations, desktop configurations, and restrictions across an entire organization.",
  },
  {
    key: "file permissions",
    kw: ["file permissions", "permissions", "what are file permissions", "ntfs permissions", "linux permissions"],
    text: "File permissions control who can read, write, or execute files and directories. In Linux, permissions use the rwx model (read/write/execute) for owner, group, and others. In Windows, NTFS permissions provide fine-grained access control through Access Control Lists (ACLs).",
  },
  {
    key: "patch management",
    kw: ["patch management", "patching", "what is patch management", "software updates"],
    text: "Patch management is the process of identifying, acquiring, testing, and applying software updates (patches) to fix vulnerabilities, bugs, or performance issues. Timely patching is one of the most effective defenses against cyberattacks.",
  },
  {
    key: "backup and recovery",
    kw: ["backup", "backup and recovery", "disaster recovery", "what is a backup"],
    text: "Backup and recovery involves creating copies of data that can be restored after loss, corruption, or attack. The 3-2-1 rule recommends 3 copies of data, on 2 different media types, with 1 copy offsite. Regular backup testing ensures recoverability.",
  },
  {
    key: "ssh",
    kw: ["ssh", "secure shell", "what is ssh", "explain ssh"],
    text: "SSH (Secure Shell) is a cryptographic protocol for secure remote administration of systems over a network. It replaces older insecure protocols like Telnet by encrypting the entire session. SSH key-based authentication is more secure than passwords.",
  },
  {
    key: "powershell",
    kw: ["powershell", "what is powershell", "explain powershell"],
    text: "PowerShell is Microsoft's task automation and configuration management framework, combining a command-line shell with a scripting language. It is used extensively for Windows server administration, automation, Active Directory management, and security operations.",
  },
  {
    key: "bash",
    kw: ["bash", "bash scripting", "what is bash", "bash shell"],
    text: "Bash (Bourne Again Shell) is the default command-line shell on most Linux and macOS systems. It is used for system administration, scripting, automation, and security tasks. Bash scripts can automate repetitive tasks like backups, log parsing, and system monitoring.",
  },
  {
    key: "linux",
    kw: ["linux", "what is linux", "explain linux"],
    text: "Linux is an open-source operating system kernel widely used in servers, cloud infrastructure, containers, and cybersecurity tools. Distributions like Ubuntu, Red Hat, CentOS, and Debian package Linux with tools and desktop environments for different use cases.",
  },
  {
    key: "system logs",
    kw: ["system logs", "log files", "what are system logs", "syslog", "event log"],
    text: "System logs record events, errors, and activities on a computer or network device. In Linux, logs are typically found in /var/log/. In Windows, the Event Viewer provides access to System, Security, and Application logs. Log analysis is critical for troubleshooting and security investigations.",
  },
  {
    key: "remote administration",
    kw: ["remote administration", "remote management", "rdp", "remote desktop", "remote access"],
    text: "Remote administration allows IT administrators to manage systems without being physically present. Common tools include SSH (Linux), RDP (Windows Remote Desktop), and management platforms like Ansible or SCCM. Securing remote access through VPN and MFA is essential.",
  },

  // ── Cloud Computing ─────────────────────────────────────────────────────────
  {
    key: "cloud computing",
    kw: ["cloud computing", "what is cloud", "what is cloud computing", "the cloud"],
    text: "Cloud computing delivers computing resources — servers, storage, databases, networking, software — over the internet on a pay-as-you-go basis. It offers scalability, flexibility, and reduced capital costs compared to owning physical infrastructure.",
  },
  {
    key: "aws",
    kw: ["aws", "amazon web services", "what is aws"],
    text: "AWS (Amazon Web Services) is the world's largest cloud platform, offering hundreds of services including compute (EC2), storage (S3), databases (RDS), networking, machine learning, and security. Note: I don't have live access to current AWS pricing or feature availability.",
  },
  {
    key: "azure",
    kw: ["azure", "microsoft azure", "what is azure"],
    text: "Microsoft Azure is a major cloud platform providing compute, storage, networking, databases, AI, and DevOps services with deep integration into Microsoft enterprise tools like Active Directory, Office 365, and Windows Server. Note: I don't have live access to current Azure service details.",
  },
  {
    key: "google cloud",
    kw: ["google cloud", "gcp", "what is google cloud"],
    text: "Google Cloud Platform (GCP) is Google's suite of cloud services, known for its strength in data analytics (BigQuery), AI/ML, and Kubernetes (GKE). It competes with AWS and Azure for enterprise workloads. Note: I don't have live access to current GCP service details.",
  },
  {
    key: "iaas",
    kw: ["iaas", "infrastructure as a service", "what is iaas"],
    text: "IaaS (Infrastructure as a Service) provides virtualized computing infrastructure — servers, storage, and networking — over the internet. Users manage the OS and applications while the provider manages physical hardware. Examples: EC2 (AWS), Azure VMs.",
  },
  {
    key: "paas",
    kw: ["paas", "platform as a service", "what is paas"],
    text: "PaaS (Platform as a Service) provides a managed platform for developing and deploying applications without managing underlying infrastructure. Developers focus on code while the provider handles OS, runtime, and scaling. Examples: AWS Elastic Beanstalk, Azure App Service.",
  },
  {
    key: "saas",
    kw: ["saas", "software as a service", "what is saas"],
    text: "SaaS (Software as a Service) delivers fully managed applications over the internet. Users access software through a browser without installing or maintaining anything. Examples include Microsoft 365, Google Workspace, Salesforce, and Zoom.",
  },
  {
    key: "virtual machines",
    kw: ["virtual machine", "vm", "what is a virtual machine", "what is a vm"],
    text: "A virtual machine (VM) is a software-based emulation of a physical computer, running its own OS and applications on shared hardware managed by a hypervisor. VMs allow multiple isolated environments on one physical server, improving resource utilization.",
  },
  {
    key: "containers",
    kw: ["container", "containers", "what is a container", "containerization"],
    text: "Containers package an application and its dependencies into a portable, isolated unit that runs consistently across environments. Unlike VMs, containers share the host OS kernel, making them lighter and faster to start. Docker is the most popular container platform.",
  },
  {
    key: "serverless",
    kw: ["serverless", "serverless computing", "what is serverless"],
    text: "Serverless computing lets developers run code without provisioning or managing servers. The cloud provider automatically allocates resources, scales on demand, and charges only for execution time. Examples: AWS Lambda, Azure Functions, Google Cloud Functions.",
  },
  {
    key: "iac",
    kw: ["infrastructure as code", "iac", "terraform", "what is infrastructure as code"],
    text: "Infrastructure as Code (IaC) manages and provisions infrastructure through machine-readable configuration files rather than manual processes. Tools like Terraform, Ansible, and AWS CloudFormation enable repeatable, version-controlled infrastructure deployment.",
  },
  {
    key: "cloud security",
    kw: ["cloud security", "what is cloud security", "securing cloud"],
    text: "Cloud security encompasses the controls, policies, and technologies used to protect cloud-based systems and data. Key concerns include identity and access management (IAM), data encryption, network security groups, compliance, and the shared responsibility model between provider and customer.",
  },

  // ── Infrastructure ──────────────────────────────────────────────────────────
  {
    key: "server",
    kw: ["what is a server", "explain server", "what does a server do"],
    text: "A server is a computer or system that provides resources, data, or services to other devices (clients) over a network. Types include web servers, file servers, database servers, mail servers, and domain controllers.",
  },
  {
    key: "san",
    kw: ["san", "storage area network", "what is a san"],
    text: "A SAN (Storage Area Network) is a high-speed dedicated network that provides block-level storage to servers. It allows multiple servers to access shared storage pools with performance similar to locally attached drives. Common in enterprise data centers.",
  },
  {
    key: "nas",
    kw: ["nas", "network attached storage", "what is nas"],
    text: "NAS (Network Attached Storage) is a dedicated file storage device connected to a network, allowing multiple clients to store and retrieve files. Unlike SAN, NAS uses file-level protocols (NFS, SMB/CIFS) and is simpler to manage.",
  },
  {
    key: "raid",
    kw: ["raid", "what is raid", "explain raid"],
    text: "RAID (Redundant Array of Independent Disks) combines multiple physical drives for improved performance, fault tolerance, or both. Common levels: RAID 0 (striping, performance), RAID 1 (mirroring, redundancy), RAID 5 (striping with parity), RAID 10 (mirroring + striping).",
  },
  {
    key: "data center",
    kw: ["data center", "datacenter", "what is a data center"],
    text: "A data center is a facility housing servers, storage, networking equipment, and supporting infrastructure (power, cooling, physical security). Data centers are the backbone of cloud services, enterprise IT, and internet infrastructure.",
  },
  {
    key: "ups",
    kw: ["ups", "uninterruptible power supply", "what is a ups", "power backup"],
    text: "A UPS (Uninterruptible Power Supply) provides emergency battery backup when primary power fails, protecting systems from sudden shutdowns and data loss. Enterprise UPS systems can power servers long enough for a graceful shutdown or generator start.",
  },
  {
    key: "high availability",
    kw: ["high availability", "ha cluster", "what is high availability"],
    text: "High availability (HA) refers to system designs that remain operational even when components fail. It is achieved through redundancy, clustering, load balancing, and failover mechanisms. HA systems aim for minimal downtime, often expressed as a percentage (e.g. 99.99% uptime).",
  },
  {
    key: "virtualization",
    kw: ["virtualization", "what is virtualization", "explain virtualization"],
    text: "Virtualization creates virtual versions of hardware, operating systems, storage, or networks using software. It allows multiple VMs to run on one physical host, improving resource utilization, simplifying management, and enabling faster deployment.",
  },
  {
    key: "hypervisor",
    kw: ["hypervisor", "what is a hypervisor", "explain hypervisor"],
    text: "A hypervisor is software that creates and manages virtual machines on physical hardware. Type 1 (bare-metal) hypervisors run directly on hardware (e.g. VMware ESXi, Hyper-V). Type 2 (hosted) hypervisors run on top of an OS (e.g. VirtualBox, VMware Workstation).",
  },
  {
    key: "vmware",
    kw: ["vmware", "what is vmware", "esxi"],
    text: "VMware is a leading virtualization platform. ESXi is its bare-metal Type 1 hypervisor used in enterprise data centers. vSphere/vCenter provides centralized management of multiple ESXi hosts and VMs. Note: I don't have live access to current VMware product availability or features.",
  },
  {
    key: "hyper-v",
    kw: ["hyper-v", "what is hyper-v", "microsoft hyper-v"],
    text: "Hyper-V is Microsoft's built-in Type 1 hypervisor available in Windows Server and Windows 10/11 Pro. It supports creating and managing virtual machines, virtual switches, and is used for both enterprise virtualization and development environments.",
  },
  {
    key: "docker",
    kw: ["docker", "what is docker", "explain docker"],
    text: "Docker is the leading platform for building, shipping, and running containers. It packages an application and its dependencies into a container image, ensuring consistent behavior across development, testing, and production environments.",
  },
  {
    key: "kubernetes",
    kw: ["kubernetes", "k8s", "what is kubernetes", "explain kubernetes"],
    text: "Kubernetes (K8s) is an open-source container orchestration platform that automates the deployment, scaling, and management of containerized applications. Originally developed by Google, it is now the industry standard for running containers at scale.",
  },

  // ── Cybersecurity — expanded ────────────────────────────────────────────────
  {
    key: "hashing",
    kw: ["hashing", "hash function", "what is hashing", "cryptographic hash"],
    text: "Hashing converts data of any size into a fixed-length string (hash) using a mathematical function. Unlike encryption, hashing is one-way — it cannot be reversed. It is used to verify data integrity and store passwords securely. Common algorithms: SHA-256, SHA-3, bcrypt.",
  },
  {
    key: "pki",
    kw: ["pki", "public key infrastructure", "what is pki", "public key"],
    text: "PKI (Public Key Infrastructure) is a framework of policies, hardware, software, and procedures for managing digital certificates and public-key encryption. It enables secure communications, identity verification, and digital signatures across networks.",
  },
  {
    key: "certificates",
    kw: ["ssl certificate", "tls certificate", "digital certificate", "ssl tls", "what is ssl", "what is tls", "https"],
    text: "SSL/TLS certificates are digital documents that authenticate a website's identity and enable encrypted HTTPS connections. A Certificate Authority (CA) issues them after verifying the domain owner. HTTPS protects data exchanged between browsers and servers.",
  },
  {
    key: "ids",
    kw: ["ids", "intrusion detection", "intrusion detection system", "what is ids"],
    text: "An IDS (Intrusion Detection System) monitors network traffic or system activity for suspicious behavior or known attack signatures and generates alerts. It is passive — it detects but does not automatically block threats. Common types: Network IDS (NIDS) and Host IDS (HIDS).",
  },
  {
    key: "ips",
    kw: ["ips", "intrusion prevention", "intrusion prevention system", "what is ips"],
    text: "An IPS (Intrusion Prevention System) extends IDS capabilities by actively blocking detected threats in real time. It sits inline with network traffic and can drop malicious packets, reset connections, or quarantine hosts.",
  },
  {
    key: "siem",
    kw: ["siem", "what is siem", "explain siem", "security information and event management"],
    text: "A SIEM (Security Information and Event Management) platform collects, aggregates, and analyzes log data from across an organization's infrastructure. It correlates events to detect threats, supports incident investigation, and helps meet compliance requirements. Examples: Splunk, Microsoft Sentinel, IBM QRadar.",
  },
  {
    key: "soc",
    kw: ["soc", "security operations center", "what is a soc"],
    text: "A SOC (Security Operations Center) is a team and facility responsible for monitoring, detecting, investigating, and responding to cybersecurity threats around the clock. SOC analysts use tools like SIEMs, IDS/IPS, and threat intelligence feeds to protect an organization.",
  },
  {
    key: "incident response",
    kw: ["incident response", "what is incident response", "ir process"],
    text: "Incident response (IR) is the structured process for handling security breaches or cyberattacks. The typical phases are: Preparation, Identification, Containment, Eradication, Recovery, and Lessons Learned. A well-practiced IR plan minimizes damage and recovery time.",
  },
  {
    key: "vulnerability management",
    kw: ["vulnerability management", "what is vulnerability management", "vuln management"],
    text: "Vulnerability management is the ongoing process of identifying, classifying, prioritizing, and remediating security weaknesses in systems and applications. It involves regular scanning, patch management, and risk-based remediation.",
  },
  {
    key: "ddos",
    kw: ["ddos", "distributed denial of service", "denial of service", "dos attack", "what is ddos"],
    text: "A DDoS (Distributed Denial of Service) attack overwhelms a target server or network with massive amounts of traffic from many sources simultaneously, making it unavailable to legitimate users. Defenses include traffic scrubbing, rate limiting, and CDN-based mitigation.",
  },
  {
    key: "social engineering",
    kw: ["social engineering", "what is social engineering"],
    text: "Social engineering manipulates people into revealing information or performing actions that compromise security. It exploits trust, urgency, and authority rather than technical vulnerabilities. Examples include phishing, pretexting, baiting, and vishing (voice phishing).",
  },
  {
    key: "access control",
    kw: ["access control", "what is access control", "rbac", "least privilege"],
    text: "Access control determines who can access which resources and what actions they can perform. The principle of least privilege grants users only the minimum access needed for their role. Models include RBAC (Role-Based), ABAC (Attribute-Based), and MAC (Mandatory Access Control).",
  },
  {
    key: "digital forensics",
    kw: ["digital forensics", "computer forensics", "what is digital forensics"],
    text: "Digital forensics involves collecting, preserving, and analyzing digital evidence from computers, networks, and storage devices — typically after a security incident or legal investigation. Evidence must be handled carefully to maintain its integrity and chain of custody.",
  },
  {
    key: "threat intelligence",
    kw: ["threat intelligence", "cyber threat intelligence", "what is threat intelligence"],
    text: "Threat intelligence is information about current and emerging cybersecurity threats — including attacker tactics, techniques, and indicators of compromise (IOCs). Organizations use it to proactively defend against attacks. Note: For current threat intelligence, I recommend live sources like CISA or MITRE ATT&CK.",
  },
  {
    key: "risk management",
    kw: ["risk management", "cyber risk", "what is risk management", "security risk"],
    text: "Risk management in IT security involves identifying, assessing, and prioritizing risks to systems and data, then applying controls to reduce them to an acceptable level. It balances the cost of security controls against the likelihood and impact of threats.",
  },
  {
    key: "data protection",
    kw: ["data protection", "data privacy", "what is data protection"],
    text: "Data protection covers the policies, processes, and technologies used to prevent data loss, corruption, or unauthorized access. It includes encryption, access controls, backup strategies, and compliance with regulations like GDPR.",
  },
  {
    key: "business continuity",
    kw: ["business continuity", "bcp", "what is business continuity"],
    text: "Business continuity planning (BCP) ensures an organization can continue operating or quickly recover during and after a disruptive event (natural disaster, cyberattack, hardware failure). It includes disaster recovery plans, backup systems, and communication procedures.",
  },
  {
    key: "authorization",
    kw: ["authorization", "what is authorization", "authn vs authz"],
    text: "Authorization determines what an authenticated user is allowed to do. After authentication confirms identity, authorization checks permissions. For example, a user may authenticate successfully but only be authorized to read files, not delete them.",
  },

  // ── Databases ───────────────────────────────────────────────────────────────
  {
    key: "sql",
    kw: ["sql", "what is sql", "structured query language", "explain sql"],
    text: "SQL (Structured Query Language) is the standard language for interacting with relational databases. Core commands include SELECT (retrieve), INSERT (add), UPDATE (modify), DELETE (remove), and JOIN (combine tables). SQL skills are fundamental to database management and development.",
  },
  {
    key: "relational database",
    kw: ["relational database", "what is a relational database", "rdbms"],
    text: "A relational database stores data in structured tables with rows and columns. Tables are linked by relationships using foreign keys. Data integrity is enforced through constraints. Common systems: MySQL, PostgreSQL, Microsoft SQL Server, Oracle.",
  },
  {
    key: "nosql",
    kw: ["nosql", "what is nosql", "non-relational database"],
    text: "NoSQL databases store data in non-tabular formats — documents (MongoDB), key-value pairs (Redis), wide columns (Cassandra), or graphs (Neo4j). They offer flexibility and horizontal scalability for large, unstructured, or rapidly changing data.",
  },
  {
    key: "mysql",
    kw: ["mysql", "what is mysql", "explain mysql"],
    text: "MySQL is one of the most popular open-source relational database management systems. It is widely used in web applications, often alongside PHP in the LAMP stack. MySQL supports SQL querying, stored procedures, and replication.",
  },
  {
    key: "postgresql",
    kw: ["postgresql", "postgres", "what is postgresql"],
    text: "PostgreSQL is an advanced open-source relational database known for its reliability, extensibility, and standards compliance. It supports complex queries, JSON data, full-text search, and is popular for both web apps and analytical workloads.",
  },
  {
    key: "database design",
    kw: ["database design", "database schema", "normalization", "what is database design"],
    text: "Database design involves structuring data for efficient storage, retrieval, and integrity. Normalization reduces redundancy by organizing data into related tables. Key concepts include entities, attributes, primary keys, foreign keys, and relationships (one-to-one, one-to-many, many-to-many).",
  },
  {
    key: "database indexing",
    kw: ["database index", "indexing", "what is a database index"],
    text: "A database index is a data structure that speeds up data retrieval at the cost of additional storage and write overhead. Indexes are similar to a book's index — instead of scanning every page, the database looks up the index to find records quickly.",
  },
  {
    key: "database security",
    kw: ["database security", "securing a database", "what is database security"],
    text: "Database security protects databases from unauthorized access, SQL injection, data theft, and corruption. Best practices include using least-privilege accounts, parameterized queries, encrypting sensitive data, auditing access logs, and keeping software patched.",
  },

  // ── Programming & Automation ────────────────────────────────────────────────
  {
    key: "python",
    kw: ["python", "what is python", "explain python"],
    text: "Python is a versatile, beginner-friendly programming language widely used in cybersecurity scripting, automation, data analysis, AI/ML, and web development. Its readable syntax and extensive libraries (Pandas, Scapy, Requests) make it popular in IT and security roles.",
  },
  {
    key: "javascript",
    kw: ["javascript", "what is javascript", "explain javascript", "js"],
    text: "JavaScript is the primary programming language of the web, running in browsers to add interactivity. Node.js extends it to server-side development. It is essential for web development and increasingly used in automation and security tooling.",
  },
  {
    key: "html",
    kw: ["html", "what is html", "explain html"],
    text: "HTML (HyperText Markup Language) is the standard language for structuring web content. It defines the meaning and structure of web pages using elements like headings, paragraphs, links, and images. HTML works alongside CSS and JavaScript.",
  },
  {
    key: "css",
    kw: ["css", "what is css", "explain css", "cascading style sheets"],
    text: "CSS (Cascading Style Sheets) controls the visual presentation of HTML pages — layout, colors, fonts, spacing, and responsiveness. Together with HTML and JavaScript, it forms the foundation of front-end web development.",
  },
  {
    key: "api",
    kw: ["api", "what is an api", "what is api", "rest api", "web api"],
    text: "An API (Application Programming Interface) defines how software components communicate. REST APIs are the most common type on the web, using HTTP methods (GET, POST, PUT, DELETE) and JSON to exchange data between systems.",
  },
  {
    key: "json",
    kw: ["json", "what is json", "explain json"],
    text: "JSON (JavaScript Object Notation) is a lightweight, human-readable format for storing and exchanging data. It uses key-value pairs and arrays, and is the standard format for REST API responses and configuration files.",
  },
  {
    key: "git",
    kw: ["git", "what is git", "explain git", "version control", "source control"],
    text: "Git is a distributed version control system that tracks changes to code over time, allowing multiple developers to collaborate. Key concepts: repositories, commits, branches, merges, and pull requests. GitHub and GitLab host remote Git repositories.",
  },
  {
    key: "devops",
    kw: ["devops", "what is devops", "explain devops", "ci cd", "cicd"],
    text: "DevOps is a culture and set of practices that combines software development (Dev) and IT operations (Ops) to shorten development cycles and deliver reliable software faster. It includes CI/CD pipelines, automated testing, infrastructure as code, and continuous monitoring.",
  },
  {
    key: "automation",
    kw: ["automation", "it automation", "task automation", "what is automation"],
    text: "IT automation uses scripts and tools to perform repetitive tasks without manual intervention — such as software deployments, user account creation, system configuration, and patch management. Tools include Ansible, Puppet, Chef, and custom Bash/PowerShell scripts.",
  },

  // ── Hardware ────────────────────────────────────────────────────────────────
  {
    key: "cpu",
    kw: ["cpu", "processor", "what is a cpu", "what is a processor"],
    text: "A CPU (Central Processing Unit) is the primary component that executes instructions in a computer. Key specs include core count, clock speed (GHz), cache size, and architecture. Server CPUs prioritize many cores and reliability; consumer CPUs prioritize single-core performance.",
  },
  {
    key: "gpu",
    kw: ["gpu", "graphics card", "what is a gpu", "what is a graphics card"],
    text: "A GPU (Graphics Processing Unit) handles parallel computations efficiently, originally for rendering graphics. Modern GPUs are also used for AI/ML training, data science, cryptocurrency mining, and password cracking in security research.",
  },
  {
    key: "ram",
    kw: ["ram", "memory", "what is ram", "what is memory"],
    text: "RAM (Random Access Memory) is volatile memory used to temporarily store data that the CPU is actively using. More RAM allows more applications and processes to run simultaneously. Server RAM often uses ECC (Error-Correcting Code) to prevent data corruption.",
  },
  {
    key: "ssd",
    kw: ["ssd", "solid state drive", "what is an ssd", "nvme"],
    text: "An SSD (Solid State Drive) stores data on flash memory chips, offering much faster read/write speeds than traditional hard drives. NVMe SSDs use the PCIe bus for even higher performance. SSDs have no moving parts, making them more durable and energy-efficient.",
  },
  {
    key: "hdd",
    kw: ["hdd", "hard drive", "hard disk", "what is a hard drive", "what is an hdd"],
    text: "An HDD (Hard Disk Drive) stores data on magnetic spinning platters. It offers large storage capacities at a lower cost per GB than SSDs, but is slower and more susceptible to physical damage. Often used for bulk storage and backups.",
  },
  {
    key: "bios uefi",
    kw: ["bios", "uefi", "what is bios", "what is uefi", "firmware"],
    text: "BIOS (Basic Input/Output System) and its modern replacement UEFI (Unified Extensible Firmware Interface) are firmware interfaces that initialize hardware during startup before handing control to the OS. UEFI supports secure boot, larger drives, and faster startup.",
  },
  {
    key: "computer hardware",
    kw: ["what is hardware", "explain hardware", "computer hardware", "pc hardware"],
    text: "Computer hardware includes all physical components: CPU, RAM, storage (SSD/HDD), motherboard, power supply, GPU, and peripherals. Understanding hardware is fundamental for IT support, system building, troubleshooting, and optimizing performance.",
  },
  {
    key: "pc building",
    kw: ["pc building", "build a pc", "building a computer", "how to build a pc"],
    text: "Building a PC involves selecting compatible components (CPU, motherboard, RAM, storage, GPU, PSU, case) and assembling them. Key considerations are CPU-motherboard socket compatibility, RAM speed support, PSU wattage, and cooling requirements.",
  },

  // ── IT Support & Troubleshooting ────────────────────────────────────────────
  {
    key: "computer wont boot",
    kw: ["computer won't boot", "computer not booting", "computer won t boot", "wont turn on", "no power", "black screen on startup"],
    text: "When a computer won't boot, work through these steps: 1) Check power connections and that the outlet works. 2) Listen for POST beep codes. 3) Check that RAM is properly seated. 4) Test with minimal hardware (remove extra drives/peripherals). 5) Check BIOS for detected drives. 6) Try booting from a live USB to test if the issue is hardware or OS.",
  },
  {
    key: "no internet",
    kw: ["no internet", "no network connection", "can't connect to internet", "no wifi", "network not working", "internet not working"],
    text: "No network connection troubleshooting: 1) Check physical cables or Wi-Fi connection. 2) Restart the router and modem. 3) Run ipconfig (Windows) or ip addr (Linux) to verify an IP address was assigned. 4) Ping your default gateway to test local connectivity. 5) Ping 8.8.8.8 to test internet routing. 6) Check DNS with nslookup. 7) Disable/re-enable the network adapter.",
  },
  {
    key: "slow computer",
    kw: ["slow computer", "computer running slow", "slow pc", "computer is slow"],
    text: "A slow computer can have many causes: 1) Check Task Manager (Windows) or top (Linux) for high CPU/RAM/disk usage. 2) Look for malware with a scan. 3) Check available disk space — low storage can cause slowdowns. 4) Disable unnecessary startup programs. 5) Check for overheating. 6) Verify RAM is not maxed out. 7) Consider an SSD upgrade if using an older HDD.",
  },
  {
    key: "dns problems",
    kw: ["dns problem", "dns issue", "dns not resolving", "dns error", "can't resolve hostname"],
    text: "DNS troubleshooting: 1) Try pinging an IP address directly (e.g. 8.8.8.8) — if that works, the problem is DNS, not connectivity. 2) Run nslookup or dig to test DNS resolution. 3) Check DNS server settings (ipconfig /all on Windows). 4) Try manually setting DNS to 8.8.8.8 or 1.1.1.1. 5) Flush DNS cache: ipconfig /flushdns (Windows) or sudo systemd-resolve --flush-caches (Linux).",
  },
  {
    key: "permission denied",
    kw: ["permission denied", "access denied", "permissions error", "can't access file"],
    text: "Permission denied errors mean the current user doesn't have the required access. In Linux: check file permissions with ls -la, use chmod to change permissions, or sudo for administrative actions. In Windows: check file properties > Security tab, or run as administrator. Always apply least-privilege principles when fixing permissions.",
  },
  {
    key: "software",
    kw: ["what is software", "explain software", "computer software"],
    text: "Software refers to the programs, operating systems, and applications that run on hardware to perform tasks. Categories include system software (OS, drivers), application software (browsers, productivity tools), and development tools.",
  },
  {
    key: "client",
    kw: ["what is a client", "explain client", "client device"],
    text: "A client is a device or program that requests services or resources from a server. Your web browser is a client when loading a website; an email app is a client when retrieving messages from a mail server.",
  },

  // ── Foundational concepts ───────────────────────────────────────────────────
  {
    key: "cia triad",
    kw: ["cia triad", "confidentiality integrity availability", "cia model", "what is the cia triad"],
    text: "The CIA triad is the foundational model of information security: Confidentiality (protecting data from unauthorized access), Integrity (ensuring data is accurate and unaltered), and Availability (keeping systems and data accessible when needed). All security controls are designed to protect one or more of these three properties.",
  },
  {
    key: "defense in depth",
    kw: ["defense in depth", "layered security", "what is defense in depth"],
    text: "Defense-in-depth is a security strategy that uses multiple layers of protection so that if one control fails, others remain in place. It combines physical security, network controls, endpoint protection, identity management, data encryption, and monitoring rather than relying on any single defense.",
  },
  {
    key: "least privilege",
    kw: ["least privilege", "principle of least privilege", "minimum access"],
    text: "The principle of least privilege means granting users, services, and systems only the minimum level of access they need to perform their function. It limits the blast radius if an account is compromised and reduces the risk of accidental or malicious data access.",
  },

  // ── Engineering & Architecture ──────────────────────────────────────────────
  {
    key: "fault tolerance",
    kw: ["fault tolerance", "what is fault tolerance", "fault tolerant"],
    text: "Fault tolerance is the ability of a system to continue operating correctly even when one or more components fail. It is achieved through hardware redundancy, clustering, replication, and automatic failover mechanisms.",
  },
  {
    key: "scalability",
    kw: ["scalability", "what is scalability", "horizontal scaling", "vertical scaling"],
    text: "Scalability is the ability of a system to handle increased load. Vertical scaling adds resources to a single machine (more CPU/RAM). Horizontal scaling adds more machines to distribute load. Cloud platforms make horizontal scaling practical with auto-scaling groups.",
  },
  {
    key: "redundancy",
    kw: ["redundancy", "what is redundancy", "network redundancy"],
    text: "Redundancy means having backup components or systems that take over if the primary fails. Examples: RAID arrays, redundant power supplies, dual network paths, and hot-standby servers. Redundancy is a cornerstone of high availability.",
  },
  ...ALL_KNOW.map(e => ({ key: e.key, kw: e.kw.map(w => w.toLowerCase()).filter(w => w.length >= 5), text: e.text, chip: e.key.charAt(0).toUpperCase() + e.key.slice(1) })),
];

// ── Sensitive data pattern ─────────────────────────────────────────────────────

const SENSITIVE_RE = /\b(\d{3}-\d{2}-\d{4}|\d{16}|\d{4}[\s-]\d{4}[\s-]\d{4}[\s-]\d{4})\b|(?:my\s+)?(password|ssn|social security|credit card|bank account|account number|student id)\s*(?:is|:|\=)\s*\S+/i;

// ── Level-of-detail detection ──────────────────────────────────────────────────

function detectLevel(q: string): "simple" | "technical" | "example" | null {
  if (has(q, "explain it simply", "explain simply", "eli5", "like i'm a beginner", "like im a beginner", "in simple terms", "for a beginner", "beginner explanation", "basic explanation")) return "simple";
  if (has(q, "technical explanation", "more technical", "go deeper", "advanced explanation", "in depth", "deeper explanation", "technical detail")) return "technical";
  if (has(q, "give me an example", "show me an example", "example please", "can you give an example")) return "example";
  return null;
}

// ── Main response function ─────────────────────────────────────────────────────
// Future architecture hookpoint: this function can be replaced with an
// async call to a backend AI service when one is connected.

const VOCAB = buildVocab(KNOW_WORDS);

/** Safety screen, then the built-in notes; if nothing matches, try again with everyday phrasing cleaned up, and keep to the allowed subjects. */
function getReply(raw: string, page: Page, lastTopicKey: string | null): Reply {
  const sc = screenQuestion(raw);
  if (sc) return { text: sc.text, suggestions: sc.suggestions, topicKey: "guard" };
  // everyday phrasing: small talk, "i dont get it", "explain like im 5", "what does X mean"
  const hz = humanize(raw, !!lastTopicKey);
  if (hz.reply) return { text: hz.reply.text, suggestions: hz.reply.suggestions, topicKey: "human" };
  // a general answer gets one line pointing at the matching game on this site, so a concept and a game are never confused
  const withHint = (r: Reply): Reply => {
    const tk = String(r.topicKey ?? "");
    if (isFallbackReply(r) || r.navButton || tk === "guard" || tk === "site" || tk.startsWith("guide") || tk === "human") return r;
    const hint = siteHint(raw);
    if (!hint || r.text.includes(hint.line)) return r;
    return { ...r, text: r.text + "\n\n" + hint.line, suggestions: [hint.chip, ...(r.suggestions ?? []).filter((x) => x !== hint.chip)].slice(0, 4) };
  };
  let r = getReplyCore(hz.q, page, lastTopicKey);
  if (isFallbackReply(r) && hz.q !== raw) r = getReplyCore(raw, page, lastTopicKey);
  if (!isFallbackReply(r)) return withHint(r);
  const n = normalizeQuery(hz.q !== raw ? hz.q : raw, VOCAB);
  if (n && n !== normQ(raw)) {
    const sc2 = screenQuestion(n);
    if (sc2) return { text: sc2.text, suggestions: sc2.suggestions, topicKey: "guard" };
    const r2 = getReplyCore(n, page, lastTopicKey);
    if (!isFallbackReply(r2)) return withHint(r2);
  }
  if (normQ(raw).split(" ").length >= 3 && !inScope(raw, KNOW_WORDS) && !inScope(n, KNOW_WORDS) && !inScope(hz.q, KNOW_WORDS)) {
    const o = offTopicReply();
    return { text: o.text, suggestions: o.suggestions, topicKey: "guard" };
  }
  return r;
}

function getReplyCore(raw: string, page: Page, lastTopicKey: string | null): Reply {
  const q = raw.toLowerCase().replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim();

  // Privacy check
  if (SENSITIVE_RE.test(raw) || has(q, "my password is ", "my ssn is ", "my student id is ", "my credit card is ")) {
    return { text: "Please don't share sensitive or private information in this chat." };
  }

  // Time-sensitive / live-access check
  if (TIME_SENSITIVE_RE.test(raw)) {
    return { text: "I don't currently have live web access, so I can't verify the latest information. For current advisories and news I'd recommend checking official sources like CISA (cisa.gov), NIST (nvd.nist.gov), or vendor documentation directly." };
  }

  // Greetings
  if (q === "hi" || q === "hey" || q === "hello" || has(q, "hello ", "hey there", "hi there")) {
    return { text: "Hello! I can answer IT and cybersecurity questions or show you around the site. What would you like to start with?", suggestions: ["Where should I start?", "Explore the website", "What can you do?", "What is cybersecurity?"] };
  }
  if (has(q, "thank you", "thanks", "thank u")) {
    return { text: "You're welcome. Want me to suggest what to look at next?", suggestions: ["Where should I start?", "What can I do on this page?"] };
  }
  if (has(q, "goodbye", "good bye", "see you", "bye ") || q === "bye") {
    return { text: "Goodbye. Thanks for visiting." };
  }

  // Small talk and capability questions
  if (has(q, "how are you", "how r u", "whats up", "what s up", "how is it going")) {
    return { text: "Doing well, thanks for asking. Ready when you are. Want to learn something or look around the site?", suggestions: ["What can you do?", "Explore the website", "Explain the OSI model"] };
  }
  if (has(q, "who are you", "what are you", "your name", "who made you", "who built you")) {
    return { text: "I'm Nexus AI, the assistant built into this site. I answer questions about technology (computing, networking, cybersecurity and OT security, engineering, cloud, AI, automation, robotics, energy, biotech, medtech, materials, extended reality and wearables) and this website, and can take you to any page.", suggestions: ["What can you do?", "Explore the website"] };
  }
  if (has(q, "what can you do", "what can you talk", "what do you know", "what can i ask", "what should i ask", "help me", "what topics", "what do you cover", "what else can you") || q === "help") {
    return { text: "I can explain IT and cybersecurity topics (networking, cloud, databases, hardware, threats and defenses), show how this site works, and open any page for you. Ask in plain words, or say \"simply\", \"deeper\" or \"example\" after an answer to change the level. A few ideas:", suggestions: ["Where should I start?", "Explore the website", "What can I do on this page?", "Quiz me", "What is cybersecurity?"] };
  }
  if (lastTopicKey && has(q, "tell me more", "more about", "what else", "anything else", "go on", "continue", "elaborate", "more info", "more detail")) {
    const topic = TOPICS.find(t => t.key === lastTopicKey);
    if (topic) return { text: topic.text + "\n\nWant it at a different level?", topicKey: topic.key, suggestions: ["Go deeper", "Explain simply", "Give me an example"] };
  }
  // A "yes" (or a specific answer) to the question a page description ended with
  if (lastTopicKey && lastTopicKey.startsWith("guide:")) {
    const fu = followUpReply(raw, lastTopicKey.slice(6));
    if (fu) {
      if (fu.rerun === "quiz me") { const qz = quizQuestion(); return { text: qz.text, suggestions: qz.suggestions }; }
      if (fu.rerun) { const r = getReplyCore(fu.rerun, page, null); return fu.text && !r.text.startsWith(fu.text) ? { ...r, text: fu.text + "\n\n" + r.text } : r; }
      return { text: fu.text, navButton: fu.navButton, suggestions: fu.suggestions, topicKey: "guide" };
    }
  }
  if (q === "yes" || q === "yeah" || q === "ok" || q === "okay" || q === "sure" || q === "yep") {
    return { text: "Great. What would you like to look at?", suggestions: ["Explore the website", "What is cybersecurity?", "What is Docker?"] };
  }
  if (q === "no" || q === "nope" || q === "no thanks") {
    return { text: "No problem. I am here whenever you have a question." };
  }

  // Games and labs on this site (Firewall Siege, Bit Fighter, ...), kept apart from the general concepts they are named after
  const site = siteReply(raw);
  if (site) return { text: site.text, navButton: site.navButton, suggestions: site.suggestions, topicKey: "site" };

  // Site guide: menus, page descriptions, questions back and suggestions
  const guide = guideReply(raw, page);
  if (guide) return { text: guide.text, navButton: guide.navButton, suggestions: guide.suggestions, topicKey: guide.sectionId ? "guide:" + guide.sectionId : "guide" };

  // Clear chat
  if (has(q, "clear chat", "clear conversation", "start over", "reset chat", "delete chat", "erase chat")) {
    return { text: "Are you sure you want to clear this conversation?", clearConfirm: true };
  }

  // Level-of-detail request — handles both inline ("explain DNS simply") and follow-up ("go deeper")
  const level = detectLevel(q);
  if (level) {
    const inlineTopic = TOPICS.find(t => t.kw.some(k => kwIn(q, k)));
    const contextTopic = lastTopicKey ? TOPICS.find(t => t.key === lastTopicKey) : null;
    const target = inlineTopic ?? contextTopic;
    if (target) {
      if (level === "simple")    return { text: `In simple terms: ${target.text}`, topicKey: target.key };
      if (level === "technical") return { text: `${target.text}\n\nFor deeper study, official documentation from NIST, Cisco, Microsoft Learn, Red Hat, and AWS is recommended.`, topicKey: target.key };
      if (level === "example")   return { text: `${target.text}\n\nFor hands-on practice, platforms like TryHackMe, Cisco Packet Tracer, and the AWS free tier are great starting points.`, topicKey: target.key };
    }
    return { text: "What topic would you like me to explain at a different level? For example: 'Explain DNS simply' or 'Give me a technical explanation of encryption.'" };
  }

  // Follow-up detection — short queries with pronouns referring to last topic
  const followUpRE = /^(why|how|when|what if|can it|does it|is it|would it|will it|could it|should it|how so|how does it|how would it|what does it|why would it|why does it|how can it)\b/;
  const pronounRE = /\b(it|that|this|they|them|those|these)\b/;
  const wordCount = q.split(/\s+/).length;
  // A question that names a topic directly is not a follow-up, even if it starts with 'how' or 'why'.
  const directTopicMatch = TOPICS.some(t => t.kw.some(k => k.length > 3 && kwIn(q, k)));
  if (lastTopicKey && !directTopicMatch && !knowledgeReply(raw) && ((followUpRE.test(q) && wordCount <= 7 && (wordCount <= 4 || pronounRE.test(q))) || (pronounRE.test(q) && wordCount <= 8))) {
    const topic = TOPICS.find(t => t.key === lastTopicKey);
    if (topic) {
      return {
        text: topic.text,
        topicKey: topic.key,
        suggestions: ["Go deeper", "Explain simply", "Give me an example"],
      };
    }
  }

  // Page-aware
  if (has(q, "what page am i on", "which page am i on", "current page", "what page is this", "what is this page", "explain this page", "tell me about this page", "describe this page", "what section is this", "what is this section", "where am i")) {
    const tips = pageTips(page);
    return { text: PAGE_DESCS[page] + "\n\n" + tips.text.replace(/^On [^:]+: /, "Try this: "), suggestions: tips.suggestions };
  }

  // NEXUS Security integration queries
  if (has(q, "security status", "is the website secure", "what is the security status", "nexus security status")) {
    const level = getSecurityStatus();
    const events = getSecurityEvents().filter(e => e.source !== "SIMULATION");
    if (events.length === 0) {
      return { text: `NEXUS Security is active. Current status: ${level}. No client-side security events have been recorded this session.` };
    }
    const latest = events[0];
    return { text: `NEXUS Security status: ${level}. The most recent real event was "${latest.event}" (${latest.severity} — ${latest.status}) at ${latest.time}.` };
  }
  if (has(q, "show security events", "what has nexus security detected", "security events", "any security events", "security log")) {
    const events = getSecurityEvents().filter(e => e.source !== "SIMULATION");
    if (events.length === 0) {
      return { text: "NEXUS Security has not recorded any client-side security events this session." };
    }
    const lines = events.slice(0, 5).map(e => `• [${e.time}] ${e.event} — ${e.severity} / ${e.status}`).join("\n");
    return { text: `NEXUS Security has recorded ${events.length} event${events.length > 1 ? "s" : ""} this session:\n\n${lines}${events.length > 5 ? "\n\n(Open NEXUS Security panel for the full log.)" : ""}` };
  }
  if (has(q, "what protection is active", "what is nexus security protecting", "what security is active", "active protections")) {
    return { text: "NEXUS Security currently provides the following client-side protections:\n• Input sanitization — suspicious markup is detected and blocked\n• Rate limiting — excessive repeated requests are throttled\n• Security event logging — application events are tracked in session memory\n• Client-side detection — the application monitors its own error and input events\n\nServer-side protections (WAF, authentication security, CSP, backend logging) would require backend integration." };
  }
  if (has(q, "why was this request limited", "why am i limited", "request limited", "request temporarily limited")) {
    return { text: "NEXUS Security applies rate limiting to protect application stability. If you see a rate limit message, it means too many requests were detected in a short time. Wait a moment and try again — legitimate users are never permanently blocked." };
  }
  if (has(q, "what does suspicious input mean", "suspicious input blocked", "what is suspicious input", "why was my input blocked")) {
    return { text: "NEXUS Security checks all input for patterns that could indicate an attempt to inject scripts or executable code into the application (such as HTML tags, JavaScript, or other markup). If suspicious content is detected, it is blocked and logged as a security event. Normal plain text messages are never blocked." };
  }
  if (has(q, "explain this warning", "explain the warning", "explain security warning", "what triggered the warning")) {
    const events = getSecurityEvents().filter(e => e.source !== "SIMULATION" && (e.severity === "WARNING" || e.severity === "HIGH"));
    if (events.length === 0) {
      return { text: "NEXUS Security has no current active warnings. Status is normal." };
    }
    const latest = events[0];
    return { text: `The most recent real security warning: "${latest.event}" — logged at ${latest.time} with severity ${latest.severity} and status ${latest.status}.` };
  }
  if (has(q, "open nexus security", "show nexus security", "nexus security panel", "what is nexus security")) {
    return { text: "NEXUS Security is the website security monitor running alongside NEXUS AI. Click the shield icon in the bottom-left corner to open the Security Monitor panel. It shows protection status, security events, app health, simulations, and security recommendations." };
  }



  // ── Help intent ──────────────────────────────────────────────────────────────
  if (
    q === "help" ||
    q === "help me" ||
    has(q, "can you help me", "i need help", "i need assistance", "something isn't working", "something is not working", "i have a problem", "i have an issue")
  ) {
    return {
      text: "Of course. What do you need help with?",
      topicKey: "help-menu",
      suggestions: [
        "Website Help",
        "Account & Login Help",
        "NEXUS AI Help",
        "Security Help",
        "Live Console Help",
        "Customization Help",
        "Report a Problem",
        "Contact Admin / Host",
      ],
    };
  }

  // ── Help topic: Website Help ──────────────────────────────────────────────
  if (q === "website help" || has(q, "website help", "site help", "navigate the site", "how do i navigate", "how to navigate")) {
    return {
      text: "The top bar is organised like this:\n\n• Home and Live Console: the main pages\n• Network Operations: the administrator command center (administrators only)\n• Network Monitor: the live monitoring page\n• Profile ▾: About Me, Technology Interests, Cybersecurity Awareness\n• Security Operations ▾: Threat Modeling, Secure Architecture, DoS/DDoS Detection, XSS Security Lab\n• Projects ▾: Botnet Detection, Model Comparison, Research Paper, Digital Assistant, The Last Lantern Film\n\nAsk me to take you anywhere, or tell me what you are interested in and I will suggest a path. NEXUS AI is on every page.",
      suggestions: ["Where should I start?", "Profile menu", "Security Operations menu", "What can I do on this page?"],
    };
  }

  // ── Help topic: Account & Login Help ─────────────────────────────────────
  if (q === "account & login help" || q === "account and login help" || has(q, "account help", "login help", "sign in help", "password reset", "create account", "how do i log in", "how do i sign in", "how do i sign up", "forgot password")) {
    return {
      text: "Account options are available through the profile icon in the top navigation bar.\n\n• Sign Up — create an account using an email address and password.\n• Sign In — log in with your existing credentials.\n• Sign Out — end your session securely.\n• Reset Password — use the 'Forgot password?' link on the sign-in form to receive a password reset email.\n\nIf you are having trouble signing in, ensure your email and password are correct and that your account is active. For account-level issues that cannot be resolved through self-service, use 'Contact Admin / Host' to submit a support request.",
      suggestions: ["Report a Problem", "Contact Admin / Host", "What can NEXUS AI do?"],
    };
  }

  // ── Help topic: NEXUS AI Help ─────────────────────────────────────────────
  if (q === "nexus ai help" || has(q, "what can nexus do", "nexus ai help", "how does nexus work", "nexus capabilities", "nexus features")) {
    return {
      text: "NEXUS AI is the virtual assistant built into this website. Here is what it can do:\n\n• Answer IT, networking, and cybersecurity questions\n• Explain concepts at different levels (simple, detailed, or with examples)\n• Take you to any page, explain what is on it, and ask what you are interested in so I can suggest where to go next\n• Explain the Live Console and the Network Monitor\n• Run real tools: subnet calculator (try 'split 10.0.0.0/24 into 4 subnets'), SHA-256 hashes, Base64, port lookup, download-time maths, and a live connection test\n• Quiz you with random security questions ('quiz me')\n• Find the closest answer even when you phrase a question differently\n• Report the current NEXUS Security status\n• Walk you through the Help Centre (you are here)\n• Accept and submit support requests to the site administrator\n\nNEXUS AI does not have live web access and cannot retrieve real-time data. It also cannot access your account or personal information.",
      suggestions: ["What is cybersecurity?", "Explain the OSI model", "Security Help", "Website Help"],
    };
  }

  // ── Help topic: Security Help ─────────────────────────────────────────────
  if (q === "security help" || has(q, "security help", "nexus security help", "security status center help", "how does nexus security work", "what is the security monitor")) {
    return {
      text: "NEXUS Security is the client-side security monitor running alongside this website.\n\nSecurity Status Center — click the shield icon (bottom-left corner) to open the panel. It shows:\n• Current security status (SECURE / ELEVATED / ELEVATED)\n• Real application protection events (input validation, rate limiting)\n• A simulation mode for educational purposes\n• Security recommendations\n\nProtections currently active:\n• Input sanitization — detects and blocks markup/script injection attempts\n• Rate limiting — prevents excessive requests\n• Security event logging — tracks application events during your session\n\nFor questions about a specific event or warning, ask me: 'Explain this warning' or 'What triggered the warning?'",
      suggestions: ["What protection is active?", "Show security events", "Open NEXUS Security", "What is a firewall?"],
    };
  }

  // ── Help topic: Network Dashboard Help ───────────────────────────────────
  if (q === "live console help" || q === "network dashboard help" || has(q, "live console help", "network dashboard help", "how does the dashboard work", "explain the dashboard", "what is the network dashboard", "network security dashboard help", "what is the live console", "explain the live console")) {
    return {
      text: "The **Live Console** is the operations view: a rotating globe, live charts, a packet stream you can filter and click to inspect, and a threat queue where you can block, rate-limit or dismiss a source.\n\nIts feed is a **simulated demo stream** generated fresh each session, and the detectors run on it for real. The **Network Monitor** is the measured side: real latency, jitter, loss and service checks from your browser to this site.",
      navButton: { label: "OPEN LIVE CONSOLE", page: "platform" },
      suggestions: ["Open Network Monitor", "What is a SIEM?", "What is IDS/IPS?", "Test my connection"],
    };
  }

  // ── Help topic: Customization Help ───────────────────────────────────────
  if (q === "customization help" || has(q, "customization help", "how do i change the theme", "how to change theme", "how to customize", "customize panel", "change background", "change animation", "themes help")) {
    return {
      text: "The Customize panel lets you personalise the look and feel of the website.\n\nTo open it — click the paint palette icon in the navigation bar.\n\nOptions available:\n• Theme — choose from Aurora, Cyber, Void, Inferno, Neon, Crimson, or Cosmic colour schemes.\n• Background Style — select a background visual (Aurora, Particles, Matrix, Hyperspace, etc.).\n• Particle Count — adjust the density of background particles where applicable.\n• Animation Speed — control how fast background animations run.\n\nTheme changes apply immediately and your selection is saved for your next visit.",
      suggestions: ["Change to Cyber theme", "Change to Aurora theme", "What is the Void theme?"],
    };
  }

  // ── Help topic: Report a Problem / Contact Admin ──────────────────────────
  if (q === "report a problem" || q === "contact admin / host" || q === "contact admin" || has(q, "report a problem", "report problem", "contact admin", "contact host", "contact support", "submit a ticket", "file a report")) {
    return {
      text: "I can help you submit a support request. This will be sent to the site administrator.\n\nFirst, please select a category for your request:",
      topicKey: "support-start",
      suggestions: [
        "Technical Issue",
        "Account Problem",
        "Content Feedback",
        "Security Concern",
        "General Enquiry",
      ],
    };
  }

  // ── Who / what NEXUS is ────────────────────────────────────────────────────
  if (has(q, "who are you", "what is nexus", "what are you", "what can nexus", "what can you do") || q === "nexus") {
    return {
      text: "I'm NEXUS AI, the virtual assistant for this website. I can help you navigate the site, explain the Live Console and Network Monitor, run network tools, quiz you, and answer questions across IT, cybersecurity, networking, systems administration, cloud computing, databases, hardware, and programming basics.",
      suggestions: ["What is cybersecurity?", "Explain the OSI model", "What is Docker?", "Explore Website"],
    };
  }
  if (has(q, "what topics", "what can you explain", "what do you know", "list topics", "show topics", "what subjects")) {
    return {
      text: "My knowledge covers:\n• Cybersecurity — firewalls, IDS/IPS, SIEM, SOC, encryption, phishing, incident response, Zero Trust\n• Networking — TCP/IP, OSI model, DNS, DHCP, VLANs, VPNs, subnetting, routing, switching\n• Systems Admin — Windows Server, Active Directory, Linux, SSH, PowerShell, Bash, patching\n• Cloud — AWS, Azure, Google Cloud, IaaS/PaaS/SaaS, containers, Docker, Kubernetes\n• Infrastructure — servers, virtualization, hypervisors, RAID, SAN, NAS, data centers\n• Databases — SQL, relational, NoSQL, MySQL, PostgreSQL\n• Programming — Python, JavaScript, Git, APIs, automation, DevOps\n• Hardware — CPUs, RAM, SSD, HDD, BIOS, PC building\n• IT Troubleshooting — boot issues, network problems, permissions, DNS, slow systems",
      suggestions: ["What is a SIEM?", "Explain Kubernetes", "What is Active Directory?", "What is subnetting?"],
    };
  }
  if (has(q, "cybersecurity basics", "cyber basics", "learn cybersecurity", "start cybersecurity", "intro to cybersecurity")) {
    return {
      text: "Cybersecurity fundamentals include: network security (firewalls, IDS/IPS), authentication and MFA, encryption, vulnerability management, incident response, and security monitoring (SOC/SIEM). Core concepts to learn first: CIA triad (Confidentiality, Integrity, Availability), least privilege, defense-in-depth, and patch management.",
      suggestions: ["What is a firewall?", "What is MFA?", "What is encryption?", "What is a SOC?"],
    };
  }

  // Website questions
  if (has(q, "what is this website", "what is this site", "explain this website", "about this website", "what does this site do")) {
    return { text: "This website introduces Revon's background, technology interests, cybersecurity awareness, and Network Security Monitoring project. Use the navigation menu or ask me to help you explore any section." };
  }

  // Theme commands
  const foundTheme = (TOPIC_IDS as readonly string[]).find(t =>
    has(q, `switch to ${t}`, `change to ${t}`, `use ${t}`, `${t} theme`, `apply ${t}`, `set ${t}`, `activate ${t}`, `change theme to ${t}`, `switch theme to ${t}`)
    || q === t
  );
  if (foundTheme) {
    return { text: `Interface theme changed to ${foundTheme.toUpperCase()}.`, themeAction: foundTheme };
  }
  if (has(q, "what themes", "show themes", "available themes", "list themes", "which themes", "what are the themes", "show me themes")) {
    return { text: "Available interface themes are Aurora, Cyber, Void, Inferno, Neon, Crimson, and Cosmic.", themeButtons: true };
  }

  // Navigation
  if (has(q, "go home", "take me home", "open home", "navigate home", "go to home") || q === "home") {
    return { text: "Opening the Home page.", navButton: { label: "GO TO HOME", page: "home" } };
  }
  if (has(q, "open about", "go to about", "about me", "tell me about revon", "who is revon", "about revon")) {
    return {
      text: "The About Me page introduces Revon's approach to learning technology, IT background, and personal interests.",
      navButton: { label: "OPEN ABOUT ME", page: "about" },
    };
  }
  if (has(q, "technology interest", "tech interest", "revon interest", "open tech", "show tech", "go to tech")) {
    return {
      text: "The Technology Interests page covers networking, systems administration, cloud technologies, infrastructure, and cybersecurity.",
      navButton: { label: "OPEN TECHNOLOGY INTERESTS", page: "tech" },
    };
  }
  if (has(q, "cybersecurity awareness", "cyber awareness", "open cyber", "go to cyber", "what does revon know about cyber")) {
    return {
      text: "The Cybersecurity Awareness page shares Revon's current understanding of cybersecurity and the topics they want to explore further.",
      navButton: { label: "OPEN CYBERSECURITY AWARENESS", page: "cyber" },
    };
  }
  if (has(q, "network security dashboard", "show dashboard", "open dashboard", "network dashboard", "open network", "go to dashboard", "live console", "open console", "go to console")) {
    return {
      text: "The Live Console is the operations view: a live demo traffic feed with a globe, packet inspector and threat queue.",
      navButton: { label: "OPEN LIVE CONSOLE", page: "platform" },
    };
  }

  // Dashboard specifics
  if (has(q, "what is the network security dashboard", "explain the dashboard", "what does the dashboard do", "what is the dashboard", "how does the dashboard work")) {
    return { text: "The Live Console shows how network activity, devices, alerts and threats can be monitored and triaged. Its traffic is a simulated demo feed; the Network Monitor page measures your real connection to this site." };
  }
  if (has(q, "threat level", "explain threat level", "what is threat level", "what does threat level mean")) {
    return { text: "It depends on the page. On the simulated security dashboard, the threat level is the overall condition of the demo network: a higher level means more suspicious activity. In Network Operations, the level (1 to 5) measures how far an issue reaches: 1 is one user (PAN, BAN or HAN) and support helps that person; 2 is a local zone (LAN, NAN or CAN) where a tech visits the area; 3 is a city or town (MAN) with the area\u2019s techs and engineers deployed; 4 is regional or state-wide (WAN) and may spread nationwide; 5 is global (GAN), all hands on deck." };
  }
  if (has(q, "network status", "what is network status", "what does network status mean", "system status", "what is system status")) {
    return { text: "Network status shows whether the simulated network and its core systems are currently online and operating normally. It gives a quick overview of overall system health." };
  }
  if (has(q, "firewall status", "what is firewall status", "what does firewall status mean", "is the firewall on")) {
    return { text: "Firewall status indicates whether the simulated firewall is active and enforcing security rules. An active firewall filters incoming and outgoing network traffic to block unauthorized connections and potential threats." };
  }
  if (has(q, "connected devices", "what are connected devices", "how many devices", "what devices are connected")) {
    return { text: "Connected devices shows how many devices are currently active on the simulated network. In a real environment, administrators monitor connected devices to identify unfamiliar or unauthorized systems." };
  }
  if (has(q, "failed login", "failed login attempt", "what are failed logins", "what is a failed login", "failed login attempts")) {
    return { text: "A failed login attempt happens when someone tries to sign in but the authentication fails. Multiple failed attempts can sometimes indicate a user forgot their credentials or that someone may be attempting unauthorized access." };
  }
  if (has(q, "port scan", "port scanning", "what is a port scan", "what are port scans", "explain port scan")) {
    return { text: "A port scan checks which network ports are open or responding on a system. Administrators may use scanning for legitimate troubleshooting or security testing, but unexpected scans can also be a sign of suspicious activity." };
  }
  if (has(q, "suspicious traffic", "suspicious network traffic", "unusual traffic", "what is suspicious traffic", "what does suspicious traffic mean")) {
    return { text: "Suspicious network traffic is activity that looks unusual compared with normal network behavior. Examples can include unexpected connections, unusual traffic volume, repeated connection attempts, or communication with unfamiliar systems." };
  }
  if (has(q, "unauthorized device", "unauthorized devices", "unknown device", "unknown devices", "what is an unauthorized device")) {
    return { text: "An unauthorized device is a system connected to the network that has not been approved or recognized by the administrator. Detecting unknown devices is important because they could represent a security risk or an attempted intrusion." };
  }
  if (has(q, "blocked connection", "blocked connections", "what is a blocked connection", "what are blocked connections")) {
    return { text: "A blocked connection means a firewall or security control prevented network traffic from reaching its intended destination. Blocked connections are logged so administrators can review whether the traffic was a threat or a legitimate request that was incorrectly blocked." };
  }
  if (has(q, "security alert", "explain alert", "what are alerts", "what are security alerts", "what is a security alert")) {
    return { text: "Security alerts notify an administrator when potentially suspicious activity is detected — such as failed login attempts, unusual network traffic, port scans, or unauthorized access attempts." };
  }
  if (has(q, "network activity", "what is network activity", "what does network activity show", "explain network activity")) {
    return { text: "Network activity shows a summary of traffic and events happening on the simulated network over time. It helps administrators spot patterns, anomalies, or sudden spikes that might indicate a problem or a security event." };
  }
  if (has(q, "threat summary", "security summary", "what is the threat summary", "explain threat summary")) {
    return { text: "The threat summary provides an overview of the most significant security events and risk indicators detected on the simulated network. It combines data from alerts, failed logins, port scans, and other events to give a quick picture of the overall security situation." };
  }
  if (has(q, "is the dashboard real", "is the console real", "is this real", "real network", "monitoring a real", "does it monitor a real", "is this monitoring a real network", "does this scan a real network")) {
    return { text: "Partly. The Live Console feed is a simulated demo stream, so it does not monitor a real network. The Network Monitor page is real: it measures latency, jitter, loss and service health from your browser to this site. Neither one scans your network or other devices." };
  }

  // About Revon
  if (has(q, "revon moore", "about revon", "tell me about revon", "who built this", "who made this", "who is the student")) {
    return { text: "Revon Moore is a senior at Kean University majoring in Information Technology with a minor in Cybersecurity. They have hands-on experience in technical support, system configuration, and working with different types of hardware and software." };
  }
  if (has(q, "hobbies", "interests outside", "free time", "outside of school", "personal interest", "gaming", "anime", "manga", "comics")) {
    return { text: "Outside of school, Revon enjoys gaming, watching TV shows and anime, reading comics and books, building computers, and learning about different subjects." };
  }

  // Wider knowledge: computer science, networking, security concepts, hardware, cloud, IT operations, everyday safety
  const kn = knowledgeReply(raw);
  if (kn) return { text: kn.text, topicKey: kn.key, suggestions: kn.next ?? ["Go deeper", "Explain simply", "Give me an example"] };

  // Topic knowledge base
  for (const topic of TOPICS) {
    if (topic.kw.some(k =>
      q === k || kwIn(q, k) ||
      has(q, `what is ${k}`, `explain ${k}`, `tell me about ${k}`, `how does ${k} work`, `define ${k}`, `what does ${k} mean`, `what are ${k}`)
    )) {
      return {
        text: topic.text,
        topicKey: topic.key,
        suggestions: ["Go deeper", "Explain simply", "Give me an example"],
      };
    }
  }

  // Explore suggestion
  if (has(q, "explore", "explore website", "explore site", "explore the site", "explore the website")) {
    return {
      text: "Here's a quick overview of the website sections. Click any page to navigate there.",
      suggestions: ["About Revon", "Technology Interests", "Cybersecurity Awareness", "Live Console"],
    };
  }

  // Fallback: offer the closest topics by shared words
  const words = q.split(" ").filter(w => w.length > 3);
  const near = TOPICS.filter(t => words.some(w => t.kw.some(k => k.includes(w) || (k.length > 3 && w.includes(k))))).slice(0, 3);
  if (near.length) {
    return { text: "I am not sure I caught that exactly. Did you mean one of these?", suggestions: near.map(t => t.chip ?? "What is " + t.key.replace(/[-_]/g, " ") + "?") };
  }
  return {
    text: "I am not sure about that one. I am strongest on IT, networking, cybersecurity, cloud, databases, hardware and this website. Try rephrasing, or pick one below.",
    suggestions: ["Where should I start?", "What can you do?", "What is cybersecurity?", "Explore the website"],
  };
}

const FALLBACK_PREFIX = "I am not sure";
const isFallbackReply = (r: Reply) => r.text.startsWith(FALLBACK_PREFIX);

// What NEXUS AI says about itself when someone asks it to speak or introduce itself
const NEXUS_INTRO = "Hello, I am NEXUS AI, the virtual assistant for this website. If you have any questions about technology, feel free to ask. I will do my best to give you a clear answer, or point you to the right place on the site.";
/* The spoken site tour: one short line per page, so each stop is quick to say. */
const TOUR: { page: Page; title: string; line: string }[] = [
  { page: "home", title: "Home", line: "This is the Home page. It shows what NEXUS does, lets you launch a practice attack and watch the firewall respond, and shows how an alert becomes a closed ticket." },
  { page: "about", title: "About Revon", line: "This page is about Revon, the founder: how he learns technology, his hands-on IT experience, and what he enjoys outside of work." },
  { page: "platform", title: "Live Console", line: "The Live Console is a simulated traffic feed with a rotating globe, a packet stream you can inspect, and a threat queue where you can block, rate-limit or dismiss incidents." },
  { page: "monitor", title: "Network Monitor", line: "The Network Monitor measures your own connection from the browser: latency, jitter, packet loss, a quality score, and service health checks." },
  { page: "botnet", title: "Botnet Detection", line: "This module tests two detectors trained only on normal traffic against real botnet traffic, and shows how far behind they fall." },
  { page: "ddos", title: "DoS and DDoS Detection", line: "Here you can see how normal traffic differs from DoS and DDoS traffic, and how well a simple rule and two models catch it." },
  { page: "models", title: "Model Comparison", line: "The same twelve models are tested on exactly the same botnet traffic, with tables, curves, and an overfitting check." },
  { page: "xss", title: "XSS Security Lab", line: "A safe, sandboxed lab where you can see cross-site scripting, why simple filters fail, and how output encoding stops it." },
  { page: "architecture", title: "Secure Architecture", line: "This page walks through the layers of this website, from the browser to the database, and the security controls at each layer." },
  { page: "threat", title: "Threat Modeling", line: "A STRIDE threat model of this website, with the threats, their risk ratings, and the fixes." },
  { page: "avatar", title: "Digital Assistant", line: "Meet the digital assistants. Pick Zyra, David or Revon, choose a voice, and talk to them or give them commands." },
  { page: "paper", title: "Research Paper", line: "The written research report, kept in Overleaf. It covers the botnet detection study end to end." },
];
const TOUR_START = /\b(tour|show me around|walk me through the (site|website))\b/;
const TOUR_NEXT = /^(next|next stop|next one|continue|go on|keep going|skip|yes|sure|ok|okay)$/;
const TOUR_BACK = /^(back|previous|go back|last one)$/;
const TOUR_STOP = /^(stop|stop tour|stop the tour|end tour|end the tour|exit tour|finish tour|finish the tour|finish|quit|cancel|done|no|enough)$/;
const INTRO_RE = /^(please |hey |ok |okay )?(nexus )?(can you |could you |will you |would you )?(speak|talk|say something|say hello|say hi|introduce yourself|speak to me|talk to me|tell me about yourself|use your voice|say it out loud|speak up)( to me| for me| now| please| out loud)?$/;

// Remember what the assistant could not answer from its own notes, so topics can be added later.
// Only the question text and the page are sent (the server also strips emails, links and long numbers).
function logUnanswered(question: string, page: string) {
  try { fetch("/api/ai/unanswered", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: question.slice(0, 200), page }) }).catch(() => {}); } catch { /* ignore */ }
}
// Administrators can ask the assistant what it missed
const ASKS_UNANSWERED = /\b(unanswered|could ?n[o']?t (you )?answer|could not (you )?answer|(did|do|does) ?n[o']?t know|did not know|questions? (you )?(missed|did not know|could not answer|don'?t know)|what (did|do|have) you (miss|missed|not know)|knowledge gaps?|missing topics?)\b/i;

/** Used by the Digital Assistant page: runs any site commands, then answers the rest from the built-in notes. */
export async function askAssistant(raw: string, page: Page): Promise<string> {
  const parsed = parseSiteCommands(raw);
  const done = parsed.actions.map(x => { sendSiteAction(x); return describeAction(x); });
  const parts: string[] = [];
  if (done.length) parts.push("Done: " + done.join("; ") + ".");
  const question = done.length ? parsed.rest : raw;
  if (question) {
    const graded = quizGrade(question);
    const tool = graded ? null : await toolReply(question).catch(() => null);
    if (graded) parts.push(graded.text);
    else if (tool) parts.push(tool.text);
    else {
      const r = getReply(question, page, null);
      if (!isFallbackReply(r)) parts.push(r.text);
      else {
        try {
          const res = await fetch("/api/ai/chat", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }) });
          const d = await res.json();
          if (res.ok && d.answer) parts.push(String(d.answer));
          else parts.push(closestReply(question, TOPICS)?.text ?? r.text);
        } catch { parts.push(closestReply(question, TOPICS)?.text ?? r.text); }
      }
    }
  }
  return parts.join("\n\n");
}

// Minimal SpeechRecognition shape — avoids depending on an optional DOM lib type
interface SRInstance {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  lang: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onresult: ((e: any) => void) | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onerror:  ((e: any) => void) | null;
  onend:    (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

// ── Storage ────────────────────────────────────────────────────────────────────

const STORAGE_KEY = "nexus-ai-chat-v1";

function loadSession(): { messages: ChatMsg[]; welcomed: boolean } {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return { messages: [], welcomed: false };
}

function saveSession(messages: ChatMsg[], welcomed: boolean) {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ messages, welcomed })); } catch { /* ignore */ }
}

// ── Component ─────────────────────────────────────────────────────────────────

const THEME_LABELS: Record<string, string> = {
  aurora: "AURORA", cyber: "CYBER", void: "VOID",
  inferno: "INFERNO", neon: "NEON", crimson: "CRIMSON", cosmic: "COSMIC",
  neoncity: "NEON CITY", wing: "WING SQUAD", galactic: "GALACTIC", arrakis: "ARRAKIS", grimdark: "GRIMDARK", armor: "ARMORED", gotham: "DARK KNIGHT",
};

type SupportStep = null | "category" | "subject" | "description";

interface SupportData {
  category: string;
  subject: string;
}

export default function NexusAI({ page, setPage, onThemeChange }: NexusAIProps) {
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [welcomed, setWelcomed] = useState(false);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [showTooltip, setShowTooltip] = useState(false);
  const [supportStep, setSupportStep] = useState<SupportStep>(null);
  const [supportData, setSupportData] = useState<SupportData>({ category: "", subject: "" });
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const initialized = useRef(false);
  const lastTopicKeyRef = useRef<string | null>(null);
  const processInputRef = useRef<(text: string) => void>(() => {});
  const supportStepRef = useRef<SupportStep>(null);
  const supportDataRef = useRef<SupportData>({ category: "", subject: "" });

  // ── Voice state ──────────────────────────────────────────────────────────────
  const [listening, setListening] = useState(false);
  const [voiceOut, setVoiceOut] = useState(false);
  // Voice choice: the site voices Zyra (default), David and Revon.
  const [voiceSel, setVoiceSel] = useState<VoiceId>(() => { try { const v = localStorage.getItem("nexus.voice2"); return v === "david" || v === "mine" ? v : "zyra"; } catch { return "zyra"; } });
  const [vStatus, setVStatus] = useState<VoiceStatus | null>(null);
  const [voiceNote, setVoiceNote] = useState("");   // shown when a site voice could not be used
  // Ask the server which voices are set up. If it cannot be reached yet (it may be starting), keep trying, and ask again whenever the window is used again.
  useEffect(() => {
    let off = false, tries = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => { void loadVoiceStatus().then((s) => { if (off) return; if (s) setVStatus(s); else if (++tries < 40) timer = setTimeout(load, 4000); }); };
    load();
    const again = () => { if (!off && !document.hidden) { tries = 0; if (timer) clearTimeout(timer); load(); } };
    window.addEventListener("focus", again);
    return () => { off = true; if (timer) clearTimeout(timer); window.removeEventListener("focus", again); };
  }, []);
  const siteWho: VoiceId | "" = hasVoice(vStatus, voiceSel) ? voiceSel : "";   // "" = the site voice is not set up, so the browser voice is the fallback
  const siteWhoRef = useRef<VoiceId | "">(""); siteWhoRef.current = siteWho;
  const voiceOptions: VoiceOption[] = (["zyra", "david", "mine"] as VoiceId[]).map((v) => ({ id: v, label: v === "mine" ? "Revon's voice" : `${VOICE_NAMES[v]}'s voice`, sub: !hasVoice(vStatus, v) ? "Not connected right now" : v === "zyra" ? "Default" : v === "david" ? "Male" : "Cloned voice" }));
  const [voiceList, setVoiceList] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const load = () => setVoiceList(window.speechSynthesis.getVoices().filter(v => v.lang.toLowerCase().startsWith("en")));
    load();
    window.speechSynthesis.addEventListener?.("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener?.("voiceschanged", load);
  }, []);
  const [speaking, setSpeaking] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const recognitionRef = useRef<SRInstance | null>(null);
  const wantMicRef = useRef(false);                 // the person turned the mic on and has not turned it off
  const micRestartsRef = useRef<number[]>([]);
  const startListeningRef = useRef<() => void>(() => {});
  const bargeInRef = useRef<(t: string) => boolean>(() => false);
  const voiceOutRef = useRef(false);
  const voiceTurnRef = useRef(false);
  const tourRef = useRef(-1);   // current stop of the spoken tour, -1 when no tour is running
  const moreRef = useRef("");
  const [heard, setHeard] = useState("");                      // live transcript of what the microphone is hearing
  const lastVoiceRef = useRef(0);                              // when the last spoken sentence was handed to the assistant
  const recConfRef = useRef(0);                                // how sure the speech recogniser was about the last sentence (0 = unknown)
  const pendingConfirmRef = useRef<{ run: () => void; t: number } | null>(null); // an action waiting for "yes" or "no" // the part of the last spoken answer that has not been read out yet
  const pendingLearnRef = useRef<{ said: string; t: number } | null>(null);
  const pageRef = useRef(page);
  pageRef.current = page;
  const speakRef = useRef<(text: string, full?: boolean) => void>(() => {});
  const lastSpokenCountRef = useRef(0);
  const micSupported = typeof window !== "undefined" &&
    ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
  const ttsSupported = typeof window !== "undefined" && "speechSynthesis" in window;

  // Load session on mount
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const { messages: saved, welcomed: savedWelcome } = loadSession();
    setMessages(saved);
    setWelcomed(savedWelcome);
  }, []);

  // Persist session
  useEffect(() => {
    if (!initialized.current) return;
    saveSession(messages, welcomed);
  }, [messages, welcomed]);

  // Auto-scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, typing]);

  // Focus input on open
  useEffect(() => {
    if (open && !minimized) {
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [open, minimized]);

  // Escape to close
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape" && open) setOpen(false); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open]);

  // Keep voiceOutRef in sync so speak callbacks read current value without stale closure
  useEffect(() => { voiceOutRef.current = voiceOut; }, [voiceOut]);

  // Stop all voice I/O on unmount
  useEffect(() => {
    return () => {
      try { recognitionRef.current?.abort(); } catch { /* ignore */ }
      siteVoice.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // NEXUS Security query bridge — keep ref current, subscribe once
  useEffect(() => {
    const unsub = subscribeNexusQuery((q: string) => {
      setOpen(true);
      setMinimized(false);
      setTimeout(() => processInputRef.current(q), 100);
    });
    return unsub;
  }, []);

  // Security Status Center open bridge
  useEffect(() => {
    const unsub = subscribeNexusOpen(() => {
      setOpen(true);
      setMinimized(false);
    });
    return unsub;
  }, []);

  // Show welcome message on first open
  const handleOpen = useCallback(() => {
    setOpen(true);
    setMinimized(false);
    if (!welcomed) {
      const welcome: ChatMsg = {
        id: uid(),
        role: "ai",
        text: "Welcome. I'm NEXUS AI, the virtual assistant for this website. I can show you around, run network tools like a subnet calculator and a live connection test, quiz you, and answer questions about technology: computing, networking, cybersecurity, OT security, engineering, cloud, AI, robotics, energy, biotech and more.\n\nTo point you in the right direction: what brings you here today?",
        time: ts(),
        suggestions: WELCOME_CHIPS,
      };
      FRESH.add(welcome.id);
      setMessages(prev => [...prev, welcome]);
      setWelcomed(true);
    }
  }, [welcomed]);

  const addMsg = (msg: ChatMsg) => { if (msg.role === "ai") FRESH.add(msg.id); setMessages(prev => [...prev, msg]); };

  // Keep support refs in sync with state for use inside the processInput closure
  useEffect(() => { supportStepRef.current = supportStep; }, [supportStep]);
  useEffect(() => { supportDataRef.current = supportData; }, [supportData]);

  const processInput = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    // An action is waiting for a yes or no ("Did you mean ...?")
    const pc = pendingConfirmRef.current;
    if (pc) {
      pendingConfirmRef.current = null;
      const w = trimmed.toLowerCase().replace(/[.,!?']/g, "").replace(/\s+/g, " ");
      if (Date.now() - pc.t < 60000) {
        if (/^(yes|yeah|yep|yup|sure|ok|okay|correct|right|do it|go ahead|please do|thats right|that is right|confirm)$/.test(w)) { addMsg({ id: uid(), role: "user", text: trimmed, time: ts() }); setInput(""); pc.run(); return; }
        if (/^(no|nope|nah|cancel|never mind|nevermind|wrong|not that|dont|do not)$/.test(w)) { addMsg({ id: uid(), role: "user", text: trimmed, time: ts() }); setInput(""); addMsg({ id: uid(), role: "ai", text: "Okay, I did not do that. Say it again if I misheard you.", time: ts() }); return; }
      }
    }

    // "speak", "talk to me", "introduce yourself": turn the voice on and say what NEXUS AI is and does
    if (INTRO_RE.test(trimmed.toLowerCase().replace(/[.,!?']/g, "").replace(/\s+/g, " ").trim())) {
      addMsg({ id: uid(), role: "user", text: trimmed, time: ts() });
      setInput("");
      if (ttsSupported) { voiceOutRef.current = true; setVoiceOut(true); voiceTurnRef.current = true; }
      addMsg({ id: uid(), role: "ai", text: NEXUS_INTRO + (ttsSupported ? "" : "\n\nThis browser cannot speak aloud, so I have written it here instead."), time: ts(), full: true, suggestions: ["Where should I start?", "What can you do?", "Explore the website"] });
      return;
    }

    // Spoken site tour: "give me a tour", then Next / Back / Stop. Asking anything else leaves the tour and answers normally.
    {
      const tw = trimmed.toLowerCase().replace(/[.,!?']/g, "").replace(/\s+/g, " ").trim();
      const active = tourRef.current >= 0;
      if (active || TOUR_START.test(tw)) {
        const nx = TOUR_NEXT.test(tw), bk = TOUR_BACK.test(tw), sp = TOUR_STOP.test(tw);
        if (!active || nx || bk || sp) {
          addMsg({ id: uid(), role: "user", text: trimmed, time: ts() }); setInput("");
          try { siteVoice.stop(); window.speechSynthesis?.cancel(); } catch { /* ignore */ }
          const N = TOUR.length;
          const show = (n: number) => {
            const st = TOUR[n]!; tourRef.current = n;
            setTimeout(() => { setPage(st.page); window.scrollTo({ top: 0, behavior: "smooth" }); }, 250);
            addMsg({ id: uid(), role: "ai", text: `Stop ${n + 1} of ${N}: ${st.title}\n\n${st.line}`, time: ts(), full: true, suggestions: n === 0 ? ["Next", "Stop tour"] : n === N - 1 ? ["Back", "Finish tour"] : ["Next", "Back", "Stop tour"] });
          };
          if (!active) {
            if (ttsSupported) { voiceOutRef.current = true; setVoiceOut(true); voiceTurnRef.current = true; }
            show(0);
          } else if (sp || (nx && tourRef.current >= N - 1) || /^finish/.test(tw)) {
            tourRef.current = -1;
            addMsg({ id: uid(), role: "ai", text: tourRef.current === -1 && /^finish|^(stop|done|enough|end)/.test(tw) ? "Tour finished. Ask me anything, or say 'give me a tour' to go again." : "That was the last stop. Ask me anything, or say 'give me a tour' to go again.", time: ts(), suggestions: ["Where should I start?", "Quiz me", "Give me a tour"] });
          } else if (bk) show(Math.max(0, tourRef.current - 1));
          else show(Math.min(N - 1, tourRef.current + 1));
          return;
        }
        tourRef.current = -1;   // a different question: leave the tour and answer it
      }
    }

    // Rate limiting — max 15 requests per 60s, with a stricter burst guard (5 in 5s)
    const rateOk = checkRateLimit("nexus-ai-send", 15, 60000);
    const burstOk = checkRateLimit("nexus-ai-burst", 5, 5000);
    if (!rateOk.allowed || !burstOk.allowed) {
      addMsg({ id: uid(), role: "ai", text: "REQUEST LIMIT REACHED — Please wait before sending another message.", time: ts() });
      addSecurityEvent({ event: "RATE_LIMIT_TRIGGERED — NEXUS AI (client-side throttle)", severity: "NOTICE", status: "LIMITED", source: "CLIENT-SIDE DETECTION" });
      return;
    }

    // Input validation — rejects markup, control chars, oversized text
    const inputOk = validateAndLog(trimmed, "NEXUS AI");
    if (!inputOk.safe) {
      addMsg({ id: uid(), role: "ai", text: "Your input contained content that could not be processed safely. Please enter a plain text question.", time: ts() });
      return;
    }

    const userMsg: ChatMsg = { id: uid(), role: "user", text: trimmed, time: ts() };
    addMsg(userMsg);
    setInput("");
    setTyping(true);

    const delay = 500 + Math.min(trimmed.length * 3, 700);

    // ── Support request flow (stateful multi-step) ─────────────────────────
    const currentStep = supportStepRef.current;

    // Allow user to cancel support flow at any step
    if (currentStep && /^(cancel|stop|never mind|nevermind|quit|exit|back)$/i.test(trimmed)) {
      setSupportStep(null);
      setSupportData({ category: "", subject: "" });
      setTimeout(() => {
        setTyping(false);
        addMsg({ id: uid(), role: "ai", text: "Support request cancelled. Is there anything else I can help you with?", time: ts(), suggestions: ["Help", "Website Help", "NEXUS AI Help"] });
      }, delay);
      return;
    }

    if (currentStep === "category") {
      const category = trimmed;
      setSupportData({ category, subject: "" });
      supportDataRef.current = { category, subject: "" };
      setSupportStep("subject");
      setTimeout(() => {
        setTyping(false);
        addMsg({
          id: uid(), role: "ai",
          text: `Category recorded: "${category}"\n\nPlease enter a brief subject or title for your request:`,
          time: ts(),
        });
      }, delay);
      return;
    }

    if (currentStep === "subject") {
      const subject = trimmed;
      setSupportData(prev => ({ ...prev, subject }));
      supportDataRef.current = { ...supportDataRef.current, subject };
      setSupportStep("description");
      setTimeout(() => {
        setTyping(false);
        addMsg({
          id: uid(), role: "ai",
          text: `Subject recorded: "${subject}"\n\nPlease describe the problem or request in as much detail as you like. When finished, send your message and I will submit your request.`,
          time: ts(),
        });
      }, delay);
      return;
    }

    if (currentStep === "description") {
      const description = trimmed;
      const { category, subject } = supportDataRef.current;
      setSupportStep(null);
      setSupportData({ category: "", subject: "" });
      setTimeout(() => {
        setTyping(false);

        // Attempt to persist to MySQL (fire-and-forget)
        createSystemActivity({
          activity_type: "SUPPORT_REQUEST",
          component: "NEXUS AI Help Centre",
          status: category.slice(0, 40),
          description: `Subject: ${subject} | ${description}`.slice(0, 400),
        }).then(result => {
          if (result) {
            addMsg({
              id: uid(), role: "ai",
              text: `Your support request has been submitted and recorded.\n\nCategory: ${category}\nSubject: ${subject}\n\nA site administrator will review your request. Is there anything else I can help you with?`,
              time: ts(),
              suggestions: ["Website Help", "NEXUS AI Help", "Help"],
            });
          } else {
            addMsg({
              id: uid(), role: "ai",
              text: `Your support request could not be persisted — persistent support submission is not currently available.\n\nDetails received:\nCategory: ${category}\nSubject: ${subject}\n\nTo reach the site administrator directly, please use the contact information on the website.`,
              time: ts(),
              suggestions: ["Website Help", "Help"],
            });
          }
        }).catch(() => {
          addMsg({
            id: uid(), role: "ai",
            text: `Your support request could not be submitted — persistent support submission is not currently available.\n\nDetails received:\nCategory: ${category}\nSubject: ${subject}\n\nPlease try again later or contact the site administrator through another channel.`,
            time: ts(),
            suggestions: ["Help"],
          });
        });
      }, delay);
      return;
    }

    // Safety screen first, so a request to attack the site or reveal how it is protected never reaches a page action
    const blocked = screenQuestion(trimmed);
    if (blocked) {
      setTimeout(() => { setTyping(false); addMsg({ id: uid(), role: "ai", text: blocked.text, time: ts(), suggestions: blocked.suggestions }); }, delay);
      return;
    }

    // 1) Website-control commands (typed or spoken) 2) built-in security notes 3) optional AI service
    const ctl = parseSiteCommands(trimmed);
    const done = ctl.actions.map(x => { sendSiteAction(x); return describeAction(x); });
    const doneText = done.length ? "Done: " + done.join("; ") + "." : "";
    const restQ = ctl.actions.length ? ctl.rest : trimmed;
    if (!restQ) {
      setTimeout(() => { setTyping(false); addMsg({ id: uid(), role: "ai", text: doneText, time: ts() }); }, 250);
      return;
    }
    const pre = doneText ? doneText + "\n\n" : "";
    const say = (text: string, extra?: Partial<ChatMsg>) => { setTyping(false); addMsg({ id: uid(), role: "ai", text: pre + text, time: ts(), ...extra }); };
    if (!ctl.actions.length) {
      // Administrators: "what couldn't you answer?" lists the most asked questions the assistant had no notes for
      if (ASKS_UNANSWERED.test(restQ)) {
        fetch("/api/ai/unanswered", { credentials: "include" })
          .then(async (r) => { if (r.status === 401 || r.status === 403) throw new Error("auth"); if (!r.ok) throw new Error("fail"); return r.json() as Promise<{ rows: { question: string; times: number }[] }>; })
          .then((d) => say(d.rows.length ? "Questions I could not answer from my notes, most asked first:\n" + d.rows.slice(0, 8).map((x, i) => `${i + 1}. ${x.question} (${x.times}x)`).join("\n") : "Nothing is waiting. Every question so far had an answer in my notes."))
          .catch((e: Error) => say(e.message === "auth" ? "Only a SuperAdmin or SecurityAnalyst can see the list of unanswered questions. Sign in with one of those accounts." : "I could not load that list. The server may need a restart to turn this on."));
        return;
      }
      // On the Network Operations page: "open the queues tab", "show critical events", "what is the threat level?"
      const nc = pageRef.current === "database" ? parseNocCommand(restQ) : null;
      if (nc) { sendNocCommand(nc).then((t) => say(t ?? "I could not reach the Network Operations page just now. Try again in a moment.")); return; }
      const vi = voiceIntent(restQ, pageRef.current);
      if (vi && vi.kind === "nav") {
        setTimeout(() => { say(vi.say, { navButton: { label: "OPEN " + vi.label.toUpperCase(), page: vi.page } }); if (vi.say.indexOf("already on") < 0) setTimeout(() => { setPage(vi.page); window.scrollTo({ top: 0, behavior: "smooth" }); }, 700); }, 350);
        return;
      }
      if (vi && vi.kind === "ask") {
        pendingLearnRef.current = { said: restQ, t: Date.now() };
        setTimeout(() => say(vi.say, { suggestions: vi.options.map((o) => "Take me to " + o.label) }), 350);
        return;
      }
    }
    const graded = quizGrade(restQ);
    if (graded) { setTimeout(() => say(graded.text, { suggestions: graded.suggestions }), 350); return; }
    const proceed = () => {
    const cmp = knowledgeReply(restQ) ? null : compareReply(restQ, TOPICS);
    if (cmp) { if (cmp.topicKey) lastTopicKeyRef.current = cmp.topicKey; setTimeout(() => say(cmp.text, { suggestions: cmp.suggestions }), delay); return; }
    const reply = getReply(restQ, page, lastTopicKeyRef.current);
    if (!isFallbackReply(reply)) {
      setTimeout(() => {
        setTyping(false);
        if (reply.topicKey) lastTopicKeyRef.current = reply.topicKey;
        if (reply.themeAction) onThemeChange(reply.themeAction);
        addMsg({
          id: uid(), role: "ai", text: doneText ? doneText + "\n\n" + reply.text : reply.text, time: ts(),
          navButton: reply.navButton, themeButtons: reply.themeButtons, clearConfirm: reply.clearConfirm, suggestions: reply.suggestions,
        });
      }, delay);
      return;
    }
    logUnanswered(restQ, page);
    fetch('/api/ai/chat',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:restQ})})
      .then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error||'AI service unavailable');return d;})
      .then(d=>{setTyping(false);addMsg({id:uid(),role:'ai',text:(doneText?doneText+"\n\n":"")+d.answer,time:ts()});})
      .catch(()=>{
        const cl = closestReply(restQ, TOPICS);
        if (cl?.topicKey) lastTopicKeyRef.current = cl.topicKey;
        const again = Date.now() - lastVoiceRef.current < 20000 ? " If I misheard you, please say it again, or ask it another way." : "";
        say((cl ? cl.text : reply.text) + again, { suggestions: cl ? cl.suggestions : reply.suggestions });
      });
    };
    const minWait = new Promise<void>(r => setTimeout(r, 450));
    toolReply(restQ).then(async tr => {
      if (!tr) { proceed(); return; }
      await minWait;
      say(tr.text, { suggestions: tr.suggestions });
    }).catch(() => proceed());
  }, [page, onThemeChange]);

  // Keep processInputRef current so the security bridge always calls the latest version
  processInputRef.current = processInput;

  const handleSend = () => processInput(input);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSuggestion = (s: string) => {
    if (/^take me to /i.test(s)) {
      voiceTurnRef.current = false;
      // If this choice answers "which page did you mean?", remember how the person said it so next time it just works
      const pend = pendingLearnRef.current;
      if (pend && Date.now() - pend.t < 120000) { const hit = pageByLabel(s.replace(/^take me to /i, "")); if (hit) learnPhrase(pend.said, hit.page); pendingLearnRef.current = null; }
      handleVoiceRef.current(s);
    } else processInput(s);
  };

  const handleNav = (p: Page) => {
    setPage(p);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const copyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setMessages(prev => prev.map(m => m.id === id ? { ...m, copied: true } : m));
      setTimeout(() => setMessages(prev => prev.map(m => m.id === id ? { ...m, copied: false } : m)), 1800);
    }).catch(() => { /* ignore */ });
  };

  const handleClearConfirm = (confirm: boolean) => {
    if (confirm) {
      setMessages([]);
      setWelcomed(false);
      lastTopicKeyRef.current = null;
    } else {
      addMsg({ id: uid(), role: "ai", text: "Conversation kept.", time: ts() });
    }
  };

  // ── Voice utilities ──────────────────────────────────────────────────────────

  const selectVoice = useCallback((): VoiceChoice => {
    const voices = window.speechSynthesis.getVoices();
    const auto = (): SpeechSynthesisVoice | null => {
      if (!voices.length) return null;
      // Prefer well-known high-quality English voices over basic synthesis
      for (const name of ["Google UK English Female", "Google US English", "Google UK English Male", "Microsoft Zira - English (United States)"]) {
        const v = voices.find(vx => vx.name === name);
        if (v) return v;
      }
      const quality = voices.find(vx => (vx.name.startsWith("Google") || vx.name.startsWith("Microsoft")) && vx.lang.startsWith("en") && !/\b(david|mark)\b/i.test(vx.name));
      if (quality) return quality;
      return voices.find(vx => vx.lang.startsWith("en")) ?? voices[0] ?? null;
    };
    return resolveVoice(voiceSel === "zyra" ? "uk:F" : "uk:M", voices, auto);   // fallback when the site voice is unavailable
  }, [voiceSel]);

  const selectVoiceAuto = (): SpeechSynthesisVoice | null => {
    const voices = window.speechSynthesis.getVoices();
    for (const name of ["Google UK English Female","Google US English","Google UK English Male","Microsoft Zira - English (United States)"]) { const v = voices.find(x => x.name === name); if (v) return v; }
    return voices.find(x => (x.name.startsWith("Google") || x.name.startsWith("Microsoft")) && x.lang.startsWith("en")) ?? voices.find(x => x.lang.startsWith("en")) ?? voices[0] ?? null;
  };

  const stopSpeaking = useCallback(() => {
    moreRef.current = "";
    siteVoice.stop();
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  const browserSpeak = (text: string, sel: VoiceId) => {
    const syn = window.speechSynthesis; if (!syn) { setSpeaking(false); return; }
    syn.cancel();
    const u = new SpeechSynthesisUtterance(forSpeech(text).slice(0, 600));
    const ch = resolveVoice(sel === "zyra" ? "uk:F" : "uk:M", syn.getVoices(), selectVoiceAuto);
    if (ch.voice) u.voice = ch.voice;
    u.pitch = ch.pitch; u.rate = ch.rate;
    u.onstart = () => setSpeaking(true); u.onend = () => setSpeaking(false); u.onerror = () => setSpeaking(false);
    syn.speak(u);
  };

  const pickVoice = (id: string) => {
    const v: VoiceId = id === "david" || id === "mine" ? id : "zyra";
    setVoiceSel(v);
    try { localStorage.setItem("nexus.voice2", v); } catch { /* ignore */ }
    // Short preview in the chosen voice
    const line = `Hello, I am ${VOICE_NAMES[v]}. This is how I sound.`;
    siteVoice.stop();
    if (hasVoice(vStatus, v)) void siteVoice.speak(forSpeech(line), v, { onStart: () => { setSpeaking(true); setVoiceNote(""); }, onEnd: () => setSpeaking(false), onFail: () => { setVoiceNote("The site voice is not available right now, so the browser voice is speaking."); browserSpeak(line, v); } });
    else browserSpeak(line, v);
  };

  const speakText = useCallback((rawText: string, full = false) => {
    if (!ttsSupported || (!voiceOutRef.current && !voiceTurnRef.current)) return;
    // Cancel any in-progress speech to prevent overlap
    siteVoice.stop();
    window.speechSynthesis.cancel();
    // Strip bullet characters, collapse newlines into natural pauses
    const clean = rawText
      .replace(/[•◆◈▸▷►▻◌✕⊘]+/g, "")
      .replace(/\n\n+/g, ". ")
      .replace(/\n/g, ", ")
      .replace(/\[.*?\]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) return;
    // Long answers: read the first part, then offer the rest (the chat window still shows everything)
    const who = siteWhoRef.current;
    const { first, rest } = who ? chunkSite(clean, 370) : full ? { first: clean, rest: "" } : splitForSpeech(clean);   // the site voices speak up to 400 characters at a time
    moreRef.current = rest;
    const say = pronounce(forSpeech(rest ? first + " Want me to keep going?" : first)).slice(0, 1400); // very long strings can stall browser TTS
    if (who) { setSpeaking(true); void siteVoice.speak(say, who, { onStart: () => { setSpeaking(true); setVoiceNote(""); }, onEnd: () => setSpeaking(false), onFail: () => { setVoiceNote("The site voice is not available right now, so the browser voice is speaking."); browserSpeak(say, who); } }); return; }
    const utter = new SpeechSynthesisUtterance(say);
    utter.volume = 1.0;
    const ch = selectVoice();
    utter.rate = ch.rate;
    utter.pitch = ch.pitch;
    if (ch.voice) utter.voice = ch.voice;
    utter.onstart = () => setSpeaking(true);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utter);
  }, [ttsSupported, selectVoice]);

  // "yes", "more", "keep going": read the next part of the answer that was cut short
  const speakMore = useCallback(() => {
    const left = moreRef.current;
    if (!left || !ttsSupported) return false;
    const who = siteWhoRef.current;
    const { first, rest } = who ? chunkSite(left, 370) : chunkForSpeech(left, 450);
    moreRef.current = rest;
    siteVoice.stop();
    window.speechSynthesis.cancel();
    const more = pronounce(forSpeech(rest ? first + " Want me to keep going?" : first)).slice(0, 900);
    if (who) { setSpeaking(true); void siteVoice.speak(more, who, { onStart: () => { setSpeaking(true); setVoiceNote(""); }, onEnd: () => setSpeaking(false), onFail: () => { setVoiceNote("The site voice is not available right now, so the browser voice is speaking."); browserSpeak(more, who); } }); return true; }
    const utter = new SpeechSynthesisUtterance(more);
    const ch = selectVoice();
    utter.rate = ch.rate; utter.pitch = ch.pitch;
    if (ch.voice) utter.voice = ch.voice;
    utter.onstart = () => setSpeaking(true);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utter);
    return true;
  }, [ttsSupported, selectVoice]);

  const stopListening = useCallback(() => {
    wantMicRef.current = false;
    try { recognitionRef.current?.stop(); } catch { /* ignore */ }
    setListening(false);
  }, []);

  // Voice commands: work out what the person wants from ordinary speech, then act (redirect, chat controls)
  // or hand the sentence to the normal assistant as a question.
  // Ask "Did you mean ...?" before doing something the microphone may have misheard
  const askConfirm = (said: string, question: string, run: () => void) => {
    pendingConfirmRef.current = { run, t: Date.now() };
    addMsg({ id: uid(), role: "user", text: said, time: ts() });
    addMsg({ id: uid(), role: "ai", text: `I heard "${said}". ${question}`, time: ts(), suggestions: ["Yes", "No"] });
  };
  const lowConfidence = () => recConfRef.current > 0 && recConfRef.current < 0.85;

  const handleVoice = (said: string, alts: string[] = []) => {
    const lt = said.toLowerCase().replace(/[.,!?]/g, "").trim();
    if (pendingConfirmRef.current && /^(yes|yeah|yep|yup|sure|ok|okay|correct|right|do it|go ahead|please do|no|nope|nah|cancel|never mind|nevermind|wrong|not that)$/.test(lt)) { processInputRef.current(said); return; }
    if (INTRO_RE.test(lt.replace(/'/g, "").replace(/\s+/g, " "))) { processInputRef.current(said); return; }
    // Could not make out what was said: ask for it again, and repeat back what was heard when there is something to repeat
    {
      const conf = recConfRef.current;
      const filler = lt.length < 2 || /^(uh|um|er|hmm|mm|mmm|ah|oh|huh|eh)( (uh|um|er|hmm|mm|mmm))*$/.test(lt);
      if (!voiceControl(lt) && (filler || (conf > 0 && conf < 0.5))) {
        addMsg({ id: uid(), role: "user", text: said, time: ts() });
        addMsg({ id: uid(), role: "ai", text: filler ? "Sorry, I did not catch that. Could you say it again?" : `Sorry, I am not sure I heard you right. Did you say "${said}"? If not, please say it again.`, time: ts(), suggestions: filler ? undefined : ["Yes", "No"] });
        if (!filler) pendingConfirmRef.current = { run: () => processInputRef.current(said), t: Date.now() };
        return;
      }
    }
    // "stop listening" / "turn off the mic": switch the microphone off (it cannot be switched on by voice, because it is not listening then)
    if (voiceControl(lt) === "mic-off") {
      addMsg({ id: uid(), role: "user", text: said, time: ts() });
      stopListening();
      addMsg({ id: uid(), role: "ai", text: "Microphone off. Tap the mic button to turn it back on.", time: ts() });
      return;
    }
    // "yes" / "more" after a long answer was read in short: carry on with the rest
    if (moreRef.current && wantsMore(lt)) { addMsg({ id: uid(), role: "user", text: said, time: ts() }); speakMore(); return; }
    // pause / resume my own spoken reply
    if ((window.speechSynthesis?.speaking || siteVoice.active()) && /^(pause|hold on|wait)$/.test(lt)) { siteVoice.pause(); window.speechSynthesis.pause(); addMsg({ id: uid(), role: "user", text: said, time: ts() }); addMsg({ id: uid(), role: "ai", text: "Paused. Say resume to continue, or stop to end it.", time: ts() }); return; }
    if ((window.speechSynthesis?.paused || siteVoice.paused()) && /^(resume|continue|go on|keep going|unpause)$/.test(lt)) { siteVoice.resume(); window.speechSynthesis.resume(); return; }
    // short music commands while a song is playing and I am not talking
    if (!window.speechSynthesis?.speaking && !siteVoice.active() && (window as any).__nexusMusicPlaying) {
      const bare: Record<string, string> = { pause: "pause", stop: "stop", "stop music": "stop", "turn off": "close", "turn it off": "close", "switch off": "close", "shut off": "close", "shut down": "close", "shut it down": "close", exit: "close", quit: "close", close: "close", "close it": "close", "close the player": "close", "exit the player": "close", off: "close", next: "next", "next song": "next", skip: "next", previous: "previous", "previous song": "previous", resume: "resume", louder: "volume-up", "volume up": "volume-up", quieter: "volume-down", "volume down": "volume-down" };
      const op = bare[lt];
      if (op) {
        addMsg({ id: uid(), role: "user", text: said, time: ts() });
        if (op === "close") window.dispatchEvent(new CustomEvent("nexus-music-open", { detail: { op: "close" } }));
        else window.dispatchEvent(new CustomEvent("nexus-music-ctl", { detail: { op } }));
        addMsg({ id: uid(), role: "ai", text: ({ close: "Music player closed.", pause: "Paused the music.", stop: "Stopped the music.", next: "Next song.", previous: "Previous song.", resume: "Resuming.", "volume-up": "Turning it up.", "volume-down": "Turning it down." } as Record<string, string>)[op] ?? "Done.", time: ts() });
        return;
      }
    }
    // Network Operations commands are checked first on that page, so "open the queues tab" is not taken as a page jump
    if (pageRef.current === "database") {
      const nc = parseNocCommand(said);
      if (nc) {
        const runNoc = () => { sendNocCommand(nc).then((t) => addMsg({ id: uid(), role: "ai", text: t ?? "I could not reach the Network Operations page just now. Try again in a moment.", time: ts() })); };
        if (nc.kind !== "ask" && lowConfidence()) { askConfirm(said, "Should I change the Network Operations view? Say yes or no.", runNoc); return; }
        addMsg({ id: uid(), role: "user", text: said, time: ts() });
        runNoc();
        return;
      }
    }
    // Site commands (music, theme, colours, products) are handled by the normal path
    const isSiteCmd = parseSiteCommands(said).actions.length > 0;
    const v = isSiteCmd ? null : voiceIntentBest([said, ...alts], pageRef.current);
    if (!v) {
      if (!isSiteCmd && looksLikeGoTo(said)) {
        addMsg({ id: uid(), role: "user", text: said, time: ts() });
        pendingLearnRef.current = { said, t: Date.now() };
        addMsg({ id: uid(), role: "ai", text: "I heard you ask to go somewhere, but I did not catch which page. Where would you like to go?", time: ts(), suggestions: MAIN_CHOICES.map((o) => "Take me to " + o.label).concat(["Profile menu", "Security Operations menu"]) });
        return;
      }
      if (isSiteCmd && lowConfidence()) { askConfirm(said, `That would do this: ${parseSiteCommands(said).actions.map((x) => describeAction(x)).join("; ")}. Should I go ahead? Say yes or no.`, () => processInputRef.current(said)); return; }
      lastVoiceRef.current = Date.now();
      processInputRef.current(said); return;
    }
    addMsg({ id: uid(), role: "user", text: said, time: ts() });
    if (v.kind === "cmd") {
      if (v.cmd === "stop") { siteVoice.stop(); window.speechSynthesis?.cancel(); setSpeaking(false); voiceTurnRef.current = false; addMsg({ id: uid(), role: "ai", text: v.say, time: ts() }); return; }
      if (v.cmd === "mute") { setVoiceOut(false); voiceTurnRef.current = false; siteVoice.stop(); window.speechSynthesis?.cancel(); setSpeaking(false); addMsg({ id: uid(), role: "ai", text: v.say, time: ts() }); return; }
      if (v.cmd === "unmute") setVoiceOut(true);
      if (v.cmd === "scroll-down") window.scrollBy({ top: Math.round(window.innerHeight * 0.8), behavior: "smooth" });
      if (v.cmd === "scroll-up") window.scrollBy({ top: -Math.round(window.innerHeight * 0.8), behavior: "smooth" });
      if (v.cmd === "top") window.scrollTo({ top: 0, behavior: "smooth" });
      addMsg({ id: uid(), role: "ai", text: v.say, time: ts() });
      if (v.cmd === "close") { voiceTurnRef.current = false; setTimeout(() => setOpen(false), 700); }
      return;
    }
    if (v.kind === "ask") { pendingLearnRef.current = { said, t: Date.now() }; addMsg({ id: uid(), role: "ai", text: v.say, time: ts(), suggestions: v.options.map((o) => "Take me to " + o.label) }); return; }
    const goTo = () => { addMsg({ id: uid(), role: "ai", text: v.say, time: ts(), navButton: { label: "OPEN " + v.label.toUpperCase(), page: v.page } }); setTimeout(() => { setPage(v.page); window.scrollTo({ top: 0, behavior: "smooth" }); }, 900); };
    // A loose page-name match, or a sentence the recogniser was unsure about: check before jumping
    if (v.say.indexOf("already on") < 0 && (lowConfidence() || v.confidence < 0.75)) {
      // the user message was already added above, so only the question is added here
      pendingConfirmRef.current = { run: goTo, t: Date.now() };
      addMsg({ id: uid(), role: "ai", text: `Did you mean ${v.label}? Say yes or no.`, time: ts(), suggestions: ["Yes", "No"] });
      return;
    }
    goTo();
  };
  // Interrupting my spoken reply: "stop", "pause", "resume", "turn off the mic"
  const bargeIn = (t: string): boolean => {
    const syn = window.speechSynthesis; if (!syn) return false;
    const vc = voiceControl(t);
    if (vc === "stop-speech" || t === "cancel") { siteVoice.stop(); syn.cancel(); setSpeaking(false); voiceTurnRef.current = false; return true; }
    if (vc === "pause-speech") { siteVoice.pause(); syn.pause(); return true; }
    if (vc === "resume-speech" && (syn.paused || siteVoice.paused())) { siteVoice.resume(); syn.resume(); return true; }
    if (vc === "mic-off") {
      siteVoice.stop(); syn.cancel(); setSpeaking(false); voiceTurnRef.current = false; stopListening();
      addMsg({ id: uid(), role: "ai", text: "Microphone off. Tap the mic button to turn it back on.", time: ts() });
      return true;
    }
    return false;
  };
  bargeInRef.current = bargeIn;
  const handleVoiceRef = useRef(handleVoice);
  handleVoiceRef.current = handleVoice;

  const startListening = useCallback(() => {
    if (!micSupported) return;
    setMicError(null);
    wantMicRef.current = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = ("SpeechRecognition" in window ? (window as any).SpeechRecognition : (window as any).webkitSpeechRecognition) as (new () => SRInstance) | undefined;
    if (!SR) { setMicError("Voice input works in Chrome and Edge. This browser does not support it. Text chat still works."); return; }
    const recognition = new SR();
    // Keep listening through short pauses ("um...") and only finish after a moment of quiet,
    // then look at every alternative reading of the sentence, not just the first.
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 5;
    recognition.lang = /^en/i.test(navigator.language || "") ? navigator.language : "en-US";
    let silenceTimer: ReturnType<typeof setTimeout> | null = null;
    let handled = false;
    let finals: string[][] = [];
    let confs: number[] = [];
    let interim = "";
    let skipCount = 0;                                   // results heard while I was talking are never treated as a question
    const finish = () => {
      if (handled) return;
      if (silenceTimer) { clearTimeout(silenceTimer); silenceTimer = null; }
      if ((window as any).speechSynthesis?.speaking || siteVoice.active()) { handled = true; setInput(""); setHeard(""); return; }   // never treat my own voice as a question
      const primary = [...finals.map((f) => f[0] ?? ""), interim].join(" ").replace(/\s+/g, " ").trim();
      if (!primary) return;
      handled = true;
      try { recognition.stop(); } catch { /* ignore */ }
      // While music is playing the mic can hear the song; only act on clear commands then
      if ((window as any).__nexusMusicPlaying && !/^(hey |ok |okay )?(nexus|pause|stop|next|previous|play|find|search|put on|open|go|take|show|mute|unmute|louder|quieter|resume|cancel|turn|volume|mic|microphone|close|exit|quit|shut|switch|dismiss|leave)\b/i.test(primary)) { setInput(""); return; }
      const lastAlts = finals.length ? finals[finals.length - 1]!.slice(1) : [];
      const head = finals.slice(0, -1).map((f) => f[0] ?? "").join(" ");
      const alts = lastAlts.map((a) => [head, a].join(" ").trim()).filter(Boolean);
      setInput("");
      setHeard("");
      recConfRef.current = confs.length && confs.every((c) => c > 0) ? Math.min(...confs) : 0;
      voiceTurnRef.current = true;
      handleVoiceRef.current(primary, alts);
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onresult = (e: any) => {
      const syn = (window as any).speechSynthesis;
      if (syn?.speaking || syn?.paused || siteVoice.active()) {
        // The microphone stays on while I talk so you can interrupt: only short stop / pause / mic-off commands are acted on
        skipCount = e.results.length;
        const last = e.results[e.results.length - 1];
        const t = String(last?.[0]?.transcript ?? "").toLowerCase().replace(/[.,!?']/g, "").replace(/\s+/g, " ").trim();
        if (t && t.split(" ").length <= 8) bargeInRef.current(t);
        return;
      }
      finals = []; confs = []; interim = "";
      for (let i = skipCount; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) { finals.push(Array.from({ length: r.length }, (_, k) => String(r[k]?.transcript ?? "").trim()).filter(Boolean)); confs.push(Number(r[0]?.confidence) || 0); }
        else interim = String(r[0]?.transcript ?? "").trim();
      }
      const live = [...finals.map((f) => f[0] ?? ""), interim].join(" ").trim();
      if (live) { setInput(live); setHeard(live); }      // live captions while talking
      if (silenceTimer) clearTimeout(silenceTimer);
      silenceTimer = setTimeout(finish, 1400);
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onerror = (e: any) => {
      const err: string = e?.error ?? "";
      if (err === "no-speech" || err === "aborted") return;      // stay on: onend restarts quietly
      wantMicRef.current = false;
      setListening(false);
      if (err === "not-allowed") {
        setMicError("The microphone is blocked in this window. In Chrome or Edge, click the lock icon beside the address bar, set Microphone to Allow, then reload. Voice will not work inside an app's built-in browser, so open the site in Chrome or Edge. Text chat still works.");
      } else if (err === "service-not-allowed") {
        setMicError("Speech recognition is turned off in this browser. Try Chrome or Edge. Text chat still works.");
      } else if (err === "network") {
        setMicError("Voice recognition needs an internet connection. Check your connection and tap the mic to try again.");
      } else if (err === "no-speech") {
        setMicError("I did not hear anything. Check that the right microphone is selected, then try again.");
      } else if (err === "audio-capture") {
        setMicError("No microphone was found. Plug one in or check your sound settings, then tap the mic again. Text chat still works.");
      } else if (err !== "aborted") {
        setMicError("Voice recognition unavailable. Text chat still works.");
      }
    };
    recognition.onend = () => {
      finish();
      if (!wantMicRef.current) { setListening(false); setHeard(""); return; }
      // The browser ends a session after a few seconds; keep the mic on until the person turns it off
      const now = Date.now();
      micRestartsRef.current = micRestartsRef.current.filter((t) => now - t < 8000);
      micRestartsRef.current.push(now);
      if (micRestartsRef.current.length > 8) { wantMicRef.current = false; setListening(false); setMicError("Voice input kept stopping, so I turned it off. Tap the mic to try again."); return; }
      const again = () => {
        if (!wantMicRef.current) { setListening(false); return; }
        startListeningRef.current();
      };
      setTimeout(again, 350);
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      setMicError("Could not start voice recognition.");
    }
  }, [micSupported]);
  startListeningRef.current = startListening;
  // Typed or spoken "turn on the microphone" / "turn off the microphone", and hand-over when the music player's mic takes the microphone
  useEffect(() => {
    const onChatMic = (e: Event) => { const op = (e as CustomEvent).detail?.op; if (op === "on") startListeningRef.current(); else if (op === "off") stopListening(); };
    const onPlayerMic = (e: Event) => { if ((e as CustomEvent).detail?.op === "on") stopListening(); };     // only one thing can listen at a time
    window.addEventListener("nexus-chat-mic", onChatMic); window.addEventListener("nexus-music-mic", onPlayerMic);
    return () => { window.removeEventListener("nexus-chat-mic", onChatMic); window.removeEventListener("nexus-music-mic", onPlayerMic); };
  }, [stopListening]);

  // Keep speakRef current so the auto-speak effect always calls the latest speakText
  speakRef.current = speakText;

  // Auto-speak new AI messages when voice output is enabled.
  // Uses count tracking to avoid re-speaking messages from session storage on load,
  // and to avoid speaking when voice is toggled on for an existing conversation.
  useEffect(() => {
    if (!ttsSupported || (!voiceOut && !voiceTurnRef.current) || typing || messages.length === 0) {
      // Keep counter current so enabling voice later won't re-speak old messages
      lastSpokenCountRef.current = messages.length;
      return;
    }
    if (messages.length <= lastSpokenCountRef.current) {
      lastSpokenCountRef.current = messages.length;
      return;
    }
    const last = messages[messages.length - 1];
    lastSpokenCountRef.current = messages.length;
    if (last.role === "ai" && !last.clearConfirm) {
      speakRef.current(last.text, last.full);
      voiceTurnRef.current = false;
    }
  // speakText deliberately omitted — accessed via speakRef to avoid dep loop
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, voiceOut, ttsSupported, typing]);

  // ── Styles ──────────────────────────────────────────────────────────────────

  const panelStyle: React.CSSProperties = {
    position: "fixed",
    bottom: 92,
    right: 24,
    width: "min(420px, calc(100vw - 32px))",
    height: "min(580px, calc(100vh - 120px))",
    background: "rgba(3, 6, 22, 0.97)",
    backdropFilter: "blur(32px)",
    WebkitBackdropFilter: "blur(32px)",
    border: "1px solid var(--glass-border-col, rgba(155,93,229,0.32))",
    borderRadius: 8,
    display: "flex",
    flexDirection: "column",
    boxShadow: "0 0 0 1px rgba(0,0,0,0.5), 0 24px 80px rgba(0,0,0,0.85), 0 0 40px rgba(0,150,255,0.06)",
    zIndex: 500,
    overflow: "hidden",
    animation: "nexus-panel-in 0.22s cubic-bezier(0.22,1,0.36,1) both",
  };

  const msgAreaStyle: React.CSSProperties = {
    flex: 1,
    overflowY: "auto",
    overflowX: "hidden",
    padding: "12px 12px 8px",
    display: "flex",
    flexDirection: "column",
    gap: 8,
    scrollbarWidth: "thin",
    scrollbarColor: "rgba(100,80,200,0.3) transparent",
  };

  if (!open) {
    return (
      <div style={{ position: "fixed", bottom: 24, right: 24, zIndex: 500 }}>
        {showTooltip && (
          <div className="nx-tip" style={{
            position: "absolute", bottom: 66, right: 0, whiteSpace: "nowrap",
            background: "rgba(3,6,22,0.95)", border: "1px solid var(--glass-border-col,rgba(155,93,229,0.32))",
            borderRadius: 4, padding: "5px 10px",
            fontFamily: "var(--font-mono,'Courier New',monospace)", fontSize: 14.9,
            color: "var(--primary,#00d2c8)", letterSpacing: "0.08em",
            pointerEvents: "none",
          }}>
            OPEN NEXUS AI
          </div>
        )}
        <button
          onClick={handleOpen}
          onMouseEnter={() => setShowTooltip(true)}
          onMouseLeave={() => setShowTooltip(false)}
          aria-label="Open NEXUS AI"
          className="nexus-fab"
          style={{
            width: 56, height: 56, borderRadius: "50%",
            background: "rgba(3,6,22,0.92)",
            border: "1px solid var(--primary,#00d2c8)",
            cursor: "pointer",
            display: "flex", alignItems: "center", justifyContent: "center",
            position: "relative",
            boxShadow: "0 0 0 1px rgba(0,0,0,0.6), 0 0 22px rgba(0,210,200,0.18)",
          }}
        >
          <NexusIcon size={28} />
        </button>
      </div>
    );
  }

  return (
    <div style={{ position: "fixed", bottom: 24, right: 24, zIndex: 500 }}>
      {minimized ? (
        <button
          onClick={() => setMinimized(false)}
          aria-label="Expand NEXUS AI"
          style={{
            display: "flex", alignItems: "center", gap: 10,
            background: "rgba(3,6,22,0.96)",
            border: "1px solid var(--glass-border-col,rgba(155,93,229,0.32))",
            borderRadius: 28, padding: "10px 16px 10px 12px",
            cursor: "pointer",
            boxShadow: "0 4px 24px rgba(0,0,0,0.6), 0 0 16px rgba(0,150,255,0.08)",
          }}
        >
          <NexusIcon size={20} />
          <span style={{ fontFamily: "var(--font-display,'Orbitron',monospace)", fontSize: 16, fontWeight: 700, color: "var(--primary,#00d2c8)", letterSpacing: "0.15em" }}>NEXUS AI</span>
          <OnlineDot />
        </button>
      ) : (
        <div className="nx-panel" style={panelStyle} role="dialog" aria-label="NEXUS AI Chat">
          {/* Header */}
          <div style={{ padding: "12px 14px 10px", borderBottom: "1px solid rgba(255,255,255,0.06)", background: "rgba(0,0,0,0.25)", flexShrink: 0 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
                <NexusIcon size={24} />
                <div style={{ fontFamily: "var(--font-display,'Orbitron',monospace)", fontSize: 18, fontWeight: 700, color: "var(--primary,#00d2c8)", letterSpacing: "0.18em", lineHeight: 1.2, whiteSpace: "nowrap" }}>NEXUS AI</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                <HeaderBtn onClick={() => setMinimized(true)} title="Minimize" aria-label="Minimize NEXUS AI">—</HeaderBtn>
                <HeaderBtn onClick={() => processInput("clear chat")} title="Clear conversation" aria-label="Clear conversation">⌫</HeaderBtn>
                <HeaderBtn onClick={() => setOpen(false)} title="Close" aria-label="Close NEXUS AI">✕</HeaderBtn>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, minWidth: 0, fontSize: 15, color: "rgba(170,188,235,0.8)" }}>
              <OnlineDot />
              <span style={{ fontFamily: "var(--font-mono,'Courier New',monospace)", fontSize: 14.3, letterSpacing: "0.08em", color: "rgba(80,210,120,0.9)", flexShrink: 0 }}>ONLINE</span>
              <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>Site and cybersecurity assistant</span>
            </div>
          </div>

          {/* Messages */}
          <div style={msgAreaStyle}>
            {messages.length === 0 && (
              <div style={{ textAlign: "center", padding: "40px 16px", opacity: 0.35 }}>
                <NexusIcon size={40} />
                <div style={{ fontFamily: "var(--font-mono,'Courier New',monospace)", fontSize: 14.9, color: "rgba(140,160,220,0.6)", marginTop: 10, letterSpacing: "0.06em" }}>AWAITING INPUT</div>
              </div>
            )}
            {messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                msg={msg}
                onCopy={copyText}
                onNav={handleNav}
                onTheme={onThemeChange}
                onSuggestion={handleSuggestion}
                onClearConfirm={handleClearConfirm}
              />
            ))}
            {typing && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px" }}>
                <NexusIcon size={14} />
                <span style={{ fontFamily: "var(--font-mono,'Courier New',monospace)", fontSize: 14.3, color: "rgba(120,140,200,0.5)", letterSpacing: "0.06em" }}>NEXUS AI is thinking</span>
                <div className="nexus-typing-dots"><span /><span /><span /></div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div style={{ padding: "10px 12px 12px", borderTop: "1px solid rgba(255,255,255,0.05)", background: "rgba(0,0,0,0.2)", flexShrink: 0 }}>

            {/* Voice / error status bar */}
            {(listening || speaking || micError || voiceNote) && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 7, flexWrap: "wrap" }}>
                {(listening || speaking) && (
                  <>
                    <span style={{
                      display: "inline-block", width: 6, height: 6, borderRadius: "50%", flexShrink: 0,
                      background: listening ? "rgba(80,210,100,0.95)" : "var(--primary,#00d2c8)",
                      boxShadow: listening ? "0 0 7px rgba(80,210,100,0.7)" : "0 0 7px rgba(0,200,185,0.6)",
                      animation: "nexus-online-pulse 1.2s ease-in-out infinite",
                    }} />
                    <span style={{ fontFamily: "var(--font-mono,'Courier New',monospace)", fontSize: 14.3,
                      letterSpacing: "0.12em",
                      color: listening ? "rgba(80,210,100,0.9)" : "rgba(0,210,200,0.85)" }}>
                      {listening ? "LISTENING..." : `${siteWho ? VOICE_NAMES[siteWho].toUpperCase() : "NEXUS"} SPEAKING`}
                    </span>
                  </>
                )}
                {speaking && (
                  <button onClick={stopSpeaking} style={{
                    background: "none", border: "1px solid rgba(220,50,70,0.35)", borderRadius: 3,
                    padding: "1px 8px", cursor: "pointer",
                    color: "rgba(220,80,80,0.8)",
                    fontFamily: "var(--font-mono,'Courier New',monospace)",
                    fontSize: 14.3, letterSpacing: "0.1em",
                  }}>
                    ■ STOP SPEAKING
                  </button>
                )}
                {voiceNote && !listening && (
                  <span style={{ fontSize: 14.3, color: "rgba(255,200,120,0.9)", lineHeight: 1.35 }}>{voiceNote}</span>
                )}
                {micError && !listening && !speaking && (
                  <span style={{ fontFamily: "var(--font-mono,'Courier New',monospace)", fontSize: 14.3,
                    color: "rgba(255,150,80,0.8)", letterSpacing: "0.06em" }}>
                    ⚠ {micError}
                  </span>
                )}
              </div>
            )}

            {listening && heard && !speaking && (
              <div aria-live="polite" style={{ marginBottom: 8, padding: "7px 10px", borderRadius: 6, border: "1px solid rgba(80,210,100,0.3)", background: "rgba(8,22,16,0.85)", color: "rgba(200,245,215,0.95)", fontSize: 15, lineHeight: 1.4, fontStyle: "italic", maxHeight: 66, overflowY: "auto", wordBreak: "break-word" }}>
                <span style={{ fontStyle: "normal", fontFamily: "var(--font-mono,'Courier New',monospace)", fontSize: 12.5, letterSpacing: "0.12em", color: "rgba(80,210,100,0.85)", marginRight: 8 }}>HEARING</span>“{heard}”
              </div>
            )}

            <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
              {/* Microphone button — tap to listen, tap again to stop */}
              {micSupported && (
                <button
                  onClick={listening ? stopListening : startListening}
                  aria-label={listening ? "Stop listening" : "Start voice input"}
                  title={listening ? "Stop listening" : "Tap to speak"}
                  style={{
                    background: listening ? "rgba(80,210,100,0.12)" : "rgba(255,255,255,0.03)",
                    border: listening
                      ? "1px solid rgba(80,210,100,0.55)"
                      : "1px solid rgba(100,120,180,0.22)",
                    borderRadius: 5, width: 34, height: 34, flexShrink: 0,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    cursor: "pointer", transition: "all 0.2s",
                  }}
                >
                  <MicIcon listening={listening} />
                </button>
              )}

              <textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value.slice(0, 2000))}
                onKeyDown={handleKeyDown}
                placeholder={listening ? "Listening…" : "Ask NEXUS AI"}
                rows={1}
                maxLength={2000}
                aria-label="Chat input"
                style={{
                  flex: 1, minWidth: 0,
                  background: "rgba(255,255,255,0.04)",
                  border: "1px solid rgba(0,210,200,0.22)",
                  borderRadius: 5,
                  padding: "8px 10px",
                  color: "rgba(220,235,255,0.9)",
                  fontFamily: "var(--font-mono,'Courier New',monospace)",
                  fontSize: 16,
                  resize: "none",
                  outline: "none",
                  lineHeight: 1.5,
                  maxHeight: 80,
                  overflowY: "auto",
                  scrollbarWidth: "none",
                }}
              />

              {input && (
                <button onClick={() => setInput("")} aria-label="Clear input" style={{ background: "none", border: "none", cursor: "pointer", color: "rgba(140,160,220,0.4)", fontSize: 17.6, paddingBottom: 4, flexShrink: 0 }}>×</button>
              )}

              {(ttsSupported || vStatus) && <VoicePicker options={voiceOptions} value={voiceSel} onChange={pickVoice} />}

              {/* Voice response toggle — speaker icon */}
              {ttsSupported && (
                <button
                  onClick={() => {
                    const next = !voiceOut;
                    setVoiceOut(next);
                    if (!next) { stopSpeaking(); return; }
                    // the first time voice replies are turned on in a visit, say what NEXUS AI is
                    let told = false; try { told = sessionStorage.getItem("nexus.introSpoken") === "1"; sessionStorage.setItem("nexus.introSpoken", "1"); } catch { /* ignore */ }
                    if (!told) { voiceOutRef.current = true; addMsg({ id: uid(), role: "ai", text: NEXUS_INTRO, time: ts(), full: true }); }
                  }}
                  aria-label={voiceOut ? "Disable voice responses" : "Enable voice responses"}
                  title={voiceOut ? "Voice responses ON — click to mute" : "Voice responses OFF — click to enable"}
                  style={{
                    background: voiceOut ? "rgba(0,210,200,0.07)" : "rgba(255,255,255,0.03)",
                    border: voiceOut
                      ? "1px solid rgba(0,210,200,0.4)"
                      : "1px solid rgba(100,120,180,0.22)",
                    borderRadius: 5, width: 34, height: 34, flexShrink: 0,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    cursor: "pointer", transition: "all 0.2s",
                  }}
                >
                  <SpeakerIcon on={voiceOut} />
                </button>
              )}

              <button
                onClick={handleSend}
                disabled={!input.trim()}
                aria-label="Send message"
                style={{
                  background: input.trim() ? "var(--primary,#00d2c8)" : "rgba(255,255,255,0.05)",
                  border: "none", borderRadius: 5, width: 34, height: 34,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  cursor: input.trim() ? "pointer" : "default", flexShrink: 0,
                  transition: "background 0.2s",
                }}
              >
                <SendIcon active={!!input.trim()} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FAB visible when panel open */}
      {!minimized && (
        <button
          onClick={() => setOpen(false)}
          aria-label="Close NEXUS AI"
          className="nexus-fab"
          style={{
            width: 56, height: 56, borderRadius: "50%",
            background: "rgba(3,6,22,0.92)",
            border: "1px solid var(--primary,#00d2c8)",
            cursor: "pointer",
            display: "flex", alignItems: "center", justifyContent: "center",
            position: "absolute", bottom: 0, right: 0,
            boxShadow: "0 0 0 1px rgba(0,0,0,0.6), 0 0 22px rgba(0,210,200,0.22)",
          }}
        >
          <NexusIcon size={28} />
        </button>
      )}
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function MessageBubble({
  msg, onCopy, onNav, onTheme, onSuggestion, onClearConfirm,
}: {
  msg: ChatMsg;
  onCopy: (id: string, text: string) => void;
  onNav: (p: Page) => void;
  onTheme: (id: string) => void;
  onSuggestion: (s: string) => void;
  onClearConfirm: (confirm: boolean) => void;
}) {
  const isAI = msg.role === "ai";
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: isAI ? "flex-start" : "flex-end", gap: 4 }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 6, maxWidth: "88%" }}>
        {isAI && <NexusIcon size={14} style={{ flexShrink: 0, marginBottom: 2 }} />}
        <div style={{
          background: isAI ? "rgba(255,255,255,0.04)" : "rgba(0,210,200,0.08)",
          border: isAI ? "1px solid rgba(100,80,200,0.18)" : "1px solid rgba(0,210,200,0.25)",
          borderRadius: isAI ? "2px 8px 8px 8px" : "8px 2px 8px 8px",
          padding: "8px 11px",
          fontFamily: "var(--font-body,'Rajdhani',sans-serif)",
          fontSize: 17.1, lineHeight: 1.55,
          color: isAI ? "rgba(210,225,255,0.88)" : "rgba(230,245,255,0.95)",
          wordBreak: "break-word",
          whiteSpace: isAI ? "normal" : "pre-line",
        }}>
          {isAI ? <Streamed id={msg.id} text={msg.text} /> : msg.text}
        </div>
      </div>

      {msg.navButton && (
        <button onClick={() => onNav(msg.navButton!.page)} style={{
          marginLeft: isAI ? 20 : 0,
          background: "rgba(0,210,200,0.07)",
          border: "1px solid var(--primary,#00d2c8)",
          borderRadius: 4, padding: "5px 12px",
          color: "var(--primary,#00d2c8)",
          fontFamily: "var(--font-display,'Orbitron',monospace)", fontSize: 14.3, fontWeight: 700,
          letterSpacing: "0.14em", cursor: "pointer", transition: "background 0.18s",
        }}>
          {msg.navButton.label}
        </button>
      )}

      {msg.themeButtons && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginLeft: 20, maxWidth: 300 }}>
          {(["aurora", "cyber", "void", "inferno", "neon", "crimson", "cosmic", "neoncity","wing","galactic","arrakis","grimdark","armor","gotham"] as const).map(t => (
            <button key={t} onClick={() => onTheme(t)} style={{
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(150,100,220,0.3)",
              borderRadius: 3, padding: "3px 8px",
              color: "rgba(200,215,255,0.75)",
              fontFamily: "var(--font-display,'Orbitron',monospace)", fontSize: 14.3,
              letterSpacing: "0.1em", cursor: "pointer",
            }}>
              {THEME_LABELS[t]}
            </button>
          ))}
        </div>
      )}

      {msg.clearConfirm && (
        <div style={{ display: "flex", gap: 8, marginLeft: 20 }}>
          <button onClick={() => onClearConfirm(false)} style={{
            background: "transparent", border: "1px solid rgba(140,160,220,0.3)", borderRadius: 4,
            padding: "4px 12px", color: "rgba(170,185,225,0.7)",
            fontFamily: "var(--font-display,'Orbitron',monospace)", fontSize: 14.3, letterSpacing: "0.1em", cursor: "pointer",
          }}>CANCEL</button>
          <button onClick={() => onClearConfirm(true)} style={{
            background: "rgba(220,50,70,0.1)", border: "1px solid rgba(220,50,70,0.5)", borderRadius: 4,
            padding: "4px 12px", color: "rgba(255,100,110,0.85)",
            fontFamily: "var(--font-display,'Orbitron',monospace)", fontSize: 14.3, letterSpacing: "0.1em", cursor: "pointer",
          }}>CLEAR</button>
        </div>
      )}

      {msg.suggestions && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginLeft: isAI ? 20 : 0, maxWidth: 340 }}>
          {msg.suggestions.map((s, i) => (
            <button key={i} onClick={() => onSuggestion(s)} style={{
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(80,100,180,0.28)",
              borderRadius: 12, padding: "4px 10px",
              color: "rgba(170,190,240,0.7)",
              fontFamily: "var(--font-mono,'Courier New',monospace)", fontSize: 14.3,
              cursor: "pointer", letterSpacing: "0.03em",
            }}>
              {s}
            </button>
          ))}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: isAI ? 20 : 0, marginTop: -1 }}>
        <span style={{ fontFamily: "var(--font-mono,'Courier New',monospace)", fontSize: 14.3, color: "rgba(100,120,170,0.38)", letterSpacing: "0.04em" }}>{msg.time}</span>
        {isAI && (
          <button onClick={() => onCopy(msg.id, msg.text)} aria-label="Copy response" style={{
            background: "none", border: "none", cursor: "pointer",
            color: msg.copied ? "rgba(80,200,130,0.8)" : "rgba(100,120,170,0.4)",
            fontSize: 14.3, padding: 0, transition: "color 0.2s",
            fontFamily: "var(--font-mono,'Courier New',monospace)", letterSpacing: "0.04em",
          }}>
            {msg.copied ? "COPIED" : "COPY"}
          </button>
        )}
      </div>
    </div>
  );
}

function HeaderBtn({ children, onClick, title, "aria-label": label }: {
  children: React.ReactNode; onClick: () => void; title: string; "aria-label": string;
}) {
  return (
    <button onClick={onClick} title={title} aria-label={label} style={{
      background: "none", border: "1px solid rgba(100,120,200,0.15)", borderRadius: 3,
      width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center",
      cursor: "pointer", color: "rgba(170,188,235,0.85)", fontSize: 16,
      transition: "background 0.15s, color 0.15s",
    }}>
      {children}
    </button>
  );
}

function OnlineDot() {
  return (
    <span style={{
      display: "inline-block", width: 7, height: 7, borderRadius: "50%",
      background: "rgba(80,210,100,0.85)",
      boxShadow: "0 0 6px rgba(80,210,100,0.6)",
      animation: "nexus-online-pulse 2.4s ease-in-out infinite",
      flexShrink: 0,
    }} />
  );
}

function NexusIcon({ size, style }: { size: number; style?: React.CSSProperties }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" style={style}>
      <circle cx="16" cy="16" r="14" stroke="var(--primary,#00d2c8)" strokeWidth="1.2" opacity="0.5" />
      <circle cx="16" cy="16" r="9" stroke="var(--primary,#00d2c8)" strokeWidth="1" opacity="0.35" />
      <circle cx="16" cy="16" r="4" fill="var(--primary,#00d2c8)" opacity="0.7" />
      <line x1="16" y1="2" x2="16" y2="7" stroke="var(--primary,#00d2c8)" strokeWidth="1.2" opacity="0.6" />
      <line x1="16" y1="25" x2="16" y2="30" stroke="var(--primary,#00d2c8)" strokeWidth="1.2" opacity="0.6" />
      <line x1="2" y1="16" x2="7" y2="16" stroke="var(--primary,#00d2c8)" strokeWidth="1.2" opacity="0.6" />
      <line x1="25" y1="16" x2="30" y2="16" stroke="var(--primary,#00d2c8)" strokeWidth="1.2" opacity="0.6" />
    </svg>
  );
}

function MicIcon({ listening }: { listening: boolean }) {
  const col = listening ? "rgba(80,210,100,0.95)" : "rgba(120,140,200,0.55)";
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="9" y="2" width="6" height="12" rx="3"
        stroke={col} strokeWidth="1.8"
        fill={listening ? "rgba(80,210,100,0.15)" : "none"} />
      <path d="M5 10c0 3.866 3.134 7 7 7s7-3.134 7-7"
        stroke={col} strokeWidth="1.8" strokeLinecap="round" />
      <line x1="12" y1="17" x2="12" y2="22" stroke={col} strokeWidth="1.8" strokeLinecap="round" />
      <line x1="9" y1="22" x2="15" y2="22" stroke={col} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function SpeakerIcon({ on }: { on: boolean }) {
  const col = on ? "var(--primary,#00d2c8)" : "rgba(120,140,200,0.55)";
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <polygon points="11,5 6,9 2,9 2,15 6,15 11,19"
        stroke={col} strokeWidth="1.8" strokeLinejoin="round"
        fill={on ? "rgba(0,210,200,0.15)" : "none"} />
      {on ? (
        <>
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" stroke={col} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" stroke={col} strokeWidth="1.8" strokeLinecap="round" />
        </>
      ) : (
        <line x1="22" y1="9" x2="16" y2="15" stroke={col} strokeWidth="1.8" strokeLinecap="round" />
      )}
    </svg>
  );
}

function SendIcon({ active }: { active: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M22 2L11 13" stroke={active ? "rgba(3,6,22,0.9)" : "rgba(100,120,180,0.4)"} strokeWidth="2" strokeLinecap="round" />
      <path d="M22 2L15 22L11 13L2 9L22 2Z" stroke={active ? "rgba(3,6,22,0.9)" : "rgba(100,120,180,0.4)"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
