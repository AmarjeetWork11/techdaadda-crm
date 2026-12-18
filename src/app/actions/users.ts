"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { createAdminClient, hasServiceRoleConfigured } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { UserRole, WorkspaceMember } from "@/types/database";

export type ActionResult<T = unknown> = { ok: true; data: T } | { ok: false; error: string };

const createUserSchema = z.object({
  email: z.email().trim().toLowerCase().max(254),
  displayName: z.string().trim().min(2).max(120),
  role: z.enum(["ADMIN", "SALES"]),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password is too long"),
});

const passwordSchema = z.object({
  userId: z.string().uuid(),
  password: z.string().min(8).max(72),
});

const memberUpdateSchema = z.object({
  userId: z.string().uuid(),
  displayName: z.string().trim().min(2).max(120).optional(),
  role: z.enum(["ADMIN", "SALES"]).optional(),
});

function serviceRoleMissing(): ActionResult<never> {
  return {
    ok: false,
    error:
      "Server is missing SUPABASE_SERVICE_ROLE_KEY. Add the service_role secret in .env.local (and Netlify) to manage users from the CRM.",
  };
}

/** Create Auth user + workspace membership. Admin only. */
export async function createWorkspaceUser(
  input: z.infer<typeof createUserSchema>,
): Promise<ActionResult<WorkspaceMember>> {
  const parsed = createUserSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  if (!hasServiceRoleConfigured()) return serviceRoleMissing();

  const { user, membership } = await requireAdmin();
  if (parsed.data.role === "ADMIN" && membership.user_id === user.id) {
    // Allowed — admin can add another admin
  }

  const admin = createAdminClient();

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: { display_name: parsed.data.displayName },
  });

  if (createError || !created.user) {
    return { ok: false, error: createError?.message ?? "Could not create auth user" };
  }

  const { data: member, error: memberError } = await admin
    .from("workspace_members")
    .insert({
      workspace_id: membership.workspace_id,
      user_id: created.user.id,
      role: parsed.data.role,
      display_name: parsed.data.displayName,
    })
    .select("*")
    .single();

  if (memberError || !member) {
    // Roll back auth user if membership insert fails
    await admin.auth.admin.deleteUser(created.user.id);
    return { ok: false, error: memberError?.message ?? "Could not add workspace membership" };
  }

  const supabase = await createClient();
  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: null,
    actor_user_id: user.id,
    action_type: "member_added",
    new_values: {
      user_id: created.user.id,
      email: parsed.data.email,
      role: parsed.data.role,
      display_name: parsed.data.displayName,
    },
    note: `Added team member ${parsed.data.displayName} (${parsed.data.role})`,
  });

  revalidatePath("/settings");
  revalidatePath("/team");
  revalidatePath("/activity");
  return { ok: true, data: member as WorkspaceMember };
}

/** Set a new password for a workspace member. Admin only. */
export async function setMemberPassword(
  input: z.infer<typeof passwordSchema>,
): Promise<ActionResult<{ userId: string }>> {
  const parsed = passwordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  if (!hasServiceRoleConfigured()) return serviceRoleMissing();

  const { user, membership } = await requireAdmin();
  const admin = createAdminClient();

  const { data: target, error: targetError } = await admin
    .from("workspace_members")
    .select("user_id, display_name")
    .eq("workspace_id", membership.workspace_id)
    .eq("user_id", parsed.data.userId)
    .maybeSingle();

  if (targetError || !target) return { ok: false, error: "User is not in this workspace" };

  const { error } = await admin.auth.admin.updateUserById(parsed.data.userId, {
    password: parsed.data.password,
  });
  if (error) return { ok: false, error: error.message };

  const supabase = await createClient();
  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: null,
    actor_user_id: user.id,
    action_type: "password_reset_by_admin",
    new_values: { user_id: parsed.data.userId, display_name: target.display_name },
    note: `Password reset for ${target.display_name}`,
  });

  revalidatePath("/settings");
  revalidatePath("/activity");
  return { ok: true, data: { userId: parsed.data.userId } };
}

