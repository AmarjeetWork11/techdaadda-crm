import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_PAGE_SIZE, DELETED_LEAD_RETENTION_DAYS } from "@/lib/leads/constants";
import { prioritySortKey, salesListStatusRank } from "@/lib/leads/status";
import { MAINTENANCE_BOOK_CATEGORY, isMaintenanceBookLead } from "@/lib/leads/pipelines";
import { isQualifiedDailyLead } from "@/lib/leads/today-priority";
import { istDayRange, todayIST } from "@/lib/utils/dates";
import type {
  DashboardKpis,
  ImportBatch,
  ImportResult,
  Lead,
  LeadActivity,
  Quotation,
  Payment,
  UserRole,
  WorkspaceMember,
  WorkspaceSettings,
} from "@/types/database";

export interface LeadFilters {
  q?: string;
  callStatus?: string;
  websiteStatus?: string;
  assignee?: string;
  category?: string;
  state?: string;
  city?: string;
  minPrice?: number;
  maxPrice?: number;
  duplicates?: "shared_phone" | "same_name_city";
  due?: "overdue" | "today" | "upcoming" | "none";
  archived?: boolean;
  page?: number;
  pageSize?: number;
  sort?: "updated" | "followup" | "priority" | "price" | "business";
  book?: "website" | "maintenance" | "all";
}

function applyLeadBookFilter<
  T extends {
    eq: (column: string, value: string) => T;
    filter: (column: string, operator: string, value: string) => T;
  },
>(query: T, book: LeadFilters["book"]): T {
  const resolved = book ?? "website";
  if (resolved === "all") return query;
  if (resolved === "maintenance") return query.eq("category", MAINTENANCE_BOOK_CATEGORY);
  // isdistinct keeps website leads whose category is null.
  return query.filter("category", "isdistinct", MAINTENANCE_BOOK_CATEGORY);
}

