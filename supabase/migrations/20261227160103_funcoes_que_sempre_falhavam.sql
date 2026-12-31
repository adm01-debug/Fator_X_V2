-- Funções que a tela chama e que falhavam sempre, ou gravavam uma linha que ninguém enxergava depois.
-- Corpos partem do que está vivo em produção (27/12/2026); muda só o trecho comentado em cada uma.

-- ── 1. log_audit_entry espera uuid ──────────────────────────────────────────
-- As duas passavam o id como texto: `function log_audit_entry(..., text, ...) does not exist`, e a
-- transação inteira voltava atrás. Aplicar descrição e decidir reclassificação nunca gravaram.
CREATE OR REPLACE FUNCTION public.apply_skill_description(_skill_id uuid, _description text, _confidence numeric, _model text DEFAULT ''::text, _min_confidence numeric DEFAULT 0.75)
 RETURNS skill_registry
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _row public.skill_registry;
  _clean text;
  _limiar numeric;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Apenas administradores podem aplicar descricoes geradas.'
      USING ERRCODE = '42501';
  END IF;

  -- O piso é do servidor: um `_min_confidence` mais permissivo vindo do
  -- cliente é ignorado. O parâmetro só serve para ENDURECER a regra.
  _limiar := greatest(coalesce(_min_confidence, 0.75), 0.75);

  IF _confidence IS NULL OR _confidence < _limiar THEN
    RAISE EXCEPTION 'Confianca % abaixo do minimo % exigido.', coalesce(_confidence, 0), _limiar
      USING ERRCODE = '55000';
  END IF;

  _clean := btrim(coalesce(_description, ''));
  IF length(_clean) < 40 OR length(_clean) > 600 THEN
    RAISE EXCEPTION 'Descricao gerada fora do tamanho aceitavel (40-600 caracteres).'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO _row FROM public.skill_registry WHERE id = _skill_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Skill nao encontrada.' USING ERRCODE = 'P0002';
  END IF;

  IF _row.source_repo IS NULL THEN
    RAISE EXCEPTION 'Enriquecimento automatico so vale para skills importadas.'
      USING ERRCODE = '55000';
  END IF;

  -- Guarda de concorrência e de curadoria: se alguém escreveu a descrição
  -- entre o planejamento e a aplicacao, a geracao perde. Texto humano nunca
  -- e sobrescrito por IA.
  IF length(btrim(_row.description)) > 0 THEN
    RAISE EXCEPTION 'A skill ja possui descricao — nada foi sobrescrito.'
      USING ERRCODE = '40001';
  END IF;

  UPDATE public.skill_registry
     SET description = _clean,
         description_source = 'ia',
         description_confidence = round(_confidence, 3),
         description_model = left(coalesce(_model, ''), 100),
         description_generated_at = now(),
         updated_at = now()
   WHERE id = _skill_id
  RETURNING * INTO _row;

  PERFORM public.log_audit_entry(
    'skill_description_enriched',
    'skill_registry',
    _skill_id,
    jsonb_build_object(
      'slug', _row.slug,
      'confidence', round(_confidence, 3),
      'model', left(coalesce(_model, ''), 100),
      'length', length(_clean)
    )
  );

  RETURN _row;
END;
$function$;

