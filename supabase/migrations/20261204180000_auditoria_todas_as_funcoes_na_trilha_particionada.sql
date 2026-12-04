-- Etapa 061 (continuaÃƒÂ§ÃƒÂ£o) Ã¢â‚¬â€ todas as funÃƒÂ§ÃƒÂµes que auditam precisam gravar na trilha
-- particionada real. A migration 20261203000000 trocou sÃƒÂ³ log_audit_entry; as 16
-- funÃƒÂ§ÃƒÂµes abaixo continuavam com INSERT em public.audit_log, que ÃƒÂ© tabela comum MAS
-- carrega o trigger trg_audit_log_partition -> create_partition_if_not_exists (DDL).
-- Em contexto de RPC o Postgres aborta com 55006 e a funÃƒÂ§ÃƒÂ£o inteira falha.
--
-- Medido em produÃƒÂ§ÃƒÂ£o (04/12/2026): run 47356312696 da CI, job RLS Tests,
-- tests/rls/personas.test.ts:144 Ã¢â‚¬â€ log_audit_entry passou a ir para audit_log_v2,
-- mas sem preencher resource_type, que ÃƒÂ© NOT NULL lÃƒÂ¡ (em audit_log nÃƒÂ£o ÃƒÂ©).
--
-- Esta migration reproduz o corpo atual de cada funÃƒÂ§ÃƒÂ£o (lido de pg_proc em produÃƒÂ§ÃƒÂ£o)
-- trocando APENAS o destino da auditoria e preenchendo resource_type com o mesmo valor
-- de entity_type, como jÃƒÂ¡ fazem suspend_vendor/reactivate_vendor. Nenhuma regra de
-- negÃƒÂ³cio, checagem de permissÃƒÂ£o ou RETURN ÃƒÂ© alterada.
-- acknowledge_vulnerability(uuid,text)
CREATE OR REPLACE FUNCTION public.acknowledge_vulnerability(p_finding_id uuid, p_notes text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_workspace_id UUID;
BEGIN
  SELECT workspace_id INTO v_workspace_id FROM public.vulnerability_findings WHERE id = p_finding_id;
  IF v_workspace_id IS NULL THEN RAISE EXCEPTION 'finding not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_workspace_id) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  UPDATE public.vulnerability_findings
    SET status = 'acknowledged', acknowledged_by = auth.uid(), notes = COALESCE(p_notes, notes)
    WHERE id = p_finding_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'vulnerability.acknowledged', 'vulnerability_finding', p_finding_id::text, 'vulnerability_finding', jsonb_build_object('notes', p_notes));
END;$fn$;

-- assess_vendor(uuid,integer,integer,integer,text[],text)
CREATE OR REPLACE FUNCTION public.assess_vendor(p_vendor_id uuid, p_security_score integer, p_compliance_score integer, p_operational_score integer, p_findings text[] DEFAULT '{}'::text[], p_recommendations text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_ws UUID;
  v_id UUID;
BEGIN
  SELECT workspace_id INTO v_ws FROM public.vendors WHERE id = p_vendor_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'vendor not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;

  INSERT INTO public.vendor_assessments(
    vendor_id, assessed_by, security_score, compliance_score, operational_score, findings, recommendations
  ) VALUES (
    p_vendor_id, auth.uid(), p_security_score, p_compliance_score, p_operational_score, p_findings, p_recommendations
  ) RETURNING id INTO v_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'vendor.assessed', 'vendor', p_vendor_id::text, 'vendor', jsonb_build_object('assessment_id', v_id, 'security', p_security_score, 'compliance', p_compliance_score, 'operational', p_operational_score));

  RETURN v_id;
END;$fn$;

-- close_risk(uuid,text)
CREATE OR REPLACE FUNCTION public.close_risk(p_risk_id uuid, p_notes text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE v_workspace UUID;
BEGIN
  SELECT workspace_id INTO v_workspace FROM public.risk_register WHERE id = p_risk_id;
  IF v_workspace IS NULL THEN RAISE EXCEPTION 'risk not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_workspace) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  UPDATE public.risk_register
    SET status = 'closed', closed_at = now(), updated_at = now()
    WHERE id = p_risk_id;
  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'risk.closed', 'risk', p_risk_id::text, 'risk', jsonb_build_object('notes', p_notes));
END$fn$;

