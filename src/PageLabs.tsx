import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import "./platform.css";
import { sim, useSim, refresh, PROTOS, KINDS, NODES, type Proto } from "./trafficSim";
import { checkInput } from "./NexusSecurity";

const fmt = (n: number) => Math.round(n).toLocaleString();
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]!;
const hex = (n: number, w = 2) => n.toString(16).padStart(w, "0");

function Lab({ eyebrow, title, note, children }: { eyebrow: string; title: string; note: string; children: React.ReactNode }) {
  return (
    <section className="lab" id="live-lab">
      <div className="lab-h"><div><div className="pf-eyebrow">LIVE LAB · {eyebrow}</div><h2>{title}</h2></div><p>{note}</p></div>
      {children}
    </section>
  );
}

/* ================= CYBER: phishing trainer (randomised every round) ================= */
interface Mail { from: string; subj: string; body: string; shown: string; real: string; phish: boolean; clues: string[] }
const ORG = ["Campus IT Help Desk", "Payroll Services", "Parcel Express", "Streamflix", "University Library", "CloudDrive", "Northfield Bank"];
const DOM: Record<string, string> = { "Campus IT Help Desk": "campus-it.edu", "Payroll Services": "payroll-services.com", "Parcel Express": "parcelexpress.com", Streamflix: "streamflix.com", "University Library": "library.edu", CloudDrive: "clouddrive.com", "Northfield Bank": "northfieldbank.com" };
function makeMail(): Mail {
  const org = pick(ORG), d = DOM[org]!, phish = Math.random() < 0.55; const clues: string[] = [];
  let real = `https://${d}/account`, urg = "", ask = "Here is your monthly summary. No action is needed.", subj = `${org}: your monthly summary`, from = `no-reply@${d}`;
  if (phish) {
    const t = [...["urgency", "lookalike", "ip", "at", "tld", "creds", "mismatch"]].sort(() => Math.random() - 0.5).slice(0, 2 + Math.floor(Math.random() * 2));
    if (t.includes("lookalike")) { const bad = d.replace("o", "0").replace("l", "1").replace(".", "-secure."); real = `https://${bad}/login`; from = `support@${bad}`; clues.push(`Look-alike domain "${bad}" instead of "${d}"`); }
    if (t.includes("ip")) { real = `http://${Math.floor(rnd(11, 220))}.${Math.floor(rnd(1, 250))}.${Math.floor(rnd(1, 250))}.${Math.floor(rnd(1, 250))}/verify`; clues.push("Link goes to a raw IP address over plain HTTP"); }
    if (t.includes("at")) { real = `https://${d}@login-check.${pick(["top", "xyz", "ru"])}/s`; clues.push('"@" in the link: everything before it is ignored, the real host comes after'); }
    if (t.includes("tld") && !t.includes("at")) { real = real.replace(/\.(com|edu)\b/, "." + pick(["top", "xyz", "click"])); clues.push("Unusual top-level domain"); }
    if (t.includes("urgency")) { urg = pick(["Act within 24 hours or your account will be closed.", "Final notice: verify immediately.", "Suspicious sign-in detected — confirm now."]); clues.push("Pressure and urgency language"); subj = pick(["Action required", "Account suspended", "Final notice"]); }
    if (t.includes("creds")) { ask = "Confirm your password and card number to keep your account active."; clues.push("Asks for a password or card number by email"); }
    if (!clues.length) { clues.push("Sender domain does not match the organisation"); from = `help@${d.replace(/\.\w+$/, "")}-mail.top`; }
    if (t.includes("mismatch") || true) clues.push("Link text does not match where it really goes");
  } else {
    if (Math.random() < 0.4) { subj = `${org}: scheduled maintenance this weekend`; ask = "Services may be unavailable Saturday 2–4 AM. No action is needed from you."; }
  }
  const shown = `https://${d}/account`;
  return { from, subj, body: `${urg} ${ask}`.trim(), shown, real, phish, clues: phish ? clues : ["Sender domain matches the organisation", "Link host matches the text", "No pressure and no request for secrets"] };
}
export function CyberLab() {
  const [m, setM] = useState<Mail>(makeMail); const [n, setN] = useState(0); const [score, setScore] = useState(0); const [streak, setStreak] = useState(0); const [best, setBest] = useState(0);
  const [res, setRes] = useState<null | boolean>(null); const [look, setLook] = useState(false); const ROUNDS = 8;
  const answer = (sayPhish: boolean) => { const ok = sayPhish === m.phish; setRes(ok); setScore((s) => s + (ok ? 1 : 0)); setStreak((s) => { const v = ok ? s + 1 : 0; setBest((b) => Math.max(b, v)); return v; }); };
  const next = () => { setN((x) => x + 1); setM(makeMail()); setRes(null); setLook(false); };
  const done = n >= ROUNDS;
  return (
    <Lab eyebrow="AWARENESS" title="Spot the phish" note="Every message is generated fresh with random tricks. Inspect the real link before you decide.">
      {done ? <div className="lab-card lab-end"><b>{score}/{ROUNDS}</b><p>{score >= 7 ? "Sharp eyes." : score >= 5 ? "Solid — review the clues you missed." : "Keep practising: check the real link host first."} Best streak {best}.</p><button className="nm-btn" onClick={() => { setN(0); setScore(0); setStreak(0); setM(makeMail()); setRes(null); }}>Play again</button></div> :
        <div className="lab-split">
          <div className="lab-card mail"><div className="mail-h"><span>FROM</span> {m.from}<br /><span>SUBJECT</span> {m.subj}</div><p>{m.body}</p>
            <a className="mail-link" onClick={(e) => e.preventDefault()} onMouseEnter={() => setLook(true)} href="#live-lab">{m.shown}</a>
            <div className="mail-real">{look ? <>Real destination: <b>{m.real}</b></> : <small>Hover the link to reveal where it really goes.</small>}</div></div>
          <div className="lab-card"><div className="lab-stats"><span>Round <b>{n + 1}/{ROUNDS}</b></span><span>Score <b>{score}</b></span><span>Streak <b>{streak}</b></span></div>
            {res === null ? <div className="lab-btns"><button className="nm-btn" onClick={() => answer(true)}>🎣 Phishing</button><button className="nm-btn ghost" onClick={() => answer(false)}>✓ Legitimate</button></div>
              : <div className={"lab-fb " + (res ? "ok" : "bad")}><b>{res ? "Correct" : "Not quite"} — this was {m.phish ? "phishing" : "legitimate"}.</b><ul>{m.clues.map((c) => <li key={c}>{c}</li>)}</ul><button className="nm-btn" onClick={next}>{n + 1 >= ROUNDS ? "See result" : "Next →"}</button></div>}
          </div></div>}
    </Lab>
  );
}