CREATE OR REPLACE FUNCTION public.decide_skill_reclassification(_review_id uuid, _approve boolean, _reason text DEFAULT ''::text)
 RETURNS skill_reclassification_reviews
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid UUID := auth.uid();
  v_review public.skill_reclassification_reviews;
  v_current TEXT;
  v_prev_source TEXT;
  v_prev_conf NUMERIC;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticacao obrigatoria' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_workspace_admin(v_uid) THEN
    RAISE EXCEPTION 'Apenas administradores podem decidir reclassificacoes' USING ERRCODE = '42501';
  END IF;

  -- FOR UPDATE: dois admins clicando ao mesmo tempo serializam aqui em vez de
  -- aplicarem a mesma troca duas vezes.
  SELECT * INTO v_review
  FROM public.skill_reclassification_reviews
  WHERE id = _review_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Revisao nao encontrada' USING ERRCODE = 'P0002';
  END IF;
  IF v_review.status <> 'pendente' THEN
    RAISE EXCEPTION 'Revisao ja decidida (%).', v_review.status USING ERRCODE = '55000';
  END IF;

  -- Trava a skill e captura a procedência anterior ANTES de qualquer escrita.
  -- Também roda no caminho de rejeição: precisamos do estado atual para
  -- decidir se a rejeição pode ou não ser tratada como confirmação humana.
  SELECT department, department_source, department_confidence
    INTO v_current, v_prev_source, v_prev_conf
  FROM public.skill_registry
  WHERE id = v_review.skill_id
  FOR UPDATE;

  IF _approve THEN
    -- Guarda de concorrência: o "antes" registrado precisa continuar valendo,
    -- senão estaríamos sobrescrevendo uma curadoria mais recente às cegas.
    IF v_current IS DISTINCT FROM v_review.department_from THEN
      RAISE EXCEPTION 'Conflito: departamento atual (%) difere do analisado (%).',
        COALESCE(v_current, 'sem departamento'),
        COALESCE(v_review.department_from, 'sem departamento')
        USING ERRCODE = '40001';
    END IF;

    UPDATE public.skill_registry
    SET department = v_review.department_to,
        department_source = 'human',
        department_confidence = 1.0,
        curated_by = v_uid,
        curated_at = now(),
        updated_at = now()
    WHERE id = v_review.skill_id;

  ELSIF v_current IS NOT NULL THEN
    -- Rejeição com departamento vigente = confirmação explícita do rótulo
    -- atual. Sem isto, a skill reentraria na fila para sempre, e o custo do
    -- trabalho de revisão seria pago repetidamente sem nunca convergir.
    -- Não mexemos em `department` de propósito: nada mudou, só a procedência.
    UPDATE public.skill_registry
    SET department_source = 'human',
        department_confidence = 1.0,
        curated_by = v_uid,
        curated_at = now(),
        updated_at = now()
    WHERE id = v_review.skill_id
      AND department IS NOT NULL;
  END IF;

  UPDATE public.skill_reclassification_reviews
  SET status = CASE WHEN _approve THEN 'aprovado' ELSE 'rejeitado' END,
      decision_reason = COALESCE(LEFT(_reason, 1000), ''),
      reviewed_by = v_uid,
      reviewed_at = now()
  WHERE id = _review_id
  RETURNING * INTO v_review;

  PERFORM public.log_audit_entry(
    CASE WHEN _approve THEN 'skill_reclassification.approved'
         ELSE 'skill_reclassification.rejected' END,
    'skill_registry',
    v_review.skill_id,
    jsonb_build_object(
      'review_id', v_review.id,
      'slug', v_review.skill_slug,
      'department_from', v_review.department_from,
      'department_to', v_review.department_to,
      'confidence', v_review.confidence,
      'margin', v_review.margin,
      'source', v_review.source,
      -- Procedência anterior: distingue "classificador errou" de
      -- "classificador acertou mas com confianca baixa".
      'previous_department_source', COALESCE(v_prev_source, 'unknown'),
      'previous_department_confidence', COALESCE(v_prev_conf, 0),
      'registry_touched', (_approve OR v_current IS NOT NULL),
      'rationale', LEFT(v_review.rationale, 500),
      'decision_reason', v_review.decision_reason
    )
  );

  RETURN v_review;
END;
$function$;

-- ── 2. Inventário de componentes (SBOM) ─────────────────────────────────────
-- `version` guarda a versão do pacote ("18.3.1") e estava como número com valor padrão 1. A tabela tem
-- 0 linhas. O componente passa a nascer com o workspace e o autor: sem eles a RLS o escondia.
DO $versao$
BEGIN
  IF (SELECT format_type(atttypid, atttypmod) FROM pg_attribute
       WHERE attrelid = 'public.sbom_components'::regclass AND attname = 'version') <> 'text' THEN
    ALTER TABLE public.sbom_components ALTER COLUMN version DROP DEFAULT;
    ALTER TABLE public.sbom_components ALTER COLUMN version TYPE text USING version::text;
  END IF;
END
$versao$;

