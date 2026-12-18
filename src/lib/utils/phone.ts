/**
 * Mirrors `public.normalize_phone` in Postgres so client and server agree on
 * the canonical form (E.164-style, +91 default).
 */
export function normalizePhone(input: string | null | undefined): string | null {
  if (input === null || input === undefined) return null;
  const raw = input.trim();
  if (!raw) return null;

  const digits = raw.replace(/\D/g, "");

  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `+91${digits.slice(-10)}`;
  if (raw.startsWith("+") && digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  return digits || null;
}

/** Valid Indian mobile: +91 followed by a 10-digit number starting 6–9. */
export function isValidIndianPhone(input: string | null | undefined): boolean {
  const normalized = normalizePhone(input);
  return normalized !== null && /^\+91[6-9]\d{9}$/.test(normalized);
}

/** Human-friendly display, e.g. "+91 98765 43210". Falls back to the raw value. */
export function formatPhoneDisplay(input: string | null | undefined): string {
  if (!input) return "—";
  const normalized = normalizePhone(input);
  if (!normalized) return input.trim() || "—";
  const match = /^\+91(\d{5})(\d{5})$/.exec(normalized);
  if (match) return `+91 ${match[1]} ${match[2]}`;
  return normalized;
}

/** `tel:` href for click-to-call, or null if no usable number. */
export function telHref(input: string | null | undefined): string | null {
  const normalized = normalizePhone(input);
  return normalized && normalized.startsWith("+") ? `tel:${normalized}` : null;
}

/** wa.me link (digits only, no plus). Optional pre-filled message. */
export function whatsAppHref(
  input: string | null | undefined,
  message?: string,
): string | null {
  const normalized = normalizePhone(input);
  if (!normalized || !normalized.startsWith("+")) return null;
  const base = `https://wa.me/${normalized.slice(1)}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
