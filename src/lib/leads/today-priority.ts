import { CLOSED_STATUSES, type CallStatus } from "@/lib/leads/status";
import { todayIST } from "@/lib/utils/dates";

/** Statuses that mean the lead was already worked — not today's calling priority. */
export const HANDLED_CALL_STATUSES: readonly CallStatus[] = [
  "Interested",
  "Management call",
  "Quote requested",
  "Quote sent",
  "Won",
  "Lost",
  "Do not contact",
  "Invalid number",
];

export interface TodayPriorityLead {
  call_status?: string | null;
  next_followup_at?: string | null;
  last_call_at?: string | null;
}

function istDateFromTimestamp(value: string | null | undefined): string | null {
  if (!value) return null;
  // timestamptz or date-only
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
 * Today's calling / priority list is status-based.
 * Once a lead is handled (status updated, quote sent, called today) it must drop off.
 */
export function stillNeedsTodayCall(
  lead: TodayPriorityLead,
  today: string = todayIST(),
): boolean {
  const status = (lead.call_status ?? "") as CallStatus | "";
  if (!status) return false;
  if (CLOSED_STATUSES.includes(status as CallStatus)) return false;
  if (HANDLED_CALL_STATUSES.includes(status as CallStatus)) return false;

  const calledOn = istDateFromTimestamp(lead.last_call_at);
  if (calledOn === today) return false;

  if (status === "Not called" || status === "No answer") return true;

  if (status === "Follow-up") {
    const fu = lead.next_followup_at;
    if (!fu) return true;
    return fu <= today;
  }

  return false;
}

export function isHandledLeadStatus(status: string | null | undefined): boolean {
  if (!status) return false;
  return (
    CLOSED_STATUSES.includes(status as CallStatus) ||
    HANDLED_CALL_STATUSES.includes(status as CallStatus)
  );
}
