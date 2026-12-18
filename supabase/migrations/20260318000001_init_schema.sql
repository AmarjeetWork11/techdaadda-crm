-- TechDaAdda CRM — initial schema
-- Asia/Kolkata business timezone; amounts in INR numeric(12,2)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------------------------------------------------------------------------
-- Enums / domains via check constraints (explicit text for CSV flexibility)
-- ---------------------------------------------------------------------------

CREATE TABLE workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workspace_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('ADMIN', 'SALES')),
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id)
);

CREATE INDEX idx_workspace_members_user ON workspace_members(user_id);
CREATE INDEX idx_workspace_members_workspace ON workspace_members(workspace_id);

CREATE TABLE workspace_settings (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  currency text NOT NULL DEFAULT 'INR',
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  daily_call_target integer NOT NULL DEFAULT 25 CHECK (daily_call_target >= 0),
  lead_target integer NOT NULL DEFAULT 500 CHECK (lead_target >= 0),
  quote_validity_days integer NOT NULL DEFAULT 14 CHECK (quote_validity_days > 0),
  payment_terms text NOT NULL DEFAULT '50% advance to start; balance on delivery.',
  quote_exclusions text NOT NULL DEFAULT 'Domain registration, paid hosting, third-party licenses, and out-of-scope changes are excluded unless agreed in writing.',
  company_display_name text NOT NULL DEFAULT 'TechDaAdda',
  founder_name text NOT NULL DEFAULT 'Amarjeet Singh',
  business_lead_name text NOT NULL DEFAULT 'Diwakar Roy',
  office_location text NOT NULL DEFAULT 'Bengaluru, India',
  price_defaults jsonb NOT NULL DEFAULT '{
    "coaching": 7999,
    "school_clinic": 9999,
    "gym_salon": 5999,
    "restaurant": 6999,
    "banquet_construction": 8999,
    "movers": 7999,
    "library": 4999,
    "maintenance_monthly": 999,
    "bug_fixing": 1499,
    "custom_app_crm_pilot": 20000,
    "b2b_website_min": 14999,
    "b2b_website_max": 19999
  }'::jsonb,
  whatsapp_template text NOT NULL DEFAULT 'Hello {{business_name}}, this is {{caller_name}} from TechDaAdda. Following up on our discussion about your website/app needs. When would be a good time to connect?',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id)
);

CREATE TABLE leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  legacy_id integer,
  business_name text NOT NULL,
  normalized_business_name text NOT NULL,
  city_state text,
  normalized_city_state text,
  city text,
  state text,
  location text,
  starting_price_inr numeric(12,2) CHECK (starting_price_inr IS NULL OR starting_price_inr >= 0),
  public_phone text,
  normalized_phone text,
  call_status text NOT NULL DEFAULT 'Not called'
    CHECK (call_status IN (
      'Not called','No answer','Interested','Management call','Quote requested',
      'Quote sent','Follow-up','Won','Lost','Do not contact','Invalid number'
    )),
  assigned_to uuid REFERENCES auth.users(id),
  source_caller text,
  category text,
  website_status text NOT NULL DEFAULT 'Unverified'
    CHECK (website_status IN (
      'Unverified','No website confirmed','Website exists','Needs upgrade'
    )),
  website_url text,
  suggested_pitch text,
  source_url text,
  notes text,
  calling_script text,
  service_scope text,
  delivery_timeline text,
  whatsapp_followup text,
  qualification_source_check text,
  imported_call_status text,
  imported_website_status text,
  next_followup_at date,
  last_call_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES auth.users(id),
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE (workspace_id, legacy_id)
);

CREATE INDEX idx_leads_workspace ON leads(workspace_id);
CREATE INDEX idx_leads_workspace_active ON leads(workspace_id) WHERE archived_at IS NULL;
CREATE INDEX idx_leads_call_status ON leads(workspace_id, call_status) WHERE archived_at IS NULL;
CREATE INDEX idx_leads_assigned ON leads(workspace_id, assigned_to) WHERE archived_at IS NULL;
CREATE INDEX idx_leads_followup ON leads(workspace_id, next_followup_at) WHERE archived_at IS NULL;
CREATE INDEX idx_leads_normalized_phone ON leads(workspace_id, normalized_phone);
CREATE INDEX idx_leads_normalized_biz_city ON leads(workspace_id, normalized_business_name, normalized_city_state);
CREATE INDEX idx_leads_archived ON leads(workspace_id, archived_at);
CREATE INDEX idx_leads_category ON leads(workspace_id, category);
CREATE INDEX idx_leads_updated ON leads(workspace_id, updated_at DESC);

CREATE TABLE lead_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  lead_id uuid REFERENCES leads(id) ON DELETE SET NULL,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id),
  action_type text NOT NULL,
  old_values jsonb,
  new_values jsonb,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_lead_activities_workspace ON lead_activities(workspace_id, created_at DESC);
CREATE INDEX idx_lead_activities_lead ON lead_activities(lead_id, created_at DESC);
CREATE INDEX idx_lead_activities_actor ON lead_activities(workspace_id, actor_user_id, created_at DESC);

CREATE TABLE quotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  reference_number text NOT NULL,
  amount_inr numeric(12,2) NOT NULL CHECK (amount_inr >= 0),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','sent','accepted','rejected','expired','superseded')),
  service_scope text,
  delivery_timeline text,
  payment_terms text,
  exclusions text,
  validity_date date,
  is_active boolean NOT NULL DEFAULT false,
  sent_at timestamptz,
  created_by uuid REFERENCES auth.users(id),
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, reference_number)
);

CREATE UNIQUE INDEX idx_quotations_one_active_per_lead
  ON quotations(lead_id)
  WHERE is_active = true AND status IN ('draft','sent','accepted');

CREATE INDEX idx_quotations_workspace ON quotations(workspace_id);
CREATE INDEX idx_quotations_lead ON quotations(lead_id);
CREATE INDEX idx_quotations_status ON quotations(workspace_id, status);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  quotation_id uuid REFERENCES quotations(id) ON DELETE SET NULL,
  amount_inr numeric(12,2) NOT NULL CHECK (amount_inr > 0),
  paid_at date NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  method text,
  reference text,
  note text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  voided_by uuid REFERENCES auth.users(id),
  void_reason text
);

CREATE INDEX idx_payments_workspace ON payments(workspace_id, paid_at DESC);
CREATE INDEX idx_payments_lead ON payments(lead_id);
CREATE INDEX idx_payments_active ON payments(workspace_id) WHERE voided_at IS NULL;

CREATE TABLE import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','completed','failed')),
  inserted_count integer NOT NULL DEFAULT 0,
  skipped_count integer NOT NULL DEFAULT 0,
  updated_count integer NOT NULL DEFAULT 0,
  invalid_count integer NOT NULL DEFAULT 0,
  total_rows integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  error_summary text
);

CREATE INDEX idx_import_batches_workspace ON import_batches(workspace_id, created_at DESC);

CREATE TABLE import_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  batch_id uuid NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  row_number integer NOT NULL,
  legacy_id integer,
  business_name text,
  status text NOT NULL CHECK (status IN ('inserted','skipped','updated','invalid')),
  issue text,
  lead_id uuid REFERENCES leads(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_import_results_batch ON import_results(batch_id, row_number);

-- Quote sequence per workspace
CREATE TABLE quote_sequences (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  last_number integer NOT NULL DEFAULT 0
);
