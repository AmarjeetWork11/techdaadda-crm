"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCanEditLead, requireAdmin, requireMembership } from "@/lib/auth/session";
import {
  CALL_OUTCOMES,
  FOLLOWUP_METHODS,
  SKIP_REASONS,
  isConnectedOutcome,
  mapOutcomeToCallStatus,
  type CallOutcome,
} from "@/lib/leads/call-outcomes";
import { buildDailyQueue } from "@/lib/leads/queue";
import { calculateLeadScore, tierFromScore } from "@/lib/leads/scoring";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/utils/dates";
import type { Lead } from "@/types/database";

export type ActionResult<T = unknown> = { ok: true; data: T } | { ok: false; error: string };

function revalidateSales() {
  revalidatePath("/today");
  revalidatePath("/leads");
  revalidatePath("/overview");
  revalidatePath("/follow-ups");
  revalidatePath("/priority");
  revalidatePath("/team");
  revalidatePath("/reports");
  revalidatePath("/activity");
}

function friendlySchemaError(message: string): string {
  if (/daily_call_queues|daily_queue_items|call_attempts|lead_skips|daily_employee_reports|score_override|lead_score|priority_tier|does not exist/i.test(message)) {
    return "Database upgrade required. In Supabase → SQL Editor, run the full file supabase/migrations/20260318000007_sales_queue_scoring.sql, then try again.";
  }
  return message;
}

async function memberDailyTarget(
  workspaceId: string,
  userId: string,
): Promise<number> {
  const supabase = await createClient();
  const [{ data: member }, { data: settings }] = await Promise.all([
    supabase
      .from("workspace_members")
      .select("daily_call_target")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase.from("workspace_settings").select("daily_call_target").eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  return member?.daily_call_target ?? settings?.daily_call_target ?? 30;
}

/** Ensure today's queue exists for the current user; generate if missing. */
export async function ensureTodayQueueAction(): Promise<
  ActionResult<{ queueId: string; generated: boolean; count: number }>
> {
  const { user, membership } = await requireMembership();
  const supabase = await createClient();
  const day = todayIST();

  const { data: existing } = await supabase
    .from("daily_call_queues")
    .select("id, target_count")
    .eq("workspace_id", membership.workspace_id)
    .eq("user_id", user.id)
    .eq("queue_date", day)
    .maybeSingle();

  if (existing) {
    const { count } = await supabase
      .from("daily_queue_items")
      .select("id", { count: "exact", head: true })
      .eq("queue_id", existing.id);
    return { ok: true, data: { queueId: existing.id, generated: false, count: count ?? 0 } };
  }

  const target = await memberDailyTarget(membership.workspace_id, user.id);

  // Leads already queued for anyone today (avoid duplicates across teammates where possible)
  const { data: todayQueues } = await supabase
    .from("daily_call_queues")
    .select("id")
    .eq("workspace_id", membership.workspace_id)
    .eq("queue_date", day);
  const todayQueueIds = (todayQueues ?? []).map((q) => q.id);
  let exclude = new Set<string>();
  if (todayQueueIds.length > 0) {
    const { data: alreadyQueued } = await supabase
      .from("daily_queue_items")
      .select("lead_id")
      .in("queue_id", todayQueueIds);
    exclude = new Set((alreadyQueued ?? []).map((r) => r.lead_id as string));
  }

  const { data: leads, error: leadsError } = await supabase
    .from("leads")
    .select(
      // Do not select score_* columns here — scoring runs in app code.
      // Those columns exist only after migration 20260318000007.
      "id, business_name, category, city_state, location, starting_price_inr, public_phone, call_status, website_status, website_url, source_url, suggested_pitch, calling_script, notes, next_followup_at, assigned_to",
    )
    .eq("workspace_id", membership.workspace_id)
    .is("archived_at", null)
    .is("deleted_at", null)
    .or(`assigned_to.eq.${user.id},assigned_to.is.null`)
    .limit(3000);

  if (leadsError) {
    return {
      ok: false,
      error: friendlySchemaError(leadsError.message),
    };
  }

  const ranked = buildDailyQueue((leads ?? []) as Lead[], {
    userId: user.id,
    target,
    today: day,
    excludeLeadIds: exclude,
  });

  const { data: queue, error: qErr } = await supabase
    .from("daily_call_queues")
    .insert({
      workspace_id: membership.workspace_id,
      user_id: user.id,
      queue_date: day,
      target_count: target,
    })
    .select("id")
    .single();

  if (qErr) return { ok: false, error: friendlySchemaError(qErr.message) };

  if (ranked.length > 0) {
    const rows = ranked.map((r) => ({
      queue_id: queue.id,
      workspace_id: membership.workspace_id,
      lead_id: r.leadId,
      position: r.position,
      status: "pending" as const,
      priority_tier: r.priorityTier,
      score_snapshot: r.scoreSnapshot,
      reason_bucket: r.reasonBucket,
    }));
    const { error: iErr } = await supabase.from("daily_queue_items").insert(rows);
    if (iErr) return { ok: false, error: friendlySchemaError(iErr.message) };

    // Soft-assign unassigned leads in this queue to the employee
    const toAssign = ranked
      .map((r) => (leads ?? []).find((l) => l.id === r.leadId))
      .filter((l): l is Lead => Boolean(l && !l.assigned_to));
    for (const lead of toAssign) {
      await supabase
        .from("leads")
        .update({ assigned_to: user.id, updated_by: user.id })
        .eq("id", lead.id)
        .eq("workspace_id", membership.workspace_id)
        .is("assigned_to", null);
    }

    // Best-effort: persist scores only if migration columns exist
    for (const r of ranked) {
      const lead = (leads ?? []).find((l) => l.id === r.leadId);
      if (!lead) continue;
      const scored = calculateLeadScore(lead, day);
      const { error: scoreErr } = await supabase
        .from("leads")
        .update({
          lead_score: scored.effectiveScore,
          priority_tier: scored.tier,
        })
        .eq("id", r.leadId)
        .eq("workspace_id", membership.workspace_id);
      if (scoreErr && /lead_score|priority_tier|score_override|does not exist/i.test(scoreErr.message)) {
        // Queue still works; admin must run migration 000007 for persisted scores.
        break;
      }
    }
  }

  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: null,
    actor_user_id: user.id,
    action_type: "daily_queue_generated",
    new_values: { queue_date: day, count: ranked.length, target },
    note: `Generated today's calling queue (${ranked.length}/${target})`,
  });

  revalidateSales();
  return { ok: true, data: { queueId: queue.id, generated: true, count: ranked.length } };
}

