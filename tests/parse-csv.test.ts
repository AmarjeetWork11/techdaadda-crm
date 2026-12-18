import { describe, expect, it } from "vitest";
import { parseLeadCsv } from "@/lib/import/parse-csv";

const FULL_HEADERS = [
  "Business",
  "City / State",
  "Location",
  "Starting price INR",
  "Public phone",
  "Call status",
  "Priority",
  "Next action",
  "Next follow-up",
  "Caller",
  "Quoted INR",
  "Received INR",
  "Outstanding INR",
  "Last call",
  "Category",
  "Website status",
  "ID",
  "Suggested pitch",
  "Source URL",
  "Notes",
  "Calling script",
  "Service scope",
  "Delivery timeline",
  "WhatsApp follow-up",
  "Qualification / source check",
  "Imported call status",
  "Imported website status",
  "Queue key",
  "Phone check",
].join(",");

describe("parseLeadCsv", () => {
  it("maps the 29-header TechDaAdda sheet and ignores derived columns", () => {
    const csv = `${FULL_HEADERS}
"Acme Coaching","Patna, Bihar","Boring Road","7999","+91 98765 43210","Intrested","Hot","Send quote","","Diwakar","9000","","","","Coaching","Unverified","1","Pitch","https://example.com","note","script","scope","2 weeks","wa","ok","Intrested","Unverified","q1","ok"
"","","","","","","","","","","","","","","","","","","","","","","","","","","","",""
`;
    const result = parseLeadCsv(csv, "TechDaAdda_All_248_Leads.csv");
    expect(result.totalRows).toBe(1);
    expect(result.mapping.mapping.business_name).toBe("Business");
    expect(result.mapping.mapping.legacy_id).toBe("ID");
    expect(result.mapping.ignoredDerivedHeaders).toEqual(
      expect.arrayContaining(["Priority", "Next action", "Outstanding INR", "Queue key", "Phone check", "Last call"]),
    );
    const row = result.rows[0];
    expect(row.payload.business_name).toBe("Acme Coaching");
    expect(row.payload.legacy_id).toBe("1");
    expect(row.payload.public_phone).toBe("+91 98765 43210");
    expect(row.normalizedCallStatus).toBe("Interested");
    expect(row.normalizedWebsiteStatus).toBe("Unverified");
    expect(row.payload).not.toHaveProperty("priority");
  });

  it("flags unknown statuses and shared phones without inventing merges", () => {
    const csv = `Business,City / State,Public phone,Call status,ID
"Shop A","Delhi","9876543210","weird status","10"
"Shop B","Mumbai","9876543210","Not called","11"
`;
    const result = parseLeadCsv(csv, "batch.csv");
    expect(result.ambiguousStatusCount).toBe(1);
    expect(result.rows[0].issues.some((i) => i.includes("Unknown call status"))).toBe(true);
    expect(result.sharedPhones.length).toBe(1);
    expect(result.sharedPhones[0].businesses).toEqual(expect.arrayContaining(["Shop A", "Shop B"]));
  });

  it("handles UTF-8 BOM, quoted commas and CRLF", () => {
    const csv =
      "\uFEFFBusiness,Notes,Public phone\r\n\"Cafe, The Corner\",\"Line1\nLine2\",\"09876543210\"\r\n";
    const result = parseLeadCsv(csv, "bom.csv");
    expect(result.totalRows).toBe(1);
    expect(result.rows[0].payload.business_name).toBe("Cafe, The Corner");
    expect(result.rows[0].payload.notes).toContain("Line1");
    expect(result.rows[0].payload.public_phone).toBe("09876543210");
  });

  it("is idempotent on re-parse of the same content", () => {
    const csv = `Business,ID,Call status\n"Same Co","42","Lost"\n`;
    const a = parseLeadCsv(csv, "a.csv");
    const b = parseLeadCsv(csv, "a.csv");
    expect(a.rows.map((r) => r.payload)).toEqual(b.rows.map((r) => r.payload));
    expect(a.rows[0].normalizedCallStatus).toBe("Lost");
  });
});
