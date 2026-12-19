export type QueueBook = "website" | "maintenance";

export function parseQueueBook(value: string | null | undefined): QueueBook {
  return value === "maintenance" ? "maintenance" : "website";
}

export function missingQueueBookColumn(message: string | undefined): boolean {
  return Boolean(message && /book/i.test(message) && /column|does not exist|schema cache/i.test(message));
}

export function queueTodayPath(book: QueueBook): string {
  return book === "maintenance" ? "/maintenance-today" : "/today";
}

export function queueFollowupsPath(book: QueueBook): string {
  return book === "maintenance" ? "/maintenance-follow-ups" : "/follow-ups";
}

export function queueLeadsPath(book: QueueBook): string {
  return book === "maintenance" ? "/maintenance-leads" : "/leads";
}
