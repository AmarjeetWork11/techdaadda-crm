import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/common/page-header";
import { PageSkeleton } from "@/components/common/skeletons";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getAdminSalesPerformance } from "@/lib/leads/today-queries";
import { formatDateIST, todayIST } from "@/lib/utils/dates";
import { cn } from "@/lib/utils/cn";

export const metadata: Metadata = { title: "Live desk" };
export const dynamic = "force-dynamic";

export default function LiveDeskPage() {
  return (
    <>
      <PageHeader
        title="Live desk"
        description={`${formatDateIST(todayIST())} (IST) · Who is on pace, who is behind, which P1s are still untouched.`}
      />
      <Suspense fallback={<PageSkeleton />}>
        <LiveDeskContent />
      </Suspense>
    </>
  );
}

async function LiveDeskContent() {
  const { membership } = await requireAdmin();
  const day = todayIST();
  const perf = await getAdminSalesPerformance(membership.workspace_id, day, day);
  const supabase = await createClient();

  const { data: todayQueues } = await supabase
    .from("daily_call_queues")
    .select("id, user_id")
    .eq("workspace_id", membership.workspace_id)
    .eq("queue_date", day);

  const queueOwner = new Map((todayQueues ?? []).map((q) => [q.id, q.user_id as string]));
  const queueIds = (todayQueues ?? []).map((q) => q.id);

  let p1Pending: Array<{ id: string; lead_id: string; queue_id: string }> = [];
  if (queueIds.length > 0) {
    const { data } = await supabase
      .from("daily_queue_items")
      .select("id, lead_id, queue_id")
      .in("queue_id", queueIds)
      .eq("status", "pending")
      .eq("priority_tier", "P1")
      .limit(200);
    p1Pending = data ?? [];
  }

  const p1ByUser = new Map<string, number>();
  for (const row of p1Pending) {
    const uid = queueOwner.get(row.queue_id);
    if (!uid) continue;
    p1ByUser.set(uid, (p1ByUser.get(uid) ?? 0) + 1);
  }

  const nameByUser = new Map(perf.members.map((m) => [m.userId, m.displayName]));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        <Stat label="Attempts today" value={perf.totals.attempts} />
        <Stat label="Connected" value={perf.totals.connected} />
        <Stat label="Interested" value={perf.totals.interested} tone="green" />
        <Stat label="Demos" value={perf.totals.demos} />
        <Stat label="Quotes" value={perf.totals.quotes} />
        <Stat label="Queue pending" value={perf.totals.pending} tone="amber" />
      </div>

      <Card className="overflow-hidden p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Teammate</TableHead>
              <TableHead className="text-right">Target</TableHead>
              <TableHead className="text-right">Attempts</TableHead>
              <TableHead className="text-right">Pending</TableHead>
              <TableHead className="text-right">P1 untouched</TableHead>
              <TableHead className="text-right">Interested</TableHead>
              <TableHead>Pace</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {perf.members
              .filter((m) => m.role === "SALES" || m.attempts > 0 || m.assigned > 0)
              .map((m) => {
                const target = m.target || 30;
                const pace = m.attempts / Math.max(1, target);
                const behind = pace < 0.4 && m.pending > 0;
                const p1Left = p1ByUser.get(m.userId) ?? 0;
                return (
                  <TableRow key={m.userId} className={behind ? "bg-amber-50/80" : undefined}>
                    <TableCell className="font-medium">{m.displayName}</TableCell>
                    <TableCell className="text-right tabular-nums">{target}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{m.attempts}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.pending}</TableCell>
                    <TableCell className="text-right">
                      {p1Left > 0 ? (
                        <Badge variant="red">{p1Left}</Badge>
                      ) : (
                        <span className="tabular-nums text-muted-foreground">0</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{m.interested}</TableCell>
                    <TableCell>
                      <Badge variant={behind ? "amber" : pace >= 0.7 ? "green" : "slate"}>
                        {behind ? "Behind — nudge" : pace >= 0.7 ? "On pace" : "Warming up"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                );
              })}
          </TableBody>
        </Table>
      </Card>

      {(p1Pending?.length ?? 0) > 0 ? (
        <Card className="space-y-2 p-4">
          <p className="text-sm font-semibold text-navy-900">
            P1 still pending today ({p1Pending?.length ?? 0})
          </p>
          <ul className="grid gap-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {p1Pending.slice(0, 30).map((row) => {
              const uid = queueOwner.get(row.queue_id);
              return (
                <li key={row.id} className="rounded-md border border-border px-2 py-1.5">
                  <Link href={`/leads?leadId=${row.lead_id}`} className="font-medium hover:underline">
                    Open lead
                  </Link>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {uid ? nameByUser.get(uid) ?? "—" : "—"}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "amber" | "green";
}) {
  return (
    <Card className="p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">{label}</p>
      <p
        className={cn(
          "mt-1 text-xl font-bold tabular-nums",
          tone === "amber" && "text-amber-800",
          tone === "green" && "text-green-700",
          !tone && "text-navy-900",
        )}
      >
        {value}
      </p>
    </Card>
  );
}
