"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Flame,
  MessageCircle,
  Phone,
  RefreshCw,
  SkipForward,
  Sparkles,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import {
  completeFollowupAction,
  ensureTodayQueueAction,
  recordCallAttemptAction,
  skipQueueLeadAction,
  submitDailyReportAction,
} from "@/app/actions/sales-work";
import { QuickQuotePanel } from "@/components/today/quick-quote-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  CALL_OUTCOMES,
  FOLLOWUP_METHODS,
  SKIP_REASONS,
  isConnectedOutcome,
  outcomeNeedsFollowup,
  suggestFollowupDefaults,
  type CallOutcome,
  type SkipReason,
} from "@/lib/leads/call-outcomes";
import { LOST_REASONS, outcomeRequiresLostReason, type LostReason } from "@/lib/leads/lost-reasons";
import { playbookForCategory } from "@/lib/leads/playbooks";
import { queueFollowupsPath, queueLeadsPath, type QueueBook } from "@/lib/leads/queue-book";
import { tierLabel } from "@/lib/leads/scoring";
import type {
  TodayHotLead,
  TodayQueueCard,
  TodayStaleLead,
  TodayWorkStats,
} from "@/lib/leads/today-queries";
import { buildWhatsAppMessage } from "@/lib/leads/whatsapp";
import { formatINR } from "@/lib/utils/currency";
import { formatDateTimeIST, todayIST } from "@/lib/utils/dates";
import { formatPhoneDisplay, telHref, whatsAppHref } from "@/lib/utils/phone";
import { safeHttpUrl } from "@/lib/utils/urls";
import type { DailyEmployeeReport, Lead } from "@/types/database";
import { cn } from "@/lib/utils/cn";

function pickNextPending(cards: TodayQueueCard[], excludeId: string): string | null {
  const pending = cards.filter((c) => c.item.status === "pending" && c.item.id !== excludeId);
  const p1 = pending.find(
    (c) => c.score.tier === "P1" || c.item.priority_tier === "P1",
  );
  return (p1 ?? pending[0])?.item.id ?? null;
}

