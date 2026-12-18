"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import { updateSettings } from "@/app/actions/settings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { parseINR } from "@/lib/utils/currency";
import type { WorkspaceSettings } from "@/types/database";

const PRICE_LABELS: Record<string, string> = {
  coaching: "Coaching",
  school_clinic: "School / clinic",
  gym_salon: "Gym / salon",
  restaurant: "Restaurant",
  banquet_construction: "Banquet / construction",
  movers: "Movers",
  library: "Library",
  maintenance_monthly: "Maintenance (monthly)",
  bug_fixing: "Bug fixing",
  custom_app_crm_pilot: "Custom app / CRM pilot",
  b2b_website_min: "B2B website (min)",
  b2b_website_max: "B2B website (max)",
};

function priceLabel(key: string): string {
  return PRICE_LABELS[key] ?? key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function SettingsForm({ settings }: { settings: WorkspaceSettings }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    company_display_name: settings.company_display_name,
    founder_name: settings.founder_name,
    business_lead_name: settings.business_lead_name,
    office_location: settings.office_location,
    daily_call_target: String(settings.daily_call_target),
    lead_target: String(settings.lead_target),
    quote_validity_days: String(settings.quote_validity_days),
    payment_terms: settings.payment_terms,
    quote_exclusions: settings.quote_exclusions,
    whatsapp_template: settings.whatsapp_template,
  });
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(settings.price_defaults ?? {}).map(([k, v]) => [k, String(v)])),
  );

  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const price_defaults: Record<string, number> = {};
    for (const [key, raw] of Object.entries(prices)) {
      if (!raw.trim()) continue;
      const value = parseINR(raw);
      if (value === null) {
        setError(`${priceLabel(key)} must be a valid amount`);
        return;
      }
      price_defaults[key] = value;
    }

    startTransition(async () => {
      try {
        const res = await updateSettings({
          company_display_name: form.company_display_name.trim(),
          founder_name: form.founder_name.trim(),
          business_lead_name: form.business_lead_name.trim(),
          office_location: form.office_location.trim(),
          daily_call_target: Number(form.daily_call_target),
          lead_target: Number(form.lead_target),
          quote_validity_days: Number(form.quote_validity_days),
          payment_terms: form.payment_terms,
          quote_exclusions: form.quote_exclusions,
          whatsapp_template: form.whatsapp_template,
          price_defaults,
        });
        if (!res.ok) {
          setError(res.error);
          toast.error(res.error);
          return;
        }
        toast.success("Settings saved");
        router.refresh();
      } catch {
        const message = "Could not save settings. Please try again.";
        setError(message);
        toast.error(message);
      }
    });
  }

  const priceKeys = Object.keys(prices);

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Company</CardTitle>
          <CardDescription>Shown on printed quotations.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="st-company">Company display name *</Label>
            <Input id="st-company" required maxLength={120} value={form.company_display_name} onChange={(e) => set("company_display_name", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="st-location">Office location *</Label>
            <Input id="st-location" required maxLength={200} value={form.office_location} onChange={(e) => set("office_location", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="st-founder">Founder name *</Label>
            <Input id="st-founder" required maxLength={120} value={form.founder_name} onChange={(e) => set("founder_name", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="st-lead">Business lead name *</Label>
            <Input id="st-lead" required maxLength={120} value={form.business_lead_name} onChange={(e) => set("business_lead_name", e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Targets &amp; quotations</CardTitle>
          <CardDescription>Used on the overview dashboard and as defaults for new quotations.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="st-calls">Daily call target</Label>
              <Input id="st-calls" type="number" min={0} max={1000} step={1} required value={form.daily_call_target} onChange={(e) => set("daily_call_target", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-leads">Lead target</Label>
              <Input id="st-leads" type="number" min={0} max={100000} step={1} required value={form.lead_target} onChange={(e) => set("lead_target", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-validity">Quote validity (days)</Label>
              <Input id="st-validity" type="number" min={1} max={365} step={1} required value={form.quote_validity_days} onChange={(e) => set("quote_validity_days", e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="st-terms">Default payment terms</Label>
            <Textarea id="st-terms" rows={3} maxLength={2000} value={form.payment_terms} onChange={(e) => set("payment_terms", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="st-exclusions">Default exclusions</Label>
            <Textarea id="st-exclusions" rows={3} maxLength={2000} value={form.quote_exclusions} onChange={(e) => set("quote_exclusions", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="st-whatsapp">WhatsApp follow-up template</Label>
            <Textarea id="st-whatsapp" rows={3} maxLength={2000} value={form.whatsapp_template} onChange={(e) => set("whatsapp_template", e.target.value)} />
          </div>
        </CardContent>
      </Card>

      {priceKeys.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Price defaults (INR)</CardTitle>
            <CardDescription>Starting prices by category. Leave a field blank to remove it.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {priceKeys.map((key) => (
              <div key={key} className="space-y-1.5">
                <Label htmlFor={`st-price-${key}`}>{priceLabel(key)}</Label>
                <Input
                  id={`st-price-${key}`}
                  inputMode="decimal"
                  value={prices[key]}
                  onChange={(e) => setPrices((p) => ({ ...p, [key]: e.target.value }))}
                />
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="accent" disabled={pending}>
        {pending ? "Saving…" : "Save settings"}
      </Button>
    </form>
  );
}
