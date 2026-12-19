import { createClient } from "@/lib/supabase/server";
import type {
  CredentialReference,
  LeadContact,
  MaintenanceContract,
  MaintenanceHourLog,
  MaintenancePackage,
  Opportunity,
  TechnicalAssessment,
} from "@/types/database";

function missing(message: string | undefined): boolean {
  return Boolean(message && /does not exist|relation|schema cache/i.test(message));
}

export async function getLeadOpportunityBundle(workspaceId: string, leadId: string) {
  const supabase = await createClient();
  const empty = {
    opportunities: [] as Opportunity[],
    contacts: [] as LeadContact[],
    assessment: null as TechnicalAssessment | null,
    contracts: [] as MaintenanceContract[],
    hourLogs: [] as MaintenanceHourLog[],
    packages: [] as MaintenancePackage[],
    credentialRefs: [] as CredentialReference[],
    schemaMissing: false,
  };

  const [opps, contacts, assessment, contracts, packages, creds] = await Promise.all([
    supabase.from("opportunities").select("*").eq("workspace_id", workspaceId).eq("lead_id", leadId),
    supabase.from("lead_contacts").select("*").eq("workspace_id", workspaceId).eq("lead_id", leadId),
    supabase
      .from("technical_assessments")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("lead_id", leadId)
      .maybeSingle(),
    supabase.from("maintenance_contracts").select("*").eq("workspace_id", workspaceId).eq("lead_id", leadId),
    supabase.from("maintenance_packages").select("*").eq("workspace_id", workspaceId).eq("is_active", true),
    supabase.from("credential_references").select("*").eq("workspace_id", workspaceId).eq("lead_id", leadId),
  ]);

  if (missing(opps.error?.message) || missing(contacts.error?.message)) {
    return { ...empty, schemaMissing: true };
  }

  const contractIds = (contracts.data ?? []).map((c) => c.id);
  let hourLogs: MaintenanceHourLog[] = [];
  if (contractIds.length > 0) {
    const logs = await supabase.from("maintenance_hour_logs").select("*").in("contract_id", contractIds);
    hourLogs = (logs.data ?? []) as MaintenanceHourLog[];
  }

  return {
    opportunities: (opps.data ?? []) as Opportunity[],
    contacts: (contacts.data ?? []) as LeadContact[],
    assessment: (assessment.data as TechnicalAssessment | null) ?? null,
    contracts: (contracts.data ?? []) as MaintenanceContract[],
    hourLogs,
    packages: (packages.data ?? []) as MaintenancePackage[],
    credentialRefs: (creds.data ?? []) as CredentialReference[],
    schemaMissing: false,
  };
}

export async function listMaintenanceContracts(workspaceId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("maintenance_contracts")
    .select("*, leads(id, business_name, assigned_to)")
    .eq("workspace_id", workspaceId)
    .order("renewal_date", { ascending: true, nullsFirst: false })
    .limit(500);
  if (missing(error?.message)) return { contracts: [], schemaMissing: true as const };
  if (error) throw new Error(error.message);
  return { contracts: data ?? [], schemaMissing: false as const };
}

export async function listMaintenancePackages(workspaceId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("maintenance_packages")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("monthly_amount_inr", { ascending: true });
  if (missing(error?.message)) return { packages: [] as MaintenancePackage[], schemaMissing: true as const };
  if (error) throw new Error(error.message);
  return { packages: (data ?? []) as MaintenancePackage[], schemaMissing: false as const };
}
