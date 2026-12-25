CREATE OR REPLACE FUNCTION public.eventos_reenfileirar(p_evento_id uuid, p_destino text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_n int;
BEGIN
  UPDATE public.evento_entrega e
     SET status = 'pendente',
         tentativas = 0,
         proxima_em = now(),
         em_voo_ate = NULL,
         ultimo_erro = NULL,
         atualizado_em = now()
   WHERE e.evento_id = p_evento_id
     AND (p_destino IS NULL OR e.destino = p_destino)
     AND e.status <> 'entregue';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$function$
