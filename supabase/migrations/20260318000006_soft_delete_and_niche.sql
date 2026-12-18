-- Soft-delete trash (15-day retention) + niche analytics helpers.
-- Active leads = archived_at IS NULL AND deleted_at IS NULL.

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_leads_deleted_purge
  ON public.leads (workspace_id, deleted_at)
  WHERE deleted_at IS NOT NULL;

-- Non-admins never see trashed leads; admins can browse the trash.
DROP POLICY IF EXISTS leads_select ON public.leads;
CREATE POLICY leads_select ON public.leads
  FOR SELECT TO authenticated
  USING (
    public.is_workspace_member(workspace_id)
    AND (
      deleted_at IS NULL
      OR public.is_workspace_admin(workspace_id)
    )
  );

-- Sales cannot restore from trash or soft-delete via direct update.
CREATE OR REPLACE FUNCTION public.enforce_lead_update_permissions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
BEGIN
  v_role := public.workspace_role(NEW.workspace_id);
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Not a workspace member';
  END IF;

  IF v_role = 'SALES' THEN
    IF OLD.assigned_to IS DISTINCT FROM NEW.assigned_to THEN
      RAISE EXCEPTION 'Sales cannot change lead ownership';
    END IF;
    IF OLD.archived_at IS DISTINCT FROM NEW.archived_at THEN
      RAISE EXCEPTION 'Sales cannot archive or restore leads';
    END IF;
    IF OLD.deleted_at IS DISTINCT FROM NEW.deleted_at
       OR OLD.deleted_by IS DISTINCT FROM NEW.deleted_by THEN
      RAISE EXCEPTION 'Sales cannot move leads to trash or restore them';
    END IF;
    IF OLD.workspace_id IS DISTINCT FROM NEW.workspace_id THEN
      RAISE EXCEPTION 'Cannot move lead workspace';
    END IF;
    IF OLD.legacy_id IS DISTINCT FROM NEW.legacy_id THEN
      RAISE EXCEPTION 'Sales cannot change legacy ID';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Hard-delete trashed leads older than N days (cascades quotes/payments).
CREATE OR REPLACE FUNCTION public.purge_soft_deleted_leads(p_retention_days int DEFAULT 15)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count int;
BEGIN
  IF p_retention_days < 1 THEN
    RAISE EXCEPTION 'retention days must be at least 1';
  END IF;

  IF auth.uid() IS NULL THEN
    DELETE FROM public.leads
    WHERE deleted_at IS NOT NULL
      AND deleted_at < (timezone('utc', now()) - make_interval(days => p_retention_days));
  ELSE
    DELETE FROM public.leads
    WHERE deleted_at IS NOT NULL
      AND deleted_at < (timezone('utc', now()) - make_interval(days => p_retention_days))
      AND public.is_workspace_admin(workspace_id);
  END IF;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_soft_deleted_leads(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_soft_deleted_leads(int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.purge_soft_deleted_leads(int) TO service_role;

-- KPI RPC: exclude soft-deleted leads (same shape as 000005, plus deleted_at filters).
CREATE OR REPLACE FUNCTION public.workspace_dashboard_kpis(p_workspace_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  today date := (timezone('Asia/Kolkata', now()))::date;
  result jsonb;
  v_target int;
BEGIN
  IF NOT public.is_workspace_member(p_workspace_id) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT lead_target INTO v_target FROM workspace_settings WHERE workspace_id = p_workspace_id;
  v_target := coalesce(v_target, 500);

  SELECT jsonb_build_object(
    'total_active', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND deleted_at IS NULL),
    'not_called', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND deleted_at IS NULL AND call_status = 'Not called'),
    'interested', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND deleted_at IS NULL AND call_status = 'Interested'),
    'management_call', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND deleted_at IS NULL AND call_status = 'Management call'),
    'quote_requested', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND deleted_at IS NULL AND call_status = 'Quote requested'),
    'quote_sent', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND deleted_at IS NULL AND call_status = 'Quote sent'),
    'follow_up', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND deleted_at IS NULL AND call_status = 'Follow-up'),
    'no_answer', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND deleted_at IS NULL AND call_status = 'No answer'),
    'won', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND deleted_at IS NULL AND call_status = 'Won'),
    'lost', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND deleted_at IS NULL AND call_status = 'Lost'),
    'do_not_contact', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND deleted_at IS NULL AND call_status = 'Do not contact'),
    'invalid_number', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND deleted_at IS NULL AND call_status = 'Invalid number'),
    'followups_due_today', (
      SELECT count(*) FROM leads
      WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND deleted_at IS NULL
        AND next_followup_at = today
        AND call_status NOT IN ('Lost','Do not contact','Invalid number','Won')
    ),
    'followups_overdue', (
      SELECT count(*) FROM leads
      WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND deleted_at IS NULL
        AND next_followup_at < today
        AND call_status NOT IN ('Lost','Do not contact','Invalid number','Won')
    ),
    'pending_quotations', (
      SELECT count(*) FROM quotations q
      JOIN leads l ON l.id = q.lead_id
      WHERE q.workspace_id = p_workspace_id
        AND q.is_active AND q.status IN ('draft','sent')
        AND l.archived_at IS NULL AND l.deleted_at IS NULL
    ),
    'today_calls', (
      SELECT count(*) FROM lead_activities
      WHERE workspace_id = p_workspace_id
        AND action_type IN ('call_logged','status_updated')
        AND (created_at AT TIME ZONE 'Asia/Kolkata')::date = today
        AND (
          action_type = 'call_logged'
          OR (old_values->>'call_status') IS DISTINCT FROM (new_values->>'call_status')
        )
    ),
    'quoted_amount', coalesce((
      SELECT sum(q.amount_inr) FROM quotations q
      JOIN leads l ON l.id = q.lead_id
      WHERE q.workspace_id = p_workspace_id
        AND q.is_active AND q.status IN ('sent','accepted')
        AND l.archived_at IS NULL AND l.deleted_at IS NULL
    ), 0),
    'received_payments', coalesce((
      SELECT sum(amount_inr) FROM payments
      WHERE workspace_id = p_workspace_id AND voided_at IS NULL
    ), 0),
    'outstanding', coalesce((
      SELECT sum(greatest(q.amount_inr - coalesce(p.paid, 0), 0))
      FROM quotations q
      JOIN leads l ON l.id = q.lead_id
      LEFT JOIN LATERAL (
        SELECT sum(amount_inr) AS paid FROM payments
        WHERE lead_id = q.lead_id AND workspace_id = p_workspace_id AND voided_at IS NULL
      ) p ON true
      WHERE q.workspace_id = p_workspace_id
        AND q.is_active AND q.status = 'accepted'
        AND l.archived_at IS NULL AND l.deleted_at IS NULL
    ), 0),
    'touched_leads', (
      SELECT count(*) FROM leads
      WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND deleted_at IS NULL AND call_status <> 'Not called'
    ),
    'lead_target', v_target,
    'daily_call_target', coalesce((SELECT daily_call_target FROM workspace_settings WHERE workspace_id = p_workspace_id), 25)
  ) INTO result;

  RETURN result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.workspace_dashboard_kpis(uuid) TO authenticated;