export function TodayWorkspace({
  initialCards,
  stats: initialStats,
  report,
  hasQueue: initialHasQueue,
  schemaMissing = false,
  hotFollowups: initialHot = [],
  staleRetry: initialStale = [],
  researchQueue = [],
  whatsappTemplate,
  callerName,
  book = "website",
  bookColumnMissing = false,
}: {
  initialCards: TodayQueueCard[];
  stats: TodayWorkStats;
  report: DailyEmployeeReport | null;
  hasQueue: boolean;
  schemaMissing?: boolean;
  hotFollowups?: TodayHotLead[];
  staleRetry?: TodayStaleLead[];
  researchQueue?: Lead[];
  whatsappTemplate: string;
  callerName: string;
  book?: QueueBook;
  bookColumnMissing?: boolean;
}) {
  const router = useRouter();
  const leadsPath = queueLeadsPath(book);
  const followupsPath = queueFollowupsPath(book);
  const [pending, startTransition] = useTransition();
  const [filter, setFilter] = useState<"all" | "pending" | "done">("pending");
  const [cardsState, setCardsState] = useState(initialCards);
  const [stats, setStats] = useState(initialStats);
  const [hasQueue, setHasQueue] = useState(initialHasQueue);
  const [hotFollowups, setHotFollowups] = useState(initialHot);
  const [staleRetry, setStaleRetry] = useState(initialStale);
  const [activeId, setActiveId] = useState<string | null>(
    pickNextPending(initialCards, "") ??
      initialCards.find((c) => c.item.status === "pending")?.item.id ??
      null,
  );
  const autoStarted = useRef(false);

  useEffect(() => {
    // Sync server-rendered queue after router.refresh() following a call outcome.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- keep local queue in sync with RSC props
    setCardsState(initialCards);
    setStats(initialStats);
    setHasQueue(initialHasQueue);
    setHotFollowups(initialHot);
    setStaleRetry(initialStale);
    setActiveId((prev) => {
      if (prev && initialCards.some((c) => c.item.id === prev)) return prev;
      return pickNextPending(initialCards, "") ?? null;
    });
  }, [initialCards, initialStats, initialHasQueue, initialHot, initialStale]);

  const cards = useMemo(() => {
    if (filter === "pending") return cardsState.filter((c) => c.item.status === "pending");
    if (filter === "done") return cardsState.filter((c) => c.item.status !== "pending");
    return cardsState;
  }, [cardsState, filter]);

  const active = cardsState.find((c) => c.item.id === activeId) ?? cards[0] ?? null;

  function markLocalDone(
    itemId: string,
    status: "called" | "skipped",
    meta?: { outcome?: CallOutcome; mappedStatus?: string },
  ) {
    setCardsState((prev) => {
      const next = prev.map((c) => {
        if (c.item.id !== itemId) return c;
        const lead =
          meta?.mappedStatus != null
            ? { ...c.lead, call_status: meta.mappedStatus as typeof c.lead.call_status }
            : c.lead;
        return { ...c, item: { ...c.item, status }, lead };
      });
      setActiveId(pickNextPending(next, itemId) ?? itemId);
      return next;
    });
    setStats((prev) => {
      const outcome = meta?.outcome;
      return {
        ...prev,
        pending: Math.max(0, prev.pending - 1),
        remaining: Math.max(0, prev.remaining - 1),
        called: status === "called" ? prev.called + 1 : prev.called,
        skipped: status === "skipped" ? prev.skipped + 1 : prev.skipped,
        attemptsToday: status === "called" ? prev.attemptsToday + 1 : prev.attemptsToday,
        connected:
          status === "called" && outcome && isConnectedOutcome(outcome)
            ? prev.connected + 1
            : prev.connected,
        interested:
          status === "called" && outcome === "Connected — Interested"
            ? prev.interested + 1
            : prev.interested,
        demos: status === "called" && outcome === "Demo scheduled" ? prev.demos + 1 : prev.demos,
        quotes:
          status === "called" && outcome === "Quotation requested" ? prev.quotes + 1 : prev.quotes,
      };
    });
  }

  function focusLeadFromStrip(lead: Lead) {
    const inQueue = cardsState.find((c) => c.lead.id === lead.id && c.item.status === "pending");
    if (inQueue) {
      setActiveId(inQueue.item.id);
      setFilter("pending");
      return;
    }
    toast.message(`${lead.business_name} — open from the lead book if not in today's queue`, {
      action: {
        label: book === "maintenance" ? "Maintenance leads" : "My Leads",
        onClick: () => {
          router.push(`${leadsPath}?lead=${lead.id}`);
        },
      },
    });
  }

  function generate(topUp = false) {
    startTransition(async () => {
      const res = await ensureTodayQueueAction({ book, ...(topUp ? { topUp: true } : {}) });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setHasQueue(true);
      const parts = [
        res.data.generated ? `Queue ready · ${res.data.count} leads` : `Queue loaded · ${res.data.count} leads`,
      ];
      if (res.data.carried > 0) parts.push(`${res.data.carried} carried from prior days`);
      toast.success(parts.join(" · "));
      router.refresh();
    });
  }

  useEffect(() => {
    if (schemaMissing || hasQueue || autoStarted.current) return;
    autoStarted.current = true;
    generate(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once when queue missing
  }, [schemaMissing, hasQueue]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        <Stat label="Target" value={stats.target} />
        <Stat label="Assigned" value={stats.assigned} />
        <Stat label="Attempts" value={stats.attemptsToday} />
        <Stat label="Remaining" value={stats.remaining} tone="amber" />
        <Stat label="Connected" value={stats.connected} />
        <Stat label="Interested" value={stats.interested} tone="green" />
        <Stat label="Demos" value={stats.demos} />
        <Stat label="Quotes req." value={stats.quotes} />
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        <Link href={followupsPath} className="font-semibold text-accent-strong hover:underline">
          {book === "maintenance" ? "Maintenance follow-ups" : "Follow-ups"}
        </Link>
        <span className="text-muted-foreground">·</span>
        <Link href={leadsPath} className="font-semibold text-accent-strong hover:underline">
          {book === "maintenance" ? "Maintenance leads" : "My Leads"}
        </Link>
      </div>

      {researchQueue.length > 0 ? (
        <Card className="space-y-2 border-slate-200 p-3">
          <div className="text-sm font-semibold text-navy-900">
            Research and qualification queue · {researchQueue.length}
          </div>
          <p className="text-xs text-muted-foreground">
            These maintenance leads do not yet have a verified decision-maker route, so they stay off the daily
            qualified list of 10. Verify the route, then they can enter Maintenance today.
          </p>
          <ul className="flex flex-wrap gap-2">
            {researchQueue.slice(0, 20).map((lead) => (
              <li key={lead.id}>
                <Link
                  href={`${leadsPath}?lead=${lead.id}`}
                  className="inline-block rounded-md border border-border bg-white px-2.5 py-1.5 text-xs"
                >
                  <span className="font-semibold text-navy-900">{lead.business_name}</span>
                  <span className="mt-0.5 block text-[10px] uppercase tracking-wide text-slate-600">
                    Verify decision maker
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {hotFollowups.length > 0 ? (
        <Card className="space-y-2 border-amber-200 bg-amber-50/70 p-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
            <Flame className="size-4" /> Hot follow-ups · overdue & due today
          </div>
          <ul className="flex flex-wrap gap-2">
            {hotFollowups.map((h) => (
              <li key={h.lead.id}>
                <button
                  type="button"
                  className="rounded-md border border-amber-200 bg-white px-2.5 py-1.5 text-left text-xs shadow-sm transition hover:border-amber-400"
                  onClick={() => focusLeadFromStrip(h.lead)}
                >
                  <span className="font-semibold text-navy-900">{h.lead.business_name}</span>
                  <span className="mt-0.5 block text-[10px] uppercase tracking-wide text-amber-800">
                    {h.kind.replace("_", " ")} · {h.lead.next_followup_at}
                    {h.lead.next_followup_time ? ` ${h.lead.next_followup_time.slice(0, 5)}` : ""}
                  </span>
                </button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-1 h-7 px-1.5 text-[10px]"
                  disabled={pending}
                  onClick={() => {
                    startTransition(async () => {
                      const res = await completeFollowupAction(h.lead.id);
                      if (!res.ok) {
                        toast.error(res.error);
                        return;
                      }
                      setHotFollowups((prev) => prev.filter((x) => x.lead.id !== h.lead.id));
                      toast.success("Follow-up cleared");
                    });
                  }}
                >
                  Done
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {staleRetry.length > 0 ? (
        <Card className="space-y-2 border-slate-200 bg-slate-50/80 p-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <RefreshCw className="size-4" /> Retry today · stale / no-answer ×3
          </div>
          <ul className="flex flex-wrap gap-2">
            {staleRetry.slice(0, 12).map((s) => (
              <li key={s.lead.id}>
                <button
                  type="button"
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs shadow-sm hover:border-navy-300"
                  onClick={() => focusLeadFromStrip(s.lead)}
                >
                  <span className="font-semibold text-navy-900">{s.lead.business_name}</span>
                  <span className="mt-0.5 block text-[10px] uppercase tracking-wide text-slate-500">
                    {s.reason === "no_answer_x3" ? `No answer ×${s.noAnswerCount}` : "Untouched 7+ days"} ·{" "}
                    {s.score.tier}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {schemaMissing ? (
        <Card className="border-amber-300 bg-amber-50 p-5 text-amber-950">
          <p className="font-semibold">Database upgrade required</p>
          <p className="mt-2 text-sm">
            Run these SQL files in Supabase → SQL Editor (full files), then refresh:
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 font-mono text-xs">
            <li>supabase/migrations/20260318000007_sales_queue_scoring.sql</li>
            <li>supabase/migrations/20260318000008_sales_import_and_carry.sql</li>
            <li>supabase/migrations/20260318000009_lost_reason_and_speed.sql</li>
            {bookColumnMissing || book === "maintenance" ? (
              <li>supabase/migrations/20260318000011_queue_book.sql</li>
            ) : null}
          </ul>
        </Card>
      ) : !hasQueue ? (
        <Card className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-semibold text-navy-900">
              {pending ? "Building today's calling queue…" : "Generate today's calling queue"}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {book === "maintenance"
                ? "Only verified decision-makers enter this list of 10. Unverified businesses stay in the research queue. Skip requires a reason and explanation."
                : "Unfinished leads from prior days carry forward first, then fresh priority leads fill your target. Logging an outcome updates the list instantly — no manual refresh needed."}
            </p>
          </div>
          <Button variant="accent" disabled={pending} onClick={() => generate(false)}>
            <Sparkles /> {pending ? "Building…" : "Generate queue"}
          </Button>
        </Card>
      ) : (
        <div className="flex flex-wrap gap-2">
          {(["pending", "done", "all"] as const).map((f) => (
            <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} onClick={() => setFilter(f)}>
              {f === "pending" ? `To call (${stats.pending})` : f === "done" ? "Done" : "All"}
            </Button>
          ))}
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => generate(true)}>
            {pending ? "Updating…" : "Top up queue"}
          </Button>
        </div>
      )}

      {hasQueue && cardsState.length === 0 && book === "maintenance" ? (
        <Card className="p-4 text-sm text-muted-foreground">
          No verified maintenance opportunities are ready for today. Verify a decision-maker in the research
          queue, then top up this list. Maximum 10 qualified opportunities.
        </Card>
      ) : null}

      {hasQueue ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <Card className="max-h-[70vh] overflow-y-auto p-0">
            <ul className="divide-y divide-border">
              {cards.map((c) => (
                <li key={c.item.id}>
                  <button
                    type="button"
                    onClick={() => setActiveId(c.item.id)}
                    className={cn(
                      "w-full px-3 py-3 text-left transition-colors hover:bg-navy-50",
                      active?.item.id === c.item.id && "bg-navy-50",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-navy-900">{c.lead.business_name}</p>
                      <Badge variant={c.score.tier === "P1" ? "red" : c.score.tier === "P2" ? "amber" : "navy"}>
                        {c.score.tier}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      #{c.item.position} · {c.item.reason_bucket ?? "Queued"} · score {c.score.effectiveScore}
                    </p>
                    <p className="mt-1 text-[11px] uppercase tracking-wide text-slate-500">{c.item.status}</p>
                  </button>
                </li>
              ))}
              {cards.length === 0 ? (
                <li className="p-4 text-sm text-muted-foreground">No leads in this filter.</li>
              ) : null}
            </ul>
          </Card>

          <div className="min-w-0 space-y-4">
            {active ? (
              <LeadWorkCard
                key={active.item.id}
                card={active}
                pending={pending}
                whatsappTemplate={whatsappTemplate}
                callerName={callerName}
                onDone={(status, meta) => {
                  markLocalDone(active.item.id, status, meta);
                }}
              />
            ) : (
              <Card className="p-6 text-sm text-muted-foreground">Select a lead from the queue.</Card>
            )}

            {book === "website" ? <DailyReportPanel report={report} stats={stats} pending={pending} /> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "amber" | "green";
}) {
  return (
    <Card className="p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">{label}</p>
      <p
        className={cn(
          "mt-1 text-xl font-bold tabular-nums",
          tone === "amber" && "text-amber-800",
          tone === "green" && "text-green-700",
          !tone && "text-navy-900",
        )}
      >
        {value}
      </p>
    </Card>
  );
}

function LeadWorkCard({
  card,
  pending,
  onDone,
  whatsappTemplate,
  callerName,
}: {
  card: TodayQueueCard;
  pending: boolean;
  whatsappTemplate: string;
  callerName: string;
  onDone: (
    status: "called" | "skipped",
    meta?: { outcome?: CallOutcome; mappedStatus?: string },
  ) => void;
}) {
  const { lead, item, score, attempts } = card;
  const tel = telHref(lead.public_phone);
  const playbook = playbookForCategory(lead.category);
  const waMessage = buildWhatsAppMessage(whatsappTemplate, lead.business_name, callerName, {
    pitch: lead.suggested_pitch || playbook?.pitch,
    followupNote: lead.whatsapp_followup,
  });
  const wa = whatsAppHref(lead.public_phone, waMessage);
  const website = safeHttpUrl(lead.website_url);
  const source = safeHttpUrl(lead.source_url);
  const [outcome, setOutcome] = useState<CallOutcome>("No answer");
  const [note, setNote] = useState("");
  const [followup, setFollowup] = useState("");
  const [followupTime, setFollowupTime] = useState("");
  const [method, setMethod] = useState<string>("call");
  const [lostReason, setLostReason] = useState<LostReason | "">("");
  const [skipReason, setSkipReason] = useState<SkipReason>("Business unavailable");
  const [skipExplain, setSkipExplain] = useState("");
  const [mode, setMode] = useState<"call" | "skip">("call");
  const [showQuote, setShowQuote] = useState(false);
  const [busy, startTransition] = useTransition();

  function onOutcomeChange(v: CallOutcome) {
    setOutcome(v);
    const suggested = suggestFollowupDefaults(v, todayIST());
    if (suggested && !followup) {
      setFollowup(suggested.date);
      setFollowupTime(suggested.time);
      setMethod(suggested.method);
    }
    if (!outcomeRequiresLostReason(v)) setLostReason("");
  }

  function saveCall() {
    if (outcomeRequiresLostReason(outcome) && !lostReason) {
      toast.error("Select a lost reason");
      return;
    }
    startTransition(async () => {
      const res = await recordCallAttemptAction({
        leadId: lead.id,
        queueItemId: item.id,
        outcome,
        note: note.trim() || undefined,
        nextFollowup: followup || null,
        nextFollowupTime: followupTime || null,
        followupMethod: (FOLLOWUP_METHODS.includes(method as (typeof FOLLOWUP_METHODS)[number])
          ? (method as (typeof FOLLOWUP_METHODS)[number])
          : null),
        lostReason: lostReason || null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const bits = [`Call logged · ${res.data.mappedStatus}`];
      if (res.data.followupDate) bits.push(`callback ${res.data.followupDate}`);
      toast.success(bits.join(" · "));
      setNote("");
      if (res.data.needsQuote) {
        setShowQuote(true);
      } else {
        onDone("called", { outcome: res.data.outcome, mappedStatus: res.data.mappedStatus });
      }
    });
  }

  function saveSkip() {
    startTransition(async () => {
      const res = await skipQueueLeadAction({
        leadId: lead.id,
        queueItemId: item.id,
        reason: skipReason,
        explanation: skipExplain.trim() || undefined,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Lead skipped (does not count as a call)");
      onDone("skipped");
    });
  }

  return (
    <Card className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-navy-900">{lead.business_name}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {[lead.city_state, lead.location].filter(Boolean).join(" · ") || "No location"}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge variant="red">
              {score.tier} · {tierLabel(score.tier)} · {score.effectiveScore}
            </Badge>
            <Badge variant="navy">{lead.call_status}</Badge>
            {lead.category ? <Badge variant="slate">{lead.category}</Badge> : null}
            {item.reason_bucket ? <Badge variant="teal">{item.reason_bucket}</Badge> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {tel ? (
            <Button asChild className="min-h-11">
              <a href={tel}>
                <Phone /> Call {formatPhoneDisplay(lead.public_phone)}
              </a>
            </Button>
          ) : null}
          {wa ? (
            <Button asChild variant="outline" className="min-h-11">
              <a href={wa} target="_blank" rel="noopener noreferrer">
                <MessageCircle /> WhatsApp
              </a>
            </Button>
          ) : null}
        </div>
      </div>

      {playbook ? (
        <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
            Niche playbook · {playbook.label}
          </p>
          <p className="mt-2 text-sm text-slate-800">{playbook.pitch}</p>
          <p className="mt-2 text-xs text-muted-foreground">{playbook.typicalPriceHint}</p>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700">
            {playbook.objections.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="rounded-lg border border-border bg-surface/70 p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Why prioritized</p>
        <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-slate-700">
          {(score.reasons.length ? score.reasons : ["Baseline score from known fields only"]).map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>

      {showQuote ? (
        <QuickQuotePanel
          leadId={lead.id}
          defaultAmount={lead.starting_price_inr}
          onDone={() => {
            setShowQuote(false);
            onDone("called", { outcome: "Quotation requested", mappedStatus: "Quote requested" });
          }}
        />
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Info label="Suggested price" value={formatINR(lead.starting_price_inr)} />
        <Info label="Website status" value={lead.website_status} />
        <Info label="Suggested pitch" value={lead.suggested_pitch || "—"} wide />
        <Info label="Calling script" value={lead.calling_script || "—"} wide />
      </div>

      <div className="flex flex-wrap gap-2">
        {website ? (
          <Button asChild size="sm" variant="outline">
            <a href={website} target="_blank" rel="noopener noreferrer">
              <ExternalLink /> Website
            </a>
          </Button>
        ) : null}
        {source ? (
          <Button asChild size="sm" variant="outline">
            <a href={source} target="_blank" rel="noopener noreferrer">
              <ExternalLink /> Research source
            </a>
          </Button>
        ) : null}
      </div>

      {attempts.length > 0 ? (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Previous call attempts</p>
          <ul className="mt-2 space-y-2">
            {attempts.map((a) => (
              <li key={a.id} className="rounded-md border border-border px-3 py-2 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium">{a.outcome}</span>
                  <span className="text-xs text-muted-foreground">{formatDateTimeIST(a.created_at)}</span>
                </div>
                {a.note ? <p className="mt-1 text-slate-600">{a.note}</p> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {item.status === "pending" ? (
        <div className="space-y-3 border-t border-border pt-4">
          <div className="flex gap-2">
            <Button size="sm" variant={mode === "call" ? "default" : "outline"} onClick={() => setMode("call")}>
              Log call outcome
            </Button>
            <Button size="sm" variant={mode === "skip" ? "default" : "outline"} onClick={() => setMode("skip")}>
              Skip with reason
            </Button>
          </div>

          {mode === "call" ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Outcome (required)</Label>
                <Select value={outcome} onValueChange={(v) => onOutcomeChange(v as CallOutcome)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CALL_OUTCOMES.map((o) => (
                      <SelectItem key={o} value={o}>
                        {o}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {outcomeRequiresLostReason(outcome) ? (
                <div className="space-y-1.5">
                  <Label>Lost reason (required)</Label>
                  <Select value={lostReason} onValueChange={(v) => setLostReason(v as LostReason)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Why lost?" />
                    </SelectTrigger>
                    <SelectContent>
                      {LOST_REASONS.map((r) => (
                        <SelectItem key={r} value={r}>
                          {r}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="call-note">Notes / next action</Label>
                <Textarea id="call-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
              {outcomeNeedsFollowup(outcome) ? (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="fu-date">Follow-up date</Label>
                    <Input id="fu-date" type="date" value={followup} onChange={(e) => setFollowup(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="fu-time">Time (IST)</Label>
                    <Input id="fu-time" type="time" value={followupTime} onChange={(e) => setFollowupTime(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Method</Label>
                    <Select value={method} onValueChange={setMethod}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {FOLLOWUP_METHODS.map((m) => (
                          <SelectItem key={m} value={m}>
                            {m}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ) : null}
              <Button disabled={busy || pending} onClick={saveCall}>
                <CheckCircle2 /> {busy ? "Saving…" : "Save call attempt"}
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Skip reason</Label>
                <Select value={skipReason} onValueChange={(v) => setSkipReason(v as SkipReason)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SKIP_REASONS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="skip-x">Explanation (required)</Label>
                <Textarea id="skip-x" rows={2} value={skipExplain} onChange={(e) => setSkipExplain(e.target.value)} />
              </div>
              <Button variant="outline" disabled={busy || pending} onClick={saveSkip}>
                <SkipForward /> {busy ? "Saving…" : "Skip lead"}
              </Button>
            </div>
          )}
        </div>
      ) : (
        <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm">
          This queue item is already marked <strong>{item.status}</strong>.
        </p>
      )}
    </Card>
  );
}

function Info({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">{label}</p>
      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{value}</p>
    </div>
  );
}

function DailyReportPanel({
  report,
  stats,
  pending,
}: {
  report: DailyEmployeeReport | null;
  stats: TodayWorkStats;
  pending: boolean;
}) {
  const router = useRouter();
  const [remarks, setRemarks] = useState("");
  const [incomplete, setIncomplete] = useState("");
  const [busy, startTransition] = useTransition();

  function submit() {
    startTransition(async () => {
      const res = await submitDailyReportAction({
        remarks: remarks.trim() || undefined,
        incompleteReason: incomplete.trim() || undefined,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Daily report submitted");
      router.refresh();
    });
  }

  return (
    <Card className="space-y-3 p-4">
      <h3 className="font-semibold text-navy-900">End-of-day report</h3>
      {report?.status === "submitted" || report?.status === "approved" ? (
        <p className="text-sm text-muted-foreground">
          Report {report.status} for today · called {report.completed_calls}/{report.target_count}
          {report.admin_comment ? ` · Admin: ${report.admin_comment}` : ""}
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Called {stats.called} · Skipped {stats.skipped} · Remaining {stats.remaining} · Target {stats.target}
          </p>
          {stats.remaining > 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor="incomplete">Why incomplete? (required if leads remain)</Label>
              <Textarea id="incomplete" rows={2} value={incomplete} onChange={(e) => setIncomplete(e.target.value)} />
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="remarks">Your remarks</Label>
            <Textarea id="remarks" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </div>
          <Button disabled={busy || pending} onClick={submit}>
            Submit daily report
          </Button>
        </>
      )}
    </Card>
  );
}
