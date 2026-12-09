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

type CheckLevel = "pass" | "warn" | "info";
type CheckResult = { id: string; group: string; name: string; level: CheckLevel; detail: string; rec?: string; weight: number; ms: number };
type Row = { hostname?: string; status?: string | null; severity?: string | null; event_type?: string; is_simulated?: number | boolean };
type Ctx = { headers: Headers | null; health: { status?: string; database?: string } | null; apiMs: number; apiStatus: number;
  devices: Row[] | null; sec: Row[] | null; net: Row[] | null; anon: { path: string; status: number }[] };
type Out = { level: CheckLevel; detail: string; rec?: string };

const local = () => ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
const hdr = (id: string, group: string, name: string, header: string, label: string, weight: number, rec: string) => ({
  id, group, name, weight, desc: `Server sends the ${label} header`,
  run: (c: Ctx): Out => !c.headers ? { level: "warn", detail: "Could not read the API response", rec } : c.headers.get(header) ? { level: "pass", detail: `${label} header present` } : { level: "warn", detail: `${label} header missing`, rec },
});

export const TESTS: { id: string; group: string; name: string; desc: string; weight: number; run: (c: Ctx) => Out | Promise<Out> }[] = [
  { id: "api", group: "Server", name: "API reachable", weight: 10, desc: "The backend answers a health request",
    run: c => c.apiStatus === 200 && c.health?.status === "online" ? { level: "pass", detail: `Responded in ${c.apiMs} ms` } : { level: "warn", detail: c.apiStatus ? `API answered ${c.apiStatus}` : "No answer from the API", rec: "Start the server with npm run server." } },
  { id: "db", group: "Server", name: "Database connection", weight: 10, desc: "The API can run a query on the database",
    run: c => c.health?.database ? { level: "pass", detail: `${c.health.database} query succeeded` } : { level: "warn", detail: "Database not confirmed", rec: "Check that the MySQL80 service is running." } },
  hdr("csp", "Server", "Content Security Policy", "content-security-policy", "CSP", 10, "Enable helmet's contentSecurityPolicy."),
  hdr("nosniff", "Server", "MIME sniffing blocked", "x-content-type-options", "X-Content-Type-Options", 5, "Enable helmet's noSniff."),
  hdr("frame", "Server", "Clickjacking protection", "x-frame-options", "X-Frame-Options", 5, "Enable helmet's frameguard."),
  hdr("ref", "Server", "Referrer policy", "referrer-policy", "Referrer-Policy", 5, "Enable helmet's referrerPolicy."),
  { id: "hsts", group: "Server", name: "HSTS", weight: 5, desc: "Browsers are told to always use HTTPS",
    run: c => c.headers?.get("strict-transport-security") ? { level: "pass", detail: "Strict-Transport-Security present" } : { level: local() ? "info" : "warn", detail: "Not sent over local HTTP. Required once deployed on HTTPS", rec: "Serve over HTTPS so helmet's HSTS applies." } },
  { id: "powered", group: "Server", name: "Server fingerprint hidden", weight: 5, desc: "X-Powered-By is not exposed",
    run: c => !c.headers ? { level: "warn", detail: "Could not read the API response" } : c.headers.get("x-powered-by") ? { level: "warn", detail: `Exposes ${c.headers.get("x-powered-by")}`, rec: "Call app.disable('x-powered-by')." } : { level: "pass", detail: "Framework name not exposed" } },
  { id: "waf", group: "Server", name: "Server firewall (WAF)", weight: 10, desc: "The server itself recognises attack payloads and lets normal text through",
    run: async () => {
      const probe = async (text: string): Promise<string | null> => {
        const r = await fetch("/api/security/inspect", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
        if (!r.ok) throw new Error(String(r.status));
        const d = await r.json(); return typeof d.rule === "string" ? d.rule : null;
      };
      try {
        const bad = ["' UNION SELECT 1,2 --", "<script>alert(1)</script>", "../../etc/passwd", "x'; DROP TABLE users"];
        const hits = await Promise.all(bad.map(probe));
        const clean = await Promise.all(["How does a firewall work?", "Alice O'Brien"].map(probe));
        const caught = hits.filter(Boolean).length; const falsePos = clean.filter(Boolean).length;
        return caught === bad.length && falsePos === 0
          ? { level: "pass", detail: `Server flagged ${caught}/${bad.length} attack payloads (${[...new Set(hits)].join(", ")}) and allowed normal text. Test text is not stored and cannot trigger a ban` }
          : { level: "warn", detail: `Server flagged ${caught}/${bad.length} payloads${falsePos ? ` and wrongly flagged ${falsePos} normal text` : ""}`, rec: "review the rules in server/hardening.cjs." };
      } catch { return { level: "warn", detail: "The server firewall test endpoint did not answer", rec: "Check that the API is running and the hardening layer is mounted." }; }
    } },
  { id: "inj", group: "Browser defenses", name: "Injection filter", weight: 15, desc: "Script, event-handler, iframe and encoded payloads are caught; normal text is allowed",
    run: () => {
      const bad = ["<script>alert(1)</script>", "<img src=x onerror=alert(1)>", "<iframe src=//evil.test>", "javascript:alert(1)", "jav&#x09;ascript:alert(1)"];
      const caught = bad.filter(x => !checkInput(x).safe).length;
      const clean = checkInput("How does a firewall work?").safe;
      return caught === bad.length && clean ? { level: "pass", detail: `${caught}/${bad.length} payloads blocked, normal text allowed` } : { level: "warn", detail: `${caught}/${bad.length} payloads blocked${clean ? "" : ", normal text wrongly blocked"}`, rec: "Review the input filter patterns." };
    } },
  { id: "rate", group: "Browser defenses", name: "Rate limiter", weight: 10, desc: "A burst of 3 requests against a limit of 2 is throttled",
    run: () => {
      const k = "selfcheck-" + Date.now();
      const r = [0, 1, 2].map(() => checkRateLimit(k, 2, 1000).allowed);
      return r[0] && r[1] && !r[2] ? { level: "pass", detail: "3rd request in the burst was throttled" } : { level: "warn", detail: "Burst was not throttled", rec: "Review the rate limiter settings." };
    } },
  { id: "tls", group: "Connection and session", name: "Transport security", weight: 10, desc: "The page is loaded over HTTPS (HTTP is expected on localhost)",
    run: () => location.protocol === "https:" ? { level: "pass", detail: `Encrypted connection to ${location.host}` }
      : local() ? { level: "pass", detail: `Local development on ${location.host}. HTTP is expected here and HTTPS is required once deployed` }
      : { level: "warn", detail: `Plain HTTP to ${location.host}`, rec: "serve the site over HTTPS." } },
  { id: "anon", group: "Connection and session", name: "Anonymous access blocked", weight: 10, desc: "Admin endpoints refuse requests that carry no sign-in",
    run: c => {
      if (!c.anon.length) return { level: "warn", detail: "Could not reach the admin endpoints", rec: "Check that the API is running." };
      const open = c.anon.filter(x => x.status !== 401 && x.status !== 403);
      return open.length ? { level: "warn", detail: `${open.map(x => x.path).join(", ")} answered ${open.map(x => x.status).join(", ")} without a sign-in`, rec: "Require authentication on these routes." }
        : { level: "pass", detail: `${c.anon.length}/${c.anon.length} admin endpoints rejected an anonymous request (${c.anon.map(x => x.status).join(", ")})` };
    } },
  { id: "auth", group: "Connection and session", name: "Sign-in session", weight: 10, desc: "Who the server thinks you are, and whether MFA protects the account",
    run: async () => {
      try {
        const r = await fetch("/api/auth/me", { credentials: "include", cache: "no-store" });
        if (!r.ok) return { level: "info", detail: "Not signed in. Public view only" };
        const d = await r.json();
        const role = d.profile?.role === "admin" ? "Super Admin" : d.profile?.role ?? "user";
        const priv = d.profile?.role === "admin" || /admin|analyst/i.test(String(d.profile?.role));
        if (d.profile?.mfa_enabled) return { level: "pass", detail: `Signed in as ${role}, multi-factor authentication on` };
        return priv ? { level: "warn", detail: `Signed in as ${role} without MFA`, rec: "turn on MFA for privileged accounts." } : { level: "pass", detail: `Signed in as ${role}` };
      } catch { return { level: "info", detail: "Session could not be read" }; }
    } },
  { id: "log", group: "Connection and session", name: "Event log", weight: 5, desc: "Security events are being recorded",
    run: c => Array.isArray(getSecurityEvents()) && c.sec ? { level: "pass", detail: `Browser event store active; server log reachable (${c.sec.length} security records)` } : { level: "warn", detail: c.sec ? "Browser event store is not available" : "The server security log could not be read", rec: "Check that the API and database are running." } },
  { id: "dev", group: "Network", name: "Device health", weight: 10, desc: "Monitored devices are not offline or degraded",
    run: c => {
      if (!c.devices) return { level: "info", detail: "Device list not available (sign in to include it)" };
      const bad = c.devices.filter(d => ["offline", "down", "degraded", "critical", "warning"].includes(String(d.status || "").toLowerCase()));
      return bad.length ? { level: "warn", detail: `${bad.length} of ${c.devices.length} devices need attention: ${bad.slice(0, 3).map(d => d.hostname).join(", ")}${bad.length > 3 ? "…" : ""}`, rec: "open Network Operations and check these devices." }
        : { level: "pass", detail: `All ${c.devices.length} monitored devices report healthy` };
    } },
  { id: "inc", group: "Network", name: "Open security incidents", weight: 10, desc: "No warning-level incidents are waiting for review",
    run: c => {
      if (!c.sec) return { level: "info", detail: "Incident records not available (sign in to include them)" };
      const hot = c.sec.filter(e => ["critical", "high", "warning", "medium"].includes(String(e.severity || "").toLowerCase()));
      return hot.length ? { level: "warn", detail: `${hot.length} warning-level incident${hot.length > 1 ? "s" : ""} recorded${hot.some(e => e.is_simulated) ? " (some are demo records)" : ""}`, rec: "review them in the Security tab of Network Operations." }
        : { level: "pass", detail: `${c.sec.length} incident record${c.sec.length === 1 ? "" : "s"} checked, none at warning level` };
    } },
  { id: "nev", group: "Network", name: "Network error events", weight: 5, desc: "No warning-level network events were logged",
    run: c => {
      if (!c.net) return { level: "info", detail: "Network events not available (sign in to include them)" };
      const hot = c.net.filter(e => ["critical", "high", "warning", "medium"].includes(String(e.severity || "").toLowerCase()));
      return hot.length ? { level: "warn", detail: `${hot.length} warning-level network event${hot.length > 1 ? "s" : ""} recorded`, rec: "review them in Network Operations." }
        : { level: "pass", detail: `${c.net.length} network event${c.net.length === 1 ? "" : "s"} checked, none at warning level` };
    } },
];

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function runSecurityChecks(onStep: (r: CheckResult, i: number) => void): Promise<CheckResult[]> {
  const ctx: Ctx = { headers: null, health: null, apiMs: 0, apiStatus: 0, devices: null, sec: null, net: null, anon: [] };
  const rows = async (path: string): Promise<Row[] | null> => { try { const r = await fetch(path, { credentials: "include", cache: "no-store" }); if (!r.ok) return null; const d = await r.json(); return Array.isArray(d.rows) ? d.rows : null; } catch { return null; } };
  const anonProbe = async (path: string) => { try { const r = await fetch(path, { credentials: "omit", cache: "no-store" }); return { path, status: r.status }; } catch { return null; } };
  const extra = Promise.all([rows("/api/devices"), rows("/api/events/security"), rows("/api/events/network"), anonProbe("/api/admin/users"), anonProbe("/api/audit")]);
  try {
    const t0 = performance.now();
    const r = await fetch("/api/health", { credentials: "include", cache: "no-store" });
    ctx.apiMs = Math.round(performance.now() - t0); ctx.apiStatus = r.status; ctx.headers = r.headers;
    ctx.health = await r.json().catch(() => null);
  } catch { /* leave ctx empty: the API tests will report it */ }
  const [dv, sc, nt, a1, a2] = await extra;
  ctx.devices = dv; ctx.sec = sc; ctx.net = nt; ctx.anon = [a1, a2].filter((x): x is { path: string; status: number } => !!x);
  const out: CheckResult[] = [];
  for (let i = 0; i < TESTS.length; i++) {
    const t = TESTS[i]; const t0 = performance.now();
    await sleep(160);
    let o: Out;
    try { o = await t.run(ctx); } catch { o = { level: "warn", detail: "Test could not complete" }; }
    const res: CheckResult = { id: t.id, group: t.group, name: t.name, weight: t.weight, level: o.level, detail: o.detail, rec: o.level === "pass" ? undefined : o.rec, ms: Math.max(1, Math.round(performance.now() - t0 - 160)) };
    out.push(res); onStep(res, i);
  }
  return out;
}

function scoreOf(r: CheckResult[]) {
  const total = r.reduce((a, x) => a + x.weight, 0) || 1;
  const lost = r.filter(x => x.level === "warn").reduce((a, x) => a + x.weight, 0);
  const score = Math.round(((total - lost) / total) * 100);
  const grade = score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : "F";
  return { score, grade };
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
    whatHappened: "A manual security check was run against the application's own client-side configuration and state. The check tested the API and database connection, the server's security headers, input protection, rate limiting, the connection type, the sign-in session and the event log.",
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
    setCheckResults([]);
    const results = await runSecurityChecks(r => setCheckResults(prev => [...(prev ?? []), r]));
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
    width: "min(480px, calc(100vw - 32px))",
    height: "min(640px, calc(100vh - 120px))",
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
      <div style={{ position: "fixed", bottom: 24, left: 24, zIndex: 499, isolation: "isolate" }}>
        {showTooltip && !minimized && (
          <div className="nx-tip" style={{
            position: "absolute", bottom: 66, left: 0, whiteSpace: "nowrap",
            background: "rgba(2,5,18,0.96)", border: `1px solid ${statusColor}55`,
            borderRadius: 4, padding: "5px 10px",
            fontFamily: monoFont, fontSize: 14.9,
            color: statusColor, letterSpacing: "0.08em",
            pointerEvents: "none",
          }}>
            NEXUS SECURITY
          </div>
        )}
        {minimized ? (
          <button
            onClick={() => setMinimized(false)}
            aria-label="Expand NEXUS Security"
            style={{
              display: "flex", alignItems: "center", gap: 10,
              background: "#050a1c", border: `1px solid ${statusColor}88`,
              borderRadius: 28, padding: "8px 14px 8px 10px", cursor: "pointer",
              boxShadow: `0 0 0 3px rgba(2,5,18,0.85), 0 6px 24px rgba(0,0,0,0.75), 0 0 16px ${statusColor}22`,
              position: "relative", isolation: "isolate", whiteSpace: "nowrap",
            }}
          >
            <ShieldIcon size={20} color={statusColor} />
            <span style={{ fontFamily: displayFont, fontSize: 13, fontWeight: 700, color: statusColor, letterSpacing: "0.1em" }}>NEXUS SECURITY</span>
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
              ["--ns" as string]: statusColor,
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
      <div className="nx-panel" data-nx="sec" style={panelStyle}>
        {/* Header */}
        <div style={{
          padding: "10px 14px 8px",
          borderBottom: `1px solid ${statusColor}28`,
          display: "flex", alignItems: "center", justifyContent: "space-between",
          flexShrink: 0,
        }}>
          <div className="nx-sec-title" style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            {/* Animated shield */}
            <div style={{ position: "relative", width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", ["--ns" as string]: statusColor }}>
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
              <div style={{ fontFamily: displayFont, fontSize: 15, fontWeight: 700, color: statusColor, letterSpacing: "0.1em", whiteSpace: "nowrap" }}>
                NEXUS SECURITY
              </div>
              <div style={{ fontFamily: monoFont, fontSize: 12, color: `${statusColor}99`, letterSpacing: "0.06em", whiteSpace: "nowrap" }}>
                WEBSITE SECURITY MONITOR
              </div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="nx-sec-status" style={{
              fontFamily: monoFont, fontSize: 12, fontWeight: 700, whiteSpace: "nowrap",
              color: statusColor, letterSpacing: "0.06em",
              padding: "2px 7px", borderRadius: 3,
              border: `1px solid ${statusColor}55`,
              background: `${statusColor}12`,
            }}>
              ● {statusLevel === "NORMAL" ? "PROTECTION ACTIVE" : statusLevel}
            </span>
            <button className="nx-sec-wbtn" onClick={() => setMinimized(true)} title="Minimize" aria-label="Minimize" style={{ background: "none", border: "none", cursor: "pointer", color: "#555", fontSize: 17.6, padding: "2px 4px", lineHeight: 1 }}>─</button>
            <button className="nx-sec-wbtn" onClick={() => setOpen(false)} title="Close" aria-label="Close" style={{ background: "none", border: "none", cursor: "pointer", color: "#555", fontSize: 17.6, padding: "2px 4px", lineHeight: 1 }}>×</button>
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
                fontFamily: monoFont, fontSize: 13, letterSpacing: "0.06em",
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

function MonitorTab({ statusLevel, statusColor, events, realCount, checkRunning, checkResults, onRunCheck }: {
  statusLevel: StatusLevel; statusColor: string; events: SecurityEvent[]; realCount: number;
  checkRunning: boolean; checkResults: CheckResult[] | null; onRunCheck: () => void;
  monoFont: string; displayFont: string;
}) {
  const sims = events.filter(e => e.source === "SIMULATION").length;
  const done = checkResults ?? [];
  const finished = !checkRunning && done.length === TESTS.length;
  const warns = done.filter(r => r.level === "warn");
  const { score, grade } = scoreOf(done);
  const totalMs = done.reduce((a, r) => a + r.ms, 0);
  const groups = Array.from(new Set(TESTS.map(t => t.group)));
  const prot: [string, "on" | "backend"][] = [
    ["Input monitoring", "on"], ["Rate limiting", "on"], ["Event logging", "on"], ["Detection engine", "on"],
    ["Server-side validation", "backend"], ["Web application firewall", "backend"],
  ];
  const tone = !finished ? "" : warns.length ? "warn" : "ok";
  return (
    <div className="ns-wrap" style={{ ["--ns" as string]: statusColor }}>
      <section className="ns-hero">
        <div className="ns-ring"><span className="nexus-sec-scan-ring" /><ShieldIcon size={26} color={statusColor} /></div>
        <div className="ns-hero-txt">
          <small>APPLICATION SECURITY STATUS</small>
          <b>{statusLevel}</b>
          <span>{realCount === 0 ? "No security events recorded" : `${realCount} real event${realCount > 1 ? "s" : ""} logged`}</span>
        </div>
        <div className="ns-tiles">
          <div><b>{realCount}</b><span>Real events</span></div>
          <div><b>{sims}</b><span>Simulated</span></div>
          <div><b className={tone}>{finished ? `${score}` : "–"}</b><span>Check score</span></div>
        </div>
      </section>

      <section className="ns-card">
        <div className="ns-head">
          <div>
            <h3>Security check</h3>
            <p>{TESTS.length} weighted tests across the server, browser defenses and session.</p>
          </div>
          <button className="ns-run" onClick={onRunCheck} disabled={checkRunning}>{checkRunning ? "Scanning…" : finished ? "Run again" : "Run check"}</button>
        </div>

        {(checkRunning || finished) && (
          <div className={"ns-prog " + tone}>
            <div className="ns-prog-top">
              {finished ? (
                <><div className="ns-grade">{grade}</div><div className="ns-prog-txt"><b>{score}/100 · {warns.length ? `${warns.length} finding${warns.length > 1 ? "s" : ""} to review` : "No findings"}</b><span>{done.length} tests · {totalMs} ms · {new Date().toLocaleTimeString()}</span></div></>
              ) : (
                <div className="ns-prog-txt"><b>Scanning {done.length + 1} of {TESTS.length}: {TESTS[Math.min(done.length, TESTS.length - 1)].name}</b></div>
              )}
            </div>
            <div className="ns-bar"><i style={{ width: `${(done.length / TESTS.length) * 100}%` }} /></div>
          </div>
        )}

        {groups.map(g => (
          <div key={g} className="ns-grp">
            <h4>{g}</h4>
            <ul className="ns-checks">
              {TESTS.map((t, i) => t.group !== g ? null : (() => {
                const r = done.find(x => x.id === t.id);
                const cls = r ? "ns-" + r.level : checkRunning && i === done.length ? "ns-now" : "ns-todo";
                return (
                  <li key={t.id} className={cls}>
                    <i>{r ? (r.level === "pass" ? "✓" : r.level === "warn" ? "!" : "i") : checkRunning && i === done.length ? "…" : "○"}</i>
                    <div>
                      <b>{t.name}</b>
                      <span>{r ? r.detail : t.desc}</span>
                      {r?.rec && <span className="ns-rec">{r.level === "warn" ? "Fix" : "Before deploying"}: {r.rec}</span>}
                    </div>
                    <em>{r ? (r.level === "pass" ? "PASS" : r.level === "warn" ? "WARN" : "INFO") : checkRunning && i === done.length ? "SCAN" : `${t.weight} pts`}</em>
                  </li>
                );
              })())}
            </ul>
          </div>
        ))}
        {finished && <p className="ns-note">Score = share of test weight passed. INFO items are not scored. Covers this browser session and the API only, not the network or the host.</p>}
      </section>

      <section className="ns-card">
        <div className="ns-head"><div><h3>Network</h3><p>Combined assessment from the devices and traffic the site can see.</p></div></div>
        <UnifiedThreatStatus />
        <NetworkThreatMonitor />
      </section>

      <section className="ns-card">
        <div className="ns-head"><div><h3>Protection modules</h3><p>What guards this browser session, and what needs a server.</p></div></div>
        <div className="ns-mods">
          {prot.map(([n, st]) => (
            <div key={n} className={"ns-mod " + st}><i /><span>{n}</span><em>{st === "on" ? "ACTIVE" : "BACKEND"}</em></div>
          ))}
        </div>
      </section>
    </div>
  );
}

// ══════════════════════════════════════════════════════
// EVENTS TAB
// ══════════════════════════════════════════════════════

const FILTER_OPTIONS: { value: EventFilter; label: string }[] = [
  { value: "ALL",         label: "All" },
  { value: "NOTICE",      label: "Notice" },
  { value: "WARNING",     label: "Warning" },
  { value: "HIGH",        label: "High" },
  { value: "BLOCKED",     label: "Blocked" },
  { value: "SIMULATIONS", label: "Simulated" },
];

const cv = (c: string) => ({ ["--c" as string]: c });

function EventsTab({ events, statusColor }: {
  events: SecurityEvent[]; statusColor: string; monoFont: string; displayFont: string;
}) {
  const [selectedEvent, setSelectedEvent] = useState<SecurityEvent | null>(null);
  const [filter, setFilter] = useState<EventFilter>("ALL");

  if (selectedEvent) {
    return <EventDetailPanel event={selectedEvent} onBack={() => setSelectedEvent(null)} statusColor={statusColor} />;
  }

  const filtered = filterEvents(events, filter);
  const warningCount = events.filter(e => e.severity === "WARNING" || e.severity === "HIGH").length;
  const blockedCount = events.filter(e => e.status === "BLOCKED").length;
  const simCount = events.filter(e => e.source === "SIMULATION").length;

  return (
    <div className="ns-wrap" style={cv(statusColor)}>
      <section className="ns-card">
        <div className="ns-head">
          <div><h3>Event log</h3><p>Everything this browser session has recorded. Simulated events never change the real status.</p></div>
          {events.length > 0 && <button className="ns-ghost" onClick={clearSecurityEvents}>Clear log</button>}
        </div>
        <div className="ns-tiles four">
          <div><b>{events.length}</b><span>Total</span></div>
          <div><b className={warningCount ? "warn" : ""}>{warningCount}</b><span>Warnings</span></div>
          <div><b className={blockedCount ? "bad" : ""}>{blockedCount}</b><span>Blocked</span></div>
          <div><b>{simCount}</b><span>Simulated</span></div>
        </div>
      </section>

      <section className="ns-card">
        <div className="ns-filters">
          {FILTER_OPTIONS.map(o => (
            <button key={o.value} className={filter === o.value ? "on" : ""} onClick={() => setFilter(o.value)}>{o.label}</button>
          ))}
        </div>
        {filtered.length === 0 ? (
          <div className="ns-empty">
            <ShieldIcon size={30} color="#4a5a80" />
            <b>{events.length === 0 ? "No security events yet" : "Nothing matches this filter"}</b>
            <span>{events.length === 0 ? "Run a security check or a simulation and it will be logged here." : "Try a different filter."}</span>
          </div>
        ) : (
          <ul className="ns-evs">
            {filtered.map(ev => <EventRow key={ev.id} event={ev} onClick={() => setSelectedEvent(ev)} />)}
          </ul>
        )}
        {events.length > 0 && <p className="ns-note">Select an event to see what happened, why it matters and what to do.</p>}
      </section>
    </div>
  );
}

function EventRow({ event, onClick }: { event: SecurityEvent; monoFont?: string; onClick: () => void }) {
  const sevColor = SEVERITY_COLOR[event.severity];
  const sim = event.source === "SIMULATION";
  return (
    <li>
      <button className="ns-ev" style={cv(sevColor)} onClick={onClick}>
        <div className="ns-ev-top">
          <span className="ns-ev-time">{event.time}</span>
          <span className="ns-pills">
            {sim && <em className="sim">SIMULATED</em>}
            <em className="sev">{event.severity}</em>
            {event.status !== event.severity && <em>{event.status}</em>}
          </span>
        </div>
        <b>{event.event}</b>
        <span>{event.source}</span>
      </button>
    </li>
  );
}

// ══════════════════════════════════════════════════════
// EVENT DETAIL PANEL
// ══════════════════════════════════════════════════════

function EventDetailPanel({ event, onBack, statusColor }: { event: SecurityEvent; onBack: () => void; statusColor: string }) {
  const sevColor = SEVERITY_COLOR[event.severity];
  const isSimulation = event.source === "SIMULATION";
  const analysis = getEventAnalysis(event);
  const realityLabel = isSimulation ? "Simulation" : event.source === "INFORMATIONAL" ? "Informational event" : "Real client-side event";
  const blocks: [string, string, string][] = [
    ["What happened", analysis.whatHappened, sevColor],
    ["Why it matters", analysis.whyItMatters, "#f5c518"],
    ["What NEXUS did", analysis.nexusAction, "#3dffa0"],
    ["Recommended response", analysis.recommendedResponse, "#9db8ff"],
  ];
  return (
    <div className="ns-wrap" style={cv(statusColor)}>
      <div className="ns-crumb"><button className="ns-ghost" onClick={onBack}>← Back to log</button><span>Event details</span></div>
      <section className="ns-card ns-evhead" style={cv(sevColor)}>
        <b>{event.event}</b>
        <div className="ns-pills">
          <em className="sev">{event.severity}</em>
          {event.status !== event.severity && <em>{event.status}</em>}
          <em className={isSimulation ? "sim" : ""}>{realityLabel}</em>
        </div>
        <span>{event.time} · {event.source}</span>
      </section>
      {blocks.map(([t, txt, c]) => (
        <section key={t} className="ns-card ns-ana" style={cv(c)}>
          <h4>{t}</h4>
          <p>{txt}</p>
        </section>
      ))}
      <button className="ns-run wide" onClick={() => requestNexusQuery(analysis.nexusQuery)}>Ask NEXUS about this event</button>
      <p className="ns-note">Opens NEXUS AI with a pre-filled question about this event.</p>
    </div>
  );
}

// ══════════════════════════════════════════════════════
// SIMULATE TAB
// ══════════════════════════════════════════════════════

const SIM_INFO: Record<string, { what: string; out: string }> = {
  "Suspicious Input":  { what: "Someone submits script markup into a text box.", out: "Blocked before it is processed" },
  "Repeated Requests": { what: "One visitor sends requests faster than allowed.", out: "Throttled, then allowed again" },
  "Failed Login":      { what: "Wrong credentials are submitted repeatedly.", out: "Logged for review" },
  "Malicious Request": { what: "A request carries an attack pattern such as SQL injection.", out: "Blocked (needs a server firewall in production)" },
  "Abnormal Traffic":  { what: "Traffic volume or shape differs from the normal baseline.", out: "Logged for review" },
};

function SimulateTab({ sims, simStage, simLabel, statusColor, realCount, simCount, onSimulate }: {
  sims: typeof SIMULATIONS; simStage: SimStage; simLabel: string; statusColor: string;
  monoFont: string; displayFont: string; realCount: number; simCount: number;
  onSimulate: (sim: typeof SIMULATIONS[number]) => void;
}) {
  const stages: [SimStage, string][] = [["detecting", "Detect"], ["analyzing", "Analyze"], ["applied", "Respond"], ["normal", "Recover"]];
  const idx = stages.findIndex(([k]) => k === simStage);
  const busy = simStage !== "idle";
  return (
    <div className="ns-wrap" style={cv(statusColor)}>
      <section className="ns-card ns-banner">
        <b>Simulation mode</b>
        <span>Scenarios below are practice runs. They are always labeled SIMULATED and never change your real security status.</span>
      </section>

      <section className="ns-card">
        <div className="ns-head"><div><h3>Response pipeline</h3><p>{busy ? `Running: ${simLabel}` : "Pick a scenario to watch the four stages."}</p></div></div>
        <ol className="ns-steps">
          {stages.map(([k, l], i) => (
            <li key={k} className={busy ? (i < idx ? "done" : i === idx ? "now" : "") : ""}><i>{i < idx && busy ? "✓" : i + 1}</i><span>{l}</span></li>
          ))}
        </ol>
      </section>

      <section className="ns-card">
        <div className="ns-head"><div><h3>Scenarios</h3><p>{sims.length} practice attacks. Each is logged to the Events tab.</p></div></div>
        <ul className="ns-sims">
          {sims.map(sim => {
            const c = SEVERITY_COLOR[sim.severity]; const info = SIM_INFO[sim.label];
            return (
              <li key={sim.label} style={cv(c)}>
                <div>
                  <div className="ns-sim-top"><b>{sim.label}</b><em>{sim.severity}</em></div>
                  {info && <span>{info.what}</span>}
                  {info && <span className="ns-out">Result: {info.out}</span>}
                </div>
                <button className="ns-run" disabled={busy} onClick={() => onSimulate(sim)}>Run</button>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="ns-tiles">
        <div><b>{realCount}</b><span>Real events</span></div>
        <div><b>{simCount}</b><span>Simulated</span></div>
        <div><b>{sims.length}</b><span>Scenarios</span></div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════
// GUIDE TAB
// ══════════════════════════════════════════════════════

function GuideTab({ statusColor }: { statusColor: string; monoFont: string; displayFont: string }) {
  return (
    <div className="ns-wrap" style={cv(statusColor)}>
      <div className="ns-tiles">
        <div><b className="ok">{IMPLEMENTED_PROTECTIONS.length}</b><span>Active here</span></div>
        <div><b className="warn">{BACKEND_REQUIRED.length}</b><span>Need a server</span></div>
        <div><b>{IMPLEMENTED_PROTECTIONS.length + BACKEND_REQUIRED.length}</b><span>Total controls</span></div>
      </div>
      <section className="ns-card">
        <div className="ns-head"><div><h3>Active in the browser</h3><p>Protections running in this session today.</p></div></div>
        <ul className="ns-guide">
          {IMPLEMENTED_PROTECTIONS.map(p => (
            <li key={p.name} style={cv("#3dffa0")}><div><b>{p.name}</b><span>{p.detail}</span></div><em>ACTIVE</em></li>
          ))}
        </ul>
      </section>
      <section className="ns-card">
        <div className="ns-head"><div><h3>Needs a server or deployment</h3><p>These cannot be done in the browser alone. Treat them as the production checklist.</p></div></div>
        <ul className="ns-guide">
          {BACKEND_REQUIRED.map(p => (
            <li key={p.name} style={cv("#f5c518")}><div><b>{p.name}</b><span>{p.note}</span></div><em>BACKEND</em></li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// ══════════════════════════════════════════════════════
// SHARED SUB-COMPONENTS
// ══════════════════════════════════════════════════════

function Section({ label, monoFont, children }: { label: string; monoFont: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontFamily: monoFont, fontSize: 14.3, color: "#445", letterSpacing: "0.12em", marginBottom: 8, paddingBottom: 4, borderBottom: "1px solid #1a2030" }}>
        {label}
      </div>
      {children}
    </div>
  );
}

function StatusRow({ label, value, valueColor, monoFont }: { label: string; value: string; valueColor: string; monoFont: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", marginBottom: 5 }}>
      <span style={{ fontFamily: monoFont, fontSize: 14.3, color: "#668", flex: 1, letterSpacing: "0.04em" }}>{label}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <span style={{ width: 5, height: 5, borderRadius: "50%", background: valueColor, boxShadow: `0 0 4px ${valueColor}` }} />
        <span style={{ fontFamily: monoFont, fontSize: 14.3, color: valueColor, letterSpacing: "0.08em" }}>{value}</span>
      </div>
    </div>
  );
}
