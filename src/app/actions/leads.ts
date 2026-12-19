"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCanEditLead, requireAdmin, requireMembership } from "@/lib/auth/session";
import { SECRET_NOTES_ERROR, notesContainSecrets } from "@/lib/leads/pipelines";
import { CALL_STATUSES, WEBSITE_STATUSES } from "@/lib/leads/status";
import { revalidateLeadBooks } from "@/lib/leads/revalidate-leads";
import { dropLeadFromTodayQueue } from "@/lib/leads/today-sync";
import { createClient } from "@/lib/supabase/server";
import type { Lead } from "@/types/database";

const updateLeadSchema = z.object({
  id: z.string().uuid(),
  version: z.number().int().positive(),
  business_name: z.string().trim().min(1).max(300).optional(),
  city_state: z.string().trim().max(200).nullable().optional(),
  location: z.string().trim().max(300).nullable().optional(),
  starting_price_inr: z.number().nonnegative().nullable().optional(),
  public_phone: z.string().trim().max(40).nullable().optional(),
  call_status: z.enum(CALL_STATUSES).optional(),
  website_status: z.enum(WEBSITE_STATUSES).optional(),
  website_url: z.string().trim().max(500).nullable().optional(),
  category: z.string().trim().max(120).nullable().optional(),
  notes: z.string().max(10000).nullable().optional(),
  next_followup_at: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  suggested_pitch: z.string().max(5000).nullable().optional(),
  calling_script: z.string().max(10000).nullable().optional(),
  service_scope: z.string().max(5000).nullable().optional(),
  delivery_timeline: z.string().max(500).nullable().optional(),
  whatsapp_followup: z.string().max(2000).nullable().optional(),
  source_url: z.string().max(1000).nullable().optional(),
});

const createLeadSchema = z.object({
  business_name: z.string().trim().min(1).max(300),
  city_state: z.string().trim().max(200).optional(),
  location: z.string().trim().max(300).optional(),
  public_phone: z.string().trim().max(40).optional(),
  starting_price_inr: z.number().nonnegative().optional(),
  category: z.string().trim().max(120).optional(),
  call_status: z.enum(CALL_STATUSES).default("Not called"),
  website_status: z.enum(WEBSITE_STATUSES).default("Unverified"),
  notes: z.string().max(10000).optional(),
  assigned_to_self: z.boolean().optional(),
});

export type ActionResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export async function createLead(input: z.infer<typeof createLeadSchema>): Promise<ActionResult<Lead>> {
  const parsed = createLeadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  if (notesContainSecrets(parsed.data.notes)) return { ok: false, error: SECRET_NOTES_ERROR };

  const { user, membership } = await requireMembership();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("leads")
    .insert({
      workspace_id: membership.workspace_id,
      business_name: parsed.data.business_name,
      city_state: parsed.data.city_state || null,
      location: parsed.data.location || null,
      public_phone: parsed.data.public_phone || null,
      starting_price_inr: parsed.data.starting_price_inr ?? null,
      category: parsed.data.category || null,
      call_status: parsed.data.call_status,
      website_status: parsed.data.website_status,
      notes: parsed.data.notes || null,
      assigned_to:
        membership.role === "SALES" || parsed.data.assigned_to_self ? user.id : null,
      source_caller: membership.display_name,
      created_by: user.id,
      updated_by: user.id,
    })
    .select("*")
    .single();

  if (error) return { ok: false, error: error.message };
  revalidateLeadBooks();
  revalidatePath("/overview");
  return { ok: true, data: data as Lead };
}

export async function updateLead(input: z.infer<typeof updateLeadSchema>): Promise<ActionResult<Lead>> {
  const parsed = updateLeadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  if (notesContainSecrets(parsed.data.notes) || notesContainSecrets(parsed.data.calling_script) || notesContainSecrets(parsed.data.suggested_pitch)) {
    return { ok: false, error: SECRET_NOTES_ERROR };
  }

  const { user, membership } = await requireMembership();
  const supabase = await createClient();

  const { data: existing, error: fetchError } = await supabase
    .from("leads")
    .select("*")
    .eq("id", parsed.data.id)
    .eq("workspace_id", membership.workspace_id)
    .single();

  if (fetchError || !existing) return { ok: false, error: "Lead not found" };

  try {
    assertCanEditLead(membership, existing as Lead);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Not authorized" };
  }

  if ((existing as Lead).version !== parsed.data.version) {
    return {
      ok: false,
      error: "This lead was updated by someone else. Reload and try again.",
    };
  }

  const { id, version, ...patch } = parsed.data;
  const { data, error } = await supabase
    .from("leads")
    .update({ ...patch, updated_by: user.id })
    .eq("id", id)
    .eq("version", version)
    .select("*")
    .maybeSingle();

  if (error) return { ok: false, error: error.message };
  if (!data) {
    return {
      ok: false,
      error: "This lead was updated by someone else. Reload and try again.",
    };
  }

  if (parsed.data.call_status && parsed.data.call_status !== (existing as Lead).call_status) {
    await dropLeadFromTodayQueue(membership.workspace_id, id);
  }

  revalidateLeadBooks();
  revalidatePath("/overview");
  revalidatePath("/priority");
  revalidatePath("/follow-ups");
  revalidatePath("/pipeline");
  revalidatePath("/today");
  return { ok: true, data: data as Lead };
}

