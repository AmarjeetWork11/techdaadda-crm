import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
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
import { isMaintenanceBookLead, leadOpenHref } from "@/lib/leads/pipelines";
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
  leadsBookPath,
  parseLeadSearchParams,
  toLeadFilters,
  type LeadUrlState,
  type RawSearchParams,
} from "@/lib/leads/search-params";

export const leadsPageMetadata: Metadata = { title: "Leads" };
export const maintenanceLeadsPageMetadata: Metadata = { title: "Maintenance leads" };

const DEFAULT_WA_TEMPLATE =
  "Hello {{business_name}}, this is {{caller_name}} from TechDaAdda. Following up on our discussion about your website/app needs. When would be a good time to connect?";

export function LeadsPageView({
  searchParams,
  book = "website",
}: {
  searchParams: Promise<RawSearchParams>;
  book?: LeadUrlState["book"];
}) {
  return (
    <Suspense fallback={<LeadsFallback book={book} />}>
      <LeadsContent searchParams={searchParams} book={book} />
    </Suspense>
  );
}

function LeadsFallback({ book }: { book: LeadUrlState["book"] }) {
  return (
    <>
      <PageHeader
        title={book === "maintenance" ? "Maintenance leads" : "Leads"}
        description="Search, filter and work your leads."
      />
      <TableSkeleton rows={10} />
    </>
  );
}

async function LeadsContent({
  searchParams,
  book,
}: {
  searchParams: Promise<RawSearchParams>;
  book: LeadUrlState["book"];
}) {
  const raw = await searchParams;
  const parsed = parseLeadSearchParams(raw);
  const { leadId, ...parsedState } = parsed;
  const state = { ...parsedState, book };
  const { user, membership } = await requireMembership();
  const workspaceId = membership.workspace_id;
  const isAdmin = membership.role === "ADMIN";
  const rawStatus = Array.isArray(raw.status) ? raw.status[0] : raw.status;
  const isMaintenanceBook = book === "maintenance";
  // Sales website My Leads opens on Not called. Maintenance book shows every imported lead.
  if (!isAdmin && !isMaintenanceBook && !rawStatus?.trim() && !state.status) {
    state.status = "Not called";
  }
  const salesState = isAdmin ? state : { ...state, assignee: user.id };
  const clearHref = leadsBookPath(book);
  const defaultStatus = isAdmin || isMaintenanceBook ? "" : "Not called";

  const [result, members, categories, states] = await Promise.all([
    listLeads(workspaceId, toLeadFilters(salesState)),
    listMembers(workspaceId),
    listCategories(workspaceId, book),
    listStates(workspaceId),
  ]);

  const lastPage = Math.max(1, Math.ceil(result.total / state.pageSize));
  const memberNames = Object.fromEntries(members.map((m) => [m.user_id, m.display_name]));
  const activeFilters = countActiveFilters(state, defaultStatus);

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
      const leadIsMaintenance = isMaintenanceBookLead(lead);
      if (leadIsMaintenance && book !== "maintenance") {
        redirect(leadOpenHref(lead));
      }
      if (!leadIsMaintenance && book === "maintenance") {
        redirect(`/leads?lead=${lead.id}`);
      }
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

  const title = state.archived
    ? isMaintenanceBook
      ? "Archived maintenance leads"
      : "Archived leads"
    : isMaintenanceBook
      ? "Maintenance leads"
      : isAdmin
        ? "All Leads"
        : "My Leads";

  const description = `${result.total.toLocaleString("en-IN")} lead${result.total === 1 ? "" : "s"}${
    activeFilters
      ? " match your filters"
      : isMaintenanceBook
        ? " in the maintenance and automation book"
        : isAdmin
          ? " in the website book"
          : " assigned to you in the website book"
  }`;

  return (
    <>
      <PageHeader title={title} description={description} actions={<AddLeadDialog isAdmin={isAdmin} />} />
      <LeadFilters
        key={[
          salesState.status,
          salesState.assignee,
          salesState.book,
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
                <Link href={clearHref}>Clear filters</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={Users}
            title={isMaintenanceBook ? "No maintenance leads yet" : "No leads yet"}
            description={
              isMaintenanceBook
                ? "Import the maintenance and automation CSV to start this book."
                : isAdmin
                  ? "Add a lead above or import your spreadsheet as CSV."
                  : "No website leads have been assigned to you yet. Start from Today's Work."
            }
            action={
              isAdmin ? (
                <Button asChild variant="outline">
                  <Link href="/import">Import CSV</Link>
                </Button>
              ) : (
                <Button asChild variant="accent">
                  <Link href={isMaintenanceBook ? "/research" : "/today"}>
                    {isMaintenanceBook ? "Open research queue" : "Open Today's Work"}
                  </Link>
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