CREATE OR REPLACE FUNCTION public.create_sbom_snapshot(p_workspace_id uuid, p_name text, p_format text, p_source text, p_components jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    INSERT INTO public.sbom_components(snapshot_id, workspace_id, user_id, name, version, ecosystem, license, direct, supplier, purl)
    VALUES (
      v_snapshot_id,
      p_workspace_id,
      auth.uid(),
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
END;$function$;

-- ── 3. Avaliação de fornecedor, teste de continuidade e auditoria de ativo ──
-- A linha nascia sem workspace nem autor: a tela dizia "gravado" e a lista vinha vazia.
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
    vendor_id, workspace_id, user_id, assessed_by, security_score, compliance_score, operational_score, findings, recommendations
  ) VALUES (
    p_vendor_id, v_ws, auth.uid(), auth.uid(), p_security_score, p_compliance_score, p_operational_score, p_findings, p_recommendations
  ) RETURNING id INTO v_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'vendor.assessed', 'vendor', p_vendor_id::text, 'vendor', jsonb_build_object('assessment_id', v_id, 'security', p_security_score, 'compliance', p_compliance_score, 'operational', p_operational_score));

  RETURN v_id;
END;$function$;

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
    system_id, workspace_id, user_id, test_type, executed_by, scenario, actual_rto_minutes,
    actual_rpo_minutes, success, gaps, action_items, notes
  ) VALUES (
    p_system_id, v_ws, auth.uid(), p_test_type, auth.uid(), p_scenario, p_actual_rto_minutes,
    p_actual_rpo_minutes, p_success, p_gaps, p_action_items, p_notes
  ) RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.audit_asset(p_asset_id uuid, p_findings text, p_status_after asset_status DEFAULT 'active'::asset_status, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id UUID; v_ws UUID;
BEGIN
  SELECT workspace_id INTO v_ws FROM public.assets WHERE id = p_asset_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'asset not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  INSERT INTO public.asset_audits(asset_id, workspace_id, user_id, audited_by, findings, status_after, notes)
  VALUES (p_asset_id, v_ws, auth.uid(), auth.uid(), p_findings, p_status_after, p_notes)
  RETURNING id INTO v_id;
  RETURN v_id;
END $function$;

-- Linhas que tenham sido gravadas assim: o workspace vem do registro pai, sem ambiguidade.
UPDATE public.vendor_assessments AS f SET workspace_id = p.workspace_id
  FROM public.vendors AS p WHERE f.vendor_id = p.id AND f.workspace_id IS NULL;
UPDATE public.bcp_test_runs AS f SET workspace_id = p.workspace_id
  FROM public.business_systems AS p WHERE f.system_id = p.id AND f.workspace_id IS NULL;
UPDATE public.asset_audits AS f SET workspace_id = p.workspace_id
  FROM public.assets AS p WHERE f.asset_id = p.id AND f.workspace_id IS NULL;

-- ── 4. Relatórios de conformidade ───────────────────────────────────────────
-- Os argumentos de is_workspace_admin estavam trocados: nenhum admin passava. Destravar a função
-- também destravaria `EXECUTE auto_check_query`, que roda como dono do banco um texto que qualquer
-- membro pode gravar em compliance_controls. Por isso a checagem automática só roda para controle de
-- catálogo (sem workspace e sem autor, que só migration cria); o de workspace fica pendente de
-- revisão manual. O framework passa a ser o do workspace, e a evidência nasce com o workspace.
CREATE OR REPLACE FUNCTION public.generate_compliance_report(_workspace_id uuid, _framework_code text, _name text, _period_start date, _period_end date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _report_id UUID;
  _framework_id UUID;
  _control RECORD;
  _passed INTEGER := 0;
  _failed INTEGER := 0;
  _total INTEGER := 0;
  _check_count BIGINT;
  _evidence_status TEXT;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), _workspace_id) THEN
    RAISE EXCEPTION 'Only admins can generate compliance reports';
  END IF;

  SELECT id INTO _framework_id FROM public.compliance_frameworks
   WHERE code = _framework_code
     AND (workspace_id = _workspace_id OR (workspace_id IS NULL AND user_id IS NULL))
   ORDER BY workspace_id NULLS LAST
   LIMIT 1;
  IF _framework_id IS NULL THEN
    RAISE EXCEPTION 'Framework % not found', _framework_code;
  END IF;

  INSERT INTO public.compliance_reports (
    workspace_id, framework_id, name, period_start, period_end, status, generated_by
  ) VALUES (
    _workspace_id, _framework_id, _name, _period_start, _period_end, 'draft', auth.uid()
  ) RETURNING id INTO _report_id;

  FOR _control IN
    SELECT * FROM public.compliance_controls WHERE framework_id = _framework_id
  LOOP
    _total := _total + 1;
    _evidence_status := 'pending';
    _check_count := 0;

    IF _control.evidence_type = 'auto' AND _control.auto_check_query IS NOT NULL
       AND _control.workspace_id IS NULL AND _control.user_id IS NULL THEN
      BEGIN
        EXECUTE _control.auto_check_query INTO _check_count;
        IF _check_count > 0 THEN
          _evidence_status := 'passed';
          _passed := _passed + 1;
        ELSE
          _evidence_status := 'failed';
          _failed := _failed + 1;
        END IF;
      EXCEPTION WHEN OTHERS THEN
        _evidence_status := 'failed';
        _failed := _failed + 1;
      END;
    END IF;

    INSERT INTO public.compliance_evidence (
      report_id, control_id, workspace_id, user_id, status, evidence_data
    ) VALUES (
      _report_id, _control.id, _workspace_id, auth.uid(), _evidence_status,
      jsonb_build_object('check_count', _check_count, 'auto', _control.evidence_type = 'auto')
    );
  END LOOP;

  UPDATE public.compliance_reports SET
    total_controls = _total,
    passed_controls = _passed,
    failed_controls = _failed,
    score = CASE WHEN _total > 0 THEN ROUND((_passed::numeric / _total) * 100, 2) ELSE 0 END
  WHERE id = _report_id;

  RETURN _report_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.publish_compliance_report(_report_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _workspace_id UUID;
BEGIN
  SELECT workspace_id INTO _workspace_id FROM public.compliance_reports WHERE id = _report_id;
  IF NOT public.is_workspace_admin(auth.uid(), _workspace_id) THEN
    RAISE EXCEPTION 'Only admins can publish reports' USING ERRCODE = '42501';
  END IF;

  UPDATE public.compliance_reports
  SET status = 'published', published_at = now()
  WHERE id = _report_id;
END;
$function$;

-- ── 5. Consentimento LGPD ───────────────────────────────────────────────────
-- `purpose` e `legal_basis` são obrigatórios e a tela não os manda. A finalidade é o próprio tipo de
-- consentimento; a base legal é o consentimento (`consent`, a palavra que a edge lgpd-manager usa).
-- Os nomes de saída da função são iguais aos das colunas: sem a diretiva, o ON CONFLICT é ambíguo.
CREATE OR REPLACE FUNCTION public.set_my_consent(p_consent_type text, p_granted boolean, p_workspace uuid DEFAULT NULL::uuid, p_legal_basis text DEFAULT NULL::text, p_purpose text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, consent_type text, granted boolean, granted_at timestamp with time zone, revoked_at timestamp with time zone, version integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_user uuid := auth.uid();
  v_row  public.consent_records;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'autenticacao obrigatoria' USING ERRCODE = '42501';
  END IF;

  IF p_consent_type IS NULL OR btrim(p_consent_type) = '' THEN
    RAISE EXCEPTION 'consent_type obrigatorio' USING ERRCODE = '22023';
  END IF;

  -- Workspace informado precisa ser do usuario; senao grava no escopo pessoal.
  IF p_workspace IS NOT NULL
     AND p_workspace NOT IN (SELECT public.get_user_workspace_ids(v_user)) THEN
    RAISE EXCEPTION 'workspace fora do escopo do usuario' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.consent_records AS c (
    user_id, workspace_id, consent_type, granted,
    legal_basis, purpose, granted_at, revoked_at, version
  )
  VALUES (
    v_user, p_workspace, btrim(p_consent_type), p_granted,
    COALESCE(NULLIF(btrim(p_legal_basis), ''), 'consent'), COALESCE(NULLIF(btrim(p_purpose), ''), btrim(p_consent_type)),
    CASE WHEN p_granted THEN now() ELSE NULL END,
    CASE WHEN p_granted THEN NULL ELSE now() END,
    1
  )
  ON CONFLICT (user_id, consent_type) DO UPDATE
    SET granted     = EXCLUDED.granted,
        legal_basis = COALESCE(NULLIF(btrim(p_legal_basis), ''), c.legal_basis),
        purpose     = COALESCE(NULLIF(btrim(p_purpose), ''), c.purpose),
        workspace_id = COALESCE(EXCLUDED.workspace_id, c.workspace_id),
        granted_at  = CASE WHEN EXCLUDED.granted THEN now() ELSE c.granted_at END,
        revoked_at  = CASE WHEN EXCLUDED.granted THEN NULL ELSE now() END,
        version     = c.version + 1,
        updated_at  = now()
  RETURNING * INTO v_row;

  RETURN QUERY SELECT v_row.id, v_row.consent_type, v_row.granted,
                      v_row.granted_at, v_row.revoked_at, v_row.version;
END;
$function$;

-- ── 6. Resumos dos painéis ──────────────────────────────────────────────────
-- Dois defeitos nos seis: liam colunas que ninguém grava, e respondiam a qualquer logado sobre
-- qualquer workspace. A checagem comparava uma configuração que a API não preenche mais: o resultado
-- era nulo, e `IF NOT (nulo)` não barra ninguém.
--
-- No histórico do repositório as seis devolvem jsonb, e em produção uma linha. A troca de retorno só é
-- possível recriando: vale para banco montado do zero, em produção não apaga nada.
DO $retorno$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS funcao FROM pg_proc AS p
     WHERE p.pronamespace = 'public'::regnamespace AND p.prorettype = 'jsonb'::regtype
       AND p.proname IN ('get_asset_summary', 'get_bcp_summary', 'get_change_summary', 'get_ir_summary',
                         'get_secrets_status_summary', 'get_vendor_summary')
  LOOP
    EXECUTE format('DROP FUNCTION %s', r.funcao);
  END LOOP;
END
$retorno$;

-- Ativos: garantia está em warranty_until (cadastro) e a data da auditoria em asset_audits.
CREATE OR REPLACE FUNCTION public.get_asset_summary(p_workspace_id uuid)
 RETURNS TABLE(total_assets bigint, no_owner bigint, no_audit_90d bigint, warranty_expiring_30d bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (
    p_workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))
    OR coalesce(auth.role(), '') = 'service_role'
  ) THEN
    RAISE EXCEPTION 'Acesso negado: workspace não pertence ao usuário' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    COUNT(*)::bigint,
    COUNT(*) FILTER (WHERE owner_id IS NULL)::bigint,
    COUNT(*) FILTER (WHERE NOT EXISTS (
      SELECT 1 FROM public.asset_audits AS aa
      WHERE aa.asset_id = a.id AND aa.audited_at >= now() - interval '90 days')
      AND (last_audit_date IS NULL OR last_audit_date < CURRENT_DATE - 90))::bigint,
    COUNT(*) FILTER (WHERE coalesce(warranty_until, warranty_expires_at) BETWEEN CURRENT_DATE AND CURRENT_DATE + 30)::bigint
  FROM public.assets AS a
  WHERE workspace_id = p_workspace_id AND status = 'active';
END;
$function$;

-- Continuidade: o cadastro grava criticality `tier_1` e next_test_due; o RTO estourado é o último teste
-- com tempo real maior que o prometido; sistema aposentado não conta.
CREATE OR REPLACE FUNCTION public.get_bcp_summary(p_workspace_id uuid)
 RETURNS TABLE(total_active bigint, tier1 bigint, tests_overdue bigint, breaches_rto bigint, degraded bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (
    p_workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))
    OR coalesce(auth.role(), '') = 'service_role'
  ) THEN
    RAISE EXCEPTION 'Acesso negado: workspace não pertence ao usuário' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    COUNT(*) FILTER (WHERE coalesce(status, 'active') <> 'retired')::bigint,
    COUNT(*) FILTER (WHERE tier = 1 OR criticality IN ('tier_1', 'tier1'))::bigint,
    COUNT(*) FILTER (WHERE coalesce(next_test_due, next_test_date::timestamptz) < now())::bigint,
    COUNT(*) FILTER (WHERE last_test_result = 'rto_breached' OR (
      SELECT t.actual_rto_minutes FROM public.bcp_test_runs AS t
      WHERE t.system_id = s.id ORDER BY t.executed_at DESC LIMIT 1) > s.rto_minutes)::bigint,
    COUNT(*) FILTER (WHERE status IN ('degraded','down'))::bigint
  FROM public.business_systems AS s
  WHERE workspace_id = p_workspace_id;
