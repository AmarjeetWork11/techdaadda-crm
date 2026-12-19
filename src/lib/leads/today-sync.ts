import { createClient } from "@/lib/supabase/server";
import { missingQueueBookColumn, parseQueueBook, type QueueBook } from "@/lib/leads/queue-book";
import { isQualifiedLeadForBook, stillNeedsTodayCall, type TodayPriorityLead } from "@/lib/leads/today-priority";
import { todayIST } from "@/lib/utils/dates";

type QueueRow = { id: string; book?: string | null };

async function loadTodayQueues(workspaceId: string, userId?: string): Promise<QueueRow[]> {
  const supabase = await createClient();
  const day = todayIST();
  let queuesQuery = supabase
    .from("daily_call_queues")
    .select("id, book")
    .eq("workspace_id", workspaceId)
    .eq("queue_date", day);
  if (userId) queuesQuery = queuesQuery.eq("user_id", userId);

  const { data, error } = await queuesQuery;
  if (error && missingQueueBookColumn(error.message)) {
    let fallback = supabase
      .from("daily_call_queues")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("queue_date", day);
    if (userId) fallback = fallback.eq("user_id", userId);
    const retry = await fallback;
    return ((retry.data ?? []) as Array<{ id: string }>).map((q) => ({ id: q.id, book: "website" }));
  }
  return (data ?? []) as QueueRow[];
}

function leadSelect() {
  return "id, call_status, next_followup_at, last_call_at, opted_out, archived_at, deleted_at, direct_contact_verified, pipeline_family, category, qualification_status";
}

/** Mark today's pending queue items as called when the lead no longer belongs on that book. */
export async function syncTodayQueueWithLeadStatus(
  workspaceId: string,
  userId?: string,
): Promise<number> {
  const supabase = await createClient();
  const day = todayIST();
  const queues = await loadTodayQueues(workspaceId, userId);
  if (queues.length === 0) return 0;

  const bookByQueue = new Map(queues.map((q) => [q.id, parseQueueBook(q.book)]));
  const { data: pending } = await supabase
    .from("daily_queue_items")
    .select("id, lead_id, queue_id")
    .in(
      "queue_id",
      queues.map((q) => q.id),
    )
    .eq("status", "pending");

  const items = pending ?? [];
  if (items.length === 0) return 0;

  const leadIds = [...new Set(items.map((i) => i.lead_id as string))];
  const primary = await supabase.from("leads").select(leadSelect()).in("id", leadIds);
  const leads =
    primary.error && /opted_out|direct_contact_verified|pipeline_family|qualification_status/i.test(primary.error.message)
      ? (await supabase.from("leads").select("id, call_status, next_followup_at, last_call_at").in("id", leadIds)).data
      : primary.data;

  const leadMap = new Map(
    ((leads ?? []) as Array<TodayPriorityLead & { id: string }>).map((l) => [l.id, l]),
  );
  const toClose = items
    .filter((item) => {
      const lead = leadMap.get(item.lead_id);
      if (!lead) return true;
      const book: QueueBook = bookByQueue.get(item.queue_id) ?? "website";
      if (lead.category != null || lead.direct_contact_verified != null || lead.pipeline_family != null) {
        return !isQualifiedLeadForBook(lead, book);
      }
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

  const primary = await supabase
    .from("leads")
    .select(leadSelect())
    .eq("id", leadId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  const lead =
    primary.error && /opted_out|direct_contact_verified|pipeline_family|qualification_status/i.test(primary.error.message)
      ? (
          await supabase
            .from("leads")
            .select("id, call_status, next_followup_at, last_call_at")
            .eq("id", leadId)
            .eq("workspace_id", workspaceId)
            .maybeSingle()
        ).data
      : primary.data;

  if (!lead) return;
  const typedLead = lead as TodayPriorityLead & { id: string };

  const queues = await loadTodayQueues(workspaceId);
  if (queues.length === 0) return;

  const dropQueueIds = queues
    .filter((q) => {
      const book = parseQueueBook(q.book);
      if (
        typedLead.category != null ||
        typedLead.direct_contact_verified != null ||
        typedLead.pipeline_family != null
      ) {
        return !isQualifiedLeadForBook(typedLead, book);
      }
      return !stillNeedsTodayCall(typedLead, day);
    })
    .map((q) => q.id);
  if (dropQueueIds.length === 0) return;

  await supabase
    .from("daily_queue_items")
    .update({ status: "called" })
    .in("queue_id", dropQueueIds)
    .eq("lead_id", leadId)
    .eq("workspace_id", workspaceId)
    .eq("status", "pending");
}
