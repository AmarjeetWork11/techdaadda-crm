import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GitBranch } from "lucide-react";
import { PipelineChart } from "@/components/charts/pipeline-chart";
import { CallStatusBadge } from "@/components/common/lead-badges";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { TableSkeleton } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireMembership } from "@/lib/auth/session";
import { getPipelineBreakdown } from "@/lib/leads/queries";
import { CALL_STATUSES } from "@/lib/leads/status";

export const metadata: Metadata = { title: "Pipeline" };

export default function PipelinePage() {
  return (
    <>
      <PageHeader title="Pipeline" description="Active (non-archived) leads by call status." />
      <Suspense fallback={<TableSkeleton rows={11} />}>
        <PipelineContent />
      </Suspense>
    </>
  );
}

async function PipelineContent() {
  const { membership } = await requireMembership();
  const counts = await getPipelineBreakdown(membership.workspace_id);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  if (total === 0) {
    return (
      <EmptyState
        icon={GitBranch}
        title="Your pipeline is empty"
        description="Add or import leads to see how they move through call statuses."
        action={
          <Button asChild variant="accent">
            <Link href="/leads">Go to leads</Link>
          </Button>
        }
      />
    );
  }

  const rows = CALL_STATUSES.map((s) => ({ status: s, count: counts[s] ?? 0 }));
  // Any status stored in the DB that this build doesn't know about must still be counted, not hidden.
  const known = new Set<string>(CALL_STATUSES);
  for (const [status, count] of Object.entries(counts)) {
    if (!known.has(status)) rows.push({ status: status as (typeof CALL_STATUSES)[number], count });
  }
  const chartData = rows.filter((r) => r.count > 0).map((r) => ({ name: r.status, value: r.count }));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Leads by status</CardTitle>
          <CardDescription>{total} active leads</CardDescription>
        </CardHeader>
        <CardContent>
          <PipelineChart data={chartData} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Counts</CardTitle>
          <CardDescription>Select a status to list its leads</CardDescription>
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