END;
$function$;

-- Mudanças: agenda em scheduled_for; fim em completed_at, com o resultado no próprio status.
CREATE OR REPLACE FUNCTION public.get_change_summary(p_workspace_id uuid)
 RETURNS TABLE(pending_approval bigint, scheduled_7d bigint, active_freezes bigint, success_rate_30d numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_total_30d BIGINT;
  v_success_30d BIGINT;
BEGIN
  IF NOT (
    p_workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))
    OR coalesce(auth.role(), '') = 'service_role'
  ) THEN
    RAISE EXCEPTION 'Acesso negado: workspace não pertence ao usuário' USING ERRCODE = '42501';
  END IF;
  SELECT COUNT(*), COUNT(*) FILTER (WHERE status = 'completed')
    INTO v_total_30d, v_success_30d
  FROM public.change_requests
  WHERE workspace_id = p_workspace_id
    AND status IN ('completed', 'failed', 'rolled_back')
    AND coalesce(completed_at, closed_at) >= NOW() - INTERVAL '30 days';
  RETURN QUERY
  SELECT
    (SELECT COUNT(*) FROM public.change_requests
       WHERE workspace_id = p_workspace_id AND status = 'pending_approval')::bigint,
    (SELECT COUNT(*) FROM public.change_requests
       WHERE workspace_id = p_workspace_id
         AND status NOT IN ('draft', 'rejected', 'completed', 'failed', 'rolled_back')
         AND coalesce(scheduled_for, scheduled_at) >= NOW()
         AND coalesce(scheduled_for, scheduled_at) < NOW() + INTERVAL '7 days')::bigint,
    (SELECT COUNT(*) FROM public.freeze_windows
       WHERE workspace_id = p_workspace_id
         AND status = 'active'
         AND NOW() BETWEEN starts_at AND ends_at)::bigint,
    CASE WHEN v_total_30d > 0
         THEN ROUND((v_success_30d::numeric / v_total_30d) * 100, 2)
         ELSE 0 END;
