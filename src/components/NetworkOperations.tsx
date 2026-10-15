
import UnifiedThreatStatus from "./UnifiedThreatStatus";
import React, { useEffect, useState } from 'react';
import { api } from '../services/database';

type Device = {
  device_id: number;
  hostname: string;
  ip_address: string;
  hardware_type: string;
  vendor: string;
  location: string;
  status: string;
  source: string;
};

type Incident = {
  incident_id: number;
  severity_level: string;
  signature_rule: string;
  source_ip: string;
  target_port: number;
  event_code: string;
  status: string;
  source: string;
  created_at: string;
};

type Metric = {
  metric_id: number;
  measured_at: string;
  latency_ms: number | null;
  cpu_percent: number | null;
  bandwidth_in_bps: number | null;
  source: string;
};

const panel: React.CSSProperties = {
  background: 'rgba(4,9,28,.88)',
  border: '1px solid var(--primary)',
  borderRadius: 10,
  padding: 20,
  backdropFilter: 'blur(18px)',
  marginBottom: 18,
};

const field: React.CSSProperties = {
  background: '#0c1531',
  border: '1px solid #42577a',
  borderRadius: 5,
  padding: '9px 11px',
  color: '#f0f6ff',
  minWidth: 120,
};

const button: React.CSSProperties = {
  ...field,
  cursor: 'pointer',
  color: 'var(--primary)',
  borderColor: 'var(--primary)',
};