-- create_pentest_engagement(uuid,text,text,text,jsonb,timestamp with time zone,text,text)
CREATE OR REPLACE FUNCTION public.create_pentest_engagement(p_workspace_id uuid, p_name text, p_vendor text, p_engagement_type text, p_scope jsonb DEFAULT '{}'::jsonb, p_started_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_lead_contact text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE v_id UUID;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  INSERT INTO public.pentest_engagements(workspace_id, name, vendor, engagement_type, scope, started_at, lead_contact, notes, created_by)
  VALUES (p_workspace_id, p_name, p_vendor, p_engagement_type, p_scope, p_started_at, p_lead_contact, p_notes, auth.uid())
  RETURNING id INTO v_id;
  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'pentest.engagement_created', 'pentest_engagement', v_id::text, 'pentest_engagement', jsonb_build_object('vendor', p_vendor, 'type', p_engagement_type));
  RETURN v_id;
END$fn$;

-- create_sbom_snapshot(uuid,text,text,text,jsonb)
CREATE OR REPLACE FUNCTION public.create_sbom_snapshot(p_workspace_id uuid, p_name text, p_format text, p_source text, p_components jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_snapshot_id UUID;
  v_comp JSONB;
  v_count INTEGER := 0;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;

  INSERT INTO public.sbom_snapshots(workspace_id, name, format, source, generated_by, total_components)
  VALUES (p_workspace_id, p_name, COALESCE(p_format,'cyclonedx'), COALESCE(p_source,'package.json'), auth.uid(), 0)
  RETURNING id INTO v_snapshot_id;

  FOR v_comp IN SELECT * FROM jsonb_array_elements(p_components) LOOP
    INSERT INTO public.sbom_components(snapshot_id, name, version, ecosystem, license, direct, supplier, purl)
    VALUES (
      v_snapshot_id,
      v_comp->>'name',
      v_comp->>'version',
      COALESCE(v_comp->>'ecosystem','npm'),
      v_comp->>'license',
      COALESCE((v_comp->>'direct')::boolean, true),
      v_comp->>'supplier',
      v_comp->>'purl'
    );
    v_count := v_count + 1;
  END LOOP;

  UPDATE public.sbom_snapshots SET total_components = v_count WHERE id = v_snapshot_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'sbom.created', 'sbom_snapshot', v_snapshot_id::text, 'sbom_snapshot', jsonb_build_object('components', v_count, 'name', p_name));

  RETURN v_snapshot_id;
END;$fn$;

-- mark_secret_retired(uuid,text)
CREATE OR REPLACE FUNCTION public.mark_secret_retired(p_secret_id uuid, p_notes text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_ws UUID;
BEGIN
  SELECT workspace_id INTO v_ws FROM public.managed_secrets WHERE id = p_secret_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'secret not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;

  UPDATE public.managed_secrets
    SET status = 'retired',
        notes = COALESCE(p_notes, notes),
        updated_at = now()
    WHERE id = p_secret_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'secret.retired', 'managed_secret', p_secret_id::text, 'managed_secret', jsonb_build_object('notes', p_notes));
END;$fn$;

-- mark_vulnerability_fixed(uuid,text)
CREATE OR REPLACE FUNCTION public.mark_vulnerability_fixed(p_finding_id uuid, p_notes text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_workspace_id UUID;
BEGIN
  SELECT workspace_id INTO v_workspace_id FROM public.vulnerability_findings WHERE id = p_finding_id;
  IF v_workspace_id IS NULL THEN RAISE EXCEPTION 'finding not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_workspace_id) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  UPDATE public.vulnerability_findings
    SET status = 'fixed', resolved_by = auth.uid(), resolved_at = now(), notes = COALESCE(p_notes, notes)
    WHERE id = p_finding_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'vulnerability.fixed', 'vulnerability_finding', p_finding_id::text, 'vulnerability_finding', jsonb_build_object('notes', p_notes));
END;$fn$;

-- offboard_vendor(uuid,text)
CREATE OR REPLACE FUNCTION public.offboard_vendor(p_vendor_id uuid, p_notes text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_ws UUID;
BEGIN
  SELECT workspace_id INTO v_ws FROM public.vendors WHERE id = p_vendor_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'vendor not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;

  UPDATE public.vendors
    SET status = 'offboarded',
        offboarded_at = now(),
        notes = COALESCE(p_notes, notes),
        updated_at = now()
    WHERE id = p_vendor_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'vendor.offboarded', 'vendor', p_vendor_id::text, 'vendor', jsonb_build_object('notes', p_notes));
END;$fn$;

