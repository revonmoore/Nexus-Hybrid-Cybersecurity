import { useCallback, useEffect, useRef, useState } from "react";
import { asset } from "./base";
import "./monitor.css";
import { HowItWorks } from "./Hud";
import PageHero from "./PageHero";
import NetTopo from "./NetTopo";

type Level = "ok" | "warn" | "bad" | "na";
type Sample = { t: number; ms: number | null };
type Alert = { t: number; level: Level; text: string; key: string };
type Svc = { name: string; path: string; json: boolean; ms: number | null; level: Level; note: string };
type Test = { min: number; avg: number; max: number; jitter: number; loss: number; sent: number; mbps: number | null; note: string; at: number };
type NetInfo = { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean };
type Traffic = { requests: number; bytes: number; byType: Record<string, { n: number; bytes: number }>; byProto: Record<string, number> };

const SERVICES: { name: string; path: string; json: boolean }[] = [
  { name: "Web application", path: asset("/index.html"), json: false },
  { name: "Botnet detection data", path: asset("/research-data/botnet/results.json"), json: true },
  { name: "DoS / DDoS detection data", path: asset("/research-data/ddos/ddos_results.json"), json: true },
  { name: "Model comparison data", path: asset("/research-data/model-comparison/model_comparison.json"), json: true },
  { name: "Backend API (sign-in, device database)", path: "/api/health", json: true },
  { name: "Speed-test file", path: asset("/speedtest/payload.bin"), json: false },
  { name: "Sign-in service", path: "/api/auth/me", json: false },
  { name: "Network Operations API", path: "/api/noc/traffic", json: false },
];

async function ping(): Promise<number | null> {
  const t0 = performance.now();
  try {
    await fetch(asset(`/index.html?ping=${Math.random().toString(36).slice(2)}`), { method: "HEAD", cache: "no-store" });
    return performance.now() - t0;
  } catch {
    return null;
  }
}
const fmt = (n: number | null, d = 0) => (n == null || Number.isNaN(n) ? "--" : n.toFixed(d));
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour12: false });
const kb = (b: number) => (b >= 1048576 ? (b / 1048576).toFixed(2) + " MB" : (b / 1024).toFixed(1) + " KB");

