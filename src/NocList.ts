import { useCallback, useEffect, useState } from "react";

/* Fetches one Network Operations list from the server, already searched, filtered, sorted and paged by the database
   (see server/noc-list.cjs). Keeps the previous rows on screen while a new answer loads, so the table never flickers. */
export interface ListState<T, F> { rows: T[]; total: number; all: number; facets: F | null; loading: boolean; err: string }

export function useServerList<T, F = Record<string, unknown>>(kind: string, params: Record<string, string | number>, opts: { refresh?: unknown; enabled?: boolean } = {}) {
  const { refresh, enabled = true } = opts;
  const [st, setSt] = useState<ListState<T, F>>({ rows: [], total: 0, all: 0, facets: null, loading: true, err: "" });
  const [bump, setBump] = useState(0);
  const key = JSON.stringify(params);
  useEffect(() => {
    if (!enabled) return;
    let alive = true; const ctl = new AbortController();
    const t = window.setTimeout(async () => {
      try {
        const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
        const r = await fetch(`/api/noc/list/${kind}?${qs}`, { credentials: "include", signal: ctl.signal });
        if (!r.ok) throw new Error(r.status === 404 ? "Restart the server (npm run up) to turn on full-database search." : r.status === 401 || r.status === 403 ? "Sign in as the administrator to see this list." : `Server returned ${r.status}`);
        const j = await r.json();
        if (alive) setSt({ rows: j.rows ?? [], total: j.total ?? 0, all: j.all ?? 0, facets: j.facets ?? null, loading: false, err: "" });
      } catch (e) { if (alive && (e as Error).name !== "AbortError") setSt((s) => ({ ...s, loading: false, err: (e as Error).message || "Could not load the list" })); }
    }, 180);
    return () => { alive = false; window.clearTimeout(t); ctl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, key, refresh, enabled, bump]);
  const reload = useCallback(() => setBump((n) => n + 1), []);
  return { ...st, reload };
}
