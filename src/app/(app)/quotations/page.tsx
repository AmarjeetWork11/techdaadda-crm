import type { Metadata } from "next";
import { Suspense } from "react";
import { FileText } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { TableSkeleton } from "@/components/common/skeletons";
import { CreateQuotationDialog } from "@/components/quotes/create-quotation-dialog";
import { QuotationsTable, type QuotationRow } from "@/components/quotes/quotations-table";
import { requireMembership } from "@/lib/auth/session";
import { getSettings, listLeadOptions, listQuotations } from "@/lib/leads/queries";

export const metadata: Metadata = { title: "Quotations" };

export default function QuotationsPage() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <QuotationsContent />
    </Suspense>
  );
}

async function QuotationsContent() {
  const { user, membership } = await requireMembership();
  const workspaceId = membership.workspace_id;
  const [quotations, leadOptions, settings] = await Promise.all([
    listQuotations(workspaceId),
    listLeadOptions(workspaceId, membership.role === "SALES" ? { assignedTo: user.id } : {}),
    getSettings(workspaceId),
  ]);

  return (
    <>
      <PageHeader
        title="Quotations"
        description="Create, track and print quotations. A new quote supersedes the lead's previous active quote."
        actions={
          <CreateQuotationDialog
            leads={leadOptions}
            defaults={{
              validityDays: settings?.quote_validity_days ?? 14,
              paymentTerms: settings?.payment_terms ?? "",
              exclusions: settings?.quote_exclusions ?? "",
            }}
          />
        }
      />
      {quotations.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No quotations yet"
          description="Create a quotation for a lead to track it here and print a client-ready copy."
        />
      ) : (
        <QuotationsTable quotations={quotations as QuotationRow[]} />
      )}
    </>
  );
}
