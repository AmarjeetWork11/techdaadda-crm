import type { ReactNode } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { UserRole } from "@/types/database";

interface AppShellProps {
  children: ReactNode;
  user: { displayName: string; email: string | null; role: UserRole };
  workspaceName: string;
}

export function AppShell({ children, user, workspaceName }: AppShellProps) {
  return (
    <TooltipProvider delayDuration={200}>
      <div className="min-h-dvh bg-surface">
        <Sidebar role={user.role} workspaceName={workspaceName} />
        <div className="flex min-h-dvh flex-col lg:pl-[var(--sidebar-width)]">
          <Topbar
            displayName={user.displayName}
            email={user.email}
            role={user.role}
            workspaceName={workspaceName}
          />
          <main
            id="main-content"
            className="flex-1 px-3 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-6"
          >
            <div className="mx-auto w-full max-w-7xl">{children}</div>
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
