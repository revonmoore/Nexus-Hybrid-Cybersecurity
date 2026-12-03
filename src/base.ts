/* Turns a site-root path such as "/research-data/x.json" into one that also works when the site is served from a
   sub-folder (GitHub Pages: /Nexus-Hybrid-Cybersecurity/). On the laptop BASE_URL is "/", so nothing changes. */
export const asset = (p: string): string => (import.meta.env.BASE_URL || "/") + p.replace(/^\//, "");
/* True when the site is a static copy with no API behind it (GitHub Pages). */
export const isStaticDemo = (): boolean => typeof location !== "undefined" && /\.github\.io$/i.test(location.hostname);