const recordCallSchema = z.object({
  leadId: z.string().uuid(),
  queueItemId: z.string().uuid().optional().nullable(),
  outcome: z.enum(CALL_OUTCOMES),
  note: z.string().max(5000).optional(),
  nextFollowup: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  nextFollowupTime: z
    .string()
    .regex(/^\d{2}:\d{2}(:\d{2})?$/)
    .nullable()
    .optional(),
  followupMethod: z.enum(FOLLOWUP_METHODS).nullable().optional(),
});

/** Record a real call attempt (clicking Call alone does not count). */
export async function recordCallAttemptAction(
  input: z.infer<typeof recordCallSchema>,
): Promise<ActionResult<{ attemptId: string; mappedStatus: string }>> {
  const parsed = recordCallSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

  const { user, membership } = await requireMembership();
  const supabase = await createClient();

  const { data: lead, error: leadErr } = await supabase
    .from("leads")
    .select("*")
    .eq("id", parsed.data.leadId)
    .eq("workspace_id", membership.workspace_id)
    .is("deleted_at", null)
    .maybeSingle();

  if (leadErr) return { ok: false, error: leadErr.message };
  if (!lead) return { ok: false, error: "Lead not found" };

  try {
    assertCanEditLead(membership, lead as Lead);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Not authorized" };
  }

  const outcome = parsed.data.outcome as CallOutcome;
  const mapped = mapOutcomeToCallStatus(outcome);
  const note = parsed.data.note?.trim() || null;

  const { data: attempt, error: aErr } = await supabase
    .from("call_attempts")
    .insert({
      workspace_id: membership.workspace_id,
      lead_id: lead.id,
      actor_user_id: user.id,
      queue_item_id: parsed.data.queueItemId ?? null,
      outcome,
      note,
      next_followup_at: parsed.data.nextFollowup ?? null,
      next_followup_time: parsed.data.nextFollowupTime ?? null,
      followup_method: parsed.data.followupMethod ?? null,
      mapped_call_status: mapped,
    })
    .select("id")
    .single();

  if (aErr) return { ok: false, error: aErr.message };

  const appendedNotes = note
    ? `${lead.notes ? `${lead.notes}\n\n` : ""}[${todayIST()} ${outcome}] ${note}`
    : lead.notes;

  const scored = calculateLeadScore(
    {
      ...lead,
      call_status: mapped,
      next_followup_at: parsed.data.nextFollowup ?? lead.next_followup_at,
    },
    todayIST(),
  );

  const { error: uErr } = await supabase
    .from("leads")
    .update({
      call_status: mapped,
      last_call_at: new Date().toISOString(),
      notes: appendedNotes,
      next_followup_at: parsed.data.nextFollowup ?? lead.next_followup_at,
      next_followup_time: parsed.data.nextFollowupTime ?? lead.next_followup_time,
      followup_method: parsed.data.followupMethod ?? lead.followup_method,
      lead_score: scored.effectiveScore,
      priority_tier: scored.tier,
      updated_by: user.id,
    })
    .eq("id", lead.id)
    .eq("workspace_id", membership.workspace_id);

  if (uErr) return { ok: false, error: uErr.message };

  if (parsed.data.queueItemId) {
    await supabase
      .from("daily_queue_items")
      .update({ status: "called" })
      .eq("id", parsed.data.queueItemId)
      .eq("workspace_id", membership.workspace_id);
  }

  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: lead.id,
    actor_user_id: user.id,
    action_type: "call_logged",
    old_values: { call_status: lead.call_status },
    new_values: { call_status: mapped, outcome },
    note: note ?? outcome,
  });

  revalidateSales();
  return { ok: true, data: { attemptId: attempt.id, mappedStatus: mapped } };
}

