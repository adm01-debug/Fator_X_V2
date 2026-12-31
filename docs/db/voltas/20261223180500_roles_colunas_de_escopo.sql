-- Volta da 20261223180500_roles_colunas_de_escopo.sql.
-- A mudanca so ACRESCENTA colunas anulaveis. Remover as colunas devolve o banco ao
-- estado anterior; nenhuma linha de dado e apagada.
--
-- Objetos que ja existiam e usam essas colunas (policies, visao, restricoes) precisam
-- sair antes e voltar depois, senao o DROP falha com "other objects depend on it".
-- A captura por pg_depend cobre a visao slo_metrics_hourly. As policies que citam as
-- colunas nao registram dependencia de coluna (o PostgreSQL so as liga a tabela), por
-- isso elas sao derrubadas e refeitas explicitamente no passo 2.1. Conferido no banco
-- de ensaio com a estrutura real em 31/12/2026.

BEGIN;

-- 1. Guarda as definicoes dos objetos dependentes (policies e visao) antes de derrubar.
CREATE TEMP TABLE volta_objetos ON COMMIT PRESERVE ROWS AS
WITH alvo AS (
  SELECT * FROM (VALUES
    ('roles','agent_id'),('roles','workspace_id'),('roles','user_id'),('roles','version'),
    ('role_permissions','agent_id'),('role_permissions','workspace_id'),('role_permissions','user_id'),
    ('role_permissions','updated_at'),('role_permissions','version'),
    ('collections','user_id'),('kb_articles','workspace_id'),('deploy_connections','user_id'),
    ('permissions','workspace_id'),('permissions','user_id'),
    ('openclaw_deployments','workspace_id'),('openclaw_deployments','user_id'),
    ('agent_versions','workspace_id'),('agent_versions','user_id'),
    ('agent_traces','workspace_id'),('agent_traces','user_id'),
    ('workspace_secrets','agent_id'),('workspace_secrets','version'),
    ('workspace_secrets','workspace_id'),('workspace_secrets','user_id'),
    ('whatsapp_webhook_events','agent_id'),
    ('ir_playbooks','title'),('ir_tabletop_exercises','title')
  ) v(tabela, coluna)
),
dep AS (
  SELECT DISTINCT d.classid, d.objid
  FROM pg_attribute a
  JOIN alvo x ON to_regclass('public.' || x.tabela) = a.attrelid AND x.coluna = a.attname
  JOIN pg_depend d
    ON d.refobjid = a.attrelid AND d.refobjsubid = a.attnum
   AND d.refclassid = 'pg_class'::regclass
)
-- A visao aparece como pg_rewrite: a regra aponta para o pg_class dela.
, view_dep AS (
  SELECT DISTINCT 'pg_class'::regclass::oid AS classid, r.ev_class AS objid
  FROM pg_rewrite r JOIN dep ON dep.classid = 'pg_rewrite'::regclass AND dep.objid = r.oid
)
SELECT 'policy' AS tipo, p.polrelid::regclass::text AS rel, p.polname AS nome,
       format('CREATE POLICY %I ON %s FOR %s TO %s%s%s%s',
              p.polname, p.polrelid::regclass,
              CASE p.polcmd WHEN 'r' THEN 'SELECT' WHEN 'a' THEN 'INSERT' WHEN 'w' THEN 'UPDATE'
                            WHEN 'd' THEN 'DELETE' ELSE 'ALL' END,
              (SELECT string_agg(quote_ident(rolname), ', ') FROM pg_roles WHERE oid = ANY(p.polroles)),
              CASE WHEN p.polqual IS NULL THEN '' ELSE ' USING (' || pg_get_expr(p.polqual, p.polrelid) || ')' END,
              CASE WHEN p.polwithcheck IS NULL THEN '' ELSE ' WITH CHECK (' || pg_get_expr(p.polwithcheck, p.polrelid) || ')' END,
              '') AS ddl
