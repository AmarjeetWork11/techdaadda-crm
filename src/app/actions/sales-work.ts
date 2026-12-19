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
  outcomeNeedsFollowup,
  suggestFollowupDefaults,
  type CallOutcome,
} from "@/lib/leads/call-outcomes";
import { LOST_REASONS, outcomeRequiresLostReason } from "@/lib/leads/lost-reasons";
import { buildDailyQueue } from "@/lib/leads/queue";
import { calculateLeadScore, tierFromScore } from "@/lib/leads/scoring";
import { QUALIFIED_DAILY_MAX, SECRET_NOTES_ERROR, notesContainSecrets } from "@/lib/leads/pipelines";
import { CALL_STATUSES } from "@/lib/leads/status";
import { isQualifiedLeadForBook } from "@/lib/leads/today-priority";
import { missingQueueBookColumn, type QueueBook } from "@/lib/leads/queue-book";
import { revalidateLeadBooks } from "@/lib/leads/revalidate-leads";
import { dropLeadFromTodayQueue, syncTodayQueueWithLeadStatus } from "@/lib/leads/today-sync";
import { createClient } from "@/lib/supabase/server";
import { addDaysIST, todayIST } from "@/lib/utils/dates";
import type { Lead } from "@/types/database";

export type ActionResult<T = unknown> = { ok: true; data: T } | { ok: false; error: string };

function revalidateSales(heavy = false) {
  revalidatePath("/today");
  revalidatePath("/maintenance-today");
  if (!heavy) return;
  revalidateLeadBooks();
  revalidatePath("/overview");
  revalidatePath("/follow-ups");
  revalidatePath("/maintenance-follow-ups");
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
  const raw = member?.daily_call_target ?? settings?.daily_call_target ?? QUALIFIED_DAILY_MAX;
  return Math.min(Math.max(1, raw), QUALIFIED_DAILY_MAX);
}

type CarryItem = {
  id: string;
  lead_id: string;
  priority_tier: string | null;
  score_snapshot: number | null;
  reason_bucket: string | null;
  position: number;
  queue_date: string;
};

/** Pending leads from prior days that still need calling — carried into today first. */
async function loadCarryForwardItems(
  workspaceId: string,
  userId: string,
  day: string,
  limit: number,
  book: QueueBook,
): Promise<CarryItem[]> {
  if (limit <= 0) return [];
  const supabase = await createClient();
  const fromDay = addDaysIST(day, -7);

  let prevQuery = supabase
    .from("daily_call_queues")
    .select("id, queue_date")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .lt("queue_date", day)
    .gte("queue_date", fromDay)
    .order("queue_date", { ascending: false });
  if (book === "maintenance") prevQuery = prevQuery.eq("book", "maintenance");
  else prevQuery = prevQuery.eq("book", "website");
  const { data: prevQueues, error: prevErr } = await prevQuery;
  const queues =
    prevErr && missingQueueBookColumn(prevErr.message) && book === "website"
      ? (
          await supabase
            .from("daily_call_queues")
            .select("id, queue_date")
            .eq("workspace_id", workspaceId)
            .eq("user_id", userId)
            .lt("queue_date", day)
            .gte("queue_date", fromDay)
            .order("queue_date", { ascending: false })
        ).data
      : prevQueues;

  if (!queues?.length) return [];

  const queueIds = queues.map((q) => q.id);
  const dateByQueue = new Map(queues.map((q) => [q.id, q.queue_date as string]));

  const { data: pending } = await supabase
    .from("daily_queue_items")
    .select("id, lead_id, priority_tier, score_snapshot, reason_bucket, position, queue_id")
    .in("queue_id", queueIds)
    .eq("status", "pending")
    .order("position", { ascending: true });

  const pendingRows = pending ?? [];
  const pendingLeadIds = [...new Set(pendingRows.map((r) => r.lead_id as string))];
  const leadById = new Map<string, Lead>();
  if (pendingLeadIds.length > 0) {
    const carryRes = await supabase
      .from("leads")
      .select(
        "id, call_status, next_followup_at, last_call_at, opted_out, archived_at, deleted_at, direct_contact_verified, pipeline_family, category, qualification_status",
      )
      .in("id", pendingLeadIds)
      .is("deleted_at", null)
      .is("archived_at", null);
    if (carryRes.error && /opted_out|direct_contact_verified|pipeline_family/i.test(carryRes.error.message)) {
      const fallback = await supabase
        .from("leads")
        .select("id, call_status, next_followup_at, last_call_at")
        .in("id", pendingLeadIds)
        .is("deleted_at", null)
        .is("archived_at", null);
      for (const l of fallback.data ?? []) {
        leadById.set(l.id, l as Lead);
      }
    } else {
      for (const l of carryRes.data ?? []) {
        leadById.set(l.id, l as Lead);
      }
    }
  }

  const seen = new Set<string>();
  const carried: CarryItem[] = [];
  for (const row of pendingRows) {
    if (seen.has(row.lead_id)) continue;
    const lead = leadById.get(row.lead_id);
    if (!lead || !isQualifiedLeadForBook(lead, book)) continue;
    seen.add(row.lead_id);
    carried.push({
      id: row.id,
      lead_id: row.lead_id,
      priority_tier: row.priority_tier,
      score_snapshot: row.score_snapshot,
      reason_bucket: row.reason_bucket,
      position: row.position,
      queue_date: dateByQueue.get(row.queue_id) ?? "",
    });
    if (carried.length >= limit) break;
  }
  // Older unfinished days first (FIFO), then position within day
  carried.sort((a, b) => {
    if (a.queue_date !== b.queue_date) return a.queue_date.localeCompare(b.queue_date);
    return a.position - b.position;
  });
  return carried.slice(0, limit);
}

