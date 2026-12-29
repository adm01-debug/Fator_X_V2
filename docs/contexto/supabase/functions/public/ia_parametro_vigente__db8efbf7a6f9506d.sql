CREATE OR REPLACE FUNCTION public.ia_parametro_vigente(p_chave text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_ligado boolean;
  v_valor  jsonb;
BEGIN
  SELECT para_ligar_em IS NOT NULL INTO v_ligado FROM public.ia_parametro_estado WHERE id;
  IF NOT COALESCE(v_ligado, false) THEN RETURN NULL; END IF;
  SELECT valor INTO v_valor
    FROM public.ia_parametro
   WHERE chave = p_chave AND origem <> 'resposta_do_plano'
   ORDER BY criado_em DESC, id DESC
   LIMIT 1;
  RETURN v_valor;
END;
$function$
