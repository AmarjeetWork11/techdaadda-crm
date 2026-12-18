"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { reviewDailyReportAction } from "@/app/actions/sales-work";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { DailyEmployeeReport } from "@/types/database";

interface MemberRow {
  userId: string;
  displayName: string;
  role: string;
  assigned: number;
  uniqueAttempted: number;
  attempts: number;
  connected: number;
  interested: number;
  demos: number;
  quotes: number;
  skipped: number;
  pending: number;
  target: number;
}

export function AdminReportsPanel({
  members,
  skipReasons,
  reports,
}: {
  members: MemberRow[];
  skipReasons: Record<string, number>;
  reports: DailyEmployeeReport[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [comments, setComments] = useState<Record<string, string>>({});

  function review(reportId: string, approve: boolean) {
    startTransition(async () => {
      const res = await reviewDailyReportAction({
        reportId,
        approve,
        adminComment: comments[reportId],
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(approve ? "Report approved" : "Comment saved");
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Per employee</CardTitle>
          <CardDescription>Queue assignment and call outcomes in the selected range.</CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead className="text-right">Target</TableHead>
                  <TableHead className="text-right">Assigned</TableHead>
                  <TableHead className="text-right">Attempted</TableHead>
                  <TableHead className="text-right">Attempts</TableHead>
                  <TableHead className="text-right">Connected</TableHead>
                  <TableHead className="text-right">Interested</TableHead>
                  <TableHead className="text-right">Demos</TableHead>
                  <TableHead className="text-right">Quotes</TableHead>
                  <TableHead className="text-right">Skipped</TableHead>
                  <TableHead className="text-right">Pending</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => (
                  <TableRow key={m.userId}>
                    <TableCell>
                      <span className="font-semibold text-navy-900">{m.displayName}</span>{" "}
                      <Badge variant={m.role === "ADMIN" ? "teal" : "navy"}>{m.role}</Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{m.target}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.assigned}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.uniqueAttempted}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.attempts}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.connected}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.interested}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.demos}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.quotes}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.skipped}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.pending}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Skip reasons</CardTitle>
          <CardDescription>Skipped leads never count as completed calls.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {Object.keys(skipReasons).length === 0 ? (
            <p className="text-sm text-muted-foreground">No skips in this range.</p>
          ) : (
            Object.entries(skipReasons).map(([reason, count]) => (
              <Badge key={reason} variant="slate">
                {reason}: {count}
              </Badge>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Submitted daily reports</CardTitle>
          <CardDescription>Review employee end-of-day submissions.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {reports.length === 0 ? (
            <p className="text-sm text-muted-foreground">No reports in this range.</p>
          ) : (
            reports.map((r) => (
              <div key={r.id} className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-navy-900">
                    {r.report_date} · {members.find((m) => m.userId === r.user_id)?.displayName ?? "Employee"}
                  </p>
                  <Badge variant={r.status === "approved" ? "green" : r.status === "submitted" ? "blue" : "slate"}>
                    {r.status}
                  </Badge>
                </div>
                <p className="mt-1 text-sm text-slate-700">
                  Called {r.completed_calls}/{r.target_count} · Connected {r.connected_calls} · Interested{" "}
                  {r.interested_count} · Skipped {r.skipped_count} · Uncalled {r.uncalled_count}
                </p>
                {r.remarks ? <p className="mt-1 text-sm">Remarks: {r.remarks}</p> : null}
                {r.incomplete_reason ? (
                  <p className="mt-1 text-sm text-amber-900">Incomplete: {r.incomplete_reason}</p>
                ) : null}
                {r.status !== "approved" ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Input
                      placeholder="Admin comment"
                      value={comments[r.id] ?? r.admin_comment ?? ""}
                      onChange={(e) => setComments((c) => ({ ...c, [r.id]: e.target.value }))}
                      className="max-w-sm"
                    />
                    <Button size="sm" disabled={pending} onClick={() => review(r.id, true)}>
                      Approve
                    </Button>
                  </div>
                ) : r.admin_comment ? (
                  <p className="mt-1 text-xs text-muted-foreground">Admin: {r.admin_comment}</p>
                ) : null}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
