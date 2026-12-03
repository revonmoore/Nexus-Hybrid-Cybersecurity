import { useState } from "react";
import { isStaticDemo } from "./base";

/* Shown only on the GitHub Pages copy, where there is no server behind the site. */
export default function DemoBanner() {
  const [open, setOpen] = useState(true);
  if (!isStaticDemo() || !open) return null;
  return (
    <div role="note" style={{ position: "fixed", left: 12, bottom: 12, zIndex: 9999, maxWidth: 380, padding: "10px 12px", borderRadius: 10, background: "rgba(5,10,22,.94)", border: "1px solid rgba(255,255,255,.18)", color: "#e9f1ff", font: "12.5px/1.45 system-ui, sans-serif", boxShadow: "0 6px 24px rgba(0,0,0,.45)" }}>
      <b>Public site.</b> Research, labs and in-browser tools are fully available. Sign-in and live monitoring run on the Nexus server.{" "}
      <a href="https://github.com/revonmoore/Nexus-Hybrid-Cybersecurity" target="_blank" rel="noopener noreferrer" style={{ color: "#38e8d0" }}>Source code</a>
      <button type="button" onClick={() => setOpen(false)} aria-label="Dismiss" style={{ marginLeft: 10, background: "none", border: "1px solid rgba(255,255,255,.3)", color: "inherit", borderRadius: 6, cursor: "pointer", padding: "1px 7px" }}>Close</button>
    </div>
  );
}
