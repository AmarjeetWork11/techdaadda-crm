import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { requireMembership } from "@/lib/auth/session";

/** All app routes are authenticated + DB-backed; render dynamically per request. */
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user, membership } = await requireMembership();

  return (
    <AppShell
      workspaceName={membership.workspace.name}
      user={{
        displayName: membership.display_name,
        email: user.email ?? null,
        role: membership.role,
      }}
    >
      {children}
    </AppShell>
  );
}
