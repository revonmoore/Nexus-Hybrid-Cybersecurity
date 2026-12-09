import { useEffect, useRef, useState } from "react";
import "./platform.css";
import { useSim } from "./trafficSim";

const fmt = (n: number) => Math.round(n).toLocaleString();
function useCount(target: number) {
  const [v, setV] = useState(target); const r = useRef(target);
  useEffect(() => { let raf = 0; const f = () => { r.current += (target - r.current) * 0.12; setV(r.current); if (Math.abs(target - r.current) > 0.5) raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf); }, [target]);
  return v;
}
function Stat({ label, value, unit, dec = 0 }: { label: string; value: number; unit?: string; dec?: number }) {
  const v = useCount(value); return <div className="cs-stat"><b>{dec ? v.toFixed(dec) : fmt(v)}<em>{unit}</em></b><span>{label}</span></div>;
}

const FEATURES = [
  { id: "see", name: "See everything", h: "Full-fidelity traffic visibility", p: "Every flow, protocol and top talker on one live map. Filter by node, protocol or free-text and drill from a global arc down to a single packet.", pts: ["Live global flow map", "Protocol and talker breakdown", "Packet-level inspector"] },
  { id: "find", name: "Detect early", h: "Detection that explains itself", p: "Rolling-baseline statistics, port-window, failure-rate, beacon-timing and volume detectors each tell you exactly why they fired, with the numbers behind it.", pts: ["DDoS, scan, brute-force, beacon, exfiltration", "Mean-time-to-detect measured per incident", "False-positive feedback loop"] },
  { id: "act", name: "Respond fast", h: "One-click containment", p: "Block a source, rate-limit a flood or acknowledge an incident straight from the queue — or let auto-mitigation act within seconds and watch the numbers fall.", pts: ["Block, rate-limit, acknowledge, dismiss", "Auto-mitigation mode", "Blocklist you can review and undo"] },
  { id: "prove", name: "Prove it", h: "Evidence and reporting", p: "Real browser measurements, research-grade model comparisons and security self-tests sit beside the live feed, so claims are backed by numbers you can reproduce.", pts: ["Measured latency, jitter, loss and speed", "Model comparison with confidence intervals", "Security self-test battery"] },
];
const FAQ = [
  ["Is the traffic on the console real?", "The Live Operations Console runs on a clearly labelled simulated demo feed so every visitor can trigger attacks safely. The Network Monitor page shows real measurements taken from your own browser."],
  ["How does detection work?", "Five detectors run on the stream: a rolling z-score for floods, a distinct-port window for scans, a failure-rate window for brute force, interval-variance for botnet beacons and a byte-volume window for exfiltration."],
  ["Can it protect a real network?", "The platform is a working prototype. Connecting it to a live network needs a sensor (span port or flow export) feeding the same detectors — that integration is on the roadmap."],
  ["Is my data stored anywhere?", "Demo-request details are saved only in your own browser. No server receives them in this build."],
];

