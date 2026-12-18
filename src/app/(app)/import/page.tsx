import type { Metadata } from "next";
import { Suspense } from "react";
import { ImportWizard } from "@/components/import/import-wizard";
import { ImportBatchList } from "@/components/import/import-batch-list";
import { PageHeader } from "@/components/common/page-header";
import { TableSkeleton } from "@/components/common/skeletons";
import { requireAdmin } from "@/lib/auth/session";
import { listImportBatches } from "@/lib/leads/queries";

export const metadata: Metadata = { title: "CSV Import & Export" };

export default function ImportPage() {
  return (
    <>
      <PageHeader
        title="CSV Import & Export"
        description="Import leads from the master sheet CSV, review before confirming, and export the current lead list."
      />
      <Suspense fallback={<TableSkeleton />}>
        <ImportContent />
      </Suspense>
    </>
  );
}

async function ImportContent() {
  const { membership } = await requireAdmin();
  const batches = await listImportBatches(membership.workspace_id, 20);

  return (
    <div className="space-y-5">
      <ImportWizard />
      <ImportBatchList batches={batches} />
    </div>
  );
}
