-- As RPCs de TPRM e de continuidade gravavam a linha sem workspace_id.
--
-- Medido em producao: vendor_assessments e bcp_test_runs ganharam workspace_id e
-- user_id (ambos NULLABLE, sem DEFAULT) e a policy de SELECT passou a ser
--   workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))
--     OR user_id = auth.uid()
-- Como as RPCs inserem as colunas NULL, a linha nasce invisivel para a propria sessao
-- que a criou: a RPC devolve o UUID com sucesso e a lista volta vazia. Medido:
-- vendor_assessments = 0 linhas, bcp_test_runs = 0 linhas.
--
-- O repositorio nem declara as colunas (vendor_assessments nasce em 20260418140149:37-52
-- e bcp_test_runs em 20260418142049:52-66, sem workspace_id/user_id), e as policies do
-- repo leem por join (vendor_id / system_id). Ou seja: repo e producao divergem. Este
-- arquivo alinha os dois pelo lado que producao ja usa, que e o modelo de toda tabela
-- multi-tenant do sistema.
--
-- Efeito no negocio: admin avalia fornecedor / registra tabletop de failover, e o
-- historico finalmente aparece na tela.
--
-- Nada de regra de negocio muda: os guards de admin continuam identicos, so as colunas
-- que faltavam passam a ser preenchidas com os valores que a funcao JA tinha em maos
-- (v_ws / v_workspace) e auth.uid().

-- Volta: docs/db/voltas/20261229080000_avaliacoes_gravam_workspace_id.sql
BEGIN;

ALTER TABLE IF EXISTS public.vendor_assessments
  ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE IF EXISTS public.vendor_assessments
  ADD COLUMN IF NOT EXISTS user_id UUID;

ALTER TABLE IF EXISTS public.bcp_test_runs
  ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE IF EXISTS public.bcp_test_runs
  ADD COLUMN IF NOT EXISTS user_id UUID;

COMMENT ON COLUMN public.vendor_assessments.workspace_id IS
  'Preenchida por assess_vendor a partir de vendors.workspace_id. NULL em linhas anteriores a 20261229 e visiveis so pelo admin.';
COMMENT ON COLUMN public.bcp_test_runs.workspace_id IS
  'Preenchida por record_bcp_test a partir de business_systems.workspace_id.';

-- assess_vendor: mesma logica, agora gravando a coluna que decide visibilidade.
CREATE OR REPLACE FUNCTION public.assess_vendor(
  p_vendor_id uuid,
  p_security_score integer,
  p_compliance_score integer,
  p_operational_score integer,
  p_findings text[] DEFAULT '{}'::text[],
  p_recommendations text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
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
    vendor_id, assessed_by, security_score, compliance_score, operational_score,
    findings, recommendations, workspace_id, user_id
  ) VALUES (
    p_vendor_id, auth.uid(), p_security_score, p_compliance_score, p_operational_score,
    p_findings, p_recommendations, v_ws, auth.uid()
  ) RETURNING id INTO v_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'vendor.assessed', 'vendor', p_vendor_id::text, 'vendor',
          jsonb_build_object('assessment_id', v_id, 'security', p_security_score,
                             'compliance', p_compliance_score, 'operational', p_operational_score));

  RETURN v_id;
END;$fn$;

-- record_bcp_test: mesma logica, agora gravando a coluna que decide visibilidade.
CREATE OR REPLACE FUNCTION public.record_bcp_test(
  p_system_id uuid,
  p_test_type public.bcp_test_type,
  p_scenario text,
  p_actual_rto_minutes integer DEFAULT NULL::integer,
  p_actual_rpo_minutes integer DEFAULT NULL::integer,
  p_success boolean DEFAULT true,
  p_gaps text[] DEFAULT '{}'::text[],
  p_action_items text DEFAULT NULL::text,
  p_notes text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_id UUID;
  v_ws UUID;
BEGIN
  SELECT workspace_id INTO v_ws FROM public.business_systems WHERE id = p_system_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'system not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;

  INSERT INTO public.bcp_test_runs (
    system_id, test_type, executed_by, scenario, actual_rto_minutes,
    actual_rpo_minutes, success, gaps, action_items, notes, workspace_id, user_id
  ) VALUES (
    p_system_id, p_test_type, auth.uid(), p_scenario, p_actual_rto_minutes,
    p_actual_rpo_minutes, p_success, p_gaps, p_action_items, p_notes, v_ws, auth.uid()
  ) RETURNING id INTO v_id;

  RETURN v_id;
END;$fn$;

-- Backfill das linhas antigas: deriva o workspace do pai, que e a mesma regra do join
-- usado pelas policies do repositorio.
UPDATE public.vendor_assessments a
   SET workspace_id = v.workspace_id
  FROM public.vendors v
 WHERE v.id = a.vendor_id
   AND a.workspace_id IS NULL;

UPDATE public.bcp_test_runs r
   SET workspace_id = s.workspace_id
  FROM public.business_systems s
 WHERE s.id = r.system_id
   AND r.workspace_id IS NULL;

UPDATE public.vendor_assessments SET user_id = assessed_by WHERE user_id IS NULL;
UPDATE public.bcp_test_runs     SET user_id = executed_by WHERE user_id IS NULL;

COMMIT;
