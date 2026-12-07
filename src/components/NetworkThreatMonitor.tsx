
import { useCallback, useEffect, useState } from "react";

type Device = {
  device_id: number;
  hostname: string;
  ip_address: string;
  status: string | null;
  source: string | null;
};

type SecurityEvent = {
  id: number;
  event_type: string;
  severity: string;
  source: string;
  description: string | null;
  action_taken: string | null;
  is_simulated: number | boolean;
  created_at: string;
};

type NetworkEvent = {
  id: number;
  event_type: string;
  source: string;
  destination: string;
  severity: string;
  status: string;
  is_simulated: number | boolean;
  created_at: string;
};

type ApiResponse<T> = {
  rows: T[];
};

const API = "/api";

async function getRows<T>(
  endpoint: string,
  signal: AbortSignal
): Promise<T[]> {
  const response = await fetch(`${API}${endpoint}`, {
    credentials: "include",
    signal,
  });

  if (!response.ok) {
    throw new Error(
      `${endpoint}: HTTP ${response.status}`
    );
  }

  const data: ApiResponse<T> = await response.json();

  if (!Array.isArray(data.rows)) {
    throw new Error(`Invalid response from ${endpoint}`);
  }

  return data.rows;
}

function severityColor(severity: string): string {
  const value = severity.toLowerCase();

  if (value === "critical" || value === "high") {
    return "#ff5364";
  }

  if (value === "warning" || value === "medium") {
    return "#ffbf47";
  }

  return "#00d2c8";
}

function formatTime(value: string): string {
  if (!value) return "Unknown time";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString();
}

const panelStyle: React.CSSProperties = {
  border: "1px solid rgba(0,210,200,0.35)",
  background: "rgba(3,8,25,0.85)",
  borderRadius: 8,
  padding: 12,
};

const rowStyle: React.CSSProperties = {
  padding: "9px 0",
  borderBottom: "1px solid rgba(255,255,255,0.09)",
  overflowWrap: "anywhere",
};

