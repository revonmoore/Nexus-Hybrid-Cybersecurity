import { useCallback, useEffect, useState } from "react";
import { FilterBar, Chips, has } from "./NocFilter";
import { useServerList } from "./NocList";
import { LvIcon } from "./OrbKey";
import { LEVELS } from "./nocTypes";

/* Real-data views for the Network Operations Center. Everything here comes from MySQL via /api/noc/*
   (written by the sensor and the API security layer). Nothing is simulated. */

type Sample = { sampled_at: string; rx_bps: number; tx_bps: number; established: number; listening: number; remote_hosts: number; public_remote: number; cpu_percent: number | null; mem_percent: number | null };
type Conn = { proto: string; local_addr: string; local_port: number; remote_addr: string; remote_port: number; state: string; process: string; is_private: number; risky: number };
type Traffic = { samples: Sample[]; connections: Conn[]; top_processes: { process: string; n: number }[]; last_sample_age_s: number | null; sensor_online: boolean };
type Listener = { listener_id: number; proto: string; bind_addr: string; port: number; process: string; approved: number; first_seen: string; last_seen: string };
type Ban = { ip: string; reason: string; banned_by: string; created_at: string; expires_at: string | null };
type Sec = { listeners: Listener[]; blocklist: Ban[]; waf: { event_id: number; level: number; message: string; created_at: string }[]; counts: { waf_24h: number; sensor_open: number; banned: number; unapproved_listeners: number } };

