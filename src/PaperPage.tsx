import { useEffect, useState } from "react";
import "./monitor.css";
import PageHero from "./PageHero";
import { asset } from "./base";
import { OVERLEAF_URL, PAPER_PDF } from "./paperConfig";

export function PaperPage() {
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
        <div className="nm-card" style={{ padding: 20, marginBottom: 16 }}>
          {OVERLEAF_URL ? (
            <>
              <p style={{ marginTop: 0 }}>The paper is written in LaTeX on Overleaf. Overleaf does not allow its pages to be shown inside other sites, so the button opens it in a new tab.</p>
              <a className="nm-btn" href={OVERLEAF_URL} target="_blank" rel="noopener noreferrer">Open the paper in Overleaf</a>
            </>
          ) : (
            <p style={{ margin: 0 }}>The Overleaf link has not been added yet. It is set in <code>src/paperConfig.ts</code>.</p>
          )}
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
