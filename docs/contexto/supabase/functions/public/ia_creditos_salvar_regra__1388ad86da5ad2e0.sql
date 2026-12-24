CREATE OR REPLACE FUNCTION public.ia_creditos_salvar_regra(p_regra jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid()) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: exige administrador' USING ERRCODE = '42501';
  END IF;

  IF p_regra->>'motivo' IS NULL OR btrim(p_regra->>'motivo') = '' THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: informe o motivo da mudanca (historico append-only)';
  END IF;

  INSERT INTO public.ia_credito_regra (
    carteira_ativa, cota_mensal_padrao_tokens, cota_por_cargo, excecoes,
    venda_x_reais, venda_closer_tokens, venda_sdr_tokens,
    provedor, modelo, teto_acumulo_tokens, criado_por, motivo
  ) VALUES (
    COALESCE((p_regra->>'carteira_ativa')::boolean, false),
    COALESCE((p_regra->>'cota_mensal_padrao_tokens')::bigint, 0),
    COALESCE(p_regra->'cota_por_cargo', '{}'::jsonb),
    COALESCE(p_regra->'excecoes', '{}'::jsonb),
    COALESCE((p_regra->>'venda_x_reais')::numeric, 0),
    COALESCE((p_regra->>'venda_closer_tokens')::bigint, 0),
    COALESCE((p_regra->>'venda_sdr_tokens')::bigint, 0),
    p_regra->>'provedor', p_regra->>'modelo',
    NULLIF(p_regra->>'teto_acumulo_tokens','')::bigint,
    auth.uid(), btrim(p_regra->>'motivo')
  ) RETURNING id INTO v_id;

  RETURN jsonb_build_object('regra_id', v_id);
END;
$function$
