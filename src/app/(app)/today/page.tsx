import type { Metadata } from "next";
import { Suspense } from "react";
import { ensureTodayQueueAction } from "@/app/actions/sales-work";
import { TodayWorkspace } from "@/components/today/today-workspace";
import { PageHeader } from "@/components/common/page-header";
import { PageSkeleton } from "@/components/common/skeletons";
import { requireMembership } from "@/lib/auth/session";
import { getTodayQueueBundle } from "@/lib/leads/today-queries";
import { formatDateIST, todayIST } from "@/lib/utils/dates";

export const metadata: Metadata = { title: "Today's Work" };
export const dynamic = "force-dynamic";

export default function TodayPage() {
  return (
    <>
      <PageHeader
        title="Today's Work"
        description={`${formatDateIST(todayIST())} (IST) · Your calling queue, outcomes and end-of-day report.`}
      />
      <Suspense fallback={<PageSkeleton />}>
        <TodayContent />
      </Suspense>
    </>
  );
}

async function TodayContent() {
  const { user, membership } = await requireMembership();
  let bundle = await getTodayQueueBundle(membership.workspace_id, user.id);

  // Auto-build queue (with prior-day carry-forward) so sales land on ready work
  if (!bundle.schemaMissing && !bundle.queue) {
    const ensured = await ensureTodayQueueAction({ silent: true });
    if (ensured.ok) {
      bundle = await getTodayQueueBundle(membership.workspace_id, user.id);
    }
  }

  return (
    <TodayWorkspace
      initialCards={bundle.cards}
      stats={bundle.stats}
      report={bundle.report}
      hasQueue={Boolean(bundle.queue)}
      schemaMissing={Boolean(bundle.schemaMissing)}
    />
  );
}
