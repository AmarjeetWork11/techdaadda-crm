import type { CallStatus, WebsiteStatus } from "@/lib/leads/status";
import { CLOSED_STATUSES } from "@/lib/leads/status";
import { stillNeedsTodayCall } from "@/lib/leads/today-priority";
import { todayIST } from "@/lib/utils/dates";

export const PRIORITY_TIERS = ["P1", "P2", "P3", "P4"] as const;
export type PriorityTier = (typeof PRIORITY_TIERS)[number];

export interface ScoreBreakdown {
  businessQuality: number; // /25
  digitalOpportunity: number; // /25
  engagement: number; // /20
  followupUrgency: number; // /15
  projectValue: number; // /10
  contactQuality: number; // /5
}

export interface ScoreResult {
  score: number;
  tier: PriorityTier;
  breakdown: ScoreBreakdown;
  reasons: string[];
  effectiveScore: number;
  overridden: boolean;
}

export interface ScoreableLead {
  business_name?: string | null;
  category?: string | null;
  city_state?: string | null;
  location?: string | null;
  starting_price_inr?: number | null;
  public_phone?: string | null;
  call_status?: string | null;
  website_status?: string | null;
  website_url?: string | null;
  source_url?: string | null;
  suggested_pitch?: string | null;
  calling_script?: string | null;
  notes?: string | null;
  next_followup_at?: string | null;
  last_call_at?: string | null;
  score_override?: number | null;
  imported_call_status?: string | null;
}

/** Map imported / legacy priority labels into a score hint (unknown → null). */
export function mapImportedPriority(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (!v) return null;
  if (["p1", "hot", "high priority", "urgent"].includes(v)) return 90;
  if (["p2", "high"].includes(v)) return 70;
  if (["p3", "medium", "med"].includes(v)) return 50;
  if (["p4", "low"].includes(v)) return 25;
  const n = Number(v);
  if (Number.isFinite(n) && n >= 0 && n <= 100) return Math.round(n);
  return null;
}

export function tierFromScore(score: number): PriorityTier {
  if (score >= 80) return "P1";
  if (score >= 60) return "P2";
  if (score >= 40) return "P3";
  return "P4";
}

export function tierLabel(tier: PriorityTier): string {
  switch (tier) {
    case "P1":
      return "Hot";
    case "P2":
      return "High";
    case "P3":
      return "Medium";
    case "P4":
      return "Low";
  }
}

/**
 * Transparent rule-based score 0–100.
 * Missing evidence scores 0 for that factor (unknown ≠ confirmed opportunity).
 */
