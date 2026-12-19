import { createClient } from "@/lib/supabase/server";
import { stillNeedsTodayCall } from "@/lib/leads/today-priority";
import { todayIST } from "@/lib/utils/dates";

/** Mark today's pending queue items as called when the lead is already handled. */
export async function syncTodayQueueWithLeadStatus(
  workspaceId: string,
  userId?: string,
): Promise<number> {
  const supabase = await createClient();
  const day = todayIST();

  let queuesQuery = supabase
    .from("daily_call_queues")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("queue_date", day);
  if (userId) queuesQuery = queuesQuery.eq("user_id", userId);

  const { data: queues } = await queuesQuery;
  const queueIds = (queues ?? []).map((q) => q.id);
  if (queueIds.length === 0) return 0;

  const { data: pending } = await supabase
    .from("daily_queue_items")
    .select("id, lead_id")
    .in("queue_id", queueIds)
    .eq("status", "pending");

  const items = pending ?? [];
  if (items.length === 0) return 0;

  const leadIds = [...new Set(items.map((i) => i.lead_id as string))];
  const { data: leads } = await supabase
    .from("leads")
    .select("id, call_status, next_followup_at, last_call_at")
    .in("id", leadIds);

  const leadMap = new Map((leads ?? []).map((l) => [l.id, l]));
  const toClose = items
    .filter((item) => {
      const lead = leadMap.get(item.lead_id);
      if (!lead) return true;
      return !stillNeedsTodayCall(lead, day);
    })
    .map((item) => item.id);

  if (toClose.length === 0) return 0;

  const { error } = await supabase
    .from("daily_queue_items")
    .update({ status: "called" })
    .in("id", toClose)
    .eq("workspace_id", workspaceId)
    .eq("status", "pending");

  if (error) return 0;
  return toClose.length;
}

/** When a lead status is updated anywhere, drop it from today's pending queue. */
export async function dropLeadFromTodayQueue(
  workspaceId: string,
  leadId: string,
): Promise<void> {
  const supabase = await createClient();
  const day = todayIST();

  const { data: lead } = await supabase
    .from("leads")
    .select("id, call_status, next_followup_at, last_call_at")
    .eq("id", leadId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!lead || stillNeedsTodayCall(lead, day)) return;

  const { data: queues } = await supabase
    .from("daily_call_queues")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("queue_date", day);
  const queueIds = (queues ?? []).map((q) => q.id);
  if (queueIds.length === 0) return;

  await supabase
    .from("daily_queue_items")
    .update({ status: "called" })
    .in("queue_id", queueIds)
    .eq("lead_id", leadId)
    .eq("workspace_id", workspaceId)
    .eq("status", "pending");
}
