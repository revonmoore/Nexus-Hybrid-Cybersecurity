import { useModelData, type ModelSource } from "./ModelData";
import type { ReactNode } from "react";
import { GlobeViz, CountUp } from "./Anim";
import "./landing.css";
import Playground from "./Playground";

/* Home landing: product hero, platform grid, security posture. All figures quoted here are the measured results
   shown on the Model Comparison page or controls that exist in the code; the dashboard picture is labelled as a layout preview. */

type Go = (id: string) => void;

const NODES: { id: string; x: number; y: number; label: string }[] = [
  { id: "n1", x: 280, y: 52, label: "Edge router" },
  { id: "n2", x: 452, y: 130, label: "Firewall" },
  { id: "n3", x: 500, y: 290, label: "Core switch" },
  { id: "n4", x: 392, y: 420, label: "API servers" },
  { id: "n5", x: 168, y: 420, label: "Database" },
  { id: "n6", x: 60, y: 290, label: "Branch office" },
  { id: "n7", x: 108, y: 130, label: "Wi-Fi / users" },
];
const CX = 280, CY = 236;

export function HeroVisual() {
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  return (
    <svg className="ld-viz" viewBox="0 0 560 480" role="img" aria-label="Diagram of network traffic flowing from sites into the Nexus core, with a hostile source blocked at the firewall">
      <defs>
        <radialGradient id="ldCore" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="var(--primary)" stopOpacity=".55" /><stop offset="1" stopColor="var(--primary)" stopOpacity="0" /></radialGradient>
        <linearGradient id="ldLink" x1="0" x2="1"><stop offset="0" stopColor="var(--primary)" stopOpacity=".15" /><stop offset="1" stopColor="var(--primary)" stopOpacity=".55" /></linearGradient>
      </defs>
      <circle cx={CX} cy={CY} r="205" fill="none" stroke="rgba(255,255,255,.05)" />
      <circle cx={CX} cy={CY} r="140" fill="none" stroke="rgba(255,255,255,.06)" />
      <circle cx={CX} cy={CY} r="78" fill="none" stroke="rgba(255,255,255,.08)" />
      <circle cx={CX} cy={CY} r="120" fill="url(#ldCore)" />
      {NODES.map((n) => <path key={n.id} id={"p" + n.id} d={`M${n.x},${n.y} L${CX},${CY}`} stroke="url(#ldLink)" strokeWidth="1.5" fill="none" />)}
      {/* hostile source -> firewall (blocked) */}
      <path id="pthreat" d="M548,24 L452,130" stroke="rgba(255,77,109,.55)" strokeWidth="1.5" strokeDasharray="5 5" fill="none" />
      {NODES.map((n) => (
        <g key={n.id}>
          <circle cx={n.x} cy={n.y} r="17" fill="#0b1226" stroke="var(--primary)" strokeOpacity=".7" />
          <circle cx={n.x} cy={n.y} r="5" fill="var(--primary)" />
          <text x={n.x} y={n.y + 34} textAnchor="middle" className="ld-lbl">{n.label}</text>
        </g>
      ))}
      <g><circle cx="548" cy="24" r="12" fill="#1a0b14" stroke="#ff4d6d" /><text x="540" y="52" textAnchor="end" className="ld-lbl bad">Unknown source</text></g>
      <circle cx={CX} cy={CY} r="34" fill="#0b1226" stroke="var(--primary)" strokeWidth="2" />
      <text x={CX} y={CY + 5} textAnchor="middle" className="ld-core">NEXUS</text>
      {!reduce && NODES.map((n, i) => (
        <circle key={"pk" + n.id} r="3.5" fill="var(--primary)">
          <animateMotion dur={`${4.2 + (i % 4) * 0.9}s`} begin={`-${(i * 1.3).toFixed(1)}s`} repeatCount="indefinite" keyPoints="0;1" keyTimes="0;1" calcMode="linear"><mpath href={"#p" + n.id} /></animateMotion>
        </circle>
      ))}
      {!reduce && (
        <circle r="4" fill="#ff4d6d">
          <animateMotion dur="3.6s" repeatCount="indefinite" keyPoints="0;1" keyTimes="0;1" calcMode="linear"><mpath href="#pthreat" /></animateMotion>
          <animate attributeName="opacity" values="1;1;0" keyTimes="0;.9;1" dur="3.6s" repeatCount="indefinite" />
        </circle>
      )}
      <g transform="translate(452,130)"><path d="M0,-11 L9,-6 V3 C9,9 4,12 0,14 C-4,12 -9,9 -9,3 V-6 Z" fill="#0b1226" stroke="#3dffa0" strokeWidth="1.6" transform="translate(0,-26)" /><path d="M-3.5,-24 L-0.5,-21 L4,-28" stroke="#3dffa0" strokeWidth="1.6" fill="none" /></g>
    </svg>
  );
}

