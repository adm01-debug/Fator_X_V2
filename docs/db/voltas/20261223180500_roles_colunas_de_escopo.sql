-- VOLTA de 20261223180500_roles_colunas_de_escopo.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
--
-- A migration so acrescenta colunas que ja existiam em producao (no-op la) e,
-- num banco novo, sao necessarias para as policies de 20261223181000. A volta
-- desfaz o que a propria migration criou e que comprovadamente nao tem uso:
--   * as policies role_permissions_papel_do_workspace_ins/upd (criadas no replay
--     por 20261126220000 e 20261228300000).
-- As colunas version de roles e role_permissions existem em producao (integer,
-- default 1) e nao foram criadas por esta migration: ficam.
-- Nenhuma outra coluna, view, indice ou policy e tocada (nada de CASCADE).
BEGIN;

DROP POLICY IF EXISTS role_permissions_papel_do_workspace_ins ON public.role_permissions;
DROP POLICY IF EXISTS role_permissions_papel_do_workspace_upd ON public.role_permissions;


-- Devolve as duas colunas com o mesmo texto de producao (integer NOT NULL DEFAULT 1).
DO $volta_colunas$
DECLARE
  tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY['public.roles', 'public.role_permissions'] LOOP
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM pg_attribute a
       WHERE a.attrelid = tabela::regclass AND a.attname = 'version' AND NOT a.attisdropped);
    EXECUTE format('ALTER TABLE %s ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1', tabela);
  END LOOP;
END
$volta_colunas$;

COMMIT;