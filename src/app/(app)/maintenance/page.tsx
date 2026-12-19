import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PackageForm } from "@/components/maintenance/package-form";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageSkeleton } from "@/components/common/skeletons";
import { StatCard } from "@/components/common/stat-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMembership } from "@/lib/auth/session";
import { listMaintenanceContracts, listMaintenancePackages } from "@/lib/leads/opportunity-queries";
import { formatINR } from "@/lib/utils/currency";
import { formatDateIST, todayIST } from "@/lib/utils/dates";
import { Button } from "@/components/ui/button";
import { Wrench } from "lucide-react";

export const metadata: Metadata = { title: "Maintenance" };
export const dynamic = "force-dynamic";

export default function MaintenancePage() {
  return (
    <>
      <PageHeader
        title="Maintenance contracts"
        description="Packages, recurring revenue, hours and renewal alerts. Hosting and major features stay separate."
        actions={
          <Button asChild variant="outline">
            <Link href="/maintenance-leads">Open maintenance leads</Link>
          </Button>
        }
      />
      <Suspense fallback={<PageSkeleton />}>
        <MaintenanceContent />
      </Suspense>
    </>
  );
}

async function MaintenanceContent() {
  const { membership } = await requireMembership();
  const isAdmin = membership.role === "ADMIN";
  const [{ packages, schemaMissing }, contractsRes] = await Promise.all([
    listMaintenancePackages(membership.workspace_id),
    listMaintenanceContracts(membership.workspace_id),
  ]);

  if (schemaMissing || contractsRes.schemaMissing) {
    return (
      <EmptyState
        icon={Wrench}
        title="Maintenance tables are not in the database yet"
        description="In Supabase SQL Editor, run supabase/migrations/20260318000010_maintenance_opportunities.sql. Existing leads and payments stay unchanged."
      />
    );
  }

  const today = todayIST();
  const contracts = contractsRes.contracts as Array<{
    id: string;
    package_name: string;
    monthly_amount_inr: number;
    included_hours: number;
    consumed_hours: number;
    payment_status: string;
    renewal_date: string | null;
    next_invoice_date: string | null;
    status: string;
    response_sla: string | null;
    leads: { id: string; business_name: string } | null;
  }>;
  const active = contracts.filter((c) => c.status === "active");
  const mrr = active.reduce((s, c) => s + Number(c.monthly_amount_inr), 0);
  const overdue = active.filter((c) => c.payment_status === "overdue" || (c.next_invoice_date && c.next_invoice_date < today && c.payment_status !== "paid"));
  const renewing = active.filter((c) => c.renewal_date && c.renewal_date <= addDays(today, 30));
  const exhausted = active.filter((c) => Number(c.consumed_hours) >= Number(c.included_hours));

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Active contracts" value={active.length} />
        <StatCard label="Contracted MRR" value={formatINR(mrr)} hint="Confirmed contracts, not pipeline" />
        <StatCard label="Overdue invoices" value={overdue.length} tone={overdue.length ? "red" : "default"} />
        <StatCard label="Hours exhausted" value={exhausted.length} tone={exhausted.length ? "amber" : "default"} />
      </section>

      {(overdue.length > 0 || renewing.length > 0 || exhausted.length > 0) && (
        <Card className="border-amber-200 bg-amber-50/60">
          <CardHeader>
            <CardTitle>Alerts</CardTitle>
            <CardDescription>Overdue payments, approaching renewals and exhausted support hours.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {overdue.map((c) => (
              <p key={`od-${c.id}`}>Overdue payment · {c.leads?.business_name ?? "Client"} · {c.package_name}</p>
            ))}
            {renewing.map((c) => (
              <p key={`rn-${c.id}`}>
                Renewal approaching · {c.leads?.business_name ?? "Client"} · {c.renewal_date ? formatDateIST(c.renewal_date) : ""}
              </p>
            ))}
            {exhausted.map((c) => (
              <p key={`hr-${c.id}`}>Support hours exhausted · {c.leads?.business_name ?? "Client"}</p>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Packages</CardTitle>
          <CardDescription>Essential ₹3,999 / 3h · Professional ₹7,999 / 8h · Growth ₹14,999 / 15h. Custom packages allowed.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="grid gap-2 md:grid-cols-3">
            {packages.map((p) => (
              <li key={p.id} className="rounded-md border border-border p-3 text-sm">
                <p className="font-semibold">{p.name}</p>
                <p>
                  {formatINR(p.monthly_amount_inr)}/mo · {p.included_hours}h · extra {formatINR(p.extra_hour_inr)}/h
                </p>
                {p.service_scope ? <p className="mt-1 text-xs text-muted-foreground">{p.service_scope}</p> : null}
              </li>
            ))}
          </ul>
          {isAdmin ? <PackageForm /> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Contracts</CardTitle>
        </CardHeader>
        <CardContent>
          {contracts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No maintenance contracts yet. Open a won lead and create one from a package.</p>
          ) : (
            <ul className="divide-y divide-border rounded-md border border-border">
              {contracts.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <div>
                    <p className="font-semibold">{c.leads?.business_name ?? "Client"}</p>
                    <p className="text-xs text-muted-foreground">
                      {c.package_name} · {formatINR(c.monthly_amount_inr)}/mo · {c.consumed_hours}/{c.included_hours}h
                      {c.renewal_date ? ` · renews ${formatDateIST(c.renewal_date)}` : ""}
                    </p>
                  </div>
                  <Badge variant={c.payment_status === "overdue" ? "red" : "slate"}>{c.payment_status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function addDays(day: string, days: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