const TICKER = ["Traffic monitoring", "Intrusion signatures", "DoS / DDoS detection", "Botnet detection", "XSS defense", "Threat modeling", "Role-based access", "Rate limiting", "Auto-blocking", "Ticketing with SLAs", "Job queues", "Audit logging"];

const statsFor = (m: ModelSource | null): [string, string][] => [
  [m ? String(m.models.length) : "…", "detection models compared"],
  [m ? m.best.f1.toFixed(3) : "…", m ? `best F1 score (${m.best.model})` : "best F1 score"],
  [m ? m.testRows.toLocaleString("en-US") : "…", "held-out test flows"],
  ["5", "threat levels, one user to global"],
];

const FEATURES: { id: string; t: string; d: string; icon: string }[] = [
  { id: "monitor", t: "Traffic monitoring", d: "Measure latency, jitter, loss and throughput, and watch service health from one screen.", icon: "M3 17l5-6 4 4 8-10M3 21h18" },
  { id: "database", t: "Operations center", d: "Devices, topology, tickets, job queues and an error queue backed by MySQL, with a five-level threat scale.", icon: "M4 6h16M4 12h16M4 18h10" },
  { id: "ddos", t: "DoS / DDoS detection", d: "A working request-rate detector with throttling, plus models scored on real attack traffic.", icon: "M12 3l9 16H3L12 3zM12 10v4M12 17h.01" },
  { id: "botnet", t: "Botnet detection", d: "Flow-level classifiers trained on normal traffic and tested against botnet captures.", icon: "M12 4a3 3 0 100 6 3 3 0 000-6zM5 18a3 3 0 100-6 3 3 0 000 6zM19 18a3 3 0 100-6 3 3 0 000 6zM9.5 9.5L6.5 12.5M14.5 9.5l3 3" },
  { id: "threat", t: "Threat modeling", d: "STRIDE threats for this site, each tied to a control that is tested live.", icon: "M12 2l8 4v6c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6l8-4z" },
  { id: "models", t: "Model research", d: "Twelve detectors, one dataset, one split, one scoreboard. Methods and limits are stated.", icon: "M4 20V10M10 20V4M16 20v-8M22 20H2" },
];

const CONTROLS: [string, string][] = [
  ["Passwords", "bcrypt hashing at cost 12; accounts lock for 15 minutes after 5 failed sign-ins"],
  ["Multi-factor", "Time-based one-time codes (TOTP) for protected accounts"],
  ["Access control", "Role-based permissions; sensitive routes require a signed-in role"],
  ["Database", "Parameterized queries only; request bodies capped at 64 KB"],
  ["Request filter", "Rejects injection and script attempts, refuses cross-site posts, and bans repeat offenders"],
  ["Browser", "Content-Security-Policy and secure headers; HttpOnly, SameSite=Strict session cookie"],
  ["Rate limiting", "Per-address limits on sign-in and on the whole API"],
  ["Audit trail", "Sensitive actions are written to an audit log"],
];

