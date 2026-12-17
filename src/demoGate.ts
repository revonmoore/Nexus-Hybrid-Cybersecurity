/* Shared by the arcade games. Each game plays itself as a demo when the page opens. The demo is silent until the visitor
   switches the sound on; pressing Play takes over with the normal sound setting. */

/** Wraps a sound object so every effect is skipped while `g.quiet` is true. Turning sound on or off is never blocked. */
export function makeGate() {
  const g = { quiet: true };
  const hush = <T extends object>(o: T): T =>
    new Proxy(o, {
      get: (t, k) => {
        const v = (t as Record<string | symbol, unknown>)[k];
        if (typeof v !== "function") return v;
        if (k === "setEnabled" || k === "enabled") return (v as (...x: unknown[]) => unknown).bind(t);
        return (...a: unknown[]) => (g.quiet ? undefined : (v as (...x: unknown[]) => unknown).apply(t, a));
      },
    });
  return { g, hush };
}
