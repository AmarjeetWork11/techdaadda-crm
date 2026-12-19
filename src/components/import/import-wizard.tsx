"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { AlertTriangle, CheckCircle2, Download, Upload } from "lucide-react";
import { toast } from "sonner";
import {
  confirmCsvImport,
  exportImportIssuesCsv,
  exportLeadsCsv,
  previewCsvImport,
} from "@/app/actions/import";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { downloadTextFile } from "@/lib/utils/download";
import { CSV_FIELDS, type ImportMode } from "@/types/csv";

type PreviewResult = Awaited<ReturnType<typeof previewCsvImport>>;
type Preview = Extract<PreviewResult, { ok: true }>["data"];

interface ImportSummary {
  batchId: string;
  inserted: number;
  skipped: number;
  updated: number;
  invalid: number;
  total: number;
}

const MODE_LABELS: Record<ImportMode, string> = {
  skip_duplicates: "Skip duplicates (default)",
  update_matched: "Update matched leads",
};

export function ImportWizard() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [exporting, setExporting] = useState(false);
  const [downloadingIssues, setDownloadingIssues] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mode, setMode] = useState<ImportMode>("skip_duplicates");
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setPreview(null);
    setSummary(null);
    setError(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  function onFileChange(file: File | undefined) {
    setError(null);
    setSummary(null);
    setPreview(null);
    if (!file) return;
    const formData = new FormData();
    formData.set("file", file);
    startTransition(async () => {
      try {
        const res = await previewCsvImport(formData);
        if (!res.ok) {
          setError(res.error);
          toast.error(res.error);
          return;
        }
        setPreview(res.data);
        if (res.data.mapping.missingRequired.length > 0) {
          toast.error("Required columns are missing from this CSV");
        }
      } catch {
        const message = "Could not read the file. Check the size and format, then try again.";
        setError(message);
        toast.error(message);
      }
    });
  }

  function onConfirm() {
    if (!preview) return;
    setError(null);
    startTransition(async () => {
      try {
        const res = await confirmCsvImport({
          fileName: preview.fileName,
          mode,
          rows: preview.rows.map((r) => r.payload),
        });
        if (!res.ok) {
          setError(res.error);
          toast.error(res.error);
          return;
        }
        setSummary(res.data);
        setPreview(null);
        if (fileRef.current) fileRef.current.value = "";
        toast.success(`Import finished: ${res.data.inserted} inserted, ${res.data.updated} updated`);
        router.refresh();
      } catch {
        const message = "Import failed. Check the Recent imports list before retrying.";
        setError(message);
        toast.error(message);
      }
    });
  }

  async function onExport() {
    setExporting(true);
    try {
      const res = await exportLeadsCsv();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      downloadTextFile(res.data.csv, res.data.fileName);
      toast.success(`Exported ${res.data.count} leads`);
    } catch {
      toast.error("Export failed. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  async function onDownloadIssues(batchId: string) {
    setDownloadingIssues(true);
    try {
      const res = await exportImportIssuesCsv(batchId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      downloadTextFile(res.data.csv, res.data.fileName);
    } finally {
      setDownloadingIssues(false);
    }
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>1. Choose a CSV file</CardTitle>
          <CardDescription>
            Max 15 MB. Nothing is saved until you confirm the import. Derived columns (Priority, Next action,
            Outstanding, Queue key, Phone check) are ignored and recomputed.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="max-w-md space-y-1.5">
            <Label htmlFor="import-file">CSV file</Label>
            <Input
              id="import-file"
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              disabled={pending}
              onChange={(e) => onFileChange(e.target.files?.[0])}
            />
          </div>
          {pending && !preview ? <p className="text-sm text-muted-foreground">Working…</p> : null}
          {error ? (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {preview ? (
        <Card>
          <CardHeader>
            <CardTitle>2. Review and confirm</CardTitle>
            <CardDescription>
              <span className="font-medium text-navy-900">{preview.fileName}</span> · {preview.totalRows} data rows
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex flex-wrap gap-2">
              <Badge variant="navy">{preview.totalRows} rows</Badge>
              <Badge variant={preview.invalidPhoneCount > 0 ? "amber" : "slate"}>
                {preview.invalidPhoneCount} invalid phones
              </Badge>
              <Badge variant={preview.ambiguousStatusCount > 0 ? "amber" : "slate"}>
                {preview.ambiguousStatusCount} ambiguous statuses
              </Badge>
              <Badge variant={preview.duplicateGroups.length > 0 ? "amber" : "slate"}>
                {preview.duplicateGroups.length} duplicate groups
              </Badge>
              <Badge variant={preview.sharedPhones.length > 0 ? "amber" : "slate"}>
                {preview.sharedPhones.length} shared phones
              </Badge>
              <Badge variant={(preview.sharedDomains?.length ?? 0) > 0 ? "amber" : "slate"}>
                {preview.sharedDomains?.length ?? 0} shared domains
              </Badge>
              <Badge variant={(preview.existingDuplicates?.length ?? 0) > 0 ? "amber" : "slate"}>
                {preview.existingDuplicates?.length ?? 0} existing CRM matches
              </Badge>
              <Badge variant="slate">{preview.validRowCount ?? preview.totalRows} valid rows</Badge>
            </div>

            {preview.mapping.missingRequired.length > 0 ? (
              <p role="alert" className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                Missing required columns: {preview.mapping.missingRequired.join(", ")}. Fix the CSV headers and upload again.
              </p>
            ) : null}

            <section aria-label="Column mapping" className="space-y-2">
              <h3 className="text-sm font-semibold text-navy-900">Column mapping</h3>
              <div className="overflow-x-auto rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Field</TableHead>
                      <TableHead>CSV column</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {CSV_FIELDS.map((f) => {
                      const header = preview.mapping.mapping[f.key];
                      return (
                        <TableRow key={f.key}>
                          <TableCell className="font-medium">
                            {f.label}
                            {f.required ? <span className="text-destructive"> *</span> : null}
                          </TableCell>
                          <TableCell>
                            {header ? header : <span className="text-muted-foreground">Not mapped</span>}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              {preview.mapping.unmappedHeaders.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  Unmapped columns (not imported): {preview.mapping.unmappedHeaders.join(", ")}
                </p>
              ) : null}
              {preview.mapping.ignoredDerivedHeaders.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  Ignored derived columns: {preview.mapping.ignoredDerivedHeaders.join(", ")}
                </p>
              ) : null}
            </section>

            <section aria-label="Sample rows" className="space-y-2">
              <h3 className="text-sm font-semibold text-navy-900">Sample rows (first 10)</h3>
              <div className="overflow-x-auto rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Row</TableHead>
                      <TableHead>Business</TableHead>
                      <TableHead>City / State</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead>Call status</TableHead>
                      <TableHead>Issues</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.sample.slice(0, 10).map((r) => (
                      <TableRow key={r.rowNumber}>
                        <TableCell className="tabular-nums">{r.rowNumber}</TableCell>
                        <TableCell className="max-w-[16rem] truncate font-medium">{r.payload.business_name ?? "—"}</TableCell>
                        <TableCell>{r.payload.city_state ?? "—"}</TableCell>
                        <TableCell>{r.payload.public_phone ?? "—"}</TableCell>
                        <TableCell>{r.normalizedCallStatus ?? r.payload.call_status ?? "—"}</TableCell>
                        <TableCell className="max-w-[18rem] text-xs text-amber-900">
                          {r.issues.length > 0 ? r.issues.join("; ") : <span className="text-muted-foreground">None</span>}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </section>

            {(preview.validationIssues?.length ?? 0) > 0 ? (
              <section aria-label="Validation results" className="space-y-2">
                <h3 className="text-sm font-semibold text-navy-900">Validation results</h3>
                <ul className="space-y-1 text-sm">
                  {preview.validationIssues.slice(0, 20).map((row) => (
                    <li key={row.rowNumber} className="rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5">
                      <span className="font-medium">
                        Row {row.rowNumber}
                        {row.businessName ? ` · ${row.businessName}` : ""}
                      </span>
                      <span className="text-muted-foreground"> — {row.issues.join("; ")}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {(preview.existingDuplicates?.length ?? 0) > 0 ? (
              <section aria-label="Existing CRM duplicates" className="space-y-2">
                <h3 className="text-sm font-semibold text-navy-900">
                  Duplicate warnings against existing CRM records
                </h3>
                <p className="text-xs text-muted-foreground">
                  Default import skips these rows and never overwrites existing leads or payments. Matching uses
                  website domain, phone number and business name. New opportunities can still attach to the master
                  business.
                </p>
                <ul className="space-y-1 text-sm">
                  {preview.existingDuplicates.slice(0, 20).map((hit) => (
                    <li key={`${hit.rowNumber}-${hit.leadId}`} className="rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5">
                      <span className="font-medium">
                        Row {hit.rowNumber} · {hit.businessName}
                      </span>
                      <span className="text-muted-foreground">
                        {" "}
                        matches {hit.existingBusiness} by {hit.reason}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {(preview.sharedDomains?.length ?? 0) > 0 ? (
              <section aria-label="Shared domains" className="space-y-2">
                <h3 className="text-sm font-semibold text-navy-900">Domains shared by multiple rows — top 20</h3>
                <ul className="space-y-1 text-sm">
                  {preview.sharedDomains.slice(0, 20).map((d) => (
                    <li key={d.domain} className="rounded-md border border-border px-3 py-1.5">
                      <span className="font-medium">{d.domain}</span>
                      <span className="text-muted-foreground">
                        {" "}
                        — rows {d.rowNumbers.join(", ")} ({d.businesses.join("; ")})
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {preview.duplicateGroups.length > 0 ? (
              <section aria-label="Duplicate groups" className="space-y-2">
                <h3 className="text-sm font-semibold text-navy-900">
                  Possible duplicates (same business + city) — top 20
                </h3>
                <ul className="space-y-1 text-sm">
                  {preview.duplicateGroups.slice(0, 20).map((g) => (
                    <li key={g.key} className="rounded-md border border-border px-3 py-1.5">
                      <span className="font-medium">{g.key.replace("|", " · ")}</span>
                      <span className="text-muted-foreground"> — rows {g.rowNumbers.join(", ")}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {preview.sharedPhones.length > 0 ? (
              <section aria-label="Shared phones" className="space-y-2">
                <h3 className="text-sm font-semibold text-navy-900">Phones shared by multiple rows — top 20</h3>
                <ul className="space-y-1 text-sm">
                  {preview.sharedPhones.slice(0, 20).map((p) => (
                    <li key={p.phone} className="rounded-md border border-border px-3 py-1.5">
                      <span className="font-medium tabular-nums">{p.phone}</span>
                      <span className="text-muted-foreground">
                        {" "}
                        — rows {p.rowNumbers.join(", ")} ({p.businesses.join("; ")})
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section aria-label="Import options" className="space-y-3 border-t border-border pt-5">
              <div className="max-w-xs space-y-1.5">
                <Label htmlFor="import-mode">Duplicate handling</Label>
                <Select value={mode} onValueChange={(v) => setMode(v as ImportMode)} disabled={pending}>
                  <SelectTrigger id="import-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(MODE_LABELS) as ImportMode[]).map((m) => (
                      <SelectItem key={m} value={m}>
                        {MODE_LABELS[m]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="accent"
                  disabled={pending || preview.mapping.missingRequired.length > 0 || preview.rows.length === 0}
                  onClick={onConfirm}
                >
                  <Upload /> {pending ? "Importing…" : `Confirm import of ${preview.rows.length} rows`}
                </Button>
                <Button type="button" variant="outline" disabled={pending} onClick={reset}>
                  Cancel
                </Button>
              </div>
            </section>
          </CardContent>
        </Card>
      ) : null}

      {summary ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="size-5 text-green-700" aria-hidden="true" /> Import complete
            </CardTitle>
            <CardDescription>{summary.total} rows processed.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Result label="Inserted" value={summary.inserted} />
              <Result label="Updated" value={summary.updated} />
              <Result label="Skipped" value={summary.skipped} />
              <Result label="Invalid" value={summary.invalid} />
            </dl>
            {summary.invalid > 0 ? (
              <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={downloadingIssues}
                  onClick={() => void onDownloadIssues(summary.batchId)}
                >
                  <Download /> Download error CSV
                </Button>
                <span>Issues stay available from the import history below.</span>
              </div>
            ) : null}
            <Button type="button" variant="outline" size="sm" onClick={reset}>
              Import another file
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Export leads</CardTitle>
          <CardDescription>
            Downloads all active leads as CSV. Cells that could be read as spreadsheet formulas are escaped.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button type="button" variant="outline" disabled={exporting} onClick={() => void onExport()}>
            <Download /> {exporting ? "Preparing…" : "Export leads CSV"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function Result({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-border bg-background px-3 py-2">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-xl font-bold tabular-nums text-navy-900">{value}</dd>
    </div>
  );
}
