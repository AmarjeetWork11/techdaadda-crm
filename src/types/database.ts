import type { CallStatus, WebsiteStatus } from "@/lib/leads/status";

export type UserRole = "ADMIN" | "SALES";

export interface Workspace {
  id: string;
  name: string;
  created_at: string;
}

export interface WorkspaceMember {
  id: string;
  workspace_id: string;
  user_id: string;
  role: UserRole;
  display_name: string;
  created_at: string;
  daily_call_target?: number | null;
}

export interface PriceDefaults {
  coaching: number;
  school_clinic: number;
  gym_salon: number;
  restaurant: number;
  banquet_construction: number;
  movers: number;
  library: number;
  maintenance_monthly: number;
  bug_fixing: number;
  custom_app_crm_pilot: number;
  b2b_website_min: number;
  b2b_website_max: number;
  [key: string]: number;
}

export interface WorkspaceSettings {
  workspace_id: string;
  currency: string;
  timezone: string;
  daily_call_target: number;
  lead_target: number;
  quote_validity_days: number;
  payment_terms: string;
  quote_exclusions: string;
  company_display_name: string;
  founder_name: string;
  business_lead_name: string;
  office_location: string;
  price_defaults: PriceDefaults;
  whatsapp_template: string;
  updated_at: string;
  updated_by: string | null;
}

/** `date` columns arrive as `YYYY-MM-DD`; `timestamptz` as ISO-8601 strings; `numeric` as numbers. */
export interface Lead {
  id: string;
  workspace_id: string;
  legacy_id: number | null;
  business_name: string;
  normalized_business_name: string;
  city_state: string | null;
  normalized_city_state: string | null;
  city: string | null;
  state: string | null;
  location: string | null;
  starting_price_inr: number | null;
  public_phone: string | null;
  normalized_phone: string | null;
  call_status: CallStatus;
  assigned_to: string | null;
  source_caller: string | null;
  category: string | null;
  website_status: WebsiteStatus;
  website_url: string | null;
  suggested_pitch: string | null;
  source_url: string | null;
  notes: string | null;
  calling_script: string | null;
  service_scope: string | null;
  delivery_timeline: string | null;
  whatsapp_followup: string | null;
  qualification_source_check: string | null;
  imported_call_status: string | null;
  imported_website_status: string | null;
  next_followup_at: string | null;
  last_call_at: string | null;
  version: number;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
  lead_score: number | null;
  priority_tier: "P1" | "P2" | "P3" | "P4" | null;
  score_override: number | null;
  score_override_reason: string | null;
  score_override_by: string | null;
  score_override_at: string | null;
  next_followup_time: string | null;
  followup_method: string | null;
  followup_completed_at: string | null;
  followup_completed_by: string | null;
  lost_reason: string | null;
  website_domain?: string | null;
  business_email?: string | null;
  pipeline_family?: string | null;
  opted_out?: boolean | null;
  direct_contact_verified?: boolean | null;
  qualification_status?: string | null;
}

export type OpportunityStatus = "open" | "qualified" | "quoted" | "won" | "lost" | "opted_out";

