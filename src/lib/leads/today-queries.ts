import { createClient } from "@/lib/supabase/server";
import { calculateLeadScore } from "@/lib/leads/scoring";
import { isConnectedOutcome, type CallOutcome } from "@/lib/leads/call-outcomes";
import { QUALIFIED_DAILY_MAX } from "@/lib/leads/pipelines";
import { MAINTENANCE_BOOK_CATEGORY, isMaintenanceBookLead } from "@/lib/leads/pipelines";
import { isQualifiedMaintenanceDailyLead, needsResearchQueue, stillNeedsTodayCall } from "@/lib/leads/today-priority";
import { missingQueueBookColumn, type QueueBook } from "@/lib/leads/queue-book";
import { syncTodayQueueWithLeadStatus } from "@/lib/leads/today-sync";
import { todayIST, istDayRange } from "@/lib/utils/dates";
import type { CallAttempt, DailyCallQueue, DailyEmployeeReport, DailyQueueItem, Lead } from "@/types/database";

export interface TodayWorkStats {
  target: number;
  assigned: number;
  pending: number;
  called: number;
  skipped: number;
  remaining: number;
  connected: number;
  interested: number;
  demos: number;
  quotes: number;
  pendingFollowups: number;
  attemptsToday: number;
}

export interface TodayQueueCard {
  item: DailyQueueItem;
  lead: Lead;
  score: ReturnType<typeof calculateLeadScore>;
  attempts: CallAttempt[];
}

export interface TodayHotLead {
  lead: Lead;
  kind: "overdue" | "due_today" | "callback";
  score: ReturnType<typeof calculateLeadScore>;
}

export interface TodayStaleLead {
  lead: Lead;
  reason: "no_answer_x3" | "untouched_7d";
  noAnswerCount: number;
  score: ReturnType<typeof calculateLeadScore>;
}

const TODAY_LEAD_COLS =
  "id, business_name, category, city_state, location, starting_price_inr, public_phone, call_status, website_status, website_url, source_url, suggested_pitch, calling_script, notes, next_followup_at, next_followup_time, followup_method, followup_completed_at, assigned_to, last_call_at, whatsapp_followup, lost_reason, opted_out, archived_at, deleted_at, direct_contact_verified, pipeline_family, qualification_status";

