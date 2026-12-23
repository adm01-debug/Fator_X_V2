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
    _skill_id::text,
    jsonb_build_object(
      'slug', _row.slug,
      'confidence', round(_confidence, 3),
      'model', left(coalesce(_model, ''), 100),
      'length', length(_clean)
    )
  );

  RETURN _row;
END;
$function$
