-- Corrige public.ia_creditos_processar_inbox, que montava SQL dinamico sobre
-- public.evento_inbox com duas colunas inexistentes (id e payload). O job de cron
-- ia-creditos-eventos (*/5 * * * *) falhava em 100% das execucoes desde 23/12
-- com ERROR: column "id" does not exist — erro de parse, independente de haver
-- evento na fila (a caixa esta vazia, e o guard to_regclass nao protege disso).
--
-- Colunas reais da caixa (20261215230000_promo_eventos_inbox.sql:18-27):
-- evento_id (uuid, PK), tipo, origem, ocorrido_em, ids, dados, recebido_em, processado_em.
--   id      -> evento_id : a chave usada no SELECT e no WHERE do UPDATE que marca processado_em.
--   payload -> dados     : o corpo do evento; `ids` sao os identificadores universais e ficam fora,
--                          como no envelope original (supabase/functions/_shared/promo-tarefas/eventos.ts:4-5).
--
-- A chave 'payload' do jsonb entregue a public.ia_creditos_processar_evento fica como esta:
-- aquela funcao ja faz COALESCE(p_evento->'payload', p_evento->'dados', '{}'), entao nao precisa mudar.
--
-- Nao altera 20261215234500_ia_creditos_carteira.sql: aquela migration registra o que
-- de fato rodou em producao. Os GRANT/REVOKE da funcao sobrevivem ao CREATE OR REPLACE.

CREATE OR REPLACE FUNCTION public.ia_creditos_processar_inbox(p_limite int DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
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
$$;
