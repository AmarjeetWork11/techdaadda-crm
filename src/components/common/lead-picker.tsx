"use client";

import { useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils/cn";

export interface LeadPickerOption {
  id: string;
  business_name: string;
  city_state: string | null;
}

interface LeadPickerProps {
  options: LeadPickerOption[];
  value: string;
  onChange: (id: string) => void;
  label?: string;
  id: string;
  disabled?: boolean;
}

/** Search-as-you-type lead selector; shows at most 8 matches so large workspaces stay usable. */
export function LeadPicker({ options, value, onChange, label = "Lead", id, disabled }: LeadPickerProps) {
  const [query, setQuery] = useState("");
  const selected = options.find((o) => o.id === value);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? options.filter((o) => `${o.business_name} ${o.city_state ?? ""}`.toLowerCase().includes(q))
      : options;
    return list.slice(0, 8);
  }, [options, query]);

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label} *</Label>
      {selected ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-accent bg-accent-soft px-3 py-2 text-sm">
          <span className="min-w-0 truncate font-semibold text-navy-900">
            {selected.business_name}
            {selected.city_state ? <span className="font-normal text-muted-foreground"> · {selected.city_state}</span> : null}
          </span>
          <button
            type="button"
            className="shrink-0 text-xs font-semibold text-accent-strong hover:underline disabled:opacity-50"
            onClick={() => onChange("")}
            disabled={disabled}
          >
            Change
          </button>
        </div>
      ) : (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <Input
              id={id}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type a business or city"
              className="pl-9"
              autoComplete="off"
              disabled={disabled}
            />
          </div>
          {options.length === 0 ? (
            <p className="text-xs text-muted-foreground">No leads available to choose from.</p>
          ) : matches.length === 0 ? (
            <p className="text-xs text-muted-foreground">No leads match “{query}”.</p>
          ) : (
            <ul role="listbox" aria-label={label} className="max-h-48 divide-y divide-border overflow-y-auto rounded-md border border-border">
              {matches.map((o) => (
                <li key={o.id} role="option" aria-selected={false}>
                  <button
                    type="button"
                    onClick={() => onChange(o.id)}
                    className={cn("flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-navy-50 focus-visible:bg-navy-50 focus-visible:outline-none")}
                  >
                    <span className="min-w-0 truncate">
                      <span className="font-medium">{o.business_name}</span>
                      {o.city_state ? <span className="text-muted-foreground"> · {o.city_state}</span> : null}
                    </span>
                    <Check className="size-4 shrink-0 opacity-0" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
