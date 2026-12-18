import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminReportsPanel } from "@/components/admin/admin-reports-panel";
import { PageHeader } from "@/components/common/page-header";
import { PageSkeleton } from "@/components/common/skeletons";
import { StatCard } from "@/components/common/stat-card";
import { requireAdmin } from "@/lib/auth/session";
import { getAdminSalesPerformance } from "@/lib/leads/today-queries";
import { formatINR } from "@/lib/utils/currency";
import { todayIST } from "@/lib/utils/dates";

export const metadata: Metadata = { title: "Daily reports" };
export const dynamic = "force-dynamic";

export default function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  return (
    <>
      <PageHeader
        title="Sales performance & reports"
        description="Admin view of calling queues, skips, outcomes and employee end-of-day reports (Asia/Kolkata)."
      />
      <Suspense fallback={<PageSkeleton />}>
        <ReportsContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function ReportsContent({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const sp = await searchParams;
  const { membership } = await requireAdmin();
  const today = todayIST();
  const from = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : today;
  const to = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : today;
  const snap = await getAdminSalesPerformance(membership.workspace_id, from, to);

  return (
    <div className="space-y-5">
      <form method="get" className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-card p-3">
        <label className="text-xs font-semibold text-slate-600">
          From
          <input
            type="date"
            name="from"
            defaultValue={from}
            className="mt-1 block h-9 rounded-md border border-input bg-white px-2 text-sm"
          />
        </label>
        <label className="text-xs font-semibold text-slate-600">
          To
          <input
            type="date"
            name="to"
            defaultValue={to}
            className="mt-1 block h-9 rounded-md border border-input bg-white px-2 text-sm"
          />
        </label>
        <button
          type="submit"
          className="inline-flex h-9 items-center rounded-md bg-navy-900 px-3 text-sm font-semibold text-white"
        >
          Apply
        </button>
        <div className="flex flex-wrap gap-2 text-xs">
          <Link className="text-accent-strong hover:underline" href={`/reports?from=${today}&to=${today}`}>
            Today
          </Link>
          <Link
            className="text-accent-strong hover:underline"
            href={`/reports?from=${shiftDays(today, -6)}&to=${today}`}
          >
            7 days
          </Link>
          <Link
            className="text-accent-strong hover:underline"
            href={`/reports?from=${shiftDays(today, -29)}&to=${today}`}
          >
            30 days
          </Link>
        </div>
      </form>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Leads assigned" value={snap.totals.assigned} href="/today" />
        <StatCard label="Unique attempted" value={snap.totals.uniqueAttempted} href="/leads" />
        <StatCard label="Call attempts" value={snap.totals.attempts} />
        <StatCard label="Connected" value={snap.totals.connected} />
        <StatCard label="Interested" value={snap.totals.interested} href="/leads?status=Interested" />
        <StatCard label="Demos scheduled" value={snap.totals.demos} href="/leads?status=Management%20call" />
        <StatCard label="Quotes requested" value={snap.totals.quotes} href="/leads?status=Quote%20requested" />
        <StatCard label="Skipped" value={snap.totals.skipped} />
        <StatCard label="Still pending in queues" value={snap.totals.pending} tone="amber" />
        <StatCard label="Revenue received" value={formatINR(snap.totals.revenue)} tone="green" href="/payments" />
        <StatCard label="Pipeline quotes" value={formatINR(snap.totals.pipeline)} href="/quotations" />
      </section>

      <AdminReportsPanel
        members={snap.members}
        skipReasons={snap.skipReasons}
        reports={snap.reports}
      />
    </div>
  );
}

function shiftDays(isoDate: string, delta: number): string {
  const d = new Date(`${isoDate}T12:00:00+05:30`);
  d.setDate(d.getDate() + delta);
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}