-- publish_postmortem(uuid)
CREATE OR REPLACE FUNCTION public.publish_postmortem(p_postmortem_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_pm RECORD;
  v_action_count INTEGER;
BEGIN
  SELECT * INTO v_pm FROM public.postmortems WHERE id = p_postmortem_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'postmortem not found'; END IF;

  IF v_pm.author_id <> auth.uid() AND NOT public.is_workspace_admin(auth.uid(), v_pm.workspace_id) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  IF v_pm.summary IS NULL OR length(trim(v_pm.summary)) < 10 THEN
    RAISE EXCEPTION 'summary required (min 10 chars)';
  END IF;
  IF v_pm.root_cause IS NULL OR length(trim(v_pm.root_cause)) < 10 THEN
    RAISE EXCEPTION 'root cause required (min 10 chars)';
  END IF;

  SELECT COUNT(*) INTO v_action_count FROM public.postmortem_action_items WHERE postmortem_id = p_postmortem_id;
  IF v_action_count < 1 THEN
    RAISE EXCEPTION 'at least 1 action item required';
  END IF;

  UPDATE public.postmortems
    SET status = 'published', published_at = now()
    WHERE id = p_postmortem_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'postmortem.published', 'postmortem', p_postmortem_id::text, 'postmortem', jsonb_build_object('severity', v_pm.severity, 'action_items', v_action_count));

  RETURN jsonb_build_object('status', 'published', 'published_at', now(), 'action_items', v_action_count);
END;$fn$;

-- record_pentest_finding(uuid,text,text,text,numeric,text,text,text,text,text[])
CREATE OR REPLACE FUNCTION public.record_pentest_finding(p_engagement_id uuid, p_title text, p_severity text, p_category text, p_cvss_score numeric DEFAULT NULL::numeric, p_description text DEFAULT NULL::text, p_reproduction_steps text DEFAULT NULL::text, p_impact text DEFAULT NULL::text, p_recommendation text DEFAULT NULL::text, p_affected_assets text[] DEFAULT '{}'::text[])
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE v_workspace UUID; v_id UUID;
BEGIN
  SELECT workspace_id INTO v_workspace FROM public.pentest_engagements WHERE id = p_engagement_id;
  IF v_workspace IS NULL THEN RAISE EXCEPTION 'engagement not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_workspace) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  INSERT INTO public.pentest_findings(engagement_id, workspace_id, title, severity, category, cvss_score,
    description, reproduction_steps, impact, recommendation, affected_assets, created_by)
  VALUES (p_engagement_id, v_workspace, p_title, p_severity, p_category, p_cvss_score,
    p_description, p_reproduction_steps, p_impact, p_recommendation, p_affected_assets, auth.uid())
  RETURNING id INTO v_id;
  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'pentest.finding_recorded', 'pentest_finding', v_id::text, 'pentest_finding', jsonb_build_object('severity', p_severity, 'category', p_category));
  RETURN v_id;
END$fn$;

