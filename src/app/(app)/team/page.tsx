import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Phone, TrendingUp, UserPlus, Users } from "lucide-react";
import { NicheAnalyticsPanel } from "@/components/admin/niche-analytics";
import { PageHeader } from "@/components/common/page-header";
import { PageSkeleton } from "@/components/common/skeletons";
import { StatCard } from "@/components/common/stat-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/session";
import { getNicheAnalytics, getTeamPerformance } from "@/lib/leads/queries";
import { formatDateIST, todayIST } from "@/lib/utils/dates";
import { cn } from "@/lib/utils/cn";

export const metadata: Metadata = { title: "Team & niches" };
export const dynamic = "force-dynamic";

export default function TeamPage() {
  return (
    <>
      <PageHeader
        title="Team & niches"
        description="Admin-only calling scorecard, niche analytics, and pitch guidance (Asia/Kolkata)."
      />
      <Suspense fallback={<PageSkeleton />}>
        <TeamContent />
      </Suspense>
    </>
  );
}

async function TeamContent() {
  const { membership } = await requireAdmin();
  const day = todayIST();
  const [snap, niches] = await Promise.all([
    getTeamPerformance(membership.workspace_id, day),
    getNicheAnalytics(membership.workspace_id),
  ]);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Calls today" value={snap.totals.callsToday} hint={`Target ${snap.dailyCallTarget}/person`} />
        <StatCard label="Leads created today" value={snap.totals.leadsCreatedToday} />
        <StatCard label="Status / follow-up updates" value={snap.totals.statusUpdatesToday} />
        <StatCard label="Active assigned leads" value={snap.totals.assignedActive} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="size-5 text-accent-strong" />
            {formatDateIST(snap.day)} · per teammate
          </CardTitle>
          <CardDescription>
            Calls = logged call outcomes. Leads created = records this person added. Assigned = active pipeline they own.
            Manage users in{" "}
            <Link href="/settings" className="font-semibold text-accent-strong hover:underline">
              Settings
            </Link>
            .
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Teammate</TableHead>
                <TableHead className="text-right">Calls today</TableHead>
                <TableHead className="text-right">Updates today</TableHead>
                <TableHead className="text-right">Leads created today</TableHead>
                <TableHead className="text-right">Leads created (all)</TableHead>
                <TableHead className="text-right">Assigned active</TableHead>
                <TableHead className="text-right">Interested</TableHead>
                <TableHead className="text-right">Won</TableHead>
                <TableHead className="text-right">Vs call target</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {snap.members.map((m) => {
                const pct =
                  snap.dailyCallTarget > 0
                    ? Math.round((m.callsToday / snap.dailyCallTarget) * 100)
                    : null;
                return (
                  <TableRow key={m.userId}>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-navy-900">{m.displayName}</span>
                        <Badge variant={m.role === "ADMIN" ? "teal" : "navy"}>{m.role}</Badge>
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{m.callsToday}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.statusUpdatesToday}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.leadsCreatedToday}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.leadsCreatedTotal}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.assignedActive}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.interestedAssigned}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.wonAssigned}</TableCell>
                    <TableCell className="text-right">
                      {pct === null ? (
                        "—"
                      ) : (
                        <span
                          className={cn(
                            "tabular-nums font-semibold",
                            pct >= 100 ? "text-green-700" : pct >= 50 ? "text-amber-800" : "text-red-700",
                          )}
                        >
                          {pct}%
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        <HintCard
          icon={Phone}
          title="Calls"
          body="Counted when someone uses Log call with an outcome. Opening a lead page does not count."
        />
        <HintCard
          icon={UserPlus}
          title="Leads created"
          body="Leads this person added (manual add or import attributed to their Auth user as created_by)."
        />
        <HintCard
          icon={Users}
          title="Assigned pipeline"
          body="Active (non-archived, not trashed) leads currently assigned to them, plus Interested and Won subsets."
        />
      </div>

      <NicheAnalyticsPanel data={niches} />
    </div>
  );
}

function HintCard({
  icon: Icon,
  title,
  body,
}: {
  icon: typeof Phone;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-navy-900">
        <Icon className="size-4 text-accent-strong" /> {title}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{body}</p>
    </div>
  );
}
