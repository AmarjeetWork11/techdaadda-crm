import { describe, expect, it } from "vitest";
import {
  classifyImportedContact,
  isMaintenanceBookLead,
  leadOpenHref,
  mapProposedServiceToPipeline,
  normalizeWebsiteDomain,
  notesContainSecrets,
} from "@/lib/leads/pipelines";

describe("pipeline helpers", () => {
  it("normalizes website domains", () => {
    expect(normalizeWebsiteDomain("https://www.PleatedStory.com/pages/about")).toBe("pleatedstory.com");
    expect(normalizeWebsiteDomain("krawlkids.com")).toBe("krawlkids.com");
  });

  it("maps proposed services onto separate pipelines", () => {
    expect(mapProposedServiceToPipeline("Order and inventory automation")).toBe("Business Process Automation");
    expect(mapProposedServiceToPipeline("Website maintenance")).toBe("Website and App Maintenance");
    expect(mapProposedServiceToPipeline("ERP billing")).toBe("ERP and Billing Solutions");
  });

  it("never promotes a support number to owner", () => {
    expect(
      classifyImportedContact({
        contactType: "Customer support number; founder direct route unverified",
        designation: "Founder and Director (official about page)",
        directVerified: false,
      }),
    ).toBe("General Support");
    expect(
      classifyImportedContact({
        contactType: "Public business number; not verified direct decision maker",
        designation: "Public job poster; role and buying authority unverified",
        directVerified: false,
      }),
    ).toBe("Unverified");
  });

  it("keeps the maintenance book separate from website leads", () => {
    expect(
      isMaintenanceBookLead({
        category: "Existing Business - Maintenance & Automation",
        pipeline_family: "Managed Technology Services",
      }),
    ).toBe(true);
    expect(isMaintenanceBookLead({ category: "Coaching" })).toBe(false);
    expect(
      leadOpenHref({
        id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        category: "Existing Business - Maintenance & Automation",
      }),
    ).toBe("/maintenance-leads?lead=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
  });

  it("flags credential-like notes", () => {
    expect(notesContainSecrets("server password: hunter2")).toBe(true);
    expect(notesContainSecrets("Asked for a discovery call")).toBe(false);
  });
});
