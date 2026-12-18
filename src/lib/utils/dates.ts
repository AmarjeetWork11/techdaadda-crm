/**
 * Business-time helpers. TechDaAdda operates in Asia/Kolkata (IST, UTC+5:30, no DST).
 * "Date-only" values (Postgres `date`, e.g. next_followup_at) are `YYYY-MM-DD` strings
 * and are never shifted by timezone.
 */
export const APP_TIME_ZONE = "Asia/Kolkata";

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

const ymdFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** `YYYY-MM-DD` for the given instant, as seen in IST. */
export function toISTDateString(date: Date | string | number = new Date()): string {
  const d = date instanceof Date ? date : new Date(date);
  const parts = ymdFormatter.formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Today's date in IST as `YYYY-MM-DD`. */
export function todayIST(): string {
  return toISTDateString(new Date());
}

function parseDateOnly(value: string): Date | null {
  const m = DATE_ONLY.exec(value);
  if (!m) return null;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Add whole days to a `YYYY-MM-DD` string. */
export function addDaysIST(dateStr: string, days: number): string {
  const base = parseDateOnly(dateStr);
  if (!base) throw new RangeError(`Invalid date-only string: ${dateStr}`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

/** Whole calendar days from `from` to `to` (both `YYYY-MM-DD`). Positive if `to` is later. */
export function diffDays(from: string, to: string): number {
  const a = parseDateOnly(from);
  const b = parseDateOnly(to);
  if (!a || !b) return Number.NaN;
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

export function isBeforeTodayIST(dateStr: string | null | undefined, today = todayIST()): boolean {
  return !!dateStr && dateStr < today;
}

export function isTodayIST(dateStr: string | null | undefined, today = todayIST()): boolean {
  return !!dateStr && dateStr === today;
}

const dateOnlyDisplay = new Intl.DateTimeFormat("en-IN", {
  timeZone: "UTC", // date-only values are already calendar dates
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const dateTimeDisplay = new Intl.DateTimeFormat("en-IN", {
  timeZone: APP_TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const instantDateDisplay = new Intl.DateTimeFormat("en-IN", {
  timeZone: APP_TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const timeDisplay = new Intl.DateTimeFormat("en-IN", {
  timeZone: APP_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** Display a date-only (`YYYY-MM-DD`) or ISO timestamp as "18 Dec 2026" in IST. */
export function formatDateIST(value: string | Date | null | undefined, fallback = "—"): string {
  if (!value) return fallback;
  if (typeof value === "string") {
    const dateOnly = parseDateOnly(value);
    if (dateOnly) return dateOnlyDisplay.format(dateOnly);
  }
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? fallback : instantDateDisplay.format(d);
}

/** Display an instant as "18 Dec 2026, 9:30 am" in IST. */
export function formatDateTimeIST(value: string | Date | null | undefined, fallback = "—"): string {
  if (!value) return fallback;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? fallback : dateTimeDisplay.format(d);
}

export function formatTimeIST(value: string | Date | null | undefined, fallback = "—"): string {
  if (!value) return fallback;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? fallback : timeDisplay.format(d);
}

/** Relative follow-up label: "Overdue by 3 days", "Today", "Tomorrow", "In 5 days". */
export function describeFollowup(dateStr: string | null | undefined, today = todayIST()): string {
  if (!dateStr) return "Not scheduled";
  const delta = diffDays(today, dateStr);
  if (Number.isNaN(delta)) return "Not scheduled";
  if (delta === 0) return "Today";
  if (delta === 1) return "Tomorrow";
  if (delta === -1) return "Overdue by 1 day";
  if (delta < 0) return `Overdue by ${Math.abs(delta)} days`;
  return `In ${delta} days`;
}

/** Value for `<input type="date">` from a date-only string or timestamp. */
export function toDateInputValue(value: string | Date | null | undefined): string {
  if (!value) return "";
  if (typeof value === "string" && DATE_ONLY.test(value)) return value;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? "" : toISTDateString(d);
}

/** Start (inclusive) and end (exclusive) ISO instants of an IST calendar day. */
export function istDayRange(dateStr: string = todayIST()): { start: string; end: string } {
  if (!parseDateOnly(dateStr)) throw new RangeError(`Invalid date-only string: ${dateStr}`);
  const start = new Date(`${dateStr}T00:00:00+05:30`);
  const end = new Date(`${addDaysIST(dateStr, 1)}T00:00:00+05:30`);
  return { start: start.toISOString(), end: end.toISOString() };
}
