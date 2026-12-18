-- Allow SALES (and all workspace members) to import CSV.
-- Add 'carried' status so unfinished daily targets can move to the next day.

-- ---------------------------------------------------------------------------
-- Import RLS: members can create/update import batches
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS import_batches_insert ON public.import_batches;
CREATE POLICY import_batches_insert ON public.import_batches
  FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS import_batches_update ON public.import_batches;
CREATE POLICY import_batches_update ON public.import_batches
  FOR UPDATE TO authenticated
  USING (public.is_workspace_member(workspace_id))
  WITH CHECK (public.is_workspace_member(workspace_id));

DROP POLICY IF EXISTS import_results_insert ON public.import_results;
CREATE POLICY import_results_insert ON public.import_results
  FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_member(workspace_id));

-- ---------------------------------------------------------------------------
-- import_leads_batch: any workspace member (not admin-only)
-- ---------------------------------------------------------------------------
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

    -- Parse city/state
    v_city := nullif(trim(r->>'city'), '');
    v_state := nullif(trim(r->>'state'), '');
    IF v_city IS NULL AND v_city_state IS NOT NULL AND position(',' IN v_city_state) > 0 THEN
      v_city := trim(split_part(v_city_state, ',', 1));
      v_state := trim(substring(v_city_state from position(',' IN v_city_state) + 1));
    ELSIF v_city IS NULL AND v_city_state IS NOT NULL THEN
      v_city := v_city_state;
    END IF;

    -- Normalize call status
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

    -- Match existing
    v_existing := NULL;
    IF v_legacy_id IS NOT NULL THEN
      SELECT * INTO v_existing FROM leads
      WHERE workspace_id = p_workspace_id AND legacy_id = v_legacy_id
      LIMIT 1;
    END IF;

    IF v_existing.id IS NULL AND v_norm_biz IS NOT NULL THEN
      SELECT * INTO v_existing FROM leads
      WHERE workspace_id = p_workspace_id
        AND normalized_business_name = v_norm_biz
        AND (
          (v_norm_city IS NOT NULL AND normalized_city_state = v_norm_city)
          OR (v_norm_phone IS NOT NULL AND normalized_phone = v_norm_phone)
        )
        AND archived_at IS NULL
      LIMIT 1;
    END IF;

    IF v_existing.id IS NOT NULL THEN
      IF p_mode = 'skip_duplicates' THEN
        v_skipped := v_skipped + 1;
        INSERT INTO import_results (workspace_id, batch_id, row_number, legacy_id, business_name, status, issue, lead_id)
        VALUES (p_workspace_id, p_batch_id, v_row_num, v_legacy_id, v_business, 'skipped', 'Duplicate matched existing lead', v_existing.id);
      ELSE
        -- update only blank fields; never overwrite status/notes/payments/follow-up if already set
        UPDATE leads SET
          location = coalesce(leads.location, nullif(trim(r->>'location'), '')),
          starting_price_inr = coalesce(leads.starting_price_inr, v_price),
          public_phone = coalesce(leads.public_phone, v_phone),
          category = coalesce(leads.category, nullif(trim(r->>'category'), '')),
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

    -- Optional quoted amount as draft quote (only if valid positive)
    IF v_quoted IS NOT NULL AND v_quoted > 0 THEN
      INSERT INTO quotations (
        workspace_id, lead_id, reference_number, amount_inr, status, is_active, created_by, updated_by
      ) VALUES (
        p_workspace_id, v_lead_id, public.next_quote_reference(p_workspace_id), v_quoted, 'draft', true, auth.uid(), auth.uid()
      );
    END IF;

    -- Optional received payment (only if valid positive) — never invent zeros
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

-- ---------------------------------------------------------------------------
-- Queue item status: allow carried-forward unfinished work
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  cname text;
BEGIN
  SELECT con.conname INTO cname
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public'
    AND rel.relname = 'daily_queue_items'
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) ILIKE '%pending%called%skipped%';

  IF cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.daily_queue_items DROP CONSTRAINT %I', cname);
  END IF;

  BEGIN
    ALTER TABLE public.daily_queue_items
      ADD CONSTRAINT daily_queue_items_status_check
      CHECK (status IN ('pending', 'called', 'skipped', 'carried'));
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;
EXCEPTION
  WHEN undefined_table THEN NULL;
END $$;