export async function assignLead(leadId: string, assignedTo: string | null): Promise<ActionResult<Lead>> {
  const { user, membership } = await requireAdmin();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("leads")
    .update({ assigned_to: assignedTo, updated_by: user.id })
    .eq("id", leadId)
    .eq("workspace_id", membership.workspace_id)
    .select("*")
    .single();

  if (error) return { ok: false, error: error.message };
  revalidateLeadBooks();
  return { ok: true, data: data as Lead };
}

export async function archiveLead(leadId: string, archive: boolean): Promise<ActionResult<Lead>> {
  const { user, membership } = await requireAdmin();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("leads")
    .update({
      archived_at: archive ? new Date().toISOString() : null,
      updated_by: user.id,
    })
    .eq("id", leadId)
    .eq("workspace_id", membership.workspace_id)
    .select("*")
    .single();

  if (error) return { ok: false, error: error.message };
  revalidateLeadBooks();
  revalidatePath("/overview");
  return { ok: true, data: data as Lead };
}

/**
 * Soft-deletes a lead into the admin trash (15-day retention). Admin only.
 * Quotes/payments stay attached until the purge hard-deletes the row.
 */
export async function deleteLead(leadId: string): Promise<ActionResult<{ id: string; business_name: string }>> {
  const id = z.string().uuid().safeParse(leadId);
  if (!id.success) return { ok: false, error: "Invalid lead" };

  const { user, membership } = await requireAdmin();
  const supabase = await createClient();
  const deletedAt = new Date().toISOString();

  const { data: existing, error: fetchError } = await supabase
    .from("leads")
    .select("id, business_name, legacy_id, call_status, public_phone, city_state, deleted_at")
    .eq("id", id.data)
    .eq("workspace_id", membership.workspace_id)
    .maybeSingle();

  if (fetchError) return { ok: false, error: fetchError.message };
  if (!existing) return { ok: false, error: "Lead not found" };
  if (existing.deleted_at) return { ok: false, error: "Lead is already in the trash" };

  const { error } = await supabase
    .from("leads")
    .update({
      deleted_at: deletedAt,
      deleted_by: user.id,
      updated_by: user.id,
    })
    .eq("id", existing.id)
    .eq("workspace_id", membership.workspace_id)
    .is("deleted_at", null);

  if (error) return { ok: false, error: error.message };

  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: existing.id,
    actor_user_id: user.id,
    action_type: "lead_deleted",
    old_values: {
      business_name: existing.business_name,
      legacy_id: existing.legacy_id,
      call_status: existing.call_status,
      public_phone: existing.public_phone,
      city_state: existing.city_state,
    },
    note: `Moved ${existing.business_name} to trash (auto-purge after 15 days)`,
  });

  revalidateLeadBooks();
  revalidatePath("/deleted-leads");
  revalidatePath("/overview");
  revalidatePath("/priority");
  revalidatePath("/follow-ups");
  revalidatePath("/pipeline");
  revalidatePath("/activity");
  revalidatePath("/team");

  return { ok: true, data: { id: existing.id, business_name: existing.business_name } };
}

/** Restore a soft-deleted lead from the admin trash. */
export async function restoreDeletedLead(leadId: string): Promise<ActionResult<Lead>> {
  const id = z.string().uuid().safeParse(leadId);
  if (!id.success) return { ok: false, error: "Invalid lead" };

  const { user, membership } = await requireAdmin();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("leads")
    .update({
      deleted_at: null,
      deleted_by: null,
      updated_by: user.id,
    })
    .eq("id", id.data)
    .eq("workspace_id", membership.workspace_id)
    .not("deleted_at", "is", null)
    .select("*")
    .single();

  if (error) return { ok: false, error: error.message };

  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: data.id,
    actor_user_id: user.id,
    action_type: "lead_restored_from_trash",
    note: `Restored ${data.business_name} from trash`,
  });

  revalidateLeadBooks();
  revalidatePath("/deleted-leads");
  revalidatePath("/overview");
  revalidatePath("/team");
  return { ok: true, data: data as Lead };
}

