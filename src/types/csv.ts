import type { CallStatus, WebsiteStatus } from "@/lib/leads/status";

/**
 * Canonical import field keys consumed by `public.import_leads_batch`.
 * Derived spreadsheet columns (Priority, Next action, Outstanding INR, Queue key, Phone check)
 * are intentionally ignored — recomputed from live data.
 */
export const CSV_FIELD_KEYS = [
  "business_name",
  "city_state",
  "location",
  "starting_price_inr",
  "public_phone",
  "call_status",
  "source_caller",
  "quoted_inr",
  "received_inr",
  "category",
  "website_status",
  "legacy_id",
  "suggested_pitch",
  "source_url",
  "notes",
  "calling_script",
  "service_scope",
  "delivery_timeline",
  "whatsapp_followup",
  "qualification_source_check",
  "imported_call_status",
  "imported_website_status",
  "website_url",
  "city",
  "state",
  "pipeline",
  "business_email",
  "decision_maker_name",
  "decision_maker_designation",
  "decision_maker_source_url",
  "contact_type",
  "preferred_channel",
  "contact_source_url",
  "existing_platform",
  "observed_evidence",
  "evidence_source_url",
  "research_date",
  "proposed_service",
  "indicative_monthly_maintenance_inr",
  "indicative_one_time_pilot_inr",
  "qualification_status",
  "direct_contact_verified",
  "existing_vendor",
  "confirmed_pain_point",
  "client_budget_inr",
  "opt_out",
] as const;

export type CsvFieldKey = (typeof CSV_FIELD_KEYS)[number];

/** Headers that must never be treated as authoritative import input. */
export const DERIVED_CSV_HEADERS = [
  "priority",
  "next action",
  "outstanding inr",
  "outstanding",
  "queue key",
  "phone check",
  "last call",
] as const;

export interface CsvFieldDefinition {
  key: CsvFieldKey;
  label: string;
  required: boolean;
  aliases: readonly string[];
}

export const CSV_FIELDS: readonly CsvFieldDefinition[] = [
  {
    key: "business_name",
    label: "Business",
    required: true,
    aliases: ["business name", "name", "company", "company name", "lead name"],
  },
  {
    key: "city_state",
    label: "City / State",
    required: false,
    aliases: ["city state", "city/state", "city and state", "city"],
  },
  {
    key: "location",
    label: "Location",
    required: false,
    aliases: ["area", "address", "locality"],
  },
  {
    key: "starting_price_inr",
    label: "Starting price INR",
    required: false,
    aliases: ["starting price", "price", "price inr", "starting price inr"],
  },
  {
    key: "public_phone",
    label: "Public phone",
    required: false,
    aliases: ["phone", "mobile", "contact", "phone number", "contact number", "public phone"],
  },
  {
    key: "call_status",
    label: "Call status",
    required: false,
    aliases: ["status", "calling status"],
  },
  {
    key: "source_caller",
    label: "Caller",
    required: false,
    aliases: ["source caller", "called by", "assigned to", "owner"],
  },
  {
    key: "quoted_inr",
    label: "Quoted INR",
    required: false,
    aliases: ["quoted", "quote amount", "quoted amount", "quoted inr"],
  },
  {
    key: "received_inr",
    label: "Received INR",
    required: false,
    aliases: ["received", "payment received", "amount received", "received inr"],
  },
  {
    key: "category",
    label: "Category",
    required: false,
    aliases: ["type", "business type", "segment"],
  },
  {
    key: "website_status",
    label: "Website status",
    required: false,
    aliases: ["website"],
  },
  {
    key: "legacy_id",
    label: "ID",
    required: false,
    aliases: ["legacy id", "sr no", "s no", "serial"],
  },
  {
    key: "suggested_pitch",
    label: "Suggested pitch",
    required: false,
    aliases: ["pitch"],
  },
  {
    key: "source_url",
    label: "Source URL",
    required: false,
    aliases: ["source", "source link", "listing url", "source url"],
  },
  {
    key: "notes",
    label: "Notes",
    required: false,
    aliases: ["remarks", "comments", "note"],
  },
  {
    key: "calling_script",
    label: "Calling script",
    required: false,
    aliases: ["script", "calling script"],
  },
  {
    key: "service_scope",
    label: "Service scope",
    required: false,
    aliases: ["scope", "services", "service scope"],
  },
  {
    key: "delivery_timeline",
    label: "Delivery timeline",
    required: false,
    aliases: ["timeline", "delivery", "delivery timeline"],
  },
  {
    key: "whatsapp_followup",
    label: "WhatsApp follow-up",
    required: false,
    aliases: ["whatsapp", "whatsapp followup", "whatsapp message", "whatsapp follow up"],
  },
  {
    key: "qualification_source_check",
    label: "Qualification / source check",
    required: false,
    aliases: ["qualification", "source check", "qualification source check"],
  },
  {
    key: "imported_call_status",
    label: "Imported call status",
    required: false,
    aliases: ["original call status", "raw call status"],
  },
  {
    key: "imported_website_status",
    label: "Imported website status",
    required: false,
    aliases: ["original website status", "raw website status"],
  },
  {
    key: "website_url",
    label: "Website URL",
    required: false,
    aliases: ["website link", "site url", "url"],
  },
  { key: "city", label: "City", required: false, aliases: [] },
  { key: "state", label: "State", required: false, aliases: [] },
  {
    key: "pipeline",
    label: "Pipeline",
    required: false,
    aliases: ["pipeline type", "pipeline family"],
  },
  {
    key: "business_email",
    label: "Business email",
    required: false,
    aliases: ["email", "business email", "company email"],
  },
  {
    key: "decision_maker_name",
    label: "Decision-maker name",
    required: false,
    aliases: ["decision maker name", "dm name", "owner name"],
  },
  {
    key: "decision_maker_designation",
    label: "Decision-maker designation",
    required: false,
    aliases: ["decision maker designation", "designation", "dm designation"],
  },
  {
    key: "decision_maker_source_url",
    label: "Decision-maker source URL",
    required: false,
    aliases: ["decision maker source url", "dm source"],
  },
  {
    key: "contact_type",
    label: "Contact type",
    required: false,
    aliases: ["contact type"],
  },
  {
    key: "preferred_channel",
    label: "Preferred channel",
    required: false,
    aliases: ["preferred channel", "channel"],
  },
  {
    key: "contact_source_url",
    label: "Contact source URL",
    required: false,
    aliases: ["contact source url", "contact source"],
  },
  {
    key: "existing_platform",
    label: "Existing platform",
    required: false,
    aliases: ["existing platform", "platform", "tech stack"],
  },
  {
    key: "observed_evidence",
    label: "Observed evidence",
    required: false,
    aliases: ["observed evidence", "public evidence", "research evidence"],
  },
  {
    key: "evidence_source_url",
    label: "Evidence source URL",
    required: false,
    aliases: ["evidence source url", "evidence url"],
  },
  {
    key: "research_date",
    label: "Research date",
    required: false,
    aliases: ["research date"],
  },
  {
    key: "proposed_service",
    label: "Proposed service",
    required: false,
    aliases: ["proposed service", "service opportunity"],
  },
  {
    key: "indicative_monthly_maintenance_inr",
    label: "Indicative monthly maintenance INR",
    required: false,
    aliases: ["indicative monthly maintenance inr", "monthly maintenance", "indicative monthly"],
  },
  {
    key: "indicative_one_time_pilot_inr",
    label: "Indicative one-time pilot INR",
    required: false,
    aliases: ["indicative one time pilot inr", "pilot inr", "one time pilot"],
  },
  {
    key: "qualification_status",
    label: "Qualification status",
    required: false,
    aliases: ["qualification status"],
  },
  {
    key: "direct_contact_verified",
    label: "Direct contact verified",
    required: false,
    aliases: ["direct contact verified", "dm verified"],
  },
  {
    key: "existing_vendor",
    label: "Existing vendor",
    required: false,
    aliases: ["existing vendor", "current vendor"],
  },
  {
    key: "confirmed_pain_point",
    label: "Confirmed pain point",
    required: false,
    aliases: ["confirmed pain point", "confirmed pain", "confirmed problem"],
  },
  {
    key: "client_budget_inr",
    label: "Client budget INR",
    required: false,
    aliases: ["client budget inr", "budget", "client budget"],
  },
  {
    key: "opt_out",
    label: "Opt-out",
    required: false,
    aliases: ["opt out", "opted out", "unsubscribe"],
  },
];