/* ================= TECH: packet encapsulation, real checksums ================= */
function csum(bytes: number[]) { let s = 0; for (let i = 0; i < bytes.length; i += 2) s += (bytes[i]! << 8) + (bytes[i + 1] ?? 0); while (s >> 16) s = (s & 0xffff) + (s >> 16); return (~s) & 0xffff; }
function crc32(b: number[]) { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return (~c) >>> 0; }
const ipB = () => [Math.floor(rnd(11, 223)), Math.floor(rnd(0, 255)), Math.floor(rnd(0, 255)), Math.floor(rnd(1, 254))];
const macB = () => Array.from({ length: 6 }, () => Math.floor(rnd(0, 256)));
function build(msg: string) {
  const pay = [...new TextEncoder().encode(`GET /?m=${encodeURIComponent(msg)} HTTP/1.1\r\nHost: nexus.example\r\n\r\n`)];
  const sp = Math.floor(rnd(49152, 65535)), dp = 443, seq = Math.floor(rnd(0, 2 ** 32));
  const tcpH = [sp >> 8, sp & 255, dp >> 8, dp & 255, ...[24, 16, 8, 0].map((s) => (seq >>> s) & 255), 0, 0, 0, 0, 0x50, 0x18, 0xfa, 0xf0, 0, 0, 0, 0];
  const tcpSum = csum([...tcpH, ...pay]); tcpH[16] = tcpSum >> 8; tcpH[17] = tcpSum & 255;
  const src = ipB(), dst = ipB(), tot = 20 + tcpH.length + pay.length, id = Math.floor(rnd(0, 65535));
  const ipH = [0x45, 0, tot >> 8, tot & 255, id >> 8, id & 255, 0x40, 0, 64, 6, 0, 0, ...src, ...dst]; const ipSum = csum(ipH); ipH[10] = ipSum >> 8; ipH[11] = ipSum & 255;
  const dm = macB(), sm = macB(); const frame = [...dm, ...sm, 8, 0, ...ipH, ...tcpH, ...pay]; const fcs = crc32(frame);
  const m = (a: number[]) => a.map((x) => hex(x)).join(":");
  return { len: pay.length, layers: [
    { id: "app", name: "Application · HTTP", size: pay.length, fields: [["Method", "GET"], ["Payload", `${pay.length} bytes`], ["Host", "nexus.example"]], why: "The data your program wants to send." },
    { id: "tcp", name: "Transport · TCP", size: 20, fields: [["Source port", String(sp)], ["Dest port", String(dp)], ["Sequence", String(seq)], ["Flags", "PSH, ACK"], ["Window", "64240"], ["Checksum", "0x" + hex(tcpSum, 4)]], why: "Adds ports (which program) and sequence numbers (ordering and reliability). Checksum covers header + data." },
    { id: "ip", name: "Network · IPv4", size: 20, fields: [["Source", src.join(".")], ["Destination", dst.join(".")], ["TTL", "64"], ["Protocol", "6 (TCP)"], ["Total length", String(tot)], ["Header checksum", "0x" + hex(ipSum, 4)]], why: "Adds addresses so routers can forward the packet hop by hop. TTL drops by one at each router." },
    { id: "eth", name: "Link · Ethernet", size: 18, fields: [["Dest MAC", m(dm)], ["Source MAC", m(sm)], ["EtherType", "0x0800 (IPv4)"], ["FCS (CRC-32)", "0x" + hex(fcs, 8)]], why: "Adds MAC addresses for the next hop on this local link, plus a CRC to detect corruption." },
  ] };
}
export function TechLab() {
  const [msg, setMsg] = useState("hello network"); const [pk, setPk] = useState(() => build("hello network")); const [stage, setStage] = useState(4); const [sel, setSel] = useState("tcp"); const [dir, setDir] = useState<"out" | "in">("out");
  const timer = useRef(0);
  const send = () => { setPk(build(msg)); setDir("out"); setStage(0); clearInterval(timer.current); timer.current = window.setInterval(() => setStage((s) => { if (s >= 4) { clearInterval(timer.current); return 4; } return s + 1; }), 650); };
  const recv = () => { setDir("in"); setStage(4); clearInterval(timer.current); timer.current = window.setInterval(() => setStage((s) => { if (s <= 1) { clearInterval(timer.current); return 1; } return s - 1; }), 650); };
  useEffect(() => () => clearInterval(timer.current), []);
  const L = pk.layers; const layer = L.find((l) => l.id === sel)!;
  return (
    <Lab eyebrow="PROTOCOLS" title="Packet journey" note="Type a message and send it. Ports, sequence numbers, addresses and both checksums are computed for real, so they differ every time.">
      <div className="lab-row"><input className="pf-in" value={msg} maxLength={60} onChange={(e) => setMsg(e.target.value)} /><button className="nm-btn" onClick={send}>Send ▶</button><button className="nm-btn ghost" onClick={recv}>Receive ◀ (strip headers)</button></div>
      <div className="lab-split">
        <div className="lab-card encap">
          {[...L].reverse().map((l, i) => { const idx = L.length - 1 - i; const on = idx < stage; return (
            <div key={l.id} className={"enc " + (on ? "on " : "") + (sel === l.id ? "sel" : "")} style={{ ["--d" as string]: i }} onClick={() => setSel(l.id)}>
              <span>{l.name}</span><em>{on ? `${l.size} B` : "—"}</em></div>); })}
          <small>{dir === "out" ? "Sender wraps data in one header per layer." : "Receiver strips one header per layer, in reverse."}</small>
        </div>
        <div className="lab-card"><h3>{layer.name}</h3><p>{layer.why}</p><div className="pf-kv">{layer.fields.map(([k, v]) => [<span key={k}>{k}</span>, <b key={k + "v"}>{v}</b>])}</div></div>
      </div>
    </Lab>
  );
}

