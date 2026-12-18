import type { Metadata } from "next";
import { Suspense } from "react";
import { BadgeIndianRupee } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { TableSkeleton } from "@/components/common/skeletons";
import { PaymentsTable } from "@/components/payments/payments-table";
import { RecordPaymentDialog } from "@/components/payments/record-payment-dialog";
import { requireMembership } from "@/lib/auth/session";
import { listLeadOptions, listPayments } from "@/lib/leads/queries";

export const metadata: Metadata = { title: "Payments" };

export default function PaymentsPage() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <PaymentsContent />
    </Suspense>
  );
}

async function PaymentsContent() {
  const { user, membership } = await requireMembership();
  const workspaceId = membership.workspace_id;
  const [payments, leadOptions] = await Promise.all([
    listPayments(workspaceId),
    listLeadOptions(workspaceId, membership.role === "SALES" ? { assignedTo: user.id } : {}),
  ]);

  return (
    <>
      <PageHeader
        title="Payments"
        description="Payments received from clients. Voided payments are kept for the audit trail and excluded from totals."
        actions={<RecordPaymentDialog leads={leadOptions} />}
      />
      {payments.length === 0 ? (
        <EmptyState
          icon={BadgeIndianRupee}
          title="No payments recorded"
          description="Record a payment against a lead when a client pays."
        />
      ) : (
        <PaymentsTable payments={payments} />
      )}
    </>
  );
}
