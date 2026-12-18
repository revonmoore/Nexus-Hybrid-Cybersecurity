/* Where the voice server lives. Empty on the laptop (same address as the site); on GitHub Pages the build sets VITE_API_BASE to the hosted voice server. */
export const API_BASE: string = String(import.meta.env.VITE_API_BASE ?? "").replace(/\/+$/, "");
