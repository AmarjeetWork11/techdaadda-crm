import type { CallStatus } from "@/lib/leads/status";

/** Mandatory post-call outcomes (stored on call_attempts; mapped to pipeline status). */
export const CALL_OUTCOMES = [
  "Connected — Interested",
  "Connected — Not interested",
  "No answer",
  "Busy",
  "Wrong number",
  "Callback requested",
  "Demo scheduled",
  "Quotation requested",
  "Already has software or website",
  "Do not contact",
  "Other",
] as const;

export type CallOutcome = (typeof CALL_OUTCOMES)[number];

export const SKIP_REASONS = [
  "Business unavailable",
  "Invalid contact",
  "Incorrect business category",
  "Low commercial suitability",
  "Already contacted",
  "Research clarification required",
  "Other",
] as const;

export type SkipReason = (typeof SKIP_REASONS)[number];

export const FOLLOWUP_METHODS = ["call", "whatsapp", "email", "meeting", "other"] as const;
export type FollowupMethod = (typeof FOLLOWUP_METHODS)[number];

/** Map attempt outcome → existing pipeline call_status (never invent new CHECK values). */
export function mapOutcomeToCallStatus(outcome: CallOutcome): CallStatus {
  switch (outcome) {
    case "Connected — Interested":
      return "Interested";
    case "Connected — Not interested":
      return "Lost";
    case "No answer":
    case "Busy":
      return "No answer";
    case "Wrong number":
      return "Invalid number";
    case "Callback requested":
      return "Follow-up";
    case "Demo scheduled":
      return "Management call";
    case "Quotation requested":
      return "Quote requested";
    case "Already has software or website":
      return "Lost";
    case "Do not contact":
      return "Do not contact";
    case "Other":
      return "Follow-up";
  }
}

export function isConnectedOutcome(outcome: CallOutcome): boolean {
  return (
    outcome === "Connected — Interested" ||
    outcome === "Connected — Not interested" ||
    outcome === "Demo scheduled" ||
    outcome === "Quotation requested" ||
    outcome === "Callback requested" ||
    outcome === "Already has software or website"
  );
}

export function outcomeNeedsFollowup(outcome: CallOutcome): boolean {
  return (
    outcome === "Callback requested" ||
    outcome === "Demo scheduled" ||
    outcome === "Quotation requested" ||
    outcome === "Connected — Interested" ||
    outcome === "Busy" ||
    outcome === "No answer"
  );
}

/** Default follow-up date/time when sales leaves them blank on callback-style outcomes. */
export function suggestFollowupDefaults(
  outcome: CallOutcome,
  today: string,
): { date: string; time: string; method: FollowupMethod } | null {
  if (!outcomeNeedsFollowup(outcome)) return null;
  const addDays = (base: string, n: number) => {
    const [y, m, d] = base.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return dt.toISOString().slice(0, 10);
  };
  switch (outcome) {
    case "Callback requested":
      return { date: addDays(today, 1), time: "11:00", method: "call" };
    case "Demo scheduled":
      return { date: addDays(today, 2), time: "15:00", method: "meeting" };
    case "Quotation requested":
      return { date: addDays(today, 1), time: "12:00", method: "whatsapp" };
    case "Connected — Interested":
      return { date: addDays(today, 1), time: "11:30", method: "call" };
    case "Busy":
    case "No answer":
      return { date: addDays(today, 1), time: "10:30", method: "call" };
    default:
      return null;
  }
}
