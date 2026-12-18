"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { updateQuotationStatus } from "@/app/actions/quotations";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatINR } from "@/lib/utils/currency";
import { formatDateIST } from "@/lib/utils/dates";
import type { Quotation, QuotationStatus } from "@/types/database";

export type QuotationRow = Quotation & {
  leads: { id: string; business_name: string; city_state: string | null; call_status: string } | null;
};

type EditableStatus = Exclude<QuotationStatus, "superseded">;

const EDITABLE_STATUSES: readonly EditableStatus[] = ["draft", "sent", "accepted", "rejected", "expired"];

const STATUS_VARIANT: Record<QuotationStatus, "slate" | "blue" | "green" | "red" | "amber" | "navy"> = {
  draft: "slate",
  sent: "blue",
  accepted: "green",
  rejected: "red",
  expired: "amber",
  superseded: "navy",
};

export function QuotationsTable({ quotations }: { quotations: QuotationRow[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);

  function onStatusChange(q: QuotationRow, status: EditableStatus) {
    if (status === q.status) return;
    setBusyId(q.id);
    startTransition(async () => {
      try {
        const res = await updateQuotationStatus(q.id, status);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(`${q.reference_number} marked ${status}`);
        router.refresh();
      } catch {
        toast.error("Could not update status. Please try again.");
      } finally {
        setBusyId(null);
      }
    });
  }

  return (
    <Card className="overflow-hidden p-0">
      <ul className="divide-y divide-border md:hidden">
        {quotations.map((q) => {
          const locked = q.status === "superseded";
          return (
            <li key={q.id} className="space-y-3 p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-navy-900">{q.reference_number}</p>
                  {q.leads ? (
                    <Link
                      href={`/leads?lead=${q.leads.id}`}
                      className="mt-0.5 block truncate text-sm text-slate-700 hover:text-accent-strong hover:underline"
                    >
                      {q.leads.business_name}
                    </Link>
                  ) : (
                    <p className="mt-0.5 text-sm text-muted-foreground">—</p>
                  )}
                  <p className="mt-1 text-base font-bold tabular-nums text-navy-900">{formatINR(q.amount_inr)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Created {formatDateIST(q.created_at)}
                    {q.validity_date ? ` · valid ${formatDateIST(q.validity_date)}` : ""}
                  </p>
                </div>
                <Badge variant={q.is_active ? "teal" : "slate"}>{q.is_active ? "Active" : "Inactive"}</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {locked ? (
                  <Badge variant={STATUS_VARIANT[q.status]}>superseded</Badge>
                ) : (
                  <Select
                    value={q.status}
                    onValueChange={(v) => onStatusChange(q, v as EditableStatus)}
                    disabled={busyId === q.id}
                  >
                    <SelectTrigger className="h-10 min-w-[8rem] flex-1" aria-label={`Status for ${q.reference_number}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {EDITABLE_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <Button asChild size="sm" variant="outline" className="min-h-10 flex-1">
                  <Link href={`/quotations/${q.id}`}>
                    <Printer /> View / print
                  </Link>
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Reference</TableHead>
              <TableHead>Business</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Valid until</TableHead>
              <TableHead>Active</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {quotations.map((q) => {
              const locked = q.status === "superseded";
              return (
                <TableRow key={q.id}>
                  <TableCell className="whitespace-nowrap font-medium text-navy-900">{q.reference_number}</TableCell>
                  <TableCell className="max-w-[16rem] font-medium">
                    {q.leads ? (
                      <Link
                        href={`/leads?lead=${q.leads.id}`}
                        className="block truncate text-navy-900 hover:text-accent-strong hover:underline"
                      >
                        {q.leads.business_name}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(q.amount_inr)}</TableCell>
                  <TableCell>
                    {locked ? (
                      <Badge variant={STATUS_VARIANT[q.status]}>superseded</Badge>
                    ) : (
                      <Select
                        value={q.status}
                        onValueChange={(v) => onStatusChange(q, v as EditableStatus)}
                        disabled={busyId === q.id}
                      >
                        <SelectTrigger className="h-8 w-32" aria-label={`Status for ${q.reference_number}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {EDITABLE_STATUSES.map((s) => (
                            <SelectItem key={s} value={s}>
                              {s}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-slate-700">{formatDateIST(q.validity_date)}</TableCell>
                  <TableCell>
                    <Badge variant={q.is_active ? "teal" : "slate"}>{q.is_active ? "Active" : "Inactive"}</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-slate-700">{formatDateIST(q.created_at)}</TableCell>
                  <TableCell className="text-right">
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/quotations/${q.id}`}>
                        <Printer /> View / print
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}
