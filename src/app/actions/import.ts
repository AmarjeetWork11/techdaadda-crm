"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMembership } from "@/lib/auth/session";
import { enrichImportBatch } from "@/lib/import/enrich-maintenance";
import { findExistingDuplicates } from "@/lib/import/existing-duplicates";
import { parseLeadCsv } from "@/lib/import/parse-csv";
import { getImportResults } from "@/lib/leads/queries";
import { revalidateLeadBooks } from "@/lib/leads/revalidate-leads";
import { createClient } from "@/lib/supabase/server";
import { escapeCsvCell } from "@/lib/utils/csv-safety";
import type { ImportMode } from "@/types/csv";

const BATCH_SIZE = 100;

export async function previewCsvImport(formData: FormData) {
  const { membership } = await requireMembership();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false as const, error: "No file uploaded" };
  }
  if (!file.name.toLowerCase().endsWith(".csv")) {
    return { ok: false as const, error: "Only CSV files are accepted" };
  }
  if (file.size > 15 * 1024 * 1024) {
    return { ok: false as const, error: "File too large (max 15MB)" };
  }

  const text = await file.text();
  const preview = parseLeadCsv(text, file.name);

  const supabase = await createClient();
  let existingLeads: Array<{
    id: string;
    business_name: string;
    normalized_business_name: string | null;
    normalized_phone: string | null;
    website_domain: string | null;
    website_url: string | null;
    normalized_city_state: string | null;
  }> = [];
  {
    const withDomain = await supabase
      .from("leads")
      .select(
        "id, business_name, normalized_business_name, normalized_phone, website_domain, website_url, normalized_city_state",
      )
      .eq("workspace_id", membership.workspace_id)
      .is("deleted_at", null)
      .limit(10000);
    if (withDomain.error && /website_domain/i.test(withDomain.error.message)) {
      const fallback = await supabase
        .from("leads")
        .select(
          "id, business_name, normalized_business_name, normalized_phone, website_url, normalized_city_state",
        )
        .eq("workspace_id", membership.workspace_id)
        .is("deleted_at", null)
        .limit(10000);
      existingLeads = (fallback.data ?? []).map((row) => ({ ...row, website_domain: null }));
    } else {
      existingLeads = (withDomain.data ?? []).map((row) => ({
        ...row,
        website_domain: row.website_domain ?? null,
      }));
    }
  }

  const existingDuplicates = findExistingDuplicates(preview.rows, existingLeads);
  const validationIssues = preview.rows
    .filter((r) => r.issues.length > 0)
    .slice(0, 50)
    .map((r) => ({ rowNumber: r.rowNumber, businessName: r.payload.business_name ?? "", issues: r.issues }));

  return {
    ok: true as const,
    data: {
      fileName: preview.fileName,
      totalRows: preview.totalRows,
      headers: preview.headers,
      mapping: preview.mapping,
      sample: preview.sample,
      invalidPhoneCount: preview.invalidPhoneCount,
      ambiguousStatusCount: preview.ambiguousStatusCount,
      duplicateGroups: preview.duplicateGroups.slice(0, 50),
      sharedPhones: preview.sharedPhones.slice(0, 50),
      sharedDomains: preview.sharedDomains.slice(0, 50),
      existingDuplicates: existingDuplicates.slice(0, 50),
      validationIssues,
      validRowCount: preview.rows.filter((r) => r.issues.length === 0 && r.payload.business_name).length,
      // Keep payloads for confirm step in client memory — do not store raw file server-side
      rows: preview.rows.map((r) => ({
        ...r,
        payload: {
          ...r.payload,
          call_status: r.normalizedCallStatus ?? r.payload.call_status,
          website_status: r.normalizedWebsiteStatus,
        },
      })),
    },
  };
}

const confirmSchema = z.object({
  fileName: z.string().min(1).max(255),
  mode: z.enum(["skip_duplicates", "update_matched"]),
  rows: z.array(z.record(z.string(), z.unknown())).min(1),
});