-- Niche / pitch guidance for admin analytics.
CREATE OR REPLACE FUNCTION public.workspace_niche_analytics(p_workspace_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb;
BEGIN
  IF NOT public.is_workspace_admin(p_workspace_id) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  WITH active AS (
    SELECT *
    FROM leads
    WHERE workspace_id = p_workspace_id
      AND archived_at IS NULL
      AND deleted_at IS NULL
  ),
  niches AS (
    SELECT
      coalesce(nullif(trim(category), ''), '(Uncategorized)') AS niche,
      count(*)::int AS total,
      count(*) FILTER (WHERE call_status = 'Interested')::int AS interested,
      count(*) FILTER (WHERE call_status = 'Won')::int AS won,
      count(*) FILTER (WHERE call_status = 'Lost')::int AS lost,
      count(*) FILTER (WHERE call_status IN ('Not called', 'No answer'))::int AS untouched,
      count(*) FILTER (WHERE nullif(trim(suggested_pitch), '') IS NOT NULL)::int AS with_pitch,
      count(*) FILTER (WHERE nullif(trim(calling_script), '') IS NOT NULL)::int AS with_script,
      round(avg(starting_price_inr) FILTER (WHERE starting_price_inr IS NOT NULL))::int AS avg_price
    FROM active
    GROUP BY 1
  )
  SELECT jsonb_build_object(
    'niches', coalesce((
      SELECT jsonb_agg(to_jsonb(n) ORDER BY n.total DESC, n.niche)
      FROM niches n
    ), '[]'::jsonb),
    'totals', jsonb_build_object(
      'active', (SELECT count(*) FROM active),
      'with_pitch', (SELECT count(*) FROM active WHERE nullif(trim(suggested_pitch), '') IS NOT NULL),
      'with_script', (SELECT count(*) FROM active WHERE nullif(trim(calling_script), '') IS NOT NULL),
      'missing_pitch', (SELECT count(*) FROM active WHERE nullif(trim(suggested_pitch), '') IS NULL),
      'missing_script', (SELECT count(*) FROM active WHERE nullif(trim(calling_script), '') IS NULL),
      'missing_category', (SELECT count(*) FROM active WHERE nullif(trim(category), '') IS NULL)
    )
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.workspace_niche_analytics(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.workspace_niche_analytics(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.workspace_niche_analytics(uuid) TO service_role;
