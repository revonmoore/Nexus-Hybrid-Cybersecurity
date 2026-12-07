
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
  devicesTotal: number;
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
  devicesTotal: 0,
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
    devicesTotal: devices.length,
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

  const tone = error ? "warn" : loading ? "wait" : assessment.level === "NO RECORDED WARNINGS" ? "ok" : "warn";
  const title = error ? "MONITORING CONNECTION DEGRADED" : loading ? "CHECKING SECURITY RECORDS" : assessment.level;
  const tiles: [string, number, boolean][] = [
    ["Security incidents", assessment.securityWarnings, assessment.securityWarnings > 0],
    ["Network errors", assessment.networkWarnings, assessment.networkWarnings > 0],
    ["Device warnings", assessment.deviceWarnings, assessment.deviceWarnings > 0],
    ["Devices", assessment.devicesTotal, false],
  ];

  return (
    <section className={"uts " + tone} aria-label="Unified network security assessment">
      <div className="uts-eyebrow">NEXUS · Unified security assessment</div>
      <div className="uts-banner" role="status">
        <i>{tone === "ok" ? "✓" : tone === "wait" ? "…" : "!"}</i>
        <div>
          <b>{title}</b>
          <p>
            {error
              ? `Unable to refresh all sources: ${error}. Previous results may be stale.`
              : assessment.description}
          </p>
        </div>
      </div>

      <div className="uts-tiles">
        {tiles.map(([label, count, hot]) => (
          <div key={label} className={hot ? "hot" : ""}>
            <b>{count ?? 0}</b>
            <span>{label}</span>
          </div>
        ))}
      </div>

      <div className="uts-recs">
        <div><b>{assessment.manualRecords}</b><span>Security records</span></div>
        <div><b>{assessment.demoRecords}</b><span>Demo-labeled</span></div>
        <div className="neutral"><b>Not established</b><span>Verified live attack detections</span></div>
      </div>

      <div className="uts-meta">
        <span><i className={"d " + tone} />Last refresh {assessment.updated || "not yet available"}</span>
        <span>Express API / MySQL · every 15 s</span>
      </div>
    </section>
  );
}