const skipSchema = z.object({
  leadId: z.string().uuid(),
  queueItemId: z.string().uuid(),
  reason: z.enum(SKIP_REASONS),
  explanation: z.string().max(2000).optional(),
});

export async function skipQueueLeadAction(
  input: z.infer<typeof skipSchema>,
): Promise<ActionResult<{ id: string }>> {
  const parsed = skipSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

  if (parsed.data.reason === "Other" && !parsed.data.explanation?.trim()) {
    return { ok: false, error: "Explanation is required when reason is Other" };
  }

  const { user, membership } = await requireMembership();
  const supabase = await createClient();
  const day = todayIST();

  const { data: item } = await supabase
    .from("daily_queue_items")
    .select("id, lead_id, status, queue_id")
    .eq("id", parsed.data.queueItemId)
    .eq("workspace_id", membership.workspace_id)
    .maybeSingle();

  if (!item || item.lead_id !== parsed.data.leadId) return { ok: false, error: "Queue item not found" };

  const { data: queue } = await supabase
    .from("daily_call_queues")
    .select("user_id, queue_date")
    .eq("id", item.queue_id)
    .maybeSingle();

  if (!queue || (queue.user_id !== user.id && membership.role !== "ADMIN")) {
    return { ok: false, error: "Not authorized for this queue item" };
  }
  if (item.status !== "pending") return { ok: false, error: "Lead already handled today" };

  const { data: skip, error } = await supabase
    .from("lead_skips")
    .insert({
      workspace_id: membership.workspace_id,
      lead_id: parsed.data.leadId,
      user_id: user.id,
      queue_item_id: item.id,
      assignment_date: day,
      reason: parsed.data.reason,
      explanation: parsed.data.explanation?.trim() || null,
    })
    .select("id")
    .single();

  if (error) return { ok: false, error: error.message };

  await supabase.from("daily_queue_items").update({ status: "skipped" }).eq("id", item.id);

  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: parsed.data.leadId,
    actor_user_id: user.id,
    action_type: "lead_skipped",
    new_values: { reason: parsed.data.reason, explanation: parsed.data.explanation ?? null },
    note: `Skipped: ${parsed.data.reason}`,
  });

  revalidateSales();
  return { ok: true, data: { id: skip.id } };
}

const overrideSchema = z.object({
  leadId: z.string().uuid(),
  score: z.number().int().min(0).max(100),
  reason: z.string().trim().min(3).max(1000),
});

export async function overrideLeadScoreAction(
  input: z.infer<typeof overrideSchema>,
): Promise<ActionResult<Lead>> {
  const parsed = overrideSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

  const { user, membership } = await requireAdmin();
  const supabase = await createClient();
  const tier = tierFromScore(parsed.data.score);

  const { data, error } = await supabase
    .from("leads")
    .update({
      score_override: parsed.data.score,
      score_override_reason: parsed.data.reason,
      score_override_by: user.id,
      score_override_at: new Date().toISOString(),
      lead_score: parsed.data.score,
      priority_tier: tier,
      updated_by: user.id,
    })
    .eq("id", parsed.data.leadId)
    .eq("workspace_id", membership.workspace_id)
    .select("*")
    .single();

  if (error) return { ok: false, error: error.message };

  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: parsed.data.leadId,
    actor_user_id: user.id,
    action_type: "score_overridden",
    new_values: { score: parsed.data.score, tier, reason: parsed.data.reason },
    note: parsed.data.reason,
  });

  revalidateSales();
  return { ok: true, data: data as Lead };
}

