-- Volta da 20261223180500_roles_colunas_de_escopo.sql.
-- A mudanca so ACRESCENTA colunas anulaveis. Remover as colunas devolve o banco ao
-- estado anterior; nada de dado e apagado alem do que a propria mudanca criou.
--
-- Dependencia: as policies de roles/role_permissions criadas em 20261223181000
-- (roles_member_*, role_permissions_member_*) usam workspace_id e user_id, entao
-- precisam sair ANTES das colunas e ser refeitas sem elas. Sem este passo o DROP
-- falha com "other objects depend on it".

BEGIN;

DROP POLICY IF EXISTS roles_member_select ON public.roles;
DROP POLICY IF EXISTS roles_member_insert ON public.roles;
DROP POLICY IF EXISTS roles_member_update ON public.roles;
DROP POLICY IF EXISTS roles_member_delete ON public.roles;
DROP POLICY IF EXISTS role_permissions_member_select ON public.role_permissions;
DROP POLICY IF EXISTS role_permissions_member_insert ON public.role_permissions;
DROP POLICY IF EXISTS role_permissions_member_update ON public.role_permissions;
DROP POLICY IF EXISTS role_permissions_member_delete ON public.role_permissions;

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
    EXECUTE format('ALTER TABLE public.%I DROP COLUMN IF EXISTS %I',
                   split_part(v_par, ':', 1), split_part(v_par, ':', 2));
  END LOOP;
END
$volta$;

-- Policies refeitas no estado sem colunas de escopo: quem e de algum workspace
-- pode ler; escrita fica com quem tem permissao de administrar o workspace.
CREATE POLICY roles_member_select ON public.roles FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workspace_members wm
    WHERE wm.user_id = (SELECT auth.uid())
  ));

CREATE POLICY role_permissions_member_select ON public.role_permissions FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workspace_members wm
    WHERE wm.user_id = (SELECT auth.uid())
  ));

COMMIT;