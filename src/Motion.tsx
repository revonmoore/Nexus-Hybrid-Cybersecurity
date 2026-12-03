import { useEffect } from "react";

/* Site-wide motion director: choreographed scroll reveals with staggered waves, pointer parallax,
   card drift, scroll-progress bar and a page-change sweep. Purely visual; never touches React-owned text. */
const REVEAL = ".home-panel,.hp-card,.nm-card,.nm-kpi,.nm-seg,.nm-row>.nm-btn,h1,h2,table,.page-content>div>section,.page-content section>div";

export default function Motion({ page }: { page: string }) {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.documentElement;
    const seen = new WeakSet<Element>();
    let batch = 0, batchT = 0;
    const io = new IntersectionObserver((es) => {
      const vis = es.filter((e) => e.isIntersecting);
      vis.forEach((e, k) => {
        const el = e.target as HTMLElement;
        el.style.setProperty("--mv-d", `${Math.min(k, 9) * 70}ms`);
        el.classList.add("mv-show"); io.unobserve(el);
      });
    }, { threshold: 0.06, rootMargin: "0px 0px -4% 0px" });
    const tag = (el: Element) => {
      if (seen.has(el) || (el as HTMLElement).closest(".hf-root,.hf-dock,.theme-sel-root,.nx-boot,.hud-sim canvas")) return;
      seen.add(el);
      const h = el as HTMLElement;
      h.classList.add("mv-in");
      h.style.setProperty("--mv-i", String(batch++ % 12));
      io.observe(h);
    };
    const scan = (n: ParentNode) => { n.querySelectorAll?.(REVEAL).forEach(tag); };
    scan(document.querySelector(".page-content") ?? document.body);
    const mo = new MutationObserver((ms) => {
      for (const m of ms) m.addedNodes.forEach((n) => {
        if (n.nodeType !== 1) return; const e = n as Element;
        if (!e.closest(".page-content")) return;
        if (e.matches?.(REVEAL)) tag(e); scan(e);
      });
      window.clearTimeout(batchT); batchT = window.setTimeout(() => { batch = 0; }, 400);
    });
    mo.observe(document.body, { childList: true, subtree: true });

    // pointer parallax + card drift
    let raf = 0, px = 0, py = 0;
    const mv = (e: MouseEvent) => {
      px = e.clientX / window.innerWidth - 0.5; py = e.clientY / window.innerHeight - 0.5;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; root.style.setProperty("--px", px.toFixed(3)); root.style.setProperty("--py", py.toFixed(3)); });
      const c = (e.target as Element | null)?.closest?.(".hp-card,.nm-kpi") as HTMLElement | null;
      if (c) { const r = c.getBoundingClientRect(); c.style.setProperty("--dx", `${(((e.clientX - r.left) / r.width) - 0.5) * 6}px`); c.style.setProperty("--dy", `${(((e.clientY - r.top) / r.height) - 0.5) * 6}px`); }
    };
    const lv = (e: MouseEvent) => { const c = (e.target as Element | null)?.closest?.(".hp-card,.nm-kpi") as HTMLElement | null; c?.style.setProperty("--dx", "0px"); c?.style.setProperty("--dy", "0px"); };
    // scroll progress
    const sc = () => { const h = document.documentElement; const m = h.scrollHeight - h.clientHeight; root.style.setProperty("--sp", m > 0 ? String(h.scrollTop / m) : "0"); };
    window.addEventListener("mousemove", mv); window.addEventListener("mouseout", lv); window.addEventListener("scroll", sc, { passive: true }); sc();
    return () => { io.disconnect(); mo.disconnect(); window.removeEventListener("mousemove", mv); window.removeEventListener("mouseout", lv); window.removeEventListener("scroll", sc); };
  }, []);

  return (<><div className="mv-prog" aria-hidden="true" /><div key={page} className="mv-wipe" aria-hidden="true" /></>);
}