export const REQUIRED_CSV_FIELDS: readonly CsvFieldKey[] = CSV_FIELDS.filter((f) => f.required).map(
  (f) => f.key,
);

export function normalizeCsvHeader(header: string): string {
  return header
    .replace(/^\uFEFF/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export type RawCsvRow = Record<string, string>;
export type CsvHeaderMapping = Record<CsvFieldKey, string | null>;

export interface CsvMappingResult {
  mapping: CsvHeaderMapping;
  unmappedHeaders: string[];
  ignoredDerivedHeaders: string[];
  missingRequired: CsvFieldKey[];
}

export function mapCsvHeaders(headers: readonly string[]): CsvMappingResult {
  const lookup = new Map<string, CsvFieldKey>();
  for (const field of CSV_FIELDS) {
    lookup.set(normalizeCsvHeader(field.key), field.key);
    lookup.set(normalizeCsvHeader(field.label), field.key);
    for (const alias of field.aliases) lookup.set(normalizeCsvHeader(alias), field.key);
  }

  // Prefer "City / State" over bare "City" when both exist — handled by first-wins below;
  // explicit city_state label maps first if ordered correctly by caller.
  const mapping = Object.fromEntries(CSV_FIELD_KEYS.map((k) => [k, null])) as CsvHeaderMapping;
  const unmappedHeaders: string[] = [];
  const ignoredDerivedHeaders: string[] = [];
  const derivedSet = new Set<string>(DERIVED_CSV_HEADERS);

  for (const header of headers) {
    const normalized = normalizeCsvHeader(header);
    if (derivedSet.has(normalized)) {
      ignoredDerivedHeaders.push(header);
      continue;
    }
    // "city" alone maps to city_state if city_state empty (legacy sheets)
    let key = lookup.get(normalized);
    if (!key && normalized === "city" && mapping.city_state === null) {
      key = "city_state";
    }
    if (key && mapping[key] === null) mapping[key] = header;
    else if (key && mapping[key] !== null) unmappedHeaders.push(header);
    else unmappedHeaders.push(header);
  }

  const missingRequired = REQUIRED_CSV_FIELDS.filter((k) => mapping[k] === null);
  return { mapping, unmappedHeaders, ignoredDerivedHeaders, missingRequired };
}

export type ImportRowPayload = { row_number: number } & Partial<Record<CsvFieldKey, string>>;
export type ImportMode = "skip_duplicates" | "update_matched";

export interface ParsedImportRow {
  rowNumber: number;
  payload: ImportRowPayload;
  normalizedCallStatus: CallStatus | null;
  normalizedWebsiteStatus: WebsiteStatus;
  issues: string[];
}
