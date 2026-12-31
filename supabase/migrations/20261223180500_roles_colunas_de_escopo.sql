-- Replay do zero quebrava em 20261223181000: `column "workspace_id" does not exist`.
--
-- Em producao, `roles` e `role_permissions` nasceram como stubs fora das
-- migrations (id, agent_id, workspace_id, user_id, created_at, updated_at,
-- version) e 20260401000003 so acrescentou o resto. Num banco novo o stub nao
-- existe, a tabela e criada sem as colunas de escopo e as policies de
-- 20261223181000 nao compilam.
--
-- Versao anterior a 20261223181000 de proposito. Em producao as colunas ja
-- existem: e no-op.

ALTER TABLE public.roles
  ADD COLUMN IF NOT EXISTS agent_id uuid,
  ADD COLUMN IF NOT EXISTS workspace_id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS version integer DEFAULT 1;

ALTER TABLE public.role_permissions
  ADD COLUMN IF NOT EXISTS agent_id uuid,
  ADD COLUMN IF NOT EXISTS workspace_id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS version integer DEFAULT 1;

-- Mesmo caso para colunas que as migrations de 27/12/2026 usam e que so existiam em
-- producao. La e no-op.
ALTER TABLE public.collections ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.kb_articles ADD COLUMN IF NOT EXISTS workspace_id uuid;
ALTER TABLE public.deploy_connections ADD COLUMN IF NOT EXISTS user_id uuid;

ALTER TABLE public.permissions
  ADD COLUMN IF NOT EXISTS workspace_id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid;

ALTER TABLE public.openclaw_deployments
  ADD COLUMN IF NOT EXISTS workspace_id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid;

ALTER TABLE public.agent_versions
  ADD COLUMN IF NOT EXISTS workspace_id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid;

ALTER TABLE public.agent_traces
  ADD COLUMN IF NOT EXISTS workspace_id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid;

-- As demais tabelas que os lotes de 27/12/2026 usam e que, no historico do repositorio, nascem sem o
-- workspace ou o autor da linha. Conferido coluna a coluna contra producao em 27/12/2026.
DO $escopo$
DECLARE
  v_tabela text;
BEGIN
  FOREACH v_tabela IN ARRAY string_to_array(
    'agent_permissions asset_audits bcp_test_runs chunks compliance_controls compliance_evidence '
    'compliance_frameworks document_ingestions ir_playbook_steps kb_article_versions kb_translations '
    'model_pricing postmortem_action_items prompt_ab_tests prompt_experiment_runs prompt_versions '
    'sbom_components template_skill_links test_cases tool_policies vendor_assessments '
    'vendor_documents workflow_handoffs workflow_runs workflow_steps mcp_servers workflows '
    'workspace_secrets', ' ')
  LOOP
    CONTINUE WHEN to_regclass('public.' || v_tabela) IS NULL;
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS workspace_id uuid, ADD COLUMN IF NOT EXISTS user_id uuid', v_tabela);
  END LOOP;
END
$escopo$;

ALTER TABLE public.workspace_secrets
  ADD COLUMN IF NOT EXISTS agent_id uuid,
  ADD COLUMN IF NOT EXISTS version integer DEFAULT 1;
ALTER TABLE public.whatsapp_webhook_events ADD COLUMN IF NOT EXISTS agent_id uuid;
ALTER TABLE public.ir_playbooks ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.ir_tabletop_exercises ADD COLUMN IF NOT EXISTS title text;
