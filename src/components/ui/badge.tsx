import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils/cn";

const badgeVariants = cva(
  "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-transparent bg-secondary text-secondary-foreground",
        outline: "border-border bg-background text-foreground",
        navy: "border-navy-200 bg-navy-50 text-navy-800",
        teal: "border-teal-200 bg-teal-50 text-teal-800",
        blue: "border-sky-200 bg-sky-50 text-sky-900",
        amber: "border-amber-300 bg-amber-50 text-amber-900",
        red: "border-red-200 bg-red-50 text-red-800",
        green: "border-green-200 bg-green-50 text-green-800",
        slate: "border-slate-200 bg-slate-100 text-slate-700",
        destructive: "border-transparent bg-destructive text-destructive-foreground",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
