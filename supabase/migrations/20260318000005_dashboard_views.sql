-- Dashboard KPI view (RLS still applies via underlying tables when queried as user;
-- prefer security invoker aggregates in app via SQL/RPC)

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
    'total_active', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL),
    'not_called', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND call_status = 'Not called'),
    'interested', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND call_status = 'Interested'),
    'management_call', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND call_status = 'Management call'),
    'quote_requested', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND call_status = 'Quote requested'),
    'quote_sent', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND call_status = 'Quote sent'),
    'follow_up', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND call_status = 'Follow-up'),
    'no_answer', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND call_status = 'No answer'),
    'won', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND call_status = 'Won'),
    'lost', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND call_status = 'Lost'),
    'do_not_contact', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND call_status = 'Do not contact'),
    'invalid_number', (SELECT count(*) FROM leads WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND call_status = 'Invalid number'),
    'followups_due_today', (
      SELECT count(*) FROM leads
      WHERE workspace_id = p_workspace_id AND archived_at IS NULL
        AND next_followup_at = today
        AND call_status NOT IN ('Lost','Do not contact','Invalid number','Won')
    ),
    'followups_overdue', (
      SELECT count(*) FROM leads
      WHERE workspace_id = p_workspace_id AND archived_at IS NULL
        AND next_followup_at < today
        AND call_status NOT IN ('Lost','Do not contact','Invalid number','Won')
    ),
    'pending_quotations', (
      SELECT count(*) FROM quotations q
      JOIN leads l ON l.id = q.lead_id
      WHERE q.workspace_id = p_workspace_id
        AND q.is_active AND q.status IN ('draft','sent')
        AND l.archived_at IS NULL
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
        AND l.archived_at IS NULL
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
        AND l.archived_at IS NULL
    ), 0),
    'touched_leads', (
      SELECT count(*) FROM leads
      WHERE workspace_id = p_workspace_id AND archived_at IS NULL AND call_status <> 'Not called'
    ),
    'lead_target', v_target,
    'daily_call_target', coalesce((SELECT daily_call_target FROM workspace_settings WHERE workspace_id = p_workspace_id), 25)
  ) INTO result;

  RETURN result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.workspace_dashboard_kpis(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.log_call(
  p_lead_id uuid,
  p_outcome text,
  p_note text DEFAULT NULL,
  p_next_followup date DEFAULT NULL
)
RETURNS leads
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lead leads%ROWTYPE;
  v_status text;
BEGIN
  SELECT * INTO v_lead FROM leads WHERE id = p_lead_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lead not found'; END IF;
  IF NOT public.is_workspace_member(v_lead.workspace_id) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF public.workspace_role(v_lead.workspace_id) = 'SALES' AND v_lead.assigned_to IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Sales can only update assigned leads';
  END IF;

  v_status := public.normalize_call_status(p_outcome);
  IF v_status IS NULL THEN
    RAISE EXCEPTION 'Invalid call outcome';
  END IF;

  UPDATE leads SET
    call_status = v_status,
    notes = CASE
      WHEN p_note IS NULL OR trim(p_note) = '' THEN notes
      WHEN notes IS NULL OR notes = '' THEN p_note
      ELSE notes || E'\n' || p_note
    END,
    next_followup_at = coalesce(p_next_followup, next_followup_at),
    last_call_at = now(),
    updated_by = auth.uid()
  WHERE id = p_lead_id
  RETURNING * INTO v_lead;

  INSERT INTO lead_activities (workspace_id, lead_id, actor_user_id, action_type, new_values, note)
  VALUES (
    v_lead.workspace_id,
    v_lead.id,
    auth.uid(),
    'call_logged',
    jsonb_build_object('outcome', v_status, 'next_followup_at', p_next_followup),
    p_note
  );

  RETURN v_lead;
END;
$$;

GRANT EXECUTE ON FUNCTION public.log_call(uuid, text, text, date) TO authenticated;
