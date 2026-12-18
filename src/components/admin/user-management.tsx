"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import {
  createWorkspaceUser,
  removeWorkspaceMember,
  setMemberPassword,
  updateWorkspaceMember,
} from "@/app/actions/users";
import { hasServiceRoleConfiguredClientHint } from "@/components/admin/service-role-hint";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateIST } from "@/lib/utils/dates";
import type { UserRole, WorkspaceMember } from "@/types/database";

interface UserManagementProps {
  members: WorkspaceMember[];
  currentUserId: string;
  emails: Record<string, string>;
  serviceRoleConfigured: boolean;
}

export function UserManagement({
  members,
  currentUserId,
  emails,
  serviceRoleConfigured,
}: UserManagementProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [passwordUser, setPasswordUser] = useState<WorkspaceMember | null>(null);
  const [removeUser, setRemoveUser] = useState<WorkspaceMember | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [form, setForm] = useState({
    email: "",
    displayName: "",
    role: "SALES" as UserRole,
    password: "",
  });

  function onCreate(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createWorkspaceUser(form);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Added ${res.data.display_name}`);
      setForm({ email: "", displayName: "", role: "SALES", password: "" });
      router.refresh();
    });
  }

  function onSetPassword() {
    if (!passwordUser || newPassword.length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }
    startTransition(async () => {
      const res = await setMemberPassword({ userId: passwordUser.user_id, password: newPassword });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Password updated for ${passwordUser.display_name}`);
      setPasswordUser(null);
      setNewPassword("");
    });
  }

  function onRemove() {
    if (!removeUser) return;
    startTransition(async () => {
      const res = await removeWorkspaceMember(removeUser.user_id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Removed ${removeUser.display_name}`);
      setRemoveUser(null);
      router.refresh();
    });
  }

  function onRoleChange(member: WorkspaceMember, role: UserRole) {
    if (role === member.role) return;
    startTransition(async () => {
      const res = await updateWorkspaceMember({ userId: member.user_id, role });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Updated role for ${member.display_name}`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      {!serviceRoleConfigured ? (
        <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {hasServiceRoleConfiguredClientHint()}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserPlus className="size-5 text-accent-strong" /> Add team member
          </CardTitle>
          <CardDescription>
            Only admins can create CRM logins. Share the temporary password securely — sales cannot reset passwords from
            the login page.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onCreate} className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="nu-email">Email</Label>
              <Input
                id="nu-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                disabled={!serviceRoleConfigured || pending}
                placeholder="diwakar@example.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nu-name">Display name</Label>
              <Input
                id="nu-name"
                required
                minLength={2}
                value={form.displayName}
                onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
                disabled={!serviceRoleConfigured || pending}
                placeholder="Diwakar Roy"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nu-role">Role</Label>
              <Select
                value={form.role}
                onValueChange={(v) => setForm((f) => ({ ...f, role: v as UserRole }))}
                disabled={!serviceRoleConfigured || pending}
              >
                <SelectTrigger id="nu-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SALES">SALES — caller / closer</SelectItem>
                  <SelectItem value="ADMIN">ADMIN — full access</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="nu-password">Temporary password</Label>
              <Input
                id="nu-password"
                type="password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                disabled={!serviceRoleConfigured || pending}
                autoComplete="new-password"
              />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" variant="accent" disabled={!serviceRoleConfigured || pending}>
                {pending ? "Creating…" : "Create user"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Team members</CardTitle>
          <CardDescription>Change roles, reset passwords, or remove access. Admin only.</CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Added</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="font-medium text-navy-900">
                    {m.display_name}
                    {m.user_id === currentUserId ? (
                      <span className="ml-2 text-xs text-muted-foreground">(you)</span>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-sm text-slate-700">{emails[m.user_id] ?? "—"}</TableCell>
                  <TableCell>
                    {m.user_id === currentUserId ? (
                      <Badge variant="teal">{m.role}</Badge>
                    ) : (
                      <Select
                        value={m.role}
                        onValueChange={(v) => onRoleChange(m, v as UserRole)}
                        disabled={!serviceRoleConfigured || pending}
                      >
                        <SelectTrigger className="h-8 w-[7.5rem]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="SALES">SALES</SelectItem>
                          <SelectItem value="ADMIN">ADMIN</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-slate-700">{formatDateIST(m.created_at)}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!serviceRoleConfigured || pending}
                        onClick={() => {
                          setPasswordUser(m);
                          setNewPassword("");
                        }}
                      >
                        <KeyRound /> Password
                      </Button>
                      {m.user_id !== currentUserId ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-red-700"
                          disabled={!serviceRoleConfigured || pending}
                          onClick={() => setRemoveUser(m)}
                        >
                          <Trash2 /> Remove
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <AlertDialog open={Boolean(passwordUser)} onOpenChange={(o) => !o && setPasswordUser(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Set password for {passwordUser?.display_name}</AlertDialogTitle>
            <AlertDialogDescription>
              Share the new password with them securely. They cannot use Forgot password on the login screen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="set-pw">New password (min 8 characters)</Label>
            <Input
              id="set-pw"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={8}
              autoComplete="new-password"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending || newPassword.length < 8}
              onClick={(e) => {
                e.preventDefault();
                onSetPassword();
              }}
            >
              {pending ? "Saving…" : "Update password"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={Boolean(removeUser)} onOpenChange={(o) => !o && setRemoveUser(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removeUser?.display_name}?</AlertDialogTitle>
            <AlertDialogDescription>
              They lose CRM access immediately. Their Auth account remains in Supabase but cannot open this workspace.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-red-800"
              disabled={pending}
              onClick={(e) => {
                e.preventDefault();
                onRemove();
              }}
            >
              Remove from workspace
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
