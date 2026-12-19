import { PAGE_SIZES, DEFAULT_PAGE_SIZE } from "@/lib/leads/constants";
import { CALL_STATUSES, WEBSITE_STATUSES } from "@/lib/leads/status";
import type { LeadFilters } from "@/lib/leads/queries";

export type RawSearchParams = Record<string, string | string[] | undefined>;

export const LEAD_SORTS = ["updated", "priority", "followup", "price", "business"] as const;
export const LEAD_DUE_FILTERS = ["overdue", "today", "upcoming", "none"] as const;
export const LEAD_DUPLICATE_FILTERS = ["shared_phone", "same_name_city"] as const;

export const SORT_LABELS: Record<(typeof LEAD_SORTS)[number], string> = {
  updated: "Recently updated",
  priority: "Priority",
  followup: "Next follow-up",
  price: "Starting price",
  business: "Business name",
};

export const DUE_LABELS: Record<(typeof LEAD_DUE_FILTERS)[number], string> = {
  overdue: "Overdue",
  today: "Due today",
  upcoming: "Upcoming",
  none: "No follow-up date",
};

export const DUPLICATE_LABELS: Record<(typeof LEAD_DUPLICATE_FILTERS)[number], string> = {
  shared_phone: "Shared phone",
  same_name_city: "Same name + city",
};

/** Serialisable view of the active URL state (also used to rebuild hrefs on the client). */
export interface LeadUrlState {
  q: string;
  status: string;
  website: string;
  assignee: string;
  category: string;
  state: string;
  city: string;
  minPrice: string;
  maxPrice: string;
  duplicates: string;
  due: string;
  sort: string;
  page: number;
  pageSize: number;
  archived: boolean;
  book: "website" | "maintenance" | "all";
}

export const LEAD_BOOKS = ["website", "maintenance", "all"] as const;

function first(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

/** Strip characters that would break PostgREST `.or()` filter syntax. */
export function sanitizeSearch(q: string): string {
  return q.replace(/[,()*%\\"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}

function oneOf<T extends string>(value: string, allowed: readonly T[]): T | "" {
  return (allowed as readonly string[]).includes(value) ? (value as T) : "";
}

function parsePrice(raw: string): string {
  if (!raw) return "";
  const n = Number(raw.replace(/,/g, ""));
  return Number.isFinite(n) && n >= 0 ? String(Math.floor(n)) : "";
}

export function parseLeadSearchParams(raw: RawSearchParams): LeadUrlState & { leadId: string } {
  const pageNum = Number.parseInt(first(raw.page), 10);
  const sizeNum = Number.parseInt(first(raw.pageSize), 10);
  const assignee = first(raw.assignee);
  const uuidLike = /^[0-9a-f-]{36}$/i.test(assignee);
  return {
    q: sanitizeSearch(first(raw.q)),
    status: oneOf(first(raw.status), [...CALL_STATUSES, "all"] as const),
    website: oneOf(first(raw.website), WEBSITE_STATUSES),
    assignee: assignee === "unassigned" || uuidLike ? assignee : "",
    category: first(raw.category).slice(0, 120),
    state: first(raw.state).slice(0, 80),
    city: first(raw.city).slice(0, 80),
    minPrice: parsePrice(first(raw.minPrice)),
    maxPrice: parsePrice(first(raw.maxPrice)),
    duplicates: oneOf(first(raw.duplicates), LEAD_DUPLICATE_FILTERS),
    due: oneOf(first(raw.due), LEAD_DUE_FILTERS),
    sort: oneOf(first(raw.sort), LEAD_SORTS),
    page: Number.isInteger(pageNum) && pageNum > 0 ? pageNum : 1,
    pageSize: (PAGE_SIZES as readonly number[]).includes(sizeNum) ? sizeNum : DEFAULT_PAGE_SIZE,
    archived: first(raw.archived) === "1",
    book: (oneOf(first(raw.book), LEAD_BOOKS) || "website") as LeadUrlState["book"],
    leadId: /^[0-9a-f-]{36}$/i.test(first(raw.lead)) ? first(raw.lead) : "",
  };
}

export function toLeadFilters(s: LeadUrlState): LeadFilters {
  return {
    q: s.q || undefined,
    callStatus: s.status && s.status !== "all" ? s.status : undefined,
    websiteStatus: s.website || undefined,
    assignee: s.assignee || undefined,
    category: s.category || undefined,
    state: s.state || undefined,
    city: s.city || undefined,
    minPrice: s.minPrice ? Number(s.minPrice) : undefined,
    maxPrice: s.maxPrice ? Number(s.maxPrice) : undefined,
    duplicates: (s.duplicates || undefined) as LeadFilters["duplicates"],
    due: (s.due || undefined) as LeadFilters["due"],
    sort: (s.sort || "updated") as LeadFilters["sort"],
    page: s.page,
    pageSize: s.pageSize,
    archived: s.archived,
    book: s.book,
  };
}

export function countActiveFilters(state: LeadUrlState, defaultStatus = ""): number {
  let n = 0;
  if (state.q) n += 1;
  if (state.status && state.status !== defaultStatus) n += 1;
  if (state.website) n += 1;
  if (state.assignee) n += 1;
  if (state.category) n += 1;
  if (state.state) n += 1;
  if (state.city) n += 1;
  if (state.minPrice) n += 1;
  if (state.maxPrice) n += 1;
  if (state.duplicates) n += 1;
  if (state.due) n += 1;
  if (state.archived) n += 1;
  return n;
}

export function leadsBookPath(book: LeadUrlState["book"] | undefined): string {
  return book === "maintenance" ? "/maintenance-leads" : "/leads";
}

/** Build `/leads?...` or `/maintenance-leads?...` from state, omitting defaults. `lead` keeps the detail drawer open. */
export function buildLeadsHref(
  state: Partial<LeadUrlState>,
  overrides: Partial<LeadUrlState> = {},
  leadId?: string,
): string {
  const s = { ...state, ...overrides };
  const p = new URLSearchParams();
  if (s.q) p.set("q", s.q);
  if (s.status) p.set("status", s.status);
  if (s.website) p.set("website", s.website);
  if (s.assignee) p.set("assignee", s.assignee);
  if (s.category) p.set("category", s.category);
  if (s.state) p.set("state", s.state);
  if (s.city) p.set("city", s.city);
  if (s.minPrice) p.set("minPrice", s.minPrice);
  if (s.maxPrice) p.set("maxPrice", s.maxPrice);
  if (s.duplicates) p.set("duplicates", s.duplicates);
  if (s.due) p.set("due", s.due);
  if (s.sort && s.sort !== "updated") p.set("sort", s.sort);
  if (s.archived) p.set("archived", "1");
  if (s.book === "all") p.set("book", "all");
  if (s.pageSize && s.pageSize !== DEFAULT_PAGE_SIZE) p.set("pageSize", String(s.pageSize));
  if (s.page && s.page > 1) p.set("page", String(s.page));
  if (leadId) p.set("lead", leadId);
  const qs = p.toString();
  const path = leadsBookPath(s.book);
  return qs ? `${path}?${qs}` : path;
}
