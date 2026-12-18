-- Lost reason tags + indexes for hot follow-ups / stale revive queries.

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS lost_reason text;

COMMENT ON COLUMN public.leads.lost_reason IS
  'Structured reason when call_status is Lost (price, has vendor, no need, etc).';

CREATE INDEX IF NOT EXISTS idx_leads_followup_active
  ON public.leads (workspace_id, assigned_to, next_followup_at)
  WHERE archived_at IS NULL
    AND deleted_at IS NULL
    AND next_followup_at IS NOT NULL
    AND followup_completed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_leads_last_call
  ON public.leads (workspace_id, assigned_to, last_call_at)
  WHERE archived_at IS NULL AND deleted_at IS NULL;
