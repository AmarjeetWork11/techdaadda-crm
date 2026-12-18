"use client";

import Link from "next/link";
import { LogOut, Search, UserRound } from "lucide-react";
import { MobileNav } from "@/components/layout/mobile-nav";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSignOut } from "@/lib/auth/use-sign-out";
import type { UserRole } from "@/types/database";

interface TopbarProps {
  displayName: string;
  email: string | null;
  role: UserRole;
  workspaceName: string;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase();
}

export function Topbar({ displayName, email, role, workspaceName }: TopbarProps) {
  const { signOut, isSigningOut } = useSignOut();

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-background/95 px-2 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:gap-3 sm:px-5">
      <MobileNav role={role} workspaceName={workspaceName} />

      <Link
        href="/leads"
        className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-md border border-input bg-surface px-3 text-sm text-slate-600 transition-colors hover:border-accent hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:max-w-md sm:flex-none"
        aria-label="Search leads"
      >
        <Search className="size-4 shrink-0 text-slate-500" aria-hidden="true" />
        <span className="truncate">Search leads…</span>
      </Link>

      <div className="ml-auto flex items-center gap-2">
        <Badge variant={role === "ADMIN" ? "navy" : "teal"} className="hidden sm:inline-flex">
          {role === "ADMIN" ? "Admin" : "Sales"}
        </Badge>

        <DropdownMenu>
          <DropdownMenuTrigger
            className="flex items-center gap-2 rounded-full p-0.5 pr-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:rounded-md sm:py-1 sm:pl-1 sm:pr-2 sm:hover:bg-muted"
            aria-label="Open profile menu"
          >
            <Avatar>
              <AvatarFallback>{initials(displayName)}</AvatarFallback>
            </Avatar>
            <span className="hidden max-w-32 truncate text-sm font-medium text-navy-900 sm:block">
              {displayName}
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel className="flex flex-col gap-0.5 font-normal">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                <UserRound className="size-4 text-slate-500" aria-hidden="true" />
                {displayName}
              </span>
              {email && <span className="truncate text-xs text-muted-foreground">{email}</span>}
              <span className="text-xs text-muted-foreground">
                {role === "ADMIN" ? "Admin" : "Sales"} · {workspaceName}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={isSigningOut}
              onSelect={(event) => {
                event.preventDefault();
                void signOut();
              }}
            >
              <LogOut aria-hidden="true" />
              {isSigningOut ? "Signing out…" : "Sign out"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