export default function CompanySections({ go }: { go: (id: string) => void }) {
  const s = useSim();
  const [tab, setTab] = useState(0); const [sensors, setSensors] = useState(8); const [gbps, setGbps] = useState(10); const [annual, setAnnual] = useState(true);
  const [open, setOpen] = useState<number | null>(0);
  const [sent, setSent] = useState(false); const [err, setErr] = useState("");
  const f = FEATURES[tab]!;
  const monthly = Math.round((sensors * 49 + gbps * 18) * (annual ? 0.8 : 1));
  const plan = monthly < 400 ? "Starter" : monthly < 1500 ? "Growth" : "Enterprise";
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const d = new FormData(e.currentTarget); const email = String(d.get("email") ?? "");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { setErr("Enter a valid email address."); return; }
    try { const k = "nx-leads"; const a = JSON.parse(localStorage.getItem(k) || "[]"); a.push({ name: String(d.get("name") ?? "").slice(0, 80), email, org: String(d.get("org") ?? "").slice(0, 80), note: String(d.get("note") ?? "").slice(0, 500), at: new Date().toISOString() }); localStorage.setItem(k, JSON.stringify(a)); } catch { /* storage unavailable */ }
    setErr(""); setSent(true);
  };
  return (
    <div className="cs">
      <section className="cs-band">
        <div className="cs-tag"><i /> LIVE FEED — numbers below change in real time</div>
        <div className="cs-stats">
          <Stat label="packets analysed this session" value={s.pktsTotal} />
          <Stat label="current throughput (Mbps)" value={s.mbps} dec={1} />
          <Stat label="threats contained" value={s.alerts.filter((a) => a.status === "mitigated").length} />
          <Stat label="mean time to detect (s)" value={s.avgMttd} dec={1} />
        </div>
        <button className="nm-btn" onClick={() => go("platform")}>Launch the live console →</button>
      </section>

      <section className="cs-sec">
        <h2 className="cs-h">The future of network traffic intelligence</h2>
        <div className="cs-tabs">{FEATURES.map((x, i) => <button key={x.id} className={i === tab ? "on" : ""} onClick={() => setTab(i)}>{x.name}</button>)}</div>
        <div className="cs-feat" key={f.id}><div><h3>{f.h}</h3><p>{f.p}</p><ul>{f.pts.map((p) => <li key={p}>{p}</li>)}</ul>
          <button className="nm-btn ghost" onClick={() => go(tab === 3 ? "monitor" : "platform")}>See it live →</button></div>
          <div className="cs-pipe">{["Capture", "Analyse", "Detect", "Respond"].map((n, i) => <div key={n} className={"cs-node" + (i === [0, 2, 3, 1][tab] ? " on" : "")}><i style={{ animationDelay: i * 0.4 + "s" }} />{n}</div>)}</div></div>
      </section>

      <section className="cs-sec">
        <h2 className="cs-h">Pricing that scales with your traffic</h2>
        <p className="cs-sub">Illustrative pricing for this concept — adjust the sliders to size a deployment.</p>
        <div className="cs-price">
          <div className="cs-ctl">
            <label>Sensors <b>{sensors}</b><input type="range" min={1} max={100} value={sensors} onChange={(e) => setSensors(+e.target.value)} /></label>
            <label>Monitored throughput <b>{gbps} Gbps</b><input type="range" min={1} max={100} value={gbps} onChange={(e) => setGbps(+e.target.value)} /></label>
            <div className="pf-seg"><button className={!annual ? "on" : ""} onClick={() => setAnnual(false)}>Monthly</button><button className={annual ? "on" : ""} onClick={() => setAnnual(true)}>Annual −20%</button></div>
          </div>
          <div className="cs-plans">{["Starter", "Growth", "Enterprise"].map((p) => <div key={p} className={"cs-plan" + (p === plan ? " on" : "")}><span>{p}</span>{p === plan ? <b>${monthly.toLocaleString()}<em>/mo</em></b> : <b>—</b>}<small>{p === "Starter" ? "Small sites and labs" : p === "Growth" ? "Growing multi-site teams" : "Carrier and campus scale"}</small></div>)}</div>
        </div>
      </section>

      <section className="cs-sec">
        <h2 className="cs-h">Questions</h2>
        <div className="cs-faq">{FAQ.map(([q, a], i) => <div key={q} className={"cs-q" + (open === i ? " on" : "")}><button onClick={() => setOpen(open === i ? null : i)}>{q}<span>{open === i ? "−" : "+"}</span></button><div className="cs-a"><p>{a}</p></div></div>)}</div>
      </section>

      <section className="cs-sec cs-contact">
        <h2 className="cs-h">Request a demo</h2>
        {sent ? <div className="cs-ok">✓ Thanks — your request is saved in this browser. (No server is connected in this build.)</div> :
          <form onSubmit={submit} noValidate>
            <input name="name" placeholder="Your name" maxLength={80} /><input name="email" placeholder="Work email" maxLength={120} /><input name="org" placeholder="Organisation" maxLength={80} />
            <textarea name="note" placeholder="What traffic do you want to monitor?" maxLength={500} rows={3} />
            {err && <div className="cs-err">{err}</div>}<button className="nm-btn" type="submit">Request demo</button></form>}
      </section>
    </div>
  );
}
