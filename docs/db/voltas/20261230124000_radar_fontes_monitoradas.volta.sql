-- Volta de 20261230124000_radar_fontes_monitoradas.sql.
--
-- A migration cria a lista administrada das fontes do radar: duas tabelas, cinco funcoes e os
-- indices. Esta volta derruba tudo o que ela criou, na ordem inversa, e recusa quando ha fonte
-- cadastrada: lista com fonte viva nao se derruba por engano.
--
-- Regra que vale para toda volta: nao apagar dado. Com uma linha em radar_fonte, a volta para
-- e diz quantas linhas existem. Retirar uma fonte na tela nao e apagar: a linha continua ali,
-- entao a volta continua recusando ate alguem decidir, de proposito.
--
-- Toda a volta roda em uma transacao: ou desfaz inteira, ou nao mexe em nada.
-- Roda duas vezes sem erro: tudo com IF EXISTS / OR REPLACE.

BEGIN;

DO $volta$
DECLARE
  v_fontes bigint;
BEGIN
  IF to_regclass('public.radar_fonte') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.radar_fonte' INTO v_fontes;
    IF v_fontes > 0 THEN
      RAISE EXCEPTION 'volta abortada: radar_fonte tem % fontes cadastradas', v_fontes;
    END IF;
  END IF;
END
$volta$;

-- CASCADE porque os gatilhos das duas tabelas chamam radar_fonte_trava(); sem ele a funcao
-- nao sai e a volta fica pela metade no meio da transacao.
DROP FUNCTION IF EXISTS public.radar_fonte_mudar_estado(uuid, text);
DROP FUNCTION IF EXISTS public.radar_fonte_salvar(uuid, jsonb);
DROP FUNCTION IF EXISTS public.radar_fonte_historico_listar(uuid);
DROP FUNCTION IF EXISTS public.radar_fontes_listar();
DROP FUNCTION IF EXISTS public.radar_fonte_trava() CASCADE;

DROP TABLE IF EXISTS public.radar_fonte_historico;
-- As policies de leitura das duas tabelas chamam radar_administra(); com as tabelas fora, a
-- funcao ainda depende delas, entao ela sai em CASCADE.
DROP FUNCTION IF EXISTS public.radar_administra() CASCADE;

DROP TABLE IF EXISTS public.radar_fonte;

-- Conferencia: nenhum dos objetos da entrega pode sobrar.
DO $confere$
DECLARE
  v_sobras text;
BEGIN
  SELECT string_agg(rotulo, ', ') INTO v_sobras
  FROM (
    SELECT 'tabela ' || c.relname AS rotulo
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relname IN ('radar_fonte', 'radar_fonte_historico')
    UNION ALL
    SELECT 'funcao ' || p.proname
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN ('radar_administra', 'radar_fonte_trava', 'radar_fontes_listar',
                         'radar_fonte_historico_listar', 'radar_fonte_salvar',
                         'radar_fonte_mudar_estado')
    UNION ALL
    SELECT 'indice ' || c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relname IN ('radar_fonte_instagram_unico', 'radar_fonte_linkedin_unico',
                         'radar_fonte_site_unico', 'radar_fonte_estado_idx',
                         'radar_fonte_historico_fonte_idx')
  ) s;

  IF v_sobras IS NOT NULL THEN
    RAISE EXCEPTION 'volta incompleta: sobrou %', v_sobras;
  END IF;
END
$confere$;

COMMIT;

-- A versao continua registrada em supabase_migrations.schema_migrations: para voltar a ter a
-- lista, crie uma migration nova (nao reaplique esta).