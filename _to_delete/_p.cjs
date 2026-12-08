const fs=require("fs");let t=fs.readFileSync("src/PaperPage.tsx","utf8");
const rep=(a,b)=>{if(!t.includes(a))throw new Error("missing "+a.slice(0,30));t=t.replace(a,()=>b)};
rep(`export function PaperPage() {`,`const FACTS: [string, string][] = [["IEEE", "conference format"], ["6 pages", "full written report"], ["5 tables", "results and comparisons"], ["8 figures", "charts and diagrams"]];
const PARTS: { title: string; desc: string; go: string; cta: string }[] = [
  { title: "Botnet detection", desc: "Detectors trained on normal traffic only, then tested on held-out botnet flows.", go: "botnet", cta: "Open the results" },
  { title: "DoS and DDoS detection", desc: "A baseline plus threshold rule scored against real attack traffic.", go: "ddos", cta: "Open the results" },
  { title: "Model comparison", desc: "Several models scored on the same test flows with precision, recall and F1.", go: "models", cta: "Open the results" },
];

export function PaperPage({ go }: { go?: (id: string) => void }) {`);
rep(`      <div className="nm-wrap">
`,`      <div className="nm-wrap">
        <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, margin: "0 0 16px" }}>
          {FACTS.map(([n, l]) => (
            <div key={l} className="nm-card" style={{ padding: "14px 16px", margin: 0 }}>
              <dt style={{ fontSize: 22, fontWeight: 700 }}>{n}</dt>
              <dd style={{ margin: 0, opacity: 0.75, fontSize: 13 }}>{l}</dd>
            </div>
          ))}
        </dl>
`);
rep(`        {hasPdf && (`,`        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12, marginBottom: 16 }}>
          {PARTS.map((p) => (
            <div key={p.title} className="nm-card" style={{ padding: 18, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>{p.title}</h3>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, opacity: 0.85, flex: 1 }}>{p.desc}</p>
              {go && <button type="button" className="nm-btn" style={{ alignSelf: "flex-start" }} onClick={() => go(p.go)}>{p.cta}</button>}
            </div>
          ))}
        </div>
        {hasPdf && (`);
fs.writeFileSync("src/PaperPage.tsx",t);
let a=fs.readFileSync("src/App.tsx","utf8");a=a.replace("<PaperPage />","<PaperPage go={go} />");fs.writeFileSync("src/App.tsx",a);
