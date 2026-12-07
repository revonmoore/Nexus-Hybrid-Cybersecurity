import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../services/database';

/* Live telemetry for the Administration > Metrics tab.
   Latest values per device come from /api/noc/snapshot; history for the chosen device comes from /api/metrics (MySQL network_metrics). */

type Row = { metric_id: number; measured_at: string; availability: number | boolean | null; latency_ms: string | number | null; bandwidth_in_bps: string | number | null; bandwidth_out_bps: string | number | null; cpu_percent: string | number | null; memory_percent: string | number | null; source: string };
type Dev = { device_id: number; hostname: string; ip_address?: string; hardware_type?: string; status?: string; latency_ms: string | number | null; cpu_percent: string | number | null; memory_percent: string | number | null; bandwidth_in_bps: string | number | null; bandwidth_out_bps: string | number | null; measured_at: string | null };

const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const bps = (v: number | null) => (v === null ? '—' : v >= 1e9 ? (v / 1e9).toFixed(2) + ' Gbps' : v >= 1e6 ? (v / 1e6).toFixed(2) + ' Mbps' : v >= 1e3 ? (v / 1e3).toFixed(1) + ' Kbps' : v.toFixed(0) + ' bps');
const ms = (v: number | null) => (v === null ? '—' : v.toFixed(v < 10 ? 1 : 0) + ' ms');
const pct = (v: number | null) => (v === null ? '—' : v.toFixed(0) + '%');
const ago = (iso: string | null) => {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return s < 90 ? s + 's ago' : s < 5400 ? Math.round(s / 60) + ' min ago' : s < 172800 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' days ago';
};
const age = (iso: string | null) => (iso ? (Date.now() - new Date(iso).getTime()) / 1000 : Infinity);
const state = (iso: string | null) => (age(iso) < 180 ? 'live' : iso ? 'stale' : 'none');

function Chart({ title, unit, pts, fmt, color, max }: { title: string; unit: string; pts: { t: number; v: number }[]; fmt: (v: number) => string; color: string; max?: number }) {
  const W = 720, H = 220, L = 74, R = 16, T = 16, B = 34;
  const vs = pts.map(p => p.v);
  const lo = 0, hi = max ?? Math.max(1e-9, ...vs) * 1.15;
  const t0 = pts[0]!.t, t1 = pts[pts.length - 1]!.t || t0 + 1;
  const X = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const Y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(p.v).toFixed(1)).join(' ');
  const area = line + ` L${X(t1).toFixed(1)} ${Y(0)} L${X(t0).toFixed(1)} ${Y(0)} Z`;
  const last = pts[pts.length - 1]!;
  const avg = vs.reduce((a, b) => a + b, 0) / vs.length;
  const tm = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const id = 'g' + title.replace(/\W/g, '');
  return (
    <figure className="mc-chart">
      <figcaption>
        <b>{title}</b>
        <span>now <em style={{ color }}>{fmt(last.v)}</em> · avg {fmt(avg)} · min {fmt(Math.min(...vs))} · max {fmt(Math.max(...vs))}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title} over time`}>
        <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".35" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
        {[0, 0.25, 0.5, 0.75, 1].map(f => { const v = lo + f * (hi - lo); return <g key={f}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="rgba(255,255,255,.09)" /><text x={L - 8} y={Y(v) + 4} textAnchor="end" className="mc-ax">{fmt(v)}</text></g>; })}
        {[0, 0.5, 1].map(f => <text key={f} x={L + f * (W - L - R)} y={H - 10} textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'} className="mc-ax">{tm(t0 + f * (t1 - t0))}</text>)}
        <path d={area} fill={`url(#${id})`} />
        <path d={line} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={X(last.t)} cy={Y(last.v)} r="4.5" fill={color} />
      </svg>
      <small>{pts.length} readings · {unit}</small>
    </figure>
  );
}

