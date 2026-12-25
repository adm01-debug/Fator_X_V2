CREATE OR REPLACE FUNCTION public.eventos_publicar(p_evento_id uuid, p_tipo text, p_origem text, p_ocorrido_em timestamp with time zone, p_ids jsonb, p_dados jsonb, p_destinos text[] DEFAULT NULL::text[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_novos int;
BEGIN
  -- Um evento por id: republicar o mesmo id nao duplica fato nem entrega.
  INSERT INTO public.evento_outbox (evento_id, tipo, versao, origem, ocorrido_em, ids, dados)
  VALUES (p_evento_id, p_tipo, 1, p_origem, coalesce(p_ocorrido_em, now()),
          coalesce(p_ids, '{}'::jsonb), coalesce(p_dados, '{}'::jsonb))
  ON CONFLICT (evento_id) DO NOTHING;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- p_destinos NULL = todos os destinos ativos; lista = so os pedidos e ativos.
  INSERT INTO public.evento_entrega (evento_id, destino)
  SELECT p_evento_id, d.destino
    FROM public.evento_destino d
   WHERE d.ativo
     AND (p_destinos IS NULL OR d.destino = ANY (p_destinos))
  ON CONFLICT (evento_id, destino) DO NOTHING;

  GET DIAGNOSTICS v_novos = ROW_COUNT;
  RETURN v_novos;
END;
$function$
