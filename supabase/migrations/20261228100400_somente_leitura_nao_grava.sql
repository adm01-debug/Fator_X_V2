-- L10-070: as policies de escrita so conferem se a pessoa e membro, entao
-- viewer e auditor gravavam como qualquer um. Policies RESTRICTIVE nas tabelas
-- de negocio: somam-se as existentes, nao substituem nada.
-- Papel efetivo: `user_roles.role_key` e, sem ele, `workspace_members.role`. O
-- dono do workspace nunca e somente leitura.
-- Ficam de fora as tabelas de uso (chat, notificacoes, traces, historico) e as
-- que ja sao restritas a administrador. service_role nao passa por RLS.
--
-- Como desfazer: DROP POLICY somente_leitura_ins/_upd/_del em cada tabela.

-- Volta: docs/db/voltas/20261228100400_somente_leitura_nao_grava.sql
CREATE OR REPLACE FUNCTION public.get_my_readonly_workspace_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  SELECT wm.workspace_id
    FROM public.workspace_members wm
    LEFT JOIN public.user_roles ur
      ON ur.user_id = wm.user_id AND ur.workspace_id = wm.workspace_id
   WHERE wm.user_id = auth.uid()
     AND wm.workspace_id IS NOT NULL
     AND COALESCE(ur.role_key, wm.role) IN ('viewer', 'agent_viewer', 'auditor')
     AND NOT EXISTS (
       SELECT 1 FROM public.workspaces w
        WHERE w.id = wm.workspace_id AND w.owner_id = auth.uid()
     );
$function$;

REVOKE ALL ON FUNCTION public.get_my_readonly_workspace_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_readonly_workspace_ids() TO authenticated, service_role;

DO $$
DECLARE
  t text;
  pode constant text :=
    '(workspace_id IS NULL OR workspace_id NOT IN (SELECT public.get_my_readonly_workspace_ids()))';
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'agent_configs', 'agent_eval_datasets', 'agent_experiments', 'agent_graphs',
    'agent_installed_skills', 'agent_skills', 'agent_templates', 'agent_versions',
    'agent_workflows', 'agents', 'alert_rules', 'assets', 'automation_rules',
    'automation_templates', 'budgets', 'business_systems', 'change_requests',
    'chaos_experiments', 'chunks', 'collections', 'compliance_controls',
    'compliance_evidence', 'compliance_frameworks', 'compliance_reports',
    'connector_instances', 'crm_activities', 'crm_cadence_enrollments',
    'crm_cadence_steps', 'crm_cadences', 'crm_companies', 'crm_contacts', 'crm_deals',
    'crm_icp_profiles', 'crm_pipelines', 'crm_stages', 'cron_schedules',
    'data_processing_register', 'data_retention_policies', 'deploy_connections',
    'documents', 'dr_drills', 'environments', 'evaluation_datasets', 'evaluation_runs',
    'freeze_windows', 'game_days', 'geo_allowed_countries', 'guardrail_policies',
    'help_centers', 'incident_playbooks', 'ip_whitelist', 'kb_article_versions',
    'kb_articles', 'kb_translations', 'knowledge_bases', 'knowledge_entities',
    'knowledge_links', 'knowledge_relations', 'mcp_servers', 'mcp_tools',
    'notebook_canvases', 'notebook_note_templates', 'notebook_notes',
    'notebook_podcasts', 'openclaw_deployments', 'openclaw_whatsapp_instances',
    'postmortem_action_items', 'postmortems', 'prompt_ab_tests', 'prompt_experiments',
    'prompt_versions', 'queue_items', 'risk_register', 'slack_bot_bindings',
    'slack_channel_routes', 'slack_rag_sources', 'slack_workspace_config',
    'synthetic_checks', 'task_queues', 'test_cases', 'tool_integrations',
    'tool_policies', 'vendor_assessments', 'vendor_documents', 'vendors',
    'webhook_endpoints', 'workflow_steps', 'workflows', 'workspace_budgets'
  ]
  LOOP
    -- Pula tabela ausente ou sem workspace_id (ambiente montado do zero).
    CONTINUE WHEN NOT EXISTS (
      SELECT 1 FROM pg_attribute a
       WHERE a.attrelid = to_regclass('public.' || t)
         AND a.attname = 'workspace_id' AND NOT a.attisdropped
    );
    EXECUTE format('DROP POLICY IF EXISTS somente_leitura_ins ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY somente_leitura_ins ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK %s',
      t, pode);
    EXECUTE format('DROP POLICY IF EXISTS somente_leitura_upd ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY somente_leitura_upd ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING %s WITH CHECK %s',
      t, pode, pode);
    EXECUTE format('DROP POLICY IF EXISTS somente_leitura_del ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY somente_leitura_del ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING %s',
      t, pode);
  END LOOP;
END $$;
