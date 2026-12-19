"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Archive, ArchiveRestore, ExternalLink, MessageCircle, Phone, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { archiveLead, assignLead, deleteLead, updateLead } from "@/app/actions/leads";
import { CallStatusBadge, PriorityBadge } from "@/components/common/lead-badges";
import { LogCallForm } from "@/components/leads/log-call-form";
import {
  CredentialRefsPanel,
  DecisionMakerPanel,
  MaintenanceContractsPanel,
  OpportunitiesPanel,
  TechnicalAssessmentPanel,
} from "@/components/leads/lead-opportunity-panels";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { describeActivity, humanizeAction } from "@/lib/leads/activity";
import { CALL_STATUSES, WEBSITE_STATUSES, deriveNextAction, type CallStatus, type WebsiteStatus } from "@/lib/leads/status";
import { formatINR, parseINR } from "@/lib/utils/currency";
import { formatDateIST, formatDateTimeIST, toDateInputValue } from "@/lib/utils/dates";
import { buildWhatsAppMessage } from "@/lib/leads/whatsapp";
import { formatPhoneDisplay, telHref, whatsAppHref } from "@/lib/utils/phone";
import { safeHttpUrl } from "@/lib/utils/urls";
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

interface LeadDetailSheetProps {
  lead: Lead;
  activities: LeadActivity[];
  quotations: Quotation[];
  payments: Payment[];
  opportunities?: Opportunity[];
  contacts?: LeadContact[];
  assessment?: TechnicalAssessment | null;
  contracts?: MaintenanceContract[];
  packages?: MaintenancePackage[];
  credentialRefs?: CredentialReference[];
  schemaMissing?: boolean;
  members: Array<{ user_id: string; display_name: string; role: string }>;
  isAdmin: boolean;
  currentUserId: string;
  callerName: string;
  whatsappTemplate: string;
  closeHref: string;
  /** Prefer this over a full navigation when the parent keeps the table mounted. */
  onClose?: () => void;
  onDeleted?: (leadId: string) => void;
}

const UNASSIGNED = "__unassigned__";

