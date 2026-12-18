import type { CallStatus } from "@/lib/leads/status";

/** Warm statuses shown on the Interest → Won board (shared by server + client). */
export const WARM_COLUMNS: { status: CallStatus; label: string; tone: string }[] = [
  { status: "Interested", label: "Interested", tone: "border-green-200 bg-green-50/50" },
  { status: "Management call", label: "Demo / Mgmt", tone: "border-amber-200 bg-amber-50/50" },
  { status: "Quote requested", label: "Quote req.", tone: "border-sky-200 bg-sky-50/50" },
  { status: "Quote sent", label: "Quote sent", tone: "border-indigo-200 bg-indigo-50/40" },
  { status: "Follow-up", label: "Follow-up", tone: "border-orange-200 bg-orange-50/40" },
  { status: "Won", label: "Won", tone: "border-emerald-300 bg-emerald-50/60" },
];

export const WARM_STATUSES = WARM_COLUMNS.map((c) => c.status);

export type WarmLeadCard = {
  id: string;
  business_name: string;
  city_state: string | null;
  category: string | null;
  public_phone: string | null;
  starting_price_inr: number | null;
  call_status: CallStatus;
  assigned_to: string | null;
  next_followup_at: string | null;
  version: number;
  updated_at?: string;
};
