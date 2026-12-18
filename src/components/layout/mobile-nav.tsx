"use client";

import { useState } from "react";
import { Menu } from "lucide-react";
import { BrandLink } from "@/components/layout/brand";
import { NavLinks } from "@/components/layout/nav-links";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { UserRole } from "@/types/database";

interface MobileNavProps {
  role: UserRole;
  workspaceName: string;
}

/** Collapsible navigation drawer for screens below `lg`. */
export function MobileNav({ role, workspaceName }: MobileNavProps) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation menu">
          <Menu />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="flex w-[min(20rem,100vw)] max-w-none flex-col gap-0 p-0 pt-[env(safe-area-inset-top)]">
        <SheetHeader className="border-b border-border p-4">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">
            Main navigation for {workspaceName}
          </SheetDescription>
          <BrandLink />
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <NavLinks role={role} onNavigate={() => setOpen(false)} />
        </div>
        <div className="border-t border-border bg-navy-50/40 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Workspace</p>
          <p className="mt-0.5 truncate text-sm font-medium text-navy-900">{workspaceName}</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