export default function NetworkOperations() {
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState<any>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [links, setLinks] = useState<any[]>([]);
  const [policies, setPolicies] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [audit, setAudit] = useState<any[]>([]);
  const [metrics, setMetrics] = useState<Metric[]>([]);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [metricError, setMetricError] = useState('');
  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState('');
  const [selected, setSelected] = useState('');

  const [form, setForm] = useState({
    hostname: '',
    ip_address: '',
    hardware_type: 'Router',
    vendor: '',
    location: '',
  });

  const [incident, setIncident] = useState({
    severity_level: 'Warning',
    signature_rule: '',
    source_ip: '',
    event_code: '',
    target_port: '',
  });

  const [policy, setPolicy] = useState({
    policy_name: '',
    policy_type: 'block',
    target: '',
  });

  const [ticket, setTicket] = useState({
    subject: '',
    description: '',
  });

  async function load() {
    try {
      const [o, d, t] = await Promise.all([
        api('/overview'),
        api('/devices'),
        api('/topology'),
      ]);

      setOverview(o);
      setDevices(d.rows);
      setLinks(t.links);

      try {
        setIncidents((await api('/incidents')).rows);
      } catch {
        setIncidents([]);
      }

      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (tab === 'policies') {
      api('/policies')
        .then(d => setPolicies(d.rows))
        .catch(e => setError(e.message));
    }

    if (tab === 'tickets') {
      api('/tickets')
        .then(d => setTickets(d.rows))
        .catch(e => setError(e.message));
    }

    if (tab === 'audit') {
      api('/audit')
        .then(d => setAudit(d.rows))
        .catch(e => setError(e.message));
    }
  }, [tab]);

  useEffect(() => {
    if (!selected) {
      setMetrics([]);
      setMetricError('');
      return;
    }

    let active = true;

    const refresh = () => {
      api('/metrics?device_id=' + encodeURIComponent(selected))
        .then(d => {
          if (active) {
            setMetrics(Array.isArray(d.rows) ? d.rows : []);
            setMetricError('');
          }
        })
        .catch(e => {
          if (active) {
            setMetricError(e.message);
            setMetrics([]);
          }
        });
    };

    refresh();
    const timer = setInterval(refresh, 15000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [selected]);

  useEffect(() => {
    if (!selected && devices.length) {
      setSelected(String(devices[0].device_id));
    }
  }, [devices, selected]);

  // Broadcast shared data to other mounted website components.
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('nexus:network-update', {
        detail: {
          devices,
          incidents,
          metrics,
          selectedDeviceId: selected,
          updatedAt: new Date().toISOString(),
        },
      })
    );
  }, [devices, incidents, metrics, selected]);

  const recentAlerts = incidents
    .filter(
      i =>
        i.severity_level === 'Critical' ||
        i.severity_level === 'Warning'
    )
    .slice(0, 5);

  // Build graph using actual MySQL measurements.
  const chartMetrics = [...metrics]
    .filter(
      m =>
        m.latency_ms !== null &&
        Number.isFinite(Number(m.latency_ms))
    )
    .sort(
      (a, b) =>
        new Date(a.measured_at).getTime() -
        new Date(b.measured_at).getTime()
    )
    .slice(-30);

  const maxLatency = Math.max(
    1,
    ...chartMetrics.map(m => Number(m.latency_ms))
  );

  const latencyPoints = chartMetrics.map((m, i) => ({
    x: 50 + (i / Math.max(chartMetrics.length - 1, 1)) * 800,
    y: 230 - (Math.max(0, Number(m.latency_ms)) / maxLatency) * 190,
  }));

  const latencyPath = latencyPoints
    .map(
      (p, i) =>
        (i ? 'L' : 'M') +
        p.x.toFixed(1) +
        ' ' +
        p.y.toFixed(1)
    )
    .join(' ');

  const latest = chartMetrics[chartMetrics.length - 1];

  async function action(
    path: string,
    body: any,
    method = 'POST'
  ) {
    setError('');
    setMessage('');

    try {
      await api(path, {
        method,
        body: JSON.stringify(body),
      });

      setMessage('Saved to MySQL.');
      await load();

      if (tab === 'policies') {
        setPolicies((await api('/policies')).rows);
      }

      if (tab === 'tickets') {
        setTickets((await api('/tickets')).rows);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const rows = incidents.filter(
    i =>
      (!severity || i.severity_level === severity) &&
      [
        i.signature_rule,
        i.source_ip,
        i.event_code,
        String(i.target_port || ''),
      ].some(x =>
        String(x || '')
          .toLowerCase()
          .includes(search.toLowerCase())
      )
  );

  const exportCsv = () => {
    const keys = [
      'incident_id',
      'severity_level',
      'signature_rule',
      'source_ip',
      'target_port',
      'event_code',
      'status',
      'source',
      'created_at',
    ];

    const esc = (x: any) =>
      '"' +
      String(x ?? '')
        .replace(/^[=+@\-\t\r]/, "'")
        .replace(/"/g, '""')
        .replace(/[\r\n]/g, ' ') +
      '"';

    const csv = [
      keys.join(','),
      ...rows.map(r =>
        keys.map(k => esc((r as any)[k])).join(',')
      ),
    ].join('\r\n');

    const url = URL.createObjectURL(
      new Blob([csv], { type: 'text/csv' })
    );

    const a = document.createElement('a');
    a.href = url;
    a.download = 'nexus-filtered-incidents.csv';
    a.click();

    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    const win = window.open('', '_blank');
    if (!win) return;

    const doc = win.document;
    doc.title = 'Nexus incident report';

    const heading = doc.createElement('h1');
    heading.textContent = 'Nexus Security Incident Report';
    doc.body.append(heading);

    const info = doc.createElement('p');
    info.textContent =
      `Generated ${new Date().toLocaleString()} · ` +
      `${rows.length} filtered records · sources are labeled`;

    doc.body.append(info);

    const table = doc.createElement('table');
    table.border = '1';

    for (const [index, row] of [null, ...rows].entries()) {
      const tr = doc.createElement('tr');

      const values =
        index === 0
          ? [
              'ID',
              'Severity',
              'Rule',
              'Source IP',
              'Event code',
              'Status',
              'Origin',
              'Time',
            ]
          : [
              row!.incident_id,
              row!.severity_level,
              row!.signature_rule,
              row!.source_ip,
              row!.event_code,
              row!.status,
              row!.source,
              row!.created_at,
            ];

      for (const value of values) {
        const td = doc.createElement(
          index === 0 ? 'th' : 'td'
        );

        td.textContent = String(value ?? '');
        tr.append(td);
      }

      table.append(tr);
    }

    doc.body.append(table);
    win.print();
  };

  return (
    <section
      style={{
        maxWidth: 1250,
        margin: '0 auto',
        padding: '45px 22px',
        color: '#e5edfc',
        fontFamily: 'var(--font-body)',
      }}
    >
      <h1 style={{ fontSize: 32, color: 'var(--primary)' }}>
        NEXUS - NETWORK OPERATIONS
      </h1>

      <p style={{ opacity: 0.75 }}>
        Hybrid management center· Demo, manual, and live telemetry
        sources are labeled. Unknown status does not mean online.
      </p>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 9,
          margin: '20px 0',
        }}
      >
        {[
          'overview',
          'devices',
          'topology',
          'incidents',
          'metrics',
          'policies',
          'tickets',
          'audit',
        ].map(x => (
          <button
            key={x}
            style={{
              ...button,
              background:
                tab === x ? '#163756' : '#0c1531',
            }}
            onClick={() => setTab(x)}
          >
            {x.toUpperCase()}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          style={{
            ...panel,
            borderColor: '#ff5555',
            color: '#ffaaaa',
          }}
        >
          {error}
        </div>
      )}

      {message && (
        <p role="status" style={{ color: '#78e7bd' }}>
          {message}
        </p>
      )}

      {tab === 'overview' && (
        <div style={panel}>
          <UnifiedThreatStatus />
          <h2>Network health</h2>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 22,
            }}
          >
            {Object.entries(overview?.counts || {}).map(
              ([k, v]) => (
                <div key={k} style={{ minWidth: 135 }}>
                  <div
                    style={{
                      fontSize: 35,
                      color: 'var(--primary)',
                    }}
                  >
                    {String(v)}
                  </div>
                  <div>{k}</div>
                </div>
              )
            )}
          </div>

          <p>
            Device data is from MySQL. No automatic device
            discovery is enabled by default.
          </p>

          <button style={button} onClick={load}>
            Refresh now
          </button>

          <div
            style={{
              marginTop: 16,
              padding: 12,
              background: '#101b35',
              borderLeft: '4px solid #eab64b',
            }}
          >
            <strong>Security warning feed</strong>

            <p>
              Reported incidents, not independently verified
              attacks. Demo and manual events are not live
              detection.
            </p>

            {recentAlerts.length ? (
              recentAlerts.map(i => (
                <p
                  key={i.incident_id}
                  style={{ margin: '6px 0' }}
                >
                  {i.severity_level} · {i.signature_rule} ·{' '}
                  {i.source_ip || 'Unknown IP'} ·{' '}
                  <b>{i.source || 'unknown'}</b>
                </p>
              ))
            ) : (
              <p>No critical or warning incidents reported.</p>
            )}

            <button
              style={button}
              onClick={() => setTab('incidents')}
            >
              Open incident explorer
            </button>
          </div>
        </div>
      )}

      {tab === 'devices' && (
        <>
          <div style={panel}>
            <h2>Register device</h2>

            <form
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
              }}
              onSubmit={e => {
                e.preventDefault();
                action('/devices', form);
              }}
            >
              <input
                style={field}
                required
                placeholder="Hostname"
                value={form.hostname}
                onChange={e =>
                  setForm({
                    ...form,
                    hostname: e.target.value,
                  })
                }
              />

              <input
                style={field}
                required
                placeholder="IPv4 / IPv6"
                value={form.ip_address}
                onChange={e =>
                  setForm({
                    ...form,
                    ip_address: e.target.value,
                  })
                }
              />

              <select
                style={field}
                value={form.hardware_type}
                onChange={e =>
                  setForm({
                    ...form,
                    hardware_type: e.target.value,
                  })
                }
              >
                {[
                  'Router',
                  'Switch',
                  'Access Point',
                  'Firewall',
                  'Server',
                  'Workstation',
                  'Other',
                ].map(x => (
                  <option key={x}>{x}</option>
                ))}
              </select>

              <input
                style={field}
                placeholder="Vendor"
                value={form.vendor}
                onChange={e =>
                  setForm({
                    ...form,
                    vendor: e.target.value,
                  })
                }
              />

              <input
                style={field}
                placeholder="Location"
                value={form.location}
                onChange={e =>
                  setForm({
                    ...form,
                    location: e.target.value,
                  })
                }
              />

              <button style={button}>Save device</button>
            </form>

            <small>
              Saving requires a SecurityAnalyst or SuperAdmin
              account. Guests are read-only.
            </small>
          </div>

          <div style={panel}>
            <h2>Managed devices ({devices.length})</h2>

            <div style={{ overflowX: 'auto' }}>
              <table width="100%">
                <thead>
                  <tr>
                    {[
                      'Hostname',
                      'IP',
                      'Type',
                      'Vendor',
                      'Location',
                      'Status',
                      'Source',
                    ].map(x => (
                      <th key={x} align="left">
                        {x}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {devices.map(d => (
                    <tr key={d.device_id}>
                      {[
                        d.hostname,
                        d.ip_address,
                        d.hardware_type,
                        d.vendor,
                        d.location,
                        d.status,
                        d.source,
                      ].map((v, i) => (
                        <td
                          key={i}
                          style={{
                            padding: '9px 4px',
                            borderBottom:
                              '1px solid #24334e',
                          }}
                        >
                          {v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'topology' && (
        <div style={panel}>
          <h2>Topology map · database connections</h2>

          <p>
            Links represent manually configured connections,
            not discovered cable connections.
          </p>

          <svg
            viewBox="0 0 900 350"
            style={{
              width: '100%',
              background: '#060d20',
              borderRadius: 8,
            }}
            role="img"
            aria-label="Network topology"
          >
            {links.map((l: any) => {
              const a = devices.findIndex(
                d => d.device_id === l.source_device_id
              );

              const b = devices.findIndex(
                d => d.device_id === l.target_device_id
              );

              if (a < 0 || b < 0) return null;

              const pos = (i: number) => ({
                x: 90 + (i % 6) * 145,
                y: 75 + Math.floor(i / 6) * 95,
              });

              const x = pos(a);
              const y = pos(b);

              return (
                <line
                  key={l.link_id}
                  x1={x.x}
                  y1={x.y}
                  x2={y.x}
                  y2={y.y}
                  stroke="#5cbbda"
                  strokeWidth="2"
                />
              );
            })}

            {devices.slice(0, 18).map((d, i) => {
              const x = 90 + (i % 6) * 145;
              const y = 75 + Math.floor(i / 6) * 95;

              return (
                <g key={d.device_id}>
                  <circle
                    cx={x}
                    cy={y}
                    r="23"
                    fill={
                      d.status === 'Online'
                        ? '#087c6d'
                        : d.status === 'Offline'
                        ? '#922e49'
                        : '#394a70'
                    }
                    stroke="#7ddbe7"
                  />

                  <text
                    x={x}
                    y={y + 4}
                    textAnchor="middle"
                    fontSize="14"
                    fill="white"
                  >
                    {d.hardware_type === 'Router'
                      ? 'R'
                      : d.hardware_type === 'Switch'
                      ? 'S'
                      : 'D'}
                  </text>

                  <text
                    x={x}
                    y={y + 42}
                    textAnchor="middle"
                    fontSize="11"
                    fill="#dce8ff"
                  >
                    {d.hostname.slice(0, 17)}
                  </text>
                </g>
              );
            })}
          </svg>

          {devices.length === 0 && (
            <p>
              No devices registered. Add them in Devices first.
            </p>
          )}

          <form
            onSubmit={e => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              action('/topology', Object.fromEntries(data));
            }}
            style={{
              display: 'flex',
              gap: 9,
              flexWrap: 'wrap',
              marginTop: 12,
            }}
          >
            <select name="source_device_id" style={field}>
              {devices.map(d => (
                <option
                  key={d.device_id}
                  value={d.device_id}
                >
                  {d.hostname}
                </option>
              ))}
            </select>

            <select name="target_device_id" style={field}>
              {devices.map(d => (
                <option
                  key={d.device_id}
                  value={d.device_id}
                >
                  {d.hostname}
                </option>
              ))}
            </select>

            <button style={button}>Link devices</button>
          </form>
        </div>
      )}

      {tab === 'incidents' && (
        <div style={panel}>
          <h2>Live alert stream / incident explorer</h2>

          <p>
            Refreshes every 15 seconds; source distinguishes
            manual, demo and ingested events.
          </p>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <input
              style={field}
              placeholder="Search IP, port, event code, rule"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />

            <select
              style={field}
              value={severity}
              onChange={e => setSeverity(e.target.value)}
            >
              {['', 'Critical', 'Warning', 'Info'].map(x => (
                <option key={x} value={x}>
                  {x || 'All severity'}
                </option>
              ))}
            </select>

            <button style={button} onClick={exportCsv}>
              Export filtered CSV
            </button>

            <button style={button} onClick={exportPdf}>
              Print / save PDF
            </button>
          </div>

          <div
            style={{
              maxHeight: 360,
              overflow: 'auto',
              marginTop: 12,
            }}
          >
            {rows.map(i => (
              <div
                key={i.incident_id}
                style={{
                  borderLeft: `4px solid ${
                    i.severity_level === 'Critical'
                      ? '#f44'
                      : i.severity_level === 'Warning'
                      ? '#eab64b'
                      : '#3ad6c3'
                  }`,
                  padding: 12,
                  marginBottom: 8,
                  background: '#0d1831',
                }}
              >
                <strong>{i.severity_level}</strong> ·{' '}
                {i.signature_rule} · {i.status}

                <p>
                  {i.source_ip || 'No source IP'} ·{' '}
                  {i.event_code || 'No event code'} ·{' '}
                  {i.target_port || '-'} ·{' '}
                  <b>
                    {String(
                      i.source || 'unknown'
                    ).toUpperCase()}
                  </b>
                </p>
              </div>
            ))}

            {!rows.length && <p>No matching incidents.</p>}
          </div>

          <h3>Record incident</h3>

          <form
            style={{
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
            }}
            onSubmit={e => {
              e.preventDefault();
              action('/incidents', incident);
            }}
          >
            <select
              style={field}
              value={incident.severity_level}
              onChange={e =>
                setIncident({
                  ...incident,
                  severity_level: e.target.value,
                })
              }
            >
              {['Info', 'Warning', 'Critical'].map(x => (
                <option key={x}>{x}</option>
              ))}
            </select>

            <input
              style={field}
              required
              placeholder="Signature / rule"
              value={incident.signature_rule}
              onChange={e =>
                setIncident({
                  ...incident,
                  signature_rule: e.target.value,
                })
              }
            />

            <input
              style={field}
              placeholder="Source IP"
              value={incident.source_ip}
              onChange={e =>
                setIncident({
                  ...incident,
                  source_ip: e.target.value,
                })
              }
            />

            <input
              style={field}
              placeholder="Event code"
              value={incident.event_code}
              onChange={e =>
                setIncident({
                  ...incident,
                  event_code: e.target.value,
                })
              }
            />

            <input
              style={field}
              placeholder="Target port"
              value={incident.target_port}
              onChange={e =>
                setIncident({
                  ...incident,
                  target_port: e.target.value,
                })
              }
            />

            <button style={button}>Save incident</button>
          </form>
        </div>
      )}

      {tab === 'metrics' && (
        <div style={panel}>
          <h2>Historical telemetry · Network graph</h2>

          <select
            style={field}
            value={selected}
            onChange={e => setSelected(e.target.value)}
          >
            <option value="">Select a device</option>

            {devices.map(d => (
              <option
                key={d.device_id}
                value={d.device_id}
              >
                {d.hostname}
              </option>
            ))}
          </select>

          <p>
            Graphs use MySQL measurements. Demo readings remain
            labeled DEMO; no simulated values are represented
            as live.
          </p>

          {metricError && (
            <p role="alert" style={{ color: '#ffaaaa' }}>
              Metrics API error: {metricError}
            </p>
          )}

          {chartMetrics.length > 0 && (
            <div
              style={{
                background: '#060d20',
                border: '1px solid #42577a',
                borderRadius: 8,
                padding: 12,
                margin: '14px 0',
              }}
            >
              <strong>Latency history (milliseconds)</strong>

              <svg
                viewBox="0 0 900 270"
                role="img"
                aria-label="Latency graph from stored measurements"
                style={{
                  display: 'block',
                  width: '100%',
                  height: 'auto',
                  marginTop: 10,
                }}
              >
                <line
                  x1="50"
                  y1="230"
                  x2="850"
                  y2="230"
                  stroke="#7085a9"
                />

                <line
                  x1="50"
                  y1="40"
                  x2="50"
                  y2="230"
                  stroke="#7085a9"
                />

                <text
                  x="8"
                  y="44"
                  fill="#c6d7f4"
                  fontSize="14"
                >
                  {maxLatency.toFixed(1)}
                </text>

                <text
                  x="18"
                  y="230"
                  fill="#c6d7f4"
                  fontSize="14"
                >
                  0
                </text>

                <path
                  d={latencyPath}
                  fill="none"
                  stroke="#00e5dd"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />

                {latencyPoints.map((p, i) => (
                  <circle
                    key={i}
                    cx={p.x}
                    cy={p.y}
                    r="5"
                    fill={
                      chartMetrics[i].source === 'demo'
                        ? '#eab64b'
                        : '#00e5dd'
                    }
                  >
                    <title>
                      {String(chartMetrics[i].measured_at)}
                      {' · '}
                      {chartMetrics[i].latency_ms} ms
                      {' · '}
                      {chartMetrics[i].source}
                    </title>
                  </circle>
                ))}
              </svg>

              <p>
                Latest: {latest?.latency_ms} ms · Source:{' '}
                <b>
                  {String(
                    latest?.source || 'unknown'
                  ).toUpperCase()}
                </b>
                {' · '}
                {String(latest?.measured_at || '')}
              </p>

              <small>
                Yellow points = demo. A latency spike alone
                does not establish a cyberattack.
              </small>
            </div>
          )}

          {metrics.map(m => (
            <div
              key={m.metric_id}
              style={{
                padding: 8,
                borderBottom: '1px solid #233',
              }}
            >
              {String(m.measured_at)} ·{' '}
              {String(
                m.source || 'unknown'
              ).toUpperCase()}
              {' · '}
              Latency {m.latency_ms ?? '—'} ms
              {' · '}
              CPU {m.cpu_percent ?? '—'}%
              {' · '}
              In {m.bandwidth_in_bps ?? '—'} bps
            </div>
          ))}

          {!metrics.length && !metricError && (
            <p>No measurements collected for this device.</p>
          )}
        </div>
      )}

      {tab === 'policies' && (
        <div style={panel}>
          <h2>Firewall & policy drafts</h2>

          <p>
            These are stored proposed rules only. They are NOT
            applied to a physical firewall.
          </p>

          <form
            onSubmit={e => {
              e.preventDefault();
              action('/policies', policy);
            }}
            style={{
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <input
              style={field}
              required
              placeholder="Policy name"
              value={policy.policy_name}
              onChange={e =>
                setPolicy({
                  ...policy,
                  policy_name: e.target.value,
                })
              }
            />

            <select
              style={field}
              value={policy.policy_type}
              onChange={e =>
                setPolicy({
                  ...policy,
                  policy_type: e.target.value,
                })
              }
            >
              {[
                'allow',
                'block',
                'scan_schedule',
                'rule',
              ].map(x => (
                <option key={x}>{x}</option>
              ))}
            </select>

            <input
              style={field}
              required
              placeholder="IP / CIDR / schedule / rule"
              value={policy.target}
              onChange={e =>
                setPolicy({
                  ...policy,
                  target: e.target.value,
                })
              }
            />

            <button style={button}>Save draft</button>
          </form>

          {policies.map(p => (
            <p key={p.policy_id}>
              {p.policy_name} · {p.policy_type} ·{' '}
              {p.target} · {p.application_status}
            </p>
          ))}
        </div>
      )}

      {tab === 'tickets' && (
        <div style={panel}>
          <h2>Support tickets</h2>

          <form
            onSubmit={e => {
              e.preventDefault();
              action('/tickets', ticket);
            }}
            style={{
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <input
              style={field}
              required
              placeholder="Subject"
              value={ticket.subject}
              onChange={e =>
                setTicket({
                  ...ticket,
                  subject: e.target.value,
                })
              }
            />

            <input
              style={field}
              required
              placeholder="Description"
              value={ticket.description}
              onChange={e =>
                setTicket({
                  ...ticket,
                  description: e.target.value,
                })
              }
            />

            <button style={button}>Submit ticket</button>
          </form>

          {tickets.map(t => (
            <p key={t.ticket_id}>
              {t.subject} · {t.status}
            </p>
          ))}
        </div>
      )}

      {tab === 'audit' && (
        <div style={panel}>
          <h2>Compliance audit trail</h2>

          <p>
            Restricted to Auditor and SuperAdmin roles.
          </p>

          {audit.map(a => (
            <p key={a.log_id}>
              {String(a.created_at)} · {a.action_taken}
              {' · '}
              {a.details}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