END;
$function$;

-- Resposta a incidente, segredos e fornecedores: o mesmo caso. next_review_due, executed_at,
-- mttr_actual_minutes, gaps e `pending_rotation` são o que o cadastro e as rotinas gravam.
CREATE OR REPLACE FUNCTION public.get_ir_summary(p_workspace_id uuid)
 RETURNS TABLE(active_playbooks bigint, reviews_overdue bigint, mttr_avg_minutes numeric, open_gaps bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (
    p_workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))
    OR coalesce(auth.role(), '') = 'service_role'
  ) THEN
    RAISE EXCEPTION 'Acesso negado: workspace não pertence ao usuário' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    (SELECT COUNT(*) FROM public.ir_playbooks
       WHERE workspace_id = p_workspace_id AND status = 'active')::bigint,
    (SELECT COUNT(*) FROM public.ir_playbooks
       WHERE workspace_id = p_workspace_id
         AND coalesce(next_review_due, next_review_at) < NOW())::bigint,
    (SELECT COALESCE(AVG(coalesce(mttr_actual_minutes, mttr_minutes)), 0)::numeric
       FROM public.ir_tabletop_exercises
       WHERE workspace_id = p_workspace_id
         AND outcome <> 'scheduled'
         AND coalesce(executed_at, conducted_at) >= NOW() - INTERVAL '90 days'),
    (SELECT COALESCE(SUM(greatest(cardinality(gaps), coalesce(gaps_identified, 0))), 0)::bigint
       FROM public.ir_tabletop_exercises
       WHERE workspace_id = p_workspace_id
         AND outcome <> 'scheduled'
         AND coalesce(executed_at, conducted_at) >= NOW() - INTERVAL '180 days');
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_secrets_status_summary(p_workspace_id uuid)
 RETURNS TABLE(total bigint, active bigint, pending_rotation bigint, overdue bigint, retired bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (
    p_workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))
    OR coalesce(auth.role(), '') = 'service_role'
  ) THEN
    RAISE EXCEPTION 'Acesso negado: workspace não pertence ao usuário' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    COUNT(*)::bigint AS total,
    COUNT(*) FILTER (WHERE status = 'active')::bigint AS active,
    COUNT(*) FILTER (WHERE status IN ('pending', 'pending_rotation'))::bigint AS pending_rotation,
    COUNT(*) FILTER (WHERE status = 'overdue'
      OR (status <> 'retired' AND next_rotation_due < NOW()))::bigint AS overdue,
    COUNT(*) FILTER (WHERE status = 'retired')::bigint AS retired
  FROM public.managed_secrets
  WHERE workspace_id = p_workspace_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_vendor_summary(p_workspace_id uuid)
 RETURNS TABLE(total bigint, active bigint, critical bigint, dpa_expiring bigint, reviews_overdue bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (
    p_workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))
    OR coalesce(auth.role(), '') = 'service_role'
  ) THEN
    RAISE EXCEPTION 'Acesso negado: workspace não pertence ao usuário' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    COUNT(*)::bigint,
    COUNT(*) FILTER (WHERE status = 'active')::bigint,
    COUNT(*) FILTER (WHERE criticality = 'critical')::bigint,
    COUNT(*) FILTER (WHERE dpa_expires_at IS NOT NULL AND dpa_expires_at < NOW() + INTERVAL '60 days')::bigint,
    COUNT(*) FILTER (WHERE status = 'active' AND coalesce(next_review_due, next_review_at) < NOW())::bigint
  FROM public.vendors
  WHERE workspace_id = p_workspace_id;
