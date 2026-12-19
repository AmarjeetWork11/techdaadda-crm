import { todayIST } from "@/lib/utils/dates";

/** Must match the CHECK constraint on `leads.call_status`. */
export const CALL_STATUSES = [
  "Not called",
  "No answer",
  "Interested",
  "Management call",
  "Quote requested",
  "Quote sent",
  "Follow-up",
  "Won",
  "Lost",
  "Do not contact",
  "Invalid number",
] as const;
export type CallStatus = (typeof CALL_STATUSES)[number];

/** Must match the CHECK constraint on `leads.website_status`. */
export const WEBSITE_STATUSES = [
  "Unverified",
  "No website confirmed",
  "Website exists",
  "Needs upgrade",
] as const;
export type WebsiteStatus = (typeof WEBSITE_STATUSES)[number];

export type LeadPriority =
  | "Hot"
  | "Active"
  | "Overdue"
  | "Due today"
  | "Scheduled"
  | "Retry"
  | "Qualify"
  | "Onboard"
  | "Closed"
  | "Other";

/** Statuses that are in an active pipeline conversation and depend on a follow-up date. */
const PIPELINE_STATUSES: readonly string[] = [
  "Management call",
  "Quote requested",
  "Quote sent",
  "Follow-up",
];

/** Statuses that are finished and should not appear in follow-up work lists. */
export const CLOSED_STATUSES: readonly CallStatus[] = [
  "Won",
  "Lost",
  "Do not contact",
  "Invalid number",
];

export function isCallStatus(value: unknown): value is CallStatus {
  return typeof value === "string" && (CALL_STATUSES as readonly string[]).includes(value);
}

export function isWebsiteStatus(value: unknown): value is WebsiteStatus {
  return typeof value === "string" && (WEBSITE_STATUSES as readonly string[]).includes(value);
}

type FollowupDate = string | null | undefined;

/** Mirrors `public.derive_priority`. `today` is a `YYYY-MM-DD` IST date (injectable for tests). */
export function derivePriority(
  status: string | null | undefined,
  followup: FollowupDate,
  today: string = todayIST(),
): LeadPriority {
  if (status === "Interested") return "Hot";
  if (status && PIPELINE_STATUSES.includes(status)) {
    if (!followup) return "Active";
    if (followup < today) return "Overdue";
    if (followup === today) return "Due today";
    return "Scheduled";
  }
  if (status === "No answer") return "Retry";
  if (status === "Not called") return "Qualify";
  if (status === "Won") return "Onboard";
  if (status === "Lost" || status === "Do not contact" || status === "Invalid number") {
    return "Closed";
  }
  return "Other";
}

/** Mirrors `public.derive_next_action`. */
export function deriveNextAction(
  status: string | null | undefined,
  followup: FollowupDate,
): string {
  switch (status) {
    case "Interested":
      return "Confirm scope and send quote";
    case "Management call":
    case "Quote requested":
      return "Speak to decision-maker / prepare quote";
    case "Quote sent":
      return followup ? "Follow up on assigned date" : "Follow up on quote";
    case "Follow-up":
      return followup ? "Follow up on assigned date" : "Schedule follow-up";
    case "No answer":
      return "Retry at suitable time";
    case "Not called":
      return "Qualify and call";
    case "Won":
      return "Confirm payment and onboard";
    case "Invalid number":
      return "Verify contact details";
    case "Lost":
    case "Do not contact":
      return "No outreach";
    default:
      return "Review";
  }
}

/**
 * Sales "All" list order: uncalled work first, quote/lost last.
 * Lower number = earlier in the list.
 */
export function salesListStatusRank(status: string | null | undefined): number {
  switch (status) {
    case "Not called":
      return 0;
    case "No answer":
      return 1;
    case "Follow-up":
      return 2;
    case "Interested":
      return 3;
    case "Management call":
      return 4;
    case "Won":
      return 5;
    case "Do not contact":
      return 6;
    case "Invalid number":
      return 7;
    case "Quote requested":
      return 8;
    case "Quote sent":
      return 9;
    case "Lost":
      return 10;
    default:
      return 11;
  }
}

/** Mirrors `public.priority_sort_key` (lower = work it first). */
export function prioritySortKey(
  status: string | null | undefined,
  followup: FollowupDate,
  today: string = todayIST(),
): number {
  if (status === "Interested") return 1;
  if (status && PIPELINE_STATUSES.includes(status)) {
    return followup && followup <= today ? 2 : 3;
  }
  if (status === "No answer") return 4;
  if (status === "Not called") return 5;
  if (status === "Won") return 6;
  return 9;
}

/**
 * Mirrors `public.normalize_call_status`: tolerant matching of spreadsheet values,
 * including known typos ("intrested", "mangement"). Returns null when unrecognised.
 */
export function normalizeCallStatus(input: string | null | undefined): CallStatus | null {
  const s = (input ?? "").trim().toLowerCase().replace(/\s+/g, " ");

  if (s === "" || s === "not called" || s === "notcalled") return "Not called";
  if (s === "no answer" || s === "noanswer" || s === "na") return "No answer";
  if (s.startsWith("intrested") || s.startsWith("interested")) return "Interested";
  if (s.startsWith("mangement") || s.startsWith("management")) return "Management call";
  if (s.startsWith("quote requested") || s === "quote request") return "Quote requested";
  if (s.startsWith("quote sent")) return "Quote sent";
  if (/^follow.*up/.test(s) || s === "followup") return "Follow-up";
  if (s === "won" || s === "closed won") return "Won";
  if (s === "lost" || s === "closed lost") return "Lost";
  if (s.startsWith("do not contact") || s === "dnc") return "Do not contact";
  if (s.startsWith("invalid")) return "Invalid number";
  return null;
}

/** Mirrors `public.normalize_website_status` (unknown values become "Unverified"). */
export function normalizeWebsiteStatus(input: string | null | undefined): WebsiteStatus {
  const s = (input ?? "").trim().toLowerCase();
  if (s === "" || s === "unverified" || s === "unknown") return "Unverified";
  if (s.startsWith("no website")) return "No website confirmed";
  if (s.startsWith("website exist") || s === "has website") return "Website exists";
  if (s.startsWith("needs upgrade") || s.startsWith("upgrade")) return "Needs upgrade";
  return "Unverified";
}

export type BadgeTone = "navy" | "teal" | "amber" | "red" | "green" | "slate" | "blue";

export const PRIORITY_TONE: Record<LeadPriority, BadgeTone> = {
  Hot: "red",
  Active: "blue",
  Overdue: "red",
  "Due today": "amber",
  Scheduled: "teal",
  Retry: "amber",
  Qualify: "slate",
  Onboard: "green",
  Closed: "slate",
  Other: "slate",
};

export const CALL_STATUS_TONE: Record<CallStatus, BadgeTone> = {
  "Not called": "slate",
  "No answer": "amber",
  Interested: "red",
  "Management call": "blue",
  "Quote requested": "blue",
  "Quote sent": "teal",
  "Follow-up": "navy",
  Won: "green",
  Lost: "slate",
  "Do not contact": "slate",
  "Invalid number": "slate",
};
