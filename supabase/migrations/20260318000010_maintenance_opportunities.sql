-- Recurring maintenance, software development and automation opportunities.
-- Master client = existing leads row. Multiple opportunities per business.

CREATE OR REPLACE FUNCTION public.normalize_website_domain(p text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  s text := lower(trim(coalesce(p, '')));
BEGIN
  IF s = '' THEN RETURN NULL; END IF;
  s := regexp_replace(s, '^https?://', '');
  s := regexp_replace(s, '^www\.', '');
  s := split_part(s, '/', 1);
  s := split_part(s, '?', 1);
  s := regexp_replace(s, '\.$', '');
  IF s = '' THEN RETURN NULL; END IF;
  RETURN s;
END;
$$;

GRANT EXECUTE ON FUNCTION public.normalize_website_domain(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.leads_set_website_domain()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.website_domain := public.normalize_website_domain(NEW.website_url);
  RETURN NEW;
END;
$$;

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS website_domain text,
  ADD COLUMN IF NOT EXISTS business_email text,
  ADD COLUMN IF NOT EXISTS pipeline_family text,
  ADD COLUMN IF NOT EXISTS opted_out boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS direct_contact_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS qualification_status text;

CREATE INDEX IF NOT EXISTS idx_leads_website_domain
  ON public.leads (workspace_id, website_domain)
  WHERE deleted_at IS NULL AND website_domain IS NOT NULL;

UPDATE public.leads
SET website_domain = public.normalize_website_domain(website_url)
WHERE website_url IS NOT NULL AND website_domain IS NULL;

DROP TRIGGER IF EXISTS trg_leads_website_domain ON public.leads;
CREATE TRIGGER trg_leads_website_domain
  BEFORE INSERT OR UPDATE OF website_url ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.leads_set_website_domain();

CREATE TABLE IF NOT EXISTS public.opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  pipeline_type text NOT NULL CHECK (pipeline_type IN (
    'New Website Development',
    'New Mobile App Development',
    'Website and App Maintenance',
    'Server and Database Management',
    'Business Process Automation',
    'Existing Software Feature Development',
    'ERP and Billing Solutions'
  )),
  title text NOT NULL,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','qualified','quoted','won','lost','opted_out')),
  indicative_monthly_inr numeric(12,2),
  indicative_one_time_inr numeric(12,2),
  estimated_mrr_inr numeric(12,2),
  confirmed_pain boolean NOT NULL DEFAULT false,
  assigned_to uuid REFERENCES auth.users(id),
  created_by uuid REFERENCES auth.users(id),
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lead_id, pipeline_type, title)
);

CREATE INDEX IF NOT EXISTS idx_opportunities_lead ON public.opportunities (lead_id);
CREATE INDEX IF NOT EXISTS idx_opportunities_workspace ON public.opportunities (workspace_id, pipeline_type, status);

CREATE TABLE IF NOT EXISTS public.lead_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  full_name text,
  designation text,
  classification text NOT NULL DEFAULT 'Unverified' CHECK (classification IN (
    'Verified Owner',
    'Verified Founder',
    'Technology Head',
    'Operations Head',
    'Manager',
    'Staff',
    'General Support',
    'Unverified'
  )),
  phone text,
  email text,
  preferred_channel text,
  contact_source text,
  contact_source_url text,
  verification_date date,
  direct_contact_verified boolean NOT NULL DEFAULT false,
  notes text,
  created_by uuid REFERENCES auth.users(id),
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lead_contacts_lead ON public.lead_contacts (lead_id);

CREATE TABLE IF NOT EXISTS public.technical_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE UNIQUE,
  website_url text,
  app_url text,
  existing_technology text,
  technology_verified boolean NOT NULL DEFAULT false,
  hosting_provider text,
  maintenance_provider text,
  confirmed_problems text,
  unconfirmed_signals text,
  automation_opportunities text,
  public_research_evidence text,
  evidence_source_url text,
  research_date date,
  monthly_order_volume text,
  development_budget_inr numeric(12,2),
  audit_status text NOT NULL DEFAULT 'not_authorized'
    CHECK (audit_status IN ('not_authorized','requested','authorized','completed')),
  existing_vendor text,
  created_by uuid REFERENCES auth.users(id),
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.maintenance_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  monthly_amount_inr numeric(12,2) NOT NULL CHECK (monthly_amount_inr > 0),
  included_hours numeric(8,2) NOT NULL CHECK (included_hours >= 0),
  extra_hour_inr numeric(12,2) NOT NULL DEFAULT 999 CHECK (extra_hour_inr >= 0),
  service_scope text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);

