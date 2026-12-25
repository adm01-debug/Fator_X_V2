CREATE OR REPLACE FUNCTION public.ia_creditos_processar_inbox(p_limite integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_total int := 0;
  r record;
BEGIN
  IF to_regclass('public.evento_inbox') IS NULL THEN
    RETURN jsonb_build_object('processados', 0, 'motivo', 'evento_inbox_ausente');
  END IF;

  FOR r IN EXECUTE
    'SELECT evento_id, tipo, dados FROM public.evento_inbox '
    'WHERE processado_em IS NULL ORDER BY recebido_em ASC LIMIT $1'
  USING COALESCE(p_limite, 100)
  LOOP
    PERFORM public.ia_creditos_processar_evento(
      jsonb_build_object('evento_id', r.evento_id, 'tipo', r.tipo, 'payload', r.dados)
    );
    EXECUTE 'UPDATE public.evento_inbox SET processado_em = now() WHERE evento_id = $1' USING r.evento_id;
    v_total := v_total + 1;
  END LOOP;

  RETURN jsonb_build_object('processados', v_total);
END;
$function$
