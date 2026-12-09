import type { ReactNode } from "react";

/* One filter bar for every Network Operations list: search, dropdown filters, sort with direction,
   a live "showing X of Y" count and a Clear button. Each list keeps its own state; this only draws it. */
export type Opt = [string, string];
export interface FilterSelect { label: string; value: string; set: (v: string) => void; options: Opt[] }

export function FilterBar({ q, setQ, placeholder = "Search…", selects = [], sorts, sort, setSort, desc, setDesc, shown, total, all, noun = "items", active, onClear, children }: {
  q: string; setQ: (v: string) => void; placeholder?: string; selects?: FilterSelect[];
  sorts?: Opt[]; sort?: string; setSort?: (v: string) => void; desc?: boolean; setDesc?: (v: boolean) => void;
  shown: number; total: number; all?: number; noun?: string; active: boolean; onClear: () => void; children?: ReactNode;
}) {
  return (
    <div className="nf-bar" role="search">
      <input className="pf-in nf-q" type="search" aria-label={placeholder} placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} />
      {selects.map((s) => (
        <select key={s.label} className="nsel nf-sel" aria-label={s.label} title={s.label} value={s.value} onChange={(e) => s.set(e.target.value)}>
          {s.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ))}
      {sorts && setSort && setDesc && (
        <span className="nf-sort">
          <select className="nsel nf-sel" aria-label="Sort by" title="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
            {sorts.map(([v, l]) => <option key={v} value={v}>Sort: {l}</option>)}
          </select>
          <button type="button" className="nbtn ghost nf-dir" aria-label={desc ? "Sorted high to low or newest first. Click to reverse" : "Sorted low to high or oldest first. Click to reverse"} title={desc ? "Newest / highest first" : "Oldest / lowest first"} onClick={() => setDesc(!desc)}>{desc ? "↓" : "↑"}</button>
        </span>
      )}
      {children}
      <span className="nf-count" aria-live="polite">Showing {shown} of {total} {noun}{all !== undefined && all !== total ? ` · ${all} before filters` : ""}</span>
      {active && <button type="button" className="nbtn ghost nf-clear" onClick={onClear}>Clear filters</button>}
    </div>
  );
}

export const byKey = <T,>(key: (x: T) => number | string, desc: boolean) => (a: T, b: T) => {
  const x = key(a), y = key(b); const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
  return desc ? -c : c;
};
export const ipKey = (ip: string) => ip.split(".").map((n) => n.padStart(3, "0")).join(".");
export const has = (hay: string, q: string) => !q.trim() || q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.toLowerCase().includes(w));