async function markItemsCarried(itemIds: string[], workspaceId: string) {
  if (itemIds.length === 0) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("daily_queue_items")
    .update({ status: "carried" })
    .in("id", itemIds)
    .eq("workspace_id", workspaceId)
    .eq("status", "pending");
  // If migration 000008 not applied, leave old rows pending — new day still has copies.
  if (error && !/carried|check|constraint/i.test(error.message)) {
    // ignore soft failures
  }
}

async function fillQueueWithRanked(
  workspaceId: string,
  userId: string,
  day: string,
  queueId: string,
  slots: number,
  excludeLeadIds: Set<string>,
  startPosition: number,
  book: QueueBook,
  includeWorkspaceBook = false,
): Promise<number> {
  if (slots <= 0) return 0;
  const supabase = await createClient();

  const leadSelect =
    "id, business_name, category, city_state, location, starting_price_inr, public_phone, call_status, website_status, website_url, source_url, suggested_pitch, calling_script, notes, next_followup_at, last_call_at, assigned_to, opted_out, archived_at, deleted_at, direct_contact_verified, pipeline_family, qualification_status";
  let leadsQuery = supabase
    .from("leads")
    .select(leadSelect)
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .is("deleted_at", null)
    .limit(2500);
  if (!includeWorkspaceBook) leadsQuery = leadsQuery.or(`assigned_to.eq.${userId},assigned_to.is.null`);
  const leadsRes = await leadsQuery;

  let leads = (leadsRes.data ?? []) as Lead[];
  let leadsError = leadsRes.error;
  if (leadsError && /opted_out|direct_contact_verified|pipeline_family|qualification_status/i.test(leadsError.message)) {
    let fallback = supabase
      .from("leads")
      .select(
        "id, business_name, category, city_state, location, starting_price_inr, public_phone, call_status, website_status, website_url, source_url, suggested_pitch, calling_script, notes, next_followup_at, last_call_at, assigned_to",
      )
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .is("deleted_at", null)
      .limit(2500);
    if (!includeWorkspaceBook) fallback = fallback.or(`assigned_to.eq.${userId},assigned_to.is.null`);
    const retry = await fallback;
    leads = (retry.data ?? []) as Lead[];
    leadsError = retry.error;
  }

  if (leadsError) throw new Error(friendlySchemaError(leadsError.message));

  const qualified = leads.filter((lead) => isQualifiedLeadForBook(lead, book));
  const ranked = buildDailyQueue(qualified, {
    userId,
    target: slots,
    today: day,
    excludeLeadIds,
  });

  if (ranked.length === 0) return 0;

  const rows = ranked.map((r, idx) => ({
    queue_id: queueId,
    workspace_id: workspaceId,
    lead_id: r.leadId,
    position: startPosition + idx,
    status: "pending" as const,
    priority_tier: r.priorityTier,
    score_snapshot: r.scoreSnapshot,
    reason_bucket: r.reasonBucket,
  }));

  const { error: iErr } = await supabase.from("daily_queue_items").insert(rows);
  if (iErr) throw new Error(friendlySchemaError(iErr.message));

  const toAssign = ranked
    .map((r) => leads.find((l) => l.id === r.leadId))
    .filter((l): l is Lead => Boolean(l && !l.assigned_to));
  if (toAssign.length > 0) {
    await Promise.all(
      toAssign.map((lead) =>
        supabase
          .from("leads")
          .update({ assigned_to: userId, updated_by: userId })
          .eq("id", lead.id)
          .eq("workspace_id", workspaceId)
          .is("assigned_to", null),
      ),
    );
  }

  return ranked.length;
}

