export const PIPELINE_TYPES = [
  "New Website Development",
  "New Mobile App Development",
  "Website and App Maintenance",
  "Server and Database Management",
  "Business Process Automation",
  "Existing Software Feature Development",
  "ERP and Billing Solutions",
] as const;

export type PipelineType = (typeof PIPELINE_TYPES)[number];

export const CONTACT_CLASSIFICATIONS = [
  "Verified Owner",
  "Verified Founder",
  "Technology Head",
  "Operations Head",
  "Manager",
  "Staff",
  "General Support",
  "Unverified",
] as const;

export type ContactClassification = (typeof CONTACT_CLASSIFICATIONS)[number];

export const QUALIFIED_DAILY_MAX = 10;

export const DEFAULT_MAINTENANCE_PACKAGES = [
  { name: "Essential", monthly: 3999, hours: 3 },
  { name: "Professional", monthly: 7999, hours: 8 },
  { name: "Growth", monthly: 14999, hours: 15 },
] as const;

export function normalizeWebsiteDomain(input: string | null | undefined): string | null {
  if (!input) return null;
  let s = input.trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^https?:\/\//, "").replace(/^www\./, "");
  s = s.split("/")[0]?.split("?")[0] ?? "";
  s = s.replace(/\.$/, "");
  return s || null;
}

export function mapProposedServiceToPipeline(
  proposed: string | null | undefined,
  pipelineHint?: string | null,
  category?: string | null,
): PipelineType {
  const blob = `${proposed ?? ""} ${pipelineHint ?? ""} ${category ?? ""}`.toLowerCase();
  if (/erp|billing|invoice/.test(blob)) return "ERP and Billing Solutions";
  if (/server|database|hosting|devops/.test(blob)) return "Server and Database Management";
  if (/mobile app|android|ios/.test(blob)) return "New Mobile App Development";
  if (/feature|existing software|legacy/.test(blob)) return "Existing Software Feature Development";
  if (/maintain|maintenance|support plan/.test(blob) && !/automat|workflow|dashboard/.test(blob)) {
    return "Website and App Maintenance";
  }
  if (/automat|workflow|dashboard|reconcil|report|oms|inventory/.test(blob)) {
    return "Business Process Automation";
  }
  if (/managed technology|maintenance & automation/.test(blob)) return "Website and App Maintenance";
  if (/website|web /.test(blob)) return "New Website Development";
  return "Business Process Automation";
}

/** Never promote a support/general number to owner. */
export function classifyImportedContact(opts: {
  contactType?: string | null;
  designation?: string | null;
  directVerified?: boolean;
}): ContactClassification {
  const type = (opts.contactType ?? "").toLowerCase();
  const des = (opts.designation ?? "").toLowerCase();
  if (/support|customer care|general email|bulk order|gifting|whatsapp chat only/.test(type)) {
    return "General Support";
  }
  if (!opts.directVerified) return "Unverified";
  if (/owner/.test(des)) return "Verified Owner";
  if (/founder|director/.test(des)) return "Verified Founder";
  if (/technolog|cto|tech head/.test(des)) return "Technology Head";
  if (/operation/.test(des)) return "Operations Head";
  if (/manager/.test(des)) return "Manager";
  if (/staff/.test(des)) return "Staff";
  return "Unverified";
}

const SECRET_PATTERNS = [
  /password\s*[:=]/i,
  /passwd\s*[:=]/i,
  /db[_-]?pass/i,
  /api[_-]?key\s*[:=]/i,
  /secret\s*[:=]/i,
  /access[_-]?token\s*[:=]/i,
  /BEGIN (RSA |OPENSSH )?PRIVATE KEY/,
  /mysql:\/\//i,
  /postgres(ql)?:\/\//i,
];

export function notesContainSecrets(text: string | null | undefined): boolean {
  if (!text) return false;
  return SECRET_PATTERNS.some((re) => re.test(text));
}

export function parseYesNo(value: string | null | undefined): boolean {
  const s = (value ?? "").trim().toLowerCase();
  return s === "yes" || s === "y" || s === "true" || s === "1";
}

export function parseInrAmount(value: string | null | undefined): number | null {
  if (!value) return null;
  const n = Number(String(value).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function normalizeBusinessName(value: string | null | undefined): string {
  return (value ?? "").toLowerCase().replace(/\s+/g, " ").trim();
}

export type LeadBook = "website" | "maintenance" | "all";

export const MAINTENANCE_BOOK_CATEGORY = "Existing Business - Maintenance & Automation";
export const MAINTENANCE_BOOK_FAMILY = "Managed Technology Services";

/** Maintenance / automation book — kept separate from the classic website-development list. */
export function isMaintenanceBookLead(lead: {
  category?: string | null;
  pipeline_family?: string | null;
  qualification_status?: string | null;
}): boolean {
  const blob = `${lead.pipeline_family ?? ""} ${lead.category ?? ""} ${lead.qualification_status ?? ""}`.toLowerCase();
  return /maintenance|automation|managed technology|existing software|erp|billing/.test(blob);
}

export function leadOpenHref(lead: {
  id: string;
  category?: string | null;
  pipeline_family?: string | null;
  qualification_status?: string | null;
}): string {
  const base = isMaintenanceBookLead(lead) ? "/maintenance-leads" : "/leads";
  return `${base}?lead=${lead.id}`;
}

export const SECRET_NOTES_ERROR =
  "Do not store passwords, tokens or server credentials in notes. Save a vault reference instead.";