export interface Opportunity {
  id: string;
  workspace_id: string;
  lead_id: string;
  pipeline_type: string;
  title: string;
  status: OpportunityStatus;
  indicative_monthly_inr: number | null;
  indicative_one_time_inr: number | null;
  estimated_mrr_inr: number | null;
  confirmed_pain: boolean;
  assigned_to: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeadContact {
  id: string;
  workspace_id: string;
  lead_id: string;
  full_name: string | null;
  designation: string | null;
  classification: string;
  phone: string | null;
  email: string | null;
  preferred_channel: string | null;
  contact_source: string | null;
  contact_source_url: string | null;
  verification_date: string | null;
  direct_contact_verified: boolean;
  notes: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface TechnicalAssessment {
  id: string;
  workspace_id: string;
  lead_id: string;
  website_url: string | null;
  app_url: string | null;
  existing_technology: string | null;
  technology_verified: boolean;
  hosting_provider: string | null;
  maintenance_provider: string | null;
  confirmed_problems: string | null;
  unconfirmed_signals: string | null;
  automation_opportunities: string | null;
  public_research_evidence: string | null;
  evidence_source_url: string | null;
  research_date: string | null;
  monthly_order_volume: string | null;
  development_budget_inr: number | null;
  audit_status: "not_authorized" | "requested" | "authorized" | "completed";
  existing_vendor: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MaintenancePackage {
  id: string;
  workspace_id: string;
  name: string;
  monthly_amount_inr: number;
  included_hours: number;
  extra_hour_inr: number;
  service_scope: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
}

export interface MaintenanceContract {
  id: string;
  workspace_id: string;
  lead_id: string;
  opportunity_id: string | null;
  package_id: string | null;
  package_name: string;
  monthly_amount_inr: number;
  included_hours: number;
  extra_hour_inr: number;
  consumed_hours: number;
  service_scope: string | null;
  start_date: string;
  end_date: string | null;
  next_invoice_date: string | null;
  renewal_date: string | null;
  payment_status: "due" | "paid" | "overdue" | "cancelled";
  assigned_engineer: string | null;
  response_sla: string | null;
  hosting_separate: boolean;
  status: "active" | "paused" | "expired" | "cancelled";
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MaintenanceHourLog {
  id: string;
  workspace_id: string;
  contract_id: string;
  hours: number;
  note: string | null;
  logged_by: string | null;
  logged_at: string;
}

export interface CredentialReference {
  id: string;
  workspace_id: string;
  lead_id: string | null;
  label: string;
  vault_ref: string;
  created_by: string | null;
  created_at: string;
}

export interface DailyCallQueue {
  id: string;
  workspace_id: string;
  user_id: string;
  queue_date: string;
  target_count: number;
  generated_at: string;
  book?: "website" | "maintenance";
}

export interface DailyQueueItem {
  id: string;
  queue_id: string;
  workspace_id: string;
  lead_id: string;
  position: number;
  status: "pending" | "called" | "skipped" | "carried";
  priority_tier: string | null;
  score_snapshot: number | null;
  reason_bucket: string | null;
  created_at: string;
}

export interface CallAttempt {
  id: string;
  workspace_id: string;
  lead_id: string;
  actor_user_id: string;
  queue_item_id: string | null;
  outcome: string;
  note: string | null;
  next_followup_at: string | null;
  next_followup_time: string | null;
  followup_method: string | null;
  mapped_call_status: string | null;
  created_at: string;
}

export interface LeadSkip {
  id: string;
  workspace_id: string;
  lead_id: string;
  user_id: string;
  queue_item_id: string | null;
  assignment_date: string;
  reason: string;
  explanation: string | null;
  created_at: string;
}

export interface DailyEmployeeReport {
  id: string;
  workspace_id: string;
  user_id: string;
  report_date: string;
  target_count: number;
  completed_calls: number;
  connected_calls: number;
  interested_count: number;
  uncalled_count: number;
  skipped_count: number;
  followups_done: number;
  followups_missed: number;
  demos_scheduled: number;
  quotes_requested: number;
  remarks: string | null;
  incomplete_reason: string | null;
  status: "draft" | "submitted" | "approved";
  admin_comment: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export type LeadActivityAction =
  | "lead_created"
  | "lead_updated"
  | "status_updated"
  | "assignment_changed"
  | "followup_updated"
  | "lead_archived"
  | "lead_restored"
  | "lead_deleted"
  | "lead_restored_from_trash"
  | "lead_purged"
  | "call_logged"
  | (string & {});

export interface LeadActivity {
  id: string;
  workspace_id: string;
  lead_id: string | null;
  actor_user_id: string;
  action_type: LeadActivityAction;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  note: string | null;
  created_at: string;
}

export type QuotationStatus =
  | "draft"
  | "sent"
  | "accepted"
  | "rejected"
  | "expired"
  | "superseded";

export interface Quotation {
  id: string;
  workspace_id: string;
  lead_id: string;
  reference_number: string;
  amount_inr: number;
  status: QuotationStatus;
  service_scope: string | null;
  delivery_timeline: string | null;
  payment_terms: string | null;
  exclusions: string | null;
  validity_date: string | null;
  is_active: boolean;
  sent_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Payment {
  id: string;
  workspace_id: string;
  lead_id: string;
  quotation_id: string | null;
  amount_inr: number;
  paid_at: string;
  method: string | null;
  reference: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
  voided_at: string | null;
  voided_by: string | null;
  void_reason: string | null;
}

export type ImportBatchStatus = "pending" | "processing" | "completed" | "failed";

export interface ImportBatch {
  id: string;
  workspace_id: string;
  file_name: string;
  status: ImportBatchStatus;
  inserted_count: number;
  skipped_count: number;
  updated_count: number;
  invalid_count: number;
  total_rows: number;
  created_by: string | null;
  created_at: string;
  completed_at: string | null;
  error_summary: string | null;
}

export type ImportResultStatus = "inserted" | "skipped" | "updated" | "invalid";

export interface ImportResult {
  id: string;
  workspace_id: string;
  batch_id: string;
  row_number: number;
  legacy_id: number | null;
  business_name: string | null;
  status: ImportResultStatus;
  issue: string | null;
  lead_id: string | null;
  created_at: string;
}

/** Return shape of `public.workspace_dashboard_kpis(uuid)`. */
export interface DashboardKpis {
  total_active: number;
  not_called: number;
  interested: number;
  management_call: number;
  quote_requested: number;
  quote_sent: number;
  follow_up: number;
  no_answer: number;
  won: number;
  lost: number;
  do_not_contact: number;
  invalid_number: number;
  followups_due_today: number;
  followups_overdue: number;
  pending_quotations: number;
  today_calls: number;
  quoted_amount: number;
  received_payments: number;
  outstanding: number;
  touched_leads: number;
  lead_target: number;
  daily_call_target: number;
  /** Won ÷ touched leads (0–1); null when no lead has been touched yet. Computed in `getDashboardKpis`. */
  conversion_rate: number | null;
  /** `max(lead_target − total_active, 0)`. Computed in `getDashboardKpis`. */
  remaining_lead_target: number;
}
