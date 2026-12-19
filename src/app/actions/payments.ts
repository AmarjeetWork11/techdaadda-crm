"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCanEditLead, requireMembership } from "@/lib/auth/session";
import { revalidateLeadBooks } from "@/lib/leads/revalidate-leads";
import { createClient } from "@/lib/supabase/server";
import type { Lead, Payment } from "@/types/database";

const paymentSchema = z.object({
  leadId: z.string().uuid(),
  amountInr: z.number().positive().max(9999999999.99),
  paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  method: z.string().max(80).optional(),
  reference: z.string().max(120).optional(),
  note: z.string().max(1000).optional(),
  quotationId: z.string().uuid().optional().nullable(),
});

export async function recordPayment(input: z.infer<typeof paymentSchema>) {
  const parsed = paymentSchema.safeParse(input);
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

  const { data, error } = await supabase
    .from("payments")
    .insert({
      workspace_id: membership.workspace_id,
      lead_id: parsed.data.leadId,
      quotation_id: parsed.data.quotationId ?? null,
      amount_inr: parsed.data.amountInr,
      paid_at: parsed.data.paidAt,
      method: parsed.data.method || null,
      reference: parsed.data.reference || null,
      note: parsed.data.note || null,
      created_by: user.id,
    })
    .select("*")
    .single();

  if (error) return { ok: false as const, error: error.message };

  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: parsed.data.leadId,
    actor_user_id: user.id,
    action_type: "payment_recorded",
    new_values: {
      amount_inr: parsed.data.amountInr,
      paid_at: parsed.data.paidAt,
      method: parsed.data.method,
      reference: parsed.data.reference,
    },
  });

  revalidatePath("/payments");
  revalidatePath("/overview");
  revalidateLeadBooks();
  return { ok: true as const, data: data as Payment };
}

export async function voidPayment(paymentId: string, reason?: string) {
  const { user, membership } = await requireMembership();
  const supabase = await createClient();

  const { data: payment } = await supabase
    .from("payments")
    .select("*, leads(*)")
    .eq("id", paymentId)
    .eq("workspace_id", membership.workspace_id)
    .single();

  if (!payment) return { ok: false as const, error: "Payment not found" };
  const lead = (Array.isArray(payment.leads) ? payment.leads[0] : payment.leads) as Lead | null;
  if (!lead) return { ok: false as const, error: "Lead missing" };
  try {
    assertCanEditLead(membership, lead);
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Not authorized" };
  }

  if (payment.voided_at) return { ok: false as const, error: "Payment already voided" };

  const { data, error } = await supabase
    .from("payments")
    .update({
      voided_at: new Date().toISOString(),
      voided_by: user.id,
      void_reason: reason || null,
    })
    .eq("id", paymentId)
    .select("*")
    .single();

  if (error) return { ok: false as const, error: error.message };

  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: lead.id,
    actor_user_id: user.id,
    action_type: "payment_voided",
    old_values: { amount_inr: payment.amount_inr },
    new_values: { void_reason: reason },
    note: reason || null,
  });

  revalidatePath("/payments");
  revalidatePath("/overview");
  return { ok: true as const, data: data as Payment };
}