async function loadHotAndStale(
  workspaceId: string,
  userId: string,
  day: string,
  book: QueueBook = "website",
  workspaceWide = false,
) {
  const supabase = await createClient();
  const weekAgo = (() => {
    const [y, m, d] = day.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d - 7)).toISOString().slice(0, 10);
  })();

  let followLeads: Lead[] = [];
  {
    let followQuery = supabase
      .from("leads")
      .select(TODAY_LEAD_COLS)
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .is("deleted_at", null)
      .is("followup_completed_at", null)
      .not("next_followup_at", "is", null)
      .lte("next_followup_at", day)
      .order("next_followup_at", { ascending: true })
      .limit(60);
    if (!workspaceWide) followQuery = followQuery.eq("assigned_to", userId);
    const res = await followQuery;
    if (res.error && /lost_reason|opted_out|direct_contact_verified|pipeline_family|does not exist/i.test(res.error.message)) {
      let fallback = supabase
        .from("leads")
        .select(
          "id, business_name, category, city_state, location, starting_price_inr, public_phone, call_status, website_status, website_url, source_url, suggested_pitch, calling_script, notes, next_followup_at, next_followup_time, followup_method, followup_completed_at, assigned_to, last_call_at, whatsapp_followup",
        )
        .eq("workspace_id", workspaceId)
        .is("archived_at", null)
        .is("deleted_at", null)
        .is("followup_completed_at", null)
        .not("next_followup_at", "is", null)
        .lte("next_followup_at", day)
        .order("next_followup_at", { ascending: true })
        .limit(60);
      if (!workspaceWide) fallback = fallback.eq("assigned_to", userId);
      const fallbackRes = await fallback;
      followLeads = (fallbackRes.data ?? []) as Lead[];
    } else {
      followLeads = (res.data ?? []) as Lead[];
    }
  }

  const hotFollowups: TodayHotLead[] = followLeads
    .filter((l) =>
      book === "maintenance"
        ? isQualifiedMaintenanceDailyLead(l) && Boolean(l.next_followup_at && l.next_followup_at <= day)
        : stillNeedsTodayCall(l, day) && !isMaintenanceBookLead(l),
    )
    .slice(0, 40)
    .map((l) => {
      const kind: TodayHotLead["kind"] =
        l.next_followup_at && l.next_followup_at < day
          ? "overdue"
          : l.call_status === "Follow-up" || l.call_status === "Management call"
            ? "callback"
            : "due_today";
      return { lead: l, kind, score: calculateLeadScore(l, day) };
    });

  let staleQuery = supabase
    .from("leads")
    .select(TODAY_LEAD_COLS)
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .is("deleted_at", null)
    .in("call_status", ["Not called", "No answer", "Follow-up"])
    .or(`last_call_at.is.null,last_call_at.lt.${weekAgo}T00:00:00+05:30`)
    .limit(80);
  if (!workspaceWide) staleQuery = staleQuery.eq("assigned_to", userId);
  const { data: staleCandidates } = await staleQuery;

  const staleIds = (staleCandidates ?? []).map((l) => l.id);
  const noAnswerByLead = new Map<string, number>();
  if (staleIds.length > 0) {
    const { data: naAttempts } = await supabase
      .from("call_attempts")
      .select("lead_id, outcome")
      .eq("workspace_id", workspaceId)
      .in("lead_id", staleIds)
      .in("outcome", ["No answer", "Busy"]);
    for (const a of naAttempts ?? []) {
      noAnswerByLead.set(a.lead_id, (noAnswerByLead.get(a.lead_id) ?? 0) + 1);
    }
  }

  const hotIds = new Set(hotFollowups.map((h) => h.lead.id));
  const staleRetry: TodayStaleLead[] = [];
  for (const raw of staleCandidates ?? []) {
    const lead = raw as Lead;
    if (hotIds.has(lead.id)) continue;
    if (book === "maintenance") {
      if (!isQualifiedMaintenanceDailyLead(lead)) continue;
    } else if (!stillNeedsTodayCall(lead, day) || isMaintenanceBookLead(lead)) {
      continue;
    }
    const na = noAnswerByLead.get(lead.id) ?? 0;
    const untouched =
      !lead.last_call_at || lead.last_call_at.slice(0, 10) < weekAgo;
    if (na >= 3) {
      staleRetry.push({
        lead,
        reason: "no_answer_x3",
        noAnswerCount: na,
        score: calculateLeadScore(lead, day),
      });
    } else if (untouched) {
      staleRetry.push({
        lead,
        reason: "untouched_7d",
        noAnswerCount: na,
        score: calculateLeadScore(lead, day),
      });
    }
    if (staleRetry.length >= 20) break;
  }
  staleRetry.sort((a, b) => b.score.effectiveScore - a.score.effectiveScore);

  return { hotFollowups, staleRetry };
}