-- record_secret_rotation(uuid,text,text)
CREATE OR REPLACE FUNCTION public.record_secret_rotation(p_secret_id uuid, p_reason text, p_notes text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_secret public.managed_secrets%ROWTYPE;
  v_age INTEGER;
  v_event_id UUID;
BEGIN
  SELECT * INTO v_secret FROM public.managed_secrets WHERE id = p_secret_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'secret not found'; END IF;

  IF NOT public.is_workspace_admin(auth.uid(), v_secret.workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;

  v_age := CASE WHEN v_secret.last_rotated_at IS NOT NULL
    THEN EXTRACT(DAY FROM (now() - v_secret.last_rotated_at))::int
    ELSE NULL END;

  INSERT INTO public.secret_rotation_events(secret_id, rotated_by, reason, previous_age_days, notes)
  VALUES (p_secret_id, auth.uid(), p_reason, v_age, p_notes)
  RETURNING id INTO v_event_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'secret.rotated', 'managed_secret', p_secret_id::text, 'managed_secret', jsonb_build_object('reason', p_reason, 'previous_age_days', v_age));

  RETURN v_event_id;
END;$fn$;

-- register_managed_secret(uuid,text,text,text,text,integer,uuid,text,timestamp with time zone)
CREATE OR REPLACE FUNCTION public.register_managed_secret(p_workspace_id uuid, p_name text, p_category text, p_provider text DEFAULT NULL::text, p_environment text DEFAULT 'prod'::text, p_rotation_interval_days integer DEFAULT 90, p_owner_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text, p_last_rotated_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_id UUID;
  v_last TIMESTAMPTZ;
  v_next TIMESTAMPTZ;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;

  v_last := COALESCE(p_last_rotated_at, now());
  v_next := v_last + (p_rotation_interval_days || ' days')::interval;

  INSERT INTO public.managed_secrets(
    workspace_id, name, category, provider, environment,
    rotation_interval_days, last_rotated_at, next_rotation_due,
    owner_id, notes, created_by, status
  ) VALUES (
    p_workspace_id, p_name, p_category, p_provider, p_environment,
    p_rotation_interval_days, v_last, v_next,
    p_owner_id, p_notes, auth.uid(),
    CASE WHEN v_next < now() THEN 'overdue'
         WHEN v_next < now() + interval '7 days' THEN 'pending_rotation'
         ELSE 'active' END
  ) RETURNING id INTO v_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'secret.registered', 'managed_secret', v_id::text, 'managed_secret', jsonb_build_object('name', p_name, 'category', p_category, 'environment', p_environment));

  RETURN v_id;
END;$fn$;

-- register_risk(uuid,text,text,text,integer,integer,text,text,uuid,uuid)
CREATE OR REPLACE FUNCTION public.register_risk(p_workspace_id uuid, p_title text, p_description text, p_category text, p_likelihood integer, p_impact integer, p_treatment text DEFAULT 'mitigate'::text, p_mitigation_plan text DEFAULT NULL::text, p_owner_id uuid DEFAULT NULL::uuid, p_related_finding_id uuid DEFAULT NULL::uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE v_id UUID;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  INSERT INTO public.risk_register(
    workspace_id, title, description, category, likelihood, impact, treatment,
    mitigation_plan, owner_id, related_finding_id, created_by
  ) VALUES (
    p_workspace_id, p_title, p_description, p_category, p_likelihood, p_impact, p_treatment,
    p_mitigation_plan, p_owner_id, p_related_finding_id, auth.uid()
  ) RETURNING id INTO v_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'risk.registered', 'risk', v_id::text, 'risk', jsonb_build_object('title', p_title, 'category', p_category, 'inherent', p_likelihood * p_impact));
  RETURN v_id;
END$fn$;

-- register_vendor(uuid,text,text,text,text,text,text,boolean,timestamp with time zone,timestamp with time zone,timestamp with time zone,uuid,text)
CREATE OR REPLACE FUNCTION public.register_vendor(p_workspace_id uuid, p_name text, p_vendor_type text, p_criticality text DEFAULT 'medium'::text, p_data_classification text DEFAULT 'confidential'::text, p_website text DEFAULT NULL::text, p_contact_email text DEFAULT NULL::text, p_dpa_signed boolean DEFAULT false, p_dpa_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_soc2_valid_until timestamp with time zone DEFAULT NULL::timestamp with time zone, p_iso27001_valid_until timestamp with time zone DEFAULT NULL::timestamp with time zone, p_owner_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_id UUID;
  v_interval INTERVAL;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;

  v_interval := CASE p_criticality
    WHEN 'critical' THEN interval '90 days'
    WHEN 'high' THEN interval '180 days'
    ELSE interval '365 days'
  END;

  INSERT INTO public.vendors(
    workspace_id, name, vendor_type, criticality, data_classification,
    website, contact_email, dpa_signed, dpa_expires_at,
    soc2_valid_until, iso27001_valid_until, owner_id, notes,
    next_review_due, created_by
  ) VALUES (
    p_workspace_id, p_name, p_vendor_type, p_criticality, p_data_classification,
    p_website, p_contact_email, p_dpa_signed, p_dpa_expires_at,
    p_soc2_valid_until, p_iso27001_valid_until, p_owner_id, p_notes,
    now() + v_interval, auth.uid()
  ) RETURNING id INTO v_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'vendor.registered', 'vendor', v_id::text, 'vendor', jsonb_build_object('name', p_name, 'criticality', p_criticality, 'type', p_vendor_type));

  RETURN v_id;
END;$fn$;

-- review_risk(uuid,integer,text)
CREATE OR REPLACE FUNCTION public.review_risk(p_risk_id uuid, p_new_residual_score integer, p_notes text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_workspace UUID; v_prev INTEGER; v_event_id UUID;
BEGIN
  SELECT workspace_id, residual_score INTO v_workspace, v_prev FROM public.risk_register WHERE id = p_risk_id;
  IF v_workspace IS NULL THEN RAISE EXCEPTION 'risk not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_workspace) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  IF p_new_residual_score IS NOT NULL AND (p_new_residual_score < 1 OR p_new_residual_score > 25) THEN
    RAISE EXCEPTION 'residual score must be between 1 and 25';
  END IF;

  INSERT INTO public.risk_review_events(risk_id, reviewed_by, previous_residual_score, new_residual_score, notes)
  VALUES (p_risk_id, auth.uid(), v_prev, p_new_residual_score, p_notes)
  RETURNING id INTO v_event_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'risk.reviewed', 'risk', p_risk_id::text, 'risk', jsonb_build_object('previous', v_prev, 'new', p_new_residual_score));
  RETURN v_event_id;
END$fn$;

-- update_pentest_finding_status(uuid,text,text)
CREATE OR REPLACE FUNCTION public.update_pentest_finding_status(p_finding_id uuid, p_status text, p_verification_notes text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE v_workspace UUID;
BEGIN
  SELECT workspace_id INTO v_workspace FROM public.pentest_findings WHERE id = p_finding_id;
  IF v_workspace IS NULL THEN RAISE EXCEPTION 'finding not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_workspace) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  UPDATE public.pentest_findings
    SET status = p_status,
        verification_notes = COALESCE(p_verification_notes, verification_notes),
        fixed_at = CASE WHEN p_status = 'fixed' THEN now() ELSE fixed_at END,
        updated_at = now()
    WHERE id = p_finding_id;
  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'pentest.finding_status_changed', 'pentest_finding', p_finding_id::text, 'pentest_finding', jsonb_build_object('new_status', p_status));
END$fn$;


-- log_audit_entry: mesma troca, preenchendo resource_type (NOT NULL em audit_log_v2).
CREATE OR REPLACE FUNCTION public.log_audit_entry(
  p_action TEXT,
  p_entity_type TEXT,
  p_entity_id UUID DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::JSONB
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), p_action, p_entity_type, p_entity_id, p_entity_type, p_metadata);
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.log_audit_entry(TEXT, TEXT, UUID, JSONB) TO authenticated;
-- audit_trigger_fn: trigger generico (nenhum trigger ativo usa hoje, mas a funcao segue
-- existente e podia ser religada por engano). Mesma troca de destino + resource_type.
CREATE OR REPLACE FUNCTION public.audit_trigger_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $fn$
DECLARE
  ws_id UUID;
  row_id TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    ws_id := COALESCE((to_jsonb(OLD))->>'workspace_id', NULL)::UUID;
    row_id := (to_jsonb(OLD))->>'id';
  ELSE
    ws_id := COALESCE((to_jsonb(NEW))->>'workspace_id', NULL)::UUID;
    row_id := (to_jsonb(NEW))->>'id';
  END IF;

  INSERT INTO public.audit_log_v2 (
    user_id, action, entity_type, entity_id, resource_type, metadata
  ) VALUES (
    auth.uid(),
    TG_OP || '.' || TG_TABLE_NAME,
    TG_TABLE_NAME,
    row_id,
    TG_TABLE_NAME,
    jsonb_build_object(
      'workspace_id', ws_id,
      'old_value', CASE TG_OP WHEN 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
      'new_value', CASE TG_OP WHEN 'DELETE' THEN NULL ELSE to_jsonb(NEW) END
    )
  );
  RETURN COALESCE(NEW, OLD);