const reportSchema = z.object({
  remarks: z.string().max(5000).optional(),
  incompleteReason: z.string().max(2000).optional(),
});

export async function submitDailyReportAction(
  input: z.infer<typeof reportSchema>,
): Promise<ActionResult<{ id: string }>> {
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid report" };

  const { user, membership } = await requireMembership();
  const supabase = await createClient();
  const day = todayIST();

  const { data: queue } = await supabase
    .from("daily_call_queues")
    .select("id, target_count")
    .eq("workspace_id", membership.workspace_id)
    .eq("user_id", user.id)
    .eq("queue_date", day)
    .maybeSingle();

  if (!queue) return { ok: false, error: "Generate today's queue before submitting a report" };

  const { data: items } = await supabase
    .from("daily_queue_items")
    .select("id, status, lead_id")
    .eq("queue_id", queue.id);

  const list = items ?? [];
  const called = list.filter((i) => i.status === "called").length;
  const skipped = list.filter((i) => i.status === "skipped").length;
  const pending = list.filter((i) => i.status === "pending").length;

  if (pending > 0 && !parsed.data.incompleteReason?.trim()) {
    return {
      ok: false,
      error: `You still have ${pending} uncalled lead(s). Explain why before submitting.`,
    };
  }

  const dayStart = `${day}T00:00:00+05:30`;
  const dayEnd = `${day}T23:59:59+05:30`;

  const { data: attempts } = await supabase
    .from("call_attempts")
    .select("outcome")
    .eq("workspace_id", membership.workspace_id)
    .eq("actor_user_id", user.id)
    .gte("created_at", dayStart)
    .lte("created_at", dayEnd);

  const outcomes = (attempts ?? []).map((a) => a.outcome as CallOutcome);
  const connected = outcomes.filter((o) => isConnectedOutcome(o)).length;
  const interested = outcomes.filter((o) => o === "Connected — Interested").length;
  const demos = outcomes.filter((o) => o === "Demo scheduled").length;
  const quotes = outcomes.filter((o) => o === "Quotation requested").length;

  const payload = {
    workspace_id: membership.workspace_id,
    user_id: user.id,
    report_date: day,
    target_count: queue.target_count,
    completed_calls: called,
    connected_calls: connected,
    interested_count: interested,
    uncalled_count: pending,
    skipped_count: skipped,
    followups_done: 0,
    followups_missed: 0,
    demos_scheduled: demos,
    quotes_requested: quotes,
    remarks: parsed.data.remarks?.trim() || null,
    incomplete_reason: parsed.data.incompleteReason?.trim() || null,
    status: "submitted" as const,
    submitted_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const { data: report, error } = await supabase
    .from("daily_employee_reports")
    .upsert(payload, { onConflict: "workspace_id,user_id,report_date" })
    .select("id")
    .single();

  if (error) return { ok: false, error: error.message };

  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: null,
    actor_user_id: user.id,
    action_type: "report_submitted",
    new_values: payload,
    note: `Daily report submitted for ${day}`,
  });

  revalidateSales();
  return { ok: true, data: { id: report.id } };
}

export async function reviewDailyReportAction(input: {
  reportId: string;
  approve: boolean;
  adminComment?: string;
}): Promise<ActionResult<{ id: string }>> {
  const { user, membership } = await requireAdmin();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("daily_employee_reports")
    .update({
      status: input.approve ? "approved" : "submitted",
      admin_comment: input.adminComment?.trim() || null,
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.reportId)
    .eq("workspace_id", membership.workspace_id)
    .select("id")
    .single();

  if (error) return { ok: false, error: error.message };
  revalidatePath("/reports");
  revalidatePath("/team");
  return { ok: true, data: { id: data.id } };
}

export async function recalculateLeadScoreAction(leadId: string): Promise<ActionResult<Lead>> {
  const { membership } = await requireMembership();
  const supabase = await createClient();
  const { data: lead, error } = await supabase
    .from("leads")
    .select("*")
    .eq("id", leadId)
    .eq("workspace_id", membership.workspace_id)
    .maybeSingle();
  if (error || !lead) return { ok: false, error: error?.message ?? "Lead not found" };

  const scored = calculateLeadScore(lead as Lead);
  const { data, error: uErr } = await supabase
    .from("leads")
    .update({
      lead_score: scored.effectiveScore,
      priority_tier: scored.tier,
    })
    .eq("id", leadId)
    .select("*")
    .single();
  if (uErr) return { ok: false, error: uErr.message };
  revalidatePath("/leads");
  return { ok: true, data: data as Lead };
}