export async function listLeads(workspaceId: string, filters: LeadFilters = {}) {
  const supabase = await createClient();
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = filters.pageSize ?? DEFAULT_PAGE_SIZE;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let duplicateIds: string[] | null = null;
  if (filters.duplicates) {
    duplicateIds = await findDuplicateLeadIds(workspaceId, filters.duplicates, Boolean(filters.archived));
    if (duplicateIds.length === 0) {
      return { leads: [] as Lead[], total: 0, page, pageSize };
    }
  }

  let query = supabase
    .from("leads")
    .select(
      // Keep list select lean — notes/pitch load only in lead detail.
      "id, workspace_id, legacy_id, business_name, city_state, city, state, location, starting_price_inr, public_phone, call_status, assigned_to, source_caller, category, website_status, next_followup_at, last_call_at, updated_at, created_at, archived_at, deleted_at, version",
      { count: "estimated" },
    )
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null);

  if (!filters.archived) query = query.is("archived_at", null);
  else query = query.not("archived_at", "is", null);

  if (filters.callStatus) query = query.eq("call_status", filters.callStatus);
  if (filters.websiteStatus) query = query.eq("website_status", filters.websiteStatus);
  if (filters.assignee === "unassigned") query = query.is("assigned_to", null);
  else if (filters.assignee) query = query.eq("assigned_to", filters.assignee);
  if (filters.category) query = query.eq("category", filters.category);
  if (filters.state) query = query.ilike("state", filters.state);
  if (filters.city) query = query.ilike("city", `%${filters.city}%`);
  if (filters.minPrice != null) query = query.gte("starting_price_inr", filters.minPrice);
  if (filters.maxPrice != null) query = query.lte("starting_price_inr", filters.maxPrice);
  if (duplicateIds) query = query.in("id", duplicateIds.slice(0, 500));
  query = applyLeadBookFilter(query, filters.book ?? "website");

  const today = todayIST();
  if (filters.due === "overdue") query = query.lt("next_followup_at", today);
  if (filters.due === "today") query = query.eq("next_followup_at", today);
  if (filters.due === "upcoming") query = query.gt("next_followup_at", today);
  if (filters.due === "none") query = query.is("next_followup_at", null);

  if (filters.q) {
    const q = filters.q.trim();
    const asId = Number(q);
    if (Number.isInteger(asId) && asId > 0) {
      query = query.or(
        `business_name.ilike.%${q}%,city_state.ilike.%${q}%,public_phone.ilike.%${q}%,category.ilike.%${q}%,legacy_id.eq.${asId}`,
      );
    } else {
      query = query.or(
        `business_name.ilike.%${q}%,city_state.ilike.%${q}%,public_phone.ilike.%${q}%,category.ilike.%${q}%`,
      );
    }
  }

  switch (filters.sort) {
    case "followup":
      query = query.order("next_followup_at", { ascending: true, nullsFirst: false });
      break;
    case "price":
      query = query.order("starting_price_inr", { ascending: false, nullsFirst: false });
      break;
    case "business":
      query = query.order("business_name", { ascending: true });
      break;
    case "priority":
      // Fetch a larger window then sort in memory for priority (SQL function not in PostgREST order easily)
      query = query.order("updated_at", { ascending: false });
      break;
    default:
      query = query.order("updated_at", { ascending: false });
  }

  // All-status lists: pull a window, rank Not called first and quote/lost last, then paginate.
  const rankAllStatuses = !filters.callStatus;
  const { data, error, count } = rankAllStatuses
    ? await query.limit(5000)
    : await query.range(from, to);
  if (error) throw new Error(error.message);

  let leads = (data ?? []) as Lead[];
  if (rankAllStatuses) {
    leads = [...leads].sort((a, b) => {
      const ra = salesListStatusRank(a.call_status);
      const rb = salesListStatusRank(b.call_status);
      if (ra !== rb) return ra - rb;
      if (filters.sort === "priority") {
        const ka = prioritySortKey(a.call_status, a.next_followup_at);
        const kb = prioritySortKey(b.call_status, b.next_followup_at);
        if (ka !== kb) return ka - kb;
      }
      if (filters.sort === "followup") {
        const fa = a.next_followup_at ?? "9999-99-99";
        const fb = b.next_followup_at ?? "9999-99-99";
        if (fa !== fb) return fa.localeCompare(fb);
      }
      if (filters.sort === "price") {
        return (b.starting_price_inr ?? -1) - (a.starting_price_inr ?? -1);
      }
      if (filters.sort === "business") {
        return a.business_name.localeCompare(b.business_name);
      }
      return b.updated_at.localeCompare(a.updated_at);
    });
    const total = leads.length;
    return { leads: leads.slice(from, to + 1), total, page, pageSize };
  }

  if (filters.sort === "priority") {
    leads = [...leads].sort((a, b) => {
      const ka = prioritySortKey(a.call_status, a.next_followup_at);
      const kb = prioritySortKey(b.call_status, b.next_followup_at);
      if (ka !== kb) return ka - kb;
      const fa = a.next_followup_at ?? "9999-99-99";
      const fb = b.next_followup_at ?? "9999-99-99";
      if (fa !== fb) return fa.localeCompare(fb);
      return b.updated_at.localeCompare(a.updated_at);
    });
  }

  return { leads, total: count ?? 0, page, pageSize };
}