export function LeadDetailSheet(props: LeadDetailSheetProps) {
  const {
    lead,
    activities,
    quotations,
    payments,
    members,
    isAdmin,
    currentUserId,
    closeHref,
    onClose,
    onDeleted,
    opportunities = [],
    contacts = [],
    assessment = null,
    contracts = [],
    packages = [],
    credentialRefs = [],
    schemaMissing = false,
  } = props;
  const router = useRouter();
  const canEdit = !lead.archived_at && (isAdmin || lead.assigned_to === currentUserId);

  function handleOpenChange(open: boolean) {
    if (open) return;
    if (onClose) onClose();
    else router.replace(closeHref, { scroll: false });
  }
  const memberNames = new Map(members.map((m) => [m.user_id, m.display_name]));
  const tel = telHref(lead.public_phone);
  const waPreview = buildWhatsAppMessage(props.whatsappTemplate, lead.business_name, props.callerName);
  const waHref = whatsAppHref(lead.public_phone, waPreview);
  const website = safeHttpUrl(lead.website_url);
  const source = safeHttpUrl(lead.source_url);
  const [waOpen, setWaOpen] = useState(false);

  const editBlockReason = lead.archived_at
    ? "This lead is archived. Restore it to make changes."
    : !canEdit
      ? "You can only edit leads assigned to you."
      : undefined;

  return (
    <Sheet open onOpenChange={handleOpenChange}>
      <SheetContent
        className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        aria-describedby="lead-sheet-desc"
      >
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 pb-28 pt-6 sm:px-6 sm:pb-6">
        <SheetHeader className="pr-8">
          <SheetTitle className="text-xl leading-snug">{lead.business_name}</SheetTitle>
          <SheetDescription id="lead-sheet-desc">
            {[lead.city_state, lead.location].filter(Boolean).join(" · ") || "No location recorded"}
            {lead.legacy_id ? ` · ID ${lead.legacy_id}` : ""}
          </SheetDescription>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <CallStatusBadge status={lead.call_status} />
            <PriorityBadge status={lead.call_status} followup={lead.next_followup_at} />
            {lead.archived_at ? <Badge variant="slate">Archived</Badge> : null}
            <span className="text-xs text-muted-foreground">{deriveNextAction(lead.call_status, lead.next_followup_at)}</span>
          </div>
        </SheetHeader>

        <div className="hidden flex-wrap items-center gap-2 sm:flex">
          {tel ? (
            <Button asChild variant="default" size="sm">
              <a href={tel}>
                <Phone /> Call {formatPhoneDisplay(lead.public_phone)}
              </a>
            </Button>
          ) : (
            <Button variant="outline" size="sm" disabled>
              <Phone /> No phone
            </Button>
          )}
          <Button variant="outline" size="sm" disabled={!waHref} onClick={() => setWaOpen(true)}>
            <MessageCircle /> WhatsApp
          </Button>
          {website ? (
            <Button asChild variant="ghost" size="sm">
              <a href={website} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> Website
              </a>
            </Button>
          ) : null}
          {source ? (
            <Button asChild variant="ghost" size="sm">
              <a href={source} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> Source
              </a>
            </Button>
          ) : null}
        </div>

        <Tabs defaultValue="overview" className="min-w-0">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 p-1">
            <TabsTrigger value="overview" className="px-2 text-xs">
              Overview
            </TabsTrigger>
            <TabsTrigger value="decision" className="px-2 text-xs">
              Decision Maker
            </TabsTrigger>
            <TabsTrigger value="technical" className="px-2 text-xs">
              Technical Assessment
            </TabsTrigger>
            <TabsTrigger value="opportunities" className="px-2 text-xs">
              Service Opportunities
            </TabsTrigger>
            <TabsTrigger value="call" className="px-2 text-xs">
              Calls and Follow-ups
            </TabsTrigger>
            <TabsTrigger value="quotes" className="px-2 text-xs">
              Quotations
            </TabsTrigger>
            <TabsTrigger value="payments" className="px-2 text-xs">
              Payments
            </TabsTrigger>
            <TabsTrigger value="contracts" className="px-2 text-xs">
              Maintenance Contracts
            </TabsTrigger>
            <TabsTrigger value="activity" className="px-2 text-xs">
              Activity History
            </TabsTrigger>
          </TabsList>

          {schemaMissing ? (
            <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Run supabase/migrations/20260318000010_maintenance_opportunities.sql in Supabase to enable opportunity
              tabs. Existing lead, quote and payment data is unchanged.
            </p>
          ) : null}

          <TabsContent value="overview" className="space-y-6">
            <DetailsForm key={lead.version} lead={lead} disabled={!canEdit} disabledReason={editBlockReason} />
            {isAdmin ? (
              <AdminActions
                lead={lead}
                members={members}
                onArchived={() => {
                  if (onClose) onClose();
                  else router.replace(closeHref, { scroll: false });
                }}
                onDeleted={(id) => {
                  if (onDeleted) onDeleted(id);
                  else if (onClose) onClose();
                  else router.replace(closeHref, { scroll: false });
                  router.refresh();
                }}
              />
            ) : null}
            <p className="text-xs text-muted-foreground">
              Created {formatDateTimeIST(lead.created_at)} · Updated {formatDateTimeIST(lead.updated_at)}
              {lead.assigned_to ? ` · Assigned to ${memberNames.get(lead.assigned_to) ?? "unknown member"}` : " · Unassigned"}
              {lead.last_call_at ? ` · Last call ${formatDateTimeIST(lead.last_call_at)}` : ""}
            </p>
          </TabsContent>

          <TabsContent value="decision">
            <DecisionMakerPanel lead={lead} contacts={contacts} disabled={!canEdit} />
          </TabsContent>
          <TabsContent value="technical">
            <TechnicalAssessmentPanel lead={lead} assessment={assessment} disabled={!canEdit} />
          </TabsContent>
          <TabsContent value="opportunities">
            <OpportunitiesPanel lead={lead} opportunities={opportunities} disabled={!canEdit} />
          </TabsContent>

          <TabsContent value="call">
            <LogCallForm
              leadId={lead.id}
              currentStatus={lead.call_status}
              currentFollowup={lead.next_followup_at}
              disabled={!canEdit}
              disabledReason={editBlockReason}
            />
          </TabsContent>

          <TabsContent value="quotes" className="space-y-5">
            <Section title={`Quotations (${quotations.length})`} action={<Link href="/quotations" className="text-xs font-semibold text-accent-strong hover:underline">Manage quotes</Link>}>
              {quotations.length === 0 ? (
                <p className="text-sm text-muted-foreground">No quotations for this lead.</p>
              ) : (
                <ul className="divide-y divide-border rounded-md border border-border">
                  {quotations.map((q) => (
                    <li key={q.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <div>
                        <p className="font-semibold">{q.reference_number}</p>
                        <p className="text-xs text-muted-foreground">
                          Created {formatDateIST(q.created_at)}
                          {q.validity_date ? ` · valid until ${formatDateIST(q.validity_date)}` : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold tabular-nums">{formatINR(q.amount_inr)}</p>
                        <Badge variant={q.status === "accepted" ? "green" : q.status === "rejected" ? "red" : "slate"}>
                          {q.status}
                        </Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </TabsContent>

          <TabsContent value="payments" className="space-y-5">
            <Section title={`Payments (${payments.length})`} action={<Link href="/payments" className="text-xs font-semibold text-accent-strong hover:underline">Manage payments</Link>}>
              {payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">No payments recorded for this lead.</p>
              ) : (
                <ul className="divide-y divide-border rounded-md border border-border">
                  {payments.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <div>
                        <p className={p.voided_at ? "font-semibold line-through" : "font-semibold"}>{formatINR(p.amount_inr)}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatDateIST(p.paid_at)}
                          {p.method ? ` · ${p.method}` : ""}
                          {p.reference ? ` · ${p.reference}` : ""}
                        </p>
                      </div>
                      {p.voided_at ? <Badge variant="slate">Voided</Badge> : <Badge variant="green">Received</Badge>}
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </TabsContent>

          <TabsContent value="contracts" className="space-y-5">
            <MaintenanceContractsPanel lead={lead} contracts={contracts} packages={packages} disabled={!canEdit} />
            <CredentialRefsPanel leadId={lead.id} refs={credentialRefs} isAdmin={isAdmin} />
          </TabsContent>

          <TabsContent value="activity">
            {activities.length === 0 ? (
              <p className="text-sm text-muted-foreground">No activity recorded for this lead yet.</p>
            ) : (
              <ol className="space-y-3">
                {activities.map((a) => (
                  <li key={a.id} className="rounded-md border border-border px-3 py-2 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="navy">{humanizeAction(a.action_type)}</Badge>
                      <span className="text-xs text-muted-foreground">{formatDateTimeIST(a.created_at)}</span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap break-words text-slate-700">{describeActivity(a) || "—"}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      by {memberNames.get(a.actor_user_id) ?? "Unknown user"}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </TabsContent>
        </Tabs>

        <AlertDialog open={waOpen} onOpenChange={setWaOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Open WhatsApp for {lead.business_name}?</AlertDialogTitle>
              <AlertDialogDescription>
                This opens a WhatsApp chat with {formatPhoneDisplay(lead.public_phone)} in a new tab with the message below
                pre-filled. Nothing is sent until you press send in WhatsApp. Only contact leads who have not asked you to stop.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <p className="whitespace-pre-wrap rounded-md border border-border bg-surface p-3 text-sm text-slate-700">
              {waPreview}
            </p>
            {lead.call_status === "Do not contact" ? (
              <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                This lead is marked <strong>Do not contact</strong>.
              </p>
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (waHref) window.open(waHref, "_blank", "noopener,noreferrer");
                }}
              >
                Open WhatsApp
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        </div>

        <div className="sticky bottom-0 z-10 grid grid-cols-2 gap-2 border-t border-border bg-background/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:hidden">
          {tel ? (
            <Button asChild className="min-h-11">
              <a href={tel}>
                <Phone /> Call
              </a>
            </Button>
          ) : (
            <Button className="min-h-11" variant="outline" disabled>
              <Phone /> No phone
            </Button>
          )}
          <Button className="min-h-11" variant="outline" disabled={!waHref} onClick={() => setWaOpen(true)}>
            <MessageCircle /> WhatsApp
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-navy-900">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({ label, htmlFor, children, className }: { label: string; htmlFor: string; children: ReactNode; className?: string }) {
  return (
    <div className={`space-y-1.5 ${className ?? ""}`}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

function DetailsForm({ lead, disabled, disabledReason }: { lead: Lead; disabled: boolean; disabledReason?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState({
    business_name: lead.business_name,
    city_state: lead.city_state ?? "",
    location: lead.location ?? "",
    starting_price: lead.starting_price_inr == null ? "" : String(lead.starting_price_inr),
    public_phone: lead.public_phone ?? "",
    category: lead.category ?? "",
    call_status: lead.call_status as CallStatus,
    website_status: lead.website_status as WebsiteStatus,
    website_url: lead.website_url ?? "",
    next_followup_at: toDateInputValue(lead.next_followup_at),
    notes: lead.notes ?? "",
    suggested_pitch: lead.suggested_pitch ?? "",
    calling_script: lead.calling_script ?? "",
    service_scope: lead.service_scope ?? "",
    delivery_timeline: lead.delivery_timeline ?? "",
    whatsapp_followup: lead.whatsapp_followup ?? "",
    source_url: lead.source_url ?? "",
  });
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((s) => ({ ...s, [key]: e.target.value }));
  const nn = (v: string) => (v.trim() === "" ? null : v);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (disabled) return;
    setError(null);
    let price: number | null = null;
    if (f.starting_price.trim()) {
      price = parseINR(f.starting_price);
      if (price === null) {
        setError("Starting price must be a valid amount");
        return;
      }
    }
    startTransition(async () => {
      const res = await updateLead({
        id: lead.id,
        version: lead.version,
        business_name: f.business_name.trim(),
        city_state: nn(f.city_state),
        location: nn(f.location),
        starting_price_inr: price,
        public_phone: nn(f.public_phone),
        category: nn(f.category),
        call_status: f.call_status,
        website_status: f.website_status,
        website_url: nn(f.website_url),
        next_followup_at: f.next_followup_at || null,
        notes: nn(f.notes),
        suggested_pitch: nn(f.suggested_pitch),
        calling_script: nn(f.calling_script),
        service_scope: nn(f.service_scope),
        delivery_timeline: nn(f.delivery_timeline),
        whatsapp_followup: nn(f.whatsapp_followup),
        source_url: nn(f.source_url),
      });
      if (!res.ok) {
        setError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success("Lead saved");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {disabled && disabledReason ? (
        <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {disabledReason}
        </p>
      ) : null}
      <fieldset disabled={disabled || pending} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Business name" htmlFor="ld-name" className="sm:col-span-2">
            <Input id="ld-name" required maxLength={300} value={f.business_name} onChange={set("business_name")} />
          </Field>
          <Field label="City / State" htmlFor="ld-city">
            <Input id="ld-city" maxLength={200} value={f.city_state} onChange={set("city_state")} />
          </Field>
          <Field label="Location" htmlFor="ld-location">
            <Input id="ld-location" maxLength={300} value={f.location} onChange={set("location")} />
          </Field>
          <Field label="Phone" htmlFor="ld-phone">
            <Input id="ld-phone" type="tel" maxLength={40} value={f.public_phone} onChange={set("public_phone")} />
          </Field>
          <Field label="Starting price (INR)" htmlFor="ld-price">
            <Input id="ld-price" inputMode="decimal" value={f.starting_price} onChange={set("starting_price")} />
          </Field>
          <Field label="Call status" htmlFor="ld-status">
            <Select value={f.call_status} onValueChange={(v) => setF((s) => ({ ...s, call_status: v as CallStatus }))}>
              <SelectTrigger id="ld-status"><SelectValue /></SelectTrigger>
              <SelectContent>{CALL_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="Next follow-up" htmlFor="ld-followup">
            <Input id="ld-followup" type="date" value={f.next_followup_at} onChange={set("next_followup_at")} />
          </Field>
          <Field label="Category" htmlFor="ld-category">
            <Input id="ld-category" maxLength={120} value={f.category} onChange={set("category")} />
          </Field>
          <Field label="Website status" htmlFor="ld-website-status">
            <Select value={f.website_status} onValueChange={(v) => setF((s) => ({ ...s, website_status: v as WebsiteStatus }))}>
              <SelectTrigger id="ld-website-status"><SelectValue /></SelectTrigger>
              <SelectContent>{WEBSITE_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="Website URL" htmlFor="ld-website-url">
            <Input id="ld-website-url" maxLength={500} value={f.website_url} onChange={set("website_url")} />
          </Field>
          <Field label="Source URL" htmlFor="ld-source-url" className="sm:col-span-2">
            <Input id="ld-source-url" maxLength={1000} value={f.source_url} onChange={set("source_url")} />
          </Field>
        </div>
        <Field label="Notes" htmlFor="ld-notes">
          <Textarea id="ld-notes" rows={5} maxLength={10000} value={f.notes} onChange={set("notes")} />
        </Field>
        <Field label="Suggested pitch" htmlFor="ld-pitch">
          <Textarea id="ld-pitch" rows={3} maxLength={5000} value={f.suggested_pitch} onChange={set("suggested_pitch")} />
        </Field>
        <Field label="Calling script" htmlFor="ld-script">
          <Textarea id="ld-script" rows={3} maxLength={10000} value={f.calling_script} onChange={set("calling_script")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Service scope" htmlFor="ld-scope">
            <Textarea id="ld-scope" rows={3} maxLength={5000} value={f.service_scope} onChange={set("service_scope")} />
          </Field>
          <Field label="Delivery timeline" htmlFor="ld-timeline">
            <Textarea id="ld-timeline" rows={3} maxLength={500} value={f.delivery_timeline} onChange={set("delivery_timeline")} />
          </Field>
        </div>
        <Field label="WhatsApp follow-up text" htmlFor="ld-wa">
          <Textarea id="ld-wa" rows={2} maxLength={2000} value={f.whatsapp_followup} onChange={set("whatsapp_followup")} />
        </Field>
        {lead.qualification_source_check ? (
          <div className="space-y-1.5">
            <Label>Qualification / source check (imported)</Label>
            <p className="whitespace-pre-wrap rounded-md border border-border bg-surface p-2 text-sm text-slate-700">
              {lead.qualification_source_check}
            </p>
          </div>
        ) : null}
      </fieldset>
      {error ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="accent" disabled={disabled || pending}>
        <Save /> {pending ? "Saving…" : "Save changes"}
      </Button>
    </form>
  );
}

function AdminActions({
  lead,
  members,
  onArchived,
  onDeleted,
}: {
  lead: Lead;
  members: Array<{ user_id: string; display_name: string; role: string }>;
  onArchived: () => void;
  onDeleted: (leadId: string) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const archived = Boolean(lead.archived_at);
  const deleteReady = deleteConfirmText.trim() === lead.business_name;

  function onAssign(value: string) {
    const target = value === UNASSIGNED ? null : value;
    startTransition(async () => {
      const res = await assignLead(lead.id, target);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(target ? "Lead assigned" : "Lead unassigned");
      router.refresh();
    });
  }

  function onArchive() {
    startTransition(async () => {
      const res = await archiveLead(lead.id, !archived);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(archived ? "Lead restored" : "Lead archived");
      setConfirmArchive(false);
      if (archived) router.refresh();
      else onArchived();
    });
  }

  function onDelete() {
    if (!deleteReady) return;
    startTransition(async () => {
      const res = await deleteLead(lead.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Moved ${res.data.business_name} to trash`);
      setConfirmDelete(false);
      setDeleteConfirmText("");
      onDeleted(lead.id);
    });
  }

  return (
    <section className="space-y-3 rounded-lg border border-border bg-surface p-3" aria-label="Admin actions">
      <h3 className="text-sm font-semibold text-navy-900">Admin</h3>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[14rem] flex-1 space-y-1.5">
          <Label htmlFor="ld-assign">Assigned to</Label>
          <Select value={lead.assigned_to ?? UNASSIGNED} onValueChange={onAssign} disabled={pending}>
            <SelectTrigger id="ld-assign">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
              {members.map((m) => (
                <SelectItem key={m.user_id} value={m.user_id}>
                  {m.display_name} ({m.role === "ADMIN" ? "Admin" : "Sales"})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          variant="outline"
          onClick={() => (archived ? onArchive() : setConfirmArchive(true))}
          disabled={pending}
        >
          {archived ? <ArchiveRestore /> : <Archive />} {archived ? "Restore" : "Archive"}
        </Button>
        <Button variant="destructive" onClick={() => setConfirmDelete(true)} disabled={pending}>
          <Trash2 /> Delete
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Archive hides the lead (recoverable). Delete moves it to trash for 15 days, then removes it automatically.
      </p>

      <AlertDialog open={confirmArchive} onOpenChange={setConfirmArchive}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive {lead.business_name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Archived leads disappear from lists, counts and follow-ups. Quotes and payments are kept. You can restore
              later from Archived only.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(e) => {
                e.preventDefault();
                onArchive();
              }}
            >
              Archive
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={confirmDelete}
        onOpenChange={(open) => {
          setConfirmDelete(open);
          if (!open) setDeleteConfirmText("");
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move {lead.business_name} to trash?</AlertDialogTitle>
            <AlertDialogDescription>
              The lead leaves active lists for 15 days. Restore anytime from Deleted leads. After 15 days it is removed
              from the database (quotes and payments included). Type the business name to confirm.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5 py-1">
            <Label htmlFor="ld-delete-confirm">Type “{lead.business_name}”</Label>
            <Input
              id="ld-delete-confirm"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              autoComplete="off"
              placeholder={lead.business_name}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-red-800"
              disabled={pending || !deleteReady}
              onClick={(e) => {
                e.preventDefault();
                onDelete();
              }}
            >
              {pending ? "Moving…" : "Move to trash"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