export async function getTodayQueueBundle(
  workspaceId: string,
  userId: string,
  book: QueueBook = "website",
  workspaceWide = false,
) {
  const supabase = await createClient();
  const day = todayIST();
  await syncTodayQueueWithLeadStatus(workspaceId, userId).catch(() => 0);
  const side = await loadHotAndStale(workspaceId, userId, day, book, workspaceWide).catch(() => ({
    hotFollowups: [] as TodayHotLead[],
    staleRetry: [] as TodayStaleLead[],
  }));

  const queueQuery = supabase
    .from("daily_call_queues")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .eq("queue_date", day)
    .eq("book", book)
    .maybeSingle();
  let { data: queue, error: queueError } = await queueQuery;

  if (queueError && missingQueueBookColumn(queueError.message)) {
    if (book === "maintenance") {
      return {
        queue: null as DailyCallQueue | null,
        cards: [] as TodayQueueCard[],
        stats: emptyStats(QUALIFIED_DAILY_MAX),
        report: null,
        hotFollowups: [] as TodayHotLead[],
        staleRetry: [] as TodayStaleLead[],
        researchQueue: [] as Lead[],
        schemaMissing: true as const,
        bookColumnMissing: true as const,
      };
    }
    const fallback = await supabase
      .from("daily_call_queues")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .eq("queue_date", day)
      .maybeSingle();
    queue = fallback.data;
    queueError = fallback.error;
  }

  if (queueError) {
    // Table missing until migration 000007 is applied — show empty generate UI.
    if (/does not exist|relation/i.test(queueError.message)) {
      return {
        queue: null as DailyCallQueue | null,
        cards: [] as TodayQueueCard[],
        stats: emptyStats(QUALIFIED_DAILY_MAX),
        report: null,
        hotFollowups: [] as TodayHotLead[],
        staleRetry: [] as TodayStaleLead[],
        researchQueue: [] as Lead[],
        schemaMissing: true as const,
      };
    }
    throw new Error(queueError.message);
  }

  if (!queue) {
    return {
      queue: null as DailyCallQueue | null,
      cards: [] as TodayQueueCard[],
      stats: emptyStats(QUALIFIED_DAILY_MAX),
      report: null,
      hotFollowups: side.hotFollowups,
      staleRetry: side.staleRetry,
      researchQueue: await getResearchQueue(workspaceId, workspaceWide ? null : userId).catch(() => [] as Lead[]),
      schemaMissing: false as const,
    };
  }

  const { start, end } = istDayRange(day);
  const LEAD_COLS = TODAY_LEAD_COLS;

  const [itemsRes, dayAttemptsRes, reportRes] = await Promise.all([
    supabase
      .from("daily_queue_items")
      .select("*")
      .eq("queue_id", queue.id)
      .neq("status", "carried")
      .order("position", { ascending: true }),
    supabase
      .from("call_attempts")
      .select("outcome")
      .eq("workspace_id", workspaceId)
      .eq("actor_user_id", userId)
      .gte("created_at", start)
      .lt("created_at", end),
    supabase
      .from("daily_employee_reports")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .eq("report_date", day)
      .maybeSingle(),
  ]);

  const list = (itemsRes.data ?? []) as DailyQueueItem[];
  const leadIds = list.map((i) => i.lead_id);
  let leads: Lead[] = [];
  let attempts: CallAttempt[] = [];

  if (leadIds.length > 0) {
    const [leadsRes, attemptsRes] = await Promise.all([
      supabase.from("leads").select(LEAD_COLS).in("id", leadIds),
      supabase
        .from("call_attempts")
        .select("id, lead_id, outcome, note, created_at, mapped_call_status, next_followup_at, followup_method")
        .in("lead_id", leadIds)
        .order("created_at", { ascending: false })
        .limit(240),
    ]);
    if (leadsRes.error && /lost_reason|opted_out|direct_contact_verified|pipeline_family|does not exist/i.test(leadsRes.error.message)) {
      const fallback = await supabase
        .from("leads")
        .select(
          "id, business_name, category, city_state, location, starting_price_inr, public_phone, call_status, website_status, website_url, source_url, suggested_pitch, calling_script, notes, next_followup_at, next_followup_time, followup_method, followup_completed_at, assigned_to, last_call_at, whatsapp_followup",
        )
        .in("id", leadIds);
      leads = (fallback.data ?? []) as Lead[];
    } else {
      leads = (leadsRes.data ?? []) as Lead[];
    }
    attempts = (attemptsRes.data ?? []) as CallAttempt[];
  }

  const leadMap = new Map(leads.map((l) => [l.id, l]));
  const attemptsByLead = new Map<string, CallAttempt[]>();
  for (const a of attempts) {
    const bucket = attemptsByLead.get(a.lead_id);
    if (bucket) {
      if (bucket.length < 5) bucket.push(a);
    } else {
      attemptsByLead.set(a.lead_id, [a]);
    }
  }

  const cards: TodayQueueCard[] = list
    .map((item) => {
      const lead = leadMap.get(item.lead_id);
      if (!lead) return null;
      const handled = item.status === "pending" && !stillNeedsTodayCall(lead, day);
      return {
        item: handled ? { ...item, status: "called" as const } : item,
        lead,
        score: calculateLeadScore(lead),
        attempts: attemptsByLead.get(item.lead_id) ?? [],
      };
    })
    .filter(Boolean) as TodayQueueCard[];

  const outcomes = (dayAttemptsRes.data ?? []).map((a) => a.outcome as CallOutcome);
  const pending = cards.filter((c) => c.item.status === "pending").length;
  const called = cards.filter((c) => c.item.status === "called").length;
  const skipped = cards.filter((c) => c.item.status === "skipped").length;

  const stats: TodayWorkStats = {
    target: Math.min(queue.target_count, QUALIFIED_DAILY_MAX),
    assigned: list.length,
    pending,
    called,
    skipped,
    remaining: pending,
    connected: outcomes.filter((o) => isConnectedOutcome(o)).length,
    interested: outcomes.filter((o) => o === "Connected — Interested").length,
    demos: outcomes.filter((o) => o === "Demo scheduled").length,
    quotes: outcomes.filter((o) => o === "Quotation requested").length,
    pendingFollowups: leads.filter(
      (l) =>
        l.next_followup_at &&
        l.next_followup_at <= day &&
        !["Won", "Lost", "Do not contact", "Invalid number"].includes(l.call_status),
    ).length,
    attemptsToday: outcomes.length,
  };

  return {
    queue: queue as DailyCallQueue,
    cards,
    stats,
    report: (reportRes.data as DailyEmployeeReport | null) ?? null,
    hotFollowups: side.hotFollowups,
    staleRetry: side.staleRetry,
    researchQueue: await getResearchQueue(workspaceId, workspaceWide ? null : userId).catch(() => [] as Lead[]),
    schemaMissing: false as const,
  };
}

