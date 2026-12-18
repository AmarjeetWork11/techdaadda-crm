-- Sales system upgrade: scoring, daily queue, call attempts, skips, daily reports.
-- Additive only — keeps existing call_status CHECK and CSV import intact.

-- ── Lead scoring / priority tier ────────────────────────────────────────────
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS lead_score smallint,
  ADD COLUMN IF NOT EXISTS priority_tier text,
  ADD COLUMN IF NOT EXISTS score_override smallint,
  ADD COLUMN IF NOT EXISTS score_override_reason text,
  ADD COLUMN IF NOT EXISTS score_override_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS score_override_at timestamptz,
  ADD COLUMN IF NOT EXISTS next_followup_time time,
  ADD COLUMN IF NOT EXISTS followup_method text,
  ADD COLUMN IF NOT EXISTS followup_completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS followup_completed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

DO $$ BEGIN
  ALTER TABLE public.leads
    ADD CONSTRAINT leads_priority_tier_check
    CHECK (priority_tier IS NULL OR priority_tier IN ('P1','P2','P3','P4'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.leads
    ADD CONSTRAINT leads_lead_score_check
    CHECK (lead_score IS NULL OR (lead_score >= 0 AND lead_score <= 100));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.leads
    ADD CONSTRAINT leads_score_override_check
    CHECK (score_override IS NULL OR (score_override >= 0 AND score_override <= 100));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_leads_priority_tier
  ON public.leads (workspace_id, priority_tier)
  WHERE archived_at IS NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_leads_score
  ON public.leads (workspace_id, lead_score DESC NULLS LAST)
  WHERE archived_at IS NULL AND deleted_at IS NULL;

-- ── Daily calling queues ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.daily_call_queues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  queue_date date NOT NULL,
  target_count int NOT NULL DEFAULT 30 CHECK (target_count > 0 AND target_count <= 200),
  generated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id, queue_date)
);

CREATE TABLE IF NOT EXISTS public.daily_queue_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_id uuid NOT NULL REFERENCES public.daily_call_queues(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  position int NOT NULL CHECK (position >= 1),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','called','skipped')),
  priority_tier text,
  score_snapshot smallint,
  reason_bucket text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (queue_id, lead_id),
  UNIQUE (queue_id, position)
);

CREATE INDEX IF NOT EXISTS idx_queue_items_lead ON public.daily_queue_items (lead_id);
CREATE INDEX IF NOT EXISTS idx_queue_items_status ON public.daily_queue_items (workspace_id, status);

-- ── Call attempts (append-only outcomes) ────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.call_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  queue_item_id uuid REFERENCES public.daily_queue_items(id) ON DELETE SET NULL,
  outcome text NOT NULL,
  note text,
  next_followup_at date,
  next_followup_time time,
  followup_method text,
  mapped_call_status text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_call_attempts_lead
  ON public.call_attempts (lead_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_call_attempts_actor_day
  ON public.call_attempts (workspace_id, actor_user_id, created_at DESC);

-- ── Skips ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.lead_skips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  queue_item_id uuid REFERENCES public.daily_queue_items(id) ON DELETE SET NULL,
  assignment_date date NOT NULL,
  reason text NOT NULL,
  explanation text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lead_skips_day
  ON public.lead_skips (workspace_id, assignment_date DESC);

-- ── Daily employee reports ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.daily_employee_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  report_date date NOT NULL,
  target_count int NOT NULL DEFAULT 30,
  completed_calls int NOT NULL DEFAULT 0,
  connected_calls int NOT NULL DEFAULT 0,
  interested_count int NOT NULL DEFAULT 0,
  uncalled_count int NOT NULL DEFAULT 0,
  skipped_count int NOT NULL DEFAULT 0,
  followups_done int NOT NULL DEFAULT 0,
  followups_missed int NOT NULL DEFAULT 0,
  demos_scheduled int NOT NULL DEFAULT 0,
  quotes_requested int NOT NULL DEFAULT 0,
  remarks text,
  incomplete_reason text,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','submitted','approved')),
  admin_comment text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id, report_date)
);

