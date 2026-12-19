"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCanEditLead, requireMembership } from "@/lib/auth/session";
import { revalidateLeadBooks } from "@/lib/leads/revalidate-leads";
import { dropLeadFromTodayQueue } from "@/lib/leads/today-sync";
import { createClient } from "@/lib/supabase/server";
import type { Lead, Quotation } from "@/types/database";

const quoteSchema = z.object({
  leadId: z.string().uuid(),
  amountInr: z.number().positive().max(9999999999.99),
  serviceScope: z.string().max(5000).optional(),
  deliveryTimeline: z.string().max(500).optional(),
  paymentTerms: z.string().max(2000).optional(),
  exclusions: z.string().max(2000).optional(),
  validityDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  status: z.enum(["draft", "sent", "accepted", "rejected", "expired"]).default("draft"),
});

export async function createQuotation(input: z.infer<typeof quoteSchema>) {
  const parsed = quoteSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid" };

  const { user, membership } = await requireMembership();
  const supabase = await createClient();

  const { data: lead } = await supabase
    .from("leads")
    .select("*")
    .eq("id", parsed.data.leadId)
    .eq("workspace_id", membership.workspace_id)
    .single();

  if (!lead) return { ok: false as const, error: "Lead not found" };
  try {
    assertCanEditLead(membership, lead as Lead);
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Not authorized" };
  }

  const { data: settings } = await supabase
    .from("workspace_settings")
    .select("*")
    .eq("workspace_id", membership.workspace_id)
    .maybeSingle();

  const { data: ref, error: refError } = await supabase.rpc("next_quote_reference", {
    p_workspace_id: membership.workspace_id,
  });
  if (refError || !ref) return { ok: false as const, error: refError?.message ?? "Could not allocate reference" };

  // Supersede previous active quotes
  await supabase
    .from("quotations")
    .update({ is_active: false, status: "superseded", updated_by: user.id })
    .eq("lead_id", parsed.data.leadId)
    .eq("is_active", true);

  const validity =
    parsed.data.validityDate ??
    (() => {
      const d = new Date();
      d.setDate(d.getDate() + (settings?.quote_validity_days ?? 14));
      return d.toISOString().slice(0, 10);
    })();

  const { data, error } = await supabase
    .from("quotations")
    .insert({
      workspace_id: membership.workspace_id,
      lead_id: parsed.data.leadId,
      reference_number: ref as string,
      amount_inr: parsed.data.amountInr,
      status: parsed.data.status,
      service_scope: parsed.data.serviceScope || lead.service_scope,
      delivery_timeline: parsed.data.deliveryTimeline || lead.delivery_timeline,
      payment_terms: parsed.data.paymentTerms || settings?.payment_terms,
      exclusions: parsed.data.exclusions || settings?.quote_exclusions,
      validity_date: validity,
      is_active: true,
      sent_at: parsed.data.status === "sent" ? new Date().toISOString() : null,
      created_by: user.id,
      updated_by: user.id,
    })
    .select("*")
    .single();

  if (error) return { ok: false as const, error: error.message };

  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: parsed.data.leadId,
    actor_user_id: user.id,
    action_type: "quotation_created",
    new_values: { reference: ref, amount_inr: parsed.data.amountInr, status: parsed.data.status },
  });

  const nextStatus = parsed.data.status === "sent" ? "Quote sent" : "Quote requested";
  if (lead.call_status !== "Won" && lead.call_status !== "Lost" && lead.call_status !== "Do not contact") {
    await supabase
      .from("leads")
      .update({ call_status: nextStatus, updated_by: user.id })
      .eq("id", parsed.data.leadId)
      .eq("workspace_id", membership.workspace_id);
    await dropLeadFromTodayQueue(membership.workspace_id, parsed.data.leadId);
  }

  revalidatePath("/quotations");
  revalidateLeadBooks();
  revalidatePath("/overview");
  revalidatePath("/today");
  revalidatePath("/priority");
  revalidatePath("/pipeline");
  return { ok: true as const, data: data as Quotation };
}

export async function updateQuotationStatus(
  quotationId: string,
  status: "draft" | "sent" | "accepted" | "rejected" | "expired",
) {
  const { user, membership } = await requireMembership();
  const supabase = await createClient();

  const { data: quote } = await supabase
    .from("quotations")
    .select("*, leads(*)")
    .eq("id", quotationId)
    .eq("workspace_id", membership.workspace_id)
    .single();

  if (!quote) return { ok: false as const, error: "Quotation not found" };
  const lead = (Array.isArray(quote.leads) ? quote.leads[0] : quote.leads) as Lead | null;
  if (!lead) return { ok: false as const, error: "Lead missing" };
  try {
    assertCanEditLead(membership, lead);
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Not authorized" };
  }

  const { data, error } = await supabase
    .from("quotations")
    .update({
      status,
      sent_at: status === "sent" ? new Date().toISOString() : quote.sent_at,
      updated_by: user.id,
    })
    .eq("id", quotationId)
    .select("*")
    .single();

  if (error) return { ok: false as const, error: error.message };

  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: lead.id,
    actor_user_id: user.id,
    action_type: "quotation_status",
    old_values: { status: quote.status },
    new_values: { status },
  });

  if (status === "sent" && lead.call_status !== "Won" && lead.call_status !== "Lost") {
    await supabase
      .from("leads")
      .update({ call_status: "Quote sent", updated_by: user.id })
      .eq("id", lead.id)
      .eq("workspace_id", membership.workspace_id);
    await dropLeadFromTodayQueue(membership.workspace_id, lead.id);
  }

  revalidatePath("/quotations");
  revalidatePath("/overview");
  revalidatePath("/today");
  revalidatePath("/priority");
  revalidateLeadBooks();
  return { ok: true as const, data: data as Quotation };
}
