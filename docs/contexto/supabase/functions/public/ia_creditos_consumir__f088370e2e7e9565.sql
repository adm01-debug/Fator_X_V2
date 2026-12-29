CREATE OR REPLACE FUNCTION public.ia_creditos_consumir(p_user_id uuid, p_tokens bigint, p_referencia text, p_sistema_origem text DEFAULT NULL::text, p_funcao text DEFAULT NULL::text, p_agente_id uuid DEFAULT NULL::uuid, p_modelo text DEFAULT NULL::text, p_custo_usd numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RETURN jsonb_build_object('registrado', false, 'aplicavel', false, 'motivo', 'so_servidor');
  END IF;
  RETURN public.ia_creditos_registrar(
    COALESCE(p_sistema_origem, 'fator_x'), COALESCE(p_funcao, 'external'), p_referencia, p_tokens,
    p_user_id, NULL, NULL, p_user_id IS NULL, p_modelo, p_agente_id, p_custo_usd);
END;
$function$
