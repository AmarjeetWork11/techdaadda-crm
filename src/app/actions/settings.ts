"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { WorkspaceSettings } from "@/types/database";

const settingsSchema = z.object({
  daily_call_target: z.number().int().min(0).max(1000),
  lead_target: z.number().int().min(0).max(100000),
  quote_validity_days: z.number().int().min(1).max(365),
  payment_terms: z.string().max(2000),
  quote_exclusions: z.string().max(2000),
  company_display_name: z.string().min(1).max(120),
  founder_name: z.string().min(1).max(120),
  business_lead_name: z.string().min(1).max(120),
  office_location: z.string().min(1).max(200),
  whatsapp_template: z.string().max(2000),
  price_defaults: z.record(z.string(), z.number().nonnegative()).optional(),
});

export async function updateSettings(input: z.infer<typeof settingsSchema>) {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid" };

  const { user, membership } = await requireAdmin();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("workspace_settings")
    .update({
      ...parsed.data,
      updated_at: new Date().toISOString(),
      updated_by: user.id,
    })
    .eq("workspace_id", membership.workspace_id)
    .select("*")
    .single();

  if (error) return { ok: false as const, error: error.message };
  revalidatePath("/settings");
  revalidatePath("/quotations");
  revalidatePath("/overview");
  return { ok: true as const, data: data as WorkspaceSettings };
}
