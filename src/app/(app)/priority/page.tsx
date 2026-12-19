import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Filter } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { LeadWorkTable } from "@/components/common/lead-work-table";
import { PageHeader } from "@/components/common/page-header";
import { TableSkeleton } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMembership } from "@/lib/auth/session";
import { getPriorityLeads } from "@/lib/leads/queries";
import { prioritySortKey } from "@/lib/leads/status";

export const metadata: Metadata = { title: "Priority leads" };

export default function PriorityPage() {
  return (
    <>
      <PageHeader
        title="Priority leads"
        description="Qualified daily opportunities: due follow-ups, interested clients and quote requests. Unverified maintenance decision-makers stay in the research queue."
        actions={
          <Button asChild variant="outline">
            <Link href="/leads">All leads</Link>
          </Button>
        }
      />
      <Suspense fallback={<TableSkeleton />}>
        <PriorityContent />
      </Suspense>
    </>
  );
}

async function PriorityContent() {
  const { user, membership } = await requireMembership();
  const assignedTo = membership.role === "SALES" ? user.id : undefined;
  const leads = await getPriorityLeads(membership.workspace_id, 100, assignedTo);

  if (leads.length === 0) {
    return (
      <EmptyState
        icon={Filter}
        title="No priority leads"
        description="Uncalled, retry and due follow-up leads appear here. Handled leads drop off automatically."
        action={
          <Button asChild variant="accent">
            <Link href="/leads">Go to leads</Link>
          </Button>
        }
      />
    );
  }

  const dueNow = leads.filter((l) => {
    const key = prioritySortKey(l.call_status, l.next_followup_at);
    return key === 1 || key === 2 || l.call_status === "Follow-up";
  });
  const retry = leads.filter((l) => l.call_status === "No answer" && !dueNow.includes(l));
  const fresh = leads.filter((l) => l.call_status === "Not called" && !dueNow.includes(l));

  const sections = [
    { key: "due", title: "Due now", description: "Follow-ups overdue or due today that still need a call.", leads: dueNow },
    { key: "retry", title: "Retry", description: "No-answer leads that have not been handled today.", leads: retry },
    { key: "fresh", title: "Not called", description: "Fresh leads still waiting for the first call.", leads: fresh },
  ].filter((s) => s.leads.length > 0);

  return (
    <div className="space-y-5">
      {sections.map((s) => (
        <Card key={s.key}>
          <CardHeader>
            <CardTitle>
              {s.title} <span className="text-sm font-medium text-muted-foreground">({s.leads.length})</span>
            </CardTitle>
            <CardDescription>{s.description}</CardDescription>
          </CardHeader>
          <CardContent className="px-0 pb-2">
            <LeadWorkTable leads={s.leads} showPrice missingFollowupText="No date" />
          </CardContent>
        </Card>
      ))}
      {leads.length >= 100 ? (
        <p className="text-xs text-muted-foreground">Showing the top 100 leads by priority.</p>
      ) : null}
    </div>
  );
}
