import { calculateLeadScore, isQueueEligible, queueBucketRank, type ScoreableLead } from "@/lib/leads/scoring";
import { todayIST } from "@/lib/utils/dates";

export interface QueueCandidate extends ScoreableLead {
  id: string;
  assigned_to?: string | null;
}

export interface RankedQueueItem {
  leadId: string;
  position: number;
  priorityTier: string;
  scoreSnapshot: number;
  reasonBucket: string;
  reasons: string[];
}

const BUCKET_LABEL: Record<number, string> = {
  1: "Overdue follow-up",
  2: "Follow-up due today",
  3: "Interested / quote request / follow-up",
  4: "High-priority not contacted",
  5: "Retry — no answer",
  6: "Medium-priority fresh",
  7: "Low-priority fresh",
  8: "Other",
};

/**
 * Build an ordered daily calling list for one employee.
 * Prefers leads assigned to them; fills remaining slots from unassigned eligible leads.
 * Excludes closed/invalid/DNC and leads already queued today (passed via excludeIds).
 */
export function buildDailyQueue(
  candidates: QueueCandidate[],
  opts: {
    userId: string;
    target: number;
    today?: string;
    excludeLeadIds?: Set<string>;
  },
): RankedQueueItem[] {
  const today = opts.today ?? todayIST();
  const exclude = opts.excludeLeadIds ?? new Set<string>();

  const eligible = candidates.filter((c) => {
    if (exclude.has(c.id)) return false;
    if (!isQueueEligible(c, today)) return false;
    return true;
  });

  const mine = eligible.filter((c) => c.assigned_to === opts.userId);
  const unassigned = eligible.filter((c) => !c.assigned_to);
  const pool = [...mine, ...unassigned];

  const ranked = pool
    .map((lead) => {
      const scored = calculateLeadScore(lead, today);
      const bucket = queueBucketRank(lead, today);
      return {
        lead,
        scored,
        bucket,
        sortKey: `${bucket}-${1000 - scored.effectiveScore}-${lead.id}`,
      };
    })
    .sort((a, b) => {
      if (a.bucket !== b.bucket) return a.bucket - b.bucket;
      if (a.scored.effectiveScore !== b.scored.effectiveScore) {
        return b.scored.effectiveScore - a.scored.effectiveScore;
      }
      return a.lead.id.localeCompare(b.lead.id);
    });

  const picked: RankedQueueItem[] = [];
  const seen = new Set<string>();
  for (const row of ranked) {
    if (picked.length >= opts.target) break;
    if (seen.has(row.lead.id)) continue;
    seen.add(row.lead.id);
    picked.push({
      leadId: row.lead.id,
      position: picked.length + 1,
      priorityTier: row.scored.tier,
      scoreSnapshot: row.scored.effectiveScore,
      reasonBucket: BUCKET_LABEL[row.bucket] ?? "Other",
      reasons: row.scored.reasons.slice(0, 4),
    });
  }
  return picked;
}
