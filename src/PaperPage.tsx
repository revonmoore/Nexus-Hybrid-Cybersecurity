import { useEffect, useState } from "react";
import "./monitor.css";
import PageHero from "./PageHero";
import { asset } from "./base";
import { OVERLEAF_URL, PAPER_PDF } from "./paperConfig";

const FACTS: [string, string][] = [["IEEE", "conference format"], ["6 pages", "full written report"], ["5 tables", "results and comparisons"], ["8 figures", "charts and diagrams"]];
const PARTS: { title: string; desc: string; go: string; cta: string }[] = [
  { title: "Botnet detection", desc: "Detectors trained on normal traffic only, then tested on held-out botnet flows.", go: "botnet", cta: "Open the results" },
  { title: "DoS and DDoS detection", desc: "A baseline plus threshold rule scored against real attack traffic.", go: "ddos", cta: "Open the results" },
  { title: "Model comparison", desc: "Several models scored on the same test flows with precision, recall and F1.", go: "models", cta: "Open the results" },
];

export function PaperPage({ go }: { go?: (id: string) => void }) {
  const [hasPdf, setHasPdf] = useState(false);
  const pdfUrl = asset(PAPER_PDF);
  useEffect(() => {
    let live = true;
    fetch(pdfUrl, { method: "HEAD", cache: "no-store" })
      .then((r) => { if (live) setHasPdf(r.ok && /pdf/i.test(r.headers.get("content-type") || "")); })
      .catch(() => { if (live) setHasPdf(false); });
    return () => { live = false; };
  }, [pdfUrl]);
  return (
    <div className="nm">
      <PageHero title="Research Paper" sub="The written report for this project, kept in Overleaf." />
      <div className="nm-wrap">
        <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, margin: "0 0 16px" }}>
          {FACTS.map(([n, l]) => (
            <div key={l} className="nm-card" style={{ padding: "14px 16px", margin: 0 }}>
              <dt style={{ fontSize: 24.2, fontWeight: 700 }}>{n}</dt>
              <dd style={{ margin: 0, opacity: 0.75, fontSize: 17.1 }}>{l}</dd>
            </div>
          ))}
        </dl>
        <div className="nm-card" style={{ padding: "26px 28px", marginBottom: 24 }}>
          {OVERLEAF_URL ? (
            <>
              <p style={{ margin: "0 0 22px", lineHeight: 1.75 }}>The paper is written in LaTeX on Overleaf. Overleaf does not allow its pages to be shown inside other sites, so the button opens it in a new tab.</p>
              <a className="nm-btn" href={OVERLEAF_URL} target="_blank" rel="noopener noreferrer">Open the paper in Overleaf</a>
            </>
          ) : (
            <p style={{ margin: 0 }}>The Overleaf link has not been added yet. It is set in <code>src/paperConfig.ts</code>.</p>
          )}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12, marginBottom: 16 }}>
          {PARTS.map((p) => (
            <div key={p.title} className="nm-card" style={{ padding: 18, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 17.6 }}>{p.title}</h3>
              <p style={{ margin: 0, fontSize: 17.6, lineHeight: 1.6, opacity: 0.85, flex: 1 }}>{p.desc}</p>
              {go && <button type="button" className="nm-btn" style={{ alignSelf: "flex-start" }} onClick={() => go(p.go)}>{p.cta}</button>}
            </div>
          ))}
        </div>
        {hasPdf && (
          <div className="nm-card" style={{ padding: 12 }}>
            <iframe title="Research paper PDF" src={pdfUrl} style={{ width: "100%", height: "80vh", border: 0, background: "#fff" }} />
            <p style={{ margin: "8px 4px 0" }}><a href={pdfUrl} target="_blank" rel="noopener noreferrer">Open the PDF in its own tab</a></p>
          </div>
        )}
      </div>
    </div>
  );
}
