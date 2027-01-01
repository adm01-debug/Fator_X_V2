-- VOLTA da 20261223180500_roles_colunas_de_escopo.sql. Não é migration: rodar à mão, com o dono.
--
-- Em produção a migration foi no-op: as colunas já existiam antes das migrations
-- (conferido em 06/01/2027). A volta é para o banco novo (replay do zero), onde
-- as colunas nasceram aqui.
--
-- Não apaga dado: cada coluna só sai se estiver toda NULL. Antes de tirar a
-- coluna, tiram-se as policies da tabela e as views que citam agent_traces;
-- as views voltam com a definição de produção ainda nesta transação. As
-- policies voltam quando as colunas voltarem (replay reaplica 20261223181000,
-- 20261228300000 e 20261126220000). Roda duas vezes sem erro.
BEGIN;

-- Policies de role_permissions que citam roles.workspace_id (e as de papel do
-- workspace): saem antes de mexer nas colunas de escopo e so voltam quando as
-- colunas voltarem (replay reaplica 20261228300000 e 20261126220000).
DROP POLICY IF EXISTS role_permissions_papel_do_workspace_ins ON public.role_permissions;
DROP POLICY IF EXISTS role_permissions_papel_do_workspace_upd ON public.role_permissions;

DROP VIEW IF EXISTS public.slo_metrics_hourly;
DROP VIEW IF EXISTS public.agent_daily_metrics;
DROP MATERIALIZED VIEW IF EXISTS internal.agent_daily_metrics;

DO $volta$
DECLARE
  par text;
  tabela text;
  coluna text;
  tem_uso boolean;
  pol record;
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
      FOR pol IN SELECT policyname FROM pg_policies
                  WHERE schemaname = split_part(tabela, '.', 1)
                    AND tablename = split_part(tabela, '.', 2)
      LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON %s', pol.policyname, tabela);
      END LOOP;
      EXECUTE format('ALTER TABLE %s DROP COLUMN IF EXISTS %I', tabela, coluna);
    END IF;
  END LOOP;
END
$volta$;

-- Views de producao (definicao conferida em 06/01/2027). Só nascem sobre as
-- colunas que existirem: se a coluna saiu (toda NULL), a view nasce sem ela;
-- a 20261126220000 devolve a definicao cheia quando a coluna voltar.
DO $volta$
DECLARE tem_user boolean; tem_agent boolean;
BEGIN
  SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.agent_traces'::regclass
                   AND attname = 'user_id' AND attnum > 0 AND NOT attisdropped) INTO tem_user;
  SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.agent_traces'::regclass
                   AND attname = 'agent_id' AND attnum > 0 AND NOT attisdropped) INTO tem_agent;
  EXECUTE format('CREATE VIEW public.slo_metrics_hourly WITH (security_invoker = true) AS
    SELECT date_trunc(''hour''::text, created_at) AS bucket_hour, %s %s count(*) AS total_traces,
           count(*) FILTER (WHERE level = ''error''::text) AS error_count,
           CASE WHEN count(*) > 0 THEN round((count(*) FILTER (WHERE level <> ''error''::text))::numeric / count(*)::numeric * 100::numeric, 2) ELSE 100::numeric END AS success_rate,
           COALESCE(percentile_cont(0.50::double precision) WITHIN GROUP (ORDER BY latency_ms::double precision), 0::double precision)::integer AS p50_latency_ms,
           COALESCE(percentile_cont(0.95::double precision) WITHIN GROUP (ORDER BY latency_ms::double precision), 0::double precision)::integer AS p95_latency_ms,
           COALESCE(percentile_cont(0.99::double precision) WITHIN GROUP (ORDER BY latency_ms::double precision), 0::double precision)::integer AS p99_latency_ms,
           COALESCE(sum(cost_usd), 0::numeric)::numeric(12,4) AS total_cost_usd,
           COALESCE(sum(tokens_used), 0::bigint) AS total_tokens
      FROM public.agent_traces WHERE latency_ms IS NOT NULL
     GROUP BY date_trunc(''hour''::text, created_at)%s',
    CASE WHEN tem_user THEN 'user_id, ' ELSE '' END, CASE WHEN tem_agent THEN 'agent_id, ' ELSE '' END,
    CASE WHEN tem_user AND tem_agent THEN ', user_id, agent_id' WHEN tem_user THEN ', user_id' WHEN tem_agent THEN ', agent_id' ELSE '' END);
  EXECUTE format('CREATE MATERIALIZED VIEW internal.agent_daily_metrics AS
    SELECT %s created_at::date AS day, count(*)::bigint AS executions,
           count(*) FILTER (WHERE level = ''error''::text)::bigint AS errors,
           avg(latency_ms)::numeric(12,2) AS avg_latency_ms,
           percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms)::numeric(12,2) AS p95_latency_ms,
           sum(tokens_used)::bigint AS total_tokens, sum(cost_usd)::numeric(14,6) AS total_cost_usd
      FROM public.agent_traces WHERE created_at > (now() - interval ''90 days'')
     GROUP BY %s created_at::date',
    CASE WHEN tem_agent THEN 'agent_id, ' ELSE '' END,
    CASE WHEN tem_agent THEN 'agent_id, ' ELSE '' END);
  IF tem_agent THEN
    CREATE UNIQUE INDEX IF NOT EXISTS agent_daily_metrics_pk ON internal.agent_daily_metrics (agent_id, day);
  END IF;
  CREATE OR REPLACE VIEW public.agent_daily_metrics AS SELECT m.* FROM internal.agent_daily_metrics m;
END
$volta$;
GRANT SELECT ON public.slo_metrics_hourly TO anon, authenticated, service_role;
GRANT SELECT ON internal.agent_daily_metrics TO service_role;
GRANT SELECT ON public.agent_daily_metrics TO authenticated, service_role;

COMMIT;