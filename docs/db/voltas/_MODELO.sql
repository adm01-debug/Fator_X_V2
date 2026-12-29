-- MODELO DE VOLTA (rollback) de uma migration. Não é migration: nada roda sozinho.
--
-- Como usar:
--   1. Copie para docs/db/voltas/<mesmo nome do arquivo da migration>.sql. Fique fora de
--      supabase/migrations/: o que está lá é aplicado como migration.
--   2. Na migration, aponte o arquivo num comentário: "-- Volta: docs/db/voltas/<nome>.sql".
--   3. Antes de aplicar a migration, copie da produção (só leitura) as definições que ela troca:
--      pg_get_functiondef, pg_get_viewdef, pg_policies, grants.
--   4. Teste a volta em Postgres descartável (docs/agentes/banco.md). Em produção, só à mão e com o dono.
--
-- Regras da volta:
--   - Devolver função, visão, policy e grant à definição que estava em produção antes.
--   - Não apagar dado: coluna ou tabela nova só sai se estiver sem uso.
--   - Poder rodar duas vezes sem erro (IF EXISTS, CREATE OR REPLACE).
--   - Desligar o que a migration ligou (job do pg_cron: cron.unschedule).
--   - A versão continua registrada em supabase_migrations.schema_migrations: para aplicar a mudança
--     de novo, crie uma migration nova.

BEGIN;

-- Policy:
-- DROP POLICY IF EXISTS <nome> ON public.<tabela>;
-- CREATE POLICY <nome> ON public.<tabela> FOR <comando> TO <papel> USING (<expressão anterior>);

-- Função (cole a saída de pg_get_functiondef de antes):
-- CREATE OR REPLACE FUNCTION public.<nome>(...) ...;

-- Job agendado:
-- SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = '<job>';

-- Coluna nova, só se ninguém gravou nela:
-- DO $volta$
-- BEGIN
--   IF EXISTS (SELECT 1 FROM public.<tabela> WHERE <coluna_nova> IS NOT NULL) THEN
--     RAISE EXCEPTION 'volta abortada: <coluna_nova> em uso';
--   END IF;
--   ALTER TABLE public.<tabela> DROP COLUMN IF EXISTS <coluna_nova>;
-- END
-- $volta$;

COMMIT;