export default function NetworkThreatMonitor() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [securityEvents, setSecurityEvents] =
    useState<SecurityEvent[]>([]);
  const [networkEvents, setNetworkEvents] =
    useState<NetworkEvent[]>([]);

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [updated, setUpdated] = useState("");

  const refresh = useCallback(
    async (signal: AbortSignal) => {
      try {
        const [deviceRows, securityRows, networkRows] =
          await Promise.all([
            getRows<Device>("/devices", signal),
            getRows<SecurityEvent>(
              "/events/security",
              signal
            ),
            getRows<NetworkEvent>(
              "/events/network",
              signal
            ),
          ]);

        if (signal.aborted) return;

        setDevices(deviceRows);
        setSecurityEvents(securityRows);
        setNetworkEvents(networkRows);
        setError("");
        setUpdated(new Date().toLocaleTimeString());
      } catch (err) {
        if (signal.aborted) return;

        setError(
          err instanceof Error
            ? err.message
            : "Unable to retrieve network information."
        );
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const controller = new AbortController();

    void refresh(controller.signal);

    const interval = window.setInterval(() => {
      void refresh(controller.signal);
    }, 15000);

    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [refresh]);

  const deviceWarnings = devices.filter((device) => {
    const status = (device.status || "").toLowerCase();

    return [
      "offline",
      "down",
      "warning",
      "critical",
      "degraded",
    ].includes(status);
  });

  const securityWarnings = securityEvents.filter(
    (event) =>
      ["critical", "high", "warning"].includes(
        (event.severity || "").toLowerCase()
      )
  );

  const networkWarnings = networkEvents.filter(
    (event) =>
      ["critical", "high", "warning"].includes(
        (event.severity || "").toLowerCase()
      )
  );

  const warningCount =
    deviceWarnings.length +
    securityWarnings.length +
    networkWarnings.length;

  const stColor = (v: string | null) => {
    const x = (v || "").toLowerCase();
    return ["offline", "down", "critical", "degraded", "warning"].includes(x) ? "bad" : ["online", "up", "active", "healthy"].includes(x) ? "ok" : "";
  };
  const isWarn = (d: Device) => ["offline", "down", "warning", "critical", "degraded"].includes((d.status || "").toLowerCase());
  const sortedDevices = [...devices].sort((x, y) => Number(isWarn(y)) - Number(isWarn(x)) || x.hostname.localeCompare(y.hostname));

  return (
    <section className="ntm">
      <div className="ntm-bar">
        <h4>Live backend monitor</h4>
        <span className={"ntm-live " + (error ? "bad" : loading ? "" : "ok")}>
          <i />{loading ? "Loading" : error ? "Connection problem" : `Live · checked ${updated}`}
        </span>
      </div>

      {error && (
        <div role="alert" className="ntm-alert">
          Backend connection warning: {error}. Existing readings may be outdated until the connection recovers.
        </div>
      )}

      <div className="ntm-sec static">
        <div className="ntm-sechead"><b>Devices needing attention</b><em className={deviceWarnings.length ? "hot" : ""}>{deviceWarnings.length}</em></div>
        {deviceWarnings.length === 0 ? (
          <p className="ntm-none">All {devices.length} monitored devices report healthy.</p>
        ) : (
          <ul className="ntm-devs flat">
            {deviceWarnings.map(d => (
              <li key={d.device_id}>
                <div><b>{d.hostname}</b><span>{d.ip_address}</span></div>
                <em className={stColor(d.status)}>{d.status || "Unknown"}</em>
                <small>{(d.source || "unknown").toUpperCase()}</small>
              </li>
            ))}
          </ul>
        )}
      </div>

      <details className="ntm-sec">
        <summary>
          <b>All devices</b>
          <em>{devices.length}</em>
        </summary>
        {devices.length === 0 ? (
          <p className="ntm-none">No monitored devices returned.</p>
        ) : (
          <ul className="ntm-devs">
            {sortedDevices.map(d => (
              <li key={d.device_id}>
                <div><b>{d.hostname}</b><span>{d.ip_address}</span></div>
                <em className={stColor(d.status)}>{d.status || "Unknown"}</em>
                <small>{(d.source || "unknown").toUpperCase()}</small>
              </li>
            ))}
          </ul>
        )}
      </details>

      <div className="ntm-sec static">
        <div className="ntm-sechead"><b>Cybersecurity warnings</b><em>{securityWarnings.length}</em></div>
        {securityWarnings.length === 0 ? (
          <p className="ntm-none">No warning-level security incidents returned.</p>
        ) : securityWarnings.slice(0, 10).map(event => (
          <div key={event.id} className="ntm-ev" style={{ ["--c" as string]: severityColor(event.severity) }}>
            <b>{event.severity} · {event.event_type}</b>
            <span>Source IP: {event.source || "Unknown"}</span>
            <span>{event.description || "No description"}</span>
            <small>{event.is_simulated ? "DEMO" : "RECORDED"} · {formatTime(event.created_at)}</small>
          </div>
        ))}
      </div>

      <div className="ntm-sec static">
        <div className="ntm-sechead"><b>Network event warnings</b><em>{networkWarnings.length}</em></div>
        {networkWarnings.length === 0 ? (
          <p className="ntm-none">No warning-level network events returned.</p>
        ) : networkWarnings.slice(0, 10).map(event => (
          <div key={event.id} className="ntm-ev" style={{ ["--c" as string]: severityColor(event.severity) }}>
            <b>{event.severity} · {event.event_type}</b>
            <span>{event.source || "Unknown"} → {event.destination || "Unknown"}</span>
            <small>{event.is_simulated ? "DEMO" : "RECORDED"} · {formatTime(event.created_at)}</small>
          </div>
        ))}
      </div>

      <p className="ntm-foot">Warnings come from stored event severity and device status. They are not proof of an active cyberattack, and demo records are not live detections.</p>
    </section>
  );
}
