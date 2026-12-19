import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Search } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { TableSkeleton } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { requireMembership } from "@/lib/auth/session";
import { getResearchQueue } from "@/lib/leads/today-queries";

export const metadata: Metadata = { title: "Research queue" };
export const dynamic = "force-dynamic";

export default function ResearchPage() {
  return (
    <>
      <PageHeader
        title="Research and qualification"
        description="Maintenance leads without a verified decision-maker route. After verification they can enter Maintenance today."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href="/maintenance-today">Maintenance today</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/maintenance-leads">All maintenance leads</Link>
            </Button>
          </div>
        }
      />
      <Suspense fallback={<TableSkeleton />}>
        <ResearchContent />
      </Suspense>
    </>
  );
}

async function ResearchContent() {
  const { user, membership } = await requireMembership();
  const leads = await getResearchQueue(
    membership.workspace_id,
    membership.role === "SALES" ? user.id : null,
    80,
  );
  if (leads.length === 0) {
    return (
      <EmptyState
        icon={Search}
        title="Research queue is clear"
        description="Leads appear here until a decision-maker route is verified."
        action={
          <Button asChild variant="outline">
            <Link href="/maintenance-today">Open maintenance today</Link>
          </Button>
        }
      />
    );
  }
  return (
    <ul className="divide-y divide-border rounded-md border border-border bg-card">
      {leads.map((lead) => (
        <li key={lead.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
          <div>
            <p className="font-semibold">{lead.business_name}</p>
            <p className="text-xs text-muted-foreground">
              {lead.category ?? "Maintenance"} · {lead.qualification_status ?? "Decision-maker access unconfirmed"}
            </p>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href={`/maintenance-leads?lead=${lead.id}`}>Open lead</Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}
