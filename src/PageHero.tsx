import "./pagehero.css";
import { SigViz, CountUp, type Kind } from "./Anim";
import Lab from "./Labs";

/* Shared header for the Security Operations pages. Every figure is a fixed fact stated on the page itself
   (dataset sizes, control counts, thresholds); nothing here is a live or simulated reading. */

type Meta = { crumb: string; icon: string; stats: [string, string][]; root?: string };

const META: Record<string, Meta> = {
  "Network Monitor": { crumb: "Monitoring", root: "Nexus", icon: "", stats: [["Browser", "probes run from your own device"], ["Measured", "status and latency come from real requests"], ["Live", "service status refreshes automatically"]] },
  "Live Operations Console": { crumb: "Monitoring", root: "Nexus", icon: "", stats: [["5", "attack types you can inject"], ["Simulated", "demo traffic, not your own network"], ["Packet-level", "click any packet to inspect it"]] },
  "The Last Lantern": { crumb: "Film", root: "Nexus", icon: "", stats: [] },
  "Research Paper": { crumb: "Research", root: "Nexus", icon: "", stats: [] },
  "About Me": { crumb: "Profile", root: "Nexus", icon: "", stats: [["Kean University", "senior year"], ["IT + Cybersecurity", "major and minor"], ["Hands-on", "labs, builds and projects"]] },
  "Technology Interests": { crumb: "Profile", root: "Nexus", icon: "", stats: [["Networking", "primary interest"], ["Systems admin", "career direction"], ["Cloud", "skill to grow"]] },
  "Cybersecurity Awareness": { crumb: "Profile", root: "Nexus", icon: "", stats: [["Threat detection", "topic being studied"], ["Network security", "how attackers find weaknesses"], ["Defense", "applying habits consistently"]] },
  "Network Security Dashboard": { crumb: "Monitoring", icon: "M3 12h4l3-8 4 16 3-8h4", stats: [["15 s", "automatic refresh"], ["MySQL", "where events are read from"], ["Unverified", "every status, until a real check passes"]] },
  "Threat Model": { crumb: "Risk", icon: "M12 2l8 4v6c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6l8-4zM9 12l2 2 4-4", stats: [["6", "STRIDE threat categories"], ["6", "controls tested live"], ["1 to 25", "risk = likelihood × impact"]] },
  "Secure Architecture": { crumb: "Defense", icon: "M3 7l9-4 9 4-9 4-9-4zM3 12l9 4 9-4M3 17l9 4 9-4", stats: [["4", "layers: browser, hosting, API, database"], ["Live", "verification of each control"], ["Layered", "each layer re-checks its input"]] },
  "DoS / DDoS Detection": { crumb: "Detection", icon: "M3 17l5-6 4 4 8-10M3 21h18", stats: [["Baseline + 4σ", "rate rule, floor 20 req/s"], ["20 / s", "throttle limit"], ["CICIDS2017", "real attack traffic scored"]] },
  "XSS Security": { crumb: "Defense", icon: "M8 8l-5 4 5 4M16 8l5 4-5 4M14 5l-4 14", stats: [["4", "layers: validate, escape, CSP, log"], ["Live", "payload tester"], ["Tested", "against a mutation fuzzer"]] },
  "Botnet Detection": { crumb: "Research", root: "Nexus", icon: "M12 4a3 3 0 100 6 3 3 0 000-6zM5 18a3 3 0 100-6 3 3 0 000 6zM19 18a3 3 0 100-6 3 3 0 000 6zM9.5 9.5L6.5 12.5M14.5 9.5l3 3", stats: [["176,038", "real flows measured"], ["Normal-only", "training for the detectors"], ["Held-out", "botnet flows for testing"]] },
  "Model Comparison": { crumb: "Research", root: "Nexus", icon: "M4 20V10M10 20V4M16 20v-8M22 20H2", stats: [["Same", "test flows for every model"], ["70 / 30", "time-ordered split by block"], ["F1", "primary score, with precision and recall"]] },
};

const KIND: Record<string, Kind> = { "Network Monitor": "topo", "Live Operations Console": "network", "The Last Lantern": "bot", "Research Paper": "paper", "Network Operations": "globe", "About Me": "terminal", "Technology Interests": "orbit", "Cybersecurity Awareness": "phish", "Threat Model": "radar", "Secure Architecture": "layers", "DoS / DDoS Detection": "spike", "XSS Security": "shield", "Botnet Detection": "botnet", "Model Comparison": "bars", "Network Security Dashboard": "pulse" };

export default function PageHero({ title, sub }: { title: string; sub: string }) {
  const m = META[title];
  return (
    <>
    <header className="ph">
      <div className="ph-main">
        <nav className="ph-crumb" aria-label="Breadcrumb"><span>{m?.root ?? "Security Operations"}</span><i>/</i><span>{m?.crumb ?? "Overview"}</span></nav>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      <div className="ph-ico" aria-hidden="true"><SigViz kind={KIND[title] ?? "pulse"} /></div>
      {m && m.stats.length > 0 && <dl className="ph-stats">{m.stats.map(([n, l]) => <div key={l}><dt><CountUp value={n} /></dt><dd>{l}</dd></div>)}</dl>}
    </header>
    <Lab title={title} />
    </>
  );
}