/* ================= NETWORK: live firewall ================= */
export function NetworkLab() {
  const s = useSim(); const [port, setPort] = useState("");
  const toggle = (p: Proto) => { s.fwProtos.has(p) ? s.fwProtos.delete(p) : s.fwProtos.add(p); refresh(); };
  const addPort = () => { const n = parseInt(port, 10); if (n >= 0 && n <= 65535) { s.fwPorts.add(n); setPort(""); refresh(); } };
  return (
    <Lab eyebrow="FIREWALL" title="Edge firewall rules" note="Switch rules on and watch the live traffic change. Dropped traffic and rule hits are counted from the simulated feed.">
      <div className="lab-split">
        <div className="lab-card">
          <label className="pf-chk"><input type="checkbox" checked={s.edgeOn} onChange={(e) => { s.edgeOn = e.target.checked; refresh(); }} /> Firewall enabled</label>
          <div className="lab-rules">{PROTOS.map((p) => <button key={p} className={"rule" + (s.fwProtos.has(p) ? " on" : "")} onClick={() => toggle(p)}><span>{s.fwProtos.has(p) ? "DENY" : "ALLOW"}</span>{p}<em>{fmt(s.hits[p] ?? 0)} hits</em></button>)}</div>
          <div className="lab-row"><input className="pf-in" placeholder="Block a port (0–65535)" value={port} onChange={(e) => setPort(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addPort()} /><button className="nm-btn ghost" onClick={addPort}>Add rule</button></div>
          {[...s.fwPorts].map((p) => <button key={p} className="rule on" onClick={() => { s.fwPorts.delete(p); refresh(); }}><span>DENY</span>port {p}<em>remove ✕</em></button>)}
        </div>
        <div className="lab-card"><h3>Effect right now</h3>
          <div className="lab-big"><b>{fmt(s.dropRate)}</b><span>packets/s dropped</span></div><div className="lab-big"><b>{fmt(s.fwBlocked)}</b><span>dropped by firewall rules this session</span></div>
          <p className="lab-small">Try denying DNS or HTTPS: legitimate traffic stops too. That is the trade-off every rule set has to balance.</p></div>
      </div></Lab>
  );
}

/* ================= DATABASE: flow-log analytics ================= */
export function DatabaseLab() {
  const s = useSim(); const [by, setBy] = useState<"none" | "proto" | "src" | "dst" | "port" | "flag">("proto"); const [q, setQ] = useState(""); const [sort, setSort] = useState<"count" | "bytes">("bytes");
  const rows = useMemo(() => {
    const f = s.pkts.filter((p) => !q || `${p.src} ${p.dst} ${p.proto} ${p.port} ${p.flag} ${p.tag ?? ""}`.toLowerCase().includes(q.toLowerCase()));
    if (by === "none") return f.slice(-30).reverse().map((p) => ({ k: `#${p.id} ${p.src} → ${p.dst}:${p.port}`, count: 1, bytes: p.bytes }));
    const m = new Map<string, { count: number; bytes: number }>();
    for (const p of f) { const k = String(by === "proto" ? p.proto : by === "src" ? p.src : by === "dst" ? p.dst : by === "port" ? p.port : p.flag); const e = m.get(k) ?? { count: 0, bytes: 0 }; e.count++; e.bytes += p.bytes; m.set(k, e); }
    return [...m.entries()].map(([k, v]) => ({ k, ...v })).sort((a, b) => b[sort] - a[sort]).slice(0, 12);
  }, [s.simT, by, q, sort]); // eslint-disable-line
  const max = Math.max(1, ...rows.map((r) => r.bytes));
  const exportCsv = () => { const csv = "key,packets,bytes\n" + rows.map((r) => `"${r.k.replace(/"/g, '""')}",${r.count},${r.bytes}`).join("\n"); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "flow-summary.csv"; a.click(); URL.revokeObjectURL(a.href); };
  return (
    <Lab eyebrow="ANALYTICS" title="Flow-log explorer" note="Query the last 400 simulated packets: filter, group, sort and export. The data refreshes as the feed runs.">
      <div className="lab-row"><span className="pf-lbl">GROUP BY</span><div className="pf-seg">{(["none", "proto", "src", "dst", "port", "flag"] as const).map((g) => <button key={g} className={by === g ? "on" : ""} onClick={() => setBy(g)}>{g}</button>)}</div>
        <span className="pf-lbl">SORT</span><div className="pf-seg">{(["bytes", "count"] as const).map((g) => <button key={g} className={sort === g ? "on" : ""} onClick={() => setSort(g)}>{g}</button>)}</div>
        <input className="pf-in" placeholder="WHERE contains…" value={q} onChange={(e) => setQ(e.target.value)} /><button className="nm-btn ghost" onClick={exportCsv}>⬇ Export CSV</button></div>
      <div className="lab-card"><div className="lab-bars">{rows.map((r) => <div key={r.k} className="lab-bar"><span title={r.k}>{r.k}</span><i><u style={{ width: (r.bytes / max) * 100 + "%" }} /></i><em>{r.count} pkts · {(r.bytes / 1024).toFixed(1)} KB</em></div>)}{!rows.length && <div className="pf-empty">No rows match.</div>}</div></div>
    </Lab>
  );
}

/* ================= THREAT MODEL: live STRIDE from detections ================= */
const STRIDE: { id: string; name: string; impact: number; kinds: string[]; note: string }[] = [
  { id: "S", name: "Spoofing", impact: 3, kinds: ["brute"], note: "Guessing credentials to impersonate a user." },
  { id: "T", name: "Tampering", impact: 4, kinds: [], note: "Altering data in transit or at rest." },
  { id: "R", name: "Repudiation", impact: 2, kinds: [], note: "Denying actions without audit evidence." },
  { id: "I", name: "Information disclosure", impact: 5, kinds: ["scan", "exfil"], note: "Recon and data leaving the network." },
  { id: "D", name: "Denial of service", impact: 4, kinds: ["ddos"], note: "Flooding a service until it fails." },
  { id: "E", name: "Elevation of privilege", impact: 5, kinds: ["beacon"], note: "A compromised host taking attacker commands." },
];
export function ThreatLab() {
  const s = useSim(); const [sel, setSel] = useState("D");
  const rows = STRIDE.map((c) => { const n = s.alerts.filter((a) => c.kinds.includes(a.kind) && s.simT - a.t < 240).length; const L = n === 0 ? 1 : n <= 2 ? 2 : n <= 5 ? 3 : n <= 9 ? 4 : 5; return { ...c, n, L, risk: L * c.impact }; });
  const cur = rows.find((r) => r.id === sel)!;
  return (
    <Lab eyebrow="THREAT MODEL" title="Live STRIDE risk board" note="Each detector is mapped to a STRIDE category. Likelihood rises with incidents in the last 4 minutes; impact is fixed. Risk = likelihood × impact.">
      <div className="lab-split"><div className="lab-card stride">{rows.map((r) => <button key={r.id} className={"st" + (sel === r.id ? " on" : "")} onClick={() => setSel(r.id)} style={{ ["--r" as string]: r.risk / 25 }}>
        <b>{r.id}</b><span>{r.name}</span><i><u style={{ width: (r.risk / 25) * 100 + "%" }} /></i><em>{r.kinds.length ? `${r.n} incidents · risk ${r.risk}` : "no detector — blind spot"}</em></button>)}</div>
        <div className="lab-card"><h3>{cur.name}</h3><p>{cur.note}</p><div className="pf-kv"><span>Detectors</span><b>{cur.kinds.length ? cur.kinds.map((k) => KINDS.find((x) => x.id === k)!.label).join(", ") : "None yet"}</b><span>Likelihood</span><b>{cur.L}/5</b><span>Impact</span><b>{cur.impact}/5</b><span>Risk</span><b>{cur.risk}/25</b></div>
          <div className="lab-row"><button className="nm-btn" onClick={() => { const k = cur.kinds[0]; if (k) { s.inject(k as never); refresh(); } }} disabled={!cur.kinds.length}>⚡ Trigger this threat</button></div>
          {!cur.kinds.length && <p className="lab-small">No detector covers this category — a real gap to close in the roadmap.</p>}</div></div>
    </Lab>
  );
}

/* ================= ARCHITECTURE: layered defence with live counters ================= */
export function ArchLab() {
  const s = useSim(); const ing = s.pps, edge = Math.max(0, ing - s.dropRate); const open = s.openCount; const undetected = s.scen.filter((x) => !x.alerted).length;
  const L = [
    { id: "edge", name: "Edge firewall", on: s.edgeOn, set: (v: boolean) => { s.edgeOn = v; }, stat: `${fmt(s.dropRate)} pkt/s dropped` },
    { id: "ids", name: "Detection engine", on: s.idsOn, set: (v: boolean) => { s.idsOn = v; }, stat: `${s.alerts.length} incidents raised` },
    { id: "resp", name: "Auto-response", on: s.auto, set: (v: boolean) => { s.auto = v; }, stat: `${s.block.size} sources blocked` },
  ];
  return (
    <Lab eyebrow="SECURE ARCHITECTURE" title="Defence in depth, live" note="Turn layers off and watch the consequences: undetected attacks, higher threat score, more traffic reaching the app.">
      <div className="lab-card arch"><div className="arch-flow">
        <div className="arch-n"><b>{fmt(ing)}</b><span>pkt/s ingress</span></div>
        {L.map((l) => <div key={l.id} className={"arch-n lyr" + (l.on ? " on" : "")}><button onClick={() => { l.set(!l.on); refresh(); }}>{l.on ? "● ON" : "○ OFF"}</button><b>{l.name}</b><span>{l.stat}</span></div>)}
        <div className="arch-n"><b>{fmt(edge)}</b><span>pkt/s reaching the app</span></div>
        <div className="arch-dots" style={{ ["--spd" as string]: Math.max(0.6, 3 - ing / 40000) + "s" }}>{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ animationDelay: i * 0.35 + "s" }} />)}</div></div>
        <div className={"arch-verdict " + (!s.idsOn && undetected ? "bad" : open ? "warn" : "ok")}>{!s.idsOn ? (undetected ? `⚠ ${undetected} active attack(s) are running with detection OFF — nothing will alert.` : "Detection is off: attacks would pass unnoticed.") : open ? `${open} incident(s) need a response.` : "All layers healthy. No open incidents."}</div>
        <div className="lab-row"><span className="pf-lbl">TEST IT</span>{KINDS.slice(0, 3).map((k) => <button key={k.id} className="nm-btn ghost" onClick={() => { s.inject(k.id); refresh(); }}>⚡ {k.label}</button>)}</div></div>
    </Lab>
  );
}

