import type { Metadata } from "next";
import { Suspense } from "react";
import { Settings } from "lucide-react";
import { UserManagement } from "@/components/admin/user-management";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageSkeleton } from "@/components/common/skeletons";
import { SettingsForm } from "@/components/settings/settings-form";
import { loadMemberEmails } from "@/app/actions/users";
import { requireAdmin } from "@/lib/auth/session";
import { getSettings, listMembers } from "@/lib/leads/queries";
import { hasServiceRoleConfigured } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default function SettingsPage() {
  return (
    <>
      <PageHeader
        title="Settings"
        description="Workspace defaults, team access, and password control — admin only."
      />
      <Suspense fallback={<PageSkeleton />}>
        <SettingsContent />
      </Suspense>
    </>
  );
}

async function SettingsContent() {
  const { membership } = await requireAdmin();
  const serviceRoleConfigured = hasServiceRoleConfigured();
  const [settings, members, emails] = await Promise.all([
    getSettings(membership.workspace_id),
    listMembers(membership.workspace_id),
    loadMemberEmails(membership.workspace_id),
  ]);

  if (!settings) {
    return (
      <EmptyState
        icon={Settings}
        title="Workspace settings not found"
        description="Run the bootstrap script in supabase/scripts to create the workspace settings row."
      />
    );
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="team-access-heading" className="space-y-3">
        <h2 id="team-access-heading" className="text-lg font-semibold text-navy-900">
          Team access & passwords
        </h2>
        <p className="text-sm text-muted-foreground">
          Only you (admin) can add users and change passwords. Sales users sign in with the credentials you set —
          there is no self-serve Forgot password on the login page.
        </p>
        <UserManagement
          members={members}
          currentUserId={membership.user_id}
          emails={emails}
          serviceRoleConfigured={serviceRoleConfigured}
        />
      </section>

      <section aria-labelledby="workspace-settings-heading" className="space-y-3">
        <h2 id="workspace-settings-heading" className="text-lg font-semibold text-navy-900">
          Workspace & quotation defaults
        </h2>
        <SettingsForm settings={settings} />
      </section>
    </div>
  );
}
