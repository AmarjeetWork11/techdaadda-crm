const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Neutralise CSV/spreadsheet formula injection in exported cells.
 *
 * Any text cell whose first meaningful character is `=`, `+`, `-`, `@`
 * (or a tab / carriage return) is prefixed with a single quote so Excel,
 * Sheets and Numbers treat it as plain text. Real numbers are left untouched
 * so negative amounts remain numeric.
 */
export function escapeCsvFormulaInjection(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (value instanceof Date) return value.toISOString();

  const text = typeof value === "string" ? value : String(value);
  if (!text) return "";
  // Check both the raw and the whitespace-trimmed start: some apps ignore leading spaces.
  if (FORMULA_PREFIX.test(text) || FORMULA_PREFIX.test(text.trimStart())) {
    return `'${text}`;
  }
  return text;
}

/** Apply {@link escapeCsvFormulaInjection} to every value of a row object. */
export function escapeCsvRow<T extends Record<string, unknown>>(
  row: T,
): Record<keyof T, string> {
  const out = {} as Record<keyof T, string>;
  for (const key of Object.keys(row) as Array<keyof T>) {
    out[key] = escapeCsvFormulaInjection(row[key]);
  }
  return out;
}

/** Formula-safe + RFC4180 quoted CSV cell. */
export function escapeCsvCell(value: unknown): string {
  const text = escapeCsvFormulaInjection(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}