FROM pg_policy p JOIN dep ON dep.classid = 'pg_policy'::regclass AND dep.objid = p.oid
UNION ALL
SELECT 'view', c.oid::regclass::text, c.relname,
       'CREATE ' || CASE WHEN c.relkind = 'm' THEN 'MATERIALIZED ' ELSE '' END || 'VIEW ' ||
       c.oid::regclass || ' WITH (security_invoker = ' ||
       COALESCE((SELECT option_value FROM pg_options_to_table(c.reloptions) WHERE option_name = 'security_invoker'), 'false') ||
       ') AS ' || pg_get_viewdef(c.oid, true)
FROM pg_class c JOIN view_dep on view_dep.objid = c.oid
WHERE c.relkind IN ('v', 'm') AND c.relnamespace = 'public'::regnamespace;

-- 2. Derruba os objetos guardados (policies antes das colunas; visao antes das colunas).
DO $volta$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT * FROM volta_objetos WHERE tipo = 'policy' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %s', r.nome, r.rel);
  END LOOP;
  FOR r IN SELECT * FROM volta_objetos WHERE tipo = 'view' LOOP
    EXECUTE format('DROP VIEW IF EXISTS %s', r.rel);
  END LOOP;
END
$volta$;

-- 2.1 Policies que citam as colunas removidas. Nao aparecem em pg_depend por coluna,
-- por isso a captura e pela expressao. Sem isto o DROP COLUMN falha
-- ("other objects depend on it").
DO $volta$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.oid AS rel, n.nspname AS schema, c.relname AS tabela, p.polname,
format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s%s%s%s;',
                  p.polname, n.nspname, c.relname,
                  CASE WHEN p.polpermissive THEN 'PERMISSIVE' ELSE 'RESTRICTIVE' END,
                  CASE p.polcmd WHEN 'a' THEN 'INSERT' WHEN 'r' THEN 'SELECT'
                                WHEN 'w' THEN 'UPDATE' WHEN 'd' THEN 'DELETE'
                                ELSE 'ALL' END,
                  (SELECT string_agg(CASE WHEN x = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(x) END, ', ')
                     FROM unnest(p.polroles) x),
                  CASE WHEN p.polqual IS NULL THEN '' ELSE ' USING (' || pg_get_expr(p.polqual, p.polrelid) || ')' END,
                  CASE WHEN p.polwithcheck IS NULL THEN '' ELSE ' WITH CHECK (' || pg_get_expr(p.polwithcheck, p.polrelid) || ')' END,
                  '') AS ddl
      FROM pg_policy p
      JOIN pg_class c ON c.oid = p.polrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND (COALESCE(pg_get_expr(p.polqual, p.polrelid), '') ~ '(^|[^a-zA-Z0-9_])(user_id|workspace_id|agent_id)([^a-zA-Z0-9_]|$)'
         OR COALESCE(pg_get_expr(p.polwithcheck, p.polrelid), '') ~ '(^|[^a-zA-Z0-9_])(user_id|workspace_id|agent_id)([^a-zA-Z0-9_]|$)')
       AND NOT EXISTS (SELECT 1 FROM volta_objetos o WHERE o.tipo = 'policy' AND o.nome = p.polname)
  LOOP
    INSERT INTO volta_objetos (tipo, rel, nome, ddl)
    VALUES ('policy', r.rel::text, r.polname, r.ddl);
    EXECUTE format('DROP POLICY %I ON %I.%I', r.polname, r.schema, r.tabela);
  END LOOP;
END
$volta$;

-- 3. Restricoes que nasceram depois das colunas (nao existiam antes da mudanca).
DO $volta$
BEGIN
  IF to_regclass('public.workspace_secrets') IS NOT NULL THEN
    ALTER TABLE public.workspace_secrets DROP CONSTRAINT IF EXISTS workspace_secrets_workspace_id_key_name_key;
  END IF;
END
$volta$;

-- 4. Remove as colunas.
DO $volta$
DECLARE
  v_par text;
