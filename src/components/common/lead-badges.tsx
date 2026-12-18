import { Badge } from "@/components/ui/badge";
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
