CREATE OR REPLACE FUNCTION public.eventos_finalizar(p_evento_id uuid, p_destino text, p_ok boolean, p_erro text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_tent int;
  v_max  int;
  v_status text;
BEGIN
  UPDATE public.evento_entrega e
     SET em_voo_ate = NULL,
         ultimo_erro = CASE WHEN p_ok THEN NULL ELSE left(coalesce(p_erro, 'falha_sem_detalhe'), 500) END,
         status = CASE
                    WHEN p_ok THEN 'entregue'
                    WHEN e.tentativas >= e.max_tentativas THEN 'morto'
                    ELSE 'falha'
                  END,
         -- 30s * 2^tentativas, teto de 1h: falha passageira resolve, queda longa nao martela
         proxima_em = CASE
                        WHEN p_ok THEN e.proxima_em
                        ELSE now() + least(
                          make_interval(secs => 30 * power(2, least(e.tentativas, 11))::int),
                          interval '1 hour')
                      END,
         atualizado_em = now()
   WHERE e.evento_id = p_evento_id AND e.destino = p_destino
  RETURNING e.status, e.tentativas, e.max_tentativas INTO v_status, v_tent, v_max;

  RETURN v_status;
END;
$function$
