"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Ban } from "lucide-react";
import { toast } from "sonner";
import { voidPayment } from "@/app/actions/payments";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatINR } from "@/lib/utils/currency";
import { formatDateIST } from "@/lib/utils/dates";
import type { Payment } from "@/types/database";

export type PaymentRow = Payment & { leads: { id: string; business_name: string } | null };

export function PaymentsTable({ payments }: { payments: PaymentRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [target, setTarget] = useState<PaymentRow | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  function close() {
    setTarget(null);
    setReason("");
    setError(null);
  }

  function onVoid() {
    if (!target) return;
    setError(null);
    startTransition(async () => {
      try {
        const res = await voidPayment(target.id, reason.trim() || undefined);
        if (!res.ok) {
          setError(res.error);
          toast.error(res.error);
          return;
        }
        toast.success("Payment voided");
        close();
        router.refresh();
      } catch {
        const message = "Could not void the payment. Please try again.";
        setError(message);
        toast.error(message);
      }
    });
  }

  return (
    <>
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Business</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Paid on</TableHead>
              <TableHead>Method</TableHead>
              <TableHead>Reference</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {payments.map((p) => {
              const voided = Boolean(p.voided_at);
              return (
                <TableRow key={p.id} className={voided ? "text-muted-foreground" : undefined}>
                  <TableCell className="max-w-[16rem] font-medium">
                    {p.leads ? (
                      <Link
                        href={`/leads?lead=${p.leads.id}`}
                        className="block truncate text-navy-900 hover:text-accent-strong hover:underline"
                      >
                        {p.leads.business_name}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className={`whitespace-nowrap text-right tabular-nums ${voided ? "line-through" : ""}`}>
                    {formatINR(p.amount_inr)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDateIST(p.paid_at)}</TableCell>
                  <TableCell>{p.method ?? "—"}</TableCell>
                  <TableCell className="max-w-[12rem] truncate">{p.reference ?? "—"}</TableCell>
                  <TableCell>
                    {voided ? (
                      <Badge variant="red" title={p.void_reason ?? undefined}>
                        Voided
                      </Badge>
                    ) : (
                      <Badge variant="green">Received</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {voided ? (
                      <span className="text-xs">{p.void_reason ?? ""}</span>
                    ) : (
                      <Button type="button" size="sm" variant="outline" onClick={() => setTarget(p)}>
                        <Ban /> Void
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      <AlertDialog open={target !== null} onOpenChange={(o) => (o ? undefined : close())}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Void this payment?</AlertDialogTitle>
            <AlertDialogDescription>
              {target
                ? `${formatINR(target.amount_inr)} from ${target.leads?.business_name ?? "this lead"} will be excluded from totals. The record is kept for audit and cannot be un-voided.`
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="void-reason">Reason</Label>
            <Textarea
              id="void-reason"
              rows={2}
              maxLength={500}
              placeholder="e.g. Entered against the wrong lead"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={pending}
            />
          </div>
          {error ? (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button type="button" variant="destructive" disabled={pending} onClick={onVoid}>
              {pending ? "Voiding…" : "Void payment"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
