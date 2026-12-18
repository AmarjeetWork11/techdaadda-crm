-- TechDaAdda CRM bootstrap (run in Supabase SQL editor as project owner)
-- Prerequisites:
-- 1. Apply all migrations in supabase/migrations/
-- 2. Create Auth users in Dashboard (Authentication → Users):
--      - Amarjeet Singh (ADMIN) email
--      - Diwakar Roy (SALES) email
-- 3. Replace the UUIDs below with the Auth user IDs from the dashboard
-- 4. Do NOT commit real emails/passwords/user IDs to git

DO $$
DECLARE
  v_workspace_id uuid;
  -- REPLACE THESE with real auth.users.id values from Supabase Auth
  v_admin_user_id uuid := 'f2a2e723-e86c-471c-8f55-c4d172bdd653'; -- Amarjeet
  v_sales_user_id uuid := '8536f1db-8c4e-4169-8c7f-b1feb467e418'; -- Diwakar
BEGIN
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = v_admin_user_id) THEN
    RAISE EXCEPTION 'Admin user % not found in auth.users — create Auth users first and update UUIDs', v_admin_user_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = v_sales_user_id) THEN
    RAISE EXCEPTION 'Sales user % not found in auth.users — create Auth users first and update UUIDs', v_sales_user_id;
  END IF;

  INSERT INTO workspaces (name)
  VALUES ('TechDaAdda')
  RETURNING id INTO v_workspace_id;

  INSERT INTO workspace_members (workspace_id, user_id, role, display_name)
  VALUES
    (v_workspace_id, v_admin_user_id, 'ADMIN', 'Amarjeet Singh'),
    (v_workspace_id, v_sales_user_id, 'SALES', 'Diwakar Roy');

  INSERT INTO workspace_settings (workspace_id) VALUES (v_workspace_id);
  INSERT INTO quote_sequences (workspace_id, last_number) VALUES (v_workspace_id, 0);

  RAISE NOTICE 'Workspace % created with ADMIN and SALES memberships', v_workspace_id;
END $$;
