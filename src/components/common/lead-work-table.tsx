import Link from "next/link";
import { CallStatusBadge, PriorityBadge } from "@/components/common/lead-badges";
import { FollowupLabel } from "@/components/common/followup-label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { deriveNextAction } from "@/lib/leads/status";
import { formatINR } from "@/lib/utils/currency";
import { formatPhoneDisplay, telHref } from "@/lib/utils/phone";
import type { Lead } from "@/types/database";

export type WorkLead = Pick<
  Lead,
  "id" | "business_name" | "city_state" | "public_phone" | "call_status" | "next_followup_at" | "source_caller"
> &
  Partial<Pick<Lead, "starting_price_inr" | "location">>;

/** Read-only work list used by Priority and Follow-ups. Business names open the lead detail drawer. */
export function LeadWorkTable({
  leads,
  showPrice = false,
  missingFollowupText = "—",
}: {
  leads: WorkLead[];
  showPrice?: boolean;
  missingFollowupText?: string;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Business</TableHead>
          <TableHead>City / State</TableHead>
          {showPrice ? <TableHead>Starting price</TableHead> : null}
          <TableHead>Phone</TableHead>
          <TableHead>Call status</TableHead>
          <TableHead>Priority</TableHead>
          <TableHead>Next action</TableHead>
          <TableHead>Next follow-up</TableHead>
          <TableHead>Caller</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {leads.map((l) => {
          const tel = telHref(l.public_phone);
          return (
            <TableRow key={l.id}>
              <TableCell className="max-w-[16rem] font-semibold">
                <Link
                  href={`/leads?lead=${l.id}`}
                  className="block truncate text-navy-900 hover:text-accent-strong hover:underline"
                >
                  {l.business_name}
                </Link>
              </TableCell>
              <TableCell className="text-slate-700">{l.city_state ?? "—"}</TableCell>
              {showPrice ? <TableCell className="tabular-nums">{formatINR(l.starting_price_inr)}</TableCell> : null}
              <TableCell className="whitespace-nowrap">
                {tel ? (
                  <a href={tel} className="text-accent-strong hover:underline">
                    {formatPhoneDisplay(l.public_phone)}
                  </a>
                ) : (
                  <span className="text-muted-foreground">{l.public_phone ? formatPhoneDisplay(l.public_phone) : "—"}</span>
                )}
              </TableCell>
              <TableCell>
                <CallStatusBadge status={l.call_status} />
              </TableCell>
              <TableCell>
                <PriorityBadge status={l.call_status} followup={l.next_followup_at} />
              </TableCell>
              <TableCell className="min-w-[12rem] text-slate-700">
                {deriveNextAction(l.call_status, l.next_followup_at)}
              </TableCell>
              <TableCell>
                <FollowupLabel date={l.next_followup_at} showRelative missingText={missingFollowupText} />
              </TableCell>
              <TableCell className="text-slate-700">{l.source_caller ?? "—"}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