END;
$function$;

DO $acesso$
DECLARE
  v_funcao text;
BEGIN
  FOREACH v_funcao IN ARRAY ARRAY['get_asset_summary', 'get_bcp_summary', 'get_change_summary', 'get_ir_summary',
    'get_secrets_status_summary', 'get_vendor_summary'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%I(uuid) FROM PUBLIC, anon', v_funcao);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(uuid) TO authenticated, service_role', v_funcao);
  END LOOP;
END
$acesso$;

-- ── 7. create_api_key_bcrypt ────────────────────────────────────────────────
-- Falhava sempre: gen_random_bytes fora do search_path, `pgcrypto.crypt` (o schema não existe) e a coluna
-- key_method (não existe). Também comparava o papel por uma configuração que o PostgREST atual não
-- preenche. Grava SHA-256 em hexadecimal, o formato que as edges procuram (_shared/auth.ts,
-- validateApiKey): a chave tem 256 bits aleatórios, e bcrypt não pode ser procurado por igualdade.
CREATE OR REPLACE FUNCTION public.create_api_key_bcrypt(p_workspace_id uuid, p_name text, p_scopes text[] DEFAULT ARRAY['read'::text, 'execute'::text], p_agent_id uuid DEFAULT NULL::uuid, p_created_by uuid DEFAULT NULL::uuid)
 RETURNS TABLE(key_id uuid, raw_key text, key_hash text, key_prefix text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_raw_key text := 'nxs_' || encode(extensions.gen_random_bytes(32), 'hex');
  v_hash text := encode(sha256(convert_to(v_raw_key, 'UTF8')), 'hex');
  v_prefix text := left(v_raw_key, 12);
  v_key_id uuid;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    IF auth.uid() IS NULL OR NOT public.is_workspace_admin(auth.uid(), p_workspace_id) THEN
      RAISE EXCEPTION 'apenas admin do workspace pode emitir chave de API' USING ERRCODE = '42501';
    END IF;
    p_created_by := auth.uid();
  END IF;
  IF p_agent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.agents AS a WHERE a.id = p_agent_id AND a.workspace_id = p_workspace_id
  ) THEN
    RAISE EXCEPTION 'o agente não é deste workspace' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.api_keys (workspace_id, user_id, name, key_hash, key_prefix, scopes, agent_id, is_active, created_by)
  VALUES (p_workspace_id, p_created_by, p_name, v_hash, v_prefix, p_scopes, p_agent_id, true, p_created_by)
  RETURNING id INTO v_key_id;

  RETURN QUERY SELECT v_key_id, v_raw_key, v_hash, v_prefix;
