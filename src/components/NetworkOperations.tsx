import UnifiedThreatStatus from "./UnifiedThreatStatus";
import React, { useEffect, useState } from 'react';
import { api } from '../services/database';
import MetricsCenter from './MetricsCenter';
import { AuthorityBanner, UsersTab, RolesTab, SystemTab, useMe } from './AdminCenter';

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

const F = ({ l, children }: { l: string; children: React.ReactNode }) => (
  <label className="ad-f"><span>{l}</span>{children}</label>
);

const TAB_INFO: Record<string, [string, string, string]> = {
  overview: ['Overview', '◉', 'Health of devices, alerts and tickets at a glance.'],
  users: ['Users', '☻', 'Control who can sign in and what each account is allowed to do.'],
  roles: ['Roles', '⚿', 'What each role can and cannot do on this site.'],
  devices: ['Devices', '▤', 'Register network devices and review the managed device list.'],
  topology: ['Topology', '⌬', 'Link devices together and review how they connect.'],
  incidents: ['Incidents', '⚠', 'Search, export and record security incidents.'],
  metrics: ['Metrics', '≋', 'Latency, CPU and bandwidth history for each device.'],
  policies: ['Policies', '⛨', 'Write firewall and scan rules for review before anyone applies them.'],
  audit: ['Audit', '☰', 'A record of who changed what and when.'],
  system: ['System', '⛭', 'Service health, stored records and background job status.'],
};

const panel: React.CSSProperties = {
  background: 'rgba(8,14,34,.78)',
  border: '1px solid rgba(255,255,255,.1)',
  borderTop: '2px solid var(--primary)',
  borderRadius: 14,
  padding: '22px 24px',
  backdropFilter: 'blur(18px)',
  marginBottom: 20,
};

const field: React.CSSProperties = {
  background: '#0a1228',
  border: '1px solid rgba(255,255,255,.2)',
  borderRadius: 8,
  padding: '10px 12px',
  color: '#f0f6ff',
  minWidth: 150,
  fontSize: 'inherit',
};

const button: React.CSSProperties = {
  ...field,
  cursor: 'pointer',
  color: 'var(--primary)',
  borderColor: 'var(--primary)',
  fontWeight: 700,
  padding: '10px 18px',
};