/**
 * Ensure today's queue exists. Carries unfinished pending leads from prior days,
 * then fills remaining slots up to the daily target. Can top up an existing queue.
 */
export async function ensureTodayQueueAction(opts?: {
  topUp?: boolean;
  /** Skip cache revalidation (e.g. when called during RSC page load). */
  silent?: boolean;
  book?: QueueBook;
}): Promise<ActionResult<{ queueId: string; generated: boolean; count: number; carried: number }>> {
  const { user, membership } = await requireMembership();
  const supabase = await createClient();
  const day = todayIST();
  const workspaceId = membership.workspace_id;
  const book: QueueBook = opts?.book === "maintenance" ? "maintenance" : "website";

  const existingQuery = supabase
    .from("daily_call_queues")
    .select("id, target_count")
    .eq("workspace_id", workspaceId)
    .eq("user_id", user.id)
    .eq("queue_date", day)
    .eq("book", book)
    .maybeSingle();
  let { data: existing, error: existingErr } = await existingQuery;

  if (existingErr && missingQueueBookColumn(existingErr.message)) {
    if (book === "maintenance") {
      return {
        ok: false,
        error:
          "Database upgrade required. In Supabase → SQL Editor, run supabase/migrations/20260318000011_queue_book.sql, then try again.",
      };
    }
    const fallback = await supabase
      .from("daily_call_queues")
      .select("id, target_count")
      .eq("workspace_id", workspaceId)
      .eq("user_id", user.id)
      .eq("queue_date", day)
      .maybeSingle();
    existing = fallback.data;
    existingErr = fallback.error;
  }

  if (existingErr) return { ok: false, error: friendlySchemaError(existingErr.message) };

  let queueId = existing?.id as string | undefined;
  const target = existing?.target_count ?? (await memberDailyTarget(workspaceId, user.id));
  let generated = false;
  let carriedCount = 0;

  if (!queueId) {
    const insertPayload: Record<string, unknown> = {
      workspace_id: workspaceId,
      user_id: user.id,
      queue_date: day,
      target_count: target,
      book,
    };
    let { data: queue, error: qErr } = await supabase
      .from("daily_call_queues")
      .insert(insertPayload)
      .select("id")
      .single();
    if (qErr && missingQueueBookColumn(qErr.message) && book === "website") {
      const retry = await supabase
        .from("daily_call_queues")
        .insert({
          workspace_id: workspaceId,
          user_id: user.id,
          queue_date: day,
          target_count: target,
        })
        .select("id")
        .single();
      queue = retry.data;
      qErr = retry.error;
    }
    if (qErr) {
      if (missingQueueBookColumn(qErr.message) && book === "maintenance") {
        return {
          ok: false,
          error:
            "Database upgrade required. In Supabase → SQL Editor, run supabase/migrations/20260318000011_queue_book.sql, then try again.",
        };
      }
      return { ok: false, error: friendlySchemaError(qErr.message) };
    }
    if (!queue?.id) return { ok: false, error: "Could not create today's queue" };
    queueId = queue.id;
    generated = true;
  } else if (!opts?.topUp) {
    await syncTodayQueueWithLeadStatus(workspaceId, user.id);
    const { count } = await supabase
      .from("daily_queue_items")
      .select("id", { count: "exact", head: true })
      .eq("queue_id", queueId)
      .neq("status", "carried");
    if ((count ?? 0) >= target) {
      return { ok: true, data: { queueId, generated: false, count: count ?? 0, carried: 0 } };
    }
  }

  const { data: currentItems } = await supabase
    .from("daily_queue_items")
    .select("id, lead_id, status, position")
    .eq("queue_id", queueId);

  const existingLeadIds = new Set((currentItems ?? []).map((i) => i.lead_id as string));
  const maxPos = (currentItems ?? []).reduce((m, i) => Math.max(m, i.position ?? 0), 0);
  const currentCount = (currentItems ?? []).filter((i) => i.status !== "carried").length;
  let slotsLeft = Math.max(0, target - currentCount);
  let nextPos = maxPos + 1;

  // Teammates' queues today — avoid double-assigning the same lead today
  const todayQueueQuery = supabase
    .from("daily_call_queues")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("queue_date", day)
    .eq("book", book);
  const todayQueueRes = await todayQueueQuery;
  const todayQueues =
    todayQueueRes.error && missingQueueBookColumn(todayQueueRes.error.message) && book === "website"
      ? (
          await supabase
            .from("daily_call_queues")
            .select("id")
            .eq("workspace_id", workspaceId)
            .eq("queue_date", day)
        ).data
      : todayQueueRes.data;
  const todayQueueIds = (todayQueues ?? []).map((q) => q.id);
  const exclude = new Set(existingLeadIds);
  if (todayQueueIds.length > 0) {
    const { data: alreadyQueued } = await supabase
      .from("daily_queue_items")
      .select("lead_id")
      .in("queue_id", todayQueueIds)
      .neq("status", "carried");
    for (const r of alreadyQueued ?? []) exclude.add(r.lead_id as string);
  }

  try {
    if (slotsLeft > 0) {
      const carry = await loadCarryForwardItems(workspaceId, user.id, day, slotsLeft, book);
      const freshCarry = carry.filter((c) => !exclude.has(c.lead_id));
      if (freshCarry.length > 0) {
        const rows = freshCarry.map((c, idx) => ({
          queue_id: queueId!,
          workspace_id: workspaceId,
          lead_id: c.lead_id,
          position: nextPos + idx,
          status: "pending" as const,
          priority_tier: c.priority_tier,
          score_snapshot: c.score_snapshot,
          reason_bucket: c.reason_bucket
            ? `Carried · ${c.reason_bucket}`
            : `Carried from ${c.queue_date || "prior day"}`,
        }));
        const { error: cErr } = await supabase.from("daily_queue_items").insert(rows);
        if (cErr) return { ok: false, error: friendlySchemaError(cErr.message) };
        await markItemsCarried(
          freshCarry.map((c) => c.id),
          workspaceId,
        );
        carriedCount = freshCarry.length;
        for (const c of freshCarry) exclude.add(c.lead_id);
        nextPos += freshCarry.length;
        slotsLeft -= freshCarry.length;
        generated = true;
      }
    }

    if (slotsLeft > 0) {
      const filled = await fillQueueWithRanked(
        workspaceId,
        user.id,
        day,
        queueId!,
        slotsLeft,
        exclude,
        nextPos,
        book,
      );
      if (filled > 0) generated = true;
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Queue build failed" };
  }

  const { count: finalCount } = await supabase
    .from("daily_queue_items")
    .select("id", { count: "exact", head: true })
    .eq("queue_id", queueId!)
    .neq("status", "carried");

  if (generated) {
    await supabase.from("lead_activities").insert({
      workspace_id: workspaceId,
      lead_id: null,
      actor_user_id: user.id,
      action_type: "daily_queue_generated",
      new_values: {
        queue_date: day,
        count: finalCount ?? 0,
        target,
        carried: carriedCount,
      },
      note: `Today's queue ready (${finalCount ?? 0}/${target}${carriedCount ? `, ${carriedCount} carried` : ""})`,
    });
  }

  await syncTodayQueueWithLeadStatus(workspaceId, user.id);

  if (!opts?.silent) revalidateSales(true);
  return {
    ok: true,
    data: {
      queueId: queueId!,
      generated,
      count: finalCount ?? 0,
      carried: carriedCount,
    },
  };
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
  lostReason: z.enum(LOST_REASONS).nullable().optional(),
});

