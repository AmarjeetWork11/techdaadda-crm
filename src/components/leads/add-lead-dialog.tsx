"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { createLead } from "@/app/actions/leads";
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

interface FormState {
  business_name: string;
  city_state: string;
  public_phone: string;
  starting_price: string;
  category: string;
  notes: string;
  assigned_to_self: boolean;
}

const EMPTY: FormState = {
  business_name: "",
  city_state: "",
  public_phone: "",
  starting_price: "",
  category: "",
  notes: "",
  assigned_to_self: true,
};

export function AddLeadDialog({ isAdmin }: { isAdmin: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    let price: number | undefined;
    if (form.starting_price.trim()) {
      const parsed = parseINR(form.starting_price);
      if (parsed === null) {
        setError("Starting price must be a valid amount, e.g. 7999");
        return;
      }
      price = parsed;
    }
    startTransition(async () => {
      const res = await createLead({
        business_name: form.business_name,
        city_state: form.city_state || undefined,
        public_phone: form.public_phone || undefined,
        starting_price_inr: price,
        category: form.category || undefined,
        call_status: "Not called",
        website_status: "Unverified",
        notes: form.notes || undefined,
        assigned_to_self: isAdmin ? form.assigned_to_self : true,
      });
      if (!res.ok) {
        setError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success(`Added ${res.data.business_name}`);
      setOpen(false);
      setForm(EMPTY);
      router.push(`/leads?lead=${res.data.id}`);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="accent">
          <Plus /> Add lead
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add lead</DialogTitle>
          <DialogDescription>Quick add — open the lead after to fill pitch, script and follow-up.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="al-name">Business name *</Label>
            <Input
              id="al-name"
              required
              autoFocus
              maxLength={300}
              value={form.business_name}
              onChange={(e) => set("business_name", e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="al-city">City / State</Label>
              <Input
                id="al-city"
                maxLength={200}
                placeholder="Patna, Bihar"
                value={form.city_state}
                onChange={(e) => set("city_state", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="al-phone">Phone</Label>
              <Input
                id="al-phone"
                type="tel"
                maxLength={40}
                value={form.public_phone}
                onChange={(e) => set("public_phone", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="al-price">Starting price (INR)</Label>
              <Input
                id="al-price"
                inputMode="decimal"
                placeholder="7999"
                value={form.starting_price}
                onChange={(e) => set("starting_price", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="al-category">Category</Label>
              <Input
                id="al-category"
                maxLength={120}
                placeholder="Coaching, Gym…"
                value={form.category}
                onChange={(e) => set("category", e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="al-notes">Notes</Label>
            <Textarea
              id="al-notes"
              rows={2}
              maxLength={10000}
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
            />
          </div>
          {isAdmin ? (
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-[var(--accent-strong)]"
                checked={form.assigned_to_self}
                onChange={(e) => set("assigned_to_self", e.target.checked)}
              />
              Assign to me
            </label>
          ) : null}
          {error ? (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" disabled={pending || !form.business_name.trim()}>
              {pending ? "Adding…" : "Add lead"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
