import { describe, expect, it } from "vitest";
import { escapeCsvFormulaInjection } from "@/lib/utils/csv-safety";
import { formatINR, parseINR } from "@/lib/utils/currency";
import { addDaysIST, diffDays } from "@/lib/utils/dates";
import { isValidIndianPhone, normalizePhone, formatPhoneDisplay } from "@/lib/utils/phone";
import { safeHttpUrl } from "@/lib/utils/urls";
import {
  deriveNextAction,
  derivePriority,
  normalizeCallStatus,
  prioritySortKey,
  salesListStatusRank,
} from "@/lib/leads/status";
import { CSV_FIELD_KEYS, mapCsvHeaders } from "@/types/csv";

describe("phone", () => {
  it("normalizes like the SQL function", () => {
    expect(normalizePhone("98765 43210")).toBe("+919876543210");
    expect(normalizePhone("09876543210")).toBe("+919876543210");
    expect(normalizePhone("+91 98765-43210")).toBe("+919876543210");
    expect(normalizePhone("")).toBeNull();
  });
  it("validates and formats", () => {
    expect(isValidIndianPhone("9876543210")).toBe(true);
    expect(isValidIndianPhone("1234567890")).toBe(false);
    expect(formatPhoneDisplay("9876543210")).toBe("+91 98765 43210");
  });
});

describe("currency", () => {
  it("formats with Indian grouping", () => {
    expect(formatINR(125000)).toBe("₹1,25,000");
    expect(formatINR(null)).toBe("—");
  });
  it("parses rupee text", () => {
    expect(parseINR("₹1,25,000")).toBe(125000);
    expect(parseINR("7.5k")).toBe(7500);
    expect(parseINR("2 lakh")).toBe(200000);
    expect(parseINR("abc")).toBeNull();
  });
});

describe("csv safety", () => {
  it("prefixes formula-like cells", () => {
    for (const v of ["=SUM(A1)", "+1", "-2+3", "@cmd", "\tx"]) {
      expect(escapeCsvFormulaInjection(v).startsWith("'")).toBe(true);
    }
    expect(escapeCsvFormulaInjection("Hello")).toBe("Hello");
    expect(escapeCsvFormulaInjection(-5)).toBe("-5");
  });
});

describe("urls", () => {
  it("allows only http(s)", () => {
    expect(safeHttpUrl("https://example.com/a")).toBe("https://example.com/a");
    expect(safeHttpUrl("example.com")).toBe("https://example.com/");
    expect(safeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpUrl("data:text/html,x")).toBeNull();
    expect(safeHttpUrl("ftp://example.com")).toBeNull();
    expect(safeHttpUrl("https://user:pw@example.com")).toBeNull();
  });
});

describe("dates", () => {
  it("does date-only arithmetic", () => {
    expect(addDaysIST("2026-12-31", 1)).toBe("2027-01-01");
    expect(diffDays("2026-12-18", "2026-12-20")).toBe(2);
  });
});

describe("lead status", () => {
  const today = "2026-12-18";
  it("normalizes typos", () => {
    expect(normalizeCallStatus("Intrested")).toBe("Interested");
    expect(normalizeCallStatus("Mangement call")).toBe("Management call");
    expect(normalizeCallStatus("follow up")).toBe("Follow-up");
    expect(normalizeCallStatus("")).toBe("Not called");
    expect(normalizeCallStatus("???")).toBeNull();
  });
  it("derives priority / action / sort key", () => {
    expect(derivePriority("Interested", null, today)).toBe("Hot");
    expect(derivePriority("Follow-up", "2026-12-17", today)).toBe("Overdue");
    expect(derivePriority("Quote sent", today, today)).toBe("Due today");
    expect(derivePriority("Quote sent", "2026-12-20", today)).toBe("Scheduled");
    expect(derivePriority("Follow-up", null, today)).toBe("Active");
    expect(deriveNextAction("Follow-up", null)).toBe("Schedule follow-up");
    expect(prioritySortKey("Follow-up", "2026-12-17", today)).toBe(2);
    expect(prioritySortKey("Follow-up", "2026-12-25", today)).toBe(3);
    expect(prioritySortKey("Lost", null, today)).toBe(9);
  });
});

describe("sales list status order", () => {
  it("puts not called first and quote/lost last", () => {
    const statuses = ["Lost", "Quote sent", "Not called", "Quote requested", "No answer"];
    const ranked = [...statuses].sort((a, b) => salesListStatusRank(a) - salesListStatusRank(b));
    expect(ranked).toEqual(["Not called", "No answer", "Quote requested", "Quote sent", "Lost"]);
  });
});

describe("csv header mapping", () => {
  it("maps aliases and reports ignored derived headers", () => {
    expect(CSV_FIELD_KEYS.length).toBeGreaterThan(0);
    const r = mapCsvHeaders(["ID", "Business Name", "Phone", "Status", "Mystery"]);
    expect(r.mapping.business_name).toBe("Business Name");
    expect(r.mapping.public_phone).toBe("Phone");
    expect(r.mapping.call_status).toBe("Status");
    expect(r.unmappedHeaders).toEqual(["Mystery"]);
    expect(r.missingRequired).toEqual([]);
    expect(r.ignoredDerivedHeaders).toEqual([]);
  });
  it("never maps derived spreadsheet columns", () => {
    const r = mapCsvHeaders(["Business", "Priority", "Next action", "Outstanding INR", "Queue key", "Phone check"]);
    expect(r.mapping.business_name).toBe("Business");
    expect(r.ignoredDerivedHeaders).toEqual(["Priority", "Next action", "Outstanding INR", "Queue key", "Phone check"]);
    expect(r.unmappedHeaders).toEqual([]);
  });
  it("reports missing required business column", () => {
    expect(mapCsvHeaders(["Phone"]).missingRequired).toEqual(["business_name"]);
  });
});
