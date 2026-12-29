CREATE OR REPLACE FUNCTION public.ia_credito_carteira_de_rotina(p_sistema text, p_funcao text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_id text := 'rotina:' || lower(btrim(p_sistema)) || ':' || lower(btrim(p_funcao));
BEGIN
  INSERT INTO public.ia_credito_colaborador (dp_colaborador_id, tipo, ativo, identificado_por)
  VALUES (v_id, 'rotina', true, 'rotina')
  ON CONFLICT (dp_colaborador_id) DO NOTHING;
  RETURN v_id;
END;
$function$
