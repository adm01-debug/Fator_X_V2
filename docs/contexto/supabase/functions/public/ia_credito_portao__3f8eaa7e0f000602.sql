CREATE OR REPLACE FUNCTION public.ia_credito_portao(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NOT public.ia_credito_autorizado(p_user_id) THEN
    RAISE EXCEPTION 'ia_credito_portao: sem permissao para a carteira de outro colaborador'
      USING ERRCODE = '42501';
  END IF;
  RETURN public.ia_creditos_autorizar('fator_x', 'llm-gateway', p_user_id);
END;
$function$
