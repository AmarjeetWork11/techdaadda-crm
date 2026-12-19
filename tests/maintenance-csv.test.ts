import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findExistingDuplicates } from "@/lib/import/existing-duplicates";
import { parseLeadCsv } from "@/lib/import/parse-csv";
import { classifyImportedContact } from "@/lib/leads/pipelines";

const csv = readFileSync(
  path.resolve(__dirname, "fixtures/TechDaAdda_Maintenance_Automation_Leads.csv"),
  "utf8",
);

describe("maintenance CSV import mapping", () => {
  const parsed = parseLeadCsv(csv, "TechDaAdda_Maintenance_Automation_Leads.csv");

  it("parses all 10 maintenance rows and maps extra columns", () => {
    expect(parsed.totalRows).toBe(10);
    expect(parsed.mapping.mapping.business_name).toBe("Business");
    expect(parsed.mapping.mapping.website_url).toBe("Website URL");
    expect(parsed.mapping.mapping.pipeline).toBe("Pipeline");
    expect(parsed.mapping.mapping.decision_maker_name).toBe("Decision-maker name");
    expect(parsed.mapping.mapping.observed_evidence).toBe("Observed evidence");
    expect(parsed.mapping.mapping.confirmed_pain_point).toBe("Confirmed pain point");
    expect(parsed.rows[0].payload.legacy_id).toBeUndefined();
    expect(parsed.rows[0].payload.business_name).toBe("Pleated Story");
    expect(parsed.rows[0].payload.website_url).toContain("pleatedstory.com");
    expect(parsed.rows[0].payload.direct_contact_verified).toBe("No");
    expect(parsed.rows[0].payload.confirmed_pain_point).toBeUndefined();
    expect(parsed.rows[0].payload.observed_evidence).toMatch(/job listing/i);
  });

  it("classifies imported contacts without promoting support routes", () => {
    for (const row of parsed.rows) {
      const classification = classifyImportedContact({
        contactType: row.payload.contact_type,
        designation: row.payload.decision_maker_designation,
        directVerified: row.payload.direct_contact_verified === "Yes",
      });
      expect(["General Support", "Unverified"]).toContain(classification);
    }
  });

  it("warns when an existing CRM lead matches by domain", () => {
    const hits = findExistingDuplicates(parsed.rows, [
      {
        id: "lead-1",
        business_name: "Existing Pleated",
        normalized_business_name: "existing pleated",
        normalized_phone: null,
        website_domain: "pleatedstory.com",
        website_url: "https://pleatedstory.com",
        normalized_city_state: "bengaluru, karnataka",
      },
    ]);
    expect(hits.some((h) => h.reason === "website domain" && h.businessName === "Pleated Story")).toBe(true);
  });
});