/* ================= BOTNET: beacon timing and evasion ================= */
export function BotnetLab() {
  const s = useSim(); const [j, setJ] = useState(s.beaconJitter * 100);
  const hosts = [...s.beaconW.entries()].filter(([, w]) => w.length >= 2).slice(-3);
  const W = 640, T = 60, now = s.simT;
  return (
    <Lab eyebrow="BOTNET" title="Beacon timing & evasion" note="Bots call home on a timer. The detector flags hosts whose call intervals are too regular. Raise the attacker's jitter to see it try to hide.">
      <div className="lab-row"><label className="lab-sl">Attacker jitter <b>{j.toFixed(0)}%</b><input type="range" min={0} max={30} value={j} onChange={(e) => { setJ(+e.target.value); s.beaconJitter = +e.target.value / 100; }} /></label><button className="nm-btn" onClick={() => { s.inject("beacon"); refresh(); }}>⚡ Launch beacon</button></div>
      <div className="lab-card">{!hosts.length && <div className="pf-empty">No beacons yet. Launch one — it needs about 20 seconds to build a pattern.</div>}
        {hosts.map(([h, w]) => { const iv = w.slice(1).map((x, i) => x - w[i]!); const m = iv.reduce((a, b) => a + b, 0) / iv.length; const sd = Math.sqrt(iv.reduce((a, b) => a + (b - m) ** 2, 0) / iv.length); const cv = sd / m; const flagged = s.alerts.some((a) => a.kind === "beacon" && a.src === h);
          return <div key={h} className="beacon"><div className="beacon-h"><b>{h}</b><span>mean {m.toFixed(2)} s · variation {(cv * 100).toFixed(1)}%</span><em className={flagged ? "bad" : cv > 0.08 && w.length >= 7 ? "ok" : ""}>{flagged ? "DETECTED" : cv > 0.08 && w.length >= 7 ? "EVADING (variation > 8%)" : "collecting…"}</em></div>
            <svg viewBox={`0 0 ${W} 40`} className="beacon-svg"><line x1="0" x2={W} y1="20" y2="20" stroke="var(--primary)" strokeOpacity=".25" />{w.filter((t) => now - t < T).map((t, i) => <circle key={i} cx={W - ((now - t) / T) * W} cy="20" r="5" fill="var(--primary)" />)}</svg></div>; })}</div>
    </Lab>
  );
}

