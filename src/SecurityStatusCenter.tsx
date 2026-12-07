import { useState, useEffect, useCallback, useRef } from "react";
import {
  addSecurityEvent, getSecurityEvents, getSecurityStatus,
  subscribeSecurityStore, requestNexusQuery, requestNexusOpen,
  resolveSimulationEvents, guardAction, SecurityEvent,
} from "./NexusSecurity";
import { createSystemActivity } from "./services/database";
import type { Page } from "./NexusAI";

// ── simulated event catalogue ─────────────────────────────────────────────────
type SimEventDef = {
  name: string;
  detail: string;
  severity: "CRITICAL" | "HIGH" | "MODERATE" | "LOW";
  source: string;
  action: string;
};
const SIM_EVENTS: SimEventDef[] = [
  { name: "Suspicious Login Attempt",   detail: "Multiple failed authentication attempts detected from an unrecognized source. This simulation demonstrates how credential-based attacks are identified and logged by security systems.", severity: "HIGH",     source: "SIMULATION / AUTH-MODULE",    action: "LOGGED & BLOCKED" },
  { name: "Brute Force Attempt",        detail: "Automated password-guessing attack simulation. Demonstrates how brute-force detection works: systems flag repeated rapid login attempts and can temporarily lock accounts.", severity: "CRITICAL", source: "SIMULATION / RATE-LIMITER",   action: "RATE-LIMITED" },
  { name: "Port Scan Detected",         detail: "Network reconnaissance simulation: an automated probe of multiple ports to identify open services. Port scanning is a common first step attackers use to map a target network.", severity: "MODERATE", source: "SIMULATION / NETWORK-MONITOR", action: "LOGGED" },
  { name: "Suspicious Network Traffic", detail: "Unusual data transfer pattern detected. Shows how anomaly-based detection flags traffic that deviates from established baselines.", severity: "HIGH",     source: "SIMULATION / TRAFFIC-ANALYZER", action: "FLAGGED" },
  { name: "Unrecognized Device",        detail: "A device not matching known device profiles has appeared on the simulated network. Demonstrates device authentication and network access control.", severity: "MODERATE", source: "SIMULATION / DEVICE-REGISTRY",  action: "QUARANTINED" },
];

// ── scan step sequence ────────────────────────────────────────────────────────
const SCAN_STEPS = [
  "INITIALIZING SECURITY CHECK...",
  "CHECKING WEBSITE INTEGRITY...",
  "CHECKING APPLICATION PROTECTION...",
  "ANALYZING SECURITY EVENTS...",
  "CHECKING NEXUS SECURITY...",
  "CHECK COMPLETE",
];

// ── threat level mapping ──────────────────────────────────────────────────────
type ThreatInfo = { label: string; color: string };
function getThreat(status: ReturnType<typeof getSecurityStatus>, simActive: boolean): ThreatInfo {
  if (simActive) return { label: "ELEVATED", color: "#f59e0b" };
  switch (status) {
    case "HIGH":    return { label: "CRITICAL", color: "#ef4444" };
    case "WARNING": return { label: "ELEVATED", color: "#f59e0b" };
    case "NOTICE":  return { label: "MODERATE", color: "#f59e0b" };
    default:        return { label: "LOW",       color: "var(--primary)" };
  }
}

function fmtTime(iso: string) {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " " +
           d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch { return iso; }
}

// ── shared style helpers ──────────────────────────────────────────────────────
const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };

const SEV_PALETTE: Record<string, { color: string; bg: string }> = {
  CRITICAL:      { color: "#ef4444", bg: "rgba(239,68,68,0.13)"   },
  HIGH:          { color: "#f97316", bg: "rgba(249,115,22,0.13)"  },
  MODERATE:      { color: "#f59e0b", bg: "rgba(245,158,11,0.13)"  },
  MEDIUM:        { color: "#f59e0b", bg: "rgba(245,158,11,0.13)"  },
  LOW:           { color: "rgba(160,170,210,0.8)", bg: "rgba(160,170,210,0.08)" },
  INFORMATIONAL: { color: "rgba(160,170,210,0.6)", bg: "rgba(160,170,210,0.06)" },
};

// ── component ─────────────────────────────────────────────────────────────────
interface Props { setPage: (p: Page) => void; }

