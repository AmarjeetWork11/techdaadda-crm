import { describe, expect, it } from "vitest";
import { stillNeedsTodayCall } from "@/lib/leads/today-priority";

describe("today priority by status", () => {
  const today = "2026-03-18";

  it("keeps uncalled and retry leads", () => {
    expect(stillNeedsTodayCall({ call_status: "Not called" }, today)).toBe(true);
    expect(stillNeedsTodayCall({ call_status: "No answer" }, today)).toBe(true);
  });

  it("drops handled statuses including quote sent", () => {
    expect(stillNeedsTodayCall({ call_status: "Quote sent" }, today)).toBe(false);
    expect(stillNeedsTodayCall({ call_status: "Quote requested" }, today)).toBe(false);
    expect(stillNeedsTodayCall({ call_status: "Interested" }, today)).toBe(false);
    expect(stillNeedsTodayCall({ call_status: "Won" }, today)).toBe(false);
    expect(stillNeedsTodayCall({ call_status: "Lost" }, today)).toBe(false);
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
});
