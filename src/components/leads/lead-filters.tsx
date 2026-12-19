"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Filter, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PAGE_SIZES } from "@/lib/leads/constants";
import {
  DUPLICATE_LABELS,
  DUE_LABELS,
  LEAD_DUPLICATE_FILTERS,
  LEAD_DUE_FILTERS,
  LEAD_SORTS,
  SORT_LABELS,
  buildLeadsHref,
  countActiveFilters,
  leadsBookPath,
  type LeadUrlState,
} from "@/lib/leads/search-params";
import { CALL_STATUSES, WEBSITE_STATUSES } from "@/lib/leads/status";
import { cn } from "@/lib/utils/cn";

const ALL = "__all__";

/** Common pipeline statuses as one-tap chips. */
const QUICK_STATUSES = [
  "Not called",
  "Interested",
  "Management call",
  "Follow-up",
  "Quote sent",
  "Won",
  "Lost",
] as const;

interface LeadFiltersProps {
  state: LeadUrlState;
  members: Array<{ user_id: string; display_name: string }>;
  categories: string[];
  states: string[];
  isAdmin: boolean;
}

export function LeadFilters({ state, members, categories, states, isAdmin }: LeadFiltersProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(state.q);
  const [minPrice, setMinPrice] = useState(state.minPrice);
  const [maxPrice, setMaxPrice] = useState(state.maxPrice);
  const [city, setCity] = useState(state.city);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(
    Boolean(state.website || state.state || state.city || state.minPrice || state.maxPrice || state.duplicates),
  );

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  function go(overrides: Partial<LeadUrlState>) {
    startTransition(() => {
      router.replace(buildLeadsHref(state, { page: 1, ...overrides }), { scroll: false });
    });
  }

  function onSearch(e: FormEvent) {
    e.preventDefault();
    if (debounceRef.current) clearTimeout(debounceRef.current);
    go({ q: q.trim(), city: city.trim(), minPrice: minPrice.trim(), maxPrice: maxPrice.trim() });
  }

  function onQueryChange(value: string) {
    setQ(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      go({ q: value.trim() });
    }, 280);
  }

  const defaultStatus = isAdmin || state.book === "maintenance" ? "" : "Not called";
  const activeCount = countActiveFilters(state, defaultStatus);
  const allStatusValue = isAdmin ? "" : "all";
  const pick = (key: keyof LeadUrlState) => (value: string) =>
    go({ [key]: value === ALL ? (key === "status" ? allStatusValue : "") : value });

  return (
    <div
      className={cn(
        "mb-4 space-y-3 rounded-xl border border-border bg-card p-3 shadow-sm sm:p-4",
        pending && "opacity-90",
      )}
      aria-busy={pending}
    >
      <form onSubmit={onSearch} className="flex flex-col gap-2 sm:flex-row sm:items-center" role="search">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <Input
            value={q}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search business, city, phone, category or ID"
            aria-label="Search leads"
            className="h-10 border-slate-200 bg-white pl-9"
            maxLength={100}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="accent" disabled={pending}>
            Search
          </Button>
          {activeCount > 0 ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setQ("");
                setCity("");
                setMinPrice("");
                setMaxPrice("");
                startTransition(() => router.replace(leadsBookPath(state.book), { scroll: false }));
              }}
            >
              <X /> Clear ({activeCount})
            </Button>
          ) : null}
        </div>
      </form>

      <div
        className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="group"
        aria-label="Quick status filters"
      >
        <QuickChip
          active={!state.status || state.status === "all"}
          onClick={() => go({ status: allStatusValue })}
          label="All"
        />
        {QUICK_STATUSES.map((s) => (
          <QuickChip
            key={s}
            active={state.status === s}
            onClick={() => go({ status: state.status === s ? allStatusValue : s })}
            label={s}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
        <FilterSelect
          label="Call status"
          value={state.status === "all" ? "" : state.status}
          onChange={pick("status")}
          allLabel="All statuses"
        >
          {CALL_STATUSES.map((s) => (
            <SelectItem key={s} value={s}>
              {s}
            </SelectItem>
          ))}
        </FilterSelect>
        {isAdmin ? (
          <FilterSelect label="Assignee" value={state.assignee} onChange={pick("assignee")} allLabel="Anyone">
            <SelectItem value="unassigned">Unassigned</SelectItem>
            {members.map((m) => (
              <SelectItem key={m.user_id} value={m.user_id}>
                {m.display_name}
              </SelectItem>
            ))}
          </FilterSelect>
        ) : null}
        <FilterSelect label="Follow-up" value={state.due} onChange={pick("due")} allLabel="Any follow-up">
          {LEAD_DUE_FILTERS.map((d) => (
            <SelectItem key={d} value={d}>
              {DUE_LABELS[d]}
            </SelectItem>
          ))}
        </FilterSelect>
        <FilterSelect label="Category" value={state.category} onChange={pick("category")} allLabel="All categories">
          {state.category && !categories.includes(state.category) ? (
            <SelectItem value={state.category}>{state.category}</SelectItem>
          ) : null}
          {categories.map((c) => (
            <SelectItem key={c} value={c}>
              {c}
            </SelectItem>
          ))}
        </FilterSelect>
        <FilterSelect
          label="Sort"
          value={state.sort === "updated" ? "" : state.sort}
          onChange={pick("sort")}
          allLabel={SORT_LABELS.updated}
        >
          {LEAD_SORTS.filter((s) => s !== "updated").map((s) => (
            <SelectItem key={s} value={s}>
              {SORT_LABELS[s]}
            </SelectItem>
          ))}
        </FilterSelect>
        <FilterSelect
          label="Per page"
          value={String(state.pageSize)}
          onChange={(v) => go({ pageSize: Number(v) })}
          allLabel={null}
        >
          {PAGE_SIZES.map((n) => (
            <SelectItem key={n} value={String(n)}>
              {n} per page
            </SelectItem>
          ))}
        </FilterSelect>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 text-slate-700"
          onClick={() => setAdvancedOpen((o) => !o)}
          aria-expanded={advancedOpen}
        >
          <Filter className="size-3.5" />
          More filters
          <ChevronDown className={cn("size-3.5 transition-transform", advancedOpen && "rotate-180")} />
        </Button>
        {isAdmin ? (
          <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="size-4 accent-[var(--accent-strong)]"
              checked={state.archived}
              onChange={(e) => go({ archived: e.target.checked })}
            />
            Archived only
          </label>
        ) : null}
      </div>

      {advancedOpen ? (
        <div className="grid grid-cols-1 gap-3 rounded-lg border border-dashed border-border bg-surface/80 p-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
          <FilterSelect label="Website status" value={state.website} onChange={pick("website")} allLabel="Any website">
            {WEBSITE_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </FilterSelect>
          <FilterSelect label="State" value={state.state} onChange={pick("state")} allLabel="Any state">
            {state.state && !states.includes(state.state) ? (
              <SelectItem value={state.state}>{state.state}</SelectItem>
            ) : null}
            {states.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </FilterSelect>
          <div className="space-y-1.5">
            <Label htmlFor="lead-city" className="text-xs text-slate-600">
              City contains
            </Label>
            <Input
              id="lead-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. Patna"
              className="h-9 bg-white"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lead-min-price" className="text-xs text-slate-600">
              Min price (INR)
            </Label>
            <Input
              id="lead-min-price"
              inputMode="numeric"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value.replace(/[^\d]/g, ""))}
              placeholder="0"
              className="h-9 bg-white"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lead-max-price" className="text-xs text-slate-600">
              Max price (INR)
            </Label>
            <Input
              id="lead-max-price"
              inputMode="numeric"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value.replace(/[^\d]/g, ""))}
              placeholder="50000"
              className="h-9 bg-white"
            />
          </div>
          <FilterSelect
            label="Duplicates"
            value={state.duplicates}
            onChange={pick("duplicates")}
            allLabel="No duplicate filter"
          >
            {LEAD_DUPLICATE_FILTERS.map((d) => (
              <SelectItem key={d} value={d}>
                {DUPLICATE_LABELS[d]}
              </SelectItem>
            ))}
          </FilterSelect>
          <div className="col-span-2 flex items-end md:col-span-3 xl:col-span-6">
            <Button type="button" variant="outline" size="sm" onClick={onSearch} disabled={pending}>
              Apply city & price
            </Button>
          </div>
        </div>
      ) : null}

      {activeCount > 0 ? (
        <div className="flex flex-wrap gap-1.5" aria-label="Active filters">
          {state.status ? <ActivePill label={`Status: ${state.status}`} onClear={() => go({ status: "" })} /> : null}
          {state.due ? <ActivePill label={`Follow-up: ${DUE_LABELS[state.due as keyof typeof DUE_LABELS] ?? state.due}`} onClear={() => go({ due: "" })} /> : null}
          {state.assignee ? (
            <ActivePill
              label={`Assignee: ${state.assignee === "unassigned" ? "Unassigned" : members.find((m) => m.user_id === state.assignee)?.display_name ?? "User"}`}
              onClear={() => go({ assignee: "" })}
            />
          ) : null}
          {state.category ? <ActivePill label={`Category: ${state.category}`} onClear={() => go({ category: "" })} /> : null}
          {state.state ? <ActivePill label={`State: ${state.state}`} onClear={() => go({ state: "" })} /> : null}
          {state.city ? <ActivePill label={`City: ${state.city}`} onClear={() => go({ city: "" })} /> : null}
          {state.website ? <ActivePill label={`Website: ${state.website}`} onClear={() => go({ website: "" })} /> : null}
          {state.duplicates ? (
            <ActivePill
              label={DUPLICATE_LABELS[state.duplicates as keyof typeof DUPLICATE_LABELS] ?? state.duplicates}
              onClear={() => go({ duplicates: "" })}
            />
          ) : null}
          {(state.minPrice || state.maxPrice) && (
            <ActivePill
              label={`Price: ${state.minPrice || "0"}–${state.maxPrice || "∞"}`}
              onClear={() => go({ minPrice: "", maxPrice: "" })}
            />
          )}
          {state.q ? <ActivePill label={`Search: ${state.q}`} onClear={() => go({ q: "" })} /> : null}
          {state.archived ? <ActivePill label="Archived" onClear={() => go({ archived: false })} /> : null}
        </div>
      ) : null}
    </div>
  );
}

function QuickChip({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
        active
          ? "border-navy-900 bg-navy-900 text-white"
          : "border-border bg-white text-slate-700 hover:border-navy-300 hover:bg-navy-50",
      )}
      aria-pressed={active}
    >
      {label}
    </button>
  );
}

function ActivePill({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <Badge variant="navy" className="gap-1 pr-1">
      <span className="max-w-[14rem] truncate">{label}</span>
      <button
        type="button"
        onClick={onClear}
        className="rounded-full p-0.5 hover:bg-navy-200"
        aria-label={`Remove filter ${label}`}
      >
        <X className="size-3" />
      </button>
    </Badge>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  allLabel,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  allLabel: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-slate-600">{label}</Label>
      <Select value={value || (allLabel === null ? undefined : ALL)} onValueChange={onChange}>
        <SelectTrigger aria-label={label} className="h-9 bg-white">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {allLabel !== null ? <SelectItem value={ALL}>{allLabel}</SelectItem> : null}
          {children}
        </SelectContent>
      </Select>
    </div>
  );
}
