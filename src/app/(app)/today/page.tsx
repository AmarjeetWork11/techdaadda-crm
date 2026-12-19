import type { Metadata } from "next";
import { Suspense } from "react";
import { ensureTodayQueueAction } from "@/app/actions/sales-work";
import { TodayWorkspace } from "@/components/today/today-workspace";
import { PageHeader } from "@/components/common/page-header";
import { PageSkeleton } from "@/components/common/skeletons";
import { requireMembership } from "@/lib/auth/session";
import { getSettings } from "@/lib/leads/queries";
import { getTodayQueueBundle } from "@/lib/leads/today-queries";
import { DEFAULT_WA_TEMPLATE } from "@/lib/leads/whatsapp";
import { formatDateIST, todayIST } from "@/lib/utils/dates";

export const metadata: Metadata = { title: "Today's Work" };
export const dynamic = "force-dynamic";

export default function TodayPage() {
  return (
    <>
      <PageHeader
        title="Today's Work"
        description={`${formatDateIST(todayIST())} (IST) · Website-book priority queue, hot follow-ups, WhatsApp and fast outcomes.`}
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

  if (!bundle.schemaMissing && !bundle.queue) {
    const ensured = await ensureTodayQueueAction({ silent: true });
    if (ensured.ok) {
      bundle = await getTodayQueueBundle(membership.workspace_id, user.id);
    }
  }

  const settings = await getSettings(membership.workspace_id);

  return (
    <TodayWorkspace
      initialCards={bundle.cards}
      stats={bundle.stats}
      report={bundle.report}
      hasQueue={Boolean(bundle.queue)}
      schemaMissing={Boolean(bundle.schemaMissing)}
      hotFollowups={bundle.hotFollowups ?? []}
      staleRetry={bundle.staleRetry ?? []}
      researchQueue={bundle.researchQueue ?? []}
      whatsappTemplate={settings?.whatsapp_template || DEFAULT_WA_TEMPLATE}
      callerName={membership.display_name || "TechDaAdda"}
    />
  );
}