export function calculateLeadScore(
  lead: ScoreableLead,
  today: string = todayIST(),
): ScoreResult {
  const reasons: string[] = [];
  const breakdown: ScoreBreakdown = {
    businessQuality: 0,
    digitalOpportunity: 0,
    engagement: 0,
    followupUrgency: 0,
    projectValue: 0,
    contactQuality: 0,
  };

  // Business quality /25 — known commercial signals only
  if (lead.category?.trim()) {
    breakdown.businessQuality += 10;
    reasons.push(`Category: ${lead.category.trim()}`);
  }
  if (lead.city_state?.trim() || lead.location?.trim()) {
    breakdown.businessQuality += 8;
    reasons.push("Location on file");
  }
  if (lead.business_name && lead.business_name.trim().length >= 3) {
    breakdown.businessQuality += 7;
  }
  breakdown.businessQuality = Math.min(25, breakdown.businessQuality);

  // Digital opportunity /25 — only when website status is known
  const ws = lead.website_status as WebsiteStatus | undefined;
  if (ws === "No website confirmed") {
    breakdown.digitalOpportunity = 25;
    reasons.push("No website confirmed — strong digital opportunity");
  } else if (ws === "Needs upgrade") {
    breakdown.digitalOpportunity = 20;
    reasons.push("Website needs upgrade");
  } else if (ws === "Website exists") {
    breakdown.digitalOpportunity = 8;
    reasons.push("Website exists — upgrade / support angle");
  } else if (ws === "Unverified") {
    breakdown.digitalOpportunity = 5;
    // Unverified = unknown, light research weight only
  }

  // Engagement /20 — prior interest only when status proves it
  const status = lead.call_status as CallStatus | undefined;
  if (status === "Interested") {
    breakdown.engagement = 20;
    reasons.push("Marked Interested");
  } else if (status === "Management call" || status === "Quote requested") {
    breakdown.engagement = 18;
    reasons.push(`Pipeline: ${status}`);
  } else if (status === "Quote sent" || status === "Follow-up") {
    breakdown.engagement = 14;
    reasons.push(`Pipeline: ${status}`);
  } else if (status === "No answer") {
    breakdown.engagement = 6;
    reasons.push("Previous no-answer — retry candidate");
  } else if (status && !CLOSED_STATUSES.includes(status as CallStatus) && status !== "Not called") {
    breakdown.engagement = 4;
  }

  // Follow-up urgency /15
  const fu = lead.next_followup_at;
  if (fu) {
    if (fu < today) {
      breakdown.followupUrgency = 15;
      reasons.push("Overdue follow-up");
    } else if (fu === today) {
      breakdown.followupUrgency = 12;
      reasons.push("Follow-up due today");
    } else {
      breakdown.followupUrgency = 4;
      reasons.push("Follow-up scheduled");
    }
  }

  // Project value /10 — only when price known
  const price = lead.starting_price_inr;
  if (price != null && price > 0) {
    if (price >= 50000) {
      breakdown.projectValue = 10;
      reasons.push("High estimated project value");
    } else if (price >= 20000) {
      breakdown.projectValue = 7;
      reasons.push("Solid estimated project value");
    } else if (price >= 5000) {
      breakdown.projectValue = 4;
    } else {
      breakdown.projectValue = 2;
    }
  }

  // Contact / research quality /5
  if (lead.public_phone?.trim()) breakdown.contactQuality += 2;
  if (lead.source_url?.trim()) breakdown.contactQuality += 1;
  if (lead.calling_script?.trim() || lead.suggested_pitch?.trim()) {
    breakdown.contactQuality += 2;
    reasons.push("Pitch / script prepared");
  }
  breakdown.contactQuality = Math.min(5, breakdown.contactQuality);

  const score = Math.min(
    100,
    breakdown.businessQuality +
      breakdown.digitalOpportunity +
      breakdown.engagement +
      breakdown.followupUrgency +
      breakdown.projectValue +
      breakdown.contactQuality,
  );

  const overridden =
    lead.score_override != null && Number.isFinite(lead.score_override);
  const effectiveScore = overridden ? Math.round(Number(lead.score_override)) : score;

  return {
    score,
    tier: tierFromScore(effectiveScore),
    breakdown,
    reasons,
    effectiveScore,
    overridden: Boolean(overridden),
  };
}

/** Queue bucket for ordering (lower = earlier). */
export function queueBucketRank(lead: ScoreableLead, today: string = todayIST()): number {
  const status = lead.call_status ?? "";
  const fu = lead.next_followup_at;
  if (fu && fu < today && !CLOSED_STATUSES.includes(status as CallStatus)) return 1; // overdue
  if (fu === today) return 2; // today
  if (status === "Not called") {
    const scored = calculateLeadScore(lead, today);
    if (scored.effectiveScore >= 60) return 4; // high priority fresh
    if (scored.effectiveScore >= 40) return 6; // medium fresh
    return 7; // low
  }
  if (status === "No answer") return 5; // retry
  if (status === "Follow-up" || status === "Interested" || status === "Quote requested") return 3;
  return 8;
}

export function isQueueEligible(lead: ScoreableLead, today: string = todayIST()): boolean {
  return stillNeedsTodayCall(lead, today);
}
