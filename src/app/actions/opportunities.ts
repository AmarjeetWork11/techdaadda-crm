"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCanEditLead, requireAdmin, requireMembership } from "@/lib/auth/session";
import {
  CONTACT_CLASSIFICATIONS,
  PIPELINE_TYPES,
  SECRET_NOTES_ERROR,
  notesContainSecrets,
} from "@/lib/leads/pipelines";
import { revalidateLeadBooks } from "@/lib/leads/revalidate-leads";
import { createClient } from "@/lib/supabase/server";
import type { Lead } from "@/types/database";

export type ActionResult<T = unknown> = { ok: true; data: T } | { ok: false; error: string };

function schemaHint(message: string): string {
  if (/does not exist|relation|schema cache/i.test(message)) {
    return "Database upgrade required. In Supabase → SQL Editor, run supabase/migrations/20260318000010_maintenance_opportunities.sql, then try again.";
  }
  return message;
}

async function loadEditableLead(leadId: string) {
  const { user, membership } = await requireMembership();
  const supabase = await createClient();
  const { data: lead, error } = await supabase
    .from("leads")
    .select("*")
    .eq("id", leadId)
    .eq("workspace_id", membership.workspace_id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return { ok: false as const, error: error.message };
  if (!lead) return { ok: false as const, error: "Lead not found" };
  try {
    assertCanEditLead(membership, lead as Lead);
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Not authorized" };
  }
  return { ok: true as const, user, membership, supabase, lead: lead as Lead };
}

function revalidateLead() {
  revalidateLeadBooks();
  revalidatePath("/today");
  revalidatePath("/maintenance");
  revalidatePath("/research");
  revalidatePath("/overview");
}

export async function saveDecisionMakerAction(input: {
  leadId: string;
  contactId?: string;
  full_name?: string;
  designation?: string;
  classification: string;
  phone?: string;
  email?: string;
  preferred_channel?: string;
  contact_source?: string;
  contact_source_url?: string;
  verification_date?: string;
  direct_contact_verified?: boolean;
  notes?: string;
}): Promise<ActionResult<{ id: string }>> {
  const parsed = z
    .object({
      leadId: z.string().uuid(),
      contactId: z.string().uuid().optional(),
      full_name: z.string().max(200).optional(),
      designation: z.string().max(200).optional(),
      classification: z.enum(CONTACT_CLASSIFICATIONS),
      phone: z.string().max(40).optional(),
      email: z.string().max(200).optional(),
      preferred_channel: z.string().max(80).optional(),
      contact_source: z.string().max(200).optional(),
      contact_source_url: z.string().max(1000).optional(),
      verification_date: z.string().max(20).optional(),
      direct_contact_verified: z.boolean().optional(),
      notes: z.string().max(2000).optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid contact" };
  if (notesContainSecrets(parsed.data.notes)) return { ok: false, error: SECRET_NOTES_ERROR };

  const ctx = await loadEditableLead(parsed.data.leadId);
  if (!ctx.ok) return ctx;

  const verifiedClass = ["Verified Owner", "Verified Founder"].includes(parsed.data.classification);
  if (verifiedClass && !parsed.data.direct_contact_verified) {
    return { ok: false, error: "Verify direct contact before classifying someone as owner or founder." };
  }
  if (
    /support|general/i.test(`${parsed.data.contact_source ?? ""} ${parsed.data.designation ?? ""}`) &&
    verifiedClass
  ) {
    return { ok: false, error: "A support or general contact cannot be promoted to owner or founder." };
  }

  const row = {
    workspace_id: ctx.membership.workspace_id,
    lead_id: parsed.data.leadId,
    full_name: parsed.data.full_name || null,
    designation: parsed.data.designation || null,
    classification: parsed.data.classification,
    phone: parsed.data.phone || null,
    email: parsed.data.email || null,
    preferred_channel: parsed.data.preferred_channel || null,
    contact_source: parsed.data.contact_source || null,
    contact_source_url: parsed.data.contact_source_url || null,
    verification_date: parsed.data.verification_date || null,
    direct_contact_verified: Boolean(parsed.data.direct_contact_verified),
    notes: parsed.data.notes || null,
    updated_by: ctx.user.id,
  };

  const query = parsed.data.contactId
    ? ctx.supabase.from("lead_contacts").update(row).eq("id", parsed.data.contactId).select("id").single()
    : ctx.supabase.from("lead_contacts").insert({ ...row, created_by: ctx.user.id }).select("id").single();
  const { data, error } = await query;
  if (error) return { ok: false, error: schemaHint(error.message) };

  if (parsed.data.direct_contact_verified && verifiedClass) {
    await ctx.supabase
      .from("leads")
      .update({ direct_contact_verified: true, updated_by: ctx.user.id })
      .eq("id", parsed.data.leadId);
  }

  await ctx.supabase.from("lead_activities").insert({
    workspace_id: ctx.membership.workspace_id,
    lead_id: parsed.data.leadId,
    actor_user_id: ctx.user.id,
    action_type: "decision_maker_updated",
    note: `Decision maker saved as ${parsed.data.classification}`,
  });
  revalidateLead();
  return { ok: true, data: { id: data.id } };
}

export async function saveTechnicalAssessmentAction(input: {
  leadId: string;
  website_url?: string;
  app_url?: string;
  existing_technology?: string;
  technology_verified?: boolean;
  hosting_provider?: string;
  maintenance_provider?: string;
  confirmed_problems?: string;
  unconfirmed_signals?: string;
  automation_opportunities?: string;
  public_research_evidence?: string;
  evidence_source_url?: string;
  research_date?: string;
  monthly_order_volume?: string;
  development_budget_inr?: number | null;
  audit_status?: string;
  existing_vendor?: string;
}): Promise<ActionResult<{ id: string }>> {
  const ctx = await loadEditableLead(input.leadId);
  if (!ctx.ok) return ctx;
  for (const field of [
    input.confirmed_problems,
    input.unconfirmed_signals,
    input.public_research_evidence,
    input.automation_opportunities,
  ]) {
    if (notesContainSecrets(field)) return { ok: false, error: SECRET_NOTES_ERROR };
  }

  const { data, error } = await ctx.supabase
    .from("technical_assessments")
    .upsert(
      {
        workspace_id: ctx.membership.workspace_id,
        lead_id: input.leadId,
        website_url: input.website_url || null,
        app_url: input.app_url || null,
        existing_technology: input.existing_technology || null,
        technology_verified: Boolean(input.technology_verified),
        hosting_provider: input.hosting_provider || null,
        maintenance_provider: input.maintenance_provider || null,
        confirmed_problems: input.confirmed_problems || null,
        unconfirmed_signals: input.unconfirmed_signals || null,
        automation_opportunities: input.automation_opportunities || null,
        public_research_evidence: input.public_research_evidence || null,
        evidence_source_url: input.evidence_source_url || null,
        research_date: input.research_date || null,
        monthly_order_volume: input.monthly_order_volume || null,
        development_budget_inr: input.development_budget_inr ?? null,
        audit_status: input.audit_status || "not_authorized",
        existing_vendor: input.existing_vendor || null,
        created_by: ctx.user.id,
        updated_by: ctx.user.id,
      },
      { onConflict: "lead_id" },
    )
    .select("id")
    .single();
  if (error) return { ok: false, error: schemaHint(error.message) };
  revalidateLead();
  return { ok: true, data: { id: data.id } };
}

export async function saveOpportunityAction(input: {
  leadId: string;
  opportunityId?: string;
  pipeline_type: string;
  title: string;
  status?: string;
  indicative_monthly_inr?: number | null;
  indicative_one_time_inr?: number | null;
  confirmed_pain?: boolean;
}): Promise<ActionResult<{ id: string }>> {
  const parsed = z
    .object({
      leadId: z.string().uuid(),
      opportunityId: z.string().uuid().optional(),
      pipeline_type: z.enum(PIPELINE_TYPES),
      title: z.string().trim().min(1).max(300),
      status: z.enum(["open", "qualified", "quoted", "won", "lost", "opted_out"]).optional(),
      indicative_monthly_inr: z.number().nonnegative().nullable().optional(),
      indicative_one_time_inr: z.number().nonnegative().nullable().optional(),
      confirmed_pain: z.boolean().optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid opportunity" };

  const ctx = await loadEditableLead(parsed.data.leadId);
  if (!ctx.ok) return ctx;

  const row = {
    workspace_id: ctx.membership.workspace_id,
    lead_id: parsed.data.leadId,
    pipeline_type: parsed.data.pipeline_type,
    title: parsed.data.title,
    status: parsed.data.status ?? "open",
    indicative_monthly_inr: parsed.data.indicative_monthly_inr ?? null,
    indicative_one_time_inr: parsed.data.indicative_one_time_inr ?? null,
    estimated_mrr_inr: parsed.data.indicative_monthly_inr ?? null,
    confirmed_pain: Boolean(parsed.data.confirmed_pain),
    assigned_to: ctx.lead.assigned_to,
    updated_by: ctx.user.id,
  };

  const query = parsed.data.opportunityId
    ? ctx.supabase.from("opportunities").update(row).eq("id", parsed.data.opportunityId).select("id").single()
    : ctx.supabase.from("opportunities").insert({ ...row, created_by: ctx.user.id }).select("id").single();
  const { data, error } = await query;
  if (error) return { ok: false, error: schemaHint(error.message) };
  revalidateLead();
  return { ok: true, data: { id: data.id } };
}

export async function saveMaintenancePackageAction(input: {
  id?: string;
  name: string;
  monthly_amount_inr: number;
  included_hours: number;
  extra_hour_inr: number;
  service_scope?: string;
}): Promise<ActionResult<{ id: string }>> {
  const { user, membership } = await requireAdmin();
  const supabase = await createClient();
  const parsed = z
    .object({
      id: z.string().uuid().optional(),
      name: z.string().trim().min(1).max(80),
      monthly_amount_inr: z.number().positive(),
      included_hours: z.number().nonnegative(),
      extra_hour_inr: z.number().nonnegative(),
      service_scope: z.string().max(2000).optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid package" };

  const row = {
    workspace_id: membership.workspace_id,
    name: parsed.data.name,
    monthly_amount_inr: parsed.data.monthly_amount_inr,
    included_hours: parsed.data.included_hours,
    extra_hour_inr: parsed.data.extra_hour_inr,
    service_scope: parsed.data.service_scope || null,
    is_active: true,
    created_by: user.id,
  };
  const query = parsed.data.id
    ? supabase.from("maintenance_packages").update(row).eq("id", parsed.data.id).select("id").single()
    : supabase.from("maintenance_packages").insert(row).select("id").single();
  const { data, error } = await query;
  if (error) return { ok: false, error: schemaHint(error.message) };
  revalidatePath("/maintenance");
  return { ok: true, data: { id: data.id } };
}

export async function saveMaintenanceContractAction(input: {
  leadId: string;
  packageId?: string;
  package_name: string;
  monthly_amount_inr: number;
  included_hours: number;
  extra_hour_inr: number;
  service_scope?: string;
  start_date: string;
  end_date?: string;
  next_invoice_date?: string;
  renewal_date?: string;
  assigned_engineer?: string;
  response_sla?: string;
}): Promise<ActionResult<{ id: string }>> {
  const ctx = await loadEditableLead(input.leadId);
  if (!ctx.ok) return ctx;
  if (notesContainSecrets(input.service_scope) || notesContainSecrets(input.response_sla)) {
    return { ok: false, error: SECRET_NOTES_ERROR };
  }

  const { data, error } = await ctx.supabase
    .from("maintenance_contracts")
    .insert({
      workspace_id: ctx.membership.workspace_id,
      lead_id: input.leadId,
      package_id: input.packageId || null,
      package_name: input.package_name,
      monthly_amount_inr: input.monthly_amount_inr,
      included_hours: input.included_hours,
      extra_hour_inr: input.extra_hour_inr,
      service_scope: input.service_scope || null,
      start_date: input.start_date,
      end_date: input.end_date || null,
      next_invoice_date: input.next_invoice_date || null,
      renewal_date: input.renewal_date || input.end_date || null,
      assigned_engineer: input.assigned_engineer || null,
      response_sla: input.response_sla || "Next business day",
      payment_status: "due",
      hosting_separate: true,
      status: "active",
      created_by: ctx.user.id,
      updated_by: ctx.user.id,
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: schemaHint(error.message) };

  revalidateLead();
  return { ok: true, data: { id: data.id } };
}

export async function logMaintenanceHoursAction(input: {
  contractId: string;
  leadId: string;
  hours: number;
  note?: string;
}): Promise<ActionResult<{ consumed: number }>> {
  const ctx = await loadEditableLead(input.leadId);
  if (!ctx.ok) return ctx;
  if (notesContainSecrets(input.note)) return { ok: false, error: SECRET_NOTES_ERROR };
  if (!(input.hours > 0)) return { ok: false, error: "Hours must be greater than zero" };

  const { data: contract, error: cErr } = await ctx.supabase
    .from("maintenance_contracts")
    .select("id, consumed_hours")
    .eq("id", input.contractId)
    .eq("lead_id", input.leadId)
    .maybeSingle();
  if (cErr) return { ok: false, error: schemaHint(cErr.message) };
  if (!contract) return { ok: false, error: "Contract not found" };

  const { error } = await ctx.supabase.from("maintenance_hour_logs").insert({
    workspace_id: ctx.membership.workspace_id,
    contract_id: input.contractId,
    hours: input.hours,
    note: input.note || null,
    logged_by: ctx.user.id,
  });
  if (error) return { ok: false, error: schemaHint(error.message) };

  const consumed = Number(contract.consumed_hours ?? 0) + input.hours;
  await ctx.supabase
    .from("maintenance_contracts")
    .update({ consumed_hours: consumed, updated_by: ctx.user.id })
    .eq("id", input.contractId);
  revalidateLead();
  return { ok: true, data: { consumed } };
}

export async function saveCredentialReferenceAction(input: {
  leadId: string;
  label: string;
  vault_ref: string;
}): Promise<ActionResult<{ id: string }>> {
  const { user, membership } = await requireAdmin();
  if (notesContainSecrets(input.vault_ref) || notesContainSecrets(input.label)) {
    return { ok: false, error: "Store only a vault reference, never the secret itself." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("credential_references")
    .insert({
      workspace_id: membership.workspace_id,
      lead_id: input.leadId,
      label: input.label.trim(),
      vault_ref: input.vault_ref.trim(),
      created_by: user.id,
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: schemaHint(error.message) };
  revalidateLead();
  return { ok: true, data: { id: data.id } };
}
