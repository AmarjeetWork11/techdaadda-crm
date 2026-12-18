import { BrandLink } from "@/components/layout/brand";
import { NavLinks } from "@/components/layout/nav-links";
import type { UserRole } from "@/types/database";

interface SidebarProps {
  role: UserRole;
  workspaceName: string;
}

/** Compact desktop sidebar (hidden below `lg`; see MobileNav). */
export function Sidebar({ role, workspaceName }: SidebarProps) {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[var(--sidebar-width)] flex-col border-r border-border bg-surface lg:flex">
      <div className="flex h-14 shrink-0 items-center border-b border-border px-4">
        <BrandLink />
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        <NavLinks role={role} />
      </div>
      <div className="border-t border-border bg-navy-50/40 px-4 py-3">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Workspace</p>
        <p className="mt-0.5 truncate text-sm font-medium text-navy-900">{workspaceName}</p>
      </div>
    </aside>
  );
}
