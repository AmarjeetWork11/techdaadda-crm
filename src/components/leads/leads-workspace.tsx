"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { getLeadDetailAction } from "@/app/actions/leads";
import { LeadDetailSheet } from "@/components/leads/lead-detail-sheet";
import { LeadsTable, type LeadRow } from "@/components/leads/leads-table";
import { Skeleton } from "@/components/ui/skeleton";
import { buildLeadsHref, type LeadUrlState } from "@/lib/leads/search-params";
import type {
  CredentialReference,
  Lead,
  LeadActivity,
  LeadContact,
  MaintenanceContract,
  MaintenancePackage,
  Opportunity,
  Payment,
  Quotation,
  TechnicalAssessment,
} from "@/types/database";

interface MemberOption {
  user_id: string;
  display_name: string;
  role: string;
}

interface DetailBundle {
  lead: Lead;
  activities: LeadActivity[];
  quotations: Quotation[];
  payments: Payment[];
  whatsappTemplate: string;
  opportunities?: Opportunity[];
  contacts?: LeadContact[];
  assessment?: TechnicalAssessment | null;
  contracts?: MaintenanceContract[];
  packages?: MaintenancePackage[];
  credentialRefs?: CredentialReference[];
  schemaMissing?: boolean;
}

interface LeadsWorkspaceProps {
  leads: LeadRow[];
  total: number;
  state: LeadUrlState;
  memberNames: Record<string, string>;
  members: MemberOption[];
  currentUserId: string;
  isAdmin: boolean;
  callerName: string;
  initialDetail: DetailBundle | null;
  initialLeadId: string;
}

/**
 * Keeps the leads table mounted while the detail drawer loads via a server action,
 * so opening a lead does not re-fetch the whole filtered list.
 */
export function LeadsWorkspace({
  leads,
  total,
  state,
  memberNames,
  members,
  currentUserId,
  isAdmin,
  callerName,
  initialDetail,
  initialLeadId,
}: LeadsWorkspaceProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [overlay, setOverlay] = useState<{
    id: string;
    detail: DetailBundle | null;
    loading: boolean;
  } | null>(null);

  const closeHref = buildLeadsHref(state);
  const hiddenSet = useMemo(() => new Set(hiddenIds), [hiddenIds]);
  const visibleRows = useMemo(() => leads.filter((r) => !hiddenSet.has(r.id)), [leads, hiddenSet]);
  const displayTotal = Math.max(0, total - hiddenIds.filter((id) => leads.some((l) => l.id === id)).length);

  const activeId = overlay?.id ?? (initialLeadId || null);
  const activeDetail =
    overlay && overlay.detail && overlay.detail.lead.id === overlay.id
      ? overlay.detail
      : !overlay && initialDetail && initialDetail.lead.id === initialLeadId
        ? initialDetail
        : null;
  const loadingDetail = Boolean(overlay?.loading) || pending;

  const openLead = useCallback(
    (id: string) => {
      setOverlay({ id, detail: null, loading: true });
      window.history.replaceState(null, "", buildLeadsHref(state, {}, id));
      startTransition(async () => {
        const res = await getLeadDetailAction(id);
        if (!res.ok) {
          toast.error(res.error);
          setOverlay(null);
          window.history.replaceState(null, "", closeHref);
          return;
        }
        setOverlay({ id, detail: res.data, loading: false });
      });
    },
    [state, closeHref],
  );

  function closeLead() {
    setOverlay(null);
    router.replace(closeHref, { scroll: false });
  }

  function handleDeleted(id: string) {
    setHiddenIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setOverlay(null);
    window.history.replaceState(null, "", closeHref);
    router.refresh();
  }

  return (
    <>
      <LeadsTable
        leads={visibleRows}
        total={displayTotal}
        state={state}
        memberNames={memberNames}
        currentUserId={currentUserId}
        isAdmin={isAdmin}
        onOpenLead={openLead}
        onDeleted={isAdmin ? handleDeleted : undefined}
      />

      {activeId && activeDetail && activeDetail.lead.id === activeId ? (
        <LeadDetailSheet
          lead={activeDetail.lead}
          activities={activeDetail.activities}
          quotations={activeDetail.quotations}
          payments={activeDetail.payments}
          opportunities={activeDetail.opportunities}
          contacts={activeDetail.contacts}
          assessment={activeDetail.assessment}
          contracts={activeDetail.contracts}
          packages={activeDetail.packages}
          credentialRefs={activeDetail.credentialRefs}
          schemaMissing={activeDetail.schemaMissing}
          members={members}
          isAdmin={isAdmin}
          currentUserId={currentUserId}
          callerName={callerName}
          whatsappTemplate={activeDetail.whatsappTemplate}
          closeHref={closeHref}
          onClose={closeLead}
          onDeleted={handleDeleted}
        />
      ) : null}

      {activeId && loadingDetail && !(activeDetail && activeDetail.lead.id === activeId) ? (
        <div
          className="fixed inset-y-0 right-0 z-50 w-full border-l border-border bg-background p-4 shadow-xl sm:max-w-2xl sm:p-6"
          role="status"
          aria-label="Loading lead"
        >
          <Skeleton className="mb-4 h-8 w-2/3" />
          <Skeleton className="mb-2 h-4 w-1/2" />
          <Skeleton className="mb-6 h-24 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : null}
    </>
  );
}
