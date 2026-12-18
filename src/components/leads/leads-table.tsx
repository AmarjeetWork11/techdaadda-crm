"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { deleteLead, updateLead } from "@/app/actions/leads";
import { FollowupLabel } from "@/components/common/followup-label";
import { PriorityBadge } from "@/components/common/lead-badges";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { buildLeadsHref, type LeadUrlState } from "@/lib/leads/search-params";
import { CALL_STATUSES, deriveNextAction, type CallStatus } from "@/lib/leads/status";
import { formatINR } from "@/lib/utils/currency";
import { formatPhoneDisplay, telHref } from "@/lib/utils/phone";
import type { Lead } from "@/types/database";

export type LeadRow = Pick<
  Lead,
  | "id"
  | "business_name"
  | "city_state"
  | "location"
  | "starting_price_inr"
  | "public_phone"
  | "call_status"
  | "assigned_to"
  | "source_caller"
  | "next_followup_at"
  | "version"
  | "archived_at"
>;

const PIPELINE_NEEDS_DATE: readonly string[] = ["Management call", "Quote requested", "Quote sent", "Follow-up"];

interface LeadsTableProps {
  leads: LeadRow[];
  total: number;
  state: LeadUrlState;
  memberNames: Record<string, string>;
  currentUserId: string;
  isAdmin: boolean;
  /** When set, opens the drawer without a full list refetch. */
  onOpenLead?: (id: string) => void;
  onDeleted?: (id: string) => void;
}

