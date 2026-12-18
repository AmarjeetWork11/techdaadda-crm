import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Activity } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { TableSkeleton } from "@/components/common/skeletons";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireMembership } from "@/lib/auth/session";
import { listActivities, listMembers } from "@/lib/leads/queries";
import { describeActivity, humanizeAction } from "@/lib/leads/activity";
import { formatDateTimeIST } from "@/lib/utils/dates";
import type { LeadActivity } from "@/types/database";

export const metadata: Metadata = { title: "Activity" };

type ActivityRow = LeadActivity & { leads: { id: string; business_name: string } | { id: string; business_name: string }[] | null };

export default function ActivityPage() {
  return (
    <>
      <PageHeader title="Activity" description="Latest 100 recorded actions. Times shown in IST." />
      <Suspense fallback={<TableSkeleton />}>
        <ActivityContent />
      </Suspense>
    </>
  );
}

async function ActivityContent() {
  const { membership } = await requireMembership();
  const [activities, members] = await Promise.all([
    listActivities(membership.workspace_id, 100),
    listMembers(membership.workspace_id),
  ]);

  if (activities.length === 0) {
    return (
      <EmptyState
        icon={Activity}
        title="No activity yet"
        description="Calls, status changes, quotes and payments are recorded here as your team works."
      />
    );
  }

  const names = new Map(members.map((m) => [m.user_id, m.display_name]));

  return (
    <Card className="overflow-hidden p-0">
      <ul className="divide-y divide-border md:hidden">
        {(activities as ActivityRow[]).map((a) => {
          const lead = Array.isArray(a.leads) ? a.leads[0] : a.leads;
          const detail = describeActivity(a);
          return (
            <li key={a.id} className="space-y-2 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="navy">{humanizeAction(a.action_type)}</Badge>
                <span className="text-xs text-muted-foreground">{formatDateTimeIST(a.created_at)}</span>
              </div>
              {lead ? (
                <Link href={`/leads?lead=${lead.id}`} className="block font-semibold text-navy-900 hover:text-accent-strong hover:underline">
                  {lead.business_name}
                </Link>
              ) : (
                <p className="font-semibold text-muted-foreground">—</p>
              )}
              <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{detail || "—"}</p>
              <p className="text-xs text-muted-foreground">by {names.get(a.actor_user_id) ?? "Unknown user"}</p>
            </li>
          );
        })}
      </ul>

      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When (IST)</TableHead>
              <TableHead>Lead</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Details</TableHead>
              <TableHead>By</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(activities as ActivityRow[]).map((a) => {
              const lead = Array.isArray(a.leads) ? a.leads[0] : a.leads;
              const detail = describeActivity(a);
              return (
                <TableRow key={a.id}>
                  <TableCell className="whitespace-nowrap text-slate-700">{formatDateTimeIST(a.created_at)}</TableCell>
                  <TableCell className="max-w-[16rem] font-medium">
                    {lead ? (
                      <Link href={`/leads?lead=${lead.id}`} className="block truncate text-navy-900 hover:text-accent-strong hover:underline">
                        {lead.business_name}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="navy">{humanizeAction(a.action_type)}</Badge>
                  </TableCell>
                  <TableCell className="min-w-[14rem] max-w-[28rem] whitespace-pre-wrap break-words text-slate-700">
                    {detail || "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-slate-700">{names.get(a.actor_user_id) ?? "Unknown user"}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}
