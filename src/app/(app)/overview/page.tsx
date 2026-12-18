import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Users } from "lucide-react";
import { PipelineChart, StateChart } from "@/components/charts/pipeline-chart";
import { CallStatusBadge, PriorityBadge } from "@/components/common/lead-badges";
import { EmptyState } from "@/components/common/empty-state";
import { FollowupLabel } from "@/components/common/followup-label";
import { PageHeader } from "@/components/common/page-header";
import { CardGridSkeleton } from "@/components/common/skeletons";
import { StatCard } from "@/components/common/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireMembership } from "@/lib/auth/session";
import {
  getDashboardKpis,
  getFollowUpGroups,
  getLeadsByState,
  getPipelineBreakdown,
  getPriorityLeads,
} from "@/lib/leads/queries";
import { CALL_STATUSES, deriveNextAction } from "@/lib/leads/status";
import { formatINR } from "@/lib/utils/currency";
import { formatDateIST, todayIST } from "@/lib/utils/dates";

export const metadata: Metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

export default function OverviewPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <PageHeader title="Overview" description="Loading live workspace numbers…" />
          <CardGridSkeleton count={16} />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <OverviewContent />
    </Suspense>
  );
}

async function OverviewContent() {
  const { membership } = await requireMembership();
  const workspaceId = membership.workspace_id;
  const todayLabel = formatDateIST(todayIST());

  const [kpis, breakdown, byState, priority, followUps] = await Promise.all([
    getDashboardKpis(workspaceId),
    getPipelineBreakdown(workspaceId),
    getLeadsByState(workspaceId),
    getPriorityLeads(workspaceId, 8),
    getFollowUpGroups(workspaceId),
  ]);

  const header = (
    <PageHeader
      title="Overview"
      description={`Live numbers from your workspace · ${todayLabel} (IST)`}
      actions={
        <Button asChild variant="accent">
          <Link href="/leads">
            <Users /> Open leads
          </Link>
        </Button>
      }
    />
  );

  if (kpis.total_active === 0) {
    return (
      <>
        {header}
        <EmptyState
          icon={Users}
          title="No leads yet"
          description={
            membership.role === "ADMIN"
              ? "Import your spreadsheet as CSV or add your first lead to start tracking calls, quotes and payments."
              : "No leads are in the workspace yet. Ask an admin to import or assign leads to you."
          }
          action={
            <>
              <Button asChild variant="accent">
                <Link href="/leads">Add a lead</Link>
              </Button>
              {membership.role === "ADMIN" ? (
                <Button asChild variant="outline">
                  <Link href="/import">Import CSV</Link>
                </Button>
              ) : null}
            </>
          }
        />
      </>
    );
  }

  const pipelineData = CALL_STATUSES.map((s) => ({ name: s, value: breakdown[s] ?? 0 })).filter(
    (d) => d.value > 0,
  );
  const callPct =
    kpis.daily_call_target > 0 ? Math.min(100, Math.round((kpis.today_calls / kpis.daily_call_target) * 100)) : null;
  const dueNow = [...followUps.overdue, ...followUps.today].slice(0, 8);
  const dueNowTotal = followUps.overdue.length + followUps.today.length;

  return (
    <div className="space-y-6">
      {header}
      <section aria-label="Daily call progress">
        <Card className="p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Daily call progress</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-navy-900">
                {kpis.today_calls}
                <span className="text-base font-medium text-muted-foreground">
                  {" "}
                  / {kpis.daily_call_target} calls today
                </span>
              </p>
            </div>
            <p className="text-sm text-muted-foreground">
              {callPct === null ? "No daily target set" : `${callPct}% of target`}
            </p>
          </div>
          {callPct !== null ? (
            <div
              className="mt-3 h-2.5 overflow-hidden rounded-full bg-navy-50"
              role="progressbar"
              aria-valuenow={kpis.today_calls}
              aria-valuemin={0}
              aria-valuemax={kpis.daily_call_target}
              aria-label="Calls logged today"
            >
              <div className="h-full rounded-full bg-accent" style={{ width: `${callPct}%` }} />
            </div>
          ) : null}
        </Card>
      </section>

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        <StatCard label="Total active leads" value={kpis.total_active} href="/leads" />
        <StatCard label="Today's calls" value={kpis.today_calls} hint="Calls and status changes today" />
        <StatCard label="Not called" value={kpis.not_called} href="/leads?status=Not%20called" />
        <StatCard label="Interested" value={kpis.interested} tone="red" href="/leads?status=Interested" />
        <StatCard label="Management call" value={kpis.management_call} href="/leads?status=Management%20call" />
        <StatCard label="Pending quotes" value={kpis.pending_quotations} hint="Draft or sent" href="/quotations" />
        <StatCard
          label="Follow-ups due today"
          value={kpis.followups_due_today}
          tone={kpis.followups_due_today > 0 ? "amber" : "default"}
          href="/leads?due=today"
        />
        <StatCard
          label="Overdue follow-ups"
          value={kpis.followups_overdue}
          tone={kpis.followups_overdue > 0 ? "red" : "default"}
          href="/leads?due=overdue"
        />
        <StatCard label="Won" value={kpis.won} tone="green" href="/leads?status=Won" />
        <StatCard label="Lost" value={kpis.lost} href="/leads?status=Lost" />
        <StatCard label="Do not contact" value={kpis.do_not_contact} href="/leads?status=Do%20not%20contact" />
        <StatCard label="Quoted amount" value={formatINR(kpis.quoted_amount)} hint="Active sent / accepted quotes" />
        <StatCard label="Received" value={formatINR(kpis.received_payments)} tone="green" hint="Non-voided payments" />
        <StatCard label="Outstanding" value={formatINR(kpis.outstanding)} tone={kpis.outstanding > 0 ? "amber" : "default"} hint="Accepted quotes less payments" />
        <StatCard
          label="Conversion rate"
          value={kpis.conversion_rate === null ? "—" : `${(kpis.conversion_rate * 100).toFixed(1)}%`}
          hint={`${kpis.won} won of ${kpis.touched_leads} contacted`}
        />
        <StatCard
          label="Remaining lead target"
          value={kpis.remaining_lead_target}
          hint={`Target ${kpis.lead_target} · ${kpis.total_active} active`}
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-2" aria-label="Charts">
        <Card>
          <CardHeader>
            <CardTitle>Pipeline by call status</CardTitle>
            <CardDescription>Active leads only</CardDescription>
          </CardHeader>
          <CardContent>
            {pipelineData.length > 0 ? (
              <PipelineChart data={pipelineData} />
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">No status data yet.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Leads by state</CardTitle>
            <CardDescription>Top 12 · uses City / State when state is blank</CardDescription>
          </CardHeader>
          <CardContent>
            {byState.length > 0 ? (
              <StateChart data={byState} />
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">No location data yet.</p>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 lg:grid-cols-2" aria-label="Action lists">
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-2">
            <div>
              <CardTitle>Hot &amp; priority leads</CardTitle>
              <CardDescription>Interested first, then due pipeline work</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/priority">
                All <ArrowRight />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {priority.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Nothing needs attention right now.</p>
            ) : (
              <ul className="divide-y divide-border">
                {priority.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <Link
                        href={`/leads?lead=${l.id}`}
                        className="block truncate text-sm font-semibold text-navy-900 hover:text-accent-strong hover:underline"
                      >
                        {l.business_name}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {deriveNextAction(l.call_status, l.next_followup_at)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <PriorityBadge status={l.call_status} followup={l.next_followup_at} />
                      <CallStatusBadge status={l.call_status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between gap-2">
            <div>
              <CardTitle>Follow-ups due</CardTitle>
              <CardDescription>
                {dueNowTotal === 0
                  ? "Nothing overdue or due today"
                  : `${followUps.overdue.length} overdue · ${followUps.today.length} due today`}
              </CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/follow-ups">
                All <ArrowRight />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {dueNow.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">You&apos;re clear for today.</p>
            ) : (
              <ul className="divide-y divide-border">
                {dueNow.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <Link
                        href={`/leads?lead=${l.id}`}
                        className="block truncate text-sm font-semibold text-navy-900 hover:text-accent-strong hover:underline"
                      >
                        {l.business_name}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">{l.city_state ?? "—"}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <FollowupLabel date={l.next_followup_at} showRelative className="text-xs" />
                      <CallStatusBadge status={l.call_status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {dueNowTotal > dueNow.length ? (
              <p className="pt-2 text-xs text-muted-foreground">
                +{dueNowTotal - dueNow.length} more on the follow-ups page.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