/* ================= DDOS: tunable detector ================= */
export function DdosLab() {
  const s = useSim(); const d = s.hist; const W = 640, H = 170; const thr = s.thresholdPps; const max = Math.max(thr * 1.2, ...d.map((x) => x.pps)) * 1.05, min = 0;
  const X = (i: number) => (i / Math.max(1, d.length - 1)) * W, Y = (v: number) => H - ((v - min) / (max - min)) * (H - 10) - 4;
  const line = d.map((x, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(x.pps).toFixed(1)}`).join(" ");
  return (
    <Lab eyebrow="DOS / DDOS" title="Detector tuning" note="Lower the sensitivity threshold and you catch floods sooner but risk false alarms; raise it and you miss small attacks. Try it.">
      <div className="lab-row"><label className="lab-sl">Alert threshold (σ) <b>{s.zk.toFixed(1)}</b><input type="range" min={1.5} max={8} step={0.5} value={s.zk} onChange={(e) => { s.zk = +e.target.value; refresh(); }} /></label>
        <label className="lab-sl">Next attack size <b>{s.ddosMag ? fmt(s.ddosMag) + " pkt/s" : "random"}</b><input type="range" min={0} max={90000} step={5000} value={s.ddosMag} onChange={(e) => { s.ddosMag = +e.target.value; refresh(); }} /></label>
        <button className="nm-btn" onClick={() => { s.inject("ddos"); refresh(); }}>⚡ Launch flood</button></div>
      <div className="lab-card"><svg viewBox={`0 0 ${W} ${H}`} className="pf-chart"><line x1="0" x2={W} y1={Y(s.mu)} y2={Y(s.mu)} stroke="#3dffa0" strokeDasharray="4 4" strokeOpacity=".6" /><line x1="0" x2={W} y1={Y(thr)} y2={Y(thr)} stroke="var(--accent-red)" strokeDasharray="6 4" /><path d={line} fill="none" stroke="var(--primary)" strokeWidth="2" /></svg>
        <div className="lab-stats"><span>Baseline <b>{fmt(s.mu)}</b></span><span>Alert line <b>{fmt(thr)}</b></span><span>Current <b>{fmt(s.pps)}</b></span><span>False alarms <b className={s.falsePos ? "bad" : ""}>{s.falsePos}</b></span><span>Mean detect <b>{s.mttd.length ? s.avgMttd.toFixed(1) + " s" : "—"}</b></span></div></div>
    </Lab>
  );
}

/* ================= XSS: randomised fuzzing of the real validator ================= */
const BASE = ["<script>alert(1)</script>", "<img src=x onerror=alert(1)>", "<svg onload=alert(1)>", "javascript:alert(1)", "<iframe src=javascript:alert(1)>", "<body onload=alert(1)>", "\"><script>alert(document.cookie)</script>", "<a href=\"javascript:alert(1)\">x</a>", "<details open ontoggle=alert(1)>", "<input autofocus onfocus=alert(1)>"];
const MUT: ((s: string) => string)[] = [
  (s) => s.replace(/[a-z]/gi, (c) => (Math.random() < 0.5 ? c.toUpperCase() : c.toLowerCase())),
  (s) => s.replace(/[<>]/g, (c) => (Math.random() < 0.6 ? (c === "<" ? "&#x3c;" : "&#x3e;") : c)),
  (s) => s.replace(/script|javascript/i, (m) => m.slice(0, 3) + pick(["\t", "\n", "&#x09;", "&Tab;"]) + m.slice(3)),
  (s) => s.replace(/ /g, () => pick([" ", "/", "\t", "%20"])),
  (s) => s.replace(/<(\w)/, "<$1" + pick(["", "\u0000"])),
  (s) => encodeURIComponent(s),
  (s) => s + pick(["", "<!--", " //"]),
];
const BENIGN = ["O'Brien & Sons", "3 < 5 and 7 > 2", "R&D budget: $4,200", "Email me at a.b@campus.edu", "Use the <b> tag sparingly", "price > 100", "C:\\Users\\Docs", "I love network labs!"];
export function XssLab() {
  const [n, setN] = useState(200); const [out, setOut] = useState<null | { total: number; blocked: number; missed: string[]; fp: number }>(null);
  const run = () => { let blocked = 0; const missed: string[] = [];
    for (let i = 0; i < n; i++) { let p = pick(BASE); const k = 1 + Math.floor(Math.random() * 3); for (let j = 0; j < k; j++) p = pick(MUT)(p); if (checkInput(p).safe) { if (missed.length < 8 && !missed.includes(p)) missed.push(p); } else blocked++; }
    const fp = BENIGN.filter((b) => !checkInput(b).safe).length; setOut({ total: n, blocked, missed, fp }); };
  return (
    <Lab eyebrow="XSS" title="Mutation fuzzer" note="Randomly mutates attack strings (case changes, HTML entities, tabs, URL encoding) and runs them through this site's real input validator. Every run is different.">
      <div className="lab-row"><label className="lab-sl">Attempts <b>{n}</b><input type="range" min={50} max={1000} step={50} value={n} onChange={(e) => setN(+e.target.value)} /></label><button className="nm-btn" onClick={run}>▶ Run fuzz</button></div>
      {out && <div className="lab-card"><div className="lab-stats"><span>Attempts <b>{out.total}</b></span><span>Blocked <b>{out.blocked}</b></span><span>Rate <b>{((out.blocked / out.total) * 100).toFixed(1)}%</b></span><span>Benign wrongly blocked <b className={out.fp ? "bad" : ""}>{out.fp}/{BENIGN.length}</b></span></div>
        {out.missed.length ? <><h3>Strings that got through ({out.missed.length} shown)</h3><pre className="lab-pre">{out.missed.map((m) => m.replace(/\u0000/g, "\\0")).join("\n")}</pre><p className="lab-small">Each one is a candidate gap to fix in the validator. (Real defence also relies on output encoding and the page's CSP.)</p></> : <p className="lab-small">Nothing got through this run. Run again — mutations are random.</p>}</div>}
    </Lab>
  );
}

export const LABS: Record<string, () => ReactElement> = { network: NetworkLab, database: DatabaseLab };
export default function PageLab({ page }: { page: string }) { const C = LABS[page]; return C ? <C /> : null; }
void NODES;
