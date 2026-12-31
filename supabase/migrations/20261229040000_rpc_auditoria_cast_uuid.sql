-- RPCs de skills perdiam a escrita por causa do cast do id em log_audit_entry.
--
-- `public.log_audit_entry` tem UMA assinatura: (TEXT, TEXT, UUID, JSONB). Nao existe
-- cast implicito de text para uuid no Postgres (pg_cast nao tem NENHUMA entrada com
-- casttarget='uuid'), entao passar o id como `::TEXT` no 3o argumento falha na
-- resolucao de funcao com 42883 -- no planejamento, antes de executar.
--
-- Nas duas RPCs abaixo o PERFORM vem DEPOIS dos UPDATE, dentro da mesma funcao: a
-- excecao desfaz a transacao inteira e a escrita se perde silenciosamente.
--   * apply_skill_description      -> nenhuma das 72 skills recebia descricao pela fila
--                                     de enriquecimento (unico caminho de escrita dela).
--   * decide_skill_reclassification-> o curador aprovava/rejeitava e nada era gravado.
--
-- Achado em docs/auditoria-front-2026-12/07-MIGRATIONS.md. Os corpos abaixo sao os
-- vigentes em 20261126230000_recuperar_funcoes_e_triggers.sql; a unica mudanca e o
-- cast do 3o argumento de TEXT para UUID.

-- Volta: docs/db/voltas/20261229040000_rpc_auditoria_cast_uuid.sql
CREATE OR REPLACE FUNCTION public.apply_skill_description(
  _skill_id uuid,
  _description text,
  _confidence numeric,
  _model text DEFAULT '',
  _min_confidence numeric DEFAULT 0.75
)
RETURNS public.skill_registry
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
    _skill_id,  -- UUID: o cast para TEXT quebrava a resolucao (42883)
    jsonb_build_object(
      'slug', _row.slug,
      'confidence', round(_confidence, 3),
      'model', left(coalesce(_model, ''), 100),
      'length', length(_clean)
    )
  );

  RETURN _row;
END;
$$;

CREATE OR REPLACE FUNCTION public.decide_skill_reclassification(
  _review_id UUID,
  _approve BOOLEAN,
  _reason TEXT DEFAULT ''
)
RETURNS public.skill_reclassification_reviews
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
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
    v_review.skill_id,  -- UUID: o cast para TEXT quebrava a resolucao (42883)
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
$$;