export async function confirmCsvImport(input: {
  fileName: string;
  mode: ImportMode;
  rows: Array<Record<string, unknown>>;
}) {
  const parsed = confirmSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Invalid import payload" };

  const { user, membership } = await requireMembership();
  const supabase = await createClient();

  const rows = parsed.data.rows.map((raw, idx) => {
    const base = (raw.payload && typeof raw.payload === "object" ? raw.payload : raw) as Record<string, unknown>;
    return { ...base, row_number: Number(base.row_number ?? raw.rowNumber ?? idx + 2) };
  });

  const { data: batch, error: batchError } = await supabase
    .from("import_batches")
    .insert({
      workspace_id: membership.workspace_id,
      file_name: parsed.data.fileName,
      status: "pending",
      total_rows: rows.length,
      created_by: user.id,
    })
    .select("*")
    .single();

  if (batchError || !batch) {
    return { ok: false as const, error: batchError?.message ?? "Failed to create import batch" };
  }

  let inserted = 0;
  let skipped = 0;
  let updated = 0;
  let invalid = 0;

  try {
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const chunk = rows.slice(i, i + BATCH_SIZE);
      const { data, error } = await supabase.rpc("import_leads_batch", {
        p_workspace_id: membership.workspace_id,
        p_batch_id: batch.id,
        p_rows: chunk,
        p_mode: parsed.data.mode,
      });

      if (error) {
        await supabase
          .from("import_batches")
          .update({
            status: "failed",
            error_summary: error.message,
            completed_at: new Date().toISOString(),
          })
          .eq("id", batch.id);
        return { ok: false as const, error: error.message, batchId: batch.id };
      }

      const counts = data as {
        inserted?: number;
        skipped?: number;
        updated?: number;
        invalid?: number;
      };
      inserted += counts.inserted ?? 0;
      skipped += counts.skipped ?? 0;
      updated += counts.updated ?? 0;
      invalid += counts.invalid ?? 0;
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Import failed";
    await supabase
      .from("import_batches")
      .update({ status: "failed", error_summary: message, completed_at: new Date().toISOString() })
      .eq("id", batch.id);
    return { ok: false as const, error: message, batchId: batch.id };
  }

  // Final batch counts (RPC updates per chunk — re-sum from results for accuracy)
  const { data: results } = await supabase
    .from("import_results")
    .select("status")
    .eq("batch_id", batch.id);

  if (results) {
    inserted = results.filter((r) => r.status === "inserted").length;
    skipped = results.filter((r) => r.status === "skipped").length;
    updated = results.filter((r) => r.status === "updated").length;
    invalid = results.filter((r) => r.status === "invalid").length;
  }

  await supabase
    .from("import_batches")
    .update({
      status: "completed",
      inserted_count: inserted,
      skipped_count: skipped,
      updated_count: updated,
      invalid_count: invalid,
      completed_at: new Date().toISOString(),
    })
    .eq("id", batch.id);

  try {
    await enrichImportBatch(supabase, {
      workspaceId: membership.workspace_id,
      batchId: batch.id,
      userId: user.id,
      rows,
    });
  } catch {
    // Existing leads and payments stay intact even if opportunity tables are not migrated yet.
  }

  revalidatePath("/overview");
  revalidateLeadBooks();
  revalidatePath("/import");
  revalidatePath("/activity");

  return {
    ok: true as const,
    data: {
      batchId: batch.id,
      inserted,
      skipped,
      updated,
      invalid,
      total: rows.length,
    },
  };
}

export async function exportLeadsCsv(filters?: {
  callStatus?: string;
  search?: string;
  includeArchived?: boolean;
}) {
  const { membership } = await requireMembership();
  const supabase = await createClient();

  let query = supabase
    .from("leads")
    .select(
      "legacy_id, business_name, city_state, location, starting_price_inr, public_phone, call_status, next_followup_at, source_caller, category, website_status, suggested_pitch, source_url, notes, calling_script, service_scope, delivery_timeline, whatsapp_followup, qualification_source_check, imported_call_status, imported_website_status, assigned_to",
    )
    .eq("workspace_id", membership.workspace_id)
    .order("legacy_id", { ascending: true, nullsFirst: false })
    .limit(10000);

  if (!filters?.includeArchived) query = query.is("archived_at", null);
  query = query.is("deleted_at", null);
  if (filters?.callStatus) query = query.eq("call_status", filters.callStatus);
  if (filters?.search) {
    const q = `%${filters.search}%`;
    query = query.or(
      `business_name.ilike.${q},city_state.ilike.${q},public_phone.ilike.${q},category.ilike.${q}`,
    );
  }

  const { data, error } = await query;
  if (error) return { ok: false as const, error: error.message };

  const { derivePriority, deriveNextAction } = await import("@/lib/leads/status");

  const headers = [
    "Business",
    "City / State",
    "Location",
    "Starting price INR",
    "Public phone",
    "Call status",
    "Priority",
    "Next action",
    "Next follow-up",
    "Caller",
    "Category",
    "Website status",
    "ID",
    "Suggested pitch",
    "Source URL",
    "Notes",
    "Calling script",
    "Service scope",
    "Delivery timeline",
    "WhatsApp follow-up",
    "Qualification / source check",
    "Imported call status",
    "Imported website status",
  ];

  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const lead of data ?? []) {
    const priority = derivePriority(lead.call_status, lead.next_followup_at);
    const nextAction = deriveNextAction(lead.call_status, lead.next_followup_at);
    lines.push(
      [
        lead.business_name,
        lead.city_state,
        lead.location,
        lead.starting_price_inr,
        lead.public_phone,
        lead.call_status,
        priority,
        nextAction,
        lead.next_followup_at,
        lead.source_caller,
        lead.category,
        lead.website_status,
        lead.legacy_id,
        lead.suggested_pitch,
        lead.source_url,
        lead.notes,
        lead.calling_script,
        lead.service_scope,
        lead.delivery_timeline,
        lead.whatsapp_followup,
        lead.qualification_source_check,
        lead.imported_call_status,
        lead.imported_website_status,
      ]
        .map((v) => escapeCsvCell(v == null ? "" : String(v)))
        .join(","),
    );
  }

  return {
    ok: true as const,
    data: {
      csv: lines.join("\n"),
      fileName: `techdaadda-leads-${new Date().toISOString().slice(0, 10)}.csv`,
      count: data?.length ?? 0,
    },
  };
}

export async function exportImportIssuesCsv(batchId: string) {
  await requireMembership();
  if (!z.string().uuid().safeParse(batchId).success) {
    return { ok: false as const, error: "Invalid batch" };
  }

  let results;
  try {
    results = await getImportResults(batchId, "invalid");
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Could not load import results" };
  }

  const lines = [["Row", "ID", "Business", "Issue"].map(escapeCsvCell).join(",")];
  for (const r of results) {
    lines.push(
      [r.row_number, r.legacy_id, r.business_name, r.issue].map((v) => escapeCsvCell(v == null ? "" : v)).join(","),
    );
  }

  return {
    ok: true as const,
    data: { csv: lines.join("\n"), fileName: `import-issues-${batchId.slice(0, 8)}.csv`, count: results.length },
  };
}