export function LeadsTable({
  leads,
  total,
  state,
  memberNames,
  currentUserId,
  isAdmin,
  onOpenLead,
  onDeleted,
}: LeadsTableProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LeadRow | null>(null);
  // Optimistic patches keyed by lead id; a patch only wins while it is newer than the server row.
  const [patches, setPatches] = useState<Record<string, { call_status: CallStatus; version: number }>>({});

  const pageCount = Math.max(1, Math.ceil(total / state.pageSize));
  const from = total === 0 ? 0 : (state.page - 1) * state.pageSize + 1;
  const to = Math.min(total, state.page * state.pageSize);

  function changeStatus(lead: LeadRow, next: CallStatus) {
    if (next === lead.call_status) return;
    setSavingId(lead.id);
    startTransition(async () => {
      const res = await updateLead({ id: lead.id, version: lead.version, call_status: next });
      setSavingId(null);
      if (!res.ok) {
        toast.error(res.error);
        router.refresh();
        return;
      }
      setPatches((p) => ({ ...p, [lead.id]: { call_status: res.data.call_status, version: res.data.version } }));
      toast.success(`${lead.business_name}: ${next}`);
      router.refresh();
    });
  }

  function openLead(id: string) {
    if (onOpenLead) onOpenLead(id);
    else router.push(buildLeadsHref(state, {}, id), { scroll: false });
  }

  function confirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setSavingId(target.id);
    startTransition(async () => {
      const res = await deleteLead(target.id);
      setSavingId(null);
      setDeleteTarget(null);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Moved ${res.data.business_name} to trash`);
      if (onDeleted) onDeleted(target.id);
      else router.refresh();
    });
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      {/* Mobile cards */}
      <ul className="divide-y divide-border md:hidden">
        {leads.map((row) => {
          const patch = patches[row.id];
          const lead = patch && patch.version > row.version ? { ...row, ...patch } : row;
          const canEdit = isAdmin || lead.assigned_to === currentUserId;
          const tel = telHref(lead.public_phone);
          const caller = lead.source_caller ?? (lead.assigned_to ? memberNames[lead.assigned_to] : null);
          return (
            <li key={lead.id} className="p-3.5">
              <button
                type="button"
                onClick={() => openLead(lead.id)}
                className="w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <p className="text-[15px] font-semibold leading-snug text-navy-900">{lead.business_name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {[lead.city_state, lead.location].filter(Boolean).join(" · ") || "No location"}
                </p>
              </button>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <PriorityBadge status={lead.call_status} followup={lead.next_followup_at} />
                {canEdit && !lead.archived_at ? (
                  <Select
                    value={lead.call_status}
                    onValueChange={(v) => changeStatus(lead, v as CallStatus)}
                    disabled={savingId === lead.id}
                  >
                    <SelectTrigger className="h-9 min-w-[9.5rem] flex-1 text-xs sm:flex-none" aria-label={`Call status for ${lead.business_name}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CALL_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <span className="text-xs">{lead.call_status}</span>
                )}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {tel ? (
                  <a
                    href={tel}
                    className="inline-flex min-h-10 flex-1 items-center justify-center rounded-md bg-navy-900 px-3 text-sm font-semibold text-white"
                  >
                    Call {formatPhoneDisplay(lead.public_phone)}
                  </a>
                ) : null}
                <Button type="button" variant="outline" className="min-h-10 flex-1" onClick={() => openLead(lead.id)}>
                  Open
                </Button>
                {isAdmin ? (
                  <button
                    type="button"
                    className="min-h-10 px-2 text-xs font-semibold text-red-700"
                    onClick={() => setDeleteTarget(lead)}
                    disabled={savingId === lead.id}
                  >
                    Delete
                  </button>
                ) : null}
              </div>
              <p className="mt-2 text-xs text-slate-600">
                {formatINR(lead.starting_price_inr)} · {caller ?? "Unassigned"} ·{" "}
                <FollowupLabel date={lead.next_followup_at} missingText="No follow-up" />
              </p>
            </li>
          );
        })}
      </ul>

      <div className="hidden md:block">
      <Table>
        <TableHeader>
          <TableRow className="bg-surface/80 hover:bg-surface/80">
            <TableHead>Business</TableHead>
            <TableHead>City / State</TableHead>
            <TableHead>Location</TableHead>
            <TableHead className="text-right">Starting price</TableHead>
            <TableHead>Phone</TableHead>
            <TableHead>Call status</TableHead>
            <TableHead>Priority</TableHead>
            <TableHead>Next action</TableHead>
            <TableHead>Next follow-up</TableHead>
            <TableHead>Caller</TableHead>
            {isAdmin ? <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {leads.map((row) => {
            const patch = patches[row.id];
            const lead = patch && patch.version > row.version ? { ...row, ...patch } : row;
            const canEdit = isAdmin || lead.assigned_to === currentUserId;
            const tel = telHref(lead.public_phone);
            const missingDate = !lead.next_followup_at && PIPELINE_NEEDS_DATE.includes(lead.call_status);
            const caller = lead.source_caller ?? (lead.assigned_to ? memberNames[lead.assigned_to] : null);
            return (
              <TableRow key={lead.id} className={lead.archived_at ? "opacity-70" : "hover:bg-navy-50/40"}>
                <TableCell className="max-w-[15rem] font-semibold">
                  <button
                    type="button"
                    onClick={() => openLead(lead.id)}
                    className="block max-w-full truncate text-left text-navy-900 hover:text-accent-strong hover:underline"
                    title={lead.business_name}
                  >
                    {lead.business_name}
                  </button>
                  {lead.archived_at ? <Badge variant="slate" className="mt-1">Archived</Badge> : null}
                </TableCell>
                <TableCell className="text-slate-700">{lead.city_state ?? "—"}</TableCell>
                <TableCell className="max-w-[12rem] truncate text-slate-700" title={lead.location ?? undefined}>
                  {lead.location ?? "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatINR(lead.starting_price_inr)}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {tel ? (
                    <a href={tel} className="text-accent-strong hover:underline">
                      {formatPhoneDisplay(lead.public_phone)}
                    </a>
                  ) : lead.public_phone ? (
                    <span className="text-slate-700">{formatPhoneDisplay(lead.public_phone)}</span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="min-w-[10.5rem]">
                  {canEdit && !lead.archived_at ? (
                    <Select
                      value={lead.call_status}
                      onValueChange={(v) => changeStatus(lead, v as CallStatus)}
                      disabled={savingId === lead.id}
                    >
                      <SelectTrigger className="h-8 text-xs" aria-label={`Call status for ${lead.business_name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CALL_STATUSES.map((s) => (
                          <SelectItem key={s} value={s}>{s}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <span className="text-sm">{lead.call_status}</span>
                  )}
                </TableCell>
                <TableCell>
                  <PriorityBadge status={lead.call_status} followup={lead.next_followup_at} />
                </TableCell>
                <TableCell className="min-w-[12rem] text-slate-700">
                  {deriveNextAction(lead.call_status, lead.next_followup_at)}
                </TableCell>
                <TableCell>
                  {missingDate ? (
                    <button
                      type="button"
                      onClick={() => openLead(lead.id)}
                      className="text-xs font-semibold text-amber-800 hover:underline"
                    >
                      Set a follow-up date
                    </button>
                  ) : (
                    <FollowupLabel date={lead.next_followup_at} />
                  )}
                </TableCell>
                <TableCell className="text-slate-700">{caller ?? "—"}</TableCell>
                {isAdmin ? (
                  <TableCell>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 text-red-700 hover:bg-red-50 hover:text-red-800"
                      aria-label={`Delete ${lead.business_name}`}
                      onClick={() => setDeleteTarget(lead)}
                      disabled={savingId === lead.id}
                    >
                      <Trash2 />
                    </Button>
                  </TableCell>
                ) : null}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      </div>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move {deleteTarget?.business_name} to trash?</AlertDialogTitle>
            <AlertDialogDescription>
              The lead leaves active lists and goes to Deleted leads for 15 days. You can restore it there. After 15 days
              it is removed from the database automatically (quotes and payments go with it).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={savingId === deleteTarget?.id}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-red-800"
              disabled={savingId === deleteTarget?.id}
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
            >
              {savingId === deleteTarget?.id ? "Moving…" : "Move to trash"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="flex flex-col gap-2 border-t border-border bg-surface px-3 py-3 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <p className="text-center text-muted-foreground sm:text-left" aria-live="polite">
          {from}–{to} of {total} lead{total === 1 ? "" : "s"}
        </p>
        <nav className="grid grid-cols-[1fr_auto_1fr] items-center gap-2" aria-label="Pagination">
          <Button asChild variant="outline" size="sm" className={state.page <= 1 ? "pointer-events-none opacity-50" : undefined}>
            <Link
              href={buildLeadsHref(state, { page: state.page - 1 })}
              aria-disabled={state.page <= 1}
              tabIndex={state.page <= 1 ? -1 : undefined}
              className="justify-center"
            >
              <ChevronLeft /> <span className="sm:inline">Prev</span>
            </Link>
          </Button>
          <span className="px-1 text-center tabular-nums text-muted-foreground">
            {state.page}/{pageCount}
          </span>
          <Button asChild variant="outline" size="sm" className={state.page >= pageCount ? "pointer-events-none opacity-50" : undefined}>
            <Link
              href={buildLeadsHref(state, { page: state.page + 1 })}
              aria-disabled={state.page >= pageCount}
              tabIndex={state.page >= pageCount ? -1 : undefined}
              className="justify-center"
            >
              Next <ChevronRight />
            </Link>
          </Button>
        </nav>
      </div>
    </div>
  );
}