export async function getLead(workspaceId: string, leadId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("id", leadId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as Lead | null;
}

export async function getLeadActivities(workspaceId: string, leadId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lead_activities")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as LeadActivity[];
}

export async function getDashboardKpis(workspaceId: string): Promise<DashboardKpis> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("workspace_dashboard_kpis", {
    p_workspace_id: workspaceId,
  });
  if (error) throw new Error(error.message);
  const raw = (data ?? {}) as Record<string, unknown>;
  const n = (key: string): number => Number(raw[key] ?? 0) || 0;
  const won = n("won");
  const touched = n("touched_leads");
  const totalActive = n("total_active");
  const target = raw.lead_target === undefined ? 500 : n("lead_target");
  return {
    total_active: totalActive,
    not_called: n("not_called"),
    interested: n("interested"),
    management_call: n("management_call"),
    quote_requested: n("quote_requested"),
    quote_sent: n("quote_sent"),
    follow_up: n("follow_up"),
    no_answer: n("no_answer"),
    won,
    lost: n("lost"),
    do_not_contact: n("do_not_contact"),
    invalid_number: n("invalid_number"),
    followups_due_today: n("followups_due_today"),
    followups_overdue: n("followups_overdue"),
    pending_quotations: n("pending_quotations"),
    today_calls: n("today_calls"),
    quoted_amount: n("quoted_amount"),
    received_payments: n("received_payments"),
    outstanding: n("outstanding"),
    touched_leads: touched,
    lead_target: target,
    daily_call_target: raw.daily_call_target === undefined ? 25 : n("daily_call_target"),
    conversion_rate: touched > 0 ? won / touched : null,
    remaining_lead_target: Math.max(target - totalActive, 0),
  };
}

export async function getPriorityLeads(
  workspaceId: string,
  limit = 50,
  assignedTo?: string,
) {
  const supabase = await createClient();
  let query = supabase
    .from("leads")
    .select(
      "id, business_name, city_state, location, starting_price_inr, public_phone, call_status, assigned_to, source_caller, next_followup_at, last_call_at, updated_at, version, category, opted_out, archived_at, deleted_at, direct_contact_verified, pipeline_family, qualification_status",
    )
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .is("deleted_at", null)
    .in("call_status", ["Not called", "No answer", "Follow-up", "Interested", "Quote requested"])
    .order("updated_at", { ascending: false })
    .limit(800);
  if (assignedTo) query = query.eq("assigned_to", assignedTo);

  const { data, error: queryError } = await query;
  let error = queryError;
  let rows = (data ?? []) as Lead[];
  if (error && /opted_out|direct_contact_verified|pipeline_family|qualification_status/i.test(error.message)) {
    let fallback = supabase
      .from("leads")
      .select(
        "id, business_name, city_state, location, starting_price_inr, public_phone, call_status, assigned_to, source_caller, next_followup_at, last_call_at, updated_at, version, category",
      )
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .is("deleted_at", null)
      .in("call_status", ["Not called", "No answer", "Follow-up", "Interested", "Quote requested"])
      .order("updated_at", { ascending: false })
      .limit(800);
    if (assignedTo) fallback = fallback.eq("assigned_to", assignedTo);
    const retry = await fallback;
    rows = (retry.data ?? []) as Lead[];
    error = retry.error;
  }
  if (error) throw new Error(error.message);

  const leads = rows
    .filter((l) => isQualifiedDailyLead(l))
    .sort((a, b) => {
      const ka = prioritySortKey(a.call_status, a.next_followup_at);
      const kb = prioritySortKey(b.call_status, b.next_followup_at);
      if (ka !== kb) return ka - kb;
      const fa = a.next_followup_at ?? "9999-99-99";
      const fb = b.next_followup_at ?? "9999-99-99";
      if (fa !== fb) return fa.localeCompare(fb);
      return b.updated_at.localeCompare(a.updated_at);
    });

  return leads.slice(0, limit);
}

