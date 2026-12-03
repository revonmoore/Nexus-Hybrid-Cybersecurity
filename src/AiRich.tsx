import { useEffect, useState, type ReactNode } from "react";

/** ids of assistant messages that were just created, so they type out instead of appearing all at once */
export const FRESH = new Set<string>();

function inline(s: string, k: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const t = m[0];
    out.push(t.startsWith("**")
      ? <strong key={k + i++} style={{ color: "#fff", fontWeight: 700 }}>{t.slice(2, -2)}</strong>
      : <code key={k + i++} style={{ background: "rgba(0,210,200,.12)", color: "#7ff3ea", padding: "0 4px", borderRadius: 3, fontFamily: "var(--font-mono,'Courier New',monospace)", fontSize: 12 }}>{t.slice(1, -1)}</code>);
    last = m.index + t.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

/** Small markdown subset: **bold**, `code`, ``` blocks, bullets and numbered lines. */
export function Rich({ text }: { text: string }) {
  const parts = text.split("```");
  return (
    <>
      {parts.map((p, pi) => {
        if (pi % 2 === 1) {
          return (
            <pre key={pi} style={{ margin: "6px 0", padding: "8px 10px", background: "rgba(0,0,0,.45)", border: "1px solid rgba(0,210,200,.22)", borderRadius: 4, fontFamily: "var(--font-mono,'Courier New',monospace)", fontSize: 11.5, lineHeight: 1.55, color: "#9ff7ef", overflowX: "auto", whiteSpace: "pre" }}>
              {p.replace(/^\n/, "").replace(/\n$/, "")}
            </pre>
          );
        }
        return p.split("\n").map((ln, li) => {
          const key = `${pi}-${li}`;
          const b = /^\s*(?:[•\-*])\s+(.*)$/.exec(ln);
          if (b) return <div key={key} style={{ display: "flex", gap: 7, paddingLeft: 2 }}><span style={{ color: "var(--primary,#00d2c8)" }}>▸</span><span>{inline(b[1]!, key)}</span></div>;
          const n = /^\s*(\d+)[.)]\s+(.*)$/.exec(ln);
          if (n) return <div key={key} style={{ display: "flex", gap: 7, paddingLeft: 2 }}><span style={{ color: "var(--primary,#00d2c8)", minWidth: 14 }}>{n[1]}.</span><span>{inline(n[2]!, key)}</span></div>;
          if (!ln.trim()) return li === 0 || li === p.split("\n").length - 1 ? null : <div key={key} style={{ height: 6 }} />;
          return <div key={key}>{inline(ln, key)}</div>;
        });
      })}
    </>
  );
}

/** Reveals an assistant reply progressively (only for messages in FRESH), then renders it with Rich. */
export function Streamed({ id, text }: { id: string; text: string }) {
  const [n, setN] = useState(() => (FRESH.has(id) ? 0 : text.length));
  useEffect(() => {
    if (!FRESH.has(id)) { setN(text.length); return; }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { FRESH.delete(id); setN(text.length); return; }
    const step = Math.max(2, Math.ceil(text.length / 70));
    const t = window.setInterval(() => {
      setN((c) => {
        const next = Math.min(text.length, c + step);
        if (next >= text.length) { window.clearInterval(t); FRESH.delete(id); }
        return next;
      });
    }, 22);
    return () => window.clearInterval(t);
  }, [id, text]);
  const shown = text.slice(0, n);
  return <><Rich text={shown} />{n < text.length && <span style={{ display: "inline-block", width: 7, height: 13, marginLeft: 2, background: "var(--primary,#00d2c8)", verticalAlign: "-2px", opacity: 0.8 }} />}</>;
}
