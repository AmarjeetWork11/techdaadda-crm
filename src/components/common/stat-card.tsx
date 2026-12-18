import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils/cn";

type Tone = "default" | "teal" | "red" | "amber" | "green";

const TONE_CLASS: Record<Tone, string> = {
  default: "text-navy-900",
  teal: "text-accent-strong",
  red: "text-red-700",
  amber: "text-amber-800",
  green: "text-green-700",
};

interface StatCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
  href?: string;
}

export function StatCard({ label, value, hint, tone = "default", href }: StatCardProps) {
  const body = (
    <Card className={cn("h-full p-3 sm:p-4", href && "transition-colors hover:border-accent")}>
      <p className="text-[10px] font-semibold uppercase leading-tight tracking-wide text-slate-600 sm:text-xs">
        {label}
      </p>
      <p className={cn("mt-1.5 text-xl font-bold tabular-nums sm:text-2xl", TONE_CLASS[tone])}>{value}</p>
      {hint ? <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground sm:text-xs">{hint}</p> : null}
    </Card>
  );
  return href ? (
    <Link
      href={href}
      className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {body}
    </Link>
  ) : (
    body
  );
}
