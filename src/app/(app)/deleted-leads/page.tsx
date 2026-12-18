import type { Metadata } from "next";
import { Suspense } from "react";
import { Trash2 } from "lucide-react";
import { DeletedLeadsTable } from "@/components/admin/deleted-leads-table";
import { PageHeader } from "@/components/common/page-header";
import { PageSkeleton } from "@/components/common/skeletons";
import { requireAdmin } from "@/lib/auth/session";
import { DELETED_LEAD_RETENTION_DAYS } from "@/lib/leads/constants";
import { listDeletedLeads, listMembers } from "@/lib/leads/queries";

export const metadata: Metadata = { title: "Deleted leads" };
export const dynamic = "force-dynamic";

export default function DeletedLeadsPage() {
  return (
    <>
      <PageHeader
        title="Deleted leads"
        description={`Admin trash. Soft-deleted leads stay here for ${DELETED_LEAD_RETENTION_DAYS} days, then are removed from the database automatically. Opening this page also runs the purge.`}
      />
      <Suspense fallback={<PageSkeleton />}>
        <DeletedLeadsContent />
      </Suspense>
    </>
  );
}

async function DeletedLeadsContent() {
  const { membership } = await requireAdmin();
  const [leads, members] = await Promise.all([
    listDeletedLeads(membership.workspace_id),
    listMembers(membership.workspace_id),
  ]);
  const memberNames = Object.fromEntries(members.map((m) => [m.user_id, m.display_name]));

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
        <Trash2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          Restore to put a lead back on All Leads. <strong>Delete now</strong> removes it immediately with its quotes and
          payments. Expired trash is purged when you open this page (and whenever the retention job runs).
        </p>
      </div>
      <DeletedLeadsTable leads={leads} memberNames={memberNames} />
    </div>
  );
}
