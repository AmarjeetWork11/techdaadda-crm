import type { LeadActivity } from "@/types/database";

const ACTION_LABELS: Record<string, string> = {
  lead_created: "Lead created",
  lead_updated: "Lead updated",
  status_updated: "Status changed",
  assignment_changed: "Assignment changed",
  followup_updated: "Follow-up changed",
  lead_archived: "Archived",
  lead_restored: "Restored",
  lead_deleted: "Moved to trash",
  lead_restored_from_trash: "Restored from trash",
  lead_purged: "Permanently deleted",
  lead_skipped: "Lead skipped",
  score_overridden: "Score overridden",
  daily_queue_generated: "Daily queue generated",
  report_submitted: "Daily report submitted",
  member_added: "Team member added",
  member_updated: "Team member updated",
  member_removed: "Team member removed",
  password_reset_by_admin: "Password reset by admin",
  call_logged: "Call logged",
  quotation_created: "Quote created",
  quotation_status: "Quote status",
  payment_recorded: "Payment recorded",
  payment_voided: "Payment voided",
};

export function humanizeAction(action: string): string {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  const text = action.replace(/_/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Activity";
}

function fmt(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

const SKIP_KEYS = new Set(["version", "updated_at", "updated_by", "id", "workspace_id"]);

/** Plain-text summary of an activity row built only from the recorded values. */
export function describeActivity(a: Pick<LeadActivity, "old_values" | "new_values" | "note">): string {
  const parts: string[] = [];
  const oldV = a.old_values ?? {};
  const newV = a.new_values ?? {};
  const keys = Array.from(new Set([...Object.keys(oldV), ...Object.keys(newV)])).filter((k) => !SKIP_KEYS.has(k));
  for (const key of keys.slice(0, 6)) {
    const label = key.replace(/_/g, " ");
    if (key in oldV && key in newV) {
      if (fmt(oldV[key]) !== fmt(newV[key])) parts.push(`${label}: ${fmt(oldV[key])} → ${fmt(newV[key])}`);
    } else if (key in newV) {
      parts.push(`${label}: ${fmt(newV[key])}`);
    } else {
      parts.push(`${label} was ${fmt(oldV[key])}`);
    }
  }
  if (keys.length > 6) parts.push(`+${keys.length - 6} more`);
  if (a.note) parts.push(`Note: ${a.note}`);
  return parts.join(" · ");
}