export default function MetricsCenter({ devices }: { devices: { device_id: number; hostname: string }[] }) {
  const [snap, setSnap] = useState<Dev[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const picked = useRef(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [err, setErr] = useState('');
  const [at, setAt] = useState('');
  const [, tick] = useState(0);

  const loadSnap = useCallback(async () => {
    try { const s = await api('/noc/snapshot'); setSnap(s.devices ?? []); setAt(new Date().toLocaleTimeString()); } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void loadSnap(); const t = setInterval(() => { void loadSnap(); tick(x => x + 1); }, 10000); return () => clearInterval(t); }, [loadSnap]);

  const list = useMemo(() => {
    const byId = new Map(snap.map(d => [d.device_id, d]));
    const all: Dev[] = devices.map(d => byId.get(d.device_id) ?? { device_id: d.device_id, hostname: d.hostname, latency_ms: null, cpu_percent: null, memory_percent: null, bandwidth_in_bps: null, bandwidth_out_bps: null, measured_at: null });
    return all.sort((a, b) => (b.measured_at ? new Date(b.measured_at).getTime() : 0) - (a.measured_at ? new Date(a.measured_at).getTime() : 0));
  }, [snap, devices]);

  useEffect(() => { if (!picked.current && list.length) setSel(list[0]!.device_id); }, [list]);

  useEffect(() => {
    if (sel === null) return;
    let live = true;
    const go = () => api('/metrics?device_id=' + sel).then(d => { if (live) { setRows(Array.isArray(d.rows) ? d.rows : []); setErr(''); } }).catch(e => { if (live) { setRows([]); setErr((e as Error).message); } });
    void go(); const t = setInterval(go, 10000);
    return () => { live = false; clearInterval(t); };
  }, [sel]);

  const cur = list.find(d => d.device_id === sel);
  const asc = useMemo(() => [...rows].sort((a, b) => new Date(a.measured_at).getTime() - new Date(b.measured_at).getTime()), [rows]);
  const series = (f: (r: Row) => number | null) => asc.map(r => ({ t: new Date(r.measured_at).getTime(), v: f(r) })).filter((p): p is { t: number; v: number } => p.v !== null);
  const lat = series(r => num(r.latency_ms)), cpu = series(r => num(r.cpu_percent)), mem = series(r => num(r.memory_percent)), bin = series(r => num(r.bandwidth_in_bps)), bout = series(r => num(r.bandwidth_out_bps));
  const latest = rows[0];
  const up = rows.filter(r => r.availability !== null);
  const avail = up.length ? (up.filter(r => Number(r.availability) === 1).length / up.length) * 100 : null;
  const s = state(latest?.measured_at ?? null);
  const nLive = list.filter(d => state(d.measured_at) === 'live').length;

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <div className="ad-kpis">
        <div><span>Reporting now</span><b className={nLive ? 'ad-good' : 'ad-bad'}>{nLive}</b><small>of {list.length} devices sent a reading in the last 3 min</small></div>
        <div><span>With history</span><b>{list.filter(d => d.measured_at).length}</b><small>devices have stored measurements</small></div>
        <div><span>No data</span><b>{list.filter(d => !d.measured_at).length}</b><small>nothing is measuring these yet</small></div>
        <div><span>Last check</span><b style={{ fontSize: 22 }}>{at || '…'}</b><small>refreshes every 10 s</small></div>
      </div>

      <section className="ad-card">
        <h2>Monitored devices</h2>
        <p>Latest reading from each device. Click a row to see its history below. Devices that nothing is measuring are listed last.</p>
        <div style={{ overflow: 'auto', maxHeight: 420 }}>
          <table>
            <thead><tr>{['Device', 'State', 'Latency', 'CPU', 'Memory', 'Download', 'Upload', 'Last reading'].map(x => <th key={x}>{x}</th>)}</tr></thead>
            <tbody>
              {list.map(d => {
                const st = state(d.measured_at);
                return (
                  <tr key={d.device_id} className={'mc-row' + (d.device_id === sel ? ' on' : '')} onClick={() => { picked.current = true; setSel(d.device_id); }}>
                    <td><b>{d.hostname}</b></td>
                    <td><span className={'ad-pill ' + (st === 'live' ? 'ad-online' : st === 'stale' ? 'ad-warning' : '')}>{st === 'none' ? 'no data' : st}</span></td>
                    <td className="ad-num">{ms(num(d.latency_ms))}</td>
                    <td className="ad-num">{pct(num(d.cpu_percent))}</td>
                    <td className="ad-num">{pct(num(d.memory_percent))}</td>
                    <td className="ad-num">{bps(num(d.bandwidth_in_bps))}</td>
                    <td className="ad-num">{bps(num(d.bandwidth_out_bps))}</td>
                    <td className="ad-nowrap">{ago(d.measured_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ad-card">
        <div className="mc-head">
          <div>
            <h2>{cur ? cur.hostname : 'Device history'} {latest && <span className={'ad-pill ' + (s === 'live' ? 'ad-online' : 'ad-warning')} style={{ marginLeft: 8 }}>{s}</span>}</h2>
            <p>History from MySQL, newest 200 readings. Source: {latest ? <b>{latest.source.toUpperCase()}</b> : '—'}{latest?.source === 'demo' ? ' (demo readings are not live)' : ''}.</p>
          </div>
          <label className="ad-f" style={{ maxWidth: 320 }}><span>Device</span>
            <select value={sel ?? ''} onChange={e => { picked.current = true; setSel(Number(e.target.value)); }}>
              {list.map(d => <option key={d.device_id} value={d.device_id}>{d.hostname}{state(d.measured_at) === 'live' ? '  ● live' : d.measured_at ? '' : '  (no data)'}</option>)}
            </select>
          </label>
        </div>
        {err && <div role="alert" className="ad-alert">Metrics API error: {err}</div>}

        {rows.length === 0 ? (
          <p className="ad-empty">No measurements are stored for this device. Pick a device marked live above. Latency comes from the ping monitor; bandwidth and memory come from the sensor on this PC.</p>
        ) : (
          <>
            <div className="ad-kpis" style={{ marginBottom: 18 }}>
              <div><span>Latency</span><b>{ms(num(latest!.latency_ms))}</b></div>
              <div><span>Availability</span><b className={avail === null ? '' : avail >= 99 ? 'ad-good' : 'ad-bad'}>{avail === null ? '—' : avail.toFixed(1) + '%'}</b><small>over {up.length} checks</small></div>
              <div><span>CPU</span><b>{pct(num(latest!.cpu_percent))}</b></div>
              <div><span>Memory</span><b>{pct(num(latest!.memory_percent))}</b></div>
              <div><span>Download</span><b style={{ fontSize: 22 }}>{bps(num(latest!.bandwidth_in_bps))}</b></div>
              <div><span>Upload</span><b style={{ fontSize: 22 }}>{bps(num(latest!.bandwidth_out_bps))}</b></div>
              <div><span>Last reading</span><b style={{ fontSize: 22 }}>{ago(latest!.measured_at)}</b></div>
            </div>
            <div className="mc-grid">
              {lat.length > 1 && <Chart title="Latency" unit="milliseconds" pts={lat} fmt={v => v.toFixed(v < 10 ? 1 : 0) + ' ms'} color="#38e8d0" />}
              {bin.length > 1 && <Chart title="Download" unit="bits per second" pts={bin} fmt={bps} color="#ffb86b" />}
              {bout.length > 1 && <Chart title="Upload" unit="bits per second" pts={bout} fmt={bps} color="#c792ea" />}
              {cpu.length > 1 && <Chart title="CPU" unit="percent" pts={cpu} fmt={v => v.toFixed(0) + '%'} color="#ff7a90" max={100} />}
              {mem.length > 1 && <Chart title="Memory" unit="percent" pts={mem} fmt={v => v.toFixed(0) + '%'} color="#82aaff" max={100} />}
            </div>
            {!lat.length && !bin.length && !cpu.length && !mem.length && <p className="ad-empty">This device only reports whether it is up or down, so there are no charts to draw.</p>}
          </>
        )}
      </section>
    </div>
  );
}
