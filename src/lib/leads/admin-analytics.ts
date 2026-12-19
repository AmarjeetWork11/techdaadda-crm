import { createClient } from "@/lib/supabase/server";
import { addDaysIST, todayIST } from "@/lib/utils/dates";

export type DatePreset = "today" | "week" | "month" | "quarter" | "custom";

export function resolveDateRange(preset: DatePreset, from?: string, to?: string) {
  const today = todayIST();
  if (preset === "custom" && from && to) return { from, to, preset };
  if (preset === "week") return { from: addDaysIST(today, -6), to: today, preset };
  if (preset === "month") return { from: addDaysIST(today, -29), to: today, preset };
  if (preset === "quarter") return { from: addDaysIST(today, -89), to: today, preset };
  return { from: today, to: today, preset: "today" as const };
}

function missing(message: string | undefined) {
  return Boolean(message && /does not exist|relation|schema cache/i.test(message));
}

export async function getAdminCommercialAnalytics(workspaceId: string, from: string, to: string) {
  const supabase = await createClient();
  const start = `${from}T00:00:00+05:30`;
  const endExclusive = `${addDaysIST(to, 1)}T00:00:00+05:30`;

  const [leads, attempts, quotes, payments, skips, contacts, opps, contracts] = await Promise.all([
    supabase
      .from("leads")
      .select("id, assigned_to, call_status, last_call_at, direct_contact_verified, opted_out")
      .eq("workspace_id", workspaceId)
      .is("deleted_at", null)
      .is("archived_at", null)
      .limit(10000),
    supabase
      .from("call_attempts")
      .select("lead_id, actor_user_id, outcome, created_at")
      .eq("workspace_id", workspaceId)
      .gte("created_at", start)
      .lt("created_at", endExclusive),
    supabase
      .from("quotations")
      .select("amount_inr, status, created_at, sent_at")
      .eq("workspace_id", workspaceId)
      .eq("is_active", true)
      .gte("created_at", start)
      .lt("created_at", endExclusive),
    supabase
      .from("payments")
      .select("amount_inr, paid_at, voided_at, note")
      .eq("workspace_id", workspaceId)
      .is("voided_at", null)
      .gte("paid_at", from)
      .lte("paid_at", to),
    supabase
      .from("lead_skips")
      .select("reason, explanation, user_id, assignment_date")
      .eq("workspace_id", workspaceId)
      .gte("assignment_date", from)
      .lte("assignment_date", to),
    supabase
      .from("lead_contacts")
      .select("lead_id, classification, direct_contact_verified, verification_date")
      .eq("workspace_id", workspaceId),
    supabase
      .from("opportunities")
      .select("status, indicative_monthly_inr, indicative_one_time_inr, estimated_mrr_inr, pipeline_type")
      .eq("workspace_id", workspaceId),
    supabase
      .from("maintenance_contracts")
      .select("monthly_amount_inr, included_hours, consumed_hours, payment_status, renewal_date, status, next_invoice_date")
      .eq("workspace_id", workspaceId),
  ]);

  const schemaMissing =
    missing(contacts.error?.message) || missing(opps.error?.message) || missing(contracts.error?.message);

  const leadRows = leads.data ?? [];
  const assigned = leadRows.filter((l) => l.assigned_to).length;
  const contactedIds = new Set((attempts.data ?? []).map((a) => a.lead_id));
  const contacted = contactedIds.size;
  const verifiedReached = (contacts.data ?? []).filter((c) => c.direct_contact_verified).length;
  const interested = leadRows.filter((l) => l.call_status === "Interested").length;
  const quotesSent = (quotes.data ?? []).filter((q) => q.status === "sent" || q.status === "accepted").length;
  const closed = leadRows.filter((l) => l.call_status === "Won").length;
  const skipReasons: Record<string, number> = {};
  for (const s of skips.data ?? []) skipReasons[s.reason] = (skipReasons[s.reason] ?? 0) + 1;

  const estimatedPipeline =
    (opps.data ?? [])
      .filter((o) => o.status !== "lost" && o.status !== "opted_out" && o.status !== "won")
      .reduce((s, o) => s + Number(o.indicative_one_time_inr ?? 0) + Number(o.estimated_mrr_inr ?? 0), 0) +
    (quotes.data ?? []).reduce((s, q) => s + Number(q.amount_inr ?? 0), 0);

  const activeContracts = (contracts.data ?? []).filter((c) => c.status === "active");
  const contractedMrr = activeContracts.reduce((s, c) => s + Number(c.monthly_amount_inr ?? 0), 0);
  const hoursCommitted = activeContracts.reduce((s, c) => s + Number(c.included_hours ?? 0), 0);
  const cashReceived = (payments.data ?? []).reduce((s, p) => s + Number(p.amount_inr ?? 0), 0);
  const maintenanceCash = (payments.data ?? [])
    .filter((p) => /maintenance/i.test(p.note ?? ""))
    .reduce((s, p) => s + Number(p.amount_inr ?? 0), 0);
  const developmentCash = cashReceived - maintenanceCash;
  const outstandingInvoices = activeContracts.filter(
    (c) => c.payment_status === "due" || c.payment_status === "overdue",
  ).length;
  const upcomingRenewals = activeContracts.filter((c) => c.renewal_date && c.renewal_date >= from && c.renewal_date <= addDaysIST(to, 30));
  const overduePayments = activeContracts.filter((c) => c.payment_status === "overdue");
  const exhaustedHours = activeContracts.filter((c) => Number(c.consumed_hours) >= Number(c.included_hours));

  return {
    schemaMissing,
    assigned,
    contacted,
    verifiedReached,
    interested,
    quotesSent,
    closed,
    skipped: (skips.data ?? []).length,
    skipReasons,
    estimatedPipeline,
    developmentCash,
    maintenanceCash,
    cashReceived,
    activeContracts: activeContracts.length,
    contractedMrr,
    outstandingInvoices,
    hoursCommitted,
    upcomingRenewals: upcomingRenewals.length,
    overduePayments: overduePayments.length,
    exhaustedHours: exhaustedHours.length,
    renewalRows: upcomingRenewals.slice(0, 12),
  };
}
