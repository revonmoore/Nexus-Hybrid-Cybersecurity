import { useEffect, useState, type ReactNode } from "react";

export function Frame({ eyebrow, title, children, note }: { eyebrow: string; title: string; children: ReactNode; note?: string | null }) {
  return <section className="lb"><div className="lb-head"><span>{eyebrow}</span><h2>{title}</h2></div>{children}{note !== null && <p className="lb-note">{note ?? "Simulation in your browser. Nothing here touches a real system."}</p>}</section>;
}
export const useTick = (ms: number) => { const [, s] = useState(0); useEffect(() => { const id = setInterval(() => { if (!document.hidden) s((n) => n + 1); }, ms); return () => clearInterval(id); }, [ms]); };