/** Record a real call attempt (clicking Call alone does not count). */
export async function recordCallAttemptAction(
  input: z.infer<typeof recordCallSchema>,
): Promise<
  ActionResult<{
    attemptId: string;
    mappedStatus: string;
    outcome: CallOutcome;
    connected: boolean;
    needsQuote: boolean;
    followupDate: string | null;
  }>
> {
  const parsed = recordCallSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

  const outcome = parsed.data.outcome as CallOutcome;
  if (outcomeRequiresLostReason(outcome) && !parsed.data.lostReason) {
    return { ok: false, error: "Select a lost reason for this outcome" };
  }
  if (parsed.data.lostReason === "Other" && !parsed.data.note?.trim()) {
    return { ok: false, error: "Add a short note when lost reason is Other" };
  }

  const { user, membership } = await requireMembership();
  const supabase = await createClient();
  const day = todayIST();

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

  const mapped = mapOutcomeToCallStatus(outcome);
  if (notesContainSecrets(parsed.data.note)) {
    return { ok: false, error: SECRET_NOTES_ERROR };
  }
  const note = parsed.data.note?.trim() || null;

  // Auto-set callback reminders when follow-up fields left blank
  let nextFollowup = parsed.data.nextFollowup ?? null;
  let nextFollowupTime = parsed.data.nextFollowupTime ?? null;
  let followupMethod = parsed.data.followupMethod ?? null;
  if (outcomeNeedsFollowup(outcome) && !nextFollowup) {
    const suggested = suggestFollowupDefaults(outcome, day);
    if (suggested) {
      nextFollowup = suggested.date;
      nextFollowupTime = nextFollowupTime ?? suggested.time;
      followupMethod = followupMethod ?? suggested.method;
    }
  }

  const { data: attempt, error: aErr } = await supabase
    .from("call_attempts")
    .insert({
      workspace_id: membership.workspace_id,
      lead_id: lead.id,
      actor_user_id: user.id,
      queue_item_id: parsed.data.queueItemId ?? null,
      outcome,
      note,
      next_followup_at: nextFollowup,
      next_followup_time: nextFollowupTime,
      followup_method: followupMethod,
      mapped_call_status: mapped,
    })
    .select("id")
    .single();

  if (aErr) return { ok: false, error: aErr.message };

  const lostLine =
    parsed.data.lostReason != null ? `Lost reason: ${parsed.data.lostReason}` : null;
  const noteParts = [note, lostLine].filter(Boolean);
  const appendedNotes = noteParts.length
    ? `${lead.notes ? `${lead.notes}\n\n` : ""}[${day} ${outcome}] ${noteParts.join(" · ")}`
    : lead.notes;

  const scored = calculateLeadScore(
    {
      ...lead,
      call_status: mapped,
      next_followup_at: nextFollowup ?? lead.next_followup_at,
    },
    day,
  );

  const leadUpdate: Record<string, unknown> = {
    call_status: mapped,
    last_call_at: new Date().toISOString(),
    notes: appendedNotes,
    next_followup_at: nextFollowup ?? lead.next_followup_at,
    next_followup_time: nextFollowupTime ?? lead.next_followup_time,
    followup_method: followupMethod ?? lead.followup_method,
    followup_completed_at: nextFollowup ? null : lead.followup_completed_at,
    lead_score: scored.effectiveScore,
    priority_tier: scored.tier,
    updated_by: user.id,
  };
  if (parsed.data.lostReason) {
    leadUpdate.lost_reason = parsed.data.lostReason;
  } else if (mapped !== "Lost") {
    leadUpdate.lost_reason = null;
  }

  const { error: uErr } = await supabase
    .from("leads")
    .update(leadUpdate)
    .eq("id", lead.id)
    .eq("workspace_id", membership.workspace_id);

  if (uErr) {
    // lost_reason column may be missing until migration 000009
    if (/lost_reason/i.test(uErr.message)) {
      delete leadUpdate.lost_reason;
      const retry = await supabase
        .from("leads")
        .update(leadUpdate)
        .eq("id", lead.id)
        .eq("workspace_id", membership.workspace_id);
      if (retry.error) return { ok: false, error: retry.error.message };
    } else {
      return { ok: false, error: uErr.message };
    }
  }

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
    new_values: {
      call_status: mapped,
      outcome,
      lost_reason: parsed.data.lostReason ?? null,
      next_followup_at: nextFollowup,
    },
    note: note ?? outcome,
  });

  await dropLeadFromTodayQueue(membership.workspace_id, lead.id);

  revalidateSales(false);
  return {
    ok: true,
    data: {
      attemptId: attempt.id,
      mappedStatus: mapped,
      outcome,
      connected: isConnectedOutcome(outcome),
      needsQuote: outcome === "Quotation requested",
      followupDate: nextFollowup,
    },
  };
}

