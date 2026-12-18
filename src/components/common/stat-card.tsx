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
    <Card className={cn("h-full p-4", href && "transition-colors hover:border-accent")}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">{label}</p>
      <p className={cn("mt-1.5 text-2xl font-bold tabular-nums", TONE_CLASS[tone])}>{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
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
