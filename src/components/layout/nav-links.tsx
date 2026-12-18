"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { navItemsForRole } from "@/lib/leads/constants";
import { cn } from "@/lib/utils/cn";
import type { UserRole } from "@/types/database";

interface NavLinksProps {
  role: UserRole;
  onNavigate?: () => void;
  className?: string;
}

/** Shared nav list used by the desktop sidebar and the mobile drawer. */
export function NavLinks({ role, onNavigate, className }: NavLinksProps) {
  const pathname = usePathname();
  const items = navItemsForRole(role);

  return (
    <nav aria-label="Primary" className={cn("flex flex-col gap-0.5", className)}>
      {items.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "bg-navy-900 text-white shadow-sm"
                : "text-slate-700 hover:bg-navy-50 hover:text-navy-900",
            )}
          >
            {active ? (
              <span
                aria-hidden="true"
                className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-[#1D6FE9]"
              />
            ) : null}
            <Icon
              className={cn(
                "size-4 shrink-0",
                active ? "text-[#5BA0FF]" : "text-slate-500 group-hover:text-accent-strong",
              )}
              aria-hidden="true"
            />
            <span className="truncate">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
