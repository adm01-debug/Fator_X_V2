-- VOLTA de 20261223180500_roles_colunas_de_escopo.sql.
--
-- So desfaz o que a migration criou e que esta comprovadamente sem uso. As
-- colunas de escopo (workspace_id, user_id, agent_id, version, updated_at) e os
-- indices delas ficam: em producao a migration foi no-op (as colunas ja existiam
-- antes) e as policies de leitura/escrita do catalogo dependem delas. As views
-- agent_daily_metrics, slo_metrics_hourly e internal.agent_daily_metrics nao
-- sao tocadas.
--
-- Policies de role_permissions que citam roles.workspace_id (e as de papel do
-- workspace): criadas por 20261126220000 e 20261228300000, o replay as recria.
--
-- Roda duas vezes sem erro.
BEGIN;

DROP POLICY IF EXISTS role_permissions_papel_do_workspace_ins ON public.role_permissions;
DROP POLICY IF EXISTS role_permissions_papel_do_workspace_upd ON public.role_permissions;

DO $volta$
DECLARE
  par text;
  tabela text;
  coluna text;
  tem_uso boolean;
BEGIN
  FOREACH par IN ARRAY ARRAY[
    'public.roles:version',
    'public.role_permissions:version'
  ] LOOP
    tabela := split_part(par, ':', 1);
    coluna := split_part(par, ':', 2);
    CONTINUE WHEN NOT EXISTS (
      SELECT 1 FROM pg_attribute a
       WHERE a.attrelid = tabela::regclass AND a.attname = coluna AND NOT a.attisdropped);
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE %I IS NOT NULL)', tabela, coluna) INTO tem_uso;
    CONTINUE WHEN tem_uso;
    EXECUTE format('ALTER TABLE %s DROP COLUMN IF EXISTS %I CASCADE', tabela, coluna);
  END LOOP;
END
$volta$;

COMMIT;
