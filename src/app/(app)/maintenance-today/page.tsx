import type { Metadata } from "next";
import { Suspense } from "react";
import { ensureTodayQueueAction } from "@/app/actions/sales-work";
import { TodayWorkspace } from "@/components/today/today-workspace";
import { PageHeader } from "@/components/common/page-header";
import { PageSkeleton } from "@/components/common/skeletons";
import { requireMembership } from "@/lib/auth/session";
import { getTodayQueueBundle } from "@/lib/leads/today-queries";
import { formatDateIST, todayIST } from "@/lib/utils/dates";

export const metadata: Metadata = { title: "Maintenance today" };
export const dynamic = "force-dynamic";

const MAINTENANCE_WA_TEMPLATE =
  "Hello {{business_name}}, this is {{caller_name}} from TechDaAdda. Following up on website maintenance and automation support. When would be a good time to connect with the person who handles this?";

export default function MaintenanceTodayPage() {
  return (
    <>
      <PageHeader
        title="Maintenance today"
        description={`${formatDateIST(todayIST())} (IST) · Up to 10 verified maintenance opportunities, plus research and follow-ups.`}
      />
      <Suspense fallback={<PageSkeleton />}>
        <MaintenanceTodayContent />
      </Suspense>
    </>
  );
}

async function MaintenanceTodayContent() {
  const { user, membership } = await requireMembership();
  const workspaceWide = membership.role === "ADMIN";
  let bundle = await getTodayQueueBundle(membership.workspace_id, user.id, "maintenance", workspaceWide);

  if (!bundle.schemaMissing && !bundle.queue) {
    const ensured = await ensureTodayQueueAction({ silent: true, book: "maintenance" });
    if (ensured.ok) {
      bundle = await getTodayQueueBundle(membership.workspace_id, user.id, "maintenance", workspaceWide);
    }
  }

  return (
    <TodayWorkspace
      initialCards={bundle.cards}
      stats={bundle.stats}
      report={bundle.report}
      hasQueue={Boolean(bundle.queue)}
      schemaMissing={Boolean(bundle.schemaMissing)}
      bookColumnMissing={Boolean("bookColumnMissing" in bundle && bundle.bookColumnMissing)}
      hotFollowups={bundle.hotFollowups ?? []}
      staleRetry={bundle.staleRetry ?? []}
      researchQueue={bundle.researchQueue ?? []}
      whatsappTemplate={MAINTENANCE_WA_TEMPLATE}
      callerName={membership.display_name || "TechDaAdda"}
      book="maintenance"
    />
  );
}