export async function getFollowUpGroups(
  workspaceId: string,
  assignedTo?: string,
  book: "website" | "maintenance" = "website",
) {
  const supabase = await createClient();
  const today = todayIST();
  let query = supabase
    .from("leads")
    .select(
      "id, business_name, city_state, public_phone, call_status, next_followup_at, assigned_to, source_caller, updated_at, version, category, pipeline_family, qualification_status",
    )
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .is("deleted_at", null)
    .not("call_status", "in", '("Lost","Do not contact","Invalid number","Won")')
    .not("next_followup_at", "is", null)
    .order("next_followup_at", { ascending: true })
    .limit(500);
  if (assignedTo) query = query.eq("assigned_to", assignedTo);
  let { data, error } = await query;
  if (error && /pipeline_family|qualification_status/i.test(error.message)) {
    let fallback = supabase
      .from("leads")
      .select(
        "id, business_name, city_state, public_phone, call_status, next_followup_at, assigned_to, source_caller, updated_at, version, category",
      )
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .is("deleted_at", null)
      .not("call_status", "in", '("Lost","Do not contact","Invalid number","Won")')
      .not("next_followup_at", "is", null)
      .order("next_followup_at", { ascending: true })
      .limit(500);
    if (assignedTo) fallback = fallback.eq("assigned_to", assignedTo);
    const retry = await fallback;
    data = retry.data as typeof data;
    error = retry.error;
  }
  if (error) throw new Error(error.message);

  const leads = ((data ?? []) as Lead[]).filter((l) =>
    book === "maintenance" ? isMaintenanceBookLead(l) : !isMaintenanceBookLead(l),
  );
  return {
    overdue: leads.filter((l) => l.next_followup_at && l.next_followup_at < today),
    today: leads.filter((l) => l.next_followup_at === today),
    upcoming: leads.filter((l) => l.next_followup_at && l.next_followup_at > today),
  };
}

export async function getPipelineBreakdown(workspaceId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .select("call_status")
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .is("deleted_at", null)
    .limit(10000);
  if (error) throw new Error(error.message);

  const counts: Record<string, number> = {};
  for (const row of data ?? []) {
    counts[row.call_status] = (counts[row.call_status] ?? 0) + 1;
  }
  return counts;
}

export async function getLeadsByState(workspaceId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .select("state, city_state")
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .is("deleted_at", null)
    .limit(10000);
  if (error) throw new Error(error.message);

  const counts: Record<string, number> = {};
  for (const row of data ?? []) {
    const key = row.state || row.city_state || "Unknown";
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return Object.entries(counts)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 12);
}

export async function listQuotations(workspaceId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quotations")
    .select("*, leads(id, business_name, city_state, call_status)")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function listPayments(workspaceId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payments")
    .select("*, leads(id, business_name)")
    .eq("workspace_id", workspaceId)
    .order("paid_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []) as Array<Payment & { leads: { id: string; business_name: string } | null }>;
}

export async function listActivities(workspaceId: string, limit = 100) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lead_activities")
    .select("*, leads(id, business_name)")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Cached per request — filters re-render often when opening a lead drawer. */
export const listMembers = cache(async (workspaceId: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspace_members")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at");
  if (error) throw new Error(error.message);
  return (data ?? []) as WorkspaceMember[];
});

export const getSettings = cache(async (workspaceId: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspace_settings")
    .select("*")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as WorkspaceSettings | null;
});

export async function getLeadQuotesAndPayments(workspaceId: string, leadId: string) {
  const supabase = await createClient();
  const [quotes, payments] = await Promise.all([
    supabase
      .from("quotations")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false }),
    supabase
      .from("payments")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("lead_id", leadId)
      .order("paid_at", { ascending: false }),
  ]);
  if (quotes.error) throw new Error(quotes.error.message);
  if (payments.error) throw new Error(payments.error.message);
  return {
    quotations: (quotes.data ?? []) as Quotation[],
    payments: (payments.data ?? []) as Payment[],
  };
}

