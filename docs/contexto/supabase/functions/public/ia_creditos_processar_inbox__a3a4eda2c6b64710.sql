CREATE OR REPLACE FUNCTION public.ia_creditos_processar_inbox(p_limite integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_total  int := 0;
  v_falhas int := 0;
  r record;
BEGIN
  FOR r IN
    SELECT evento_id, tipo, ids, dados, ocorrido_em FROM public.evento_inbox
     WHERE processado_em IS NULL
       AND (tipo LIKE 'colaborador.%' OR tipo IN ('pedido.formalizado', 'pedido.cancelado'))
     ORDER BY COALESCE(ocorrido_em, recebido_em), recebido_em
     LIMIT COALESCE(p_limite, 100)
     FOR UPDATE SKIP LOCKED
  LOOP
    BEGIN
      PERFORM public.ia_creditos_processar_evento(
        jsonb_build_object('evento_id', r.evento_id, 'tipo', r.tipo, 'ids', r.ids, 'dados', r.dados, 'ocorrido_em', r.ocorrido_em));
      UPDATE public.evento_inbox SET processado_em = now() WHERE evento_id = r.evento_id;
      v_total := v_total + 1;
    EXCEPTION WHEN OTHERS THEN
      v_falhas := v_falhas + 1;
      RAISE WARNING 'ia_creditos_processar_inbox: evento % (%): %', r.evento_id, r.tipo, SQLERRM;
    END;
  END LOOP;
  RETURN jsonb_build_object('processados', v_total, 'falhas', v_falhas);
END;
$function$
