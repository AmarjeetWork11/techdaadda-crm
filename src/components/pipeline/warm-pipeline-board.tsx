"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { moveWarmPipelineStatusAction } from "@/app/actions/sales-work";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CallStatus } from "@/lib/leads/status";
import { formatINR } from "@/lib/utils/currency";
import { formatPhoneDisplay } from "@/lib/utils/phone";
import type { Lead } from "@/types/database";
import { cn } from "@/lib/utils/cn";

export const WARM_COLUMNS: { status: CallStatus; label: string; tone: string }[] = [
  { status: "Interested", label: "Interested", tone: "border-green-200 bg-green-50/50" },
  { status: "Management call", label: "Demo / Mgmt", tone: "border-amber-200 bg-amber-50/50" },
  { status: "Quote requested", label: "Quote req.", tone: "border-sky-200 bg-sky-50/50" },
  { status: "Quote sent", label: "Quote sent", tone: "border-indigo-200 bg-indigo-50/40" },
  { status: "Follow-up", label: "Follow-up", tone: "border-orange-200 bg-orange-50/40" },
  { status: "Won", label: "Won", tone: "border-emerald-300 bg-emerald-50/60" },
];

export function WarmPipelineBoard({ leads }: { leads: Lead[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [local, setLocal] = useState(leads);

  const byStatus = useMemo(() => {
    const map = new Map<CallStatus, Lead[]>();
    for (const col of WARM_COLUMNS) map.set(col.status, []);
    for (const lead of local) {
      const bucket = map.get(lead.call_status as CallStatus);
      if (bucket) bucket.push(lead);
    }
    return map;
  }, [local]);

  function move(leadId: string, status: CallStatus) {
    setLocal((prev) => prev.map((l) => (l.id === leadId ? { ...l, call_status: status } : l)));
    startTransition(async () => {
      const res = await moveWarmPipelineStatusAction({ leadId, status });
      if (!res.ok) {
        toast.error(res.error);
        setLocal(leads);
        return;
      }
      toast.success(`Moved to ${status}`);
      router.refresh();
    });
  }

  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {WARM_COLUMNS.map((col) => {
        const items = byStatus.get(col.status) ?? [];
        return (
          <Card key={col.status} className={cn("min-w-[15.5rem] flex-1 space-y-2 p-3", col.tone)}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-navy-900">{col.label}</p>
              <Badge variant="slate">{items.length}</Badge>
            </div>
            <ul className="space-y-2">
              {items.map((lead) => (
                <li key={lead.id} className="rounded-md border border-border bg-white p-2.5 shadow-sm">
                  <Link href={`/leads?leadId=${lead.id}`} className="text-sm font-semibold text-navy-900 hover:underline">
                    {lead.business_name}
                  </Link>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {[lead.city_state, lead.category].filter(Boolean).join(" · ") || "—"}
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-slate-600">
                    {formatPhoneDisplay(lead.public_phone)} · {formatINR(lead.starting_price_inr)}
                  </p>
                  <div className="mt-2">
                    <Select
                      disabled={pending}
                      value={lead.call_status}
                      onValueChange={(v) => move(lead.id, v as CallStatus)}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WARM_COLUMNS.map((c) => (
                          <SelectItem key={c.status} value={c.status}>
                            {c.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </li>
              ))}
              {items.length === 0 ? (
                <li className="rounded-md border border-dashed border-border px-2 py-6 text-center text-xs text-muted-foreground">
                  Empty
                </li>
              ) : null}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}

export function WarmPipelineEmpty() {
  return (
    <Card className="p-8 text-center">
      <p className="font-semibold text-navy-900">No warm leads yet</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Mark outcomes as Interested, Demo, or Quote on Today&apos;s Work — they appear here so nothing warm dies.
      </p>
      <Button asChild className="mt-4" variant="accent">
        <Link href="/today">Go to Today&apos;s Work</Link>
      </Button>
    </Card>
  );
}