/** Distinct, non-empty lead categories in the workspace (for filter dropdowns). */
export const listCategories = cache(async (workspaceId: string, book: LeadFilters["book"] = "website"): Promise<string[]> => {
  const supabase = await createClient();
  const primary = await supabase
    .from("leads")
    .select("category, pipeline_family")
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .is("deleted_at", null)
    .not("category", "is", null)
    .limit(5000);
  let rows: Array<{ category: string | null; pipeline_family?: string | null }> = primary.data ?? [];
  if (primary.error && /pipeline_family/i.test(primary.error.message)) {
    const fallback = await supabase
      .from("leads")
      .select("category")
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .is("deleted_at", null)
      .not("category", "is", null)
      .limit(5000);
    if (fallback.error) throw new Error(fallback.error.message);
    rows = fallback.data ?? [];
  } else if (primary.error) {
    throw new Error(primary.error.message);
  }
  const set = new Set<string>();
  for (const row of rows) {
    const c = (row.category as string | null)?.trim();
    if (!c) continue;
    const maintenance = isMaintenanceBookLead({
      category: c,
      pipeline_family: "pipeline_family" in row ? (row.pipeline_family as string | null) : null,
    });
    if (book === "maintenance" && !maintenance) continue;
    if ((book ?? "website") === "website" && maintenance) continue;
    set.add(c);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
});

/** Distinct state values for the leads filter. */
export const listStates = cache(async (workspaceId: string): Promise<string[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .select("state")
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .is("deleted_at", null)
    .not("state", "is", null)
    .limit(5000);
  if (error) throw new Error(error.message);
  const set = new Set<string>();
  for (const row of data ?? []) {
    const s = (row.state as string | null)?.trim();
    if (s) set.add(s);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
});

async function findDuplicateLeadIds(
  workspaceId: string,
  mode: "shared_phone" | "same_name_city",
  archived: boolean,
): Promise<string[]> {
  const supabase = await createClient();
  let query = supabase
    .from("leads")
    .select("id, normalized_phone, normalized_business_name, normalized_city_state")
    .eq("workspace_id", workspaceId)
    .limit(10000);
  query = archived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  query = query.is("deleted_at", null);

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const buckets = new Map<string, string[]>();
  for (const row of data ?? []) {
    const key =
      mode === "shared_phone"
        ? (row.normalized_phone ?? "").trim()
        : `${row.normalized_business_name ?? ""}|${row.normalized_city_state ?? ""}`;
    if (!key || key === "|") continue;
    const list = buckets.get(key) ?? [];
    list.push(row.id);
    buckets.set(key, list);
  }

  return [...buckets.values()].filter((ids) => ids.length > 1).flat();
}

export interface LeadOption {
  id: string;
  business_name: string;
  city_state: string | null;
  call_status: string;
}

/**
 * Active leads for pickers (quote / payment dialogs). Pass `assignedTo` to limit to leads a SALES
 * member may edit; admins pass nothing.
 */
export async function listLeadOptions(
  workspaceId: string,
  opts: { assignedTo?: string } = {},
): Promise<LeadOption[]> {
  const supabase = await createClient();
  let query = supabase
    .from("leads")
    .select("id, business_name, city_state, call_status")
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .is("deleted_at", null)
    .order("business_name", { ascending: true })
    .limit(2000);
  if (opts.assignedTo) query = query.eq("assigned_to", opts.assignedTo);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as LeadOption[];
}

export async function getQuotation(workspaceId: string, quotationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quotations")
    .select("*, leads(id, business_name, city_state, location, public_phone)")
    .eq("workspace_id", workspaceId)
    .eq("id", quotationId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as
    | (Quotation & {
        leads: {
          id: string;
          business_name: string;
          city_state: string | null;
          location: string | null;
          public_phone: string | null;
        } | null;
      })
    | null;
}

export async function listImportBatches(workspaceId: string, limit = 20) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("import_batches")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as ImportBatch[];
}

export async function getImportResults(batchId: string, status?: ImportResult["status"]) {
  const supabase = await createClient();
  let query = supabase
    .from("import_results")
    .select("*")
    .eq("batch_id", batchId)
    .order("row_number", { ascending: true })
    .limit(10000);
  if (status) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as ImportResult[];
}

export interface TeamMemberPerformance {
  userId: string;
  displayName: string;
  role: UserRole;
  assignedActive: number;
  leadsCreatedToday: number;
  leadsCreatedTotal: number;
  callsToday: number;
  statusUpdatesToday: number;
  allUpdatesToday: number;
  wonAssigned: number;
  interestedAssigned: number;
}

export interface TeamPerformanceSnapshot {
  day: string;
  dailyCallTarget: number;
  members: TeamMemberPerformance[];
  totals: {
    callsToday: number;
    leadsCreatedToday: number;
    statusUpdatesToday: number;
    assignedActive: number;
  };
}

/** Admin-only team scorecard for a given IST calendar day (default: today). */
export async function getTeamPerformance(
  workspaceId: string,
  day: string = todayIST(),
): Promise<TeamPerformanceSnapshot> {
  const supabase = await createClient();
  const { start, end } = istDayRange(day);

  const [members, settings, assignedRows, createdTodayRows, createdAllRows, activityRows, wonRows, interestedRows] =
    await Promise.all([
      listMembers(workspaceId),
      getSettings(workspaceId),
      supabase
        .from("leads")
        .select("assigned_to")
        .eq("workspace_id", workspaceId)
        .is("archived_at", null)
        .is("deleted_at", null)
        .not("assigned_to", "is", null)
        .limit(10000),
      supabase
        .from("leads")
        .select("created_by")
        .eq("workspace_id", workspaceId)
        .is("deleted_at", null)
        .gte("created_at", start)
        .lt("created_at", end)
        .limit(10000),
      supabase
        .from("leads")
        .select("created_by")
        .eq("workspace_id", workspaceId)
        .is("deleted_at", null)
        .not("created_by", "is", null)
        .limit(10000),
      supabase
        .from("lead_activities")
        .select("actor_user_id, action_type")
        .eq("workspace_id", workspaceId)
        .gte("created_at", start)
        .lt("created_at", end)
        .limit(10000),
      supabase
        .from("leads")
        .select("assigned_to")
        .eq("workspace_id", workspaceId)
        .is("archived_at", null)
        .is("deleted_at", null)
        .eq("call_status", "Won")
        .not("assigned_to", "is", null)
        .limit(10000),
      supabase
        .from("leads")
        .select("assigned_to")
        .eq("workspace_id", workspaceId)
        .is("archived_at", null)
        .is("deleted_at", null)
        .eq("call_status", "Interested")
        .not("assigned_to", "is", null)
        .limit(10000),
    ]);

  if (assignedRows.error) throw new Error(assignedRows.error.message);
  if (createdTodayRows.error) throw new Error(createdTodayRows.error.message);
  if (createdAllRows.error) throw new Error(createdAllRows.error.message);
  if (activityRows.error) throw new Error(activityRows.error.message);
  if (wonRows.error) throw new Error(wonRows.error.message);
  if (interestedRows.error) throw new Error(interestedRows.error.message);

  const countBy = (rows: Array<{ [k: string]: string | null }>, key: string) => {
    const map = new Map<string, number>();
    for (const row of rows) {
      const id = row[key];
      if (!id) continue;
      map.set(id, (map.get(id) ?? 0) + 1);
    }
    return map;
  };

  const assigned = countBy((assignedRows.data ?? []) as Array<{ assigned_to: string | null }>, "assigned_to");
  const createdToday = countBy((createdTodayRows.data ?? []) as Array<{ created_by: string | null }>, "created_by");
  const createdAll = countBy((createdAllRows.data ?? []) as Array<{ created_by: string | null }>, "created_by");
  const won = countBy((wonRows.data ?? []) as Array<{ assigned_to: string | null }>, "assigned_to");
  const interested = countBy((interestedRows.data ?? []) as Array<{ assigned_to: string | null }>, "assigned_to");

  const calls = new Map<string, number>();
  const statusUpdates = new Map<string, number>();
  const allUpdates = new Map<string, number>();
  for (const row of activityRows.data ?? []) {
    const id = row.actor_user_id as string;
    allUpdates.set(id, (allUpdates.get(id) ?? 0) + 1);
    if (row.action_type === "call_logged") calls.set(id, (calls.get(id) ?? 0) + 1);
    if (
      row.action_type === "status_updated" ||
      row.action_type === "lead_updated" ||
      row.action_type === "followup_updated"
    ) {
      statusUpdates.set(id, (statusUpdates.get(id) ?? 0) + 1);
    }
  }

  const memberStats: TeamMemberPerformance[] = members.map((m) => ({
    userId: m.user_id,
    displayName: m.display_name,
    role: m.role,
    assignedActive: assigned.get(m.user_id) ?? 0,
    leadsCreatedToday: createdToday.get(m.user_id) ?? 0,
    leadsCreatedTotal: createdAll.get(m.user_id) ?? 0,
    callsToday: calls.get(m.user_id) ?? 0,
    statusUpdatesToday: statusUpdates.get(m.user_id) ?? 0,
    allUpdatesToday: allUpdates.get(m.user_id) ?? 0,
    wonAssigned: won.get(m.user_id) ?? 0,
    interestedAssigned: interested.get(m.user_id) ?? 0,
  }));

  memberStats.sort((a, b) => b.callsToday - a.callsToday || a.displayName.localeCompare(b.displayName));

  return {
    day,
    dailyCallTarget: settings?.daily_call_target ?? 25,
    members: memberStats,
    totals: {
      callsToday: memberStats.reduce((s, m) => s + m.callsToday, 0),
      leadsCreatedToday: memberStats.reduce((s, m) => s + m.leadsCreatedToday, 0),
      statusUpdatesToday: memberStats.reduce((s, m) => s + m.statusUpdatesToday, 0),
      assignedActive: memberStats.reduce((s, m) => s + m.assignedActive, 0),
    },
  };
}

export type DeletedLeadRow = Pick<
  Lead,
  | "id"
  | "business_name"
  | "city_state"
  | "public_phone"
  | "call_status"
  | "category"
  | "starting_price_inr"
  | "deleted_at"
  | "deleted_by"
  | "source_caller"
  | "updated_at"
>;

/** Admin trash list. Runs retention purge first so expired rows disappear automatically. */
export async function listDeletedLeads(workspaceId: string, limit = 200) {
  const supabase = await createClient();
  await supabase.rpc("purge_soft_deleted_leads", { p_retention_days: DELETED_LEAD_RETENTION_DAYS });

  const { data, error } = await supabase
    .from("leads")
    .select(
      "id, business_name, city_state, public_phone, call_status, category, starting_price_inr, deleted_at, deleted_by, source_caller, updated_at",
    )
    .eq("workspace_id", workspaceId)
    .not("deleted_at", "is", null)
    .order("deleted_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as DeletedLeadRow[];
}

export interface NicheStat {
  niche: string;
  total: number;
  interested: number;
  won: number;
  lost: number;
  untouched: number;
  with_pitch: number;
  with_script: number;
  avg_price: number | null;
}

export interface NicheAnalytics {
  niches: NicheStat[];
  totals: {
    active: number;
    with_pitch: number;
    with_script: number;
    missing_pitch: number;
    missing_script: number;
    missing_category: number;
  };
}

/** Admin niche + pitch coverage snapshot for coaching guidance. */
export async function getNicheAnalytics(workspaceId: string): Promise<NicheAnalytics> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("workspace_niche_analytics", {
    p_workspace_id: workspaceId,
  });
  if (error) throw new Error(error.message);
  const raw = (data ?? {}) as {
    niches?: Array<Record<string, unknown>>;
    totals?: Record<string, unknown>;
  };
  const n = (v: unknown) => Number(v ?? 0) || 0;
  return {
    niches: (raw.niches ?? []).map((row) => ({
      niche: String(row.niche ?? "(Uncategorized)"),
      total: n(row.total),
      interested: n(row.interested),
      won: n(row.won),
      lost: n(row.lost),
      untouched: n(row.untouched),
      with_pitch: n(row.with_pitch),
      with_script: n(row.with_script),
      avg_price: row.avg_price == null ? null : n(row.avg_price),
    })),
    totals: {
      active: n(raw.totals?.active),
      with_pitch: n(raw.totals?.with_pitch),
      with_script: n(raw.totals?.with_script),
      missing_pitch: n(raw.totals?.missing_pitch),
      missing_script: n(raw.totals?.missing_script),
      missing_category: n(raw.totals?.missing_category),
    },
  };
}
