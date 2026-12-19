import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AlertTriangle, CalendarClock, CalendarCheck } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { LeadWorkTable, type WorkLead } from "@/components/common/lead-work-table";
import { PageHeader } from "@/components/common/page-header";
import { TableSkeleton } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMembership } from "@/lib/auth/session";
import { getFollowUpGroups } from "@/lib/leads/queries";

export const metadata: Metadata = { title: "Maintenance follow-ups" };

export default function MaintenanceFollowUpsPage() {
  return (
    <>
      <PageHeader
        title="Maintenance follow-ups"
        description="Maintenance and automation leads with a scheduled follow-up date. Website follow-ups stay on Follow-ups."
        actions={
          <Button asChild variant="outline">
            <Link href="/maintenance-today">Maintenance today</Link>
          </Button>
        }
      />
      <Suspense fallback={<TableSkeleton />}>
        <MaintenanceFollowUpsContent />
      </Suspense>
    </>
  );
}

async function MaintenanceFollowUpsContent() {
  const { user, membership } = await requireMembership();
  const groups = await getFollowUpGroups(
    membership.workspace_id,
    membership.role === "SALES" ? user.id : undefined,
    "maintenance",
  );
  const total = groups.overdue.length + groups.today.length + groups.upcoming.length;

  if (total === 0) {
    return (
      <EmptyState
        icon={CalendarClock}
        title="No maintenance follow-ups"
        description="After a verified call, set a follow-up date and it will show up here."
        action={
          <Button asChild variant="accent">
            <Link href="/maintenance-today">Open maintenance today</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      {groups.overdue.length > 0 ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            <strong>{groups.overdue.length}</strong> follow-up{groups.overdue.length === 1 ? " is" : "s are"} overdue.
            Contact {groups.overdue.length === 1 ? "this lead" : "these leads"} first.
          </p>
        </div>
      ) : null}
      {groups.today.length > 0 ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <CalendarCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            <strong>{groups.today.length}</strong> follow-up{groups.today.length === 1 ? " is" : "s are"} due today.
          </p>
        </div>
      ) : null}

      <Group title="Overdue" description="Date has passed" leads={groups.overdue} emptyText="Nothing overdue." />
      <Group title="Due today" description="Scheduled for today (IST)" leads={groups.today} emptyText="Nothing due today." />
      <Group title="Upcoming" description="Scheduled for a later date" leads={groups.upcoming} emptyText="Nothing upcoming." />
      {total >= 500 ? <p className="text-xs text-muted-foreground">Showing the first 500 dated follow-ups.</p> : null}
    </div>
  );
}

function Group({
  title,
  description,
  leads,
  emptyText,
}: {
  title: string;
  description: string;
  leads: WorkLead[];
  emptyText: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {title} <span className="text-sm font-medium text-muted-foreground">({leads.length})</span>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="px-0 pb-2">
        {leads.length === 0 ? (
          <p className="px-5 pb-3 text-sm text-muted-foreground">{emptyText}</p>
        ) : (
          <LeadWorkTable leads={leads} openPath="/maintenance-leads" />
        )}
      </CardContent>
    </Card>
  );
}
