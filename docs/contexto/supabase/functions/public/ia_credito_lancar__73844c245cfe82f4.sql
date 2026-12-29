CREATE OR REPLACE FUNCTION public.ia_credito_lancar(p_dp_colaborador_id text, p_tipo text, p_tokens bigint, p_referencia text DEFAULT NULL::text, p_sistema_origem text DEFAULT NULL::text, p_funcao text DEFAULT NULL::text, p_agente_id uuid DEFAULT NULL::uuid, p_modelo text DEFAULT NULL::text, p_custo_usd numeric DEFAULT NULL::numeric, p_competencia date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT public.ia_credito_lancar_com_autor(p_dp_colaborador_id, p_tipo, p_tokens, p_referencia, p_sistema_origem,
    p_funcao, p_agente_id, p_modelo, p_custo_usd, p_competencia, NULL, NULL);
$function$
