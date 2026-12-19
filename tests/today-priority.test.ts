import { describe, expect, it } from "vitest";
import {
  isQualifiedDailyLead,
  isQualifiedMaintenanceDailyLead,
  needsResearchQueue,
  stillNeedsTodayCall,
} from "@/lib/leads/today-priority";

describe("today priority by status", () => {
  const today = "2026-03-18";

  it("keeps uncalled and retry leads", () => {
    expect(stillNeedsTodayCall({ call_status: "Not called" }, today)).toBe(true);
    expect(stillNeedsTodayCall({ call_status: "No answer" }, today)).toBe(true);
  });

  it("keeps interested clients and quote requests", () => {
    expect(stillNeedsTodayCall({ call_status: "Interested" }, today)).toBe(true);
    expect(stillNeedsTodayCall({ call_status: "Quote requested" }, today)).toBe(true);
  });

  it("drops closed, opted-out and quote-sent without a due follow-up", () => {
    expect(stillNeedsTodayCall({ call_status: "Quote sent" }, today)).toBe(false);
    expect(stillNeedsTodayCall({ call_status: "Won" }, today)).toBe(false);
    expect(stillNeedsTodayCall({ call_status: "Lost" }, today)).toBe(false);
    expect(stillNeedsTodayCall({ call_status: "Not called", opted_out: true }, today)).toBe(false);
  });

  it("drops leads already called today", () => {
    expect(
      stillNeedsTodayCall(
        { call_status: "No answer", last_call_at: "2026-03-18T06:30:00.000Z" },
        today,
      ),
    ).toBe(false);
  });

  it("keeps follow-ups due today", () => {
    expect(
      stillNeedsTodayCall(
        { call_status: "Follow-up", next_followup_at: "2026-03-18" },
        today,
      ),
    ).toBe(true);
  });

  it("puts unverified maintenance leads in the research queue", () => {
    const lead = {
      call_status: "Not called",
      category: "Existing Business - Maintenance & Automation",
      pipeline_family: "Managed Technology Services",
      direct_contact_verified: false,
    };
    expect(needsResearchQueue(lead)).toBe(true);
    expect(isQualifiedDailyLead(lead)).toBe(false);
  });

  it("keeps verified maintenance leads off the classic website daily list", () => {
    const lead = {
      call_status: "Not called",
      category: "Existing Business - Maintenance & Automation",
      pipeline_family: "Managed Technology Services",
      direct_contact_verified: true,
    };
    expect(needsResearchQueue(lead)).toBe(false);
    expect(isQualifiedDailyLead(lead)).toBe(false);
    expect(isQualifiedMaintenanceDailyLead(lead)).toBe(true);
  });

  it("keeps unverified maintenance leads off the maintenance daily queue", () => {
    const lead = {
      call_status: "Not called",
      category: "Existing Business - Maintenance & Automation",
      pipeline_family: "Managed Technology Services",
      direct_contact_verified: false,
    };
    expect(isQualifiedMaintenanceDailyLead(lead)).toBe(false);
  });

  it("keeps classic website leads on the qualified list without a verified owner", () => {
    const lead = { call_status: "Not called", category: "Coaching", direct_contact_verified: false };
    expect(needsResearchQueue(lead)).toBe(false);
    expect(isQualifiedDailyLead(lead)).toBe(true);
  });
});
