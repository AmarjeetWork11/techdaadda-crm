import type { SupabaseClient } from "@supabase/supabase-js";
import {
  classifyImportedContact,
  mapProposedServiceToPipeline,
  notesContainSecrets,
  parseInrAmount,
  parseYesNo,
} from "@/lib/leads/pipelines";
import type { ImportRowPayload } from "@/types/csv";

function missingRelation(message: string | undefined): boolean {
  return Boolean(message && /does not exist|relation|schema cache/i.test(message));
}

export async function enrichImportedLead(
  supabase: SupabaseClient,
  opts: {
    workspaceId: string;
    leadId: string;
    userId: string;
    payload: ImportRowPayload;
    overwriteLeadFields: boolean;
  },
): Promise<void> {
  const { workspaceId, leadId, userId, payload } = opts;
  const pipelineFamily = payload.pipeline || payload.category || null;
  const optedOut = parseYesNo(payload.opt_out);
  const directVerified = parseYesNo(payload.direct_contact_verified);
  const contactType = payload.contact_type ?? "";
  const supportRoute = /support|general email|gifting|whatsapp chat only|public business number/i.test(
    contactType,
  );

  const leadPatch: Record<string, unknown> = {
    business_email: payload.business_email || null,
    pipeline_family: pipelineFamily,
    qualification_status: payload.qualification_status || payload.qualification_source_check || null,
    opted_out: optedOut,
    // Never promote a support/public route to a verified decision-maker.
    direct_contact_verified: directVerified && !supportRoute,
    updated_by: userId,
  };
  if (payload.website_url) leadPatch.website_url = payload.website_url;

  if (opts.overwriteLeadFields) {
    await supabase.from("leads").update(leadPatch).eq("id", leadId).eq("workspace_id", workspaceId);
  } else {
    const { data: existing } = await supabase
      .from("leads")
      .select("business_email, pipeline_family, qualification_status, website_url, opted_out")
      .eq("id", leadId)
      .maybeSingle();
    const fill: Record<string, unknown> = { updated_by: userId };
    if (!existing?.business_email && payload.business_email) fill.business_email = payload.business_email;
    if (!existing?.pipeline_family && pipelineFamily) fill.pipeline_family = pipelineFamily;
    if (!existing?.qualification_status && leadPatch.qualification_status) {
      fill.qualification_status = leadPatch.qualification_status;
    }
    if (!existing?.website_url && payload.website_url) fill.website_url = payload.website_url;
    if (optedOut) fill.opted_out = true;
    await supabase.from("leads").update(fill).eq("id", leadId).eq("workspace_id", workspaceId);
  }

  const hasMaintenanceShape = Boolean(
    payload.pipeline ||
      payload.proposed_service ||
      payload.decision_maker_name ||
      payload.observed_evidence ||
      payload.indicative_monthly_maintenance_inr,
  );
  if (!hasMaintenanceShape) return;

  const classification = classifyImportedContact({
    contactType: payload.contact_type,
    designation: payload.decision_maker_designation,
    directVerified: directVerified && !supportRoute,
  });

  const { data: existingContacts } = await supabase
    .from("lead_contacts")
    .select("id, full_name, email")
    .eq("lead_id", leadId)
    .eq("workspace_id", workspaceId);
  const already = (existingContacts ?? []).some(
    (c) =>
      (payload.decision_maker_name && c.full_name === payload.decision_maker_name) ||
      (payload.business_email && c.email === payload.business_email),
  );
  if (!already) {
    const { error: contactErr } = await supabase.from("lead_contacts").insert({
      workspace_id: workspaceId,
      lead_id: leadId,
      full_name: payload.decision_maker_name || null,
      designation: payload.decision_maker_designation || null,
      classification,
      phone: supportRoute ? null : payload.public_phone || null,
      email: payload.business_email || null,
      preferred_channel: payload.preferred_channel || null,
      contact_source: payload.contact_type || "CSV import",
      contact_source_url: payload.decision_maker_source_url || payload.contact_source_url || null,
      verification_date: directVerified && !supportRoute ? payload.research_date || null : null,
      direct_contact_verified: directVerified && !supportRoute,
      notes: "Imported from CSV. Support and public numbers are not treated as owner contacts.",
      created_by: userId,
      updated_by: userId,
    });
    if (contactErr && missingRelation(contactErr.message)) return;
  }

  const confirmed = (payload.confirmed_pain_point ?? "").trim();
  const observed = (payload.observed_evidence ?? "").trim();
  const { error: assessErr } = await supabase.from("technical_assessments").upsert(
    {
      workspace_id: workspaceId,
      lead_id: leadId,
      website_url: payload.website_url || null,
      existing_technology: payload.existing_platform || null,
      technology_verified: false,
      maintenance_provider: payload.existing_vendor || null,
      confirmed_problems: confirmed || null,
      unconfirmed_signals: observed || null,
      automation_opportunities: payload.proposed_service || payload.service_scope || null,
      public_research_evidence: observed || null,
      evidence_source_url: payload.evidence_source_url || null,
      research_date: payload.research_date || null,
      development_budget_inr: parseInrAmount(payload.client_budget_inr),
      audit_status: "not_authorized",
      existing_vendor: payload.existing_vendor || null,
      created_by: userId,
      updated_by: userId,
    },
    { onConflict: "lead_id" },
  );
  if (assessErr && missingRelation(assessErr.message)) return;

  const monthly = parseInrAmount(payload.indicative_monthly_maintenance_inr);
  const oneTime = parseInrAmount(payload.indicative_one_time_pilot_inr);
  const pipelineType = mapProposedServiceToPipeline(
    payload.proposed_service,
    payload.pipeline,
    payload.category,
  );
  const title = payload.proposed_service || pipelineType;

  await supabase.from("opportunities").upsert(
    {
      workspace_id: workspaceId,
      lead_id: leadId,
      pipeline_type: pipelineType,
      title,
      status: optedOut ? "opted_out" : "open",
      indicative_monthly_inr: monthly,
      indicative_one_time_inr: oneTime,
      estimated_mrr_inr: monthly,
      confirmed_pain: Boolean(confirmed),
      assigned_to: null,
      created_by: userId,
      updated_by: userId,
    },
    { onConflict: "lead_id,pipeline_type,title" },
  );

  if (monthly && pipelineType !== "Website and App Maintenance") {
    await supabase.from("opportunities").upsert(
      {
        workspace_id: workspaceId,
        lead_id: leadId,
        pipeline_type: "Website and App Maintenance",
        title: "Website and App Maintenance",
        status: optedOut ? "opted_out" : "open",
        indicative_monthly_inr: monthly,
        estimated_mrr_inr: monthly,
        confirmed_pain: Boolean(confirmed),
        created_by: userId,
        updated_by: userId,
      },
      { onConflict: "lead_id,pipeline_type,title" },
    );
  }

  if (payload.notes && notesContainSecrets(payload.notes)) {
    await supabase
      .from("leads")
      .update({
        notes: "Imported notes withheld because they appeared to contain credentials.",
        updated_by: userId,
      })
      .eq("id", leadId);
  }
}

export async function enrichImportBatch(
  supabase: SupabaseClient,
  opts: {
    workspaceId: string;
    batchId: string;
    userId: string;
    rows: Array<Record<string, unknown>>;
  },
): Promise<void> {
  const { data: results, error } = await supabase
    .from("import_results")
    .select("row_number, lead_id, status")
    .eq("batch_id", opts.batchId);
  if (error || !results) return;

  const byRow = new Map<number, ImportRowPayload>();
  for (const raw of opts.rows) {
    const rowNumber = Number(raw.row_number ?? 0);
    if (rowNumber) byRow.set(rowNumber, raw as ImportRowPayload);
  }

  for (const result of results) {
    if (!result.lead_id) continue;
    const payload = byRow.get(result.row_number);
    if (!payload) continue;
    await enrichImportedLead(supabase, {
      workspaceId: opts.workspaceId,
      leadId: result.lead_id,
      userId: opts.userId,
      payload,
      overwriteLeadFields: result.status === "inserted",
    });
  }
}
