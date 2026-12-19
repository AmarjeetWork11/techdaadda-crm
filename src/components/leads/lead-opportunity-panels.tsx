"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import {
  logMaintenanceHoursAction,
  saveCredentialReferenceAction,
  saveDecisionMakerAction,
  saveMaintenanceContractAction,
  saveOpportunityAction,
  saveTechnicalAssessmentAction,
} from "@/app/actions/opportunities";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CONTACT_CLASSIFICATIONS, PIPELINE_TYPES } from "@/lib/leads/pipelines";
import { formatINR } from "@/lib/utils/currency";
import { formatDateIST } from "@/lib/utils/dates";
import type {
  CredentialReference,
  Lead,
  LeadContact,
  MaintenanceContract,
  MaintenancePackage,
  Opportunity,
  TechnicalAssessment,
} from "@/types/database";

export function DecisionMakerPanel({
  lead,
  contacts,
  disabled,
}: {
  lead: Lead;
  contacts: LeadContact[];
  disabled: boolean;
}) {
  const router = useRouter();
  const primary = contacts[0];
  const [pending, start] = useTransition();
  const [classification, setClassification] = useState(primary?.classification ?? "Unverified");
  const [direct, setDirect] = useState(Boolean(primary?.direct_contact_verified));
  const [form, setForm] = useState({
    full_name: primary?.full_name ?? "",
    designation: primary?.designation ?? "",
    phone: primary?.phone ?? "",
    email: primary?.email ?? lead.business_email ?? "",
    preferred_channel: primary?.preferred_channel ?? "",
    contact_source: primary?.contact_source ?? "",
    contact_source_url: primary?.contact_source_url ?? "",
    verification_date: primary?.verification_date ?? "",
    notes: primary?.notes ?? "",
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Support and public numbers stay General Support or Unverified until a person confirms a direct route.
        Owner and founder labels require verified direct contact.
      </p>
      {contacts.length > 0 ? (
        <ul className="space-y-2">
          {contacts.map((c) => (
            <li key={c.id} className="rounded-md border border-border px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{c.full_name || "Unnamed contact"}</span>
                <Badge variant={c.direct_contact_verified ? "green" : "slate"}>{c.classification}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {c.designation || "Designation unverified"}
                {c.preferred_channel ? ` · ${c.preferred_channel}` : ""}
                {c.contact_source ? ` · source: ${c.contact_source}` : ""}
                {c.verification_date ? ` · verified ${formatDateIST(c.verification_date)}` : ""}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No decision-maker record yet.</p>
      )}
      <fieldset disabled={disabled || pending} className="grid gap-3 sm:grid-cols-2">
        <Field label="Name">
          <Input value={form.full_name} onChange={(e) => setForm((s) => ({ ...s, full_name: e.target.value }))} />
        </Field>
        <Field label="Designation">
          <Input value={form.designation} onChange={(e) => setForm((s) => ({ ...s, designation: e.target.value }))} />
        </Field>
        <Field label="Classification">
          <Select value={classification} onValueChange={setClassification}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CONTACT_CLASSIFICATIONS.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Preferred channel">
          <Input
            value={form.preferred_channel}
            onChange={(e) => setForm((s) => ({ ...s, preferred_channel: e.target.value }))}
          />
        </Field>
        <Field label="Phone">
          <Input value={form.phone} onChange={(e) => setForm((s) => ({ ...s, phone: e.target.value }))} />
        </Field>
        <Field label="Email">
          <Input value={form.email} onChange={(e) => setForm((s) => ({ ...s, email: e.target.value }))} />
        </Field>
        <Field label="Contact source">
          <Input
            value={form.contact_source}
            onChange={(e) => setForm((s) => ({ ...s, contact_source: e.target.value }))}
          />
        </Field>
        <Field label="Verification date">
          <Input
            type="date"
            value={form.verification_date}
            onChange={(e) => setForm((s) => ({ ...s, verification_date: e.target.value }))}
          />
        </Field>
        <Field label="Source URL" className="sm:col-span-2">
          <Input
            value={form.contact_source_url}
            onChange={(e) => setForm((s) => ({ ...s, contact_source_url: e.target.value }))}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={direct} onChange={(e) => setDirect(e.target.checked)} />
          Direct contact verified
        </label>
        <Field label="Notes" className="sm:col-span-2">
          <Textarea rows={2} value={form.notes} onChange={(e) => setForm((s) => ({ ...s, notes: e.target.value }))} />
        </Field>
        <Button
          type="button"
          disabled={disabled || pending}
          onClick={() =>
            start(async () => {
              const res = await saveDecisionMakerAction({
                leadId: lead.id,
                contactId: primary?.id,
                classification,
                direct_contact_verified: direct,
                ...form,
              });
              if (!res.ok) toast.error(res.error);
              else {
                toast.success("Decision maker saved");
                router.refresh();
              }
            })
          }
        >
          Save decision maker
        </Button>
      </fieldset>
    </div>
  );
}

export function TechnicalAssessmentPanel({
  lead,
  assessment,
  disabled,
}: {
  lead: Lead;
  assessment: TechnicalAssessment | null;
  disabled: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [form, setForm] = useState({
    website_url: assessment?.website_url ?? lead.website_url ?? "",
    app_url: assessment?.app_url ?? "",
    existing_technology: assessment?.existing_technology ?? "",
    technology_verified: Boolean(assessment?.technology_verified),
    hosting_provider: assessment?.hosting_provider ?? "",
    maintenance_provider: assessment?.maintenance_provider ?? "",
    confirmed_problems: assessment?.confirmed_problems ?? "",
    unconfirmed_signals: assessment?.unconfirmed_signals ?? assessment?.public_research_evidence ?? "",
    automation_opportunities: assessment?.automation_opportunities ?? "",
    public_research_evidence: assessment?.public_research_evidence ?? "",
    evidence_source_url: assessment?.evidence_source_url ?? "",
    research_date: assessment?.research_date ?? "",
    monthly_order_volume: assessment?.monthly_order_volume ?? "",
    development_budget_inr: assessment?.development_budget_inr?.toString() ?? "",
    audit_status: assessment?.audit_status ?? "not_authorized",
    existing_vendor: assessment?.existing_vendor ?? "",
  });

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
        Unconfirmed research is shown separately. Only confirmed problems count as verified findings.
      </div>
      {form.confirmed_problems ? (
        <div>
          <p className="text-xs font-semibold uppercase text-slate-600">Confirmed technical problems</p>
          <p className="text-sm">{form.confirmed_problems}</p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No confirmed technical problems recorded.</p>
      )}
      {form.unconfirmed_signals ? (
        <div>
          <p className="text-xs font-semibold uppercase text-slate-600">Public research — not verified</p>
          <p className="text-sm text-slate-700">{form.unconfirmed_signals}</p>
        </div>
      ) : null}
      <fieldset disabled={disabled || pending} className="grid gap-3 sm:grid-cols-2">
        <Field label="Existing website URL">
          <Input value={form.website_url} onChange={(e) => setForm((s) => ({ ...s, website_url: e.target.value }))} />
        </Field>
        <Field label="Existing application URL">
          <Input value={form.app_url} onChange={(e) => setForm((s) => ({ ...s, app_url: e.target.value }))} />
        </Field>
        <Field label="Existing technology">
          <Input
            value={form.existing_technology}
            onChange={(e) => setForm((s) => ({ ...s, existing_technology: e.target.value }))}
          />
        </Field>
        <label className="flex items-center gap-2 self-end text-sm">
          <input
            type="checkbox"
            checked={form.technology_verified}
            onChange={(e) => setForm((s) => ({ ...s, technology_verified: e.target.checked }))}
          />
          Technology verified
        </label>
        <Field label="Current hosting provider">
          <Input
            value={form.hosting_provider}
            onChange={(e) => setForm((s) => ({ ...s, hosting_provider: e.target.value }))}
          />
        </Field>
        <Field label="Existing maintenance provider">
          <Input
            value={form.maintenance_provider}
            onChange={(e) => setForm((s) => ({ ...s, maintenance_provider: e.target.value }))}
          />
        </Field>
        <Field label="Confirmed problems" className="sm:col-span-2">
          <Textarea
            rows={2}
            value={form.confirmed_problems}
            onChange={(e) => setForm((s) => ({ ...s, confirmed_problems: e.target.value }))}
          />
        </Field>
        <Field label="Unconfirmed public signals" className="sm:col-span-2">
          <Textarea
            rows={2}
            value={form.unconfirmed_signals}
            onChange={(e) => setForm((s) => ({ ...s, unconfirmed_signals: e.target.value }))}
          />
        </Field>
        <Field label="Potential automation opportunities" className="sm:col-span-2">
          <Textarea
            rows={2}
            value={form.automation_opportunities}
            onChange={(e) => setForm((s) => ({ ...s, automation_opportunities: e.target.value }))}
          />
        </Field>
        <Field label="Public research evidence" className="sm:col-span-2">
          <Textarea
            rows={2}
            value={form.public_research_evidence}
            onChange={(e) => setForm((s) => ({ ...s, public_research_evidence: e.target.value }))}
          />
        </Field>
        <Field label="Evidence source URL">
          <Input
            value={form.evidence_source_url}
            onChange={(e) => setForm((s) => ({ ...s, evidence_source_url: e.target.value }))}
          />
        </Field>
        <Field label="Research date">
          <Input
            type="date"
            value={form.research_date}
            onChange={(e) => setForm((s) => ({ ...s, research_date: e.target.value }))}
          />
        </Field>
        <Field label="Monthly order volume">
          <Input
            value={form.monthly_order_volume}
            onChange={(e) => setForm((s) => ({ ...s, monthly_order_volume: e.target.value }))}
          />
        </Field>
        <Field label="Current development budget INR">
          <Input
            value={form.development_budget_inr}
            onChange={(e) => setForm((s) => ({ ...s, development_budget_inr: e.target.value }))}
          />
        </Field>
        <Field label="Authorized technical audit">
          <Select
            value={form.audit_status}
            onValueChange={(v) =>
              setForm((s) => ({
                ...s,
                audit_status: v as TechnicalAssessment["audit_status"],
              }))
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="not_authorized">Not authorized</SelectItem>
              <SelectItem value="requested">Requested</SelectItem>
              <SelectItem value="authorized">Authorized</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Button
          type="button"
          className="sm:col-span-2"
          onClick={() =>
            start(async () => {
              const res = await saveTechnicalAssessmentAction({
                leadId: lead.id,
                ...form,
                development_budget_inr: form.development_budget_inr
                  ? Number(form.development_budget_inr)
                  : null,
              });
              if (!res.ok) toast.error(res.error);
              else {
                toast.success("Technical assessment saved");
                router.refresh();
              }
            })
          }
        >
          Save technical assessment
        </Button>
      </fieldset>
    </div>
  );
}

export function OpportunitiesPanel({
  lead,
  opportunities,
  disabled,
}: {
  lead: Lead;
  opportunities: Opportunity[];
  disabled: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [pipeline, setPipeline] = useState<(typeof PIPELINE_TYPES)[number]>("Website and App Maintenance");
  const [title, setTitle] = useState("");
  const [monthly, setMonthly] = useState("");

  return (
    <div className="space-y-4">
      {opportunities.length === 0 ? (
        <p className="text-sm text-muted-foreground">No service opportunities on this business yet.</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {opportunities.map((o) => (
            <li key={o.id} className="px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{o.title}</span>
                <Badge variant="navy">{o.pipeline_type}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {o.status}
                {o.indicative_monthly_inr ? ` · est. ${formatINR(o.indicative_monthly_inr)}/mo` : ""}
                {o.indicative_one_time_inr ? ` · pilot ${formatINR(o.indicative_one_time_inr)}` : ""}
                {o.confirmed_pain ? " · confirmed pain" : " · pain unconfirmed"}
              </p>
            </li>
          ))}
        </ul>
      )}
      <fieldset disabled={disabled || pending} className="grid gap-3 sm:grid-cols-2">
        <Field label="Pipeline">
          <Select value={pipeline} onValueChange={(v) => setPipeline(v as (typeof PIPELINE_TYPES)[number])}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PIPELINE_TYPES.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Opportunity title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Indicative monthly INR">
          <Input value={monthly} onChange={(e) => setMonthly(e.target.value)} />
        </Field>
        <Button
          type="button"
          className="self-end"
          onClick={() =>
            start(async () => {
              const res = await saveOpportunityAction({
                leadId: lead.id,
                pipeline_type: pipeline,
                title: title || pipeline,
                indicative_monthly_inr: monthly ? Number(monthly) : null,
              });
              if (!res.ok) toast.error(res.error);
              else {
                toast.success("Opportunity saved");
                router.refresh();
              }
            })
          }
        >
          Add opportunity
        </Button>
      </fieldset>
    </div>
  );
}

export function MaintenanceContractsPanel({
  lead,
  contracts,
  packages,
  disabled,
}: {
  lead: Lead;
  contracts: MaintenanceContract[];
  packages: MaintenancePackage[];
  disabled: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [packageId, setPackageId] = useState(packages[0]?.id ?? "");
  const selected = packages.find((p) => p.id === packageId) ?? packages[0];
  const [hours, setHours] = useState("1");
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Hosting, external subscriptions and major feature development stay outside the maintenance package.
      </p>
      {contracts.length === 0 ? (
        <p className="text-sm text-muted-foreground">No maintenance contract yet.</p>
      ) : (
        <ul className="space-y-2">
          {contracts.map((c) => {
            const remaining = Math.max(0, Number(c.included_hours) - Number(c.consumed_hours));
            return (
              <li key={c.id} className="rounded-md border border-border px-3 py-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{c.package_name}</span>
                  <Badge variant={c.payment_status === "overdue" ? "red" : "slate"}>{c.payment_status}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {formatINR(c.monthly_amount_inr)}/mo · {c.consumed_hours}/{c.included_hours} hours used ·{" "}
                  {remaining} remaining
                  {c.renewal_date ? ` · renews ${formatDateIST(c.renewal_date)}` : ""}
                  {c.next_invoice_date ? ` · invoice ${formatDateIST(c.next_invoice_date)}` : ""}
                </p>
                {c.response_sla ? <p className="text-xs">Response: {c.response_sla}</p> : null}
                <div className="mt-2 flex gap-2">
                  <Input className="h-8 w-20" value={hours} onChange={(e) => setHours(e.target.value)} />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={disabled || pending}
                    onClick={() =>
                      start(async () => {
                        const res = await logMaintenanceHoursAction({
                          contractId: c.id,
                          leadId: lead.id,
                          hours: Number(hours),
                        });
                        if (!res.ok) toast.error(res.error);
                        else {
                          toast.success("Hours logged");
                          router.refresh();
                        }
                      })
                    }
                  >
                    Log hours
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {packages.length > 0 ? (
        <fieldset disabled={disabled || pending} className="space-y-2">
          <Field label="Start a contract from a package">
            <Select value={packageId || selected?.id} onValueChange={setPackageId}>
              <SelectTrigger>
                <SelectValue placeholder="Select package" />
              </SelectTrigger>
              <SelectContent>
                {packages.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} · {formatINR(p.monthly_amount_inr)}/mo · {p.included_hours}h
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Button
            type="button"
            disabled={!selected || disabled || pending}
            onClick={() =>
              start(async () => {
                if (!selected) return;
                const res = await saveMaintenanceContractAction({
                  leadId: lead.id,
                  packageId: selected.id,
                  package_name: selected.name,
                  monthly_amount_inr: Number(selected.monthly_amount_inr),
                  included_hours: Number(selected.included_hours),
                  extra_hour_inr: Number(selected.extra_hour_inr),
                  service_scope: selected.service_scope ?? undefined,
                  start_date: today,
                  next_invoice_date: today,
                });
                if (!res.ok) toast.error(res.error);
                else {
                  toast.success("Maintenance contract created");
                  router.refresh();
                }
              })
            }
          >
            Create contract
          </Button>
        </fieldset>
      ) : null}
    </div>
  );
}

export function CredentialRefsPanel({
  leadId,
  refs,
  isAdmin,
}: {
  leadId: string;
  refs: CredentialReference[];
  isAdmin: boolean;
}) {
  const [pending, start] = useTransition();
  const [label, setLabel] = useState("");
  const [vault, setVault] = useState("");
  if (!isAdmin) {
    return (
      <p className="text-sm text-muted-foreground">
        Credential references are admin-only. Never paste passwords or tokens into notes.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">Store a vault path only, never the secret itself.</p>
      {refs.map((r) => (
        <p key={r.id} className="text-sm">
          <span className="font-medium">{r.label}</span> · {r.vault_ref}
        </p>
      ))}
      <div className="grid gap-2 sm:grid-cols-2">
        <Input placeholder="Label" value={label} onChange={(e) => setLabel(e.target.value)} />
        <Input placeholder="Vault reference" value={vault} onChange={(e) => setVault(e.target.value)} />
      </div>
      <Button
        type="button"
        size="sm"
        disabled={pending || !label || !vault}
        onClick={() =>
          start(async () => {
            const res = await saveCredentialReferenceAction({ leadId, label, vault_ref: vault });
            if (!res.ok) toast.error(res.error);
            else toast.success("Vault reference saved");
          })
        }
      >
        Save vault reference
      </Button>
    </div>
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <Label className="mb-1 block text-xs">{label}</Label>
      {children}
    </div>
  );
}
