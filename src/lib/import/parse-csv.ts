import Papa from "papaparse";
import { normalizeCallStatus, normalizeWebsiteStatus } from "@/lib/leads/status";
import { normalizeWebsiteDomain } from "@/lib/leads/pipelines";
import { normalizePhone } from "@/lib/utils/phone";
import {
  mapCsvHeaders,
  type CsvHeaderMapping,
  type CsvMappingResult,
  type ImportRowPayload,
  type ParsedImportRow,
  type RawCsvRow,
  CSV_FIELD_KEYS,
} from "@/types/csv";

export interface ParseCsvResult {
  fileName: string;
  headers: string[];
  mapping: CsvMappingResult;
  rows: ParsedImportRow[];
  sample: ParsedImportRow[];
  totalRows: number;
  invalidPhoneCount: number;
  ambiguousStatusCount: number;
  duplicateGroups: Array<{ key: string; rowNumbers: number[] }>;
  sharedPhones: Array<{ phone: string; rowNumbers: number[]; businesses: string[] }>;
  sharedDomains: Array<{ domain: string; rowNumbers: number[]; businesses: string[] }>;
}

function cell(row: RawCsvRow, header: string | null | undefined): string {
  if (!header) return "";
  const raw = row[header];
  return typeof raw === "string" ? raw.trim() : raw == null ? "" : String(raw).trim();
}

export function parseLeadCsv(content: string, fileName: string): ParseCsvResult {
  const parsed = Papa.parse<RawCsvRow>(content, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.replace(/^\uFEFF/, "").trim(),
  });

  if (parsed.errors.some((e) => e.type === "Quotes" || e.type === "FieldMismatch")) {
    // Continue with recoverable rows; surface issues per-row below
  }

  const headers = parsed.meta.fields?.filter(Boolean) ?? [];
  const mapping = mapCsvHeaders(headers);
  const rows: ParsedImportRow[] = [];
  let invalidPhoneCount = 0;
  let ambiguousStatusCount = 0;

  const nameCityBuckets = new Map<string, number[]>();
  const phoneBuckets = new Map<string, { rows: number[]; businesses: string[] }>();
  const domainBuckets = new Map<string, { rows: number[]; businesses: string[] }>();

  parsed.data.forEach((raw, index) => {
    const rowNumber = index + 2; // 1-based + header
    const issues: string[] = [];
    const payload: ImportRowPayload = { row_number: rowNumber };
    const m = mapping.mapping;

    for (const key of CSV_FIELD_KEYS) {
      const value = cell(raw, m[key]);
      if (value) payload[key] = value;
    }

    if (!payload.business_name) {
      // Skip fully blank trailing rows
      const any = Object.keys(payload).some((k) => k !== "row_number" && payload[k as keyof ImportRowPayload]);
      if (!any) return;
      issues.push("Business name required");
    }

    const callRaw = payload.call_status ?? "";
    const normalizedCall = callRaw ? normalizeCallStatus(callRaw) : "Not called";
    if (callRaw && !normalizedCall) {
      ambiguousStatusCount += 1;
      issues.push(`Unknown call status: "${callRaw}" — needs review`);
    }

    const websiteRaw = payload.website_status ?? "";
    const normalizedWebsite = normalizeWebsiteStatus(websiteRaw || "Unverified");

    if (payload.public_phone) {
      const norm = normalizePhone(payload.public_phone);
      if (!norm) {
        invalidPhoneCount += 1;
        issues.push("Phone could not be normalized to E.164; raw value preserved");
      } else {
        const bucket = phoneBuckets.get(norm) ?? { rows: [], businesses: [] };
        bucket.rows.push(rowNumber);
        if (payload.business_name) bucket.businesses.push(payload.business_name);
        phoneBuckets.set(norm, bucket);
      }
    }

    const dupKey = [
      (payload.business_name ?? "").toLowerCase().replace(/\s+/g, " ").trim(),
      (payload.city_state ?? "").toLowerCase().replace(/\s+/g, " ").trim(),
    ].join("|");
    if (payload.business_name) {
      const list = nameCityBuckets.get(dupKey) ?? [];
      list.push(rowNumber);
      nameCityBuckets.set(dupKey, list);
    }

    const domain = normalizeWebsiteDomain(payload.website_url);
    if (domain) {
      const bucket = domainBuckets.get(domain) ?? { rows: [], businesses: [] };
      bucket.rows.push(rowNumber);
      if (payload.business_name) bucket.businesses.push(payload.business_name);
      domainBuckets.set(domain, bucket);
    }

    if (payload.notes && /password\s*[:=]|api[_-]?key\s*[:=]|access[_-]?token\s*[:=]/i.test(payload.notes)) {
      issues.push("Notes look like they contain credentials — remove secrets before import");
    }

    // Preserve original statuses into imported_* if blank
    if (!payload.imported_call_status && payload.call_status) {
      payload.imported_call_status = payload.call_status;
    }
    if (!payload.imported_website_status && payload.website_status) {
      payload.imported_website_status = payload.website_status;
    }

    rows.push({
      rowNumber,
      payload,
      normalizedCallStatus: normalizedCall,
      normalizedWebsiteStatus: normalizedWebsite,
      issues,
    });
  });

  const duplicateGroups = [...nameCityBuckets.entries()]
    .filter(([, nums]) => nums.length > 1)
    .map(([key, rowNumbers]) => ({ key, rowNumbers }));

  const sharedPhones = [...phoneBuckets.entries()]
    .filter(([, v]) => {
      const uniqueBiz = new Set(v.businesses.map((b) => b.toLowerCase()));
      return uniqueBiz.size > 1;
    })
    .map(([phone, v]) => ({ phone, rowNumbers: v.rows, businesses: [...new Set(v.businesses)] }));

  const sharedDomains = [...domainBuckets.entries()]
    .filter(([, v]) => v.rows.length > 1)
    .map(([domain, v]) => ({ domain, rowNumbers: v.rows, businesses: [...new Set(v.businesses)] }));

  return {
    fileName,
    headers,
    mapping,
    rows,
    sample: rows.slice(0, 10),
    totalRows: rows.length,
    invalidPhoneCount,
    ambiguousStatusCount,
    duplicateGroups,
    sharedPhones,
    sharedDomains,
  };
}

export function applyManualMapping(
  headers: string[],
  manual: Partial<CsvHeaderMapping>,
): CsvMappingResult {
  const base = mapCsvHeaders(headers);
  for (const [key, header] of Object.entries(manual) as [keyof CsvHeaderMapping, string | null][]) {
    if (header !== undefined) base.mapping[key] = header;
  }
  base.missingRequired = base.missingRequired.filter((k) => base.mapping[k] === null);
  return base;
}
