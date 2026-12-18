import { formatINR } from "@/lib/utils/currency";
import { formatDateIST } from "@/lib/utils/dates";
import { formatPhoneDisplay } from "@/lib/utils/phone";
import type { Quotation, WorkspaceSettings } from "@/types/database";

export interface QuotePrintLead {
  business_name: string;
  city_state: string | null;
  location: string | null;
  public_phone: string | null;
}

interface QuotePrintProps {
  quote: Quotation;
  lead: QuotePrintLead | null;
  settings: Pick<
    WorkspaceSettings,
    "company_display_name" | "founder_name" | "business_lead_name" | "office_location" | "payment_terms" | "quote_exclusions"
  >;
}

/**
 * Printable quotation document. Content comes only from the stored quotation + workspace settings.
 * It makes no tax-registration claims. Print styles live in globals.css (`.quote-print-area`).
 */
export function QuotePrint({ quote, lead, settings }: QuotePrintProps) {
  const terms = quote.payment_terms || settings.payment_terms;
  const exclusions = quote.exclusions || settings.quote_exclusions;
  const isDraft = quote.status === "draft";

  return (
    <article
      className="quote-print-area mx-auto w-full max-w-3xl rounded-lg border border-border bg-white p-8 text-slate-900 shadow-sm sm:p-10"
      aria-label={`Quotation ${quote.reference_number}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#0B1F3A] pb-5">
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- print CSS needs a plain img */}
          <img src="/brand/logo-mark.svg" alt="" width={48} height={48} className="mt-0.5 shrink-0" />
          <div>
            <p className="text-2xl font-bold tracking-tight text-[#0B1F3A]">
              Tech<span className="text-[#1D6FE9]">Da</span>Adda
            </p>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Digital Solutions</p>
            <p className="mt-1 text-sm text-slate-600">{settings.office_location}</p>
            <p className="text-sm text-slate-600">
              Founder: {settings.founder_name} · Business lead: {settings.business_lead_name}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-xl font-bold uppercase tracking-wide text-accent-strong">Quotation</p>
          <p className="mt-1 text-sm font-semibold">{quote.reference_number}</p>
          <p className="text-sm text-slate-600">Date: {formatDateIST(quote.created_at)}</p>
          {quote.validity_date ? <p className="text-sm text-slate-600">Valid until: {formatDateIST(quote.validity_date)}</p> : null}
          {isDraft ? <p className="mt-1 text-xs font-bold uppercase tracking-widest text-amber-700">Draft — not yet sent</p> : null}
        </div>
      </header>

      <section className="mt-6" aria-label="Prepared for">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Prepared for</h2>
        <p className="mt-1 text-lg font-semibold">{lead?.business_name ?? "—"}</p>
        {lead?.location || lead?.city_state ? (
          <p className="text-sm text-slate-700">{[lead.location, lead.city_state].filter(Boolean).join(", ")}</p>
        ) : null}
        {lead?.public_phone ? <p className="text-sm text-slate-700">{formatPhoneDisplay(lead.public_phone)}</p> : null}
      </section>

      <section className="mt-6" aria-label="Scope of work">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Scope of work</h2>
        <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">
          {quote.service_scope || "Scope to be confirmed with the client."}
        </p>
        {quote.delivery_timeline ? (
          <p className="mt-2 text-sm">
            <span className="font-semibold">Delivery timeline:</span> {quote.delivery_timeline}
          </p>
        ) : null}
      </section>

      <section className="mt-6 rounded-md bg-navy-50 px-4 py-3" aria-label="Amount">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-sm font-semibold text-navy-900">Quoted amount (INR)</span>
          <span className="text-2xl font-bold tabular-nums text-navy-900">{formatINR(quote.amount_inr)}</span>
        </div>
      </section>

      {terms ? (
        <section className="mt-6" aria-label="Payment terms">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Payment terms</h2>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{terms}</p>
        </section>
      ) : null}

      {exclusions ? (
        <section className="mt-5" aria-label="Exclusions">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Exclusions</h2>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{exclusions}</p>
        </section>
      ) : null}

      <footer className="mt-10 grid gap-8 border-t border-slate-300 pt-5 text-sm sm:grid-cols-2">
        <div>
          <p className="text-slate-600">For {settings.company_display_name}</p>
          <div className="mt-8 border-t border-slate-400 pt-1 font-semibold">{settings.founder_name}</div>
          <p className="text-xs text-slate-600">Founder</p>
        </div>
        <div>
          <p className="text-slate-600">Accepted by client</p>
          <div className="mt-8 border-t border-slate-400 pt-1 text-slate-500">Name &amp; signature</div>
        </div>
      </footer>
      <p className="mt-6 text-center text-xs text-slate-500">
        Thank you for considering {settings.company_display_name} · {settings.office_location}
      </p>
    </article>
  );
}
