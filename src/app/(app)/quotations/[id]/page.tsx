import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { PrintButton } from "@/components/quotes/print-button";
import { QuotePrint } from "@/components/quotes/quote-print";
import { requireMembership } from "@/lib/auth/session";
import { getQuotation, getSettings } from "@/lib/leads/queries";

export const metadata: Metadata = { title: "Quotation" };

export default function QuotationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[40rem] w-full max-w-3xl" />}>
      <QuotationDetail params={params} />
    </Suspense>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function QuotationDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const { membership } = await requireMembership();
  const [quote, settings] = await Promise.all([
    getQuotation(membership.workspace_id, id),
    getSettings(membership.workspace_id),
  ]);
  if (!quote || !settings) notFound();

  return (
    <div className="space-y-5">
      <div className="no-print mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3">
        <Button asChild variant="outline">
          <Link href="/quotations">
            <ArrowLeft /> Back to quotations
          </Link>
        </Button>
        <PrintButton />
      </div>
      <QuotePrint quote={quote} lead={quote.leads} settings={settings} />
    </div>
  );
}
