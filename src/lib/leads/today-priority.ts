import { isMaintenanceBookLead } from "@/lib/leads/pipelines";
import { CLOSED_STATUSES, type CallStatus } from "@/lib/leads/status";
import { todayIST } from "@/lib/utils/dates";

export interface TodayPriorityLead {
  call_status?: string | null;
  next_followup_at?: string | null;
  last_call_at?: string | null;
  opted_out?: boolean | null;
  archived_at?: string | null;
  deleted_at?: string | null;
  direct_contact_verified?: boolean | null;
  assigned_to?: string | null;
  pipeline_family?: string | null;
  category?: string | null;
  qualification_status?: string | null;
}

function istDateFromTimestamp(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value.slice(0, 10);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/**
 * Qualified daily work: due follow-ups, interested, quote requests, retries, uncalled.
 * Closed-lost, opted-out, archived and already-called-today drop off.
 */
export function stillNeedsTodayCall(
  lead: TodayPriorityLead,
  today: string = todayIST(),
): boolean {
  if (lead.opted_out) return false;
  if (lead.archived_at || lead.deleted_at) return false;
  const status = (lead.call_status ?? "") as CallStatus | "";
  if (!status) return false;
  if (CLOSED_STATUSES.includes(status as CallStatus)) return false;
  if (status === "Quote sent" || status === "Management call") {
    const fu = lead.next_followup_at;
    if (!fu || fu > today) return false;
  }

  const calledOn = istDateFromTimestamp(lead.last_call_at);
  if (calledOn === today) return false;

  if (status === "Not called" || status === "No answer") return true;
  if (status === "Follow-up" || status === "Interested" || status === "Quote requested") {
    const fu = lead.next_followup_at;
    if (!fu) return true;
    return fu <= today;
  }
  if (status === "Quote sent" || status === "Management call") return true;
  return false;
}

/** Maintenance / automation work needs a verified decision-maker before the qualified daily list. */
export function requiresVerifiedDecisionMaker(lead: TodayPriorityLead): boolean {
  return isMaintenanceBookLead(lead);
}

export function needsResearchQueue(lead: TodayPriorityLead): boolean {
  if (!stillNeedsTodayCall(lead)) return false;
  if (!requiresVerifiedDecisionMaker(lead)) return false;
  return lead.direct_contact_verified !== true;
}

export function isQualifiedDailyLead(lead: TodayPriorityLead): boolean {
  // Classic Today's Work stays on the website book. Maintenance leads are handled separately.
  return stillNeedsTodayCall(lead) && !isMaintenanceBookLead(lead);
}

/** Maintenance daily queue: verified decision-maker only, same call-status rules as website work. */
export function isQualifiedMaintenanceDailyLead(lead: TodayPriorityLead): boolean {
  return (
    stillNeedsTodayCall(lead) &&
    isMaintenanceBookLead(lead) &&
    lead.direct_contact_verified === true
  );
}

export function isQualifiedLeadForBook(
  lead: TodayPriorityLead,
  book: "website" | "maintenance",
): boolean {
  return book === "maintenance" ? isQualifiedMaintenanceDailyLead(lead) : isQualifiedDailyLead(lead);
}

export function isHandledLeadStatus(status: string | null | undefined): boolean {
  if (!status) return false;
  return CLOSED_STATUSES.includes(status as CallStatus);
}
