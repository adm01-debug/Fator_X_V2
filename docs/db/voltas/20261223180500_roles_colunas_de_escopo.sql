-- VOLTA da 20261223180500_roles_colunas_de_escopo.sql. Não é migration: rodar à mão, com o dono.
--
-- Em produção a migration foi no-op: as colunas já existiam antes das migrations
-- (conferido em 06/01/2027). A volta é para o banco novo (replay do zero), onde
-- as colunas nasceram aqui.
--
-- Não apaga dado: cada coluna só sai se estiver toda NULL. Antes de tirar uma
-- coluna de escopo, tira as policies que dependem dela e a devolve à definição de
-- produção; as views que citam agent_traces.agent_id/user_id são recriadas sem
-- essas colunas e as definições de produção voltam quando as colunas voltarem
-- (migration 20261126220000). Roda duas vezes sem erro.
BEGIN;

-- ── 1. Policies que dependem das colunas de escopo ─────────────────────────
-- Definições de produção (06/01/2027): sem workspace_id no papel, a policy filtra
-- só pelo próprio usuário.
DO $volta$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attribute
                  WHERE attrelid = 'public.roles'::regclass AND attname = 'workspace_id'
                    AND attnum > 0 AND NOT attisdropped) THEN
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.roles WHERE workspace_id IS NOT NULL) THEN
    RAISE NOTICE 'volta: mantem as policies de public.roles (workspace_id em uso)';
    RETURN;
  END IF;

  EXECUTE 'DROP POLICY IF EXISTS roles_member_select ON public.roles';
  EXECUTE 'DROP POLICY IF EXISTS roles_member_insert ON public.roles';
  EXECUTE 'DROP POLICY IF EXISTS roles_member_update ON public.roles';
  EXECUTE 'DROP POLICY IF EXISTS roles_member_delete ON public.roles';
  EXECUTE 'CREATE POLICY roles_member_select ON public.roles FOR SELECT TO authenticated '
       || 'USING (agent_id IN (SELECT a.id FROM public.agents a WHERE a.user_id = (SELECT auth.uid())))';
  EXECUTE 'CREATE POLICY roles_member_insert ON public.roles FOR INSERT TO authenticated '
       || 'WITH CHECK (agent_id IN (SELECT a.id FROM public.agents a WHERE a.user_id = (SELECT auth.uid())))';
  EXECUTE 'CREATE POLICY roles_member_update ON public.roles FOR UPDATE TO authenticated '
       || 'USING (agent_id IN (SELECT a.id FROM public.agents a WHERE a.user_id = (SELECT auth.uid()))) '
       || 'WITH CHECK (agent_id IN (SELECT a.id FROM public.agents a WHERE a.user_id = (SELECT auth.uid())))';
  EXECUTE 'CREATE POLICY roles_member_delete ON public.roles FOR DELETE TO authenticated '
       || 'USING (agent_id IN (SELECT a.id FROM public.agents a WHERE a.user_id = (SELECT auth.uid())))';

  EXECUTE 'DROP POLICY IF EXISTS role_permissions_member_select ON public.role_permissions';
  EXECUTE 'DROP POLICY IF EXISTS role_permissions_member_insert ON public.role_permissions';
  EXECUTE 'DROP POLICY IF EXISTS role_permissions_member_update ON public.role_permissions';
  EXECUTE 'DROP POLICY IF EXISTS role_permissions_member_delete ON public.role_permissions';
  EXECUTE 'CREATE POLICY role_permissions_member_select ON public.role_permissions FOR SELECT TO authenticated '
       || 'USING (role_id IN (SELECT r.id FROM public.roles r WHERE r.agent_id IN '
       || '(SELECT a.id FROM public.agents a WHERE a.user_id = (SELECT auth.uid()))))';
  EXECUTE 'CREATE POLICY role_permissions_member_insert ON public.role_permissions FOR INSERT TO authenticated '
       || 'WITH CHECK (role_id IN (SELECT r.id FROM public.roles r WHERE r.agent_id IN '
       || '(SELECT a.id FROM public.agents a WHERE a.user_id = (SELECT auth.uid()))))';
  EXECUTE 'CREATE POLICY role_permissions_member_update ON public.role_permissions FOR UPDATE TO authenticated '
       || 'USING (role_id IN (SELECT r.id FROM public.roles r WHERE r.agent_id IN '
       || '(SELECT a.id FROM public.agents a WHERE a.user_id = (SELECT auth.uid())))) '
       || 'WITH CHECK (role_id IN (SELECT r.id FROM public.roles r WHERE r.agent_id IN '
       || '(SELECT a.id FROM public.agents a WHERE a.user_id = (SELECT auth.uid()))))';
  EXECUTE 'CREATE POLICY role_permissions_member_delete ON public.role_permissions FOR DELETE TO authenticated '
       || 'USING (role_id IN (SELECT r.id FROM public.roles r WHERE r.agent_id IN '
       || '(SELECT a.id FROM public.agents a WHERE a.user_id = (SELECT auth.uid()))))';
