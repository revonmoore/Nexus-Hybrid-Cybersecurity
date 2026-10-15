
import { useEffect, useState } from "react";

type Incident = {
  id: number;
  event_type: string;
  severity: string;
  source: string | null;
  description: string | null;
  action_taken: string | null;
  is_simulated: number | boolean;
  created_at: string;
};

type NetworkEvent = {
  id: number;
  event_type: string;
  severity: string;
  source: string;
  destination: string;
  is_simulated: number | boolean;
  created_at: string;
};

type Device = {
  device_id: number;
  hostname: string;
  status: string;
  source: string;
};

type Assessment = {
  level: string;
  color: string;
  description: string;
  securityWarnings: number;
  networkWarnings: number;
  deviceWarnings: number;
  liveSecurityDetections: number;
  demoRecords: number;
  manualRecords: number;
  updated: string;
};

const emptyAssessment: Assessment = {
  level: "UNKNOWN",
  color: "#9ba9c4",
  description: "Waiting for backend assessment.",
  securityWarnings: 0,
  networkWarnings: 0,
  deviceWarnings: 0,
  liveSecurityDetections: 0,
  demoRecords: 0,
  manualRecords: 0,
  updated: "",
};

async function readRows<T>(
  endpoint: string,
  signal: AbortSignal
): Promise<T[]> {
  const response = await fetch(`/api${endpoint}`, {
    credentials: "include",
    signal,
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`${endpoint}: HTTP ${response.status}`);
  }

  const result: { rows?: T[] } = await response.json();

  if (!Array.isArray(result.rows)) {
    throw new Error(`Invalid response: ${endpoint}`);
  }

  return result.rows;
}

function assess(
  incidents: Incident[],
  events: NetworkEvent[],
  devices: Device[]
): Assessment {
  const relevantIncidents = incidents.filter((item) => {
    const severity = String(item.severity || "").toLowerCase();
    const status = String(item.action_taken || "").toLowerCase();

    return (
      ["critical", "high", "warning", "medium"].includes(severity) &&
      status !== "resolved"
    );
  });

  const relevantNetworkEvents = events.filter((item) =>
    ["critical", "high", "warning", "medium"].includes(
      String(item.severity || "").toLowerCase()
    )
  );

  const deviceWarnings = devices.filter((device) =>
    ["offline", "down", "degraded", "critical"].includes(
      String(device.status || "").toLowerCase()
    )
  );

  const liveSecurityDetections = relevantIncidents.filter(
    (item) =>
      !Boolean(item.is_simulated) &&
      // Existing API does not provide verified collector provenance.
      // Therefore no incident can be certified as a live detection here.
      false
  ).length;

  const demoRecords =
    incidents.filter((item) => Boolean(item.is_simulated)).length +
    events.filter((item) => Boolean(item.is_simulated)).length;

  const manualRecords = incidents.filter(
    (item) => !Boolean(item.is_simulated)
  ).length;

  const hasOperationalWarnings =
    relevantNetworkEvents.length > 0 ||
    deviceWarnings.length > 0;

  const hasSecurityWarnings = relevantIncidents.length > 0;

  let level = "NO RECORDED WARNINGS";
  let color = "#00d2c8";
  let description =
    "No warning records were returned. This does not prove the network is secure.";

  if (hasSecurityWarnings) {
    level = "SECURITY REVIEW REQUIRED";
    color = "#ffbf47";
    description =
      "Security incident records require investigation. Their presence does not confirm an ongoing attack.";
  } else if (hasOperationalWarnings) {
    level = "NETWORK ATTENTION REQUIRED";
    color = "#ffbf47";
    description =
      "Connectivity or device issues were recorded. These are not automatically cybersecurity attacks.";
  }

  return {
    level,
    color,
    description,
    securityWarnings: relevantIncidents.length,
    networkWarnings: relevantNetworkEvents.length,
    deviceWarnings: deviceWarnings.length,
    liveSecurityDetections,
    demoRecords,
    manualRecords,
    updated: new Date().toLocaleTimeString(),
  };
}

export default function UnifiedThreatStatus() {
  const [assessment, setAssessment] =
    useState<Assessment>(emptyAssessment);

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let running = false;

    async function refresh() {
      if (running) return;
      running = true;

      try {
        const [incidents, events, devices] = await Promise.all([
          readRows<Incident>(
            "/events/security",
            controller.signal
          ),
          readRows<NetworkEvent>(
            "/events/network",
            controller.signal
          ),
          readRows<Device>(
            "/devices",
            controller.signal
          ),
        ]);

        if (controller.signal.aborted) return;

        setAssessment(assess(incidents, events, devices));
        setError("");
      } catch (reason) {
        if (controller.signal.aborted) return;

        setError(
          reason instanceof Error
            ? reason.message
            : "Backend unavailable"
        );
      } finally {
        running = false;

        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void refresh();

    const timer = window.setInterval(() => {
      void refresh();
    }, 15000);

    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, []);

  const color = error ? "#ffbf47" : assessment.color;

  return (
    <section
      aria-label="Unified network security assessment"
      style={{
        background: "rgba(4, 9, 28, 0.92)",
        border: `1px solid ${color}`,
        borderRadius: 8,
        padding: 15,
        margin: "12px 0",
        color: "#dce6f8",
        fontFamily: "inherit",
        fontSize: 12,
        minWidth: 0,
        overflowWrap: "anywhere",
      }}
    >
      <div
        style={{
          color: "#00d2c8",
          fontWeight: 700,
          letterSpacing: "0.08em",
          marginBottom: 12,
        }}
      >
        NEXUS · UNIFIED SECURITY ASSESSMENT
      </div>

      <div
        role="status"
        style={{
          color,
          fontSize: 15,
          fontWeight: 800,
          marginBottom: 8,
        }}
      >
        {error
          ? "MONITORING CONNECTION DEGRADED"
          : loading
            ? "CHECKING SECURITY RECORDS"
            : assessment.level}
      </div>

      <p style={{ color: "#b0bfd9", marginBottom: 12 }}>
        {error
          ? `Unable to refresh all sources: ${error}. Previous results may be stale.`
          : assessment.description}
      </p>

      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(95px, 1fr))",
          gap: 8,
          marginBottom: 12,
        }}
      >
        {[
          ["Security incidents", assessment.securityWarnings],
          ["Network errors", assessment.networkWarnings],
          ["Device warnings", assessment.deviceWarnings],
        ].map(([label, count]) => (
          <div
            key={String(label)}
            style={{
              background: "#0d1831",
              padding: 10,
              borderRadius: 5,
              textAlign: "center",
            }}
          >
            <div
              style={{
                fontSize: 20,
                fontWeight: 700,
                color: "#00d2c8",
              }}
            >
              {count}
            </div>
            <div style={{ color: "#a8b9d5", fontSize: 10 }}>
              {label}
            </div>
          </div>
        ))}
      </div>

      <div
        style={{
          borderTop: "1px solid #25334e",
          paddingTop: 10,
          color: "#9aaccb",
          lineHeight: 1.8,
        }}
      >
        <div>
          Demo-labeled records: {assessment.demoRecords}
        </div>
        <div>
          Other security records: {assessment.manualRecords}
        </div>
        <div>
          Verified live attack detections: Not established
        </div>
        <div>
          Last successful refresh:{" "}
          {assessment.updated || "Not yet available"}
        </div>
        <div>
          Source: Express API / MySQL · Refresh: 15 seconds
        </div>
      </div>
    </section>
  );
}