/** Mark a follow-up as done so it leaves the hot strip. */
export async function completeFollowupAction(
  leadId: string,
): Promise<ActionResult<{ id: string }>> {
  if (!z.string().uuid().safeParse(leadId).success) return { ok: false, error: "Invalid lead" };
  const { user, membership } = await requireMembership();
  const supabase = await createClient();

  const { data: lead } = await supabase
    .from("leads")
    .select("id, assigned_to")
    .eq("id", leadId)
    .eq("workspace_id", membership.workspace_id)
    .maybeSingle();
  if (!lead) return { ok: false, error: "Lead not found" };
  try {
    assertCanEditLead(membership, lead as Lead);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Not authorized" };
  }

  const { error } = await supabase
    .from("leads")
    .update({
      followup_completed_at: new Date().toISOString(),
      followup_completed_by: user.id,
      updated_by: user.id,
    })
    .eq("id", leadId)
    .eq("workspace_id", membership.workspace_id);

  if (error) return { ok: false, error: error.message };
  revalidateSales(false);
  return { ok: true, data: { id: leadId } };
}

/** Move a warm lead on the Interest pipeline board. */
export async function moveWarmPipelineStatusAction(input: {
  leadId: string;
  status: (typeof CALL_STATUSES)[number];
}): Promise<ActionResult<{ id: string }>> {
  const schema = z.object({
    leadId: z.string().uuid(),
    status: z.enum(CALL_STATUSES),
  });
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid input" };

  const { user, membership } = await requireMembership();
  const supabase = await createClient();
  const { data: lead } = await supabase
    .from("leads")
    .select("*")
    .eq("id", parsed.data.leadId)
    .eq("workspace_id", membership.workspace_id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!lead) return { ok: false, error: "Lead not found" };
  try {
    assertCanEditLead(membership, lead as Lead);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Not authorized" };
  }

  const { error } = await supabase
    .from("leads")
    .update({
      call_status: parsed.data.status,
      updated_by: user.id,
      version: (lead.version ?? 1) + 1,
    })
    .eq("id", lead.id)
    .eq("workspace_id", membership.workspace_id);

  if (error) return { ok: false, error: error.message };

  await dropLeadFromTodayQueue(membership.workspace_id, lead.id);

  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: lead.id,
    actor_user_id: user.id,
    action_type: "pipeline_moved",
    old_values: { call_status: lead.call_status },
    new_values: { call_status: parsed.data.status },
  });

  revalidatePath("/pipeline");
  revalidatePath("/today");
  revalidateLeadBooks();
  return { ok: true, data: { id: lead.id } };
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

  if (!parsed.data.explanation?.trim()) {
    return { ok: false, error: "Record a skip reason and a short explanation for every assigned priority lead" };
  }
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

  revalidateSales(false);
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

  const { data: queues } = await supabase
    .from("daily_call_queues")
    .select("id, target_count")
    .eq("workspace_id", membership.workspace_id)
    .eq("user_id", user.id)
    .eq("queue_date", day);

  if (!queues?.length) return { ok: false, error: "Generate today's queue before submitting a report" };

  const { data: items } = await supabase
    .from("daily_queue_items")
    .select("id, status, lead_id")
    .in(
      "queue_id",
      queues.map((q) => q.id),
    );

  const list = items ?? [];
  const queue = {
    id: queues[0].id,
    target_count: queues.reduce((sum, q) => sum + Number(q.target_count ?? 0), 0),
  };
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
  revalidateLeadBooks();
  return { ok: true, data: data as Lead };
}
