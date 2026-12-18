"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { recordPayment } from "@/app/actions/payments";
import { LeadPicker, type LeadPickerOption } from "@/components/common/lead-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { parseINR } from "@/lib/utils/currency";
import { todayIST } from "@/lib/utils/dates";

interface FormState {
  leadId: string;
  amount: string;
  paidAt: string;
  method: string;
  reference: string;
  note: string;
}

function emptyForm(): FormState {
  return { leadId: "", amount: "", paidAt: todayIST(), method: "", reference: "", note: "" };
}

export function RecordPaymentDialog({ leads }: { leads: LeadPickerOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const amount = parseINR(form.amount);
    if (amount === null || amount <= 0) {
      setError("Amount must be a valid amount greater than zero, e.g. 7999");
      return;
    }
    startTransition(async () => {
      try {
        const res = await recordPayment({
          leadId: form.leadId,
          amountInr: amount,
          paidAt: form.paidAt,
          method: form.method.trim() || undefined,
          reference: form.reference.trim() || undefined,
          note: form.note.trim() || undefined,
        });
        if (!res.ok) {
          setError(res.error);
          toast.error(res.error);
          return;
        }
        toast.success("Payment recorded");
        setOpen(false);
        router.refresh();
      } catch {
        const message = "Could not record the payment. Please try again.";
        setError(message);
        toast.error(message);
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setForm(emptyForm());
        else setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="accent">
          <Plus /> Record payment
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record payment</DialogTitle>
          <DialogDescription>Log a payment received from a client. Dates are in IST.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <LeadPicker id="rp-lead" options={leads} value={form.leadId} onChange={(id) => set("leadId", id)} disabled={pending} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="rp-amount">Amount (INR) *</Label>
              <Input
                id="rp-amount"
                inputMode="decimal"
                required
                placeholder="7999"
                value={form.amount}
                onChange={(e) => set("amount", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rp-date">Paid on *</Label>
              <Input id="rp-date" type="date" required value={form.paidAt} onChange={(e) => set("paidAt", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rp-method">Method</Label>
              <Input
                id="rp-method"
                maxLength={80}
                placeholder="UPI, bank transfer, cash…"
                value={form.method}
                onChange={(e) => set("method", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rp-reference">Reference</Label>
              <Input
                id="rp-reference"
                maxLength={120}
                placeholder="Transaction ID"
                value={form.reference}
                onChange={(e) => set("reference", e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rp-note">Note</Label>
            <Textarea id="rp-note" rows={2} maxLength={1000} value={form.note} onChange={(e) => set("note", e.target.value)} />
          </div>
          {error ? (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" disabled={pending || !form.leadId || !form.amount.trim() || !form.paidAt}>
              {pending ? "Saving…" : "Record payment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
