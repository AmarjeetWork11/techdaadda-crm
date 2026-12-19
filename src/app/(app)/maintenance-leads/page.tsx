import { LeadsPageView, maintenanceLeadsPageMetadata } from "@/components/leads/leads-page-view";
import type { RawSearchParams } from "@/lib/leads/search-params";

export const metadata = maintenanceLeadsPageMetadata;
export const dynamic = "force-dynamic";

export default function MaintenanceLeadsPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  return <LeadsPageView searchParams={searchParams} book="maintenance" />;
}
