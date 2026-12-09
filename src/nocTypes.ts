export interface Site { site_id: number; code: string; name: string; city: string; country: string; latitude: number; longitude: number; is_hq: number | boolean }
export interface Dev { device_id: number; hostname: string; ip_address: string; hardware_type: string; vendor: string; status: string; source: string; site_id: number | null; role: string | null; rack: string | null; os_version: string | null; criticality: number | null; ports_total: number | null; ports_used: number | null; latency_ms: number | null; cpu_percent: number | null; memory_percent: number | null; bandwidth_in_bps: number | null; bandwidth_out_bps: number | null }
export interface Link { link_id: number; a: number; b: number; label: string }
export interface Ev { event_id: number; device_id: number | null; site_id: number | null; level: number; category: string; message: string; source: string; status: "open" | "acknowledged" | "resolved"; ticket_id: number | null; created_at: string }
export type TStatus = "new" | "triaged" | "in_progress" | "resolved" | "closed";
export interface Tk { ticket_id: number; event_id: number | null; device_id: number | null; subject: string; description: string; level: number; status: TStatus; assignee: string | null; sla_due: string | null; escalated: number; created_at: string; updated_at: string; resolved_at: string | null }
export interface Job { job_id: number; queue: string; type: string; priority: number; status: "queued" | "processing" | "done" | "failed"; attempts: number; max_attempts: number; run_after: string; last_error: string | null; created_at: string; finished_at: string | null }
export interface Err { error_id: number; job_id: number | null; queue: string; type: string; priority: number; error_message: string; attempts: number; status: "unresolved" | "requeued" | "dismissed"; failed_at: string }
export interface Act { activity_id: number; actor: string; kind: string; message: string; created_at: string }
export interface Snap { mode: "live" | "demo"; now: string; sites: Site[]; devices: Dev[]; links: Link[]; events: Ev[]; top_level: number; by_level: { level: number; n: number }[]; tickets: Tk[] | null; jobs: Job[] | null; errors: Err[] | null; queue_stats: { status: string; n: number }[] | null; error_stats: { unresolved: number; total: number } | null; user: { name: string; role: string } | null }
export interface NocApi {
  mode: "live" | "demo";
  snapshot(): Promise<Snap>;
  setEvent(id: number, status: Ev["status"]): Promise<void>;
  raise(level: number, category: string, message: string, device_id?: number | null): Promise<void>;
  createTicket(subject: string, description: string, level: number, device_id?: number | null): Promise<void>;
  patchTicket(id: number, p: { status?: TStatus; assignee?: string | null; level?: number }): Promise<void>;
  comment(id: number, message: string): Promise<void>;
  activity(id: number): Promise<Act[]>;
  enqueue(type: string, priority: number, payload?: Record<string, unknown> | null, maxAttempts?: number): Promise<void>;
  requeue(id: number): Promise<void>;
  dismiss(id: number): Promise<void>;
}
export const LEVELS = [
  { n: 1, name: "Minuscule", color: "#3dd5f3", hint: "One user (PAN, BAN, HAN): support helps that person" },
  { n: 2, name: "Low", color: "#3dffa0", hint: "Local zone (LAN, NAN, CAN): a tech visits the area" },
  { n: 3, name: "Moderate", color: "#ffd24a", hint: "City or town (MAN): area techs and engineers deployed" },
  { n: 4, name: "High", color: "#ff8a2a", hint: "Region or state-wide (WAN): may spread nationwide" },
  { n: 5, name: "Critical", color: "#ff3b5c", hint: "Global (GAN): all hands, every tech and engineer" },
];
export const SLA_MIN: Record<number, number | null> = { 5: 15, 4: 60, 3: 240, 2: 1440, 1: null };
