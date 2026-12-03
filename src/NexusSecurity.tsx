import UnifiedThreatStatus from "./components/UnifiedThreatStatus";
import NetworkThreatMonitor from "./components/NetworkThreatMonitor";
import { useState, useEffect, useCallback, useRef } from "react";
import { createSecurityEvent as dbCreateSecurityEvent } from "./services/database";

// ══════════════════════════════════════════════════════
// SECURITY STORE — module-level, shared with NexusAI
// ══════════════════════════════════════════════════════

export type SecuritySeverity = "INFORMATIONAL" | "NOTICE" | "WARNING" | "HIGH";
export type SecurityEventStatus = "OBSERVED" | "BLOCKED" | "LIMITED" | "RESOLVED" | "INFORMATIONAL";
export type SecuritySource = "CLIENT-SIDE DETECTION" | "APPLICATION EVENT" | "SIMULATION" | "INFORMATIONAL";
export type StatusLevel = "NORMAL" | "NOTICE" | "WARNING" | "HIGH";

export interface SecurityEvent {
  id: string;
  time: string;
  event: string;
  severity: SecuritySeverity;
  status: SecurityEventStatus;
  source: SecuritySource;
}

let _events: SecurityEvent[] = [];
let _statusLevel: StatusLevel = "NORMAL";
const _listeners = new Set<() => void>();

function _notify() {
  _listeners.forEach(fn => fn());
}

function _computeStatus(events: SecurityEvent[]): StatusLevel {
  const real = events.filter(e => e.source !== "SIMULATION");
  if (real.some(e => e.severity === "HIGH")) return "HIGH";
  if (real.some(e => e.severity === "WARNING")) return "WARNING";
  if (real.some(e => e.severity === "NOTICE")) return "NOTICE";
  return "NORMAL";
}

export function addSecurityEvent(e: Omit<SecurityEvent, "id" | "time">): SecurityEvent {
  const event: SecurityEvent = {
    ...e,
    id: Math.random().toString(36).slice(2, 10),
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
  };
  _events = [event, ..._events].slice(0, 100);
  _statusLevel = _computeStatus(_events);
  _notify();

  const isSimulated = e.source === "SIMULATION";
  const sevMap: Record<string, import("./types/database").EventSeverity> = {
    INFORMATIONAL: "INFORMATIONAL", NOTICE: "LOW", WARNING: "MODERATE", HIGH: "HIGH",
  };

  // Persist to database when connected (fire-and-forget)
  dbCreateSecurityEvent({
    event_type:   event.event.slice(0, 120),
    severity:     sevMap[e.severity] ?? "LOW",
    source:       e.source,
    description:  event.event.slice(0, 500),
    action_taken: e.status,
    is_simulated: isSimulated,
  }).catch(() => { /* DB unavailable — in-memory store is still active */ });

  return event;
}

export function getSecurityEvents(): SecurityEvent[] {
  return [..._events];
}

export function getSecurityStatus(): StatusLevel {
  return _statusLevel;
}

export function clearSecurityEvents(): void {
  _events = [];
  _statusLevel = "NORMAL";
  _notify();
}

export function subscribeSecurityStore(fn: () => void): () => void {
  _listeners.add(fn);
  return () => _listeners.delete(fn);
}

export function resolveSimulationEvents(): void {
  _events = _events.filter(e => e.source !== "SIMULATION");
  _statusLevel = _computeStatus(_events);
  _notify();
}

// ── NEXUS AI open bridge ──────────────────────────────────────────────────────
const _nexusOpenListeners = new Set<() => void>();
export function requestNexusOpen(): void { _nexusOpenListeners.forEach(fn => fn()); }
export function subscribeNexusOpen(fn: () => void): () => void {
  _nexusOpenListeners.add(fn);
  return () => _nexusOpenListeners.delete(fn);
}

// ── NEXUS AI query bridge ─────────────────────────────────────────────────────
type NexusQueryFn = (q: string) => void;
const _nexusQueryListeners = new Set<NexusQueryFn>();

export function requestNexusQuery(query: string): void {
  _nexusQueryListeners.forEach(fn => fn(query));
}

export function subscribeNexusQuery(fn: NexusQueryFn): () => void {
  _nexusQueryListeners.add(fn);
  return () => _nexusQueryListeners.delete(fn);
}

// ══════════════════════════════════════════════════════
// RATE LIMITER
// ══════════════════════════════════════════════════════

const _rateBuckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxCount: number, windowMs: number): { allowed: boolean } {
  const now = Date.now();
  const bucket = (_rateBuckets.get(key) ?? []).filter(t => now - t < windowMs);
  if (bucket.length >= maxCount) {
    _rateBuckets.set(key, bucket);
    return { allowed: false };
  }
  bucket.push(now);
  _rateBuckets.set(key, bucket);
  return { allowed: true };
}

// ── Rate-limit a security action and log the event if blocked ─────────────────
export function guardAction(key: string, feature: string, maxCount: number, windowMs: number): boolean {
  const { allowed } = checkRateLimit(key, maxCount, windowMs);
  if (!allowed) {
    addSecurityEvent({
      event: `RATE_LIMIT_TRIGGERED — ${feature} (client-side throttle)`,
      severity: "NOTICE",
      status: "LIMITED",
      source: "CLIENT-SIDE DETECTION",
    });
  }
  return allowed;
}

// ══════════════════════════════════════════════════════
// INPUT VALIDATOR
// ══════════════════════════════════════════════════════

