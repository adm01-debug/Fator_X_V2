CREATE OR REPLACE FUNCTION public.ia_credito_fracao_do_pedido(p_pedido text, p_itens jsonb)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  WITH aviso AS (
    SELECT efeito->>'item_id' AS item, efeito->>'situacao' AS situacao, (efeito->>'quantidade')::numeric AS quantidade,
           (efeito->>'em')::timestamptz AS em, processado_em
      FROM public.ia_credito_evento_processado
     WHERE tipo = 'pedido.cancelado' AND efeito->>'pedido_id' = p_pedido
  ), item AS (
    SELECT i.key, (i.value->>'valor')::numeric AS valor, (i.value->>'quantidade')::numeric AS quantidade
      FROM jsonb_each(COALESCE(p_itens, '{}'::jsonb)) i
  ), agora AS (
    SELECT item.valor, CASE
             WHEN EXISTS (SELECT 1 FROM aviso a WHERE a.item = item.key AND a.situacao = 'cancelado') THEN 0
             ELSE COALESCE((
               SELECT CASE WHEN a.quantidade <= 0 THEN 0
                           WHEN item.quantidade > 0 THEN a.quantidade / item.quantidade END
                 FROM aviso a
                WHERE a.item = item.key AND a.situacao = 'alterado' AND a.quantidade IS NOT NULL
                ORDER BY a.em DESC, a.processado_em DESC LIMIT 1), 1) END AS parte
      FROM item
  )
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM aviso WHERE situacao = 'cancelado' AND item IS NULL) THEN 0
    WHEN NOT EXISTS (SELECT 1 FROM item) THEN
      CASE WHEN EXISTS (SELECT 1 FROM aviso WHERE situacao = 'cancelado') THEN 0 ELSE 1 END
    WHEN (SELECT sum(valor) FROM item) > 0 THEN (SELECT sum(valor * parte) / sum(valor) FROM agora)
    ELSE (SELECT avg(parte) FROM agora) END;
$function$
