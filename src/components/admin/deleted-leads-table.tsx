"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { permanentlyDeleteLead, restoreDeletedLead } from "@/app/actions/leads";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DELETED_LEAD_RETENTION_DAYS } from "@/lib/leads/constants";
import { formatINR } from "@/lib/utils/currency";
import { formatDateTimeIST } from "@/lib/utils/dates";
import { formatPhoneDisplay } from "@/lib/utils/phone";
import type { DeletedLeadRow } from "@/lib/leads/queries";

function daysLeft(deletedAt: string | null): number {
  if (!deletedAt) return 0;
  const purgeAt = new Date(deletedAt).getTime() + DELETED_LEAD_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  return Math.max(0, Math.ceil((purgeAt - Date.now()) / (24 * 60 * 60 * 1000)));
}

export function DeletedLeadsTable({
  leads,
  memberNames,
}: {
  leads: DeletedLeadRow[];
  memberNames: Record<string, string>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);

  function restore(lead: DeletedLeadRow) {
    setBusyId(lead.id);
    startTransition(async () => {
      const res = await restoreDeletedLead(lead.id);
      setBusyId(null);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Restored ${lead.business_name}`);
      router.refresh();
    });
  }

  function purgeNow(lead: DeletedLeadRow) {
    if (!window.confirm(`Permanently delete ${lead.business_name}? This cannot be undone.`)) return;
    setBusyId(lead.id);
    startTransition(async () => {
      const res = await permanentlyDeleteLead(lead.id);
      setBusyId(null);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Permanently deleted ${lead.business_name}`);
      router.refresh();
    });
  }

  if (leads.length === 0) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        Trash is empty. Deleted leads appear here for {DELETED_LEAD_RETENTION_DAYS} days, then are removed automatically.
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden p-0">
      <ul className="divide-y divide-border md:hidden">
        {leads.map((lead) => {
          const left = daysLeft(lead.deleted_at);
          const busy = pending && busyId === lead.id;
          return (
            <li key={lead.id} className="space-y-3 p-3.5">
              <div>
                <p className="font-semibold text-navy-900">{lead.business_name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {[lead.city_state, lead.category].filter(Boolean).join(" · ") || "No location"}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Deleted {formatDateTimeIST(lead.deleted_at)} · {left} day{left === 1 ? "" : "s"} left
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" className="min-h-10 flex-1" disabled={busy} onClick={() => restore(lead)}>
                  <RotateCcw /> Restore
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-10 flex-1 text-red-700"
                  disabled={busy}
                  onClick={() => purgeNow(lead)}
                >
                  <Trash2 /> Delete now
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
              <TableHead>Business</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>Deleted</TableHead>
              <TableHead>Purge in</TableHead>
              <TableHead>By</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {leads.map((lead) => {
              const left = daysLeft(lead.deleted_at);
              const busy = pending && busyId === lead.id;
              return (
                <TableRow key={lead.id}>
                  <TableCell className="font-semibold text-navy-900">
                    <div>
                      {lead.business_name}
                      <p className="text-xs font-normal text-muted-foreground">{lead.city_state ?? "—"}</p>
                    </div>
                  </TableCell>
                  <TableCell>{lead.call_status}</TableCell>
                  <TableCell>{lead.category ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {lead.public_phone ? formatPhoneDisplay(lead.public_phone) : "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-slate-700">
                    {formatDateTimeIST(lead.deleted_at)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={left <= 3 ? "red" : left <= 7 ? "amber" : "slate"}>
                      {left} day{left === 1 ? "" : "s"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-slate-700">
                    {lead.deleted_by ? (memberNames[lead.deleted_by] ?? "Admin") : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => restore(lead)}>
                        <RotateCcw /> Restore
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-red-700"
                        disabled={busy}
                        onClick={() => purgeNow(lead)}
                      >
                        <Trash2 /> Delete now
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
        Prices shown historically: {leads.filter((l) => l.starting_price_inr != null).length} with starting price · avg{" "}
        {formatINR(
          leads.reduce((s, l) => s + (l.starting_price_inr ?? 0), 0) /
            Math.max(1, leads.filter((l) => l.starting_price_inr != null).length),
        )}
      </p>
    </Card>
  );
}