END
$volta$;

-- role_permissions_papel_do_workspace_ins/upd (20261228300000) comparam o
-- workspace_id do papel com o da linha: sem a coluna não têm o que comparar.
DROP POLICY IF EXISTS role_permissions_papel_do_workspace_ins ON public.role_permissions;
DROP POLICY IF EXISTS role_permissions_papel_do_workspace_upd ON public.role_permissions;

-- ── 2. Views que citam agent_traces.agent_id/user_id ───────────────────────
-- Recriadas sem essas colunas; a 20261126220000 devolve a definição de produção
-- quando as colunas voltarem.
DROP VIEW IF EXISTS public.slo_metrics_hourly;
CREATE VIEW public.slo_metrics_hourly
WITH (security_invoker = true) AS
SELECT
  date_trunc('hour', created_at) AS bucket_hour,
  COUNT(*) AS total_traces,
  COUNT(*) FILTER (WHERE level = 'error') AS error_count,
  CASE WHEN COUNT(*) > 0
       THEN ROUND((COUNT(*) FILTER (WHERE level <> 'error'))::numeric / COUNT(*) * 100, 2)
       ELSE 100 END AS success_rate,
  COALESCE(percentile_cont(0.50) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p50_latency_ms,
  COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p95_latency_ms,
  COALESCE(percentile_cont(0.99) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p99_latency_ms,
  COALESCE(SUM(cost_usd), 0)::numeric(12,4) AS total_cost_usd,
  COALESCE(SUM(tokens_used), 0)::bigint AS total_tokens
FROM public.agent_traces
WHERE latency_ms IS NOT NULL
GROUP BY 1;

GRANT SELECT ON public.slo_metrics_hourly TO anon, authenticated, service_role;

DROP VIEW IF EXISTS public.agent_daily_metrics;
DROP MATERIALIZED VIEW IF EXISTS internal.agent_daily_metrics;
CREATE MATERIALIZED VIEW internal.agent_daily_metrics AS
SELECT
  created_at::date AS day,
  count(*)::bigint AS executions,
  count(*) FILTER (WHERE level = 'error')::bigint AS errors,
  avg(latency_ms)::numeric(12,2) AS avg_latency_ms,
  percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms)::numeric(12,2) AS p95_latency_ms,
  sum(tokens_used)::bigint AS total_tokens,
  sum(cost_usd)::numeric(14,6) AS total_cost_usd
FROM public.agent_traces
WHERE created_at > (now() - interval '90 days')
GROUP BY created_at::date;

CREATE UNIQUE INDEX IF NOT EXISTS agent_daily_metrics_day_pk
  ON internal.agent_daily_metrics (day);

CREATE VIEW public.agent_daily_metrics
WITH (security_invoker = true) AS
SELECT m.*
FROM internal.agent_daily_metrics m;

-- ── 3. Colunas: só saem as que estiverem toda NULL ─────────────────────────
DO $volta$
DECLARE
  par text;
  tabela text;
  coluna text;
  tem_uso boolean;
BEGIN
  FOREACH par IN ARRAY ARRAY[
    'public.roles:workspace_id', 'public.roles:agent_id', 'public.roles:user_id', 'public.roles:version',
    'public.role_permissions:workspace_id', 'public.role_permissions:agent_id',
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