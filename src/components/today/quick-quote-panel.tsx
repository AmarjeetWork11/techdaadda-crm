"use client";

import { useState, useTransition } from "react";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import { createQuotation } from "@/app/actions/quotations";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { parseINR } from "@/lib/utils/currency";

export function QuickQuotePanel({
  leadId,
  defaultAmount,
  onDone,
}: {
  leadId: string;
  defaultAmount?: number | null;
  onDone?: () => void;
}) {
  const [amount, setAmount] = useState(defaultAmount != null ? String(defaultAmount) : "");
  const [status, setStatus] = useState<"draft" | "sent">("draft");
  const [busy, startTransition] = useTransition();

  function save() {
    const parsed = parseINR(amount);
    if (parsed === null || parsed <= 0) {
      toast.error("Enter a valid quote amount");
      return;
    }
    startTransition(async () => {
      const res = await createQuotation({
        leadId,
        amountInr: parsed,
        status,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`${res.data.reference_number} · ${status}`);
      onDone?.();
    });
  }

  return (
    <div className="space-y-3 rounded-lg border border-teal-200 bg-teal-50/60 p-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-teal-900">
        <FileText className="size-4" /> Quick quotation
      </p>
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem_auto]">
        <div className="space-y-1.5">
          <Label htmlFor="qq-amt">Amount (INR)</Label>
          <Input
            id="qq-amt"
            inputMode="decimal"
            placeholder="e.g. 25000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Status</Label>
          <Select value={status} onValueChange={(v) => setStatus(v as "draft" | "sent")}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="sent">Sent</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-end">
          <Button disabled={busy} onClick={save} className="w-full sm:w-auto">
            {busy ? "Saving…" : "Create quote"}
          </Button>
        </div>
      </div>
    </div>
  );
}
