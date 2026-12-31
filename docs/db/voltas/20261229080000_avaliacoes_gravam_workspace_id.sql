-- VOLTA da 20261229080000_avaliacoes_gravam_workspace_id.sql. Nao e migration: rodar a mao, com o dono.
-- Medido em producao (qdlnzopxrlsoljcrcmzv) em 30/12/2026, so leitura.
--
-- Este arquivo devolve exatamente isto:
--   - vendor_assessments.workspace_id e bcp_test_runs.workspace_id ja existem em
--     producao (uuid); nenhuma coluna sai.
--   - os COMMENT novos das duas colunas saem (volta ao anterior).
--   - public.assess_vendor(...) e public.record_bcp_test(...) voltam ao corpo de hoje.

--
-- Pode rodar duas vezes (IF EXISTS / CREATE OR REPLACE). Nao apaga dado.
BEGIN;
COMMENT ON COLUMN public.vendor_assessments.workspace_id IS NULL;
COMMENT ON COLUMN public.bcp_test_runs.workspace_id IS NULL;;

-- ---------- assess_vendor ----------
CREATE OR REPLACE FUNCTION public.assess_vendor(p_vendor_id uuid, p_security_score integer, p_compliance_score integer, p_operational_score integer, p_findings text[] DEFAULT '{}'::text[], p_recommendations text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
END;$function$;

-- ---------- record_bcp_test ----------
CREATE OR REPLACE FUNCTION public.record_bcp_test(p_system_id uuid, p_test_type bcp_test_type, p_scenario text, p_actual_rto_minutes integer DEFAULT NULL::integer, p_actual_rpo_minutes integer DEFAULT NULL::integer, p_success boolean DEFAULT true, p_gaps text[] DEFAULT '{}'::text[], p_action_items text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id UUID; v_ws UUID;
BEGIN
  SELECT workspace_id INTO v_ws FROM public.business_systems WHERE id = p_system_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'system not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  INSERT INTO public.bcp_test_runs (
    system_id, test_type, executed_by, scenario, actual_rto_minutes,
    actual_rpo_minutes, success, gaps, action_items, notes
  ) VALUES (
    p_system_id, p_test_type, auth.uid(), p_scenario, p_actual_rto_minutes,
    p_actual_rpo_minutes, p_success, p_gaps, p_action_items, p_notes
  ) RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

COMMIT;