export function Spark({ data, color, unit, max }: { data: (number | null)[]; color: string; unit: string; max?: number }) {
  const W = 560, H = 150, P = 28;
  const vals = data.filter((v): v is number => v != null);
  const top = Math.max(max ?? 0, ...vals, 1) * 1.15;
  const x = (i: number) => P + (i * (W - P - 6)) / Math.max(data.length - 1, 1);
  const y = (v: number) => H - 18 - (v / top) * (H - 30);
  let d = "", area = "", seg: number[] = [];
  const flush = () => { if (seg.length > 1) area += `M${x(seg[0]!).toFixed(1)},${H - 18} ` + seg.map((i) => `L${x(i).toFixed(1)},${y(data[i] as number).toFixed(1)}`).join(" ") + ` L${x(seg[seg.length - 1]!).toFixed(1)},${H - 18} Z `; seg = []; };
  data.forEach((v, i) => { if (v != null) { d += `${d && data[i - 1] != null ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)} `; seg.push(i); } else flush(); });
  flush();
  const gid = "sg" + color.replace("#", "");
  const li = data.length - 1; const lv = data[li];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Live chart in ${unit}`}>
      <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".38" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      {[0, 0.5, 1].map((f) => (
        <g key={f}><line x1={P} x2={W - 6} y1={y(top * f / 1.15)} y2={y(top * f / 1.15)} stroke="#2a3a66" strokeDasharray="3 5" />
          <text x={2} y={y(top * f / 1.15) + 3}>{Math.round(top * f / 1.15)}</text></g>
      ))}
      {area && <path d={area} fill={`url(#${gid})`} />}
      {d && <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" style={{ filter: `drop-shadow(0 0 5px ${color})` }} />}
      {lv != null && <><circle cx={x(li)} cy={y(lv)} r={9} fill={color} opacity=".18"><animate attributeName="r" values="4;11;4" dur="2s" repeatCount="indefinite" /></circle><circle cx={x(li)} cy={y(lv)} r={3.5} fill={color} /></>}
      {data.map((v, i) => v == null ? <circle key={i} cx={x(i)} cy={H - 18} r={3} fill="#ef4444" /> : null)}
      <text x={W - 6} y={H - 4} textAnchor="end">{unit}</text>
    </svg>
  );
}

export default function MonitorHome({ go, ops = false }: { go: (id: string) => void; ops?: boolean }) {
  const [online, setOnline] = useState<boolean>(navigator.onLine);
  const [lat, setLat] = useState<Sample[]>([]);
  const [bytesSeries, setBytesSeries] = useState<number[]>([]);
  const [traffic, setTraffic] = useState<Traffic>({ requests: 0, bytes: 0, byType: {}, byProto: {} });
  const [svcs, setSvcs] = useState<Svc[]>(SERVICES.map((s) => ({ ...s, ms: null, level: "na" as Level, note: "Not checked yet" })));
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [test, setTest] = useState<Test | null>(null);
  const [running, setRunning] = useState(false);
  const [model, setModel] = useState<{ best: string; rows: number; bots: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [probeN, setProbeN] = useState(0);
  const trafficRef = useRef<Traffic>({ requests: 0, bytes: 0, byType: {}, byProto: {} });
  const pathRef = useRef<Record<string, { n: number; ms: number; max: number; bytes: number }>>({});
  const [paths, setPaths] = useState<Record<string, { n: number; ms: number; max: number; bytes: number }>>({});
  const lastKey = useRef<Record<string, boolean>>({});
  const conn = (navigator as unknown as { connection?: NetInfo }).connection;

  const addAlert = useCallback((key: string, level: Level, text: string) => {
    setAlerts((a) => [{ t: Date.now(), level, text, key }, ...a].slice(0, 40));
  }, []);
  const raise = useCallback((key: string, on: boolean, level: Level, text: string) => {
    if (on && !lastKey.current[key]) addAlert(key, level, text);
    if (!on && lastKey.current[key]) addAlert(key + "-clear", "ok", "Recovered: " + text);
    lastKey.current[key] = on;
  }, [addAlert]);

  // online/offline
  useEffect(() => {
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener("online", up); window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);
  useEffect(() => { raise("offline", !online, "bad", "Browser reports no network connection"); }, [online, raise]);

  // live latency + observed traffic, every 2 s
  useEffect(() => {
    try { performance.setResourceTimingBufferSize(1500); } catch { /* ignore */ }
    let stop = false;
    const tick = async () => {
      const ms = await ping();
      if (stop) return;
      setNow(Date.now());
      setLat((l) => [...l, { t: Date.now(), ms }].slice(-45));
      setProbeN((n) => n + 1);
      raise("loss", ms == null, "bad", "Latency probe failed (no reply from site)");
      if (ms != null) raise("slow", ms > 250, "warn", `High latency: ${ms.toFixed(0)} ms (limit 250 ms)`);
      const entries = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
      let add = 0;
      const tr = trafficRef.current;
      for (const e of entries) {
        const size = e.transferSize || e.encodedBodySize || 0;
        if (!e.name.includes("/speedtest/")) add += size; tr.requests += 1; tr.bytes += size;
        const ty = e.initiatorType || "other";
        tr.byType[ty] = tr.byType[ty] || { n: 0, bytes: 0 };
        tr.byType[ty].n += 1; tr.byType[ty].bytes += size;
        const pr = e.nextHopProtocol || "unknown";
        tr.byProto[pr] = (tr.byProto[pr] || 0) + 1;
        if (!e.name.includes("/speedtest/")) { let key = e.name; try { const u = new URL(e.name); key = u.pathname; } catch { /* keep raw name */ }
          const ps = pathRef.current; const cur = ps[key] ?? { n: 0, ms: 0, max: 0, bytes: 0 }; cur.n += 1; cur.ms += e.duration; cur.max = Math.max(cur.max, e.duration); cur.bytes += size; ps[key] = cur; }
      }
      performance.clearResourceTimings();
      setTraffic({ requests: tr.requests, bytes: tr.bytes, byType: { ...tr.byType }, byProto: { ...tr.byProto } });
      { const ks = Object.keys(pathRef.current); if (ks.length > 80) for (const k of ks.slice(0, ks.length - 80)) delete pathRef.current[k]; setPaths({ ...pathRef.current }); }
      setBytesSeries((b) => [...b, add / 1024].slice(-45));
    };
    tick();
    const id = window.setInterval(tick, 2000);
    return () => { stop = true; window.clearInterval(id); };
  }, [raise]);

  const checkServices = useCallback(async () => {
    const out: Svc[] = [];
    for (const s of SERVICES) {
      const t0 = performance.now();
      try {
        const soft = s.path.startsWith("/api") || s.path.includes("/speedtest/");
        const r = await fetch(`${s.path}?chk=${Date.now()}`, { cache: "no-store", method: s.path.includes("/speedtest/") ? "HEAD" : "GET" });
        const ms = performance.now() - t0;
        const ct = r.headers.get("content-type") || "";
        const isJson = ct.includes("json");
        if ((r.status === 401 || r.status === 403) && s.path.startsWith("/api")) out.push({ ...s, ms, level: "ok", note: r.status === 403 ? "Responding (admin only, as designed)" : "Responding (sign-in required, as designed)" });
        else if (r.ok && (!s.json || isJson)) out.push({ ...s, ms, level: ms > 800 ? "warn" : "ok", note: ms > 800 ? "Slow response" : "Responding" });
        else out.push({ ...s, ms, level: soft ? "na" : "bad", note: soft ? "Starts when the API is running" : `Unexpected reply (${r.status})` });
      } catch {
        out.push({ ...s, ms: null, level: s.path.startsWith("/api") || s.path.includes("/speedtest/") ? "na" : "bad", note: "No reply" });
      }
    }
    setSvcs(out);
    out.filter((o) => o.level === "bad").forEach((o) => raise("svc-" + o.name, true, "bad", `${o.name}: ${o.note}`));
  }, [raise]);
  useEffect(() => { checkServices(); const id = window.setInterval(checkServices, 30000); return () => window.clearInterval(id); }, [checkServices]);

  useEffect(() => {
    fetch(asset("/research-data/model-comparison/model_comparison.json")).then((r) => r.json())
      .then((m) => setModel({ best: m.best_model, rows: m.rows, bots: m.bot_rows })).catch(() => setModel(null));
  }, []);

  const runTest = async () => {
    setRunning(true);
    const rtts: number[] = []; let lost = 0; const N = 20;
    for (let i = 0; i < N; i++) { const m = await ping(); if (m == null) lost++; else rtts.push(m); }
    let jitter = 0;
    for (let i = 1; i < rtts.length; i++) jitter += Math.abs(rtts[i] - rtts[i - 1]);
    jitter = rtts.length > 1 ? jitter / (rtts.length - 1) : 0;
    let mbps: number | null = null; let note = "Download measured against this site's server.";
    try {
      const t0 = performance.now();
      const r = await fetch(asset(`/speedtest/payload.bin?r=${Math.random()}`), { cache: "no-store" });
      const buf = await r.arrayBuffer();
      const sec = (performance.now() - t0) / 1000;
      if (buf.byteLength > 1_000_000) mbps = (buf.byteLength * 8) / sec / 1e6;
      else note = "Speed test file was not found on this host, so only latency was measured.";
    } catch { note = "Download test failed (connection dropped)."; }
    const avg = rtts.length ? rtts.reduce((a, b) => a + b, 0) / rtts.length : 0;
    setTest({ min: rtts.length ? Math.min(...rtts) : 0, avg, max: rtts.length ? Math.max(...rtts) : 0, jitter, loss: (lost / N) * 100, sent: N, mbps, note, at: Date.now() });
    setRunning(false);
  };

  // link quality score derived from measured values
  const okLat = lat.filter((s) => s.ms != null).map((s) => s.ms as number);
  const avgLat = okLat.length ? okLat.reduce((a, b) => a + b, 0) / okLat.length : null;
  const liveLoss = lat.length ? (lat.filter((s) => s.ms == null).length / lat.length) * 100 : 0;
  let jit = 0;
  for (let i = 1; i < okLat.length; i++) jit += Math.abs(okLat[i] - okLat[i - 1]);
  jit = okLat.length > 1 ? jit / (okLat.length - 1) : 0;
  const score = !online || avgLat == null ? 0 : Math.max(0, Math.round(100 - Math.min(avgLat / 4, 50) - Math.min(jit, 25) - liveLoss * 2));
  const grade: Level = score >= 80 ? "ok" : score >= 50 ? "warn" : "bad";
  const svcUp = svcs.filter((s) => s.level === "ok").length;
  const svcCheckable = svcs.filter((s) => s.level !== "na").length;
  const overall: Level = !online || svcs.some((s) => s.level === "bad") ? "bad" : grade === "warn" ? "warn" : "ok";
  const label = { ok: "All systems operational", warn: "Degraded performance", bad: "Attention needed", na: "Checking" }[overall];
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const types = Object.entries(traffic.byType).sort((a, b) => b[1].bytes - a[1].bytes);
  const maxB = Math.max(1, ...types.map(([, v]) => v.bytes));
  const TT_COL = ["#00d8c8", "#9b5de5", "#f5a524", "#ef476f", "#4cc9f0", "#8ac926"]; const totB = Math.max(1, types.reduce((a, [, v]) => a + v.bytes, 0)); const protoTot = Math.max(1, Object.values(traffic.byProto).reduce((a, b) => a + b, 0));
  // alert rules with their live readings (all from this page's own probes)
  const lastMs = lat.length ? lat[lat.length - 1]!.ms : null; const lostN = lat.filter((x) => x.ms == null).length;
  const svcDown = svcs.filter((x) => x.level === "bad").length, svcN = svcs.filter((x) => x.level !== "na").length;
  const rules: { name: string; limit: string; now: string; level: Level }[] = [
    { name: "Latency", limit: "above 250 ms", now: lastMs == null ? "no reply" : lastMs.toFixed(0) + " ms", level: lastMs == null ? "bad" : lastMs > 250 ? "warn" : "ok" },
    { name: "Lost probes", limit: "any lost probe", now: lat.length ? `${lostN} of ${lat.length} lost` : "waiting", level: lostN ? "bad" : "ok" },
    { name: "Services", limit: "any service down", now: svcN ? `${svcUp} of ${svcN} up` : "checking", level: svcDown ? "bad" : "ok" },
  ];
  const allClear = rules.every((r) => r.level === "ok");
  const slow = Object.entries(paths).map(([k, v]) => ({ k, n: v.n, avg: v.ms / v.n, max: v.max })).sort((a, b) => b.avg - a.avg).slice(0, 5);

  return (
    <div className="nm">
      <PageHero title="Network Monitor" sub="Scanning link, signal quality and traffic in real time from this browser, with every service check reported as measured." />
      <div className="nm-bar nm-bar-slim"><div className="nm-bar-r"><div className="nm-state"><span className={`nm-dot ${overall}`} />{label}<span style={{ color: "var(--mut)", fontWeight: 400 }}>· {clock(now)}</span></div></div></div>
      <div className="nm-tabs">
        {[["nm-over", "Overview"], ["nm-test", "Connection Test"], ["nm-live", "Live Traffic"], ["nm-svc", "Service Health"], ["nm-alerts", "Alerts"], ["nm-det", "Threat Detection"]].map(([id, t]) => (
          <a key={id} onClick={() => jump(id)}>{t}</a>
        ))}
      </div>
      <div className="nm-wrap">
        <div className="nm-card nm-noc">
          <div className="nm-scan" />
          <h2>Live topology</h2>
          <div className="sub">Every node is a real check from this browser. White dots are your actual latency probes travelling out and back. Click a node for details, or run a what-if outage to see what would be affected.</div>
          <NetTopo online={online} svcs={svcs} probeN={probeN} probeMs={lat.length ? lat[lat.length - 1]!.ms : null} kb={bytesSeries.length ? bytesSeries[bytesSeries.length - 1]! : 0}
            onFault={(text, level) => addAlert("sim-" + Date.now(), level, text)} />
        </div>
        <HowItWorks scene="flood" cfg={{ story: "latency", unit: "LATENCY (MS)", base: 14, peak: 330, limit: 250 }} steps={[{ label: "Probe", text: "Your browser sends a tiny request to the site every 2 seconds." }, { label: "Reply", text: "The server answers. The round-trip time is the latency." }, { label: "Measure", text: "Jitter and lost probes are calculated from recent samples." }, { label: "Score", text: "Latency, jitter and loss become a 0 to 100 link quality score." }, { label: "Alert", text: "If a limit is crossed, an alert is raised automatically.", bad: true }]} />
        <div className="nm-kpis" id="nm-over">
          <div className="nm-kpi"><div className="l">Link status</div><div className="v">{online ? "Online" : "Offline"}</div><div className="s">{conn?.effectiveType ? `Browser reports ${conn.effectiveType} network` : "Browser network type not exposed"}</div></div>
          <div className="nm-kpi"><div className="l">Latency</div><div className="v">{fmt(okLat.length ? okLat[okLat.length - 1] : null)}<span>ms</span></div><div className="s">avg {fmt(avgLat)} ms · jitter {fmt(jit, 1)} ms</div></div>
          <div className="nm-kpi"><div className="l">Packet loss (probes)</div><div className="v">{fmt(liveLoss, 1)}<span>%</span></div><div className="s">{lat.length} probes in this session window</div></div>
          <div className="nm-kpi"><div className="l">Link quality</div><div className="v">{score}<span>/ 100</span></div><div className="s">Derived from latency, jitter and loss</div></div>
          <div className="nm-kpi"><div className="l">Services up</div><div className="v">{svcUp}<span>/ {svcCheckable}</span></div><div className="s">Checked every 30 s</div></div>
          <div className="nm-kpi"><div className="l">Data seen by this browser</div><div className="v">{kb(traffic.bytes)}</div><div className="s">{traffic.requests} requests since opening</div></div>
        </div>

        <div className="nm-grid2" id="nm-test">
          <div className="nm-card">
            <h2>Connection test</h2>
            <div className="sub">Sends 20 probes to measure latency, jitter and loss, then downloads a 2 MB file to measure speed.</div>
            <div className="nm-row"><button className="nm-btn" disabled={running} onClick={runTest}>{running ? "Testing…" : "Run connection test"}</button>
              {test && <span style={{ fontSize: 16, color: "var(--mut)" }}>Last run {clock(test.at)}</span>}</div>
            {test && (
              <table style={{ marginTop: 14 }}><tbody>
                <tr><td>Latency (min / avg / max)</td><td>{fmt(test.min)} / {fmt(test.avg)} / {fmt(test.max)} ms</td></tr>
                <tr><td>Jitter</td><td>{fmt(test.jitter, 1)} ms</td></tr>
                <tr><td>Packet loss</td><td>{fmt(test.loss, 0)} % ({Math.round(test.loss * test.sent / 100)} of {test.sent} lost)</td></tr>
                <tr><td>Download speed</td><td>{test.mbps == null ? "not measured" : `${test.mbps.toFixed(1)} Mbps`}</td></tr>
              </tbody></table>
            )}
            <div className="nm-note">{test ? test.note : "Results are measured from this browser to this site, so they reflect your connection to the server, not a whole-internet speed test."}</div>
          </div>
          <div className="nm-card">
            <h2>Signal quality</h2>
            <div className="sub">A browser cannot read Wi-Fi signal strength (dBm), so quality is scored from what it can measure.</div>
            <div className="nm-gauge">
              <svg viewBox="0 0 120 120" width="120" height="120" aria-label={`Link quality ${score} out of 100`}>
                <circle cx="60" cy="60" r="50" fill="none" stroke="#1a2548" strokeWidth="12" />
                <circle cx="60" cy="60" r="50" fill="none" stroke={grade === "ok" ? "#22c55e" : grade === "warn" ? "#f59e0b" : "#ef4444"} strokeWidth="12" strokeLinecap="round"
                  strokeDasharray={`${(score / 100) * 314} 314`} transform="rotate(-90 60 60)" />
                <text x="60" y="66" textAnchor="middle" style={{ fill: "#e6edf7", fontSize: 28, fontWeight: 700 }}>{score}</text>
              </svg>
              <div style={{ fontSize: 17.1, lineHeight: 1.7 }}>
                <div><span className={`pill ${grade}`}>{grade === "ok" ? "Strong" : grade === "warn" ? "Fair" : "Weak"}</span></div>
                <div>Downlink estimate: {conn?.downlink != null ? `${conn.downlink} Mbps` : "not exposed"}</div>
                <div>Browser RTT estimate: {conn?.rtt != null ? `${conn.rtt} ms` : "not exposed"}</div>
                <div>Data saver: {conn?.saveData ? "on" : "off"}</div>
              </div>
            </div>
            <div className="nm-note">Score = 100 minus a latency penalty (up to 50), a jitter penalty (up to 25) and 2 points per percent of lost probes. It is 0 when offline.</div>
          </div>
        </div>

        <div className="nm-grid2" id="nm-live">
          <div className="nm-card"><h2>Live latency</h2><div className="sub">One probe every 2 seconds. Red dots are probes with no reply.</div>
            <Spark data={lat.map((s) => s.ms)} color="#00d8c8" unit="ms" max={100} /></div>
          <div className="nm-card"><h2>Observed traffic</h2><div className="sub">Data this page received in each 2-second window (speed-test file excluded).</div>
            <Spark data={bytesSeries} color="#9b5de5" unit="KB" max={4} /></div>
        </div>

        <div className="nm-grid2">
          <div className="nm-card tt"><h2>Traffic by type</h2><div className="sub">Real requests recorded by this browser (Resource Timing).</div>
            <div className="tt-kpis">
              <div><span>Requests</span><b>{traffic.requests.toLocaleString()}</b></div>
              <div><span>Data received</span><b>{kb(traffic.bytes)}</b></div>
              <div><span>Average size</span><b>{traffic.requests ? kb(traffic.bytes / traffic.requests) : "—"}</b></div>
            </div>
            <div className="tt-stack" aria-label="Share of data by type">{types.map(([k, v], i) => <i key={k} title={`${k}: ${kb(v.bytes)}`} style={{ width: (v.bytes / totB) * 100 + "%", background: TT_COL[i % TT_COL.length] }} />)}</div>
            <table><thead><tr><th>Type</th><th>Requests</th><th>Data</th><th>Share</th></tr></thead><tbody>
              {types.length === 0 && <tr><td colSpan={4} style={{ color: "var(--mut)" }}>Collecting…</td></tr>}
              {types.map(([k, v], i) => (
                <tr key={k}><td><span className="tt-dot" style={{ background: TT_COL[i % TT_COL.length] }} />{k}</td><td>{v.n}</td><td>{kb(v.bytes)}</td><td style={{ width: "34%" }}><div className="nm-bar2"><i style={{ width: `${(v.bytes / maxB) * 100}%` }} /></div></td></tr>
              ))}
            </tbody></table>
            <h3 className="tt-h">Protocols</h3>
            <div className="tt-chips">{Object.entries(traffic.byProto).sort((a, b) => b[1] - a[1]).map(([p, n]) => <span key={p}><b>{p === "unknown" || !p ? "not reported" : p}</b>{Math.round((n / protoTot) * 100)}% <em>({n})</em></span>)}{!Object.keys(traffic.byProto).length && <span>none yet</span>}</div>
            <h3 className="tt-h">Slowest endpoints <small>average response time</small></h3>
            <div className="tt-slow">{slow.map((e) => <div key={e.k}><span title={e.k}>{e.k}</span><em>{e.n}×</em><b>{e.avg.toFixed(0)} ms</b></div>)}{!slow.length && <div><span>Collecting…</span></div>}</div>
          </div>
          <div className="nm-card" id="nm-svc"><h2>Service health</h2><div className="sub">Each service is requested directly and timed.</div>
            <table><thead><tr><th>Service</th><th>Status</th><th>Response</th></tr></thead><tbody>
              {svcs.map((s) => (
                <tr key={s.name}><td>{s.name}<div style={{ fontSize: 14.9, color: "var(--mut)" }}>{s.note}</div></td>
                  <td><span className={`pill ${s.level}`}>{s.level === "ok" ? "UP" : s.level === "bad" ? "DOWN" : s.level === "warn" ? "SLOW" : "N/A"}</span></td>
                  <td>{s.ms == null ? "--" : `${s.ms.toFixed(0)} ms`}</td></tr>
              ))}
            </tbody></table>
            <div className="nm-row" style={{ marginTop: 10 }}><button className="nm-btn ghost" onClick={checkServices}>Check now</button></div>
          </div>
        </div>

        <div className="nm-grid2">
          <div className="nm-card al" id="nm-alerts"><h2>Alerts</h2><div className="sub">Raised automatically when a measurement crosses a limit.</div>
            <div className={"al-banner " + (allClear ? "ok" : "bad")}><i /><div><b>{allClear ? "All clear" : "Attention needed"}</b><span>{allClear ? `${probeN.toLocaleString()} probes checked, none outside its limit` : "A measurement is outside its limit, see the rules below"}</span></div><em>{alerts.length} raised this session</em></div>
            <h3 className="tt-h">Alert rules <small>live readings</small></h3>
            <table><thead><tr><th>Rule</th><th>Limit</th><th>Right now</th><th>Status</th></tr></thead><tbody>
              {rules.map((r) => <tr key={r.name}><td>{r.name}</td><td style={{ color: "var(--mut)" }}>{r.limit}</td><td>{r.now}</td><td><span className={`pill ${r.level}`}>{r.level === "ok" ? "OK" : r.level === "warn" ? "WARN" : "CRIT"}</span></td></tr>)}
            </tbody></table>
            <h3 className="tt-h">Alert history</h3>
            <div className="nm-feed al-feed">
              {alerts.length === 0 && <div className="al-empty">No alerts so far. Anything that crosses a limit appears here with its time.</div>}
              {alerts.map((a, i) => (<div key={a.t + a.key + i}><time>{clock(a.t)}</time><span className={`pill ${a.level}`}>{a.level === "ok" ? "OK" : a.level === "warn" ? "WARN" : "CRIT"}</span><span>{a.text}</span></div>))}
            </div>
          </div>
          <div className="nm-card" id="nm-det"><h2>Threat detection</h2><div className="sub">Machine-learning detection of malicious flows, trained and tested on the CICIDS2017 traffic dataset.</div>
            {model ? (
              <table><tbody>
                <tr><td>Flows analyzed</td><td>{model.rows.toLocaleString()}</td></tr>
                <tr><td>Botnet flows in data</td><td>{model.bots.toLocaleString()}</td></tr>
                <tr><td>Best detector</td><td>{model.best}</td></tr>
              </tbody></table>
            ) : <div className="nm-note">Detection results are loading.</div>}
            <div className="nm-links">
              <button className="nm-btn ghost" onClick={() => go("models")}>Model comparison</button>
              <button className="nm-btn ghost" onClick={() => go("botnet")}>Botnet detection</button>
              <button className="nm-btn ghost" onClick={() => go("ddos")}>DoS / DDoS detection</button>
              <button className="nm-btn ghost" onClick={() => go("platform")}>Live Console</button>
              {ops && <button className="nm-btn ghost" onClick={() => go("database")}>Device operations</button>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
