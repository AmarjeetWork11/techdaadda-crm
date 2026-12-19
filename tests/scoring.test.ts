import { describe, expect, it } from "vitest";
import { buildDailyQueue } from "@/lib/leads/queue";
import {
  calculateLeadScore,
  mapImportedPriority,
  tierFromScore,
} from "@/lib/leads/scoring";

describe("lead scoring", () => {
  it("treats missing website evidence as low digital opportunity", () => {
    const result = calculateLeadScore(
      {
        business_name: "ABC Traders",
        call_status: "Not called",
        website_status: "Unverified",
      },
      "2026-03-18",
    );
    expect(result.breakdown.digitalOpportunity).toBeLessThanOrEqual(5);
    expect(result.score).toBeLessThan(40);
    expect(result.tier).toBe("P4");
  });

  it("scores no-website + interested as hot", () => {
    const result = calculateLeadScore(
      {
        business_name: "City Gym",
        category: "Gym",
        city_state: "Patna, Bihar",
        public_phone: "9876543210",
        website_status: "No website confirmed",
        call_status: "Interested",
        starting_price_inr: 25000,
        next_followup_at: "2026-03-18",
        suggested_pitch: "Booking site + gallery",
      },
      "2026-03-18",
    );
    expect(result.effectiveScore).toBeGreaterThanOrEqual(80);
    expect(result.tier).toBe("P1");
    expect(result.reasons.some((r) => /No website/i.test(r))).toBe(true);
  });

  it("honours admin score override", () => {
    const result = calculateLeadScore({
      business_name: "X",
      call_status: "Not called",
      score_override: 85,
    });
    expect(result.overridden).toBe(true);
    expect(result.effectiveScore).toBe(85);
    expect(result.tier).toBe("P1");
  });

  it("maps imported priority labels", () => {
    expect(mapImportedPriority("Hot")).toBe(90);
    expect(mapImportedPriority("P3")).toBe(50);
    expect(mapImportedPriority("unknown")).toBeNull();
  });

  it("maps score bands to tiers", () => {
    expect(tierFromScore(90)).toBe("P1");
    expect(tierFromScore(70)).toBe("P2");
    expect(tierFromScore(45)).toBe("P3");
    expect(tierFromScore(10)).toBe("P4");
  });
});

describe("daily queue builder", () => {
  it("orders overdue before fresh and excludes closed leads", () => {
    const ranked = buildDailyQueue(
      [
        {
          id: "closed",
          business_name: "Closed Co",
          call_status: "Won",
          assigned_to: "u1",
        },
        {
          id: "fresh",
          business_name: "Fresh Co",
          call_status: "Not called",
          website_status: "No website confirmed",
          assigned_to: "u1",
          category: "Cafe",
          city_state: "Patna",
        },
        {
          id: "overdue",
          business_name: "Overdue Co",
          call_status: "Follow-up",
          next_followup_at: "2026-03-10",
          assigned_to: "u1",
        },
        {
          id: "other-user",
          business_name: "Other",
          call_status: "Not called",
          assigned_to: "u2",
        },
      ],
      { userId: "u1", target: 10, today: "2026-03-18" },
    );

    expect(ranked.map((r) => r.leadId)).toEqual(["overdue", "fresh"]);
    expect(ranked[0]?.reasonBucket).toMatch(/Overdue/i);
  });

  it("prevents duplicates via exclude set", () => {
    const ranked = buildDailyQueue(
      [
        {
          id: "a",
          business_name: "A",
          call_status: "Not called",
          assigned_to: "u1",
        },
      ],
      { userId: "u1", target: 5, excludeLeadIds: new Set(["a"]) },
    );
    expect(ranked).toHaveLength(0);
  });

  it("keeps interested leads and excludes quote sent without a due follow-up", () => {
    const ranked = buildDailyQueue(
      [
        {
          id: "quoted",
          business_name: "Quoted Co",
          call_status: "Quote sent",
          assigned_to: "u1",
        },
        {
          id: "interested",
          business_name: "Hot Co",
          call_status: "Interested",
          assigned_to: "u1",
        },
        {
          id: "fresh",
          business_name: "Fresh Co",
          call_status: "Not called",
          assigned_to: "u1",
        },
      ],
      { userId: "u1", target: 10, today: "2026-03-18" },
    );
    expect(ranked.map((r) => r.leadId)).toEqual(["interested", "fresh"]);
  });
});
