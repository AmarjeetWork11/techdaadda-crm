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
        description="Interested leads first, then pipeline follow-ups due now, then scheduled and uncalled leads. Closed leads are excluded."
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
  const { membership } = await requireMembership();
  const leads = await getPriorityLeads(membership.workspace_id, 100);

  if (leads.length === 0) {
    return (
      <EmptyState
        icon={Filter}
        title="No priority leads"
        description="Active leads will appear here once they exist and are not closed."
        action={
          <Button asChild variant="accent">
            <Link href="/leads">Go to leads</Link>
          </Button>
        }
      />
    );
  }

  const hot = leads.filter((l) => prioritySortKey(l.call_status, l.next_followup_at) === 1);
  const dueNow = leads.filter((l) => prioritySortKey(l.call_status, l.next_followup_at) === 2);
  const rest = leads.filter((l) => prioritySortKey(l.call_status, l.next_followup_at) > 2);

  const sections = [
    { key: "hot", title: "Hot — Interested", description: "Confirm scope and send a quote.", leads: hot },
    { key: "due", title: "Due now", description: "Pipeline leads with a follow-up that is overdue or due today.", leads: dueNow },
    { key: "rest", title: "Scheduled & other", description: "Future follow-ups, retries and uncalled leads.", leads: rest },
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
