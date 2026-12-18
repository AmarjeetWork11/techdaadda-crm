"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { PhoneCall } from "lucide-react";
import { toast } from "sonner";
import { logCallAction } from "@/app/actions/leads";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CALL_STATUSES, type CallStatus } from "@/lib/leads/status";
import { todayIST } from "@/lib/utils/dates";

/** Outcomes that live in the pipeline and need a follow-up date to stay actionable. */
const NEEDS_DATE: readonly CallStatus[] = ["Management call", "Quote requested", "Quote sent", "Follow-up"];

interface LogCallFormProps {
  leadId: string;
  currentStatus: CallStatus;
  currentFollowup: string | null;
  disabled?: boolean;
  disabledReason?: string;
  onLogged?: () => void;
}

export function LogCallForm({
  leadId,
  currentStatus,
  currentFollowup,
  disabled,
  disabledReason,
  onLogged,
}: LogCallFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [outcome, setOutcome] = useState<CallStatus>("No answer");
  const [note, setNote] = useState("");
  const [nextFollowup, setNextFollowup] = useState("");

  const needsDate = NEEDS_DATE.includes(outcome) && !nextFollowup && !currentFollowup;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (disabled) return;
    startTransition(async () => {
      const res = await logCallAction({
        leadId,
        outcome,
        note: note.trim() || undefined,
        nextFollowup: nextFollowup || null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Call logged — status is now ${res.data.call_status}`);
      setNote("");
      setNextFollowup("");
      router.refresh();
      onLogged?.();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Current status: <strong className="text-foreground">{currentStatus}</strong>. Logging a call sets the status to the
        outcome you choose and appends your note to the lead.
      </p>
      {disabled && disabledReason ? (
        <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {disabledReason}
        </p>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor="call-outcome">Outcome</Label>
        <Select value={outcome} onValueChange={(v) => setOutcome(v as CallStatus)} disabled={disabled || pending}>
          <SelectTrigger id="call-outcome">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CALL_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="call-note">Call note</Label>
        <Textarea
          id="call-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={2000}
          rows={4}
          placeholder="What was discussed? Who did you speak to?"
          disabled={disabled || pending}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="call-followup">Next follow-up date</Label>
        <Input
          id="call-followup"
          type="date"
          min={todayIST()}
          value={nextFollowup}
          onChange={(e) => setNextFollowup(e.target.value)}
          disabled={disabled || pending}
        />
        {needsDate ? (
          <p className="text-xs text-amber-800">
            {outcome} leads need a follow-up date, otherwise they stay without a next step. Leave blank only if you will
            set it later.
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">Leave blank to keep the existing follow-up date.</p>
        )}
      </div>
      <Button type="submit" variant="accent" disabled={disabled || pending}>
        <PhoneCall /> {pending ? "Logging…" : "Log call"}
      </Button>
    </form>
  );
}