CREATE TABLE IF NOT EXISTS public.maintenance_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE SET NULL,
  package_id uuid REFERENCES public.maintenance_packages(id) ON DELETE SET NULL,
  package_name text NOT NULL,
  monthly_amount_inr numeric(12,2) NOT NULL CHECK (monthly_amount_inr > 0),
  included_hours numeric(8,2) NOT NULL DEFAULT 0,
  extra_hour_inr numeric(12,2) NOT NULL DEFAULT 999,
  consumed_hours numeric(8,2) NOT NULL DEFAULT 0 CHECK (consumed_hours >= 0),
  service_scope text,
  start_date date NOT NULL,
  end_date date,
  next_invoice_date date,
  renewal_date date,
  payment_status text NOT NULL DEFAULT 'due'
    CHECK (payment_status IN ('due','paid','overdue','cancelled')),
  assigned_engineer uuid REFERENCES auth.users(id),
  response_sla text,
  hosting_separate boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','paused','expired','cancelled')),
  created_by uuid REFERENCES auth.users(id),
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_maintenance_contracts_lead ON public.maintenance_contracts (lead_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_contracts_renewal ON public.maintenance_contracts (workspace_id, renewal_date);

CREATE TABLE IF NOT EXISTS public.maintenance_hour_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  contract_id uuid NOT NULL REFERENCES public.maintenance_contracts(id) ON DELETE CASCADE,
  hours numeric(8,2) NOT NULL CHECK (hours > 0),
  note text,
  logged_by uuid REFERENCES auth.users(id),
  logged_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.credential_references (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  lead_id uuid REFERENCES public.leads(id) ON DELETE CASCADE,
  label text NOT NULL,
  vault_ref text NOT NULL,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Seed default packages for existing workspaces
INSERT INTO public.maintenance_packages (workspace_id, name, monthly_amount_inr, included_hours, extra_hour_inr, service_scope)
SELECT w.id, v.name, v.amount, v.hours, 999, v.scope
FROM public.workspaces w
CROSS JOIN (VALUES
  ('Essential', 3999::numeric, 3::numeric, 'Uptime checks, minor fixes, up to 3 engineering hours. Hosting and third-party subscriptions billed separately.'),
  ('Professional', 7999::numeric, 8::numeric, 'Priority fixes, small improvements, up to 8 engineering hours. Hosting and major features excluded.'),
  ('Growth', 14999::numeric, 15::numeric, 'Growth support, automation tweaks, up to 15 engineering hours. Hosting and major feature development excluded.')
) AS v(name, amount, hours, scope)
ON CONFLICT (workspace_id, name) DO NOTHING;

-- RLS
DROP POLICY IF EXISTS opportunities_select ON public.opportunities;
DROP POLICY IF EXISTS opportunities_write ON public.opportunities;
DROP POLICY IF EXISTS lead_contacts_select ON public.lead_contacts;
DROP POLICY IF EXISTS lead_contacts_write ON public.lead_contacts;
DROP POLICY IF EXISTS technical_assessments_select ON public.technical_assessments;
DROP POLICY IF EXISTS technical_assessments_write ON public.technical_assessments;
DROP POLICY IF EXISTS maintenance_packages_select ON public.maintenance_packages;
DROP POLICY IF EXISTS maintenance_packages_admin ON public.maintenance_packages;
DROP POLICY IF EXISTS maintenance_contracts_select ON public.maintenance_contracts;
DROP POLICY IF EXISTS maintenance_contracts_write ON public.maintenance_contracts;
DROP POLICY IF EXISTS maintenance_hour_logs_select ON public.maintenance_hour_logs;
DROP POLICY IF EXISTS maintenance_hour_logs_write ON public.maintenance_hour_logs;
DROP POLICY IF EXISTS credential_references_select ON public.credential_references;
DROP POLICY IF EXISTS credential_references_admin ON public.credential_references;

ALTER TABLE public.opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.technical_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_hour_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credential_references ENABLE ROW LEVEL SECURITY;

CREATE POLICY opportunities_select ON public.opportunities
  FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id));
