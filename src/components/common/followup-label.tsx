import { describeFollowup, formatDateIST, todayIST } from "@/lib/utils/dates";
import { cn } from "@/lib/utils/cn";

/** Follow-up date with overdue / today emphasis. Renders a muted dash when no date is set. */
export function FollowupLabel({
  date,
  showRelative = false,
  missingText = "—",
  className,
}: {
  date: string | null | undefined;
  showRelative?: boolean;
  missingText?: string;
  className?: string;
}) {
  if (!date) return <span className={cn("text-muted-foreground", className)}>{missingText}</span>;
  const today = todayIST();
  const tone = date < today ? "text-red-700 font-semibold" : date === today ? "text-amber-800 font-semibold" : "text-foreground";
  return (
    <span className={cn("whitespace-nowrap", tone, className)}>
      {formatDateIST(date)}
      {showRelative ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">({describeFollowup(date, today)})</span> : null}
    </span>
  );
}