function Ico({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

export default function Landing({ go, avatar, ops = false }: { go: Go; avatar?: ReactNode; ops?: boolean }) {
  const models = useModelData();
  const open = (id: string) => { go(id); window.scrollTo({ top: 0 }); };
  return (
    <div className="ld">
      <section className="ld-hero">
        <div className="ld-hero-copy">
          <span className="ld-pill"><i />Network traffic intelligence</span>
          <h1>See every packet.<br /><span>Stop every threat.</span></h1>
          <p>Nexus watches your network traffic, detects attacks with models measured on real data, and turns alerts into tracked incidents, all in one platform.</p>
          <div className="ld-cta">
            {ops && <button className="ld-btn primary" onClick={() => open("database")}>Open the Operations Center</button>}
            <button className="ld-btn" onClick={() => open("monitor")}>View Network Monitor</button>
          </div>
          <dl className="ld-stats">{statsFor(models).map(([n, l]) => <div key={l}><dt><CountUp value={n} /></dt><dd>{l}</dd></div>)}</dl>
        </div>
        <div className="ld-hero-viz"><GlobeViz /></div>
      </section>

      <Playground />

      <div className="fx-ticker" aria-hidden="true"><div className="fx-ticker-track">{[0, 1].map((k) => TICKER.map((t) => <span key={k + t}>{t}</span>))}</div></div>

      <section className="ld-sec">
        <div className="ld-head"><span>Platform</span><h2>Everything a network team needs, in one place</h2><p>Monitor, detect, investigate and respond without switching tools.</p></div>
        <div className="ld-grid">
          {FEATURES.filter((f) => ops || f.id !== "database").map((f) => (
            <button key={f.id} className="ld-card" onClick={() => open(f.id)}>
              <span className="ld-ico"><Ico d={f.icon} /></span>
              <h3>{f.t}</h3><p>{f.d}</p><em>Open <b>→</b></em>
            </button>
          ))}
        </div>
      </section>

      <section className="ld-sec ld-split">
        <div>
          <div className="ld-head left"><span>Operations</span><h2>From a spike in traffic to a closed ticket</h2></div>
          <ol className="ld-steps">
            <li><b>Measure</b><span>A sensor on your network records throughput, connections, listening ports and ping times to your gateway and DNS.</span></li>
            <li><b>Detect</b><span>Rules and models flag new listeners, suspicious ports, unreachable devices and attack signatures.</span></li>
            <li><b>Respond</b><span>Each event gets a level from 1 (one user) to 5 (global) by how far it reaches, opens a ticket with an SLA, and runs through a job queue with a visible error queue.</span></li>
          </ol>
          {ops && <button className="ld-btn primary" onClick={() => open("database")}>See the Operations Center</button>}
        </div>
        <div className="ld-mock" aria-label="Layout preview of the Operations Center">
          <div className="ld-mock-bar"><i /><i /><i /><span>Interface preview (layout only, not live data)</span></div>
          <div className="ld-mock-kpis">{["Devices online", "Open threats", "Active tickets", "Queue depth"].map((k) => <div key={k}><small>{k}</small><b>—</b></div>)}</div>
          <svg viewBox="0 0 400 120" preserveAspectRatio="none" className="ld-mock-chart"><path d="M0,90 C40,80 60,40 100,50 S170,100 210,60 280,20 320,40 380,30 400,25 L400,120 L0,120Z" fill="var(--primary)" opacity=".14" /><path d="M0,90 C40,80 60,40 100,50 S170,100 210,60 280,20 320,40 380,30 400,25" fill="none" stroke="var(--primary)" strokeWidth="2" /></svg>
          <div className="ld-mock-levels">{[["5 Critical", "#ff3b5c"], ["4 High", "#ff8a2a"], ["3 Moderate", "#ffd24a"], ["2 Low", "#3dffa0"], ["1 Minuscule", "#3dd5f3"]].map(([l, c]) => <div key={l}><i style={{ background: c }} />{l}</div>)}</div>
        </div>
      </section>


      <section className="ld-sec ld-founder">
        <div className="ld-fig" aria-hidden="true">{avatar}</div>
        <div className="ld-fbody">
          <span className="ld-eyebrow">Founder</span>
          <h2>Built by Revon Moore</h2>
          <p>I'm a senior at Kean University majoring in Information Technology with a minor in Cybersecurity, with four years of hands-on experience in IT: technical support, computer setup, system configuration, and working across hardware and software.</p>
          <p>Nexus is the network I wanted to be able to see: real traffic, honest results, and a clear path from an alert to a fix.</p>
          <blockquote>"A more secure tomorrow starts with a more informed today."</blockquote>
          <div className="ld-chips"><span>Kean University</span><span>Information Technology</span><span>Cybersecurity minor</span><span>Class of December 2026</span></div>
          <div className="ld-cta"><button className="ld-btn primary" onClick={() => open("about")}>About me</button><button className="ld-btn" onClick={() => open("tech")}>My technology interests</button></div>
        </div>
      </section>

      <section className="ld-sec">
        <div className="ld-head"><span>Security</span><h2>Defense in depth, built into every request</h2><p>These controls exist in the code today. No system is unbreakable, so each layer assumes the one before it can fail.</p></div>
        <div className="ld-ctl">{CONTROLS.map(([t, d]) => <div key={t}><b>{t}</b><span>{d}</span></div>)}</div>
        <div className="ld-cta center"><button className="ld-btn" onClick={() => open("architecture")}>Read the architecture</button><button className="ld-btn" onClick={() => open("threat")}>See the threat model</button></div>
      </section>
    </div>
  );
}
