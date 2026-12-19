import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Users } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { TableSkeleton } from "@/components/common/skeletons";
import { AddLeadDialog } from "@/components/leads/add-lead-dialog";
import { LeadFilters } from "@/components/leads/lead-filters";
import { LeadsWorkspace } from "@/components/leads/leads-workspace";
import { Button } from "@/components/ui/button";
import { requireMembership } from "@/lib/auth/session";
import { getLeadOpportunityBundle } from "@/lib/leads/opportunity-queries";
import {
  getLead,
  getLeadActivities,
  getLeadQuotesAndPayments,
  getSettings,
  listCategories,
  listLeads,
  listMembers,
  listStates,
} from "@/lib/leads/queries";
import {
  buildLeadsHref,
  countActiveFilters,
  parseLeadSearchParams,
  toLeadFilters,
  type RawSearchParams,
} from "@/lib/leads/search-params";

export const metadata: Metadata = { title: "Leads" };
export const dynamic = "force-dynamic";

const DEFAULT_WA_TEMPLATE =
  "Hello {{business_name}}, this is {{caller_name}} from TechDaAdda. Following up on our discussion about your website/app needs. When would be a good time to connect?";

export default function LeadsPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  return (
    <Suspense fallback={<LeadsFallback />}>
      <LeadsContent searchParams={searchParams} />
    </Suspense>
  );
}

function LeadsFallback() {
  return (
    <>
      <PageHeader title="Leads" description="Search, filter and work your leads." />
      <TableSkeleton rows={10} />
    </>
  );
}

async function LeadsContent({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const parsed = parseLeadSearchParams(raw);
  const { leadId, ...state } = parsed;
  const { user, membership } = await requireMembership();
  const workspaceId = membership.workspace_id;
  const isAdmin = membership.role === "ADMIN";
  const rawStatus = Array.isArray(raw.status) ? raw.status[0] : raw.status;
  // Sales My Leads opens on Not called unless they pick All or another status.
  if (!isAdmin && !rawStatus?.trim() && !state.status) {
    state.status = "Not called";
  }
  // Sales only work their own book — force assignee filter server-side.
  const salesState = isAdmin ? state : { ...state, assignee: user.id };

  const [result, members, categories, states] = await Promise.all([
    listLeads(workspaceId, toLeadFilters(salesState)),
    listMembers(workspaceId),
    listCategories(workspaceId),
    listStates(workspaceId),
  ]);

  const lastPage = Math.max(1, Math.ceil(result.total / state.pageSize));
  const memberNames = Object.fromEntries(members.map((m) => [m.user_id, m.display_name]));
  const activeFilters = countActiveFilters(state, isAdmin ? "" : "Not called");

  let initialDetail = null;
  if (leadId) {
    const [lead, activities, money, settings, extras] = await Promise.all([
      getLead(workspaceId, leadId),
      getLeadActivities(workspaceId, leadId),
      getLeadQuotesAndPayments(workspaceId, leadId),
      getSettings(workspaceId),
      getLeadOpportunityBundle(workspaceId, leadId),
    ]);
    if (lead) {
      initialDetail = {
        lead,
        activities,
        quotations: money.quotations,
        payments: money.payments,
        whatsappTemplate: settings?.whatsapp_template || DEFAULT_WA_TEMPLATE,
        opportunities: extras.opportunities,
        contacts: extras.contacts,
        assessment: extras.assessment,
        contracts: extras.contracts,
        packages: extras.packages,
        credentialRefs: extras.credentialRefs,
        schemaMissing: extras.schemaMissing,
      };
    }
  }

  return (
    <>
      <PageHeader
        title={state.archived ? "Archived leads" : isAdmin ? "All Leads" : "My Leads"}
        description={`${result.total.toLocaleString("en-IN")} lead${result.total === 1 ? "" : "s"}${
          activeFilters ? " match your filters" : isAdmin ? " in your workspace" : " assigned to you"
        }`}
        actions={<AddLeadDialog isAdmin={isAdmin} />}
      />
      <LeadFilters
        key={[
          salesState.status,
          salesState.assignee,
          state.due,
          state.category,
          state.website,
          state.state,
          state.duplicates,
          state.archived ? "1" : "0",
        ].join("|")}
        state={salesState}
        members={members.map((m) => ({ user_id: m.user_id, display_name: m.display_name }))}
        categories={categories}
        states={states}
        isAdmin={isAdmin}
      />

      {result.leads.length === 0 ? (
        salesState.page > 1 && result.total > 0 ? (
          <EmptyState
            icon={Users}
            title="That page is empty"
            action={
              <Button asChild variant="accent">
                <Link href={buildLeadsHref(salesState, { page: lastPage })}>Go to last page</Link>
              </Button>
            }
          />
        ) : activeFilters ? (
          <EmptyState
            icon={Users}
            title="No leads match these filters"
            description="Try removing a filter or searching for something else."
            action={
              <Button asChild variant="outline">
                <Link href="/leads">Clear filters</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={Users}
            title="No leads yet"
            description={
              isAdmin
                ? "Add a lead above or import your spreadsheet as CSV."
                : "No leads have been assigned to you yet. Start from Today's Work."
            }
            action={
              isAdmin ? (
                <Button asChild variant="outline">
                  <Link href="/import">Import CSV</Link>
                </Button>
              ) : (
                <Button asChild variant="accent">
                  <Link href="/today">Open Today&apos;s Work</Link>
                </Button>
              )
            }
          />
        )
      ) : (
        <LeadsWorkspace
          leads={result.leads}
          total={result.total}
          state={salesState}
          memberNames={memberNames}
          members={members.map((m) => ({
            user_id: m.user_id,
            display_name: m.display_name,
            role: m.role,
          }))}
          currentUserId={user.id}
          isAdmin={isAdmin}
          callerName={membership.display_name}
          initialDetail={initialDetail}
          initialLeadId={leadId}
        />
      )}
    </>
  );
}