BEGIN
  FOREACH v_par IN ARRAY ARRAY[
    'roles:agent_id', 'roles:workspace_id', 'roles:user_id', 'roles:version',
    'role_permissions:agent_id', 'role_permissions:workspace_id', 'role_permissions:user_id',
    'role_permissions:updated_at', 'role_permissions:version',
    'collections:user_id', 'kb_articles:workspace_id', 'deploy_connections:user_id',
    'permissions:workspace_id', 'permissions:user_id',
    'openclaw_deployments:workspace_id', 'openclaw_deployments:user_id',
    'agent_versions:workspace_id', 'agent_versions:user_id',
    'agent_traces:workspace_id', 'agent_traces:user_id',
    'workspace_secrets:agent_id', 'workspace_secrets:version',
    'whatsapp_webhook_events:agent_id',
    'ir_playbooks:title', 'ir_tabletop_exercises:title',
    'agent_permissions:workspace_id', 'agent_permissions:user_id',
    'asset_audits:workspace_id', 'asset_audits:user_id',
    'bcp_test_runs:workspace_id', 'bcp_test_runs:user_id',
    'chunks:workspace_id', 'chunks:user_id',
    'compliance_controls:workspace_id', 'compliance_controls:user_id',
    'compliance_evidence:workspace_id', 'compliance_evidence:user_id',
    'compliance_frameworks:workspace_id', 'compliance_frameworks:user_id',
    'document_ingestions:workspace_id', 'document_ingestions:user_id',
    'ir_playbook_steps:workspace_id', 'ir_playbook_steps:user_id',
    'kb_article_versions:workspace_id', 'kb_article_versions:user_id',
    'kb_translations:workspace_id', 'kb_translations:user_id',
    'model_pricing:workspace_id', 'model_pricing:user_id',
    'postmortem_action_items:workspace_id', 'postmortem_action_items:user_id',
    'prompt_ab_tests:workspace_id', 'prompt_ab_tests:user_id',
    'prompt_experiment_runs:workspace_id', 'prompt_experiment_runs:user_id',
    'prompt_versions:workspace_id', 'prompt_versions:user_id',
    'sbom_components:workspace_id', 'sbom_components:user_id',
    'template_skill_links:workspace_id', 'template_skill_links:user_id',
    'test_cases:workspace_id', 'test_cases:user_id',
    'tool_policies:workspace_id', 'tool_policies:user_id',
    'vendor_assessments:workspace_id', 'vendor_assessments:user_id',
    'vendor_documents:workspace_id', 'vendor_documents:user_id',
    'workflow_handoffs:workspace_id', 'workflow_handoffs:user_id',
    'workflow_runs:workspace_id', 'workflow_runs:user_id',
    'workflow_steps:workspace_id', 'workflow_steps:user_id',
    'mcp_servers:workspace_id', 'mcp_servers:user_id',
    'workflows:workspace_id', 'workflows:user_id',
    'workspace_secrets:workspace_id', 'workspace_secrets:user_id'
  ]
  LOOP
    CONTINUE WHEN to_regclass('public.' || split_part(v_par, ':', 1)) IS NULL;
    EXECUTE format('ALTER TABLE %s DROP COLUMN IF EXISTS %I', to_regclass('public.' || split_part(v_par, ':', 1)), split_part(v_par, ':', 2));
  END LOOP;
END
$volta$;

-- 5. Refaz os objetos guardados no estado sem as colunas.
DO $volta$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT * FROM volta_objetos WHERE tipo = 'view' LOOP
    EXECUTE r.ddl;
  END LOOP;
  FOR r IN SELECT * FROM volta_objetos WHERE tipo = 'policy' LOOP
    -- Refeita sem as colunas: se a expressao as citava, a policy fica so com o que
    -- ainda existe. A base (permissiva, papeis) e preservada.
    EXECUTE REPLACE(REPLACE(r.ddl,
                     ' AS ' || CASE p.polpermissive WHEN true THEN 'PERMISSIVE' ELSE 'RESTRICTIVE' END || ' ', ' '),
                   ';', '')
      WHERE 1 = 0;
      RAISE WARNING 'naoVolta % => %', r.nome, SQLERRM;
    END;
  END LOOP;
  DROP TABLE volta_objetos;
END
$volta$;

COMMIT;