const bits = (n: number) => (n >= 1e9 ? (n / 1e9).toFixed(2) + " Gbps" : n >= 1e6 ? (n / 1e6).toFixed(2) + " Mbps" : n >= 1e3 ? (n / 1e3).toFixed(1) + " Kbps" : n + " bps");
const ago = (iso: string) => { const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000); return s < 60 ? `${Math.floor(s)}s ago` : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`; };

/* What a listening address really exposes: 0.0.0.0 or :: = every network card; a specific address = only that one network; 127.x or ::1 = this PC only */
function bindOf(a: string): { kind: "all" | "net" | "local"; label: string } {
  const v = a.trim().toLowerCase().replace(/^::ffff:/, "");
  if (v === "::1" || /^127\./.test(v) || v === "localhost") return { kind: "local", label: "this PC only" };
  if (v === "0.0.0.0" || v === "::" || v === "*" || v === "") return { kind: "all", label: "all networks" };
  if (/^169\.254\./.test(v) || /^fe80:/.test(v)) return { kind: "net", label: "link-local only" };
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|f[cd][0-9a-f]{2}:)/.test(v)) return { kind: "net", label: "one network" };
  return { kind: "net", label: "one internet address" };
}

function usePoll<T>(url: string, ms = 3000) {
  const [data, setData] = useState<T | null>(null); const [err, setErr] = useState<string>("");
  const load = useCallback(async () => {
    try { const r = await fetch(url, { credentials: "include" }); if (!r.ok) throw new Error(r.status === 401 ? "Sign in (top right) to view this." : `Server returned ${r.status}`); setData(await r.json()); setErr(""); }
    catch (e) { setErr((e as Error).message || "Backend unreachable"); }
  }, [url]);
  useEffect(() => { void load(); const t = setInterval(load, ms); return () => clearInterval(t); }, [load, ms]);
  return { data, err, reload: load };
}

function Area({ rx, tx }: { rx: number[]; tx: number[] }) {
  const W = 800, H = 180, max = Math.max(1000, ...rx, ...tx) * 1.1;
  const path = (v: number[]) => v.map((x, i) => `${i ? "L" : "M"}${(i / Math.max(1, v.length - 1)) * W},${H - (x / max) * (H - 6)}`).join(" ");
  if (rx.length < 2) return <div className="noc-empty">Waiting for samples from the sensor…</div>;
  return (
    <svg className="rt-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Network throughput over time">
      {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="rgba(255,255,255,.07)" />)}
      <path d={path(rx) + ` L${W},${H} L0,${H} Z`} fill="#3dd5f3" opacity=".14" />
      <path d={path(rx)} fill="none" stroke="#3dd5f3" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <path d={path(tx)} fill="none" stroke="#ff8a2a" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <text x="6" y="14" fill="rgba(255,255,255,.55)" fontSize="11">{bits(max)}</text>
    </svg>
  );
}

export function SensorHelp() {
  return (
    <div className="noc-card rt-help">
      <h2>The sensor is not running</h2>
      <p>No measurements have arrived from your network yet. Open a second PowerShell window in the project folder and run:</p>
      <pre>npm run sensor</pre>
      <p>It reads your real connections, throughput and ping times every 10 seconds and writes them to MySQL. This page fills in automatically.</p>
    </div>
  );
}

export function TrafficView() {
  const { data, err } = usePoll<Traffic>("/api/noc/traffic?minutes=60", 3000);
  const [cq, setCq] = useState(""), [cScope, setCScope] = useState("all"), [cProto, setCProto] = useState("all"), [cSort, setCSort] = useState("scope"), [cDesc, setCDesc] = useState(true), [cLim, setCLim] = useState(100);
  const connList = useServerList<Conn, { protos: { proto: string; n: number }[]; risky: number; internet: number }>("connections", { q: cq, scope: cScope, proto: cProto, sort: cSort, dir: cDesc ? "desc" : "asc", limit: cLim }, { refresh: data });
  if (err && !data) return <div className="noc-card noc-empty">Could not load traffic: {err}</div>;
  if (!data) return <div className="noc-card noc-empty">Loading traffic…</div>;
  const s = data.samples, last = s[s.length - 1];
  const risky = data.connections.filter((c) => c.risky);
  const pub = data.connections.filter((c) => !c.is_private);
  return (
    <>
      {!data.sensor_online && <SensorHelp />}
      <div className="noc-kpis rt-kpis">
        <div className="noc-card"><small>Download</small><b>{last ? bits(last.rx_bps) : "—"}</b><span>this host, last sample</span></div>
        <div className="noc-card"><small>Upload</small><b>{last ? bits(last.tx_bps) : "—"}</b><span>this host, last sample</span></div>
        <div className="noc-card"><small>Open connections</small><b>{last?.established ?? "—"}</b><span>{last ? `${last.remote_hosts} remote hosts · ${last.public_remote} on the internet` : ""}</span></div>
        <div className="noc-card"><small>Listening ports</small><b>{last?.listening ?? "—"}</b><span>services accepting connections</span></div>
        <div className="noc-card"><small>Sensor</small><b style={{ color: data.sensor_online ? "#3dffa0" : "#ff3b5c" }}>{data.sensor_online ? "Online" : "Offline"}</b><span>{data.last_sample_age_s == null ? "never reported" : `last sample ${data.last_sample_age_s}s ago`}</span></div>
      </div>
      <section className="noc-card">
        <h2>Throughput — last hour <small><span style={{ color: "#3dd5f3" }}>■</span> download &nbsp; <span style={{ color: "#ff8a2a" }}>■</span> upload</small></h2>
        <Area rx={s.map((x) => x.rx_bps)} tx={s.map((x) => x.tx_bps)} />
      </section>
      <div className="rt-two">
        <section className="noc-card">
          <h2>Active connections <small>{connList.facets ? connList.all : data.connections.length} total · {connList.facets ? connList.facets.internet : pub.length} external · {connList.facets ? connList.facets.risky : risky.length} flagged</small></h2>
          {(() => {
            const list = connList.rows; const protos = connList.facets?.protos ?? [];
            return <>
              <FilterBar q={cq} setQ={(v) => { setCq(v); setCLim(100); }} placeholder="Search program, address or port…" noun="connections" shown={list.length} total={connList.total} all={connList.all} active={cq !== "" || cScope !== "all" || cProto !== "all"} onClear={() => { setCq(""); setCScope("all"); setCProto("all"); setCLim(100); }}
                selects={[{ label: "Scope", value: cScope, set: (v) => { setCScope(v); setCLim(100); }, options: [["all", "All scopes"], ["suspicious", "Suspicious port"], ["internet", "Internet"], ["local", "Local network"]] }, { label: "Protocol", value: cProto, set: (v) => { setCProto(v); setCLim(100); }, options: [["all", "All protocols"], ...protos.map((x): [string, string] => [x.proto, `${x.proto} (${x.n})`])] }]}
                sorts={[["scope", "Risk"], ["process", "Program"], ["remote", "Remote address"], ["remoteport", "Remote port"], ["localport", "Local port"], ["proto", "Protocol"]]} sort={cSort} setSort={(v) => { setCSort(v); setCLim(100); }} desc={cDesc} setDesc={setCDesc} />
              {connList.err && <div className="noc-msg">{connList.err}</div>}
              <div className="rt-scroll"><table className="noc-table conn-table"><thead><tr><th>Proto</th><th>Local</th><th>Remote</th><th>Process</th><th>Scope</th></tr></thead>
                <tbody>{list.map((c, i) => (
                  <tr key={i} className={c.risky ? "rt-risk" : ""}><td>{c.proto}</td><td title={`${c.local_addr}:${c.local_port}`}><span className="ad"><span>{c.local_addr}</span><b>:{c.local_port}</b></span></td><td title={`${c.remote_addr}:${c.remote_port}`}><span className="ad"><span>{c.remote_addr}</span><b>:{c.remote_port}</b></span></td><td title={c.process || ""}><span className="ad"><span>{c.process || "—"}</span></span></td><td>{c.risky ? "⚠ suspicious" : c.is_private ? "local network" : "internet"}</td></tr>))}
                  {list.length === 0 && <tr><td colSpan={5} className="noc-empty">{connList.loading ? "Loading connections…" : connList.all ? "No connections match these filters." : "No connections recorded yet."}</td></tr>}</tbody></table></div>
              {connList.total > list.length && <button type="button" className="nbtn ghost nf-more" onClick={() => setCLim(cLim + 100)}>Show more ({connList.total - list.length} left)</button>}
            </>;
          })()}
        </section>
        <section className="noc-card">
          <h2>Busiest programs</h2>
          {data.top_processes.length === 0 ? <div className="noc-empty">No data yet.</div> : data.top_processes.map((p) => (
            <div key={p.process || "unknown"} className="rt-bar"><span>{p.process || "unknown"}</span><i><u style={{ width: (p.n / Math.max(1, data.top_processes[0]!.n)) * 100 + "%" }} /></i><em>{p.n}</em></div>))}
        </section>
      </div>
    </>
  );
}

export function SecurityView({ canWrite }: { canWrite: boolean }) {
  const { data, err, reload } = usePoll<Sec>("/api/noc/security", 5000);
  const [ip, setIp] = useState(""); const [note, setNote] = useState(""); const [lf, setLf] = useState<"review" | "approved" | "all">("review"); const [lq, setLq] = useState(""); const [limit, setLimit] = useState(20); const [lSort, setLSort] = useState("risk"), [lDesc, setLDesc] = useState(false), [lScope, setLScope] = useState("all"), [lRange, setLRange] = useState("all"), [lProto, setLProto] = useState("all"), [lProg, setLProg] = useState("all");
  const [bq, setBq] = useState(""), [wq, setWq] = useState(""), [wLv, setWLv] = useState("all"), [wRange, setWRange] = useState("all"), [bShow, setBShow] = useState("all"), [wSort, setWSort] = useState("newest"), [wDesc, setWDesc] = useState(true), [wLim, setWLim] = useState(25);
  const lsList = useServerList<Listener, { counts: { review: number; approved: number; all: number }; programs: { program: string; n: number }[] }>("listeners", { state: lf, scope: lScope, range: lRange, proto: lProto, program: lProg, q: lq, sort: lSort, dir: lDesc ? "desc" : "asc", limit }, { refresh: data });
  const wafList = useServerList<{ event_id: number; level: number; message: string; created_at: string }, { levels: { level: number; n: number }[] }>("waf", { q: wq, level: wLv === "all" ? 0 : wLv, range: wRange, sort: wSort, dir: wDesc ? "desc" : "asc", limit: wLim }, { refresh: data });
  const post = async (url: string, method: string, body?: unknown) => {
    try { const r = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Server returned ${r.status}`); setNote(""); void reload(); lsList.reload(); wafList.reload(); }
    catch (e) { setNote((e as Error).message); }
  };
  if (err && !data) return <div className="noc-card noc-empty">🔒 {err}</div>;
  if (!data) return <div className="noc-card noc-empty">Loading security status…</div>;
  const c = data.counts;
  return (
    <>
      <div className="noc-kpis rt-kpis">
        <div className="noc-card"><small>Attacks blocked (24h)</small><b>{c.waf_24h}</b><span>rejected by the request filter</span></div>
        <div className="noc-card"><small>Banned IPs</small><b>{c.banned}</b><span>auto-banned after repeated attacks</span></div>
        <div className="noc-card"><small>New listeners</small><b style={{ color: c.unapproved_listeners ? "#ffd24a" : "#3dffa0" }}>{c.unapproved_listeners}</b><span>awaiting your approval</span></div>
        <div className="noc-card"><small>Open sensor alerts</small><b>{c.sensor_open}</b><span>from live network checks</span></div>
      </div>
      {note && <div className="noc-msg" onClick={() => setNote("")}>{note}</div>}
      <div className="rt-two">
        <section className="noc-card">
          <h2>Listening ports <small>approve what you expect, investigate the rest</small></h2>
          <div className="noc-row ls-bar">
            {([["review", "Needs review", lsList.facets?.counts.review ?? 0], ["approved", "Approved", lsList.facets?.counts.approved ?? 0], ["all", "All", lsList.facets?.counts.all ?? 0]] as const).map(([id, name, n]) => <button key={id} className={"ls-tab" + (lf === id ? " on" : "")} onClick={() => { setLf(id); setLimit(20); }}>{name} <em>{n}</em></button>)}
          </div>
          <FilterBar q={lq} setQ={(v) => { setLq(v); setLimit(20); }} placeholder="Search port, program or address…" noun="listeners" shown={lsList.rows.length} total={lsList.total} all={lsList.facets?.counts[lf] ?? lsList.all} active={lq !== "" || lScope !== "all" || lRange !== "all" || lProto !== "all" || lProg !== "all"} onClear={() => { setLq(""); setLScope("all"); setLRange("all"); setLProto("all"); setLProg("all"); setLimit(20); }}
            selects={[{ label: "Exposure", value: lScope, set: (v) => { setLScope(v); setLimit(20); }, options: [["all", "Any exposure"], ["wild", "All networks (0.0.0.0 / ::)"], ["net", "One network (specific address)"], ["local", "This PC only"]] },
              { label: "Port range", value: lRange, set: (v) => { setLRange(v); setLimit(20); }, options: [["all", "Any port"], ["well", "Well-known 0–1023"], ["reg", "Registered 1024–49151"], ["temp", "Temporary 49152+"]] },
              { label: "Protocol", value: lProto, set: (v) => { setLProto(v); setLimit(20); }, options: [["all", "TCP + UDP"], ["TCP", "TCP only"], ["UDP", "UDP only"]] },
              { label: "Program", value: lProg, set: (v) => { setLProg(v); setLimit(20); }, options: [["all", "Any program"], ...(lsList.facets?.programs ?? []).map((x): [string, string] => [x.program, `${x.program} (${x.n})`])] }]}
            sorts={[["risk", "Needs review first"], ["port", "Port"], ["program", "Program"], ["seen", "First seen"], ["proto", "Protocol"]]} sort={lSort} setSort={(v) => { setLSort(v); setLimit(20); }} desc={lDesc} setDesc={setLDesc} />
          {lsList.err && <div className="noc-msg">{lsList.err}</div>}
          <div className={"rt-scroll ls-scroll" + (lsList.total >= 280 ? " ls-tall" : "")}><table className="noc-table ls-table"><thead><tr><th>Port</th><th>Bound to</th><th>Program</th><th>First seen</th><th /></tr></thead><tbody>
            {lsList.rows.map((l) => { const bd = bindOf(l.bind_addr); const open = bd.kind !== "local"; return (
              <tr key={l.listener_id} className={!l.approved && open ? "rt-risk" : ""}><td>{l.proto} {l.port}</td><td>{bd.label} <small>({l.bind_addr})</small></td><td>{l.process || "—"}</td><td>{ago(l.first_seen)}</td>
                <td>{l.approved ? <span style={{ color: "#3dffa0" }}>approved</span> : canWrite ? <button className="nbtn" onClick={() => post(`/api/noc/listeners/${l.listener_id}/approve`, "POST")}>Approve</button> : "🔒"}</td></tr>); })}
            {lsList.rows.length === 0 && <tr><td colSpan={5} className="noc-empty">{lsList.loading ? "Loading listeners…" : lsList.all === 0 ? "Run the sensor to discover listening ports." : "Nothing matches these filters."}</td></tr>}</tbody></table></div>
          {lsList.total > lsList.rows.length && <button className="nbtn ghost ls-more" onClick={() => setLimit(limit + 40)}>Show more ({lsList.total - lsList.rows.length} left)</button>}
        </section>
        <section className="noc-card">
          <h2>IP blocklist</h2>
          {canWrite && <form className="noc-row" onSubmit={(e) => { e.preventDefault(); if (ip.trim()) { void post("/api/noc/blocklist", "POST", { ip: ip.trim(), reason: "manual block", minutes: 1440 }); setIp(""); } }}>
            <input className="pf-in" placeholder="IP address to block for 24 h" value={ip} onChange={(e) => setIp(e.target.value)} maxLength={45} /><button className="nbtn" type="submit">Block</button></form>}
          {data.blocklist.length > 4 && <FilterBar q={bq} setQ={setBq} placeholder="Search IP or reason…" noun="blocked IPs" shown={data.blocklist.filter((b) => (bShow === "all" || (bShow === "perm") === !b.expires_at) && has(`${b.ip} ${b.reason} ${b.banned_by}`, bq)).length} total={data.blocklist.filter((b) => bShow === "all" || (bShow === "perm") === !b.expires_at).length} all={data.blocklist.length} active={bq !== "" || bShow !== "all"} onClear={() => { setBq(""); setBShow("all"); }}
            lead={<Chips label="Show" value={bShow} set={setBShow} items={[{ id: "all", text: "All" }, { id: "timed", text: "Expiring" }, { id: "perm", text: "Permanent" }]} />} />}
          <div className="rt-scroll">{data.blocklist.length === 0 ? <div className="noc-empty">No addresses are blocked.</div> : data.blocklist.filter((b) => (bShow === "all" || (bShow === "perm") === !b.expires_at) && has(`${b.ip} ${b.reason} ${b.banned_by}`, bq)).map((b) => (
            <div key={b.ip} className="rt-ban"><div><b>{b.ip}</b><small>{b.reason} · {b.banned_by} · {ago(b.created_at)}{b.expires_at ? "" : " · permanent"}</small></div>{canWrite && <button className="nbtn ghost" onClick={() => post(`/api/noc/blocklist/${encodeURIComponent(b.ip)}`, "DELETE")}>Unblock</button>}</div>))}</div>
        </section>
      </div>
      <section className="noc-card">
        <h2>Intrusion attempts <small>requests the API refused</small></h2>
        {(() => {
          const list = wafList.rows; const lvN = (n: number) => wafList.facets?.levels.find((x) => x.level === n)?.n ?? 0; const lvAll = (wafList.facets?.levels ?? []).reduce((a, x) => a + x.n, 0);
          return <>
            {(wafList.all > 0 || list.length > 0) && <FilterBar q={wq} setQ={(v) => { setWq(v); setWLim(25); }} placeholder="Search IP, rule or path…" noun="attempts" shown={list.length} total={wafList.total} all={wafList.all} active={wq !== "" || wLv !== "all" || wRange !== "all"} onClear={() => { setWq(""); setWLv("all"); setWRange("all"); setWLim(25); }}
              lead={<div className="nf-lead">
                <Chips label="Level" value={wLv} set={(v) => { setWLv(v); setWLim(25); }} items={[{ id: "all", text: "All", n: lvAll }, ...LEVELS.slice().reverse().filter((l) => lvN(l.n) > 0 || wLv === String(l.n)).map((l) => ({ id: String(l.n), text: <><LvIcon n={l.n} s={16} />L{l.n}</>, n: lvN(l.n), color: l.color }))]} />
                <Chips label="When" value={wRange} set={(v) => { setWRange(v); setWLim(25); }} items={[{ id: "1h", text: "Last hour" }, { id: "24h", text: "24 hours" }, { id: "7d", text: "7 days" }, { id: "all", text: "Everything" }]} /></div>}
              sorts={[["newest", "Time"], ["level", "Level"]]} sort={wSort} setSort={(v) => { setWSort(v); setWLim(25); }} desc={wDesc} setDesc={setWDesc} />}
            {wafList.err && <div className="noc-msg">{wafList.err}</div>}
            <div className="rt-scroll">{wafList.all === 0 && !wafList.loading ? <div className="noc-empty">None recorded. Attack signatures, cross-site requests and floods are logged here.</div> : list.length === 0 ? <div className="noc-empty">{wafList.loading ? "Loading attempts…" : "No attempts match these filters."}</div> : list.map((w) => (
              <div key={w.event_id} className="rt-log"><span className={"rt-lv l" + w.level}>L{w.level}</span><span>{w.message}</span><em>{ago(w.created_at)}</em></div>))}</div>
            {wafList.total > list.length && <button type="button" className="nbtn ghost nf-more" onClick={() => setWLim(wLim + 25)}>Show more ({wafList.total - list.length} left)</button>}
          </>;
        })()}
      </section>
    </>
  );
}