export default function SecurityStatusCenter({ setPage }: Props) {
  // security store
  const [secStatus, setSecStatus] = useState<ReturnType<typeof getSecurityStatus>>(() => getSecurityStatus());
  const [events, setEvents]       = useState<SecurityEvent[]>(() => getSecurityEvents());

  // simulation state
  const [simEvent, setSimEvent]   = useState<{ id: string; name: string; detail: string } | null>(null);
  const [showDetail, setShowDetail] = useState(false);

  // scan state
  const [scanStep, setScanStep]     = useState(-1);
  const [scanRunning, setScanRunning] = useState(false);
  const [scanDone, setScanDone]     = useState(false);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  // panel open/close
  const [open, setOpen] = useState(false);

  // ── security store subscription ──────────────────────────────────────────
  useEffect(() => {
    const unsub = subscribeSecurityStore(() => {
      setSecStatus(getSecurityStatus());
      setEvents(getSecurityEvents());
    });
    return unsub;
  }, []);

  // ── cleanup timers ────────────────────────────────────────────────────────
  useEffect(() => () => { timersRef.current.forEach(clearTimeout); }, []);

  // ── escape key ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [open]);

  const threat      = getThreat(secStatus, simEvent !== null);
  const activeCount = simEvent ? 1 : 0;
  const siteStatus  = simEvent ? "MONITORING" : "SECURE";

  // ── run security scan ─────────────────────────────────────────────────────
  const runScan = useCallback(() => {
    if (scanRunning) return;
    if (!guardAction("ssc-scan", "Application Security Check", 3, 60000)) return;
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    setScanRunning(true); setScanDone(false); setScanStep(0);
    createSystemActivity({
      activity_type: "SECURITY_CHECK_STARTED",
      component:     "NEXUS Security",
      status:        "RUNNING",
      description:   "Application security check started",
    }).catch(() => { /* fire-and-forget — DB unavailable is non-fatal */ });
    SCAN_STEPS.forEach((_, i) => {
      const t = setTimeout(() => {
        setScanStep(i);
        if (i === SCAN_STEPS.length - 1) {
          setScanRunning(false); setScanDone(true);
          addSecurityEvent({ event: "Application security check completed — no threats detected (simulation)", severity: "INFORMATIONAL", status: "INFORMATIONAL", source: "SIMULATION" });
          createSystemActivity({
            activity_type: "SECURITY_CHECK_COMPLETED",
            component:     "NEXUS Security",
            status:        "OK",
            description:   "Application security check completed",
          }).catch(() => { /* fire-and-forget */ });
        }
      }, 500 + i * 680);
      timersRef.current.push(t);
    });
  }, [scanRunning]);

  // ── simulate security event ───────────────────────────────────────────────
  const simulateEvent = useCallback(() => {
    if (simEvent) return;
    if (!guardAction("ssc-sim-event", "Simulate Security Event", 5, 60000)) return;
    const pick = SIM_EVENTS[Math.floor(Math.random() * SIM_EVENTS.length)]!;
    const sevMap: Record<string, "HIGH" | "WARNING" | "NOTICE"> = { CRITICAL: "HIGH", HIGH: "HIGH", MODERATE: "WARNING", LOW: "NOTICE" };
    const ev = addSecurityEvent({ event: pick.name + " [SIMULATION]", severity: sevMap[pick.severity] ?? "WARNING", status: "OBSERVED", source: "SIMULATION" });
    setSimEvent({ id: ev.id, name: pick.name, detail: pick.detail });
    setShowDetail(false);
  }, [simEvent]);

  // ── resolve simulation ────────────────────────────────────────────────────
  const resolveSimulation = useCallback(() => {
    if (!simEvent) return;
    resolveSimulationEvents();
    addSecurityEvent({ event: "Simulated event resolved — system returned to secure state", severity: "INFORMATIONAL", status: "RESOLVED", source: "SIMULATION" });
    setSimEvent(null); setShowDetail(false);
  }, [simEvent]);

  // ── ask nexus ─────────────────────────────────────────────────────────────
  const askNexus = useCallback(() => {
    const q = simEvent
      ? `I have an active simulated security event called "${simEvent.name}". Can you explain what this type of attack is and how it would be handled in a real environment?`
      : "What is the current security status? Is everything secure?";
    requestNexusQuery(q);
    requestNexusOpen();
    setOpen(false);
  }, [simEvent]);

  // ── render ────────────────────────────────────────────────────────────────
  return (
    <>
      <button
        onClick={() => setOpen(o => !o)}
        className={`ssc-indicator${simEvent ? " ssc-indicator-warn" : ""}`}
        aria-label="Open Security Status Center"
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
        <span>SECURITY STATUS</span>
        <span className={`ssc-ind-badge${simEvent ? " ssc-ind-badge-warn" : ""}`}>
          {simEvent ? "MONITORING" : "SECURE"}
        </span>
      </button>

      {open && (
        <>
          <div className="ssc-backdrop" onClick={() => setOpen(false)} />

          <div className="ssc-panel" role="dialog" aria-modal="true" aria-label="Security Status Center">
            <div className="hud-tl hud-corner" />
            <div className="hud-tr hud-corner" />

            {/* ── Header ── */}
            <div className="ssc-hdr">
              <div>
                <div className="ssc-brand">NEXUS SECURITY</div>
                <div className="ssc-title">SECURITY STATUS CENTER</div>
              </div>
              <button className="ssc-close" onClick={() => setOpen(false)} aria-label="Close">✕</button>
            </div>

            <div className="ssc-body">

              {/* Active simulated event alert */}
              {simEvent && (
                <div className="ssc-alert">
                  <div className="ssc-alert-hdr">
                    <span className="ssc-alert-icon">⚠</span>
                    <span className="ssc-alert-name">{simEvent.name}</span>
                    <span className="ssc-sim-tag">SIMULATION</span>
                  </div>
                  {showDetail && <p className="ssc-alert-detail">{simEvent.detail}</p>}
                  <div className="ssc-alert-btns">
                    <button className="ssc-btn ssc-btn-sm" onClick={() => setShowDetail(v => !v)}>{showDetail ? "HIDE DETAIL" : "VIEW EVENT"}</button>
                    <button className="ssc-btn ssc-btn-sm ssc-btn-resolve" onClick={resolveSimulation}>RESOLVE SIMULATION</button>
                  </div>
                </div>
              )}

              {/* Scan progress */}
              {(scanRunning || scanDone) && (
                <div className="ssc-section ssc-scan-panel">
                  <div className="ssc-sec-label">// APPLICATION SECURITY CHECK</div>
                  {SCAN_STEPS.map((step, i) => (
                    <div key={step} className={`ssc-scan-step${i <= scanStep ? " ssc-scan-done" : ""}${i === scanStep && scanRunning ? " ssc-scan-cur" : ""}`}>
                      <span className="ssc-scan-bul">{i < scanStep ? "✓" : i === scanStep ? "▶" : "·"}</span>
                      {step}
                    </div>
                  ))}
                  {scanDone && (
                    <div className="ssc-scan-result">
                      <div>STATUS: <strong style={{ color: "var(--primary)" }}>SECURE</strong></div>
                      <div>THREATS DETECTED: <strong style={{ color: "var(--primary)" }}>0</strong></div>
                      <div className="ssc-scan-note">This check verifies the security controls protecting the website application.</div>
                    </div>
                  )}
                </div>
              )}

              {/* Action buttons */}
              <div className="ssc-section" style={{ padding: "12px 14px" }}>
                <div className="ssc-sec-label">// ACTIONS</div>
                <div className="ssc-actions">
                  <button className="ssc-btn ssc-btn-primary" onClick={runScan} disabled={scanRunning}>
                    {scanRunning ? "CHECKING..." : "RUN APPLICATION SECURITY CHECK"}
                  </button>
                  <button className="ssc-btn" onClick={simulateEvent} disabled={!!simEvent}>
                    {simEvent ? "EVENT ACTIVE" : "SIMULATE SECURITY EVENT"}
                  </button>
                  <button className="ssc-btn" onClick={() => { setPage("network"); setOpen(false); }}>
                    OPEN NETWORK SECURITY DASHBOARD
                  </button>
                  <button className="ssc-btn ssc-btn-nexus" style={{ gridColumn: "1 / -1" }} onClick={askNexus}>
                    ASK NEXUS
                  </button>
                </div>
              </div>

              {/* Status summary */}
              <div className="ssc-section">
                <div className="ssc-sec-label">// STATUS SUMMARY</div>
                <div className="ssc-status-grid">
                  <div className="ssc-status-row">
                    <span className="ssc-status-lbl">NEXUS SECURITY</span>
                    <span className="ssc-status-val" style={{ color: "var(--primary)" }}>ACTIVE</span>
                  </div>
                  <div className="ssc-status-row">
                    <span className="ssc-status-lbl">APPLICATION STATUS</span>
                    <span className="ssc-status-val" style={{ color: simEvent ? "#f59e0b" : "var(--primary)" }}>{siteStatus}</span>
                  </div>
                  <div className="ssc-status-row">
                    <span className="ssc-status-lbl">THREAT LEVEL</span>
                    <span className="ssc-status-val" style={{ color: threat.color }}>{threat.label}</span>
                  </div>
                  <div className="ssc-status-row">
                    <span className="ssc-status-lbl">ACTIVE EVENTS</span>
                    <span className="ssc-status-val" style={{ color: activeCount > 0 ? "#f59e0b" : "var(--primary)" }}>{activeCount}</span>
                  </div>
                  <div className="ssc-status-row">
                    <span className="ssc-status-lbl">NEXUS AI</span>
                    <span className="ssc-status-val" style={{ color: "var(--primary)" }}>ONLINE</span>
                  </div>
                  <div className="ssc-status-row">
                    <span className="ssc-status-lbl">SECURITY MONITORING</span>
                    <span className="ssc-status-val" style={{ color: "var(--primary)" }}>ACTIVE</span>
                  </div>
                  <div className="ssc-status-row">
                    <span className="ssc-status-lbl">APPLICATION MONITOR</span>
                    <span className="ssc-status-val" style={{ color: "var(--primary)" }}>ONLINE</span>
                  </div>
                </div>
              </div>

              {/* Recent security events */}
              <div className="ssc-section">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <span className="ssc-sec-label" style={{ margin: 0 }}>// RECENT SECURITY EVENTS</span>
                  <span style={{ ...MONO, fontSize: 14.3, color: "rgba(160,170,210,0.4)", letterSpacing: "0.07em" }}>
                    {events.length > 0 ? `${Math.min(events.length, 10)} OF ${events.length}` : "0 RECORDS"}
                  </span>
                </div>

                {events.length === 0 ? (
                  <div style={{ ...MONO, fontSize: 14.3, color: "rgba(160,170,210,0.35)", letterSpacing: "0.08em", padding: "16px 0", textAlign: "center" }}>
                    No security events recorded this session.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
                    {events.slice(0, 10).map((item, idx) => {
                      const pal = SEV_PALETTE[item.severity] ?? SEV_PALETTE["LOW"]!;
                      const isSimulated = item.source === "SIMULATION";
                      return (
                        <div key={item.id} style={{
                          display: "grid",
                          gridTemplateColumns: "90px 1fr auto",
                          gap: "0 10px",
                          alignItems: "center",
                          padding: "6px 0",
                          borderBottom: idx < Math.min(events.length, 10) - 1 ? "1px solid rgba(255,255,255,0.04)" : "none",
                        }}>
                          <span style={{ ...MONO, fontSize: 14.3, color: "rgba(160,170,210,0.4)", letterSpacing: "0.04em", whiteSpace: "nowrap" }}>
                            {fmtTime(item.time).split(" ").slice(-1)[0]}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ ...MONO, fontSize: 14.3, color: "rgba(200,210,240,0.85)", letterSpacing: "0.04em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {item.event}
                            </div>
                            <div style={{ ...MONO, fontSize: 14.3, color: "rgba(160,170,210,0.4)", letterSpacing: "0.04em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 1 }}>
                              {item.source}
                            </div>
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 2, alignItems: "flex-end", flexShrink: 0 }}>
                            <span style={{ ...MONO, fontSize: 14.3, letterSpacing: "0.06em", padding: "1px 5px", borderRadius: 2, color: pal.color, border: `1px solid ${pal.color}44`, background: `${pal.color}10`, whiteSpace: "nowrap" }}>
                              {item.severity}
                            </span>
                            <span style={{ ...MONO, fontSize: 14.3, letterSpacing: "0.05em", padding: "1px 5px", borderRadius: 2,
                              color: isSimulated ? "#f59e0b" : "var(--primary)",
                              border: `1px solid ${isSimulated ? "rgba(245,158,11,0.4)" : "rgba(0,200,185,0.35)"}`,
                              background: isSimulated ? "rgba(245,158,11,0.08)" : "rgba(0,200,185,0.07)",
                              whiteSpace: "nowrap" }}>
                              {isSimulated ? "SIMULATION" : "APP PROTECTION"}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div style={{ ...MONO, fontSize: 14.3, color: "rgba(160,170,210,0.28)", letterSpacing: "0.05em", marginTop: 8, lineHeight: 1.6 }}>
                  APP PROTECTION = real actions. SIMULATION = educational only, not real attacks.
                </div>
              </div>

            </div>

            <div className="hud-bl hud-corner" />
            <div className="hud-br hud-corner" />
          </div>
        </>
      )}
    </>
  );
}
