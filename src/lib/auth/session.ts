import { cache } from "react";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { LOGIN_PATH } from "@/lib/leads/constants";
import type { Lead, UserRole, Workspace, WorkspaceMember } from "@/types/database";

export interface Membership extends WorkspaceMember {
  workspace: Workspace;
}

/** Verified user from Supabase Auth (round-trips to the Auth server), or null. Cached per request. */
export const getSessionUser = cache(async (): Promise<User | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
});

/** Require a signed-in user or redirect to /login. */
export async function requireUser(): Promise<User> {
  const user = await getSessionUser();
  if (!user) redirect(LOGIN_PATH);
  return user;
}

/** First workspace membership (with workspace row) for the user, or null. Cached per request. */
export const getMembership = cache(async (userId?: string): Promise<Membership | null> => {
  const id = userId ?? (await getSessionUser())?.id;
  if (!id) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspace_members")
    .select("id, workspace_id, user_id, role, display_name, created_at, workspace:workspaces(id, name, created_at)")
    .eq("user_id", id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;

  // PostgREST types embedded to-one relations loosely; normalise defensively.
  const workspace = Array.isArray(data.workspace) ? data.workspace[0] : data.workspace;
  if (!workspace) return null;

  return {
    id: data.id,
    workspace_id: data.workspace_id,
    user_id: data.user_id,
    role: data.role as UserRole,
    display_name: data.display_name,
    created_at: data.created_at,
    workspace: workspace as Workspace,
  };
});

/** Require auth + workspace membership. Signed-in users without membership are signed out. */
export async function requireMembership(): Promise<{ user: User; membership: Membership }> {
  const user = await requireUser();
  const membership = await getMembership(user.id);
  if (!membership) redirect(`${LOGIN_PATH}?error=no_workspace`);
  return { user, membership };
}

/** Require an ADMIN member; non-admins are sent back to the overview. */
export async function requireAdmin(): Promise<{ user: User; membership: Membership }> {
  const ctx = await requireMembership();
  if (ctx.membership.role !== "ADMIN") redirect("/overview");
  return ctx;
}

/**
 * Throws unless the member may edit the lead: ADMINs can edit any lead in their workspace,
 * SALES only leads assigned to them. Mirrors the `leads_update` RLS policy; RLS remains the
 * source of truth.
 */
export function assertCanEditLead(
  membership: Pick<WorkspaceMember, "role" | "user_id" | "workspace_id">,
  lead: Pick<Lead, "workspace_id" | "assigned_to">,
): void {
  if (membership.workspace_id !== lead.workspace_id) {
    throw new Error("Not authorized: lead belongs to a different workspace");
  }
  if (membership.role === "ADMIN") return;
  if (lead.assigned_to !== membership.user_id) {
    throw new Error("Not authorized: sales can only edit leads assigned to them");
  }
}
