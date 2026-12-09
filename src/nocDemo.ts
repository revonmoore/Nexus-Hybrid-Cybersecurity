/* In-browser NOC engine used when no MySQL backend is reachable (for example the published static site).
   It mirrors the server queue rules (priority claim, backoff retry, dead-letter, triage, SLA escalation).
   All data is simulated and labelled DEMO in the UI. */
import type { Snap, NocApi, Dev, Ev, Tk, Job, Err, Act, Site, Link, TStatus } from "./nocTypes";
import { SLA_MIN } from "./nocTypes";

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]!;
const iso = (t: number) => new Date(t).toISOString();
const SITES: [string, string, string, string, number, number, boolean][] = [
  ["NJ1", "New Jersey HQ", "Union", "United States", 40.6976, -74.2632, true], ["LON", "London Edge", "London", "United Kingdom", 51.5072, -0.1276, false],
  ["FRA", "Frankfurt Core", "Frankfurt", "Germany", 50.1109, 8.6821, false], ["SIN", "Singapore Hub", "Singapore", "Singapore", 1.3521, 103.8198, false],
  ["TYO", "Tokyo Edge", "Tokyo", "Japan", 35.6762, 139.6503, false], ["SYD", "Sydney Edge", "Sydney", "Australia", -33.8688, 151.2093, false],
  ["GRU", "Sao Paulo Edge", "Sao Paulo", "Brazil", -23.5505, -46.6333, false], ["SFO", "San Francisco Edge", "San Francisco", "United States", 37.7749, -122.4194, false],
];
class Demo {
  sites: Site[] = []; devices: Dev[] = []; links: Link[] = []; events: Ev[] = []; tickets: Tk[] = []; jobs: (Job & { payload: Record<string, unknown> | null; run: number })[] = []; errors: Err[] = []; acts = new Map<number, Act[]>();
  id = 1; st = new Map<number, { cpu: number; mem: number; lat: number; down: boolean; until: number }>(); tick = 0; timer = 0;
  constructor() {
    SITES.forEach((s, i) => this.sites.push({ site_id: i + 1, code: s[0], name: s[1], city: s[2], country: s[3], latitude: s[4], longitude: s[5], is_hq: s[6] }));
    const cores: number[] = []; let lid = 1;
    this.sites.forEach((s, i) => {
      const c = s.code.toLowerCase(); const mk = (suffix: string, ip: number, type: string, role: string, crit: number, pt: number): number => { const d: Dev = { device_id: this.id++, hostname: `${c}-${suffix}`, ip_address: `10.${i + 1}.0.${ip}`, hardware_type: type, vendor: "Demo", status: "Online", source: "demo", site_id: s.site_id, role, rack: "R" + (1 + (ip % 4)), os_version: "demo-1.0", criticality: crit, ports_total: pt, ports_used: Math.floor(pt * rnd(0.2, 0.8)), latency_ms: null, cpu_percent: null, memory_percent: null, bandwidth_in_bps: null, bandwidth_out_bps: null }; this.devices.push(d); this.st.set(d.device_id, { cpu: rnd(10, 45), mem: rnd(30, 65), lat: rnd(1, 12), down: false, until: 0 }); return d.device_id; };
      const rtr = mk("rtr-01", 1, "Router", "WAN edge router", 5, 24), fw = mk("fw-01", 2, "Firewall", "Perimeter firewall", 5, 16), core = mk("sw-core", 3, "Switch", "Core switch", 5, 48);
      const a1 = mk("sw-acc1", 4, "Switch", "Access switch", 3, 48), a2 = mk("sw-acc2", 5, "Switch", "Access switch", 3, 48), web = mk("srv-web", 10, "Server", "Web server", 4, 4), db = mk("srv-db", 11, "Server", "Database server", 5, 4), ap = mk("ap-01", 20, "Access Point", "Wireless AP", 2, 2);
      [[rtr, fw, "10G"], [fw, core, "10G"], [core, a1, "1G"], [core, a2, "1G"], [core, web, "10G"], [core, db, "10G"], [a1, ap, "1G"]].forEach(([a, b, l]) => this.links.push({ link_id: lid++, a: a as number, b: b as number, label: l as string }));
      cores.push(rtr);
    });
    const w = (a: number, b: number, l: string) => this.links.push({ link_id: lid++, a: cores[a]!, b: cores[b]!, label: l });
    w(0, 1, "Atlantic 100G"); w(0, 7, "Transcon 100G"); w(0, 6, "Americas 40G"); w(1, 2, "EU 100G"); w(2, 3, "Asia 40G"); w(3, 4, "Pacific 40G"); w(3, 5, "Oceania 40G"); w(7, 4, "Pacific 100G");
    for (let i = 0; i < 30; i++) this.step(true);
    this.timer = window.setInterval(() => this.step(false), 1000);
  }
  lvName(n: number) { return ["", "Minuscule", "Low", "Moderate", "High", "Critical"][n]!; }
  act(tid: number, actor: string, kind: string, message: string) { const a = this.acts.get(tid) ?? []; a.unshift({ activity_id: this.id++, actor, kind, message, created_at: iso(Date.now()) }); this.acts.set(tid, a); }
  addEvent(level: number, category: string, message: string, device_id: number | null, source = "demo") {
    const d = this.devices.find((x) => x.device_id === device_id); const e: Ev = { event_id: this.id++, device_id, site_id: d?.site_id ?? null, level, category, message, source, status: "open", ticket_id: null, created_at: iso(Date.now()) };
    this.events.unshift(e); if (this.events.length > 120) this.events.pop(); this.enqueue("event.triage", level, { event_id: e.event_id }, 3, "triage"); return e;
  }
  enqueue(type: string, priority: number, payload: Record<string, unknown> | null = null, maxAttempts = 3, queue = "default") {
    this.jobs.unshift({ job_id: this.id++, queue, type, priority, status: "queued", attempts: 0, max_attempts: maxAttempts, run_after: iso(Date.now()), last_error: null, created_at: iso(Date.now()), finished_at: null, payload, run: Date.now() }); if (this.jobs.length > 80) this.jobs.pop();
  }
  runJobs() {
    for (let n = 0; n < 12; n++) {
      const cand = this.jobs.filter((j) => j.status === "queued" && j.run <= Date.now()).sort((a, b) => b.priority - a.priority || a.job_id - b.job_id)[0]; if (!cand) return;
      cand.status = "processing"; cand.attempts++;
      try { this.handle(cand); cand.status = "done"; cand.finished_at = iso(Date.now()); cand.last_error = null; }
      catch (e) {
        const msg = String((e as Error).message); cand.last_error = msg;
        if (cand.attempts >= cand.max_attempts) { cand.status = "failed"; cand.finished_at = iso(Date.now()); this.errors.unshift({ error_id: this.id++, job_id: cand.job_id, queue: cand.queue, type: cand.type, priority: cand.priority, error_message: msg, attempts: cand.attempts, status: "unresolved", failed_at: iso(Date.now()) }); this.addEvent(4, "queue", `Job #${cand.job_id} (${cand.type}) moved to the error queue after ${cand.attempts} attempts: ${msg}`, null, "worker"); }
        else { cand.status = "queued"; const back = 5 * Math.pow(2, cand.attempts - 1); cand.run = Date.now() + back * 1000; cand.run_after = iso(cand.run); }
      }
    }
  }
  handle(j: Job & { payload: Record<string, unknown> | null }) {
    const p = j.payload ?? {};
    if (j.type === "event.triage") {
      const e = this.events.find((x) => x.event_id === p.event_id); if (!e) throw new Error("event " + p.event_id + " not found"); if (e.ticket_id) return;
      const d = this.devices.find((x) => x.device_id === e.device_id); if (d && (d.criticality ?? 0) >= 5 && e.level >= 3 && e.level < 5) e.level++;
      const mins = SLA_MIN[e.level] ?? null; const t: Tk = { ticket_id: this.id++, event_id: e.event_id, device_id: e.device_id, subject: `[${this.lvName(e.level)}] ${e.category}: ${e.message}`.slice(0, 160), description: e.message, level: e.level, status: "new", assignee: null, sla_due: mins === null ? null : iso(Date.now() + mins * 60000), escalated: 0, created_at: iso(Date.now()), updated_at: iso(Date.now()), resolved_at: null };
      this.tickets.unshift(t); e.ticket_id = t.ticket_id; this.act(t.ticket_id, "triage-worker", "created", `Opened automatically from event #${e.event_id} at level ${e.level} (${this.lvName(e.level)}). SLA ${mins === null ? "none" : mins + " minutes"}.`);
      if (e.level === 5) this.enqueue("notify.oncall", 5, { ticket_id: t.ticket_id }, 3, "alerts");
    } else if (j.type === "ticket.sla_check") {
      for (const t of this.tickets) if (["new", "triaged", "in_progress"].includes(t.status) && t.sla_due && Date.parse(t.sla_due) < Date.now() && t.level < 5 && t.escalated < 3) { t.level++; t.escalated++; t.sla_due = iso(Date.now() + SLA_MIN[t.level]! * 60000); this.act(t.ticket_id, "sla-monitor", "escalate", `SLA breached. Escalated to level ${t.level} (${this.lvName(t.level)}).`); }
    } else if (j.type === "device.probe") {
      const d = this.devices.find((x) => x.device_id === p.device_id); if (!d) throw new Error("device " + p.device_id + " not found");
      if (d.status === "Offline") this.addEvent(Math.min(5, 1 + (d.criticality ?? 3)), "availability", `${d.hostname}: device reported unavailable`, d.device_id, "probe");
    } else if (j.type === "notify.oncall") { this.act(Number(p.ticket_id), "pager", "note", "On-call engineer paged (demo: nobody is actually paged)."); }
    else if (j.type === "test.fail") throw new Error("Simulated failure (test.fail always throws)");
  }
  step(quiet: boolean) {
    this.tick++; const now = Date.now();
    for (const d of this.devices) {
      const s = this.st.get(d.device_id)!;
      if (s.down && now > s.until) { s.down = false; d.status = "Online"; }
      if (!s.down && d.status !== "Maintenance" && Math.random() < 0.0035) { s.down = true; s.until = now + rnd(25000, 60000); d.status = "Offline"; }
      s.cpu = Math.min(99, Math.max(2, s.cpu + rnd(-6, 6) + (Math.random() < 0.0025 ? 40 : 0))); s.mem = Math.min(97, Math.max(10, s.mem + rnd(-1.5, 1.6))); s.lat = Math.max(0.3, s.lat + rnd(-1.5, 1.6));
      const bw = Math.floor(rnd(2e6, 9e8)); d.cpu_percent = s.down ? null : s.cpu; d.memory_percent = s.down ? null : s.mem; d.latency_ms = s.down ? null : s.lat; d.bandwidth_in_bps = s.down ? 0 : bw; d.bandwidth_out_bps = s.down ? 0 : Math.floor(bw * rnd(0.3, 0.9));
      if (!quiet && !s.down && s.cpu > 92 && Math.random() < 0.5 && !this.events.some((e) => e.device_id === d.device_id && e.category === "performance" && e.status === "open")) this.addEvent(3, "performance", `CPU at ${s.cpu.toFixed(0)}%`, d.device_id);
    }
    if (!quiet && Math.random() < 0.35) {
      const kinds: [number, string, string][] = [[1, "info", "Routine configuration backup completed"], [1, "info", "Certificate renewed automatically"], [2, "security", "Blocked port scan from external host"], [2, "security", "Repeated failed SSH logins from one source"], [3, "security", "Suspicious outbound volume from internal host"], [4, "security", "Possible DDoS flood against edge"], [5, "security", "Botnet command-and-control beacon confirmed"]];
      const w = [30, 22, 18, 14, 9, 5, 2]; let r = Math.random() * 100, i = 0; while (r > w[i]!) { r -= w[i]!; i++; } const k = kinds[i]!; this.addEvent(k[0], k[1], k[2], pick(this.devices).device_id);
    }
    if (!quiet && this.tick % 15 === 5) { this.enqueue("ticket.sla_check", 2, null, 2, "maintenance"); for (let i = 0; i < 3; i++) this.enqueue("device.probe", 2, { device_id: pick(this.devices).device_id }, 2, "probes"); }
    if (!quiet) this.runJobs();
  }
  snap(): Snap {
    const counts = new Map<number, number>(); this.events.filter((e) => e.status !== "resolved").forEach((e) => counts.set(e.level, (counts.get(e.level) ?? 0) + 1));
    const stats = new Map<string, number>(); this.jobs.forEach((j) => stats.set(j.status, (stats.get(j.status) ?? 0) + 1));
    const top = Math.max(0, ...this.events.filter((e) => e.status === "open" && Date.now() - Date.parse(e.created_at) < 3600000).map((e) => e.level));
    return { mode: "demo", now: iso(Date.now()), sites: this.sites, devices: this.devices.map((d) => ({ ...d })), links: this.links, events: this.events.slice(0, 80).map((e) => ({ ...e })), top_level: top, by_level: [...counts].map(([level, n]) => ({ level, n })), tickets: this.tickets.slice(0, 120).map((t) => ({ ...t })), jobs: this.jobs.slice(0, 60).map(({ payload: _p, run: _r, ...j }) => ({ ...j })), errors: this.errors.slice(0, 60).map((e) => ({ ...e })), queue_stats: [...stats].map(([status, n]) => ({ status, n })), error_stats: { unresolved: this.errors.filter((e) => e.status === "unresolved").length, total: this.errors.length }, user: { name: "operator (demo)", role: "SuperAdmin" } };
  }
}
let inst: Demo | null = null;
export function demoApi(): NocApi {
  inst ??= new Demo(); const d = inst; const me = "operator (demo)";
  return {
    mode: "demo",
    snapshot: async () => d.snap(),
    setEvent: async (id, status) => { const e = d.events.find((x) => x.event_id === id); if (e) e.status = status; },
    raise: async (level, category, message, device_id = null) => { d.addEvent(level, category, message, device_id, "manual"); },
    createTicket: async (subject, description, level, device_id = null) => { const mins = SLA_MIN[level]; const t: Tk = { ticket_id: d.id++, event_id: null, device_id, subject, description, level, status: "new", assignee: null, sla_due: mins ? iso(Date.now() + mins * 60000) : null, escalated: 0, created_at: iso(Date.now()), updated_at: iso(Date.now()), resolved_at: null }; d.tickets.unshift(t); d.act(t.ticket_id, me, "created", "Ticket created manually."); },
    patchTicket: async (id, p) => { const t = d.tickets.find((x) => x.ticket_id === id); if (!t) return; if (p.status) { d.act(id, me, "status", `Status ${t.status} → ${p.status}`); t.status = p.status as TStatus; t.resolved_at = ["resolved", "closed"].includes(p.status) ? iso(Date.now()) : null; if (p.status === "resolved") d.events.filter((e) => e.ticket_id === id).forEach((e) => (e.status = "resolved")); } if (p.assignee !== undefined) { t.assignee = p.assignee; d.act(id, me, "assign", p.assignee ? `Assigned to ${p.assignee}` : "Unassigned"); } if (p.level) { d.act(id, me, "escalate", `Level ${t.level} → ${p.level}`); t.level = p.level; } t.updated_at = iso(Date.now()); },
    comment: async (id, message) => { d.act(id, me, "comment", message); },
    activity: async (id) => d.acts.get(id) ?? [],
    enqueue: async (type, priority, payload = null, maxAttempts = 3) => { d.enqueue(type, priority, payload, maxAttempts, "manual"); },
    requeue: async (id) => { const e = d.errors.find((x) => x.error_id === id && x.status === "unresolved"); if (!e) return; e.status = "requeued"; d.enqueue(e.type, e.priority, null, 3, e.queue); },
    dismiss: async (id) => { const e = d.errors.find((x) => x.error_id === id); if (e) e.status = "dismissed"; },
  };
}
export function liveApi(): NocApi {
  const j = async (path: string, init?: RequestInit) => { const r = await fetch("/api/noc" + path, { credentials: "include", headers: { "Content-Type": "application/json" }, ...init }); const b = await r.json().catch(() => ({})); if (!r.ok) throw new Error(b.error || `Request failed (${r.status})`); return b; };
  const post = (p: string, body?: unknown) => j(p, { method: "POST", body: JSON.stringify(body ?? {}) });
  return {
    mode: "live",
    snapshot: () => j("/snapshot"),
    setEvent: async (id, status) => { await j(`/events/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }); },
    raise: async (level, category, message, device_id) => { await post("/events", { level, category, message, device_id }); },
    createTicket: async (subject, description, level, device_id) => { await post("/tickets", { subject, description, level, device_id }); },
    patchTicket: async (id, p) => { await j(`/tickets/${id}`, { method: "PATCH", body: JSON.stringify(p) }); },
    comment: async (id, message) => { await post(`/tickets/${id}/comments`, { message }); },
    activity: async (id) => (await j(`/tickets/${id}/activity`)).rows,
    enqueue: async (type, priority, payload, maxAttempts) => { await post("/queue/jobs", { type, priority, payload, max_attempts: maxAttempts, queue: "manual" }); },
    requeue: async (id) => { await post(`/errors/${id}/requeue`); },
    dismiss: async (id) => { await post(`/errors/${id}/dismiss`); },
  };
}