-- Optional per-member daily target override
ALTER TABLE public.workspace_members
  ADD COLUMN IF NOT EXISTS daily_call_target int
  CHECK (daily_call_target IS NULL OR (daily_call_target > 0 AND daily_call_target <= 200));

-- Raise workspace default target to 30 when still at old default 25
UPDATE public.workspace_settings
SET daily_call_target = 30
WHERE daily_call_target = 25;

-- ── RLS ─────────────────────────────────────────────────────────────────────
ALTER TABLE public.daily_call_queues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_queue_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_skips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_employee_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS daily_queues_select ON public.daily_call_queues;
CREATE POLICY daily_queues_select ON public.daily_call_queues
  FOR SELECT TO authenticated
  USING (
    public.is_workspace_member(workspace_id)
    AND (user_id = auth.uid() OR public.is_workspace_admin(workspace_id))
  );

DROP POLICY IF EXISTS daily_queues_write ON public.daily_call_queues;
CREATE POLICY daily_queues_write ON public.daily_call_queues
  FOR ALL TO authenticated
  USING (
    public.is_workspace_member(workspace_id)
    AND (user_id = auth.uid() OR public.is_workspace_admin(workspace_id))
  )
  WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND (user_id = auth.uid() OR public.is_workspace_admin(workspace_id))
  );

DROP POLICY IF EXISTS queue_items_select ON public.daily_queue_items;
CREATE POLICY queue_items_select ON public.daily_queue_items
  FOR SELECT TO authenticated
  USING (
    public.is_workspace_member(workspace_id)
    AND (
      public.is_workspace_admin(workspace_id)
      OR EXISTS (
        SELECT 1 FROM public.daily_call_queues q
        WHERE q.id = queue_id AND q.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS queue_items_write ON public.daily_queue_items;
CREATE POLICY queue_items_write ON public.daily_queue_items
  FOR ALL TO authenticated
  USING (
    public.is_workspace_member(workspace_id)
    AND (
      public.is_workspace_admin(workspace_id)
      OR EXISTS (
        SELECT 1 FROM public.daily_call_queues q
        WHERE q.id = queue_id AND q.user_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND (
      public.is_workspace_admin(workspace_id)
      OR EXISTS (
        SELECT 1 FROM public.daily_call_queues q
        WHERE q.id = queue_id AND q.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS call_attempts_select ON public.call_attempts;
CREATE POLICY call_attempts_select ON public.call_attempts
  FOR SELECT TO authenticated
  USING (
    public.is_workspace_member(workspace_id)
    AND (
      public.is_workspace_admin(workspace_id)
      OR actor_user_id = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.leads l
        WHERE l.id = lead_id AND l.assigned_to = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS call_attempts_insert ON public.call_attempts;
CREATE POLICY call_attempts_insert ON public.call_attempts
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND actor_user_id = auth.uid()
  );

DROP POLICY IF EXISTS lead_skips_select ON public.lead_skips;
CREATE POLICY lead_skips_select ON public.lead_skips
  FOR SELECT TO authenticated
  USING (
    public.is_workspace_member(workspace_id)
    AND (user_id = auth.uid() OR public.is_workspace_admin(workspace_id))
  );

DROP POLICY IF EXISTS lead_skips_insert ON public.lead_skips;
CREATE POLICY lead_skips_insert ON public.lead_skips
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND user_id = auth.uid()
  );

DROP POLICY IF EXISTS daily_reports_select ON public.daily_employee_reports;
CREATE POLICY daily_reports_select ON public.daily_employee_reports
  FOR SELECT TO authenticated
  USING (
    public.is_workspace_member(workspace_id)
    AND (user_id = auth.uid() OR public.is_workspace_admin(workspace_id))
  );

DROP POLICY IF EXISTS daily_reports_write ON public.daily_employee_reports;
CREATE POLICY daily_reports_write ON public.daily_employee_reports
  FOR ALL TO authenticated
  USING (
    public.is_workspace_member(workspace_id)
    AND (user_id = auth.uid() OR public.is_workspace_admin(workspace_id))
  )
  WITH CHECK (
    public.is_workspace_member(workspace_id)
    AND (user_id = auth.uid() OR public.is_workspace_admin(workspace_id))
  );