/** Update display name / role. Cannot demote the last admin. */
export async function updateWorkspaceMember(
  input: z.infer<typeof memberUpdateSchema>,
): Promise<ActionResult<WorkspaceMember>> {
  const parsed = memberUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  if (!parsed.data.displayName && !parsed.data.role) {
    return { ok: false, error: "Nothing to update" };
  }

  const { user, membership } = await requireAdmin();
  if (!hasServiceRoleConfigured()) return serviceRoleMissing();
  const admin = createAdminClient();

  if (parsed.data.role === "SALES") {
    const { data: admins } = await admin
      .from("workspace_members")
      .select("user_id")
      .eq("workspace_id", membership.workspace_id)
      .eq("role", "ADMIN");
    const otherAdmins = (admins ?? []).filter((a) => a.user_id !== parsed.data.userId);
    if (otherAdmins.length === 0) {
      return { ok: false, error: "Cannot demote the last admin" };
    }
  }

  const patch: { display_name?: string; role?: UserRole } = {};
  if (parsed.data.displayName) patch.display_name = parsed.data.displayName;
  if (parsed.data.role) patch.role = parsed.data.role;

  const { data, error } = await admin
    .from("workspace_members")
    .update(patch)
    .eq("workspace_id", membership.workspace_id)
    .eq("user_id", parsed.data.userId)
    .select("*")
    .single();

  if (error || !data) return { ok: false, error: error?.message ?? "Update failed" };

  const supabase = await createClient();
  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: null,
    actor_user_id: user.id,
    action_type: "member_updated",
    new_values: patch,
    note: `Updated member ${data.display_name}`,
  });

  revalidatePath("/settings");
  revalidatePath("/team");
  return { ok: true, data: data as WorkspaceMember };
}

/** Remove a member from the workspace (does not delete their Auth account). */
export async function removeWorkspaceMember(userId: string): Promise<ActionResult<{ userId: string }>> {
  const id = z.string().uuid().safeParse(userId);
  if (!id.success) return { ok: false, error: "Invalid user" };
  if (!hasServiceRoleConfigured()) return serviceRoleMissing();

  const { user, membership } = await requireAdmin();
  if (id.data === membership.user_id) {
    return { ok: false, error: "You cannot remove yourself" };
  }

  const admin = createAdminClient();

  const { data: target } = await admin
    .from("workspace_members")
    .select("user_id, display_name, role")
    .eq("workspace_id", membership.workspace_id)
    .eq("user_id", id.data)
    .maybeSingle();

  if (!target) return { ok: false, error: "User is not in this workspace" };

  if (target.role === "ADMIN") {
    const { data: admins } = await admin
      .from("workspace_members")
      .select("user_id")
      .eq("workspace_id", membership.workspace_id)
      .eq("role", "ADMIN");
    if ((admins ?? []).length <= 1) {
      return { ok: false, error: "Cannot remove the last admin" };
    }
  }

  const { error } = await admin
    .from("workspace_members")
    .delete()
    .eq("workspace_id", membership.workspace_id)
    .eq("user_id", id.data);

  if (error) return { ok: false, error: error.message };

  const supabase = await createClient();
  await supabase.from("lead_activities").insert({
    workspace_id: membership.workspace_id,
    lead_id: null,
    actor_user_id: user.id,
    action_type: "member_removed",
    old_values: { user_id: target.user_id, display_name: target.display_name, role: target.role },
    note: `Removed ${target.display_name} from workspace`,
  });

  revalidatePath("/settings");
  revalidatePath("/team");
  revalidatePath("/activity");
  return { ok: true, data: { userId: id.data } };
}

/** Server helper for Settings page — maps user_id → email. */
export async function loadMemberEmails(workspaceId: string): Promise<Record<string, string>> {
  if (!hasServiceRoleConfigured()) return {};
  await requireAdmin();
  const admin = createAdminClient();

  const { data: members } = await admin
    .from("workspace_members")
    .select("user_id")
    .eq("workspace_id", workspaceId);

  const map: Record<string, string> = {};
  await Promise.all(
    (members ?? []).map(async (m) => {
      const { data } = await admin.auth.admin.getUserById(m.user_id);
      if (data.user?.email) map[m.user_id] = data.user.email;
    }),
  );
  return map;
}