export async function getResearchQueue(
  workspaceId: string,
  userId: string | null,
  limit = 40,
): Promise<Lead[]> {
  const supabase = await createClient();
  let query = supabase
    .from("leads")
    .select(TODAY_LEAD_COLS)
    .eq("workspace_id", workspaceId)
    .eq("category", MAINTENANCE_BOOK_CATEGORY)
    .is("archived_at", null)
    .is("deleted_at", null)
    .limit(400);
  if (userId) query = query.eq("assigned_to", userId);
  const { data, error } = await query;
  if (error) {
    if (/opted_out|direct_contact_verified|pipeline_family|does not exist/i.test(error.message)) return [];
    throw new Error(error.message);
  }
  return ((data ?? []) as Lead[]).filter((lead) => needsResearchQueue(lead)).slice(0, limit);
}

function emptyStats(target: number): TodayWorkStats {
  return {
    target,
    assigned: 0,
    pending: 0,
    called: 0,
    skipped: 0,
    remaining: 0,
    connected: 0,
    interested: 0,
    demos: 0,
    quotes: 0,
    pendingFollowups: 0,
    attemptsToday: 0,
  };
}

export async function getAdminSalesPerformance(
  workspaceId: string,
  fromDay: string,
  toDay: string,
) {
  const supabase = await createClient();
  const { start } = istDayRange(fromDay);
  const { end } = istDayRange(toDay);

  const [members, queues, attempts, skips, reports, payments, quotes] = await Promise.all([
    supabase
      .from("workspace_members")
      .select("user_id, display_name, role, daily_call_target")
      .eq("workspace_id", workspaceId),
    supabase
      .from("daily_call_queues")
      .select("id, user_id, queue_date, target_count")
      .eq("workspace_id", workspaceId)
      .gte("queue_date", fromDay)
      .lte("queue_date", toDay),
    supabase
      .from("call_attempts")
      .select("actor_user_id, outcome, lead_id, created_at")
      .eq("workspace_id", workspaceId)
      .gte("created_at", start)
      .lt("created_at", end),
    supabase
      .from("lead_skips")
      .select("user_id, reason, lead_id, assignment_date")
      .eq("workspace_id", workspaceId)
      .gte("assignment_date", fromDay)
      .lte("assignment_date", toDay),
    supabase
      .from("daily_employee_reports")
      .select("*")
      .eq("workspace_id", workspaceId)
      .gte("report_date", fromDay)
      .lte("report_date", toDay)
      .order("report_date", { ascending: false }),
    supabase
      .from("payments")
      .select("amount_inr, paid_at, voided_at")
      .eq("workspace_id", workspaceId)
      .is("voided_at", null)
      .gte("paid_at", fromDay)
      .lte("paid_at", toDay),
    supabase
      .from("quotations")
      .select("amount_inr, status, is_active, created_at")
      .eq("workspace_id", workspaceId)
      .eq("is_active", true)
      .in("status", ["sent", "accepted", "draft"])
      .gte("created_at", start)
      .lt("created_at", end),
  ]);

  const queueIds = (queues.data ?? []).map((q) => q.id);
  let items: Array<{ queue_id: string; status: string; lead_id: string }> = [];
  if (queueIds.length > 0) {
    const { data } = await supabase
      .from("daily_queue_items")
      .select("queue_id, status, lead_id")
      .in("queue_id", queueIds);
    items = data ?? [];
  }

  const byUser = new Map<
    string,
    {
      userId: string;
      displayName: string;
      role: string;
      assigned: number;
      uniqueAttempted: number;
      attempts: number;
      connected: number;
      interested: number;
      demos: number;
      quotes: number;
      skipped: number;
      pending: number;
      target: number;
    }
  >();

  for (const m of members.data ?? []) {
    byUser.set(m.user_id, {
      userId: m.user_id,
      displayName: m.display_name,
      role: m.role,
      assigned: 0,
      uniqueAttempted: 0,
      attempts: 0,
      connected: 0,
      interested: 0,
      demos: 0,
      quotes: 0,
      skipped: 0,
      pending: 0,
      target: 0,
    });
  }

  const queueOwner = new Map((queues.data ?? []).map((q) => [q.id, q.user_id]));
  for (const q of queues.data ?? []) {
    const row = byUser.get(q.user_id);
    if (row) row.target += q.target_count;
  }
  for (const item of items) {
    const uid = queueOwner.get(item.queue_id);
    if (!uid) continue;
    const row = byUser.get(uid);
    if (!row) continue;
    row.assigned += 1;
    if (item.status === "called") row.uniqueAttempted += 1;
    if (item.status === "skipped") row.skipped += 1;
    if (item.status === "pending") row.pending += 1;
  }

  const attemptedLeads = new Map<string, Set<string>>();
  for (const a of attempts.data ?? []) {
    const row = byUser.get(a.actor_user_id);
    if (!row) continue;
    row.attempts += 1;
    const set = attemptedLeads.get(a.actor_user_id) ?? new Set();
    set.add(a.lead_id);
    attemptedLeads.set(a.actor_user_id, set);
    const outcome = a.outcome as CallOutcome;
    if (isConnectedOutcome(outcome)) row.connected += 1;
    if (outcome === "Connected — Interested") row.interested += 1;
    if (outcome === "Demo scheduled") row.demos += 1;
    if (outcome === "Quotation requested") row.quotes += 1;
  }
  for (const [uid, set] of attemptedLeads) {
    const row = byUser.get(uid);
    if (row) row.uniqueAttempted = Math.max(row.uniqueAttempted, set.size);
  }

  const skipReasons: Record<string, number> = {};
  for (const s of skips.data ?? []) {
    skipReasons[s.reason] = (skipReasons[s.reason] ?? 0) + 1;
    const row = byUser.get(s.user_id);
    if (row) row.skipped = Math.max(row.skipped, row.skipped);
  }

  const revenue = (payments.data ?? []).reduce((s, p) => s + Number(p.amount_inr ?? 0), 0);
  const pipeline = (quotes.data ?? []).reduce((s, q) => s + Number(q.amount_inr ?? 0), 0);

  return {
    fromDay,
    toDay,
    members: [...byUser.values()].sort((a, b) => b.attempts - a.attempts),
    skipReasons,
    reports: (reports.data ?? []) as DailyEmployeeReport[],
    totals: {
      assigned: [...byUser.values()].reduce((s, m) => s + m.assigned, 0),
      uniqueAttempted: [...byUser.values()].reduce((s, m) => s + m.uniqueAttempted, 0),
      attempts: [...byUser.values()].reduce((s, m) => s + m.attempts, 0),
      connected: [...byUser.values()].reduce((s, m) => s + m.connected, 0),
      interested: [...byUser.values()].reduce((s, m) => s + m.interested, 0),
      demos: [...byUser.values()].reduce((s, m) => s + m.demos, 0),
      quotes: [...byUser.values()].reduce((s, m) => s + m.quotes, 0),
      skipped: [...byUser.values()].reduce((s, m) => s + m.skipped, 0),
      pending: [...byUser.values()].reduce((s, m) => s + m.pending, 0),
      revenue,
      pipeline,
    },
  };
}