export default function NetworkOperations() {
  const [tab, setTab] = useState('overview');
  const me = useMe();
  const isAdmin = me?.role === 'SuperAdmin';
  const [rmId, setRmId] = useState<number | null>(null);
  const [overview, setOverview] = useState<any>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [links, setLinks] = useState<any[]>([]);
  const [policies, setPolicies] = useState<any[]>([]);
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
        maxWidth: '100%',
        margin: '0 auto',
        padding: '4px 0 30px',
        color: '#e5edfc',
        fontFamily: 'var(--font-body)',
      }}
    >
      <header className="ad-top">
        <h1>Administration</h1>
        <p>
          Manage devices, incidents and security policies, and read the audit trail. Each record is labeled demo, manual or live, and an unknown status does not mean a device is online. Tickets are handled in the Tickets tab.
        </p>
      </header>

      <AuthorityBanner me={me} />

      <nav className="ad-tabs" aria-label="Administration sections">
        {Object.keys(TAB_INFO).map(x => (
          <button
            key={x}
            className={'ad-tab' + (tab === x ? ' on' : '')}
            aria-current={tab === x ? 'page' : undefined}
            onClick={() => setTab(x)}
          >
            <i>{TAB_INFO[x]![1]}</i>
            {TAB_INFO[x]![0]}
          </button>
        ))}
      </nav>
      <p className="ad-desc">{TAB_INFO[tab]?.[2]}</p>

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
        <div style={{ display: 'grid', gap: 20 }}>
          <div style={panel}>
            <UnifiedThreatStatus />
          </div>

          <section className="ad-card">
            <div className="ad-card-head">
              <div>
                <h2>Network health</h2>
                <p>Device data is read from MySQL. Automatic device discovery is not enabled by default.</p>
              </div>
              <button className="ad-btn" onClick={load}>Refresh now</button>
            </div>
            <div className="ad-kpis">
              {Object.entries(overview?.counts || {}).map(([k, v]) => (
                <div key={k}>
                  <span>{k.replace(/([A-Z])/g, ' $1')}</span>
                  <b className={/online/i.test(k) && Number(v) > 0 ? 'ad-good' : ''}>{String(v)}</b>
                </div>
              ))}
            </div>
          </section>

          <section className="ad-card">
            <div className="ad-card-head">
              <div>
                <h2>Security warning feed</h2>
                <p>Reported incidents, not independently verified attacks. Demo and manual events are not live detection.</p>
              </div>
              <button className="ad-btn" onClick={() => setTab('incidents')}>Open incident explorer</button>
            </div>
            {recentAlerts.length ? (
              <table>
                <thead><tr>{['Severity', 'Rule', 'Source IP', 'Origin'].map(x => <th key={x}>{x}</th>)}</tr></thead>
                <tbody>
                  {recentAlerts.map(i => (
                    <tr key={i.incident_id}>
                      <td><span className={'ad-pill ' + (i.severity_level === 'Critical' ? 'ad-offline' : 'ad-warning')}>{i.severity_level}</span></td>
                      <td>{i.signature_rule}</td>
                      <td className="ad-num">{i.source_ip || 'Unknown'}</td>
                      <td><span className="ad-pill">{i.source || 'unknown'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="ad-empty">No critical or warning incidents reported.</p>
            )}
          </section>
        </div>
      )}

      {tab === 'users' && <UsersTab me={me} />}
      {tab === 'roles' && <RolesTab me={me} />}
      {tab === 'system' && <SystemTab me={me} />}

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
              <F l="Hostname"><input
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
              /></F>

              <F l="IP address"><input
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
              /></F>

              <F l="Type"><select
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
              </select></F>

              <F l="Vendor"><input
                style={field}
                placeholder="Vendor"
                value={form.vendor}
                onChange={e =>
                  setForm({
                    ...form,
                    vendor: e.target.value,
                  })
                }
              /></F>

              <F l="Location"><input
                style={field}
                placeholder="Location"
                value={form.location}
                onChange={e =>
                  setForm({
                    ...form,
                    location: e.target.value,
                  })
                }
              /></F>

              <button style={button}>Save device</button>
            </form>

            <small>
              Saving requires a SecurityAnalyst or SuperAdmin
              account. Guests are read-only.
            </small>
          </div>

          <div style={panel}>
            <h2>Managed devices ({devices.length})</h2>

            <div style={{ overflow: 'auto', maxHeight: 600 }}>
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
                      ...(isAdmin ? ['Actions'] : []),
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
                        >
                          {i === 5 ? <span className={'ad-pill ad-' + String(v ?? 'unknown').toLowerCase()}>{v ?? 'Unknown'}</span> : (v ?? '—')}
                        </td>
                      ))}
                      {isAdmin && (
                        <td className="ad-nowrap">
                          {rmId === d.device_id ? (
                            <>
                              <button className="ad-btn ad-danger" onClick={async () => {
                                setError(''); setMessage('');
                                try { await api('/devices/' + d.device_id, { method: 'DELETE' }); setMessage(d.hostname + ' removed.'); setRmId(null); await load(); }
                                catch (e) { setError((e as Error).message); }
                              }}>Confirm remove</button>{' '}
                              <button className="ad-btn" onClick={() => setRmId(null)}>Cancel</button>
                            </>
                          ) : (
                            <button className="ad-btn" onClick={() => setRmId(d.device_id)}>Remove</button>
                          )}
                        </td>
                      )}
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
            <F l="From device"><select name="source_device_id" style={field}>
              {devices.map(d => (
                <option
                  key={d.device_id}
                  value={d.device_id}
                >
                  {d.hostname}
                </option>
              ))}
            </select></F>

            <F l="To device"><select name="target_device_id" style={field}>
              {devices.map(d => (
                <option
                  key={d.device_id}
                  value={d.device_id}
                >
                  {d.hostname}
                </option>
              ))}
            </select></F>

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
            <F l="Severity"><select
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
            </select></F>

            <F l="Signature or rule"><input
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
            /></F>

            <F l="Source IP"><input
              style={field}
              placeholder="Source IP"
              value={incident.source_ip}
              onChange={e =>
                setIncident({
                  ...incident,
                  source_ip: e.target.value,
                })
              }
            /></F>

            <F l="Event code"><input
              style={field}
              placeholder="Event code"
              value={incident.event_code}
              onChange={e =>
                setIncident({
                  ...incident,
                  event_code: e.target.value,
                })
              }
            /></F>

            <F l="Target port"><input
              style={field}
              placeholder="Target port"
              value={incident.target_port}
              onChange={e =>
                setIncident({
                  ...incident,
                  target_port: e.target.value,
                })
              }
            /></F>

            <button style={button}>Save incident</button>
          </form>
        </div>
      )}

      {tab === 'metrics' && <MetricsCenter devices={devices} />}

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
            <F l="Policy name"><input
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
            /></F>

            <F l="Type"><select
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
            </select></F>

            <F l="Target"><input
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
            /></F>

            <button style={button}>Save draft</button>
          </form>

          <h3>Saved drafts ({policies.length})</h3>
          {policies.length === 0 ? (
            <p className="ad-empty">No policy drafts yet. Add one above.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table width="100%">
                <thead>
                  <tr>
                    {['Policy', 'Type', 'Target', 'Status', 'Enabled'].map(x => (
                      <th key={x} align="left">{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {policies.map(p => (
                    <tr key={p.policy_id}>
                      <td>{p.policy_name}</td>
                      <td>{p.policy_type}</td>
                      <td>{p.target}</td>
                      <td><span className="ad-pill ad-draft">{p.application_status}</span></td>
                      <td>
                        {isAdmin ? (
                          <button className={'ad-switch' + (p.enabled ? ' on' : '')} role="switch" aria-checked={!!p.enabled} aria-label={'Enable ' + p.policy_name}
                            onClick={async () => {
                              setError(''); setMessage('');
                              try { await api('/policies/' + p.policy_id, { method: 'PATCH', body: JSON.stringify({ enabled: !p.enabled }) }); setPolicies((await api('/policies')).rows); setMessage(p.policy_name + (p.enabled ? ' switched off.' : ' switched on.') + ' Stored only; nothing is pushed to equipment.'); }
                              catch (e) { setError((e as Error).message); }
                            }}><i /></button>
                        ) : (
                          <span className={'ad-pill ' + (p.enabled ? 'ad-online' : '')}>{p.enabled ? 'On' : 'Off'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}


      {tab === 'audit' && (
        <div style={panel}>
          <h2>Compliance audit trail</h2>

          <p>
            Restricted to Auditor and SuperAdmin roles.
          </p>

          {audit.length === 0 ? (
            <p className="ad-empty">No audit entries to show. Sign in as an Auditor or SuperAdmin to read the trail.</p>
          ) : (
            <div style={{ overflow: 'auto', maxHeight: 620 }}>
              <table width="100%">
                <thead>
                  <tr>
                    {['When', 'Action', 'Details'].map(x => (
                      <th key={x} align="left">{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {audit.map(a => (
                    <tr key={a.log_id}>
                      <td className="ad-nowrap">{String(a.created_at).replace('T', ' ').replace(/\.\d+Z$/, ' UTC')}</td>
                      <td>{a.action_taken}</td>
                      <td>{a.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
