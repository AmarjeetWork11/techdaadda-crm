-- Normalization, priority/next-action, audit triggers, mutation helpers

CREATE OR REPLACE FUNCTION public.normalize_text(p text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT NULLIF(lower(regexp_replace(trim(coalesce(p, '')), '\s+', ' ', 'g')), '');
$$;

CREATE OR REPLACE FUNCTION public.normalize_phone(p text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  digits text;
BEGIN
  IF p IS NULL OR trim(p) = '' THEN
    RETURN NULL;
  END IF;
  digits := regexp_replace(p, '[^0-9]', '', 'g');
  IF length(digits) = 10 THEN
    RETURN '+91' || digits;
  ELSIF length(digits) = 12 AND left(digits, 2) = '91' THEN
    RETURN '+' || digits;
  ELSIF length(digits) = 11 AND left(digits, 1) = '0' THEN
    RETURN '+91' || right(digits, 10);
  ELSIF p LIKE '+%' AND length(digits) BETWEEN 10 AND 15 THEN
    RETURN '+' || digits;
  ELSE
    RETURN NULLIF(digits, '');
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.derive_priority(p_status text, p_followup date)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_status = 'Interested' THEN 'Hot'
    WHEN p_status IN ('Management call','Quote requested','Quote sent','Follow-up') THEN
      CASE
        WHEN p_followup IS NULL THEN 'Active'
        WHEN p_followup < (timezone('Asia/Kolkata', now()))::date THEN 'Overdue'
        WHEN p_followup = (timezone('Asia/Kolkata', now()))::date THEN 'Due today'
        ELSE 'Scheduled'
      END
    WHEN p_status = 'No answer' THEN 'Retry'
    WHEN p_status = 'Not called' THEN 'Qualify'
    WHEN p_status = 'Won' THEN 'Onboard'
    WHEN p_status IN ('Lost','Do not contact','Invalid number') THEN 'Closed'
    ELSE 'Other'
  END;
$$;

CREATE OR REPLACE FUNCTION public.derive_next_action(p_status text, p_followup date)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_status = 'Interested' THEN 'Confirm scope and send quote'
    WHEN p_status IN ('Management call','Quote requested') THEN 'Speak to decision-maker / prepare quote'
    WHEN p_status = 'Quote sent' THEN
      CASE WHEN p_followup IS NULL THEN 'Follow up on quote' ELSE 'Follow up on assigned date' END
    WHEN p_status = 'Follow-up' THEN
      CASE WHEN p_followup IS NULL THEN 'Schedule follow-up' ELSE 'Follow up on assigned date' END
    WHEN p_status = 'No answer' THEN 'Retry at suitable time'
    WHEN p_status = 'Not called' THEN 'Qualify and call'
    WHEN p_status = 'Won' THEN 'Confirm payment and onboard'
    WHEN p_status = 'Invalid number' THEN 'Verify contact details'
    WHEN p_status IN ('Lost','Do not contact') THEN 'No outreach'
    ELSE 'Review'
  END;
$$;

CREATE OR REPLACE FUNCTION public.priority_sort_key(p_status text, p_followup date)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_status = 'Interested' THEN 1
    WHEN p_status IN ('Management call','Quote requested','Quote sent','Follow-up')
         AND p_followup IS NOT NULL
         AND p_followup <= (timezone('Asia/Kolkata', now()))::date THEN 2
    WHEN p_status IN ('Management call','Quote requested','Quote sent','Follow-up') THEN 3
    WHEN p_status = 'No answer' THEN 4
    WHEN p_status = 'Not called' THEN 5
    WHEN p_status = 'Won' THEN 6
    ELSE 9
  END;
$$;

-- Append-only audit: block updates/deletes on lead_activities
CREATE OR REPLACE FUNCTION public.prevent_activity_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'lead_activities are append-only';
END;
$$;

CREATE TRIGGER trg_lead_activities_no_update
  BEFORE UPDATE OR DELETE ON lead_activities
  FOR EACH ROW EXECUTE FUNCTION public.prevent_activity_mutation();

CREATE OR REPLACE FUNCTION public.log_lead_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_old jsonb;
  v_new jsonb;
  v_action text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO lead_activities (workspace_id, lead_id, actor_user_id, action_type, old_values, new_values, note)
    VALUES (
      NEW.workspace_id,
      NEW.id,
      coalesce(v_actor, NEW.created_by),
      'lead_created',
      NULL,
      to_jsonb(NEW),
      NULL
    );
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_old := jsonb_build_object(
      'call_status', OLD.call_status,
      'notes', OLD.notes,
      'next_followup_at', OLD.next_followup_at,
      'assigned_to', OLD.assigned_to,
      'website_status', OLD.website_status,
      'starting_price_inr', OLD.starting_price_inr,
      'archived_at', OLD.archived_at,
      'service_scope', OLD.service_scope,
      'version', OLD.version
    );
    v_new := jsonb_build_object(
      'call_status', NEW.call_status,
      'notes', NEW.notes,
      'next_followup_at', NEW.next_followup_at,
      'assigned_to', NEW.assigned_to,
      'website_status', NEW.website_status,
      'starting_price_inr', NEW.starting_price_inr,
      'archived_at', NEW.archived_at,
      'service_scope', NEW.service_scope,
      'version', NEW.version
    );

    IF OLD.call_status IS DISTINCT FROM NEW.call_status THEN
      v_action := 'status_updated';
    ELSIF OLD.assigned_to IS DISTINCT FROM NEW.assigned_to THEN
      v_action := 'assignment_changed';
    ELSIF OLD.next_followup_at IS DISTINCT FROM NEW.next_followup_at THEN
      v_action := 'followup_updated';
    ELSIF OLD.archived_at IS DISTINCT FROM NEW.archived_at THEN
      v_action := CASE WHEN NEW.archived_at IS NULL THEN 'lead_restored' ELSE 'lead_archived' END;
    ELSE
      v_action := 'lead_updated';
    END IF;

    IF v_old IS DISTINCT FROM v_new THEN
      INSERT INTO lead_activities (workspace_id, lead_id, actor_user_id, action_type, old_values, new_values)
      VALUES (NEW.workspace_id, NEW.id, coalesce(v_actor, NEW.updated_by), v_action, v_old, v_new);
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_leads_audit
  AFTER INSERT OR UPDATE ON leads
  FOR EACH ROW EXECUTE FUNCTION public.log_lead_activity();

CREATE OR REPLACE FUNCTION public.touch_lead_before_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.version := OLD.version + 1;
  NEW.normalized_business_name := public.normalize_text(NEW.business_name);
  NEW.normalized_city_state := public.normalize_text(NEW.city_state);
  NEW.normalized_phone := public.normalize_phone(NEW.public_phone);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.normalize_lead_before_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.normalized_business_name := public.normalize_text(NEW.business_name);
  NEW.normalized_city_state := public.normalize_text(NEW.city_state);
  NEW.normalized_phone := public.normalize_phone(NEW.public_phone);
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_leads_normalize_ins
  BEFORE INSERT ON leads
  FOR EACH ROW EXECUTE FUNCTION public.normalize_lead_before_insert();

CREATE TRIGGER trg_leads_normalize_upd
  BEFORE UPDATE ON leads
  FOR EACH ROW EXECUTE FUNCTION public.touch_lead_before_update();

-- Sales cannot change assignment or archive via direct table update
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

CREATE TRIGGER trg_leads_permissions
  BEFORE UPDATE ON leads
  FOR EACH ROW EXECUTE FUNCTION public.enforce_lead_update_permissions();