END;
$function$;
REVOKE ALL ON FUNCTION public.create_api_key_bcrypt(uuid, text, text[], uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_api_key_bcrypt(uuid, text, text[], uuid, uuid) TO authenticated, service_role;

-- O par de bcrypt chamava funções que não existem e a conferência respondia sempre "não". Nenhuma tela o
-- chama: só o servidor executa.
CREATE OR REPLACE FUNCTION public.hash_api_key_bcrypt(p_raw_key text)
 RETURNS text
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT extensions.crypt(encode(sha256(convert_to(p_raw_key, 'UTF8')), 'hex'), extensions.gen_salt('bf', 12));
$function$;

CREATE OR REPLACE FUNCTION public.verify_api_key_bcrypt(p_raw_key text, p_stored_hash text)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT p_raw_key IS NOT NULL
     AND coalesce(p_stored_hash ~ '^\$2[abxy]\$[0-9]{2}\$.{53}$', false)
     AND extensions.crypt(encode(sha256(convert_to(p_raw_key, 'UTF8')), 'hex'), p_stored_hash) = p_stored_hash;
$function$;
REVOKE ALL ON FUNCTION public.hash_api_key_bcrypt(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_api_key_bcrypt(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hash_api_key_bcrypt(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_api_key_bcrypt(text, text) TO service_role;
