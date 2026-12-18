const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const inrFormatterWithPaise = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrCompactFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  notation: "compact",
  maximumFractionDigits: 1,
});

export interface FormatINROptions {
  /** Always show paise (2 decimals). Default: only when the amount has paise. */
  paise?: boolean;
  /** Compact notation, e.g. ₹1.2L / ₹3.4Cr. */
  compact?: boolean;
  /** Text returned for null / undefined / non-finite values. */
  fallback?: string;
}

/** Format an amount as Indian Rupees with lakh/crore grouping, e.g. ₹1,25,000. */
export function formatINR(
  value: number | string | null | undefined,
  options: FormatINROptions = {},
): string {
  const { paise, compact = false, fallback = "—" } = options;
  if (value === null || value === undefined || value === "") return fallback;
  const amount = typeof value === "number" ? value : parseINR(value);
  if (amount === null || !Number.isFinite(amount)) return fallback;

  if (compact) return inrCompactFormatter.format(amount);
  const hasPaise = Math.round(amount * 100) % 100 !== 0;
  return (paise || hasPaise ? inrFormatterWithPaise : inrFormatter).format(amount);
}

const MULTIPLIERS: Record<string, number> = {
  k: 1_000,
  l: 100_000,
  lac: 100_000,
  lakh: 100_000,
  lakhs: 100_000,
  cr: 10_000_000,
  crore: 10_000_000,
  crores: 10_000_000,
};

/**
 * Parse user-entered rupee text ("₹1,25,000", "Rs. 7999", "7.5k", "2 lakh").
 * Returns null when no valid non-negative amount can be extracted.
 */
export function parseINR(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") {
    return Number.isFinite(input) && input >= 0 ? input : null;
  }

  const text = input
    .trim()
    .toLowerCase()
    .replace(/₹|rs\.?|inr|\/-/g, "")
    .replace(/,/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;

  const match = /^(\d+(?:\.\d+)?|\.\d+)\s*([a-z]+)?$/.exec(text);
  if (!match) return null;

  const base = Number.parseFloat(match[1]);
  const suffix = match[2];
  let multiplier = 1;
  if (suffix) {
    const known = MULTIPLIERS[suffix];
    if (known === undefined) return null;
    multiplier = known;
  }

  const result = Math.round(base * multiplier * 100) / 100;
  return Number.isFinite(result) ? result : null;
}