/** Immediately hard-delete a trashed lead (admin). Cascades quotes/payments. */
export async function permanentlyDeleteLead(
  leadId: string,
): Promise<ActionResult<{ id: string; business_name: string }>> {
  const id = z.string().uuid().safeParse(leadId);
  if (!id.success) return { ok: false, error: "Invalid lead" };

  const { user, membership } = await requireAdmin();
  const supabase = await createClient();

  const { data: existing, error: fetchError } = await supabase
    .from("leads")
    .select("id, business_name, deleted_at")
    .eq("id", id.data)
    .eq("workspace_id", membership.workspace_id)
    .maybeSingle();

  if (fetchError) return { ok: false, error: fetchError.message };
  if (!existing?.deleted_at) return { ok: false, error: "Lead is not in the trash" };

  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: existing.id,
    actor_user_id: user.id,
    action_type: "lead_purged",
    note: `Permanently deleted ${existing.business_name} from trash`,
  });

  const { error } = await supabase
    .from("leads")
    .delete()
    .eq("id", existing.id)
    .eq("workspace_id", membership.workspace_id);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/deleted-leads");
  revalidatePath("/activity");
  return { ok: true, data: { id: existing.id, business_name: existing.business_name } };
}

/** Purge trash older than retention (also runs when opening Deleted leads). */
export async function purgeExpiredDeletedLeads(): Promise<ActionResult<{ purged: number }>> {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("purge_soft_deleted_leads", {
    p_retention_days: 15,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/deleted-leads");
  return { ok: true, data: { purged: Number(data ?? 0) || 0 } };
}

/** Fast lead drawer load — avoids re-fetching the full leads list when opening a row. */
export async function getLeadDetailAction(leadId: string): Promise<
  ActionResult<{
    lead: Lead;
    activities: import("@/types/database").LeadActivity[];
    quotations: import("@/types/database").Quotation[];
    payments: import("@/types/database").Payment[];
    whatsappTemplate: string;
    opportunities: import("@/types/database").Opportunity[];
    contacts: import("@/types/database").LeadContact[];
    assessment: import("@/types/database").TechnicalAssessment | null;
    contracts: import("@/types/database").MaintenanceContract[];
    packages: import("@/types/database").MaintenancePackage[];
    credentialRefs: import("@/types/database").CredentialReference[];
    schemaMissing: boolean;
  }>
> {
  const id = z.string().uuid().safeParse(leadId);
  if (!id.success) return { ok: false, error: "Invalid lead" };

  const { membership } = await requireMembership();
  const { getLead, getLeadActivities, getLeadQuotesAndPayments, getSettings } = await import(
    "@/lib/leads/queries"
  );

  const { getLeadOpportunityBundle } = await import("@/lib/leads/opportunity-queries");
  const [lead, activities, money, settings, extras] = await Promise.all([
    getLead(membership.workspace_id, id.data),
    getLeadActivities(membership.workspace_id, id.data),
    getLeadQuotesAndPayments(membership.workspace_id, id.data),
    getSettings(membership.workspace_id),
    getLeadOpportunityBundle(membership.workspace_id, id.data),
  ]);

  if (!lead) return { ok: false, error: "Lead not found" };

  return {
    ok: true,
    data: {
      lead,
      activities,
      quotations: money.quotations,
      payments: money.payments,
      whatsappTemplate:
        settings?.whatsapp_template ||
        "Hello {{business_name}}, this is {{caller_name}} from TechDaAdda. Following up on our discussion about your website/app needs. When would be a good time to connect?",
      opportunities: extras.opportunities,
      contacts: extras.contacts,
      assessment: extras.assessment,
      contracts: extras.contracts,
      packages: extras.packages,
      credentialRefs: extras.credentialRefs,
      schemaMissing: extras.schemaMissing,
    },
  };
}

export async function logCallAction(input: {
  leadId: string;
  outcome: string;
  note?: string;
  nextFollowup?: string | null;
}): Promise<ActionResult<Lead>> {
  const { membership } = await requireMembership();
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("leads")
    .select("*")
    .eq("id", input.leadId)
    .eq("workspace_id", membership.workspace_id)
    .single();

  if (!existing) return { ok: false, error: "Lead not found" };
  try {
    assertCanEditLead(membership, existing as Lead);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Not authorized" };
  }

  if (notesContainSecrets(input.note)) return { ok: false, error: SECRET_NOTES_ERROR };

  const { data, error } = await supabase.rpc("log_call", {
    p_lead_id: input.leadId,
    p_outcome: input.outcome,
    p_note: input.note ?? null,
    p_next_followup: input.nextFollowup || null,
  });

  if (error) return { ok: false, error: error.message };
  await dropLeadFromTodayQueue(membership.workspace_id, input.leadId);
  revalidateLeadBooks();
  revalidatePath("/overview");
  revalidatePath("/follow-ups");
  revalidatePath("/activity");
  revalidatePath("/today");
  revalidatePath("/priority");
  return { ok: true, data: data as Lead };
}
