-- Membership helpers + Row Level Security

CREATE OR REPLACE FUNCTION public.is_workspace_member(p_workspace_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM workspace_members wm
    WHERE wm.workspace_id = p_workspace_id
      AND wm.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.workspace_role(p_workspace_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT wm.role FROM workspace_members wm
  WHERE wm.workspace_id = p_workspace_id
    AND wm.user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_workspace_admin(p_workspace_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM workspace_members wm
    WHERE wm.workspace_id = p_workspace_id
      AND wm.user_id = auth.uid()
      AND wm.role = 'ADMIN'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_workspace_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT wm.workspace_id FROM workspace_members wm
  WHERE wm.user_id = auth.uid()
  ORDER BY wm.created_at
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.is_workspace_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.workspace_role(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_workspace_admin(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_workspace_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_workspace_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.workspace_role(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_workspace_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_workspace_id() TO authenticated;

-- Enable RLS
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE quote_sequences ENABLE ROW LEVEL SECURITY;

-- Deny anon by default (no policies for anon)
-- workspaces
CREATE POLICY workspaces_select ON workspaces
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(id));

-- workspace_members: members can read; only admin can insert/update/delete via trusted bootstrap (service) — app users cannot elevate
CREATE POLICY workspace_members_select ON workspace_members
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

-- No insert/update/delete policies for normal authenticated users on workspace_members
-- Bootstrap uses service role or SQL as postgres

CREATE POLICY workspace_settings_select ON workspace_settings
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY workspace_settings_update ON workspace_settings
  FOR UPDATE TO authenticated
  USING (public.is_workspace_admin(workspace_id))
  WITH CHECK (public.is_workspace_admin(workspace_id));

-- leads
CREATE POLICY leads_select ON leads
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY leads_insert ON leads
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND (
      public.is_workspace_admin(workspace_id)
      OR assigned_to = auth.uid()
      OR assigned_to IS NULL
    )
  );

CREATE POLICY leads_update ON leads
  FOR UPDATE TO authenticated
  USING (
    public.is_workspace_member(workspace_id)
    AND (
      public.is_workspace_admin(workspace_id)
      OR assigned_to = auth.uid()
    )
  )
  WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND (
      public.is_workspace_admin(workspace_id)
      OR (
        assigned_to = auth.uid()
        -- Sales cannot reassign ownership or archive via direct update of those fields;
        -- enforced further in RPCs. Policy still requires they remain assignee.
      )
    )
  );

-- Sales cannot delete; admin soft-archives via update
CREATE POLICY leads_delete ON leads
  FOR DELETE TO authenticated
  USING (public.is_workspace_admin(workspace_id));

-- activities: insert append-only via trigger/RPC; select for members; no update/delete
CREATE POLICY lead_activities_select ON lead_activities
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY lead_activities_insert ON lead_activities
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND actor_user_id = auth.uid()
  );

-- quotations
CREATE POLICY quotations_select ON quotations
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY quotations_insert ON quotations
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND (
      public.is_workspace_admin(workspace_id)
      OR EXISTS (
        SELECT 1 FROM leads l
        WHERE l.id = lead_id AND l.workspace_id = workspace_id AND l.assigned_to = auth.uid()
      )
    )
  );

CREATE POLICY quotations_update ON quotations
  FOR UPDATE TO authenticated
  USING (
    public.is_workspace_member(workspace_id)
    AND (
      public.is_workspace_admin(workspace_id)
      OR EXISTS (
        SELECT 1 FROM leads l
        WHERE l.id = lead_id AND l.workspace_id = workspace_id AND l.assigned_to = auth.uid()
      )
    )
  )
  WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND (
      public.is_workspace_admin(workspace_id)
      OR EXISTS (
        SELECT 1 FROM leads l
        WHERE l.id = lead_id AND l.workspace_id = workspace_id AND l.assigned_to = auth.uid()
      )
    )
  );

-- payments
CREATE POLICY payments_select ON payments
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY payments_insert ON payments
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND (
      public.is_workspace_admin(workspace_id)
      OR EXISTS (
        SELECT 1 FROM leads l
        WHERE l.id = lead_id AND l.workspace_id = workspace_id AND l.assigned_to = auth.uid()
      )
    )
  );

CREATE POLICY payments_update ON payments
  FOR UPDATE TO authenticated
  USING (
    public.is_workspace_member(workspace_id)
    AND (
      public.is_workspace_admin(workspace_id)
      OR EXISTS (
        SELECT 1 FROM leads l
        WHERE l.id = lead_id AND l.workspace_id = workspace_id AND l.assigned_to = auth.uid()
      )
    )
  )
  WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND (
      public.is_workspace_admin(workspace_id)
      OR EXISTS (
        SELECT 1 FROM leads l
        WHERE l.id = lead_id AND l.workspace_id = workspace_id AND l.assigned_to = auth.uid()
      )
    )
  );

-- imports: admin only write; members can read results
CREATE POLICY import_batches_select ON import_batches
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY import_batches_insert ON import_batches
  FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_admin(workspace_id));

CREATE POLICY import_batches_update ON import_batches
  FOR UPDATE TO authenticated
  USING (public.is_workspace_admin(workspace_id))
  WITH CHECK (public.is_workspace_admin(workspace_id));

CREATE POLICY import_results_select ON import_results
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY import_results_insert ON import_results
  FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_admin(workspace_id));

CREATE POLICY quote_sequences_select ON quote_sequences
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id));

CREATE POLICY quote_sequences_all ON quote_sequences
  FOR ALL TO authenticated
  USING (public.is_workspace_member(workspace_id))
  WITH CHECK (public.is_workspace_member(workspace_id));
