const BARE_DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d{1,5})?(?:[/?#]\S*)?$/i;

export interface SafeHttpUrlOptions {
  /** Accept scheme-less domains like "example.com" and upgrade to https. Default true. */
  allowBareDomain?: boolean;
}

/**
 * Return a normalised URL string only if it is a plain http(s) URL.
 * Rejects javascript:, data:, file:, vbscript:, credentials-in-URL, etc.
 */
export function safeHttpUrl(
  input: string | null | undefined,
  { allowBareDomain = true }: SafeHttpUrlOptions = {},
): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed || /[\u0000-\u001f\u007f\s]/.test(trimmed)) return null;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (!allowBareDomain || !BARE_DOMAIN.test(candidate)) return null;
    candidate = `https://${candidate}`;
  }

  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}