const UNSAFE_INPUT_RE = /<script[\s>]|<\/script|javascript\s*:|on\w+\s*=|<iframe|<object[\s>]|<embed[\s>]|eval\s*\(|document\.write\s*\(|window\.location\s*=|data:text\/html|vbscript\s*:/i;
const CONTROL_CHAR_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;

export function checkInput(text: string): { safe: boolean; reason?: string } {
  if (text.length > 2000) return { safe: false, reason: "Input exceeds maximum length." };
  if (CONTROL_CHAR_RE.test(text)) return { safe: false, reason: "Input contains control characters." };
  if (UNSAFE_INPUT_RE.test(text)) return { safe: false, reason: "Suspicious markup detected." };
  // Also test a decoded copy, so entity-encoded tricks such as "jav&#x09;ascript:" are caught.
  const decoded = text
    .replace(/&#x([0-9a-f]+);?/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);?/g, (_m, d: string) => String.fromCharCode(parseInt(d, 10)))
    .replace(/&(tab|newline|colon);/gi, (_m, n: string) => (n.toLowerCase() === "colon" ? ":" : ""))
    .replace(/[\t\n\r]/g, "");
  if (decoded !== text && UNSAFE_INPUT_RE.test(decoded)) return { safe: false, reason: "Encoded suspicious markup detected." };
  return { safe: true };
}

// ── Validate input and automatically log a security event on rejection ────────
export function validateAndLog(text: string, feature: string): { safe: boolean; reason?: string } {
  const result = checkInput(text);
  if (!result.safe) {
    addSecurityEvent({
      event: `INPUT_REJECTED — ${feature}: ${result.reason ?? "validation failed"} (input not stored)`,
      severity: "WARNING",
      status: "BLOCKED",
      source: "CLIENT-SIDE DETECTION",
    });
  }
  return result;
}

// ── Purpose-built validator for NEXUS AI chat messages ───────────────────────
//
// Designed to block actual injection attempts while allowing educational
// cybersecurity discussion (XSS, SQLi, malware, DDoS, pen testing, etc.).
// The patterns match structural attack payloads — executable tags, unsafe URL
// schemes — not the presence of security topic keywords in plain text.
//
const NEXUS_UNSAFE_URL_RE  = /(?:^|[\s"'(])(?:javascript|vbscript|data)\s*:/i;
const NEXUS_SCRIPT_TAG_RE  = /<\s*script[\s>/]|<\s*\/\s*script/i;
const NEXUS_EXEC_PATTERN_RE = /<\s*(?:iframe|object|embed|img|svg|link|meta|form|input|button|textarea|select)\s[^>]*(?:on\w+|src|href|action)\s*=\s*["']?\s*(?:javascript|vbscript|data)\s*:/i;
const NEXUS_INLINE_HANDLER_RE = /\bon\w{2,20}\s*=\s*["']?\s*(?:javascript|vbscript|eval|document\.|window\.location)/i;

export function validateNexusInput(message: string): { allowed: boolean; reason?: string } {
  // 1. Reject empty
  if (!message || message.trim().length === 0) {
    return { allowed: false, reason: "Message is empty." };
  }

  // 2. Reject oversized
  if (message.length > 2000) {
    addSecurityEvent({
      event: "NEXUS_INPUT_REJECTED — message exceeds 2000 character limit (content not stored)",
      severity: "NOTICE",
      status: "BLOCKED",
      source: "CLIENT-SIDE DETECTION",
    });
    return { allowed: false, reason: "Message exceeds the 2000-character limit." };
  }

  // 3. Control characters (non-printable, excluding normal whitespace)
  if (CONTROL_CHAR_RE.test(message)) {
    addSecurityEvent({
      event: "NEXUS_INPUT_REJECTED — control characters detected (content not stored)",
      severity: "WARNING",
      status: "BLOCKED",
      source: "CLIENT-SIDE DETECTION",
    });
    return { allowed: false, reason: "Input contains invalid characters." };
  }

  // 4. Unsafe URL schemes — javascript:, vbscript:, data: (executable)
  if (NEXUS_UNSAFE_URL_RE.test(message)) {
    addSecurityEvent({
      event: "NEXUS_INPUT_REJECTED — unsafe URL scheme detected (javascript/vbscript/data) (content not stored)",
      severity: "HIGH",
      status: "BLOCKED",
      source: "CLIENT-SIDE DETECTION",
    });
    return { allowed: false, reason: "Message contains an unsafe URL." };
  }

  // 5. Script tags — actual <script> or </script> elements
  if (NEXUS_SCRIPT_TAG_RE.test(message)) {
    addSecurityEvent({
      event: "NEXUS_INPUT_REJECTED — script tag injection attempt detected (content not stored)",
      severity: "HIGH",
      status: "BLOCKED",
      source: "CLIENT-SIDE DETECTION",
    });
    return { allowed: false, reason: "Message contains script markup that cannot be processed." };
  }

  // 6. Executable HTML attribute payloads (onerror=, onclick=javascript: etc.)
  if (NEXUS_EXEC_PATTERN_RE.test(message)) {
    addSecurityEvent({
      event: "NEXUS_INPUT_REJECTED — HTML attribute injection payload detected (content not stored)",
      severity: "HIGH",
      status: "BLOCKED",
      source: "CLIENT-SIDE DETECTION",
    });
    return { allowed: false, reason: "Message contains HTML markup that cannot be processed." };
  }

  // 7. Inline event handler payloads (onload=eval(...) etc.)
  if (NEXUS_INLINE_HANDLER_RE.test(message)) {
    addSecurityEvent({
      event: "NEXUS_INPUT_REJECTED — inline event handler payload detected (content not stored)",
      severity: "HIGH",
      status: "BLOCKED",
      source: "CLIENT-SIDE DETECTION",
    });
    return { allowed: false, reason: "Message contains an inline script handler that cannot be processed." };
  }

  return { allowed: true };
}

// ══════════════════════════════════════════════════════
// URL / NAVIGATION VALIDATOR
// ══════════════════════════════════════════════════════

const UNSAFE_SCHEME_RE = /^\s*(javascript|vbscript|data)\s*:/i;
const ALLOWED_INTERNAL_PAGES = new Set(["home", "about", "tech", "cyber", "network"]);

export function validateURL(url: string, feature: string): { safe: boolean } {
  if (UNSAFE_SCHEME_RE.test(url)) {
    addSecurityEvent({
      event: `UNSAFE_URL_BLOCKED — ${feature}: unsafe scheme in URL (url not stored)`,
      severity: "HIGH",
      status: "BLOCKED",
      source: "CLIENT-SIDE DETECTION",
    });
    return { safe: false };
  }
  return { safe: true };
}

export function validateInternalPage(page: string, feature: string): { safe: boolean } {
  if (!ALLOWED_INTERNAL_PAGES.has(page)) {
    addSecurityEvent({
      event: `INVALID_COMMAND — ${feature}: unrecognised navigation target`,
      severity: "NOTICE",
      status: "BLOCKED",
      source: "CLIENT-SIDE DETECTION",
    });
    return { safe: false };
  }
  return { safe: true };
}

// ══════════════════════════════════════════════════════
// LOCALSTAGE VALUE VALIDATORS
// ══════════════════════════════════════════════════════

const VALID_THEMES     = new Set(["aurora","cyber","void","inferno","neon","crimson","cosmic","neoncity","wing","galactic","arrakis","grimdark","armor","gotham"]);
const VALID_BG_STYLES  = new Set(["space","particles","flow","cyberpunk-city","hyperspace","milky-way"]);
const VALID_ANIM_SPEED = new Set(["slower","normal","faster"]);

export function safeLocalGet<T extends string>(
  key: string,
  valid: Set<string>,
  fallback: T,
): T {
  try {
    const val = localStorage.getItem(key);
    if (val === null) return fallback;
    if (valid.has(val)) return val as T;
    addSecurityEvent({
      event: `VALIDATION_FAILURE — localStorage key "${key}" contained unexpected value; default restored`,
      severity: "NOTICE",
      status: "BLOCKED",
      source: "CLIENT-SIDE DETECTION",
    });
    localStorage.removeItem(key);
    return fallback;
  } catch {
    return fallback;
  }
}

export { VALID_THEMES, VALID_BG_STYLES, VALID_ANIM_SPEED };

// ══════════════════════════════════════════════════════
// HOOK
// ══════════════════════════════════════════════════════

function useSecurityStore() {
  const [events, setEvents] = useState<SecurityEvent[]>(() => [..._events]);
  const [statusLevel, setStatusLevel] = useState<StatusLevel>(() => _statusLevel);

  useEffect(() => {
    const refresh = () => {
      setEvents([..._events]);
      setStatusLevel(_statusLevel);
    };
    const unsub = subscribeSecurityStore(refresh);
    return unsub;
  }, []);

  return { events, statusLevel };
}

// ══════════════════════════════════════════════════════
// ICONS
// ══════════════════════════════════════════════════════

function ShieldIcon({ size = 24, color = "currentColor" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M12 2L3 6.5V12C3 16.55 7.08 20.74 12 22C16.92 20.74 21 16.55 21 12V6.5L12 2Z"
        stroke={color} strokeWidth="1.5" fill={color} fillOpacity="0.12" />
      <path d="M9 12L11 14L15 10" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ══════════════════════════════════════════════════════
// STATUS CONFIG
// ══════════════════════════════════════════════════════

const STATUS_COLOR: Record<StatusLevel, string> = {
  NORMAL:  "var(--primary, #00d2c8)",
  NOTICE:  "#f5c518",
  WARNING: "#ff8c00",
  HIGH:    "#ff2040",
};

const SEVERITY_COLOR: Record<SecuritySeverity, string> = {
  INFORMATIONAL: "#888",
  NOTICE:  "#f5c518",
  WARNING: "#ff8c00",
  HIGH:    "#ff2040",
};

// ══════════════════════════════════════════════════════
// SECURITY CHECK
// ══════════════════════════════════════════════════════

type CheckResult = { name: string; label: string; pass: boolean; detail: string };

async function runSecurityChecks(): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  // NEXUS AI — if this code runs, module loaded
  results.push({ name: "NEXUS AI", label: "NEXUS AI ........", pass: true, detail: "Module operational" });
  // INPUT HANDLING — verify detection catches a test injection
  const t = checkInput("<script>alert(1)</script>");
  results.push({ name: "INPUT HANDLING", label: "INPUT HANDLING ...", pass: !t.safe, detail: !t.safe ? "Injection detection active" : "WARN: Detection not responding" });
  // NAVIGATION — state-based, always up if React running
  results.push({ name: "NAVIGATION", label: "NAVIGATION .......", pass: true, detail: "State navigation operational" });
  // THEME SYSTEM — check CSS custom property
  const pv = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim();
  results.push({ name: "THEME SYSTEM", label: "THEME SYSTEM .....", pass: !!pv, detail: pv ? "CSS variables active" : "WARN: Theme vars not detected" });
  // SECURITY MONITOR
  results.push({ name: "SECURITY MONITOR", label: "SECURITY MONITOR .", pass: true, detail: `Event log active — ${_events.length} record(s)` });
  return results;
}

// ══════════════════════════════════════════════════════
// SIMULATION EVENTS
// ══════════════════════════════════════════════════════

const SIMULATIONS: { label: string; event: string; severity: SecuritySeverity; status: SecurityEventStatus }[] = [
  { label: "Suspicious Input",    event: "Suspicious Input Blocked (Simulated)",    severity: "WARNING",       status: "BLOCKED"  },
  { label: "Repeated Requests",   event: "Repeated Requests Detected (Simulated)",  severity: "NOTICE",        status: "LIMITED"  },
  { label: "Failed Login",        event: "Failed Login Attempt (Simulated)",         severity: "NOTICE",        status: "OBSERVED" },
  { label: "Malicious Request",   event: "Malicious Request Blocked (Simulated)",    severity: "HIGH",          status: "BLOCKED"  },
  { label: "Abnormal Traffic",    event: "Abnormal Traffic Pattern (Simulated)",     severity: "WARNING",       status: "OBSERVED" },
];

type SimStage = "idle" | "detecting" | "analyzing" | "applied" | "normal";

// ══════════════════════════════════════════════════════
// SECURITY RECOMMENDATIONS
// ══════════════════════════════════════════════════════

const IMPLEMENTED_PROTECTIONS = [
  { name: "Input Sanitization",     detail: "Suspicious markup is detected and blocked." },
  { name: "Rate Limiting",          detail: "Excessive repeated requests are throttled." },
  { name: "Security Event Log",     detail: "Client-side events are tracked in session memory." },
  { name: "Client-Side Detection",  detail: "Application monitors its own error and input events." },
];

const BACKEND_REQUIRED = [
  { name: "HTTPS / TLS Encryption",        note: "Required at deployment — ensure valid certificate." },
  { name: "Server-Side Input Validation",  note: "All user input must be re-validated server-side." },
  { name: "Secure Authentication",         note: "Use hashed passwords, MFA, session tokens." },
  { name: "Server-Side Rate Limiting",     note: "Client-side limits alone are not sufficient." },
  { name: "Content Security Policy",       note: "CSP header prevents XSS and code injection." },
  { name: "Secure HTTP Headers",           note: "HSTS, X-Frame-Options, X-Content-Type-Options." },
  { name: "Backend Security Logging",      note: "Server logs capture events the browser cannot see." },
  { name: "Web Application Firewall",      note: "WAF filters malicious requests before reaching app." },
  { name: "Dependency Auditing",           note: "Regularly run npm audit and update packages." },
  { name: "Secret Management",             note: "No API keys or secrets in frontend code." },
  { name: "Access Control",               note: "Role-based access enforced server-side." },
  { name: "Centralized Monitoring",        note: "SIEM or APM tools for production alerting." },
];

// ══════════════════════════════════════════════════════
// EVENT ANALYSIS KNOWLEDGE BASE
// ══════════════════════════════════════════════════════

type EventFilter = "ALL" | "NOTICE" | "WARNING" | "HIGH" | "BLOCKED" | "SIMULATIONS";

interface EventAnalysis {
  whatHappened: string;
  whyItMatters: string;
  nexusAction: string;
  recommendedResponse: string;
  nexusQuery: string;
}

const EVENT_ANALYSIS: Record<string, EventAnalysis> = {
  "Repeated Requests Detected": {
    whatHappened: "Too many requests were sent to the application in a short period of time. The rate limiter detected that the request frequency exceeded the allowed threshold for this session.",
    whyItMatters: "Rapid repeated requests can degrade application performance and in some cases indicate automated or abusive behavior. Rate limiting helps protect the application from being overwhelmed by bursts of activity.",
    nexusAction: "LIMITED — NEXUS Security temporarily throttled the request. The visitor was shown a message explaining the limitation. Legitimate users are never permanently blocked.",
    recommendedResponse: "Wait a moment before sending another request. This typically resolves on its own after a short cooldown. For production applications, server-side rate limiting provides more robust and enforceable protection.",
    nexusQuery: "Why did NEXUS Security detect repeated requests, and why does rate limiting help protect application stability?",
  },
  "Suspicious Input Blocked": {
    whatHappened: "Input submitted to the application contained patterns that resemble HTML tags, JavaScript, or other executable markup. The input checker detected a potentially unsafe string before it could be processed.",
    whyItMatters: "If user-submitted content is rendered directly as HTML or executed as JavaScript, it can lead to Cross-Site Scripting (XSS) attacks — one of the most common web vulnerabilities. These can steal session data, redirect users, or inject malicious content into the page.",
    nexusAction: "BLOCKED — NEXUS Security rejected the input before it was processed. The visitor was shown a message asking them to use plain text instead. The suspicious content was never rendered or executed.",
    recommendedResponse: "Submit plain text questions without HTML tags, script tags, or special markup. If you were asking about a security topic that involves code examples, try describing it in plain language instead.",
    nexusQuery: "What does suspicious input mean in NEXUS Security, and why is blocking script injection important for website safety?",
  },
  "Failed Login Attempt": {
    whatHappened: "A simulated failed authentication event was demonstrated. In a real system, this would occur when a user submits incorrect credentials — a wrong username, password, or both — to an authentication system.",
    whyItMatters: "Multiple failed login attempts in a short window can indicate a brute-force or credential-stuffing attack, where automated tools systematically try many password combinations. Even a few failures may indicate unauthorized access attempts.",
    nexusAction: "OBSERVED — This event was logged for monitoring purposes. In a production system, repeated failures would typically trigger account lockout, CAPTCHA challenges, MFA prompts, or alerts to the security team.",
    recommendedResponse: "In a real system: enforce account lockout after several consecutive failures, require strong passwords, implement multi-factor authentication (MFA), and notify account holders of suspicious login activity. Monitor authentication logs regularly.",
    nexusQuery: "What is a failed login attempt in a security context, and how can repeated failures indicate a cyberattack?",
  },
  "Malicious Request Blocked": {
    whatHappened: "A simulated malicious request was demonstrated. In a real system, this would occur when a request containing attack patterns — such as SQL injection, path traversal, or command injection payloads — is detected by a firewall or application security layer.",
    whyItMatters: "Malicious requests attempt to exploit application vulnerabilities to gain unauthorized access, manipulate data, or execute arbitrary commands. Without server-side defenses, these attacks can compromise entire applications and databases.",
    nexusAction: "BLOCKED — In this simulation, the request was intercepted and not processed. In production, blocking at this level requires server-side enforcement — a Web Application Firewall (WAF), input validation, or parameterized queries.",
    recommendedResponse: "Deploy a Web Application Firewall (WAF) for production deployments. Validate and sanitize all input server-side regardless of client-side checks. Use parameterized queries to prevent SQL injection. Apply least-privilege principles across all systems.",
    nexusQuery: "What is a malicious request in cybersecurity, and what defenses protect against request-based attacks like SQL injection?",
  },
  "Abnormal Traffic Pattern": {
    whatHappened: "A simulated abnormal traffic event was demonstrated. In a real environment, this would indicate unusual activity in network or application traffic — such as unexpected connection spikes, high data volumes, or repeated access from unexpected sources.",
    whyItMatters: "Abnormal traffic patterns can signal a distributed denial-of-service (DDoS) attack, a compromised device, data exfiltration, or automated scanning activity. Early detection allows administrators to respond before significant damage occurs.",
    nexusAction: "OBSERVED — This simulated event was logged. In a production environment, network monitoring tools such as IDS/IPS and SIEM systems would analyze traffic patterns, generate alerts, and potentially block offending sources automatically.",
    recommendedResponse: "Deploy network monitoring and SIEM tools in production. Establish traffic baselines and alert on significant deviations. Use firewall rules and IDS/IPS systems to detect and respond to anomalies. Consider DDoS protection services for public-facing applications.",
    nexusQuery: "What does abnormal network traffic mean in cybersecurity, and what tools help detect and respond to it?",
  },
  "Application Security Check Completed": {
    whatHappened: "A manual security check was run against the application's own client-side configuration and state. The check verified that key systems — NEXUS AI, input handling, navigation, theme system, and security monitor — are operational.",
    whyItMatters: "Regular application health checks confirm that security controls are functioning correctly. Detecting a degraded or non-functional control early allows it to be addressed before it creates a protection gap.",
    nexusAction: "INFORMATIONAL — The check was logged as a record of the audit. Results are displayed in the Monitor tab. No blocking or limiting actions were taken.",
    recommendedResponse: "Run security checks periodically during development and testing. For production, implement automated health monitoring and alerting so that system degradation is detected without manual intervention.",
    nexusQuery: "What does the NEXUS Security application check verify, and why are regular security health checks important?",
  },
};

function getEventAnalysis(event: SecurityEvent): EventAnalysis {
  const baseName = event.event.replace(/\s*\(Simulated\)\s*$/i, "").trim();
  return (
    EVENT_ANALYSIS[baseName] ?? {
      whatHappened: "This security event was logged by NEXUS Security based on application activity detected during this session.",
      whyItMatters: "Security events are recorded to help monitor application health and detect unusual patterns over time.",
      nexusAction: `${event.status} — The event was handled according to its classification and logged for review.`,
      recommendedResponse: "Review the event details. If this event was unexpected or appears in combination with others, consider investigating further using NEXUS AI.",
      nexusQuery: `Explain the NEXUS Security event "${event.event}" and what it means for website security.`,
    }
  );
}

function filterEvents(events: SecurityEvent[], filter: EventFilter): SecurityEvent[] {
  switch (filter) {
    case "NOTICE":      return events.filter(e => e.severity === "NOTICE");
    case "WARNING":     return events.filter(e => e.severity === "WARNING");
    case "HIGH":        return events.filter(e => e.severity === "HIGH");
    case "BLOCKED":     return events.filter(e => e.status === "BLOCKED");
    case "SIMULATIONS": return events.filter(e => e.source === "SIMULATION");
    default:            return events;
  }
}

// ══════════════════════════════════════════════════════
// COMPONENT
// ══════════════════════════════════════════════════════

interface NexusSecurityProps {
  activeTheme: string;
}

type Tab = "monitor" | "events" | "simulate" | "guide";

export default function NexusSecurity({ activeTheme: _activeTheme }: NexusSecurityProps) {
  const { events, statusLevel } = useSecurityStore();
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [tab, setTab] = useState<Tab>("monitor");
  const [showTooltip, setShowTooltip] = useState(false);
  const [checkRunning, setCheckRunning] = useState(false);
  const [checkResults, setCheckResults] = useState<CheckResult[] | null>(null);
  const [simStage, setSimStage] = useState<SimStage>("idle");
  const [simLabel, setSimLabel] = useState("");
  const simTimeoutRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Escape to close
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape" && open) setOpen(false); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open]);

  const statusColor = STATUS_COLOR[statusLevel];

  const handleRunCheck = useCallback(async () => {
    if (checkRunning) return;
    setCheckRunning(true);
    setCheckResults(null);
    const results = await runSecurityChecks();
    setCheckResults(results);
    setCheckRunning(false);
    addSecurityEvent({
      event: "Application Security Check Completed",
      severity: "INFORMATIONAL",
      status: "INFORMATIONAL",
      source: "APPLICATION EVENT",
    });
  }, [checkRunning]);

  const handleSimulate = useCallback((sim: typeof SIMULATIONS[number]) => {
    if (simStage !== "idle") return;
    simTimeoutRef.current.forEach(clearTimeout);
    simTimeoutRef.current = [];
    setSimLabel(sim.label);
    setSimStage("detecting");
    simTimeoutRef.current.push(setTimeout(() => setSimStage("analyzing"), 900));
    simTimeoutRef.current.push(setTimeout(() => {
      setSimStage("applied");
      addSecurityEvent({ event: sim.event, severity: sim.severity, status: sim.status, source: "SIMULATION" });
    }, 1800));
    simTimeoutRef.current.push(setTimeout(() => setSimStage("normal"), 2800));
    simTimeoutRef.current.push(setTimeout(() => setSimStage("idle"), 3600));
  }, [simStage]);

  useEffect(() => () => simTimeoutRef.current.forEach(clearTimeout), []);

  const realEventCount = events.filter(e => e.source !== "SIMULATION").length;
  const simEventCount  = events.filter(e => e.source === "SIMULATION").length;

  // ── Panel style ──────────────────────────────────────────────────────────────

  const panelStyle: React.CSSProperties = {
    position: "fixed",
    bottom: 92,
    left: 24,
    width: "min(440px, calc(100vw - 32px))",
    height: "min(600px, calc(100vh - 120px))",
    background: "rgba(2, 5, 18, 0.97)",
    backdropFilter: "blur(32px)",
    WebkitBackdropFilter: "blur(32px)",
    border: `1px solid ${statusColor}44`,
    borderRadius: 8,
    display: "flex",
    flexDirection: "column",
    boxShadow: `0 0 0 1px rgba(0,0,0,0.6), 0 24px 80px rgba(0,0,0,0.9), 0 0 40px ${statusColor}14`,
    zIndex: 499,
    overflow: "hidden",
    animation: "nexus-sec-panel-in 0.22s cubic-bezier(0.22,1,0.36,1) both",
  };

  const monoFont = "var(--font-mono,'Courier New',monospace)";
  const displayFont = "var(--font-display,'Orbitron',monospace)";

  // ── FAB ──────────────────────────────────────────────────────────────────────

  if (!open || minimized) {
    return (
      <div style={{ position: "fixed", bottom: 24, left: 24, zIndex: 499 }}>
        {showTooltip && !minimized && (
          <div style={{
            position: "absolute", bottom: 66, left: 0, whiteSpace: "nowrap",
            background: "rgba(2,5,18,0.96)", border: `1px solid ${statusColor}55`,
            borderRadius: 4, padding: "5px 10px",
            fontFamily: monoFont, fontSize: 11,
            color: statusColor, letterSpacing: "0.08em",
            pointerEvents: "none",
          }}>
            NEXUS SECURITY
          </div>
        )}
        {minimized ? (
          <button
            onClick={() => setMinimized(false)}
            style={{
              display: "flex", alignItems: "center", gap: 10,
              background: "rgba(2,5,18,0.96)", border: `1px solid ${statusColor}44`,
              borderRadius: 28, padding: "10px 16px 10px 12px", cursor: "pointer",
              boxShadow: `0 4px 24px rgba(0,0,0,0.7), 0 0 16px ${statusColor}18`,
            }}
          >
            <ShieldIcon size={20} color={statusColor} />
            <span style={{ fontFamily: displayFont, fontSize: 12, fontWeight: 700, color: statusColor, letterSpacing: "0.15em" }}>NEXUS SECURITY</span>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: statusColor, display: "inline-block", animation: "nexus-online-pulse 2s ease-in-out infinite" }} />
          </button>
        ) : (
          <button
            onClick={() => setOpen(true)}
            onMouseEnter={() => setShowTooltip(true)}
            onMouseLeave={() => setShowTooltip(false)}
            aria-label="Open NEXUS Security"
            className="nexus-sec-fab"
            style={{
              width: 56, height: 56, borderRadius: "50%",
              background: "rgba(2,5,18,0.92)",
              border: `1px solid ${statusColor}`,
              cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
              position: "relative",
              boxShadow: `0 0 0 1px rgba(0,0,0,0.6), 0 0 22px ${statusColor}30`,
            }}
          >
            {/* Spinning scan ring */}
            <span className="nexus-sec-scan-ring" style={{
              position: "absolute", inset: -4,
              borderRadius: "50%",
              border: `2px solid transparent`,
              borderTopColor: statusColor,
              borderRightColor: `${statusColor}60`,
            }} />
            <ShieldIcon size={26} color={statusColor} />
          </button>
        )}
      </div>
    );
  }

  // ── Open panel ───────────────────────────────────────────────────────────────

  return (
    <div style={{ position: "fixed", bottom: 24, left: 24, zIndex: 499 }}>
      <div style={panelStyle}>
        {/* Header */}
        <div style={{
          padding: "10px 14px 8px",
          borderBottom: `1px solid ${statusColor}28`,
          display: "flex", alignItems: "center", justifyContent: "space-between",
          flexShrink: 0,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {/* Animated shield */}
            <div style={{ position: "relative", width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span className="nexus-sec-scan-ring" style={{
                position: "absolute", inset: -3,
                borderRadius: "50%",
                border: "1.5px solid transparent",
                borderTopColor: statusColor,
                borderRightColor: `${statusColor}50`,
              }} />
              <ShieldIcon size={22} color={statusColor} />
            </div>
            <div>
              <div style={{ fontFamily: displayFont, fontSize: 12, fontWeight: 700, color: statusColor, letterSpacing: "0.14em" }}>
                NEXUS SECURITY
              </div>
              <div style={{ fontFamily: monoFont, fontSize: 9, color: `${statusColor}99`, letterSpacing: "0.10em" }}>
                WEBSITE SECURITY MONITOR
              </div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{
              fontFamily: monoFont, fontSize: 9, fontWeight: 700,
              color: statusColor, letterSpacing: "0.12em",
              padding: "2px 7px", borderRadius: 3,
              border: `1px solid ${statusColor}55`,
              background: `${statusColor}12`,
            }}>
              ● {statusLevel === "NORMAL" ? "PROTECTION ACTIVE" : statusLevel}
            </span>
            <button onClick={() => setMinimized(true)} title="Minimize" style={{ background: "none", border: "none", cursor: "pointer", color: "#555", fontSize: 14, padding: "2px 4px", lineHeight: 1 }}>─</button>
            <button onClick={() => setOpen(false)} title="Close" style={{ background: "none", border: "none", cursor: "pointer", color: "#555", fontSize: 16, padding: "2px 4px", lineHeight: 1 }}>×</button>
          </div>
        </div>

        {/* Tab bar */}
        <div style={{
          display: "flex", borderBottom: `1px solid rgba(255,255,255,0.06)`,
          flexShrink: 0,
        }}>
          {(["monitor", "events", "simulate", "guide"] as Tab[]).map(t => (
            <button
              key={t}
              onClick={() => setTab(t)}
              style={{
                flex: 1, padding: "8px 4px", background: "none", border: "none",
                borderBottom: tab === t ? `2px solid ${statusColor}` : "2px solid transparent",
                cursor: "pointer",
                fontFamily: monoFont, fontSize: 9, letterSpacing: "0.10em",
                color: tab === t ? statusColor : "#556",
                fontWeight: tab === t ? 700 : 400,
                transition: "color 0.15s",
              }}
            >
              {t === "monitor" ? "MONITOR" : t === "events" ? `EVENTS${events.length > 0 ? ` (${events.length})` : ""}` : t === "simulate" ? "SIMULATE" : "GUIDE"}
            </button>
          ))}
        </div>

        {/* Content */}
        <div style={{ flex: 1, overflowY: "auto", overflowX: "hidden", scrollbarWidth: "thin", scrollbarColor: `${statusColor}30 transparent` }}>
          {tab === "monitor" && <MonitorTab statusLevel={statusLevel} statusColor={statusColor} events={events} realCount={realEventCount} checkRunning={checkRunning} checkResults={checkResults} onRunCheck={handleRunCheck} monoFont={monoFont} displayFont={displayFont} />}
          {tab === "events"  && <EventsTab  events={events} statusColor={statusColor} monoFont={monoFont} displayFont={displayFont} />}
          {tab === "simulate"&& <SimulateTab sims={SIMULATIONS} simStage={simStage} simLabel={simLabel} statusColor={statusColor} monoFont={monoFont} displayFont={displayFont} realCount={realEventCount} simCount={simEventCount} onSimulate={handleSimulate} />}
          {tab === "guide"   && <GuideTab statusColor={statusColor} monoFont={monoFont} displayFont={displayFont} />}
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════
// MONITOR TAB
// ══════════════════════════════════════════════════════

function MonitorTab({ statusLevel, statusColor, events, realCount, checkRunning, checkResults, onRunCheck, monoFont, displayFont }: {
  statusLevel: StatusLevel; statusColor: string; events: SecurityEvent[]; realCount: number;
  checkRunning: boolean; checkResults: CheckResult[] | null; onRunCheck: () => void;
  monoFont: string; displayFont: string;
}) {
  const appHealth = [
    { label: "NEXUS AI",         state: "ONLINE" as const },
    { label: "NAVIGATION",       state: "ONLINE" as const },
    { label: "THEME SYSTEM",     state: "ONLINE" as const },
    { label: "SECURITY MONITOR", state: "ACTIVE" as const },
  ];

  const protModules = [
    { label: "Input Monitoring",   state: "ACTIVE" as const },
    { label: "Rate Limiting",      state: "ACTIVE" as const },
    { label: "Event Logging",      state: "ACTIVE" as const },
    { label: "Detection Engine",   state: "ACTIVE" as const },
    { label: "Server-Side",        state: "BACKEND" as const },
    { label: "WAF / Firewall",     state: "BACKEND" as const },
  ];

  const stateColor = (s: "ONLINE" | "ACTIVE" | "BACKEND") => s === "BACKEND" ? "#556" : "var(--primary,#00d2c8)";

  return (
    <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Status ring */}
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <div style={{
          width: 72, height: 72, borderRadius: "50%", flexShrink: 0,
          border: `2px solid ${statusColor}44`,
          boxShadow: `0 0 0 4px ${statusColor}18, 0 0 22px ${statusColor}28`,
          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
          background: `radial-gradient(circle, ${statusColor}0a 0%, transparent 70%)`,
          position: "relative",
        }}>
          <span className="nexus-sec-scan-ring" style={{
            position: "absolute", inset: -5, borderRadius: "50%",
            border: "1.5px solid transparent",
            borderTopColor: statusColor, borderRightColor: `${statusColor}40`,
          }} />
          <ShieldIcon size={30} color={statusColor} />
        </div>
        <div>
          <div style={{ fontFamily: monoFont, fontSize: 9, color: "#556", letterSpacing: "0.10em", marginBottom: 2 }}>SECURITY STATUS</div>
          <div style={{ fontFamily: displayFont, fontSize: 18, fontWeight: 700, color: statusColor, letterSpacing: "0.12em" }}>
            {statusLevel}
          </div>
          <div style={{ fontFamily: monoFont, fontSize: 9, color: `${statusColor}88`, letterSpacing: "0.08em", marginTop: 2 }}>
            {realCount === 0 ? "No events recorded" : `${realCount} real event${realCount > 1 ? "s" : ""} logged`}
          </div>
        </div>
      </div>

      {/* Scanning line animation */}
      <div style={{ position: "relative", height: 2, background: "#0a0f22", overflow: "hidden", borderRadius: 1 }}>
        <div className="nexus-sec-scanline" style={{ position: "absolute", inset: 0, background: `linear-gradient(90deg, transparent, ${statusColor}80, transparent)` }} />
      </div>
      
      {/* Unified assessment shared with Network Operations */}
      <UnifiedThreatStatus />

      {/* Detailed network event monitor */}
      <NetworkThreatMonitor />
      
      {/* App Health */}
      <Section label="APP HEALTH" monoFont={monoFont}>
        {appHealth.map(item => (
          <StatusRow key={item.label} label={item.label} value={item.state} valueColor={stateColor(item.state)} monoFont={monoFont} />
        ))}
      </Section>

      {/* Protection Modules */}
      <Section label="PROTECTION MODULES" monoFont={monoFont}>
        {protModules.map(item => (
          <StatusRow key={item.label} label={item.label}
            value={item.state === "BACKEND" ? "BACKEND REQUIRED" : item.state}
            valueColor={stateColor(item.state)} monoFont={monoFont} />
        ))}
      </Section>

      {/* Session info */}
      <Section label="SESSION INFO" monoFont={monoFont}>
        <StatusRow label="Session" value="ACTIVE" valueColor="var(--primary,#00d2c8)" monoFont={monoFont} />
        <StatusRow label="Real Events Logged" value={String(realCount)} valueColor={realCount > 0 ? "#f5c518" : "#556"} monoFont={monoFont} />
        <StatusRow label="Simulation Events" value={String(events.filter(e => e.source === "SIMULATION").length)} valueColor="#556" monoFont={monoFont} />
        <StatusRow label="Input Monitoring" value="ENABLED" valueColor="var(--primary,#00d2c8)" monoFont={monoFont} />
        <StatusRow label="Rate Limiting" value="ENABLED" valueColor="var(--primary,#00d2c8)" monoFont={monoFont} />
      </Section>

      {/* Run Security Check */}
      <div>
        <button
          onClick={onRunCheck}
          disabled={checkRunning}
          style={{
            width: "100%", padding: "9px 0", background: "none",
            border: `1px solid ${statusColor}55`, borderRadius: 4, cursor: checkRunning ? "default" : "pointer",
            fontFamily: monoFont, fontSize: 10, letterSpacing: "0.12em", fontWeight: 700,
            color: checkRunning ? "#556" : statusColor,
            transition: "all 0.15s",
          }}
        >
          {checkRunning ? "◌  RUNNING CHECK..." : "▶  RUN SECURITY CHECK"}
        </button>
        {checkResults && (
          <div style={{ marginTop: 10, background: "rgba(0,0,0,0.4)", borderRadius: 4, padding: "10px 12px", border: "1px solid rgba(255,255,255,0.06)" }}>
            <div style={{ fontFamily: monoFont, fontSize: 9, color: "var(--primary,#00d2c8)", letterSpacing: "0.12em", marginBottom: 8 }}>
              APPLICATION CHECK COMPLETE
            </div>
            {checkResults.map(r => (
              <div key={r.name} style={{ fontFamily: monoFont, fontSize: 9, color: r.pass ? "var(--primary,#00d2c8)" : "#ff8c00", marginBottom: 3 }}>
                {r.label} {r.pass ? "PASS" : "WARN"}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════
// EVENTS TAB
// ══════════════════════════════════════════════════════

const FILTER_OPTIONS: { value: EventFilter; label: string }[] = [
  { value: "ALL",         label: "ALL" },
  { value: "NOTICE",      label: "NOTICE" },
  { value: "WARNING",     label: "WARNING" },
  { value: "HIGH",        label: "HIGH" },
  { value: "BLOCKED",     label: "BLOCKED" },
  { value: "SIMULATIONS", label: "SIMS" },
];

function EventsTab({ events, statusColor, monoFont, displayFont }: {
  events: SecurityEvent[]; statusColor: string; monoFont: string; displayFont: string;
}) {
  const [selectedEvent, setSelectedEvent] = useState<SecurityEvent | null>(null);
  const [filter, setFilter] = useState<EventFilter>("ALL");

  if (selectedEvent) {
    return (
      <EventDetailPanel
        event={selectedEvent}
        onBack={() => setSelectedEvent(null)}
        monoFont={monoFont}
        displayFont={displayFont}
        statusColor={statusColor}
      />
    );
  }

  const filtered = filterEvents(events, filter);
  const totalCount    = events.length;
  const warningCount  = events.filter(e => e.severity === "WARNING" || e.severity === "HIGH").length;
  const blockedCount  = events.filter(e => e.status === "BLOCKED").length;
  const simCount      = events.filter(e => e.source === "SIMULATION").length;

  return (
    <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Header row */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontFamily: monoFont, fontSize: 9, color: statusColor, letterSpacing: "0.12em", fontWeight: 700 }}>
          SECURITY EVENT LOG
        </div>
        {events.length > 0 && (
          <button
            onClick={clearSecurityEvents}
            style={{
              background: "none", border: "1px solid #334", borderRadius: 3,
              cursor: "pointer", fontFamily: monoFont, fontSize: 8, color: "#556",
              padding: "2px 7px", letterSpacing: "0.08em",
            }}
          >
            CLEAR LOG
          </button>
        )}
      </div>

      {/* Count summary */}
      {events.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 6 }}>
          {[
            { label: "TOTAL",   value: totalCount,   color: statusColor },
            { label: "WARNINGS",value: warningCount, color: warningCount > 0 ? "#ff8c00" : "#334" },
            { label: "BLOCKED", value: blockedCount, color: blockedCount > 0 ? "#ff2040" : "#334" },
            { label: "SIMS",    value: simCount,     color: simCount > 0 ? "#f5c518" : "#334" },
          ].map(s => (
            <div key={s.label} style={{
              background: "rgba(0,0,0,0.35)", borderRadius: 4, padding: "6px 8px",
              border: `1px solid ${s.value > 0 ? s.color + "30" : "#1a2030"}`, textAlign: "center",
            }}>
              <div style={{ fontFamily: displayFont, fontSize: 14, fontWeight: 700, color: s.color }}>{s.value}</div>
              <div style={{ fontFamily: monoFont, fontSize: 7, color: "#445", letterSpacing: "0.08em", marginTop: 1 }}>{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* Filter bar */}
      {events.length > 0 && (
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {FILTER_OPTIONS.map(opt => {
            const active = filter === opt.value;
            return (
              <button
                key={opt.value}
                onClick={() => setFilter(opt.value)}
                style={{
                  padding: "3px 8px", borderRadius: 3, cursor: "pointer",
                  border: `1px solid ${active ? statusColor + "88" : "#223"}`,
                  background: active ? `${statusColor}18` : "none",
                  fontFamily: monoFont, fontSize: 8, letterSpacing: "0.08em",
                  color: active ? statusColor : "#556",
                  transition: "all 0.12s",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Event list */}
      {filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "28px 0", fontFamily: monoFont, fontSize: 10, color: "#334", letterSpacing: "0.08em" }}>
          <ShieldIcon size={28} color="#223" />
          <div style={{ marginTop: 10 }}>
            {events.length === 0 ? "No security events recorded." : `No events match the "${filter}" filter.`}
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {filtered.map(ev => (
            <EventRow key={ev.id} event={ev} monoFont={monoFont} onClick={() => setSelectedEvent(ev)} />
          ))}
        </div>
      )}

      {events.length > 0 && (
        <div style={{ fontFamily: monoFont, fontSize: 7, color: "#334", letterSpacing: "0.06em", textAlign: "center", paddingBottom: 4 }}>
          Click any event to view analysis. SIMULATION events do not affect real security status.
        </div>
      )}
    </div>
  );
}

function EventRow({ event, monoFont, onClick }: { event: SecurityEvent; monoFont: string; onClick: () => void }) {
  const sevColor = SEVERITY_COLOR[event.severity];
  const isSimulation = event.source === "SIMULATION";
  const [hovered, setHovered] = useState(false);

  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        all: "unset", display: "block", width: "100%", cursor: "pointer",
        borderLeft: `2px solid ${hovered ? sevColor : sevColor + "88"}`,
        paddingLeft: 10, paddingTop: 7, paddingBottom: 7, paddingRight: 8,
        background: hovered ? `${sevColor}14` : `${sevColor}06`,
        borderRadius: "0 4px 4px 0",
        opacity: isSimulation ? 0.82 : 1,
        transition: "background 0.12s, border-color 0.12s",
        boxSizing: "border-box",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
        <span style={{ fontFamily: monoFont, fontSize: 8, color: "#556" }}>{event.time}</span>
        <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
          {isSimulation && (
            <span style={{ fontFamily: monoFont, fontSize: 7, color: "#f5c518", background: "#f5c51820", borderRadius: 2, padding: "1px 4px", letterSpacing: "0.08em" }}>
              SIMULATION
            </span>
          )}
          <span style={{ fontFamily: monoFont, fontSize: 7, color: sevColor, background: `${sevColor}20`, borderRadius: 2, padding: "1px 4px", letterSpacing: "0.08em" }}>
            {event.severity}
          </span>
          <span style={{ fontFamily: monoFont, fontSize: 7, color: "#778", background: "rgba(255,255,255,0.05)", borderRadius: 2, padding: "1px 4px", letterSpacing: "0.06em" }}>
            {event.status}
          </span>
          <span style={{ fontFamily: monoFont, fontSize: 8, color: hovered ? sevColor : "#334", marginLeft: 2 }}>›</span>
        </div>
      </div>
      <div style={{ fontFamily: monoFont, fontSize: 9, color: hovered ? "#ccd" : "#aab", letterSpacing: "0.04em", marginBottom: 2 }}>
        {event.event}
      </div>
      <div style={{ fontFamily: monoFont, fontSize: 7, color: "#445", letterSpacing: "0.06em" }}>
        {event.source}
      </div>
    </button>
  );
}

// ══════════════════════════════════════════════════════
// EVENT DETAIL PANEL
// ══════════════════════════════════════════════════════

function EventDetailPanel({ event, onBack, monoFont, displayFont, statusColor }: {
  event: SecurityEvent; onBack: () => void;
  monoFont: string; displayFont: string; statusColor: string;
}) {
  const sevColor = SEVERITY_COLOR[event.severity];
  const isSimulation = event.source === "SIMULATION";
  const analysis = getEventAnalysis(event);

  const handleAskNexus = () => {
    requestNexusQuery(analysis.nexusQuery);
  };

  const realityColor = isSimulation ? "#f5c518" : "var(--primary,#00d2c8)";
  const realityLabel = isSimulation ? "SIMULATION" : event.source === "INFORMATIONAL" ? "INFORMATIONAL EVENT" : "REAL CLIENT-SIDE EVENT";

  return (
    <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Back button + title */}
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <button
          onClick={onBack}
          style={{
            background: "none", border: "1px solid #223", borderRadius: 3,
            cursor: "pointer", fontFamily: monoFont, fontSize: 9, color: "#668",
            padding: "3px 8px", letterSpacing: "0.08em", flexShrink: 0,
          }}
        >
          ← BACK
        </button>
        <div style={{ fontFamily: monoFont, fontSize: 8, color: statusColor, letterSpacing: "0.12em", fontWeight: 700 }}>
          EVENT DETAILS
        </div>
      </div>

      {/* Event header card */}
      <div style={{
        borderLeft: `3px solid ${sevColor}`,
        paddingLeft: 12, paddingTop: 10, paddingBottom: 10, paddingRight: 10,
        background: `${sevColor}0a`, borderRadius: "0 6px 6px 0",
      }}>
        <div style={{ fontFamily: monoFont, fontSize: 10, color: "#ccd", letterSpacing: "0.04em", fontWeight: 700, marginBottom: 6 }}>
          {event.event}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
          <span style={{ fontFamily: monoFont, fontSize: 7, color: "#668" }}>{event.time}</span>
          <span style={{ fontFamily: monoFont, fontSize: 7, color: sevColor, background: `${sevColor}20`, borderRadius: 2, padding: "1px 5px", letterSpacing: "0.08em" }}>
            {event.severity}
          </span>
          <span style={{ fontFamily: monoFont, fontSize: 7, color: "#778", background: "rgba(255,255,255,0.06)", borderRadius: 2, padding: "1px 5px", letterSpacing: "0.06em" }}>
            {event.status}
          </span>
          <span style={{ fontFamily: monoFont, fontSize: 7, color: "#556", borderRadius: 2, padding: "1px 5px", letterSpacing: "0.06em" }}>
            {event.source}
          </span>
        </div>
        {/* Real / Simulation badge */}
        <div style={{
          display: "inline-flex", alignItems: "center", gap: 5,
          background: `${realityColor}18`, border: `1px solid ${realityColor}44`,
          borderRadius: 3, padding: "3px 8px",
        }}>
          <span style={{ width: 5, height: 5, borderRadius: "50%", background: realityColor, flexShrink: 0 }} />
          <span style={{ fontFamily: monoFont, fontSize: 7, color: realityColor, letterSpacing: "0.10em", fontWeight: 700 }}>
            {realityLabel}
          </span>
        </div>
      </div>

      {/* Analysis sections */}
      <AnalysisSection label="WHAT HAPPENED" monoFont={monoFont} color={sevColor}>
        {analysis.whatHappened}
      </AnalysisSection>

      <AnalysisSection label="WHY IT MATTERS" monoFont={monoFont} color="#f5c518">
        {analysis.whyItMatters}
      </AnalysisSection>

      <AnalysisSection label="NEXUS ACTION" monoFont={monoFont} color="var(--primary,#00d2c8)">
        {analysis.nexusAction}
      </AnalysisSection>

      <AnalysisSection label="RECOMMENDED RESPONSE" monoFont={monoFont} color="#889">
        {analysis.recommendedResponse}
      </AnalysisSection>

      {/* Ask NEXUS button */}
      <button
        onClick={handleAskNexus}
        style={{
          padding: "10px 0", background: "none",
          border: `1px solid ${statusColor}66`, borderRadius: 5,
          cursor: "pointer", fontFamily: monoFont, fontSize: 10,
          fontWeight: 700, letterSpacing: "0.10em", color: statusColor,
          transition: "background 0.15s",
        }}
        onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = `${statusColor}14`; }}
        onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "none"; }}
      >
        ◈  ASK NEXUS ABOUT THIS EVENT
      </button>

      <div style={{ fontFamily: monoFont, fontSize: 7, color: "#334", letterSpacing: "0.06em", textAlign: "center", paddingBottom: 4 }}>
        Opens NEXUS AI with a pre-filled question about this event.
      </div>
    </div>
  );
}

function AnalysisSection({ label, monoFont, color, children }: {
  label: string; monoFont: string; color: string; children: string;
}) {
  return (
    <div>
      <div style={{
        fontFamily: monoFont, fontSize: 8, fontWeight: 700,
        color: color, letterSpacing: "0.12em", marginBottom: 5,
        paddingBottom: 3, borderBottom: `1px solid ${color}22`,
      }}>
        {label}
      </div>
      <div style={{ fontFamily: monoFont, fontSize: 9, color: "#889", lineHeight: 1.65, letterSpacing: "0.02em" }}>
        {children}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════
// SIMULATE TAB
// ══════════════════════════════════════════════════════

function SimulateTab({ sims, simStage, simLabel, statusColor, monoFont, displayFont, realCount, simCount, onSimulate }: {
  sims: typeof SIMULATIONS; simStage: SimStage; simLabel: string; statusColor: string;
  monoFont: string; displayFont: string; realCount: number; simCount: number;
  onSimulate: (sim: typeof SIMULATIONS[number]) => void;
}) {
  const stageLabel: Record<SimStage, string> = {
    idle: "", detecting: "THREAT DETECTED", analyzing: "ANALYZING", applied: "ACTION APPLIED", normal: "STATUS NORMAL",
  };
  const stageColor: Record<SimStage, string> = {
    idle: "#00d2c8", detecting: "#ff2040", analyzing: "#ff8c00", applied: "#f5c518", normal: "#00d2c8",
  };

  return (
    <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Big SIMULATION banner */}
      <div style={{
        border: "1px solid #f5c51840", background: "#f5c51810", borderRadius: 4,
        padding: "8px 12px", textAlign: "center",
      }}>
        <div style={{ fontFamily: displayFont, fontSize: 11, fontWeight: 700, color: "#f5c518", letterSpacing: "0.18em" }}>
          ⚠ SECURITY SIMULATION MODE
        </div>
        <div style={{ fontFamily: monoFont, fontSize: 8, color: "#f5c51888", letterSpacing: "0.08em", marginTop: 3 }}>
          All events in this section are clearly labeled SIMULATION.
          They do not affect real security status.
        </div>
      </div>

      {/* Animation stage */}
      {simStage !== "idle" && (
        <div style={{
          border: `1px solid ${stageColor[simStage]}55`,
          background: `${stageColor[simStage]}10`,
          borderRadius: 4, padding: "12px 16px", textAlign: "center",
        }}>
          <div style={{ fontFamily: displayFont, fontSize: 13, fontWeight: 700, color: stageColor[simStage], letterSpacing: "0.14em" }}>
            {stageLabel[simStage]}
          </div>
          {simLabel && (
            <div style={{ fontFamily: monoFont, fontSize: 9, color: "#778", marginTop: 4, letterSpacing: "0.06em" }}>
              Scenario: {simLabel}
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "center", gap: 6, marginTop: 8 }}>
            {(["detecting","analyzing","applied","normal"] as SimStage[]).map(s => (
              <div key={s} style={{
                width: 6, height: 6, borderRadius: "50%",
                background: s === simStage ? stageColor[simStage] : "#223",
              }} />
            ))}
          </div>
        </div>
      )}

      {/* Simulation buttons */}
      <div>
        <div style={{ fontFamily: monoFont, fontSize: 9, color: "#556", letterSpacing: "0.10em", marginBottom: 8 }}>
          SELECT A SIMULATION SCENARIO:
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {sims.map(sim => (
            <button
              key={sim.label}
              onClick={() => onSimulate(sim)}
              disabled={simStage !== "idle"}
              style={{
                background: "rgba(255,255,255,0.02)", border: "1px solid #223",
                borderRadius: 4, padding: "8px 12px", cursor: simStage !== "idle" ? "default" : "pointer",
                display: "flex", alignItems: "center", justifyContent: "space-between",
                opacity: simStage !== "idle" ? 0.4 : 1,
                transition: "border-color 0.15s",
              }}
            >
              <span style={{ fontFamily: monoFont, fontSize: 10, color: "#889", letterSpacing: "0.06em" }}>
                {sim.label}
              </span>
              <span style={{ fontFamily: monoFont, fontSize: 7, color: SEVERITY_COLOR[sim.severity], background: `${SEVERITY_COLOR[sim.severity]}20`, borderRadius: 2, padding: "1px 5px", letterSpacing: "0.08em" }}>
                {sim.severity}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Stats */}
      <div style={{ display: "flex", gap: 12, paddingTop: 4 }}>
        <div style={{ flex: 1, background: "rgba(0,0,0,0.3)", borderRadius: 4, padding: "8px 10px", border: "1px solid #1a2030" }}>
          <div style={{ fontFamily: monoFont, fontSize: 8, color: "#556" }}>REAL EVENTS</div>
          <div style={{ fontFamily: displayFont, fontSize: 16, fontWeight: 700, color: "var(--primary,#00d2c8)", marginTop: 2 }}>{realCount}</div>
        </div>
        <div style={{ flex: 1, background: "rgba(0,0,0,0.3)", borderRadius: 4, padding: "8px 10px", border: "1px solid #1a2030" }}>
          <div style={{ fontFamily: monoFont, fontSize: 8, color: "#556" }}>SIMULATIONS</div>
          <div style={{ fontFamily: displayFont, fontSize: 16, fontWeight: 700, color: "#f5c518", marginTop: 2 }}>{simCount}</div>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════
// GUIDE TAB
// ══════════════════════════════════════════════════════

function GuideTab({ statusColor, monoFont, displayFont }: { statusColor: string; monoFont: string; displayFont: string }) {
  return (
    <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ fontFamily: displayFont, fontSize: 10, fontWeight: 700, color: statusColor, letterSpacing: "0.14em" }}>
        SECURITY RECOMMENDATIONS
      </div>

      {/* Implemented */}
      <Section label="CURRENTLY IMPLEMENTED" monoFont={monoFont}>
        {IMPLEMENTED_PROTECTIONS.map(p => (
          <div key={p.name} style={{ marginBottom: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--primary,#00d2c8)", flexShrink: 0 }} />
              <span style={{ fontFamily: monoFont, fontSize: 9, color: "var(--primary,#00d2c8)", letterSpacing: "0.06em" }}>{p.name}</span>
              <span style={{ fontFamily: monoFont, fontSize: 7, color: "var(--primary,#00d2c8)", background: "rgba(0,210,200,0.12)", borderRadius: 2, padding: "1px 5px", letterSpacing: "0.08em" }}>ACTIVE</span>
            </div>
            <div style={{ fontFamily: monoFont, fontSize: 8, color: "#556", paddingLeft: 12 }}>{p.detail}</div>
          </div>
        ))}
      </Section>

      {/* Backend required */}
      <Section label="BACKEND INTEGRATION REQUIRED" monoFont={monoFont}>
        <div style={{ fontFamily: monoFont, fontSize: 8, color: "#f5c51888", marginBottom: 8, letterSpacing: "0.06em" }}>
          The following require a server, backend, or deployment configuration to implement.
        </div>
        {BACKEND_REQUIRED.map(p => (
          <div key={p.name} style={{ marginBottom: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#334", flexShrink: 0 }} />
              <span style={{ fontFamily: monoFont, fontSize: 9, color: "#889", letterSpacing: "0.06em" }}>{p.name}</span>
              <span style={{ fontFamily: monoFont, fontSize: 7, color: "#f5c518", background: "#f5c51816", borderRadius: 2, padding: "1px 5px", letterSpacing: "0.08em", whiteSpace: "nowrap" }}>BACKEND</span>
            </div>
            <div style={{ fontFamily: monoFont, fontSize: 8, color: "#445", paddingLeft: 12 }}>{p.note}</div>
          </div>
        ))}
      </Section>
    </div>
  );
}

// ══════════════════════════════════════════════════════
// SHARED SUB-COMPONENTS
// ══════════════════════════════════════════════════════

function Section({ label, monoFont, children }: { label: string; monoFont: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontFamily: monoFont, fontSize: 8, color: "#445", letterSpacing: "0.12em", marginBottom: 8, paddingBottom: 4, borderBottom: "1px solid #1a2030" }}>
        {label}
      </div>
      {children}
    </div>
  );
}

function StatusRow({ label, value, valueColor, monoFont }: { label: string; value: string; valueColor: string; monoFont: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", marginBottom: 5 }}>
      <span style={{ fontFamily: monoFont, fontSize: 9, color: "#668", flex: 1, letterSpacing: "0.04em" }}>{label}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <span style={{ width: 5, height: 5, borderRadius: "50%", background: valueColor, boxShadow: `0 0 4px ${valueColor}` }} />
        <span style={{ fontFamily: monoFont, fontSize: 8, color: valueColor, letterSpacing: "0.08em" }}>{value}</span>
      </div>
    </div>
  );
}
