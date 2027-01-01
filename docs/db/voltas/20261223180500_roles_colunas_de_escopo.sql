-- VOLTA da 20261223180500_roles_colunas_de_escopo.sql. Não é migration: rodar à mão, com o dono.
-- Em produção a migration foi no-op: colunas já existiam antes das migrations.
-- Não apaga dado: cada coluna só sai se estiver toda NULL.
-- No banco novo (replay do zero), onde as colunas nasceram aqui, a volta as retira.
BEGIN;

DO $volta$
DECLARE
  par text;
  tabela text;
  coluna text;
  tem_uso boolean;
BEGIN
  FOREACH par IN ARRAY ARRAY[
    'public.roles:agent_id', 'public.roles:workspace_id', 'public.roles:user_id', 'public.roles:version',
    'public.role_permissions:agent_id', 'public.role_permissions:workspace_id',
    'public.role_permissions:user_id', 'public.role_permissions:updated_at', 'public.role_permissions:version',
    'public.collections:user_id', 'public.kb_articles:workspace_id', 'public.deploy_connections:user_id',
    'public.permissions:workspace_id', 'public.permissions:user_id',
    'public.openclaw_deployments:workspace_id', 'public.openclaw_deployments:user_id',
    'public.agent_versions:workspace_id', 'public.agent_versions:user_id',
    'public.agent_traces:workspace_id', 'public.agent_traces:user_id'
  ]
  LOOP
    tabela := split_part(par, ':', 1);
    coluna := split_part(par, ':', 2);
    IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = tabela::regclass
                     AND attname = coluna AND attnum > 0 AND NOT attisdropped) THEN
      CONTINUE;
    END IF;
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE %I IS NOT NULL)', tabela, coluna) INTO tem_uso;
    IF tem_uso THEN
      RAISE NOTICE 'volta: mantem %.% (coluna em uso)', tabela, coluna;
    ELSE
      EXECUTE format('ALTER TABLE %s DROP COLUMN IF EXISTS %I', tabela, coluna);
    END IF;
  END LOOP;
END
$volta$;

COMMIT;
