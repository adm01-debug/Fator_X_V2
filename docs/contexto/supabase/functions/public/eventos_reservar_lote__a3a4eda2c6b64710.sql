CREATE OR REPLACE FUNCTION public.eventos_reservar_lote(p_limite integer DEFAULT 25)
 RETURNS TABLE(evento_id uuid, destino text, tentativas integer, url text, segredo_env text, envelope jsonb)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  WITH prontas AS (
    SELECT e.evento_id, e.destino
      FROM public.evento_entrega e
     WHERE e.status IN ('pendente', 'falha')
       AND e.proxima_em <= now()
       AND (e.em_voo_ate IS NULL OR e.em_voo_ate <= now())
     ORDER BY e.proxima_em
     LIMIT greatest(coalesce(p_limite, 25), 1)
     FOR UPDATE SKIP LOCKED
  ), presas AS (
    UPDATE public.evento_entrega e
       SET em_voo_ate = now() + interval '2 minutes',
           tentativas = e.tentativas + 1,
           atualizado_em = now()
      FROM prontas p
     WHERE e.evento_id = p.evento_id AND e.destino = p.destino
   RETURNING e.evento_id, e.destino, e.tentativas
  )
  SELECT pr.evento_id, pr.destino, pr.tentativas, d.url, d.segredo_env,
         jsonb_build_object(
           'evento_id', o.evento_id,
           'tipo', o.tipo,
           'versao', o.versao,
           'origem', o.origem,
           'ocorrido_em', o.ocorrido_em,
           'ids', o.ids,
           'dados', o.dados
         )
    FROM presas pr
    JOIN public.evento_outbox o ON o.evento_id = pr.evento_id
    JOIN public.evento_destino d ON d.destino = pr.destino
   WHERE d.ativo;
$function$
