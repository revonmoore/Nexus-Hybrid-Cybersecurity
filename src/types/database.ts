// ── Database row types ────────────────────────────────────────────────────────

export type UserRole   = "admin" | "user" | "employee";
export type AccountStatus = "active" | "disabled";
export type VisitorType = "guest" | "user" | "employee" | "admin";
export type EventSeverity = "LOW" | "MODERATE" | "HIGH" | "CRITICAL" | "INFORMATIONAL";
export type NetworkStatus = "OBSERVED" | "BLOCKED" | "ALLOWED" | "MONITORED";

export interface Profile {
  id: string;
  display_name: string;
  role: UserRole;
  account_status: AccountStatus;
  created_at: string;
  updated_at: string;
  last_seen_at: string | null;
}

export interface EmployeeProfile {
  id: string;
  user_id: string;
  display_name: string;
  department: string | null;
  job_title: string | null;
  account_status: AccountStatus;
  created_at: string;
  updated_at: string;
}

export interface VisitorSession {
  id: string;
  session_id: string;
  user_id: string | null;
  visitor_type: VisitorType;
  started_at: string;
  last_activity_at: string;
  is_active: boolean;
}

export interface SecurityEventRow {
  id: string;
  event_type: string;
  severity: EventSeverity;
  source: string;
  description: string;
  action_taken: string;
  is_simulated: boolean;
  created_at: string;
}

export interface NetworkEventRow {
  id: string;
  event_type: string;
  source: string;
  destination: string;
  protocol: string;
  severity: EventSeverity;
  status: NetworkStatus;
  is_simulated: boolean;
  created_at: string;
}

export interface SystemActivityRow {
  id: string;
  activity_type: string;
  component: string;
  status: string;
  description: string;
  created_at: string;
}

export interface NexusSessionRow {
  id: string;
  session_id: string;
  user_id: string | null;
  started_at: string;
  last_activity_at: string;
}

export interface AuditLogRow {
  id: string;
  actor_user_id: string | null;
  action_type: string;
  target_type: string;
  target_id: string | null;
  safe_description: string;
  created_at: string;
}

