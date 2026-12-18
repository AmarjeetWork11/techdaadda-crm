import { Badge } from "@/components/ui/badge";
import { tierLabel, type PriorityTier } from "@/lib/leads/scoring";
import {
  CALL_STATUS_TONE,
  PRIORITY_TONE,
  derivePriority,
  isCallStatus,
  type LeadPriority,
} from "@/lib/leads/status";

export function CallStatusBadge({ status }: { status: string }) {
  const tone = isCallStatus(status) ? CALL_STATUS_TONE[status] : "slate";
  return <Badge variant={tone}>{status}</Badge>;
}

export function PriorityBadge({
  status,
  followup,
  priority,
}: {
  status?: string | null;
  followup?: string | null;
  priority?: LeadPriority;
}) {
  const p = priority ?? derivePriority(status, followup);
  return <Badge variant={PRIORITY_TONE[p]}>{p}</Badge>;
}

/** P1–P4 score band (rule-based lead scoring). */
export function ScoreTierBadge({
  tier,
  score,
}: {
  tier?: PriorityTier | string | null;
  score?: number | null;
}) {
  if (!tier) return null;
  const variant =
    tier === "P1" ? "red" : tier === "P2" ? "amber" : tier === "P3" ? "blue" : "slate";
  const label = tierLabel(tier as PriorityTier);
  return (
    <Badge variant={variant}>
      {tier} {label}
      {score != null ? ` · ${score}` : ""}
    </Badge>
  );
}
