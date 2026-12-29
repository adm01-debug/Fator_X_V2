CREATE OR REPLACE FUNCTION public.ia_parametros_ligar(p_ligar boolean, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_em timestamptz;
BEGIN
  IF NOT public.ia_credito_tem_papel('gestor_ti') THEN
    RAISE EXCEPTION 'ia_parametros_ligar: exige gestor de TI da carteira de IA' USING ERRCODE = '42501';
  END IF;
  IF p_ligar IS NULL OR COALESCE(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'ia_parametros_ligar: informe ligar/desligar e o motivo';
  END IF;
  v_em := CASE WHEN p_ligar THEN clock_timestamp() ELSE NULL END;
  UPDATE public.ia_parametro_estado
     SET para_ligar_em = v_em, ligado_por = CASE WHEN p_ligar THEN auth.uid() ELSE NULL END,
         motivo = btrim(p_motivo)
   WHERE id;
  RETURN jsonb_build_object('ligado', p_ligar, 'para_ligar_em', v_em);
END;
$function$
