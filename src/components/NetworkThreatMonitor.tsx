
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

  return (
    <section
      style={{
        ...panelStyle,
        color: "#dce6f8",
        fontFamily: "inherit",
        fontSize: 12,
      }}
    >
      <div
        style={{
          color: "#00d2c8",
          fontWeight: 700,
          letterSpacing: "0.08em",
          marginBottom: 10,
        }}
      >
        NETWORK SECURITY · LIVE BACKEND MONITOR
      </div>

      <div style={{ color: "#93a7c7", marginBottom: 12 }}>
        Connected to Nexus Network Operations.
        Refreshes every 15 seconds.
        {updated && ` Last checked: ${updated}`}
      </div>

      {loading && <p>Loading network information...</p>}

      {error && (
        <div
          role="alert"
          style={{
            color: "#ffbf47",
            padding: 10,
            border: "1px solid #ffbf47",
            borderRadius: 5,
            marginBottom: 12,
          }}
        >
          Backend connection warning: {error}
          <div>
            Existing readings may be outdated until the
            connection recovers.
          </div>
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(100px, 1fr))",
          gap: 8,
          marginBottom: 14,
        }}
      >
        {[
          ["DEVICES", devices.length],
          ["DEVICE WARNINGS", deviceWarnings.length],
          ["SECURITY ALERTS", securityWarnings.length],
          ["NETWORK ALERTS", networkWarnings.length],
        ].map(([label, value]) => (
          <div
            key={String(label)}
            style={{
              padding: 10,
              background: "#0d1831",
              borderRadius: 5,
              textAlign: "center",
            }}
          >
            <div
              style={{
                color: "#00d2c8",
                fontSize: 19,
                fontWeight: 700,
              }}
            >
              {value}
            </div>
            <div style={{ color: "#9caac3", fontSize: 10 }}>
              {label}
            </div>
          </div>
        ))}
      </div>

      <div
        style={{
          padding: 10,
          borderRadius: 5,
          border: `1px solid ${
            warningCount > 0 ? "#ffbf47" : "#00d2c8"
          }`,
          marginBottom: 14,
        }}
      >
        <strong
          style={{
            color:
              warningCount > 0 ? "#ffbf47" : "#00d2c8",
          }}
        >
          {error
            ? "MONITOR CONNECTION DEGRADED"
            : warningCount > 0
              ? "WARNING · EVENTS REQUIRE REVIEW"
              : "NO CURRENT WARNING EVENTS IN LOADED DATA"}
        </strong>

        <div style={{ marginTop: 5, color: "#aebbd2" }}>
          {warningCount > 0
            ? `${warningCount} warning records found. Review the details below.`
            : "No warning records were returned. This does not guarantee the network is secure."}
        </div>
      </div>

      <div style={{ marginBottom: 14 }}>
        <strong style={{ color: "#00d2c8" }}>
          DEVICE STATUS
        </strong>

        {devices.length === 0 && (
          <p>No monitored devices returned.</p>
        )}

        {devices.map((device) => (
          <div key={device.device_id} style={rowStyle}>
            <strong>{device.hostname}</strong>
            <div>
              {device.ip_address} ·{" "}
              {device.status || "Unknown"} ·{" "}
              {(device.source || "unknown").toUpperCase()}
            </div>
          </div>
        ))}
      </div>

      <div style={{ marginBottom: 14 }}>
        <strong style={{ color: "#00d2c8" }}>
          CYBERSECURITY WARNINGS
        </strong>

        {securityWarnings.length === 0 && (
          <p>No warning-level security incidents returned.</p>
        )}

        {securityWarnings.slice(0, 10).map((event) => (
          <div key={event.id} style={rowStyle}>
            <strong
              style={{
                color: severityColor(event.severity),
              }}
            >
              {event.severity} · {event.event_type}
            </strong>

            <div>Source IP: {event.source || "Unknown"}</div>

            <div>
              {event.description || "No description"}
            </div>

            <div style={{ color: "#8fa4c3" }}>
              {event.is_simulated ? "DEMO" : "RECORDED"} ·{" "}
              {formatTime(event.created_at)}
            </div>
          </div>
        ))}
      </div>

      <div>
        <strong style={{ color: "#00d2c8" }}>
          NETWORK EVENT WARNINGS
        </strong>

        {networkWarnings.length === 0 && (
          <p>No warning-level network events returned.</p>
        )}

        {networkWarnings.slice(0, 10).map((event) => (
          <div key={event.id} style={rowStyle}>
            <strong
              style={{
                color: severityColor(event.severity),
              }}
            >
              {event.severity} · {event.event_type}
            </strong>

            <div>
              {event.source || "Unknown"} →{" "}
              {event.destination || "Unknown"}
            </div>

            <div style={{ color: "#8fa4c3" }}>
              {event.is_simulated ? "DEMO" : "RECORDED"} ·{" "}
              {formatTime(event.created_at)}
            </div>
          </div>
        ))}
      </div>

      <p
        style={{
          color: "#8fa4c3",
          fontSize: 10,
          marginTop: 14,
        }}
      >
        Warnings are based on stored event severity and
        device status. They are not proof of an active
        cyberattack. Demo records are not live detections.
      </p>
    </section>
  );
}
