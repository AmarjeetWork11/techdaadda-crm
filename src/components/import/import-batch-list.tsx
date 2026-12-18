"use client";

import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { exportImportIssuesCsv } from "@/app/actions/import";
import { EmptyState } from "@/components/common/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { downloadTextFile } from "@/lib/utils/download";
import { formatDateTimeIST } from "@/lib/utils/dates";
import type { ImportBatch, ImportBatchStatus } from "@/types/database";

const STATUS_VARIANT: Record<ImportBatchStatus, "green" | "red" | "amber" | "slate"> = {
  completed: "green",
  failed: "red",
  processing: "amber",
  pending: "slate",
};

export function ImportBatchList({ batches }: { batches: ImportBatch[] }) {
  const [downloading, setDownloading] = useState<string | null>(null);

  async function downloadIssues(batchId: string) {
    setDownloading(batchId);
    try {
      const res = await exportImportIssuesCsv(batchId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      downloadTextFile(res.data.csv, res.data.fileName);
    } finally {
      setDownloading(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent imports</CardTitle>
        <CardDescription>Latest 20 import batches. Times shown in IST.</CardDescription>
      </CardHeader>
      <CardContent className="px-0 pb-2">
        {batches.length === 0 ? (
          <div className="px-5 pb-3">
            <EmptyState icon={FileSpreadsheet} title="No imports yet" description="Imported batches will be listed here." />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>File</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Rows</TableHead>
                <TableHead className="text-right">Inserted</TableHead>
                <TableHead className="text-right">Updated</TableHead>
                <TableHead className="text-right">Skipped</TableHead>
                <TableHead className="text-right">Invalid</TableHead>
                <TableHead>Started (IST)</TableHead>
                <TableHead className="text-right">Issues</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {batches.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="max-w-[16rem] truncate font-medium text-navy-900" title={b.error_summary ?? b.file_name}>
                    {b.file_name}
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[b.status]}>{b.status}</Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{b.total_rows}</TableCell>
                  <TableCell className="text-right tabular-nums">{b.inserted_count}</TableCell>
                  <TableCell className="text-right tabular-nums">{b.updated_count}</TableCell>
                  <TableCell className="text-right tabular-nums">{b.skipped_count}</TableCell>
                  <TableCell className="text-right tabular-nums">{b.invalid_count}</TableCell>
                  <TableCell className="whitespace-nowrap text-slate-700">{formatDateTimeIST(b.created_at)}</TableCell>
                  <TableCell className="text-right">
                    {b.invalid_count > 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={downloading === b.id}
                        onClick={() => void downloadIssues(b.id)}
                      >
                        <Download /> CSV
                      </Button>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