CREATE POLICY opportunities_write ON public.opportunities
  FOR ALL TO authenticated
  USING (
    public.is_workspace_admin(workspace_id)
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_id AND (l.assigned_to = auth.uid() OR public.is_workspace_admin(workspace_id))
    )
  )
  WITH CHECK (public.is_workspace_member(workspace_id));

CREATE POLICY lead_contacts_select ON public.lead_contacts
  FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id));
CREATE POLICY lead_contacts_write ON public.lead_contacts
  FOR ALL TO authenticated
  USING (
    public.is_workspace_admin(workspace_id)
    OR EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_id AND l.assigned_to = auth.uid())
  )
  WITH CHECK (public.is_workspace_member(workspace_id));

CREATE POLICY technical_assessments_select ON public.technical_assessments
  FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id));
CREATE POLICY technical_assessments_write ON public.technical_assessments
  FOR ALL TO authenticated
  USING (
    public.is_workspace_admin(workspace_id)
    OR EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_id AND l.assigned_to = auth.uid())
  )
  WITH CHECK (public.is_workspace_member(workspace_id));

CREATE POLICY maintenance_packages_select ON public.maintenance_packages
  FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id));
CREATE POLICY maintenance_packages_admin ON public.maintenance_packages
  FOR ALL TO authenticated
  USING (public.is_workspace_admin(workspace_id))
  WITH CHECK (public.is_workspace_admin(workspace_id));

CREATE POLICY maintenance_contracts_select ON public.maintenance_contracts
  FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id));
CREATE POLICY maintenance_contracts_write ON public.maintenance_contracts
  FOR ALL TO authenticated
  USING (
    public.is_workspace_admin(workspace_id)
    OR EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_id AND l.assigned_to = auth.uid())
  )
  WITH CHECK (public.is_workspace_member(workspace_id));

CREATE POLICY maintenance_hour_logs_select ON public.maintenance_hour_logs
  FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id));
CREATE POLICY maintenance_hour_logs_write ON public.maintenance_hour_logs
  FOR INSERT TO authenticated WITH CHECK (public.is_workspace_member(workspace_id));

CREATE POLICY credential_references_select ON public.credential_references
  FOR SELECT TO authenticated USING (public.is_workspace_admin(workspace_id));
CREATE POLICY credential_references_admin ON public.credential_references
  FOR ALL TO authenticated
  USING (public.is_workspace_admin(workspace_id))
  WITH CHECK (public.is_workspace_admin(workspace_id));

