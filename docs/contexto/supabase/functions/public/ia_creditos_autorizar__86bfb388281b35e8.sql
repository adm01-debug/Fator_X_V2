CREATE OR REPLACE FUNCTION public.ia_creditos_autorizar(p_sistema text, p_funcao text, p_user_id uuid DEFAULT NULL::uuid, p_dp_colaborador_id text DEFAULT NULL::text, p_email text DEFAULT NULL::text, p_rotina boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_regra    public.ia_credito_regra;
  v_carteira text;
  v_saldo    bigint := 0;
  v_ok       boolean;
  v_motivo   text;
BEGIN
  IF COALESCE(btrim(p_sistema), '') = '' OR COALESCE(btrim(p_funcao), '') = '' THEN
    RAISE EXCEPTION 'ia_creditos_autorizar: informe sistema e função';
  END IF;

  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL OR NOT v_regra.carteira_ativa THEN
    RETURN jsonb_build_object('aplicavel', false, 'autorizado', true, 'motivo', 'carteira_desligada',
      'provedor', v_regra.provedor, 'modelo', v_regra.modelo);
  END IF;

  IF p_rotina THEN
    v_carteira := public.ia_credito_carteira_de_rotina(p_sistema, p_funcao);
  ELSE
    v_carteira := public.ia_credito_carteira_de(p_user_id, p_dp_colaborador_id, p_email);
  END IF;

  IF v_carteira IS NOT NULL THEN
    SELECT COALESCE(saldo_tokens, 0) INTO v_saldo FROM public.ia_credito_saldo WHERE dp_colaborador_id = v_carteira;
    v_saldo := COALESCE(v_saldo, 0);
  END IF;

  v_ok := NOT v_regra.bloqueia OR (v_carteira IS NOT NULL AND v_saldo > 0);
  v_motivo := CASE
    WHEN v_carteira IS NULL THEN 'sem_vinculo_dp'
    WHEN NOT v_regra.bloqueia THEN 'medindo'
    WHEN v_saldo > 0 THEN 'com_saldo'
    ELSE 'sem_credito'
  END;

  IF p_rotina AND NOT v_ok THEN
    PERFORM public.ia_credito_avisar_gestor(
      'Rotina de IA parada por falta de crédito',
      format('%s, função %s: sem saldo. Defina uma cota para ela voltar.', p_sistema, p_funcao),
      v_carteira || ':' || to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD'));
  END IF;

  RETURN jsonb_build_object(
    'aplicavel', v_regra.bloqueia,
    'autorizado', v_ok,
    'motivo', v_motivo,
    'dp_colaborador_id', v_carteira,
    'saldo_tokens', v_saldo,
    'renovacao_em', (date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date) + interval '1 month')::date,
    'provedor', v_regra.provedor,
    'modelo', v_regra.modelo
  );
END;
$function$