END;
$fn$;

-- insert_audit_log: RPC publica (api_key/anon), assinatura mantida. Antes engolia
-- qualquer erro no EXCEPTION WHEN OTHERS e devolvia NULL, entao a falha da trilha
-- ficava invisivel. Agora grava na trilha particionada e, se a auditoria falhar,
-- avisa no log do Postgres em vez de sumir.
CREATE OR REPLACE FUNCTION public.insert_audit_log(
  p_action text,
  p_entity_type text,
  p_entity_id text DEFAULT NULL::text,
  p_metadata jsonb DEFAULT '{}'::jsonb,
  p_ip_address text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
    v_actor_id UUID := NULLIF(current_setting('request.jwt.claim.sub', TRUE), '')::UUID;
    v_workspace_id UUID := NULLIF(current_setting('request.jwt.claim.workspace_id', TRUE), '')::UUID;
    v_new_id UUID;
BEGIN
    PERFORM public.validate_audit_log_fields(p_action, p_entity_type, p_entity_id, p_ip_address);

    INSERT INTO public.audit_log_v2 (
        user_id, action, entity_type, entity_id, resource_type,
        metadata, ip_address, workspace_id
    ) VALUES (
        COALESCE(v_actor_id, auth.uid()),
        p_action,
        p_entity_type,
        p_entity_id,
        p_entity_type,
        p_metadata,
        p_ip_address,
        v_workspace_id
    ) RETURNING id INTO v_new_id;

    RETURN v_new_id;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'insert_audit_log falhou (action=%): % (%)', p_action, SQLERRM, SQLSTATE;
    RETURN NULL;
END;
$fn$;