import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateIST } from "@/lib/utils/dates";
import type { WorkspaceMember } from "@/types/database";

export function MemberList({ members, currentUserId }: { members: WorkspaceMember[]; currentUserId: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Team members</CardTitle>
        <CardDescription>Read-only. Members are managed in Supabase.</CardDescription>
      </CardHeader>
      <CardContent className="px-0 pb-2">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Added</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="font-medium text-navy-900">
                  {m.display_name}
                  {m.user_id === currentUserId ? <span className="ml-2 text-xs text-muted-foreground">(you)</span> : null}
                </TableCell>
                <TableCell>
                  <Badge variant={m.role === "ADMIN" ? "teal" : "navy"}>{m.role}</Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap text-slate-700">{formatDateIST(m.created_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