-- Duplicate detection: legacy_id, website domain, phone, or business name (+ city when present).
-- skip_duplicates never overwrites existing leads, quotes or payments.
CREATE OR REPLACE FUNCTION public.import_leads_batch(
  p_workspace_id uuid,
  p_batch_id uuid,
  p_rows jsonb,
  p_mode text DEFAULT 'skip_duplicates'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r jsonb;
  v_row_num integer;
  v_legacy_id integer;
  v_business text;
  v_city_state text;
  v_phone text;
  v_norm_biz text;
  v_norm_city text;
  v_norm_phone text;
  v_domain text;
  v_existing leads%ROWTYPE;
  v_lead_id uuid;
  v_status text;
  v_website text;
  v_caller text;
  v_assigned uuid;
  v_price numeric;
  v_quoted numeric;
  v_received numeric;
  v_inserted int := 0;
  v_skipped int := 0;
  v_updated int := 0;
  v_invalid int := 0;
  v_issue text;
  v_city text;
  v_state text;
  v_match_reason text;
  valid_statuses text[] := ARRAY[
    'Not called','No answer','Interested','Management call','Quote requested',
    'Quote sent','Follow-up','Won','Lost','Do not contact','Invalid number'
  ];
  valid_websites text[] := ARRAY[
    'Unverified','No website confirmed','Website exists','Needs upgrade'
  ];
BEGIN
  IF NOT public.is_workspace_member(p_workspace_id) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_mode NOT IN ('skip_duplicates', 'update_matched') THEN
    RAISE EXCEPTION 'Invalid import mode';
  END IF;

  UPDATE import_batches
  SET status = 'processing'
  WHERE id = p_batch_id AND workspace_id = p_workspace_id;

  FOR r IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    v_row_num := coalesce((r->>'row_number')::int, 0);
    v_issue := NULL;
    v_lead_id := NULL;
    v_legacy_id := NULL;
    v_match_reason := NULL;

    BEGIN
      IF nullif(trim(r->>'legacy_id'), '') IS NOT NULL THEN
        v_legacy_id := trim(r->>'legacy_id')::integer;
      END IF;
    EXCEPTION WHEN others THEN
      v_issue := 'Invalid legacy ID';
    END;

    v_business := nullif(trim(r->>'business_name'), '');
    IF v_business IS NULL AND v_issue IS NULL THEN
      v_issue := 'Business name required';
    END IF;

    v_city_state := nullif(trim(r->>'city_state'), '');
    v_phone := nullif(trim(r->>'public_phone'), '');
    v_norm_biz := public.normalize_text(v_business);
    v_norm_city := public.normalize_text(v_city_state);
    v_norm_phone := public.normalize_phone(v_phone);
    v_domain := public.normalize_website_domain(coalesce(r->>'website_url', r->>'website_domain'));

    v_city := nullif(trim(r->>'city'), '');
    v_state := nullif(trim(r->>'state'), '');
    IF v_city IS NULL AND v_city_state IS NOT NULL AND position(',' IN v_city_state) > 0 THEN
      v_city := trim(split_part(v_city_state, ',', 1));
      v_state := trim(substring(v_city_state from position(',' IN v_city_state) + 1));
    ELSIF v_city IS NULL AND v_city_state IS NOT NULL THEN
      v_city := v_city_state;
    END IF;

    v_status := nullif(trim(r->>'call_status'), '');
    IF v_status IS NOT NULL THEN
      v_status := public.normalize_call_status(v_status);
      IF v_status IS NULL THEN
        v_issue := coalesce(v_issue || '; ', '') || 'Unknown call status — needs review';
        v_status := 'Not called';
      END IF;
    ELSE
      v_status := 'Not called';
    END IF;

    v_website := coalesce(nullif(trim(r->>'website_status'), ''), 'Unverified');
    v_website := public.normalize_website_status(v_website);
    IF v_website IS NULL THEN
      v_website := 'Unverified';
    END IF;

    BEGIN
      v_price := NULLIF(regexp_replace(coalesce(r->>'starting_price_inr',''), '[^0-9.]', '', 'g'), '')::numeric;
    EXCEPTION WHEN others THEN
      v_price := NULL;
    END;

    BEGIN
      v_quoted := NULLIF(regexp_replace(coalesce(r->>'quoted_inr',''), '[^0-9.]', '', 'g'), '')::numeric;
      IF v_quoted IS NOT NULL AND v_quoted <= 0 THEN v_quoted := NULL; END IF;
    EXCEPTION WHEN others THEN
      v_quoted := NULL;
    END;

    BEGIN
      v_received := NULLIF(regexp_replace(coalesce(r->>'received_inr',''), '[^0-9.]', '', 'g'), '')::numeric;
      IF v_received IS NOT NULL AND v_received <= 0 THEN v_received := NULL; END IF;
    EXCEPTION WHEN others THEN
      v_received := NULL;
    END;

    v_caller := nullif(trim(r->>'source_caller'), '');
    v_assigned := coalesce(public.map_caller_to_user(p_workspace_id, v_caller), auth.uid());

    IF v_issue IS NOT NULL AND v_business IS NULL THEN
      v_invalid := v_invalid + 1;
      INSERT INTO import_results (workspace_id, batch_id, row_number, legacy_id, business_name, status, issue)
      VALUES (p_workspace_id, p_batch_id, v_row_num, v_legacy_id, v_business, 'invalid', v_issue);
      CONTINUE;
    END IF;

    v_existing := NULL;
    IF v_legacy_id IS NOT NULL THEN
      SELECT * INTO v_existing FROM leads
      WHERE workspace_id = p_workspace_id AND legacy_id = v_legacy_id AND deleted_at IS NULL
      LIMIT 1;
      IF v_existing.id IS NOT NULL THEN v_match_reason := 'legacy ID'; END IF;
    END IF;

    IF v_existing.id IS NULL AND v_domain IS NOT NULL THEN
      SELECT * INTO v_existing FROM leads
      WHERE workspace_id = p_workspace_id
        AND website_domain = v_domain
        AND deleted_at IS NULL
      LIMIT 1;
      IF v_existing.id IS NOT NULL THEN v_match_reason := 'website domain'; END IF;
    END IF;

    IF v_existing.id IS NULL AND v_norm_phone IS NOT NULL THEN
      SELECT * INTO v_existing FROM leads
      WHERE workspace_id = p_workspace_id
        AND normalized_phone = v_norm_phone
        AND deleted_at IS NULL
      LIMIT 1;
      IF v_existing.id IS NOT NULL THEN v_match_reason := 'phone number'; END IF;
    END IF;

    IF v_existing.id IS NULL AND v_norm_biz IS NOT NULL THEN
      SELECT * INTO v_existing FROM leads
      WHERE workspace_id = p_workspace_id
        AND normalized_business_name = v_norm_biz
        AND (
          v_norm_city IS NULL
          OR normalized_city_state IS NULL
          OR normalized_city_state = v_norm_city
        )
        AND deleted_at IS NULL
      LIMIT 1;
      IF v_existing.id IS NOT NULL THEN v_match_reason := 'business name'; END IF;
    END IF;

    IF v_existing.id IS NOT NULL THEN
      IF p_mode = 'skip_duplicates' THEN
        v_skipped := v_skipped + 1;
        INSERT INTO import_results (workspace_id, batch_id, row_number, legacy_id, business_name, status, issue, lead_id)
        VALUES (
          p_workspace_id, p_batch_id, v_row_num, v_legacy_id, v_business, 'skipped',
          'Duplicate matched existing lead by ' || coalesce(v_match_reason, 'identity'),
          v_existing.id
        );
      ELSE
        UPDATE leads SET
          location = coalesce(leads.location, nullif(trim(r->>'location'), '')),
          starting_price_inr = coalesce(leads.starting_price_inr, v_price),
          public_phone = coalesce(leads.public_phone, v_phone),
          category = coalesce(leads.category, nullif(trim(r->>'category'), '')),
          website_url = coalesce(leads.website_url, nullif(trim(r->>'website_url'), '')),
          suggested_pitch = coalesce(leads.suggested_pitch, nullif(trim(r->>'suggested_pitch'), '')),
          source_url = coalesce(leads.source_url, nullif(trim(r->>'source_url'), '')),
          calling_script = coalesce(leads.calling_script, nullif(trim(r->>'calling_script'), '')),
          service_scope = coalesce(leads.service_scope, nullif(trim(r->>'service_scope'), '')),
          delivery_timeline = coalesce(leads.delivery_timeline, nullif(trim(r->>'delivery_timeline'), '')),
          whatsapp_followup = coalesce(leads.whatsapp_followup, nullif(trim(r->>'whatsapp_followup'), '')),
          qualification_source_check = coalesce(leads.qualification_source_check, nullif(trim(r->>'qualification_source_check'), '')),
          imported_call_status = coalesce(leads.imported_call_status, nullif(trim(r->>'imported_call_status'), '')),
          imported_website_status = coalesce(leads.imported_website_status, nullif(trim(r->>'imported_website_status'), '')),
          source_caller = coalesce(leads.source_caller, v_caller),
          updated_by = auth.uid()
        WHERE id = v_existing.id;
        v_updated := v_updated + 1;
        INSERT INTO import_results (workspace_id, batch_id, row_number, legacy_id, business_name, status, issue, lead_id)
        VALUES (p_workspace_id, p_batch_id, v_row_num, v_legacy_id, v_business, 'updated', 'Filled blank fields only', v_existing.id);
      END IF;
      CONTINUE;
    END IF;

    INSERT INTO leads (
      workspace_id, legacy_id, business_name, city_state, city, state, location,
      starting_price_inr, public_phone, call_status, assigned_to, source_caller,
      category, website_status, website_url, suggested_pitch, source_url, notes,
      calling_script, service_scope, delivery_timeline, whatsapp_followup,
      qualification_source_check, imported_call_status, imported_website_status,
      created_by, updated_by
    ) VALUES (
      p_workspace_id,
      v_legacy_id,
      v_business,
      v_city_state,
      v_city,
      v_state,
      nullif(trim(r->>'location'), ''),
      v_price,
      v_phone,
      v_status,
      v_assigned,
      v_caller,
      nullif(trim(r->>'category'), ''),
      v_website,
      nullif(trim(r->>'website_url'), ''),
      nullif(trim(r->>'suggested_pitch'), ''),
      nullif(trim(r->>'source_url'), ''),
      nullif(trim(r->>'notes'), ''),
      nullif(trim(r->>'calling_script'), ''),
      nullif(trim(r->>'service_scope'), ''),
      nullif(trim(r->>'delivery_timeline'), ''),
      nullif(trim(r->>'whatsapp_followup'), ''),
      nullif(trim(r->>'qualification_source_check'), ''),
      coalesce(nullif(trim(r->>'imported_call_status'), ''), nullif(trim(r->>'call_status'), '')),
      coalesce(nullif(trim(r->>'imported_website_status'), ''), nullif(trim(r->>'website_status'), '')),
      auth.uid(),
      auth.uid()
    )
    RETURNING id INTO v_lead_id;

    IF v_quoted IS NOT NULL AND v_quoted > 0 THEN
      INSERT INTO quotations (
        workspace_id, lead_id, reference_number, amount_inr, status, is_active, created_by, updated_by
      ) VALUES (
        p_workspace_id, v_lead_id, public.next_quote_reference(p_workspace_id), v_quoted, 'draft', true, auth.uid(), auth.uid()
      );
    END IF;

    IF v_received IS NOT NULL AND v_received > 0 THEN
      INSERT INTO payments (
        workspace_id, lead_id, amount_inr, paid_at, method, note, created_by
      ) VALUES (
        p_workspace_id, v_lead_id, v_received, (timezone('Asia/Kolkata', now()))::date, 'imported', 'Imported from CSV', auth.uid()
      );
    END IF;

    IF v_issue IS NOT NULL THEN
      v_invalid := v_invalid + 1;
      INSERT INTO import_results (workspace_id, batch_id, row_number, legacy_id, business_name, status, issue, lead_id)
      VALUES (p_workspace_id, p_batch_id, v_row_num, v_legacy_id, v_business, 'invalid', v_issue || ' (row inserted with defaults)', v_lead_id);
    ELSE
      v_inserted := v_inserted + 1;
      INSERT INTO import_results (workspace_id, batch_id, row_number, legacy_id, business_name, status, lead_id)
      VALUES (p_workspace_id, p_batch_id, v_row_num, v_legacy_id, v_business, 'inserted', v_lead_id);
    END IF;
  END LOOP;

  UPDATE import_batches SET
    status = 'completed',
    inserted_count = v_inserted,
    skipped_count = v_skipped,
    updated_count = v_updated,
    invalid_count = v_invalid,
    completed_at = now()
  WHERE id = p_batch_id;

  INSERT INTO lead_activities (workspace_id, lead_id, actor_user_id, action_type, new_values, note)
  VALUES (
    p_workspace_id,
    NULL,
    auth.uid(),
    'csv_import',
    jsonb_build_object(
      'batch_id', p_batch_id,
      'inserted', v_inserted,
      'skipped', v_skipped,
      'updated', v_updated,
      'invalid', v_invalid
    ),
    'CSV import completed'
  );

  RETURN jsonb_build_object(
    'inserted', v_inserted,
    'skipped', v_skipped,
    'updated', v_updated,
    'invalid', v_invalid
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.import_leads_batch(uuid, uuid, jsonb, text) TO authenticated;
