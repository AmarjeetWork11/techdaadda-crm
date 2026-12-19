import { normalizeBusinessName, normalizeWebsiteDomain } from "@/lib/leads/pipelines";
import { normalizePhone } from "@/lib/utils/phone";
import type { ParsedImportRow } from "@/types/csv";

export interface ExistingLeadIdentity {
  id: string;
  business_name: string;
  normalized_business_name: string | null;
  normalized_phone: string | null;
  website_domain: string | null;
  website_url: string | null;
  normalized_city_state: string | null;
}

export interface ExistingDuplicateHit {
  rowNumber: number;
  businessName: string;
  leadId: string;
  existingBusiness: string;
  reason: "website domain" | "phone number" | "business name";
}

export function findExistingDuplicates(
  rows: ParsedImportRow[],
  existing: ExistingLeadIdentity[],
): ExistingDuplicateHit[] {
  const byDomain = new Map<string, ExistingLeadIdentity>();
  const byPhone = new Map<string, ExistingLeadIdentity>();
  const byName = new Map<string, ExistingLeadIdentity[]>();

  for (const lead of existing) {
    const domain = lead.website_domain || normalizeWebsiteDomain(lead.website_url);
    if (domain && !byDomain.has(domain)) byDomain.set(domain, lead);
    if (lead.normalized_phone && !byPhone.has(lead.normalized_phone)) {
      byPhone.set(lead.normalized_phone, lead);
    }
    const name = lead.normalized_business_name || normalizeBusinessName(lead.business_name);
    if (name) {
      const list = byName.get(name) ?? [];
      list.push(lead);
      byName.set(name, list);
    }
  }

  const hits: ExistingDuplicateHit[] = [];
  for (const row of rows) {
    const businessName = row.payload.business_name ?? "";
    const domain = normalizeWebsiteDomain(row.payload.website_url);
    const phone = normalizePhone(row.payload.public_phone);
    const name = normalizeBusinessName(businessName);
    const city = (row.payload.city_state ?? "").toLowerCase().replace(/\s+/g, " ").trim();

    let match: ExistingLeadIdentity | undefined;
    let reason: ExistingDuplicateHit["reason"] | null = null;

    if (domain && byDomain.has(domain)) {
      match = byDomain.get(domain);
      reason = "website domain";
    } else if (phone && byPhone.has(phone)) {
      match = byPhone.get(phone);
      reason = "phone number";
    } else if (name && byName.has(name)) {
      const candidates = byName.get(name) ?? [];
      match =
        candidates.find((c) => !city || !c.normalized_city_state || c.normalized_city_state === city) ??
        candidates[0];
      if (match) reason = "business name";
    }

    if (match && reason) {
      hits.push({
        rowNumber: row.rowNumber,
        businessName,
        leadId: match.id,
        existingBusiness: match.business_name,
        reason,
      });
    }
  }
  return hits;
}
