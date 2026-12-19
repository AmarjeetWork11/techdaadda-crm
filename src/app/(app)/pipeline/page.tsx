import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GitBranch } from "lucide-react";
import { PipelineChart } from "@/components/charts/pipeline-chart";
import { CallStatusBadge } from "@/components/common/lead-badges";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { TableSkeleton } from "@/components/common/skeletons";
import { WarmPipelineBoard, WarmPipelineEmpty } from "@/components/pipeline/warm-pipeline-board";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireMembership } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getPipelineBreakdown } from "@/lib/leads/queries";
import { isMaintenanceBookLead } from "@/lib/leads/pipelines";
import { WARM_STATUSES, type WarmLeadCard } from "@/lib/leads/pipeline";
import { CALL_STATUSES, type CallStatus } from "@/lib/leads/status";

export const metadata: Metadata = { title: "Warm Pipeline" };
export const dynamic = "force-dynamic";

export default function PipelinePage() {
  return (
    <>
      <PageHeader
        title="Warm Pipeline"
        description="Interest → Demo → Quote → Won. Move warm leads so nothing warm dies after a good call."
      />
      <Suspense fallback={<TableSkeleton rows={8} />}>
        <PipelineContent />
      </Suspense>
    </>
  );
}

async function PipelineContent() {
  const { user, membership } = await requireMembership();
  const isAdmin = membership.role === "ADMIN";
  const supabase = await createClient();

  let warmQuery = supabase
    .from("leads")
    .select(
      "id, business_name, city_state, category, pipeline_family, qualification_status, public_phone, starting_price_inr, call_status, assigned_to, next_followup_at, version, updated_at",
    )
    .eq("workspace_id", membership.workspace_id)
    .is("archived_at", null)
    .is("deleted_at", null)
    .in("call_status", [...WARM_STATUSES])
    .order("updated_at", { ascending: false })
    .limit(300);

  if (!isAdmin) {
    warmQuery = warmQuery.eq("assigned_to", user.id);
  }

  const [warmRes, counts] = await Promise.all([
    warmQuery,
    isAdmin
      ? getPipelineBreakdown(membership.workspace_id).catch(() => ({} as Record<string, number>))
      : Promise.resolve({} as Record<string, number>),
  ]);

  let warmRows: Array<Record<string, unknown>> = (warmRes.data ?? []) as Array<Record<string, unknown>>;
  if (warmRes.error && /pipeline_family|qualification_status/i.test(warmRes.error.message)) {
    let fallback = supabase
      .from("leads")
      .select(
        "id, business_name, city_state, category, public_phone, starting_price_inr, call_status, assigned_to, next_followup_at, version, updated_at",
      )
      .eq("workspace_id", membership.workspace_id)
      .is("archived_at", null)
      .is("deleted_at", null)
      .in("call_status", [...WARM_STATUSES])
      .order("updated_at", { ascending: false })
      .limit(300);
    if (!isAdmin) fallback = fallback.eq("assigned_to", user.id);
    const retry = await fallback;
    if (retry.error) console.error("pipeline warm query", retry.error.message);
    warmRows = (retry.data ?? []) as Array<Record<string, unknown>>;
  } else if (warmRes.error) {
    console.error("pipeline warm query", warmRes.error.message);
  }

  const warm: WarmLeadCard[] = warmRows
    .filter((row) =>
      !isMaintenanceBookLead({
        category: (row.category as string | null) ?? null,
        pipeline_family: (row.pipeline_family as string | null) ?? null,
        qualification_status: (row.qualification_status as string | null) ?? null,
      }),
    )
    .map((row) => ({
      id: String(row.id),
      business_name: String(row.business_name ?? ""),
      city_state: (row.city_state as string | null) ?? null,
      category: (row.category as string | null) ?? null,
      public_phone: (row.public_phone as string | null) ?? null,
      starting_price_inr: row.starting_price_inr != null ? Number(row.starting_price_inr) : null,
      call_status: row.call_status as CallStatus,
      assigned_to: (row.assigned_to as string | null) ?? null,
      next_followup_at: (row.next_followup_at as string | null) ?? null,
      version: Number(row.version ?? 1),
      updated_at: String(row.updated_at ?? ""),
    }));

  return (
    <div className="space-y-6">
      {warm.length === 0 ? <WarmPipelineEmpty /> : <WarmPipelineBoard leads={warm} />}
      {isAdmin ? <AdminPipelineCounts counts={counts} /> : null}
    </div>
  );
}

function AdminPipelineCounts({ counts }: { counts: Record<string, number> }) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (total === 0) {
    return (
      <EmptyState
        icon={GitBranch}
        title="Full pipeline empty"
        description="Import leads to see status breakdown."
        action={
          <Button asChild variant="accent">
            <Link href="/leads">Go to leads</Link>
          </Button>
        }
      />
    );
  }

  const rows = CALL_STATUSES.map((s) => ({ status: s, count: counts[s] ?? 0 }));
  const known = new Set<string>(CALL_STATUSES);
  for (const [status, count] of Object.entries(counts)) {
    if (!known.has(status)) rows.push({ status: status as (typeof CALL_STATUSES)[number], count });
  }
  const chartData = rows.filter((r) => r.count > 0).map((r) => ({ name: r.status, value: r.count }));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>All statuses</CardTitle>
          <CardDescription>{total} active leads</CardDescription>
        </CardHeader>
        <CardContent>
          <PipelineChart data={chartData} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Counts</CardTitle>
          <CardDescription>Open a status list</CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Leads</TableHead>
                <TableHead className="text-right">Share</TableHead>
                <TableHead>
                  <span className="sr-only">View</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.status}>
                  <TableCell>
                    <CallStatusBadge status={r.status} />
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{r.count}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {((r.count / total) * 100).toFixed(1)}%
                  </TableCell>
                  <TableCell className="text-right">
                    {r.count > 0 ? (
                      <Button asChild variant="ghost" size="sm">
                        <Link href={`/leads?status=${encodeURIComponent(r.status)}`}>View</Link>
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
