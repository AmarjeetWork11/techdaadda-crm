"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { createQuotation } from "@/app/actions/quotations";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { parseINR } from "@/lib/utils/currency";
import { addDaysIST, todayIST } from "@/lib/utils/dates";

type NewQuoteStatus = "draft" | "sent" | "accepted" | "rejected" | "expired";

const STATUSES: readonly NewQuoteStatus[] = ["draft", "sent", "accepted", "rejected", "expired"];

interface FormState {
  leadId: string;
  amount: string;
  status: NewQuoteStatus;
  serviceScope: string;
  deliveryTimeline: string;
  validityDate: string;
  paymentTerms: string;
  exclusions: string;
}

interface CreateQuotationDialogProps {
  leads: LeadPickerOption[];
  defaults: { validityDays: number; paymentTerms: string; exclusions: string };
}

export function CreateQuotationDialog({ leads, defaults }: CreateQuotationDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const emptyForm = useMemo<FormState>(
    () => ({
      leadId: "",
      amount: "",
      status: "draft",
      serviceScope: "",
      deliveryTimeline: "",
      validityDate: addDaysIST(todayIST(), defaults.validityDays),
      paymentTerms: defaults.paymentTerms,
      exclusions: defaults.exclusions,
    }),
    [defaults.validityDays, defaults.paymentTerms, defaults.exclusions],
  );
  const [form, setForm] = useState<FormState>(emptyForm);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const amount = parseINR(form.amount);
    if (amount === null || amount <= 0) {
      setError("Amount must be a valid amount greater than zero, e.g. 25000");
      return;
    }
    startTransition(async () => {
      try {
        const res = await createQuotation({
          leadId: form.leadId,
          amountInr: amount,
          status: form.status,
          serviceScope: form.serviceScope || undefined,
          deliveryTimeline: form.deliveryTimeline || undefined,
          paymentTerms: form.paymentTerms || undefined,
          exclusions: form.exclusions || undefined,
          validityDate: form.validityDate || null,
        });
        if (!res.ok) {
          setError(res.error);
          toast.error(res.error);
          return;
        }
        toast.success(`Created ${res.data.reference_number}`);
        setOpen(false);
        setForm(emptyForm);
        router.refresh();
      } catch {
        const message = "Could not create the quotation. Please try again.";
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
        if (o) setForm(emptyForm);
        else setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="accent">
          <Plus /> New quotation
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New quotation</DialogTitle>
          <DialogDescription>Creating a quote makes it the active quote and supersedes the lead&apos;s earlier one.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <LeadPicker id="nq-lead" options={leads} value={form.leadId} onChange={(id) => set("leadId", id)} disabled={pending} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="nq-amount">Amount (INR) *</Label>
              <Input
                id="nq-amount"
                inputMode="decimal"
                required
                placeholder="25000"
                value={form.amount}
                onChange={(e) => set("amount", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nq-status">Status</Label>
              <Select value={form.status} onValueChange={(v) => set("status", v as NewQuoteStatus)}>
                <SelectTrigger id="nq-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nq-timeline">Delivery timeline</Label>
              <Input
                id="nq-timeline"
                maxLength={500}
                placeholder="2–3 weeks"
                value={form.deliveryTimeline}
                onChange={(e) => set("deliveryTimeline", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nq-validity">Valid until</Label>
              <Input id="nq-validity" type="date" value={form.validityDate} onChange={(e) => set("validityDate", e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nq-scope">Service scope</Label>
            <Textarea
              id="nq-scope"
              rows={3}
              maxLength={5000}
              placeholder="Leave blank to use the lead's service scope"
              value={form.serviceScope}
              onChange={(e) => set("serviceScope", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nq-terms">Payment terms</Label>
            <Textarea id="nq-terms" rows={2} maxLength={2000} value={form.paymentTerms} onChange={(e) => set("paymentTerms", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nq-exclusions">Exclusions</Label>
            <Textarea id="nq-exclusions" rows={2} maxLength={2000} value={form.exclusions} onChange={(e) => set("exclusions", e.target.value)} />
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
            <Button type="submit" variant="accent" disabled={pending || !form.leadId || !form.amount.trim()}>
              {pending ? "Creating…" : "Create quotation"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
