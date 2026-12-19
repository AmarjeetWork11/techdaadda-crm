import { redirect } from "next/navigation";
import { LeadsPageView, leadsPageMetadata } from "@/components/leads/leads-page-view";
import { buildLeadsHref, parseLeadSearchParams, type RawSearchParams } from "@/lib/leads/search-params";

export const metadata = leadsPageMetadata;
export const dynamic = "force-dynamic";

export default async function LeadsPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const parsed = parseLeadSearchParams(raw);
  if (parsed.book === "maintenance") {
    redirect(buildLeadsHref({ ...parsed, book: "maintenance" }, {}, parsed.leadId));
  }
  return <LeadsPageView searchParams={Promise.resolve(raw)} book="website" />;
}
