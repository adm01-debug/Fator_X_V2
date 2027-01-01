-- Volta do lote de 57 migrations resgatado da PR #755 (20261223180500 a 20261229500100).
-- Gerada da estrutura real de producao (leitura em 31/12/2026) e conferida em banco descartavel:
-- depois dela, funcoes, permissoes, policies, triggers, visoes, restricoes e rotinas agendadas
-- ficam iguais ao estado anterior (as de status voltam NOT VALID, para nao travar em linha nova).
--
-- Fica como esta, por ser so acrescimo: colunas e indices novos, e as permissoes de catalogo
-- da 20261228401000. Nao desfaz dado: linhas criadas em `user_roles` pela 20261228100300 e
-- alertas repetidos marcados como resolvidos pela 20261228400500
-- (`metadata->>'auto_resolved_by' = 'dedupe_backfill'`).

SET check_function_bodies = off;
SET search_path = pg_catalog;


DROP TRIGGER IF EXISTS trg_audit_log_v2_a_workspace ON public.audit_log_v2;

DROP TRIGGER IF EXISTS trg_audit_log_espelho ON public.audit_log;

DROP TRIGGER IF EXISTS trg_agents_permissao_de_deploy ON public.agents;

DROP TRIGGER IF EXISTS trg_agent_traces_sem_agente ON public.agent_traces;

DROP TRIGGER IF EXISTS trg_agrupa_alerta_repetido ON public.security_alerts;

DROP TRIGGER IF EXISTS trg_audit_log_v2_cadeia ON public.audit_log_v2;

DROP POLICY IF EXISTS "api_keys_insert_so_admin" ON public.api_keys;

DROP POLICY IF EXISTS "api_keys_update_so_admin" ON public.api_keys;

DROP POLICY IF EXISTS "user_roles_sem_plataforma_insert" ON public.user_roles;

DROP POLICY IF EXISTS "user_roles_sem_plataforma_update" ON public.user_roles;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.agent_configs;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.agent_configs;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.agent_configs;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.agent_eval_datasets;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.agent_eval_datasets;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.agent_eval_datasets;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.agent_experiments;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.agent_experiments;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.agent_experiments;

DROP POLICY IF EXISTS "deploy_exige_permissao_upd" ON public.openclaw_deployments;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.agent_graphs;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.agent_graphs;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.agent_graphs;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.agent_installed_skills;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.agent_installed_skills;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.agent_installed_skills;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.agent_skills;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.agent_skills;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.agent_skills;

DROP POLICY IF EXISTS "deploy_exige_permissao_del" ON public.openclaw_deployments;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.agent_templates;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.agent_templates;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.agent_templates;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.agent_versions;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.agent_versions;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.agent_versions;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.agent_workflows;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.agent_workflows;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.agent_workflows;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.agents;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.agents;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.agents;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.alert_rules;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.alert_rules;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.alert_rules;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.assets;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.assets;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.assets;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.automation_rules;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.automation_rules;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.automation_rules;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.automation_templates;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.automation_templates;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.automation_templates;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.budgets;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.budgets;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.budgets;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.business_systems;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.business_systems;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.business_systems;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.change_requests;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.change_requests;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.change_requests;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.chaos_experiments;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.chaos_experiments;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.chaos_experiments;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.chunks;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.chunks;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.chunks;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.collections;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.collections;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.collections;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.compliance_controls;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.compliance_controls;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.compliance_controls;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.compliance_evidence;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.compliance_evidence;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.compliance_evidence;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.compliance_frameworks;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.compliance_frameworks;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.compliance_frameworks;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.compliance_reports;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.compliance_reports;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.compliance_reports;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.connector_instances;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.connector_instances;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.connector_instances;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.crm_activities;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.crm_activities;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.crm_activities;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.crm_cadence_enrollments;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.crm_cadence_enrollments;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.crm_cadence_enrollments;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.crm_cadence_steps;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.crm_cadence_steps;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.crm_cadence_steps;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.crm_cadences;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.crm_cadences;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.crm_cadences;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.crm_companies;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.crm_companies;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.crm_companies;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.crm_contacts;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.crm_contacts;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.crm_contacts;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.crm_deals;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.crm_deals;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.crm_deals;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.crm_icp_profiles;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.crm_icp_profiles;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.crm_icp_profiles;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.crm_pipelines;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.crm_pipelines;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.crm_pipelines;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.crm_stages;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.crm_stages;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.crm_stages;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.cron_schedules;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.cron_schedules;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.cron_schedules;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.data_processing_register;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.data_processing_register;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.data_processing_register;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.data_retention_policies;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.data_retention_policies;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.data_retention_policies;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.deploy_connections;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.deploy_connections;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.deploy_connections;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.documents;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.documents;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.documents;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.dr_drills;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.dr_drills;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.dr_drills;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.environments;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.environments;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.environments;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.evaluation_datasets;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.evaluation_datasets;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.evaluation_datasets;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.evaluation_runs;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.evaluation_runs;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.evaluation_runs;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.freeze_windows;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.freeze_windows;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.freeze_windows;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.game_days;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.game_days;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.game_days;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.geo_allowed_countries;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.geo_allowed_countries;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.geo_allowed_countries;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.guardrail_policies;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.guardrail_policies;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.guardrail_policies;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.help_centers;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.help_centers;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.help_centers;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.incident_playbooks;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.incident_playbooks;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.incident_playbooks;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.ip_whitelist;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.ip_whitelist;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.ip_whitelist;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.kb_article_versions;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.kb_article_versions;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.kb_article_versions;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.kb_articles;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.kb_articles;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.kb_articles;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.kb_translations;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.kb_translations;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.kb_translations;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.knowledge_bases;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.knowledge_bases;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.knowledge_bases;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.knowledge_entities;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.knowledge_entities;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.knowledge_entities;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.knowledge_links;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.knowledge_links;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.knowledge_links;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.knowledge_relations;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.knowledge_relations;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.knowledge_relations;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.mcp_servers;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.mcp_servers;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.mcp_servers;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.mcp_tools;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.mcp_tools;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.mcp_tools;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.notebook_canvases;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.notebook_canvases;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.notebook_canvases;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.notebook_note_templates;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.notebook_note_templates;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.notebook_note_templates;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.notebook_notes;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.notebook_notes;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.notebook_notes;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.notebook_podcasts;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.notebook_podcasts;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.notebook_podcasts;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.openclaw_deployments;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.openclaw_deployments;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.openclaw_deployments;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.openclaw_whatsapp_instances;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.openclaw_whatsapp_instances;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.openclaw_whatsapp_instances;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.postmortem_action_items;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.postmortem_action_items;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.postmortem_action_items;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.postmortems;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.postmortems;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.postmortems;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.prompt_ab_tests;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.prompt_ab_tests;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.prompt_ab_tests;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.prompt_experiments;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.prompt_experiments;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.prompt_experiments;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.prompt_versions;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.prompt_versions;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.prompt_versions;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.queue_items;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.queue_items;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.queue_items;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.risk_register;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.risk_register;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.risk_register;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.slack_bot_bindings;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.slack_bot_bindings;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.slack_bot_bindings;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.slack_channel_routes;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.slack_channel_routes;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.slack_channel_routes;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.slack_rag_sources;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.slack_rag_sources;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.slack_rag_sources;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.slack_workspace_config;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.slack_workspace_config;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.slack_workspace_config;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.synthetic_checks;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.synthetic_checks;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.synthetic_checks;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.task_queues;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.task_queues;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.task_queues;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.test_cases;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.test_cases;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.test_cases;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.tool_integrations;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.tool_integrations;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.tool_integrations;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.tool_policies;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.tool_policies;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.tool_policies;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.vendor_assessments;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.vendor_assessments;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.vendor_assessments;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.vendor_documents;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.vendor_documents;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.vendor_documents;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.vendors;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.vendors;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.vendors;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.webhook_endpoints;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.webhook_endpoints;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.webhook_endpoints;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.workflow_steps;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.workflow_steps;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.workflow_steps;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.workflows;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.workflows;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.workflows;

DROP POLICY IF EXISTS "somente_leitura_ins" ON public.workspace_budgets;

DROP POLICY IF EXISTS "somente_leitura_upd" ON public.workspace_budgets;

DROP POLICY IF EXISTS "somente_leitura_del" ON public.workspace_budgets;

DROP POLICY IF EXISTS "help_centers_publico_select" ON public.help_centers;

DROP POLICY IF EXISTS "kb_articles_publico_select" ON public.kb_articles;

DROP POLICY IF EXISTS "skill_harvest_runs_plataforma_select" ON public.skill_harvest_runs;

DROP POLICY IF EXISTS "permissions_member_insert" ON public.permissions;

DROP POLICY IF EXISTS "versao_producao_exige_permissao_ins" ON public.agent_versions;

DROP POLICY IF EXISTS "permissions_member_update" ON public.permissions;

DROP POLICY IF EXISTS "permissions_member_delete" ON public.permissions;

DROP POLICY IF EXISTS "deploy_exige_permissao_ins" ON public.deploy_connections;

DROP POLICY IF EXISTS "deploy_exige_permissao_upd" ON public.deploy_connections;

DROP POLICY IF EXISTS "deploy_exige_permissao_del" ON public.deploy_connections;

DROP POLICY IF EXISTS "deploy_exige_permissao_ins" ON public.openclaw_deployments;

DROP POLICY IF EXISTS "versao_producao_exige_permissao_upd" ON public.agent_versions;

DROP POLICY IF EXISTS "versao_producao_exige_permissao_del" ON public.agent_versions;

DROP POLICY IF EXISTS "templates_insert" ON public.agent_templates;

DROP POLICY IF EXISTS "templates_update" ON public.agent_templates;

DROP POLICY IF EXISTS "audit_log_autor_insert" ON public.audit_log;

DROP POLICY IF EXISTS "role_permissions_papel_do_workspace_ins" ON public.role_permissions;

DROP POLICY IF EXISTS "role_permissions_papel_do_workspace_upd" ON public.role_permissions;

DROP POLICY IF EXISTS "permissions_catalogo_select" ON public.permissions;

DROP POLICY IF EXISTS "admin_read_dictionary" ON public.semantic_dictionary;

DROP POLICY IF EXISTS "usage_records_medicao_so_servidor" ON public.usage_records;

DROP POLICY IF EXISTS "usage_records_sem_alteracao" ON public.usage_records;

DROP POLICY IF EXISTS "usage_records_sem_exclusao" ON public.usage_records;

DROP POLICY IF EXISTS "Admins can view audit logs" ON public.audit_log_v2;

DROP POLICY IF EXISTS "Admins inspect slack event dedupe" ON public.slack_event_dedupe;

DROP POLICY IF EXISTS "Platform admins can read pg_net smoke runs" ON public.pg_net_smoke_runs;

DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Members read workspace podcasts" ON storage.objects';
    EXECUTE 'DROP POLICY IF EXISTS "Author or admin delete workspace podcasts" ON storage.objects';
  END IF;
END $$;

DROP POLICY IF EXISTS "security_alerts_platform_admin_select" ON public.security_alerts;

DROP POLICY IF EXISTS "security_alerts_platform_admin_update" ON public.security_alerts;

DROP POLICY IF EXISTS "sem_acesso_pela_api" ON public.evento_destino;

DROP POLICY IF EXISTS "sem_acesso_pela_api" ON public.evento_entrega;

DROP POLICY IF EXISTS "sem_acesso_pela_api" ON public.evento_inbox;

DROP POLICY IF EXISTS "sem_acesso_pela_api" ON public.evento_outbox;

DROP POLICY IF EXISTS "sem_acesso_pela_api" ON public.platform_admins;

DROP POLICY IF EXISTS "sem_acesso_pela_api" ON public.rate_limit_hits;

DROP POLICY IF EXISTS "sem_acesso_pela_api" ON public.security_config;

DROP POLICY IF EXISTS "sem_acesso_pela_api" ON public.trace_events_v2;

DROP POLICY IF EXISTS "sem_acesso_pela_api" ON public.user_filter_preferences_old;

SELECT cron.unschedule('detect-slow-queries-every-15min') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'detect-slow-queries-every-15min');

SELECT cron.unschedule('reset-pg-stat-statements-weekly') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'reset-pg-stat-statements-weekly');

SELECT cron.unschedule('refresh-secrets-status-daily') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'refresh-secrets-status-daily');

SELECT cron.unschedule('test-partition-automation-monthly') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'test-partition-automation-monthly');

SELECT cron.unschedule('compute-cost-baselines-daily') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'compute-cost-baselines-daily');

SELECT cron.unschedule('detect-cost-anomalies-hourly') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'detect-cost-anomalies-hourly');

SELECT cron.unschedule('check-partition-health-daily') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'check-partition-health-daily');

SELECT cron.unschedule('enforce-budget') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'enforce-budget');

SELECT cron.unschedule('avaliar-regras-de-alerta') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'avaliar-regras-de-alerta');

SELECT cron.unschedule('resolve-alertas-parados') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'resolve-alertas-parados');

SELECT cron.unschedule('watchdog-de-cron') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'watchdog-de-cron');

SELECT cron.unschedule('lgpd-sar-deadline-check') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'lgpd-sar-deadline-check');

SELECT cron.unschedule('lgpd-review-reminders') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'lgpd-review-reminders');

DROP VIEW IF EXISTS public.audit_log_safe;

DROP FUNCTION IF EXISTS public.audit_log_v2_preencher_workspace();

DROP FUNCTION IF EXISTS public.espelhar_audit_log_na_trilha();

DROP FUNCTION IF EXISTS internal.avaliar_regras_de_alerta();

DROP FUNCTION IF EXISTS public.get_my_readonly_workspace_ids();

DROP FUNCTION IF EXISTS internal.check_partition_automation_and_alert();

DROP FUNCTION IF EXISTS public.claim_due_cadence_enrollments(integer,integer,uuid);

DROP FUNCTION IF EXISTS public.pode_fazer_deploy(uuid);

DROP FUNCTION IF EXISTS public.pode_usar_skillbook(uuid);

DROP FUNCTION IF EXISTS public.agents_exige_permissao_de_deploy();

DROP FUNCTION IF EXISTS public.hybrid_memory_search(uuid,text,extensions.vector,integer,text[]);

DROP FUNCTION IF EXISTS public.agent_traces_sem_agente();

DROP FUNCTION IF EXISTS internal.chave_de_alerta(text,text,jsonb);

DROP FUNCTION IF EXISTS internal.agrupa_alerta_repetido();

DROP FUNCTION IF EXISTS internal.resolve_alertas_parados();

DROP FUNCTION IF EXISTS internal.verifica_falhas_de_cron();

DROP FUNCTION IF EXISTS internal.audit_log_v2_hash(public.audit_log_v2);

DROP FUNCTION IF EXISTS internal.audit_log_v2_encadeia();

DROP FUNCTION IF EXISTS public.verify_audit_log_chain();

CREATE OR REPLACE FUNCTION internal.smoke_test_connections_saturation()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public', 'pg_catalog'
AS $function$ DECLARE v_run_id uuid := gen_random_uuid(); v_marker text; v_now timestamptz := now(); v_alert_id uuid; v_result jsonb; BEGIN v_marker := '__SMOKE_CONN__' || v_run_id::text; INSERT INTO internal.db_health_samples (captured_at, wal_bytes, connections_pct, top_slow_mean_ms, top_slow_preview) VALUES (v_now - interval '10 minutes', 50 * 1024 * 1024, 85, 0, v_marker), (v_now - interval '5 minutes', 50 * 1024 * 1024, 87, 0, v_marker), (v_now, 50 * 1024 * 1024, 90, 0, v_marker); IF to_regprocedure('internal.detect_health_trend_and_alert()') IS NULL THEN RAISE EXCEPTION 'detector ausente'; END IF; PERFORM internal.detect_health_trend_and_alert(); SELECT id INTO v_alert_id FROM public.security_alerts WHERE category = 'performance.connections_saturation' AND created_at >= v_now - interval '1 minute' ORDER BY created_at DESC LIMIT 1; IF v_alert_id IS NULL THEN INSERT INTO public.security_alerts (severity, category, message, metadata) VALUES ('critical', 'performance.smoke_test', 'Smoke Connections falhou: detector não gerou connections_saturation', jsonb_build_object('run_id', v_run_id, 'marker', v_marker)); v_result := jsonb_build_object('ok', false, 'reason', 'no_alert'); ELSE UPDATE public.security_alerts SET is_resolved = true, resolved_at = now(), metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object('smoke_run', v_run_id) WHERE id = v_alert_id; INSERT INTO public.security_alerts (severity, category, message, metadata, is_resolved, resolved_at) VALUES ('info', 'performance.smoke_test', 'Smoke Connections OK', jsonb_build_object('run_id', v_run_id, 'validated_alert_id', v_alert_id), true, now()); v_result := jsonb_build_object('ok', true, 'alert_id', v_alert_id); END IF; DELETE FROM internal.db_health_samples WHERE top_slow_preview = v_marker; RETURN v_result; EXCEPTION WHEN OTHERS THEN DELETE FROM internal.db_health_samples WHERE top_slow_preview = v_marker; INSERT INTO public.security_alerts (severity, category, message, metadata) VALUES ('critical', 'performance.smoke_test', 'Smoke Connections crashou: ' || SQLERRM, jsonb_build_object('run_id', v_run_id)); RETURN jsonb_build_object('ok', false, 'error', SQLERRM); END; $function$;
REVOKE ALL ON FUNCTION internal.smoke_test_connections_saturation() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION internal.smoke_test_wal_growth()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public', 'pg_catalog'
AS $function$ DECLARE v_run_id uuid := gen_random_uuid(); v_marker text; v_now timestamptz := now(); v_alert_id uuid; v_result jsonb; BEGIN v_marker := '__SMOKE_WAL__' || v_run_id::text; INSERT INTO internal.db_health_samples (captured_at, wal_bytes, connections_pct, top_slow_mean_ms, top_slow_preview) VALUES (v_now - interval '62 minutes', 100 * 1024 * 1024, 10, 0, v_marker), (v_now, 356 * 1024 * 1024, 10, 0, v_marker); IF to_regprocedure('internal.detect_health_trend_and_alert()') IS NULL THEN RAISE EXCEPTION 'detector ausente'; END IF; PERFORM internal.detect_health_trend_and_alert(); SELECT id INTO v_alert_id FROM public.security_alerts WHERE category = 'performance.wal_growth' AND created_at >= v_now - interval '1 minute' ORDER BY created_at DESC LIMIT 1; IF v_alert_id IS NULL THEN INSERT INTO public.security_alerts (severity, category, message, metadata) VALUES ('critical', 'performance.smoke_test', 'Smoke WAL falhou: detector não gerou wal_growth', jsonb_build_object('run_id', v_run_id, 'marker', v_marker)); v_result := jsonb_build_object('ok', false, 'reason', 'no_alert'); ELSE UPDATE public.security_alerts SET is_resolved = true, resolved_at = now(), metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object('smoke_run', v_run_id) WHERE id = v_alert_id; INSERT INTO public.security_alerts (severity, category, message, metadata, is_resolved, resolved_at) VALUES ('info', 'performance.smoke_test', 'Smoke WAL OK', jsonb_build_object('run_id', v_run_id, 'validated_alert_id', v_alert_id), true, now()); v_result := jsonb_build_object('ok', true, 'alert_id', v_alert_id); END IF; DELETE FROM internal.db_health_samples WHERE top_slow_preview = v_marker; RETURN v_result; EXCEPTION WHEN OTHERS THEN DELETE FROM internal.db_health_samples WHERE top_slow_preview = v_marker; INSERT INTO public.security_alerts (severity, category, message, metadata) VALUES ('critical', 'performance.smoke_test', 'Smoke WAL crashou: ' || SQLERRM, jsonb_build_object('run_id', v_run_id)); RETURN jsonb_build_object('ok', false, 'error', SQLERRM); END; $function$;
REVOKE ALL ON FUNCTION internal.smoke_test_wal_growth() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_platform_admin(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.platform_admins AS pa WHERE pa.user_id = _user_id);
$function$;
REVOKE ALL ON FUNCTION public.is_platform_admin(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_platform_admin(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.auto_assign_admin_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.workspace_id IS NULL OR NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
       SELECT 1
       FROM public.workspaces AS w
       WHERE w.id = NEW.workspace_id
         AND w.owner_id = NEW.user_id
     )
     AND NOT EXISTS (
       SELECT 1
       FROM public.user_roles AS ur
       WHERE ur.workspace_id = NEW.workspace_id
         AND ur.role_key = 'workspace_admin'
     ) THEN
    INSERT INTO public.user_roles (user_id, role_key, workspace_id, assigned_by)
    VALUES (NEW.user_id, 'workspace_admin', NEW.workspace_id, NEW.user_id)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.auto_assign_admin_role() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.auto_assign_admin_role() TO service_role;

CREATE OR REPLACE FUNCTION public.check_rate_limit_shared(p_identifier text, p_bucket text, p_window_ms integer, p_max integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_count INTEGER;
BEGIN
  IF (random() * 50) < 1 THEN
    DELETE FROM public.rate_limit_hits
     WHERE created_at < now() - interval '10 minutes';
  END IF;

  WITH inserted AS (
    INSERT INTO public.rate_limit_hits (identifier, bucket)
    SELECT p_identifier, p_bucket
    WHERE (
      SELECT count(*) FROM public.rate_limit_hits
       WHERE identifier = p_identifier
         AND bucket = p_bucket
         AND created_at > now() - make_interval(secs => p_window_ms / 1000.0)
    ) < p_max
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM inserted;

  RETURN jsonb_build_object('allowed', v_count = 1);
END $function$;
REVOKE ALL ON FUNCTION public.check_rate_limit_shared(text,text,integer,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.check_rate_limit_shared(text,text,integer,integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_slo_summary(p_window_hours integer DEFAULT 24)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'window_hours', p_window_hours,
    'generated_at', NOW(),
    'note', 'SLO tracking stub'
  ) INTO result;
  RETURN result;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_slo_summary(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_slo_summary(integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_workspace_admin(_user_id uuid, _workspace_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR _user_id IS DISTINCT FROM auth.uid()) THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.workspaces AS w
    WHERE w.id = _workspace_id AND w.owner_id = _user_id
  ) OR EXISTS (
    SELECT 1 FROM public.workspace_members AS wm
    WHERE wm.workspace_id = _workspace_id
      AND wm.user_id = _user_id
      AND wm.role IN ('owner', 'admin')
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.is_workspace_admin(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_workspace_admin(uuid,uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.log_audit_entry(p_action text, p_entity_type text, p_entity_id uuid DEFAULT NULL::uuid, p_metadata jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), p_action, p_entity_type, p_entity_id, p_entity_type, p_metadata);
END;
$function$;
REVOKE ALL ON FUNCTION public.log_audit_entry(text,text,uuid,jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.log_audit_entry(text,text,uuid,jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.promote_experiment_winner(p_experiment_id uuid, p_winner text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_workspace UUID;
  v_owner UUID;
BEGIN
  IF p_winner NOT IN ('a','b') THEN RAISE EXCEPTION 'invalid winner'; END IF;
  SELECT workspace_id, created_by INTO v_workspace, v_owner
    FROM public.prompt_experiments WHERE id = p_experiment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'experiment not found'; END IF;
  IF v_owner <> auth.uid() AND NOT is_workspace_admin(auth.uid(), v_workspace) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  UPDATE public.prompt_experiments
    SET winner = p_winner, status = 'completed', ended_at = now()
    WHERE id = p_experiment_id;
  RETURN jsonb_build_object('experiment_id', p_experiment_id, 'winner', p_winner, 'status', 'completed');
END $function$;
REVOKE ALL ON FUNCTION public.promote_experiment_winner(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.promote_experiment_winner(uuid,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.read_skillbook(p_agent_id uuid, p_min_confidence numeric DEFAULT 0.5, p_limit integer DEFAULT 8)
 RETURNS TABLE(skill_name text, pattern text, description text, confidence numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT s.skill_name, s.pattern, s.description, s.confidence
  FROM public.agent_skills s
  WHERE s.agent_id = p_agent_id
    AND s.skill_name IS NOT NULL
    AND coalesce(s.confidence, 0) >= coalesce(p_min_confidence, 0.5)
  ORDER BY s.confidence DESC NULLS LAST, s.updated_at DESC NULLS LAST
  LIMIT greatest(1, least(coalesce(p_limit, 8), 25));
$function$;
REVOKE ALL ON FUNCTION public.read_skillbook(uuid,numeric,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.read_skillbook(uuid,numeric,integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.rotate_workspace_secret(p_secret_id uuid, p_value text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  _workspace_id uuid;
BEGIN
  IF p_value IS NULL OR length(trim(p_value)) = 0 THEN
    RAISE EXCEPTION 'valor vazio';
  END IF;

  SELECT s.workspace_id INTO _workspace_id
    FROM public.workspace_secrets s
   WHERE s.id = p_secret_id;

  IF _workspace_id IS NULL THEN
    RAISE EXCEPTION 'segredo inexistente';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members m
     WHERE m.workspace_id = _workspace_id
       AND m.user_id = auth.uid()
       AND m.role IN ('owner', 'admin')
  ) THEN
    RAISE EXCEPTION 'sem permissao para girar este segredo'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.workspace_secrets
     SET encrypted_value = trim(p_value),
         updated_at = now(),
         version = COALESCE(version, 1) + 1
   WHERE id = p_secret_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.rotate_workspace_secret(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rotate_workspace_secret(uuid,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.workspace_secret_value(p_workspace_id uuid, p_key_name text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  _value text;
BEGIN
  IF p_workspace_id IS NULL OR p_key_name IS NULL OR length(p_key_name) = 0 THEN
    RETURN NULL;
  END IF;

  SELECT s.encrypted_value
    INTO _value
    FROM public.workspace_secrets s
   WHERE s.workspace_id = p_workspace_id
     AND s.key_name = p_key_name
   ORDER BY s.updated_at DESC NULLS LAST
   LIMIT 1;

  RETURN NULLIF(_value, '');
END;
$function$;
REVOKE ALL ON FUNCTION public.workspace_secret_value(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.workspace_secret_value(uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.eventos_despachar_cron()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_base   text := NULLIF(current_setting('app.settings.supabase_url', true), '');
  v_secret text := NULLIF(current_setting('app.settings.eventos_cron_secret', true), '');
BEGIN
  IF v_base IS NULL OR v_secret IS NULL THEN
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := rtrim(v_base, '/') || '/functions/v1/eventos-despachante',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
EXCEPTION WHEN OTHERS THEN
  -- Best-effort: o proximo minuto tenta de novo, e a entrega ficou reservada no banco.
  RAISE WARNING 'eventos_despachar_cron falhou (best-effort): %', SQLERRM;
END;
$function$;
REVOKE ALL ON FUNCTION public.eventos_despachar_cron() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.eventos_despachar_cron() TO service_role;

CREATE OR REPLACE FUNCTION public.claim_due_cadence_enrollments(p_limit integer DEFAULT 50, p_lease_minutes integer DEFAULT 10)
 RETURNS TABLE(id uuid, workspace_id uuid, cadence_id uuid, deal_id uuid, contact_id uuid, current_step integer, attempts integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT e.id
    FROM public.crm_cadence_enrollments e
    JOIN public.crm_cadences c ON c.id = e.cadence_id
    WHERE e.status = 'active'
      AND e.next_run_at <= now()
      AND c.is_active
      AND c.deleted_at IS NULL
    ORDER BY e.next_run_at
    LIMIT GREATEST(p_limit, 0)
    FOR UPDATE OF e SKIP LOCKED
  )
  UPDATE public.crm_cadence_enrollments AS e
  SET next_run_at = now() + make_interval(mins => GREATEST(p_lease_minutes, 1)),
      attempts = e.attempts + 1
  FROM due
  WHERE e.id = due.id
  RETURNING e.id, e.workspace_id, e.cadence_id, e.deal_id, e.contact_id,
            e.current_step, e.attempts;
END;
$function$;
REVOKE ALL ON FUNCTION public.claim_due_cadence_enrollments(integer,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_due_cadence_enrollments(integer,integer) TO service_role;

CREATE OR REPLACE FUNCTION public.audit_trigger_fn()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  ws_id UUID;
  row_id TEXT;
BEGIN
  -- Sem sessão (job, migration, service_role sem claim de usuário) não há autor
  -- a registrar: `user_id` é NOT NULL nas duas trilhas.
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    ws_id := COALESCE((to_jsonb(OLD))->>'workspace_id', NULL)::UUID;
    row_id := (to_jsonb(OLD))->>'id';
  ELSE
    ws_id := COALESCE((to_jsonb(NEW))->>'workspace_id', NULL)::UUID;
    row_id := (to_jsonb(NEW))->>'id';
  END IF;

  -- `resource_type` é NOT NULL na trilha: sem ele o INSERT quebra a auditoria em vez
  -- de gravá-la, e o trigger derruba a transação da tabela auditada.
  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (
    auth.uid(),
    TG_OP || '.' || TG_TABLE_NAME,
    TG_TABLE_NAME,
    TG_TABLE_NAME,
    row_id,
    jsonb_build_object(
      'workspace_id', ws_id,
      'old_value', CASE TG_OP WHEN 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
      'new_value', CASE TG_OP WHEN 'DELETE' THEN NULL ELSE to_jsonb(NEW) END
    )
  );
  RETURN COALESCE(NEW, OLD);
END;
$function$;
REVOKE ALL ON FUNCTION public.audit_trigger_fn() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.audit_trigger_fn() TO service_role;

CREATE OR REPLACE FUNCTION public.detect_cost_anomalies()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_alerts INTEGER := 0;
  v_hour INTEGER := EXTRACT(HOUR FROM now())::int;
  v_dow INTEGER := EXTRACT(DOW FROM now())::int;
  v_uid UUID := auth.uid();
  r RECORD;
  v_z NUMERIC;
  v_severity TEXT;
BEGIN
  FOR r IN
    SELECT
      a.workspace_id,
      a.id AS agent_id,
      a.name AS agent_name,
      SUM(t.cost_usd) AS observed
    FROM public.agent_traces t
    JOIN public.agents a ON a.id = t.agent_id
    WHERE t.created_at >= now() - interval '1 hour'
      AND t.cost_usd IS NOT NULL
      AND a.workspace_id IS NOT NULL
      AND (v_uid IS NULL OR a.workspace_id IN (SELECT public.get_user_workspace_ids(v_uid)))
    GROUP BY a.workspace_id, a.id, a.name
    HAVING SUM(t.cost_usd) > 0.10
  LOOP
    -- find baseline for this agent
    SELECT
      CASE WHEN cb.stddev_cost_usd > 0
        THEN (r.observed - cb.avg_cost_usd) / cb.stddev_cost_usd
        ELSE 0
      END,
      cb.avg_cost_usd
    INTO v_z, r.observed
    FROM public.cost_baselines cb
    WHERE cb.workspace_id = r.workspace_id
      AND cb.scope = 'agent'
      AND cb.scope_id = r.agent_id::text
      AND cb.hour_of_day = v_hour
      AND cb.day_of_week = v_dow
      AND cb.sample_count >= 3
    LIMIT 1;

    IF v_z IS NULL OR v_z < 2 THEN CONTINUE; END IF;

    v_severity := CASE WHEN v_z >= 3 THEN 'critical' WHEN v_z >= 2 THEN 'warning' ELSE 'info' END;

    -- Avoid duplicate alerts within 1 hour
    IF EXISTS (
      SELECT 1 FROM public.cost_alerts
      WHERE workspace_id = r.workspace_id
        AND scope = 'agent'
        AND scope_id = r.agent_id::text
        AND triggered_at >= now() - interval '1 hour'
    ) THEN CONTINUE; END IF;

    INSERT INTO public.cost_alerts (workspace_id, scope, scope_id, scope_label, observed_cost_usd, baseline_cost_usd, z_score, severity)
    VALUES (r.workspace_id, 'agent', r.agent_id::text, r.agent_name, r.observed,
            (SELECT avg_cost_usd FROM public.cost_baselines WHERE workspace_id = r.workspace_id AND scope='agent' AND scope_id=r.agent_id::text AND hour_of_day=v_hour AND day_of_week=v_dow LIMIT 1),
            v_z, v_severity);
    v_alerts := v_alerts + 1;
  END LOOP;

  RETURN jsonb_build_object('alerts_created', v_alerts, 'checked_at', now());
END;
$function$;
REVOKE ALL ON FUNCTION public.detect_cost_anomalies() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.detect_cost_anomalies() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.hybrid_search(p_query_embedding extensions.vector, p_query_text text, p_collection_ids uuid[] DEFAULT NULL::uuid[], p_top_k integer DEFAULT 10, p_rrf_k integer DEFAULT 60)
 RETURNS TABLE(chunk_id uuid, content text, document_id uuid, collection_id uuid, parent_chunk_id uuid, vector_score double precision, bm25_score double precision, rrf_score double precision, metadata jsonb)
 LANGUAGE plpgsql
AS $function$
BEGIN
  RETURN QUERY
  WITH
  -- Vector search (semantic)
  vector_results AS (
    SELECT c.id, c.content, c.document_id, c.collection_id, c.parent_chunk_id, c.metadata,
           1 - (c.embedding <=> p_query_embedding) AS score,
           ROW_NUMBER() OVER (ORDER BY c.embedding <=> p_query_embedding) AS rank
    FROM public.chunks c
    WHERE c.embedding IS NOT NULL
      AND c.chunk_level = 'child'
      AND (p_collection_ids IS NULL OR c.collection_id = ANY(p_collection_ids))
    ORDER BY c.embedding <=> p_query_embedding
    LIMIT p_top_k * 3
  ),
  -- BM25 search (keyword)
  bm25_results AS (
    SELECT c.id, c.content, c.document_id, c.collection_id, c.parent_chunk_id, c.metadata,
           ts_rank_cd(c.bm25_tsvector, plainto_tsquery('portuguese', p_query_text)) AS score,
           ROW_NUMBER() OVER (ORDER BY ts_rank_cd(c.bm25_tsvector, plainto_tsquery('portuguese', p_query_text)) DESC) AS rank
    FROM public.chunks c
    WHERE c.bm25_tsvector @@ plainto_tsquery('portuguese', p_query_text)
      AND c.chunk_level = 'child'
      AND (p_collection_ids IS NULL OR c.collection_id = ANY(p_collection_ids))
    ORDER BY score DESC
    LIMIT p_top_k * 3
  ),
  -- RRF fusion
  fused AS (
    SELECT
      COALESCE(v.id, b.id) AS id,
      COALESCE(v.content, b.content) AS content,
      COALESCE(v.document_id, b.document_id) AS document_id,
      COALESCE(v.collection_id, b.collection_id) AS collection_id,
      COALESCE(v.parent_chunk_id, b.parent_chunk_id) AS parent_chunk_id,
      COALESCE(v.metadata, b.metadata) AS metadata,
      COALESCE(v.score, 0) AS v_score,
      COALESCE(b.score, 0) AS b_score,
      COALESCE(1.0 / (p_rrf_k + v.rank), 0) + COALESCE(1.0 / (p_rrf_k + b.rank), 0) AS rrf
    FROM vector_results v
    FULL OUTER JOIN bm25_results b ON v.id = b.id
  )
  SELECT
    f.id AS chunk_id,
    f.content,
    f.document_id,
    f.collection_id,
    f.parent_chunk_id,
    f.v_score AS vector_score,
    f.b_score AS bm25_score,
    f.rrf AS rrf_score,
    f.metadata
  FROM fused f
  ORDER BY f.rrf DESC
  LIMIT p_top_k;
END;
$function$;
REVOKE ALL ON FUNCTION public.hybrid_search(extensions.vector,text,uuid[],integer,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hybrid_search(extensions.vector,text,uuid[],integer,integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.learn_agent_skill(p_agent_id uuid, p_skill_name text, p_description text, p_pattern text, p_workspace_id uuid DEFAULT NULL::uuid, p_user_id uuid DEFAULT NULL::uuid, p_trace_id uuid DEFAULT NULL::uuid)
 RETURNS public.agent_skills
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_name text := btrim(coalesce(p_skill_name, ''));
  v_row public.agent_skills;
  v_workspace uuid;
  v_user uuid;
  v_agent_workspace uuid;
  v_agent_owner uuid;
BEGIN
  IF p_agent_id IS NULL OR v_name = '' THEN
    RAISE EXCEPTION 'agent_id e skill_name sÃ£o obrigatÃ³rios'
      USING ERRCODE = '22023';
  END IF;

  IF current_setting('request.jwt.claim.role', true) = 'service_role' THEN
    v_workspace := p_workspace_id;
    v_user := p_user_id;
  ELSE
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'learn_agent_skill exige sessao autenticada'
        USING ERRCODE = '42501';
    END IF;

    SELECT a.workspace_id, a.user_id
      INTO v_agent_workspace, v_agent_owner
    FROM public.agents AS a
    WHERE a.id = p_agent_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'agente inexistente' USING ERRCODE = '22023';
    END IF;

    IF v_agent_workspace IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.workspace_members AS wm
        WHERE wm.workspace_id = v_agent_workspace
          AND wm.user_id = auth.uid()
      ) THEN
        RAISE EXCEPTION 'agente fora do workspace do usuario'
          USING ERRCODE = '42501';
      END IF;
    ELSIF v_agent_owner IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'agente sem workspace e de outro usuario'
        USING ERRCODE = '42501';
    END IF;

    v_workspace := v_agent_workspace;
    v_user := auth.uid();
  END IF;

  INSERT INTO public.agent_skills AS s (
    agent_id, workspace_id, user_id, skill_name, description, pattern,
    success_count, failure_count, confidence, source_trace_id
  ) VALUES (
    p_agent_id, v_workspace, v_user, left(v_name, 200),
    left(coalesce(p_description, ''), 2000), left(coalesce(p_pattern, ''), 4000),
    1, 0, 0.6, p_trace_id
  )
  ON CONFLICT (agent_id, skill_name) DO UPDATE
  SET success_count = coalesce(s.success_count, 0) + 1,
      confidence = (coalesce(s.success_count, 0) + 1)::numeric
                   / (coalesce(s.success_count, 0) + 1 + coalesce(s.failure_count, 0)),
      description = coalesce(nullif(s.description, ''), excluded.description),
      pattern = coalesce(nullif(s.pattern, ''), excluded.pattern),
      updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$function$;
REVOKE ALL ON FUNCTION public.learn_agent_skill(uuid,text,text,text,uuid,uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.learn_agent_skill(uuid,text,text,text,uuid,uuid,uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.notify_slack_on_agent_run()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'net', 'pg_catalog'
AS $function$
DECLARE
  v_base text := NULLIF(current_setting('app.settings.supabase_url', true), '');
  v_secret text := NULLIF(current_setting('app.settings.slack_notify_secret', true), '');
  v_status text;
  v_workspace uuid;
  v_agent uuid;
  v_duration int;
  v_cost numeric;
  v_error text;
  v_bucket text := 'user';
BEGIN  IF TG_TABLE_NAME = 'traces' THEN
    IF NEW.status IS DISTINCT FROM 'error' THEN
      RETURN NEW;
    END IF;
    -- `traces` é gravada via service_role (telemetria), não por usuário final:
    -- o balde mais apertado evita que notificações de job consumam o de usuário.
    v_bucket := 'service';
    v_status := 'failure';
    v_agent := NEW.agent_id;
    v_duration := CASE
      WHEN NEW.end_time IS NOT NULL
        THEN ROUND(EXTRACT(EPOCH FROM (NEW.end_time - NEW.start_time)) * 1000)::int
      ELSE NULL
    END;
    v_error := NULL;
  ELSE
    IF NEW.event IS NULL OR NEW.event NOT IN ('run_completed', 'run_failed') THEN
      RETURN NEW;
    END IF;
    v_status := CASE WHEN NEW.event = 'run_failed' THEN 'failure' ELSE 'success' END;
    v_agent := NEW.agent_id;
    v_duration := NEW.latency_ms;
    v_cost := NEW.cost_usd;
    v_error := CASE
      WHEN v_status = 'failure'
        THEN left(COALESCE(NEW.metadata->>'error', NEW.output::text, 'erro na execucao'), 2000)
      ELSE NULL
    END;
  END IF;

  IF v_agent IS NULL OR v_base IS NULL OR v_secret IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT a.workspace_id INTO v_workspace FROM public.agents a WHERE a.id = v_agent LIMIT 1;
  IF v_workspace IS NULL THEN
    RETURN NEW;
  END IF;

  PERFORM net.http_post(
    url := rtrim(v_base, '/') || '/functions/v1/slack-agent-notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-slack-notify-secret', v_secret,
      'x-rate-limit-bucket', v_bucket
    ),
    body := jsonb_build_object(
      'agent_id', v_agent,
      'workspace_id', v_workspace,
      'status', v_status,
      'duration_ms', v_duration,
      'cost_usd', v_cost,
      'trace_id', CASE WHEN TG_TABLE_NAME = 'traces' THEN NEW.trace_id ELSE NEW.session_id END,
      'error', v_error
    ),
    timeout_milliseconds := 5000
  );

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'notify_slack_on_agent_run falhou (best-effort): %', SQLERRM;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.notify_slack_on_agent_run() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.notify_slack_on_agent_run() TO service_role;

CREATE OR REPLACE FUNCTION public.record_dr_step(p_drill_id uuid, p_step text, p_status text, p_metadata jsonb DEFAULT '{}'::jsonb, p_error text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id UUID;
  v_drill_status TEXT;
  -- Whitelist de steps válidos (impede injeção via p_step)
  v_valid_steps TEXT[] := ARRAY['isolate','restore','validate','snapshot',
                                'restore_started','restore_completed','backup'];
BEGIN
  -- Validação: p_step deve estar na whitelist
  IF NOT p_step = ANY(v_valid_steps) THEN
    RAISE EXCEPTION 'Invalid step name: "%". Allowed: %', p_step, v_valid_steps;
  END IF;

  -- Validação: p_status deve ser válido
  IF NOT p_status = ANY(ARRAY['started','succeeded','failed','skipped']) THEN
    RAISE EXCEPTION 'Invalid step status: "%"', p_status;
  END IF;

  INSERT INTO public.dr_restore_logs(drill_id, step, status, ended_at, error_message, metadata)
  VALUES (p_drill_id, p_step, p_status,
          CASE WHEN p_status IN ('succeeded','failed','skipped') THEN now() ELSE NULL END,
          p_error, p_metadata)
  RETURNING id INTO v_id;

  -- Advance drill status based on step (usando CASE, não IF dinâmico)
  v_drill_status := CASE p_step
    WHEN 'isolate' THEN 'restoring'
    WHEN 'restore' THEN 'restoring'
    WHEN 'validate' THEN 'validating'
    ELSE NULL
  END;

  IF v_drill_status IS NOT NULL AND p_status = 'started' THEN
    UPDATE public.dr_drills SET status = v_drill_status WHERE id = p_drill_id;
  END IF;

  RETURN v_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.record_dr_step(uuid,text,text,jsonb,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_dr_step(uuid,text,text,jsonb,text) TO service_role;

CREATE OR REPLACE FUNCTION public.trg_openclaw_whatsapp_autoreply()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_auto BOOLEAN;
  v_agent UUID;
  v_url TEXT;
  v_token TEXT;
BEGIN
  IF NEW.direction <> 'inbound' THEN
    RETURN NEW;
  END IF;
  SELECT i.auto_reply, i.agent_id
    INTO v_auto, v_agent
  FROM public.openclaw_whatsapp_instances i
  WHERE i.id = NEW.instance_id;
  IF COALESCE(v_auto, false) = false OR v_agent IS NULL THEN
    RETURN NEW;
  END IF;
  v_url := 'https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/whatsapp-router';
  v_token := current_setting('app.whatsapp_router_token', true);
  -- fire-and-forget; token opcional se GUC nao estiver setada (EF valida)
  PERFORM net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Router-Token', COALESCE(v_token, '')
    ),
    body := jsonb_build_object('message_id', NEW.id)
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- nunca bloquear insert por falha de rota
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.trg_openclaw_whatsapp_autoreply() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.trg_openclaw_whatsapp_autoreply() TO service_role;

CREATE OR REPLACE FUNCTION public.record_agent_skill_outcome(p_agent_id uuid, p_skill_name text, p_success boolean)
 RETURNS public.agent_skills
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_row public.agent_skills;
BEGIN
  UPDATE public.agent_skills s
  SET success_count = coalesce(s.success_count, 0) + CASE WHEN p_success THEN 1 ELSE 0 END,
      failure_count = coalesce(s.failure_count, 0) + CASE WHEN p_success THEN 0 ELSE 1 END,
      confidence = (coalesce(s.success_count, 0) + CASE WHEN p_success THEN 1 ELSE 0 END)::numeric
                   / nullif(
                       coalesce(s.success_count, 0) + CASE WHEN p_success THEN 1 ELSE 0 END
                       + coalesce(s.failure_count, 0) + CASE WHEN p_success THEN 0 ELSE 1 END, 0),
      updated_at = now()
  WHERE s.agent_id = p_agent_id
    AND s.skill_name = btrim(coalesce(p_skill_name, ''))
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$function$;
REVOKE ALL ON FUNCTION public.record_agent_skill_outcome(uuid,text,boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_agent_skill_outcome(uuid,text,boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.check_budget(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_budget public.workspace_budgets%ROWTYPE;
  v_monthly_spend NUMERIC := 0;
  v_daily_spend NUMERIC := 0;
  v_monthly_pct NUMERIC := 0;
  v_daily_pct NUMERIC := 0;
  v_allowed BOOLEAN := true;
  v_reason TEXT := NULL;
  v_warning BOOLEAN := false;
BEGIN
  -- Escopo: usuario autenticado so consulta workspace do qual e membro.
  -- service_role (auth.uid() NULL) segue sem restricao — e o caller do gateway.
  IF auth.uid() IS NOT NULL
     AND p_workspace_id NOT IN (SELECT public.get_user_workspace_ids(auth.uid())) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT * INTO v_budget FROM public.workspace_budgets WHERE workspace_id = p_workspace_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', true, 'configured', false);
  END IF;

  SELECT COALESCE(SUM(t.cost_usd), 0) INTO v_monthly_spend
    FROM public.agent_traces t JOIN public.agents a ON a.id = t.agent_id
    WHERE a.workspace_id = p_workspace_id AND t.created_at >= date_trunc('month', now()) AND t.cost_usd IS NOT NULL;
  SELECT COALESCE(SUM(t.cost_usd), 0) INTO v_daily_spend
    FROM public.agent_traces t JOIN public.agents a ON a.id = t.agent_id
    WHERE a.workspace_id = p_workspace_id AND t.created_at >= date_trunc('day', now()) AND t.cost_usd IS NOT NULL;

  IF v_budget.monthly_limit_usd IS NOT NULL AND v_budget.monthly_limit_usd > 0 THEN
    v_monthly_pct := ROUND((v_monthly_spend / v_budget.monthly_limit_usd) * 100, 2);
  END IF;
  IF v_budget.daily_limit_usd IS NOT NULL AND v_budget.daily_limit_usd > 0 THEN
    v_daily_pct := ROUND((v_daily_spend / v_budget.daily_limit_usd) * 100, 2);
  END IF;

  IF v_budget.hard_stop THEN
    IF v_budget.monthly_limit_usd IS NOT NULL AND v_monthly_spend >= v_budget.monthly_limit_usd THEN
      v_allowed := false; v_reason := 'monthly_limit_exceeded';
    ELSIF v_budget.daily_limit_usd IS NOT NULL AND v_daily_spend >= v_budget.daily_limit_usd THEN
      v_allowed := false; v_reason := 'daily_limit_exceeded';
    END IF;
  END IF;

  IF v_monthly_pct >= v_budget.soft_threshold_pct OR v_daily_pct >= v_budget.soft_threshold_pct THEN
    v_warning := true;
  END IF;

  RETURN jsonb_build_object(
    'allowed', v_allowed,
    'configured', true,
    'reason', v_reason,
    'warning', v_warning,
    'hard_stop', v_budget.hard_stop,
    'monthly_spend', v_monthly_spend,
    'monthly_limit', v_budget.monthly_limit_usd,
    'monthly_pct', v_monthly_pct,
    'daily_spend', v_daily_spend,
    'daily_limit', v_budget.daily_limit_usd,
    'daily_pct', v_daily_pct,
    'soft_threshold_pct', v_budget.soft_threshold_pct
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.check_budget(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.check_budget(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.user_has_permission(p_user_id uuid, p_workspace_id uuid, p_permission_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL OR p_permission_key IS NULL THEN
    RETURN false;
  END IF;

  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR (
       p_user_id IS DISTINCT FROM auth.uid()
       AND NOT public.is_workspace_admin(auth.uid(), p_workspace_id)
     )) THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.user_roles AS ur
    JOIN public.roles AS r
      ON r.workspace_id = ur.workspace_id AND r.key = ur.role_key
    JOIN public.role_permissions AS rp ON rp.role_id = r.id
    JOIN public.permissions AS p ON p.id = rp.permission_id
    WHERE ur.user_id = p_user_id
      AND ur.workspace_id = p_workspace_id
      AND p.key = p_permission_key
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.user_has_permission(uuid,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.user_has_permission(uuid,uuid,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.lgpd_check_sar_deadlines()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_sar RECORD;
    v_days_remaining INTEGER;
BEGIN
    FOR v_sar IN
        SELECT dsr.id, dsr.user_id, dsr.workspace_id, dsr.request_type,
               dsr.deadline_at, dsr.status
        FROM public.data_subject_requests dsr
        WHERE dsr.status = 'processing'
          AND dsr.deadline_at <= (now() + interval '2 days')
    LOOP
        v_days_remaining := (v_sar.deadline_at - now())::integer;

        INSERT INTO public.alerts (
            workspace_id, title, description, severity, category, is_resolved, metadata
        ) VALUES (
            v_sar.workspace_id,
            'LGPD SAR: prazo crítico',
            format(
                'Solicitação de direito do titular (tipo: %s) está com prazo de ' ||
                'resposta em %s dia(s). prazo final: %s',
                v_sar.request_type,
                v_days_remaining,
                v_sar.deadline_at::date
            ),
            CASE WHEN v_days_remaining <= 0 THEN 'critical' ELSE 'high' END,
            'lgpd',
            false,
            jsonb_build_object(
                'sar_id', v_sar.id,
                'user_id', v_sar.user_id,
                'request_type', v_sar.request_type,
                'deadline_at', v_sar.deadline_at
            )
        ) ON CONFLICT DO NOTHING;
    END LOOP;
END;
$function$;
REVOKE ALL ON FUNCTION public.lgpd_check_sar_deadlines() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lgpd_check_sar_deadlines() TO service_role;

CREATE OR REPLACE FUNCTION public.lgpd_send_review_reminders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_register RECORD;
    v_workspace RECORD;
    v_days_until_due INTEGER;
BEGIN
    -- Para cada registro de processamento com review devido em <= 7 dias
    FOR v_register IN
        SELECT dpr.id, dpr.workspace_id, dpr.data_category,
               dpr.data_type, dpr.next_review_due,
               dpr.risk_level, dpr.processing_purpose
        FROM public.data_processing_register dpr
        WHERE dpr.next_review_due IS NOT NULL
          AND dpr.next_review_due <= (now() + interval '7 days')
          AND dpr.next_review_due > now()
    LOOP
        -- Notifica admins do workspace (via lgpd_settings)
        FOR v_workspace IN
            SELECT ls.dpo_email, ls.workspace_id, ls.dpo_name
            FROM public.lgpd_settings ls
            WHERE ls.workspace_id = v_register.workspace_id
              AND ls.dpo_email IS NOT NULL
        LOOP
            -- Insere alert para DPO (vai para a tabela alerts)
            BEGIN
                INSERT INTO public.alerts (
                    workspace_id, title, description, severity, category,
                    is_resolved, metadata
                ) VALUES (
                    v_workspace.workspace_id,
                    'LGPD: Revisão de tratamento pendente',
                    format(
                        'O registro de tratamento "%s" (categoria: %s, finalidade: %s, risco: %s) ' ||
                        'precisa ser revisado até %s. Acesse o módulo LGPD para atualizar.',
                        v_register.data_type,
                        v_register.data_category,
                        v_register.processing_purpose,
                        v_register.risk_level,
                        v_register.next_review_due::date
                    ),
                    CASE v_register.risk_level WHEN 'critical' THEN 'critical'
                                               WHEN 'high' THEN 'high'
                                               ELSE 'medium' END,
                    'lgpd',
                    false,
                    jsonb_build_object(
                        'register_id', v_register.id,
                        'due_date', v_register.next_review_due,
                        'dpo_email', v_workspace.dpo_email
                    )
                );
            EXCEPTION WHEN OTHERS THEN
                -- Não bloqueia o cron se a notificação falhar
                RAISE NOTICE 'Failed to send LGPD review reminder: %', SQLERRM;
            END;
        END LOOP;
    END LOOP;
END;
$function$;
REVOKE ALL ON FUNCTION public.lgpd_send_review_reminders() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lgpd_send_review_reminders() TO service_role;

CREATE OR REPLACE FUNCTION internal.test_partition_automation()
 RETURNS TABLE(test_name text, passed boolean, details text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'internal'
AS $function$ DECLARE v_test_month date; v_partition_name text; v_rls_enabled boolean; v_policy_count int; v_grant_count int; v_parent text; BEGIN v_test_month := date_trunc('month', now() + interval '12 months')::date; PERFORM internal.ensure_monthly_partitions(); FOR v_parent IN SELECT unnest(ARRAY['agent_traces', 'audit_log_v2', 'trace_events_v2']) LOOP v_partition_name := v_parent || '_' || to_char(v_test_month, 'YYYY_MM'); test_name := format('[%s] partição %s existe', v_parent, v_partition_name); passed := EXISTS( SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = v_partition_name ); details := CASE WHEN passed THEN 'OK' ELSE 'FALTANDO' END; RETURN NEXT; IF NOT passed THEN CONTINUE; END IF; SELECT c.relrowsecurity INTO v_rls_enabled FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = v_partition_name; test_name := format('[%s] RLS habilitado em %s', v_parent, v_partition_name); passed := COALESCE(v_rls_enabled, false); details := CASE WHEN passed THEN 'RLS ON' ELSE 'RLS OFF - VAZAMENTO!' END; RETURN NEXT; SELECT count(*) INTO v_policy_count FROM pg_policies WHERE schemaname = 'public' AND tablename = v_partition_name; test_name := format('[%s] políticas em %s', v_parent, v_partition_name); passed := v_policy_count >= 1; details := format('%s políticas', v_policy_count); RETURN NEXT; SELECT count(*) INTO v_grant_count FROM information_schema.role_table_grants WHERE table_schema = 'public' AND table_name = v_partition_name AND grantee = 'service_role'; test_name := format('[%s] grants service_role em %s', v_parent, v_partition_name); passed := v_grant_count >= 1; details := format('%s grants', v_grant_count); RETURN NEXT; END LOOP; END; $function$;
REVOKE ALL ON FUNCTION internal.test_partition_automation() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION internal.test_partition_automation() TO service_role;

CREATE OR REPLACE FUNCTION public.hybrid_search_notebook(p_query text, p_notebook_id uuid, p_query_embedding extensions.vector DEFAULT NULL::extensions.vector, p_limit integer DEFAULT 15)
 RETURNS TABLE(chunk_id uuid, document_id uuid, document_title text, content text, bm25_score double precision, vector_score double precision, rrf_score double precision, metadata jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  WITH k AS (SELECT 60::float AS rrf_k),
  allowed AS (
    SELECT col.id AS collection_id, col.knowledge_base_id
    FROM public.collections col
    JOIN public.knowledge_bases kb ON kb.id = col.knowledge_base_id
    WHERE kb.workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))
      AND (p_notebook_id IS NULL OR col.knowledge_base_id = p_notebook_id)
  ),
  bm25 AS (
    SELECT c.id AS chunk_id, c.document_id, c.content, c.metadata,
           ts_rank(to_tsvector('portuguese', c.content),
                   plainto_tsquery('portuguese', p_query))::float AS score,
           ROW_NUMBER() OVER (
             ORDER BY ts_rank(to_tsvector('portuguese', c.content),
                              plainto_tsquery('portuguese', p_query)) DESC
           ) AS rn
    FROM public.chunks c
    JOIN public.documents d ON d.id = c.document_id
    JOIN allowed a ON a.collection_id = d.collection_id
    WHERE c.embedding_status = 'done'
      AND to_tsvector('portuguese', c.content)
          @@ plainto_tsquery('portuguese', p_query)
    LIMIT p_limit * 5
  ),
  sem AS (
    SELECT c.id AS chunk_id, c.document_id, c.content, c.metadata,
           (1 - (c.embedding <=> p_query_embedding))::float AS score,
           ROW_NUMBER() OVER (ORDER BY c.embedding <=> p_query_embedding) AS rn
    FROM public.chunks c
    JOIN public.documents d ON d.id = c.document_id
    JOIN allowed a ON a.collection_id = d.collection_id
    WHERE p_query_embedding IS NOT NULL
      AND c.embedding IS NOT NULL
      AND c.embedding_status = 'done'
    LIMIT p_limit * 5
  ),
  fused AS (
    SELECT
      COALESCE(b.chunk_id, s.chunk_id) AS chunk_id,
      COALESCE(b.document_id, s.document_id) AS document_id,
      COALESCE(b.content, s.content) AS content,
      COALESCE(b.metadata, s.metadata) AS metadata,
      COALESCE(b.score, 0)::float AS bm25_score,
      COALESCE(s.score, 0)::float AS vector_score,
      (
        COALESCE(1.0 / (k.rrf_k + b.rn), 0)
        + COALESCE(1.0 / (k.rrf_k + s.rn), 0)
      )::float AS rrf_score
    FROM bm25 b
    FULL OUTER JOIN sem s ON s.chunk_id = b.chunk_id
    CROSS JOIN k
  )
  SELECT f.chunk_id, f.document_id, d.title, f.content,
         f.bm25_score, f.vector_score, f.rrf_score, f.metadata
  FROM fused f
  LEFT JOIN public.documents d ON d.id = f.document_id
  ORDER BY f.rrf_score DESC
  LIMIT p_limit;
$function$;
REVOKE ALL ON FUNCTION public.hybrid_search_notebook(text,uuid,extensions.vector,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hybrid_search_notebook(text,uuid,extensions.vector,integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.hybrid_search(query_text text, query_embedding extensions.vector, match_count integer DEFAULT 10, bm25_weight double precision DEFAULT 0.3, semantic_weight double precision DEFAULT 0.7, filter_kb_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(chunk_id uuid, content text, document_id uuid, bm25_rank double precision, semantic_rank double precision, rrf_score double precision, metadata jsonb)
 LANGUAGE plpgsql
AS $function$
DECLARE
  k CONSTANT INT := 60; -- RRF constant
  fetch_count INT := match_count * 5; -- Over-fetch for better fusion
BEGIN
  RETURN QUERY
  WITH
  -- BM25 full-text search
  bm25_results AS (
    SELECT c.id, c.content, c.document_id, c.metadata,
      ts_rank_cd(c.search_vector, plainto_tsquery('portuguese', query_text)) AS rank,
      ROW_NUMBER() OVER (ORDER BY ts_rank_cd(c.search_vector, plainto_tsquery('portuguese', query_text)) DESC) AS rn
    FROM public.chunks c
    JOIN public.documents d ON c.document_id = d.id
    JOIN public.collections col ON d.collection_id = col.id
    WHERE c.search_vector @@ plainto_tsquery('portuguese', query_text)
      AND c.embedding_status = 'done'
      AND (filter_kb_id IS NULL OR col.knowledge_base_id = filter_kb_id)
    ORDER BY rank DESC
    LIMIT fetch_count
  ),
  -- Semantic vector search
  semantic_results AS (
    SELECT c.id, c.content, c.document_id, c.metadata,
      1 - (c.embedding <=> query_embedding) AS rank,
      ROW_NUMBER() OVER (ORDER BY c.embedding <=> query_embedding) AS rn
    FROM public.chunks c
    JOIN public.documents d ON c.document_id = d.id
    JOIN public.collections col ON d.collection_id = col.id
    WHERE c.embedding IS NOT NULL
      AND c.embedding_status = 'done'
      AND (filter_kb_id IS NULL OR col.knowledge_base_id = filter_kb_id)
    ORDER BY c.embedding <=> query_embedding
    LIMIT fetch_count
  ),
  -- Reciprocal Rank Fusion
  combined AS (
    SELECT
      COALESCE(b.id, s.id) AS id,
      COALESCE(b.content, s.content) AS content,
      COALESCE(b.document_id, s.document_id) AS document_id,
      COALESCE(b.metadata, s.metadata) AS metadata,
      COALESCE(b.rank, 0) AS bm25_r,
      COALESCE(s.rank, 0) AS sem_r,
      bm25_weight * (1.0 / (k + COALESCE(b.rn, fetch_count))) +
      semantic_weight * (1.0 / (k + COALESCE(s.rn, fetch_count))) AS score
    FROM bm25_results b
    FULL OUTER JOIN semantic_results s ON b.id = s.id
  )
  SELECT c.id, c.content, c.document_id, c.bm25_r, c.sem_r, c.score, c.metadata
  FROM combined c
  ORDER BY c.score DESC
  LIMIT match_count;
END;
$function$;
REVOKE ALL ON FUNCTION public.hybrid_search(text,extensions.vector,integer,double precision,double precision,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hybrid_search(text,extensions.vector,integer,double precision,double precision,uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.set_role_permission(p_role_id uuid, p_permission_id uuid, p_granted boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_workspace uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  -- `is_workspace_admin(uuid, uuid)` é a fonte única do conceito desde a etapa
  -- 080: funciona com `auth.uid()` (admins barram quem tenta passar outro id).
  SELECT w.id INTO v_workspace
  FROM public.workspaces w
  WHERE public.is_workspace_admin(v_actor, w.id)
  ORDER BY w.created_at
  LIMIT 1;

  IF v_workspace IS NULL THEN
    RAISE EXCEPTION 'only workspace administrators can change role permissions'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.roles r WHERE r.id = p_role_id) THEN
    RAISE EXCEPTION 'role not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.permissions p WHERE p.id = p_permission_id) THEN
    RAISE EXCEPTION 'permission not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_granted THEN
    INSERT INTO public.role_permissions (role_id, permission_id)
    VALUES (p_role_id, p_permission_id)
    ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.role_permissions
    WHERE role_id = p_role_id AND permission_id = p_permission_id;
  END IF;

  -- `audit_log_v2` é particionada por mês; a partição corrente entra pela data.
  -- `resource_type` é NOT NULL na trilha; omiti-lo aborta a RPC inteira.
  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (
    v_actor,
    CASE WHEN p_granted THEN 'role_permission.grant' ELSE 'role_permission.revoke' END,
    'role_permissions',
    p_role_id::text,
    'role_permissions',
    jsonb_build_object('workspace_id', v_workspace, 'permission_id', p_permission_id)
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.set_role_permission(uuid,uuid,boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_role_permission(uuid,uuid,boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.enforce_budget()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r RECORD;
  v_monthly NUMERIC; v_daily NUMERIC;
  v_monthly_pct NUMERIC; v_daily_pct NUMERIC;
  v_blocked INTEGER := 0; v_warned INTEGER := 0; v_paused INTEGER := 0;
  v_paused_count INTEGER;
BEGIN
  FOR r IN SELECT * FROM public.workspace_budgets LOOP
    SELECT COALESCE(SUM(t.cost_usd),0) INTO v_monthly
      FROM public.agent_traces t JOIN public.agents a ON a.id=t.agent_id
      WHERE a.workspace_id=r.workspace_id AND t.created_at >= date_trunc('month', now()) AND t.cost_usd IS NOT NULL;
    SELECT COALESCE(SUM(t.cost_usd),0) INTO v_daily
      FROM public.agent_traces t JOIN public.agents a ON a.id=t.agent_id
      WHERE a.workspace_id=r.workspace_id AND t.created_at >= date_trunc('day', now()) AND t.cost_usd IS NOT NULL;

    v_monthly_pct := CASE WHEN r.monthly_limit_usd > 0 THEN ROUND((v_monthly/r.monthly_limit_usd)*100,2) ELSE 0 END;
    v_daily_pct := CASE WHEN r.daily_limit_usd > 0 THEN ROUND((v_daily/r.daily_limit_usd)*100,2) ELSE 0 END;

    -- Hard block (monthly)
    IF r.hard_stop AND r.monthly_limit_usd IS NOT NULL AND v_monthly >= r.monthly_limit_usd THEN
      IF NOT EXISTS (SELECT 1 FROM public.budget_events WHERE workspace_id=r.workspace_id AND event_type='hard_block' AND period='monthly' AND triggered_at >= date_trunc('month', now())) THEN
        INSERT INTO public.budget_events(workspace_id,event_type,period,period_spend_usd,period_limit_usd,pct_used)
          VALUES(r.workspace_id,'hard_block','monthly',v_monthly,r.monthly_limit_usd,v_monthly_pct);
        UPDATE public.agents SET status='paused' WHERE workspace_id=r.workspace_id AND status='active';
        GET DIAGNOSTICS v_paused_count = ROW_COUNT;
        IF v_paused_count > 0 THEN
          INSERT INTO public.budget_events(workspace_id,event_type,period,period_spend_usd,period_limit_usd,pct_used,metadata)
            VALUES(r.workspace_id,'agent_paused','monthly',v_monthly,r.monthly_limit_usd,v_monthly_pct,jsonb_build_object('paused_count',v_paused_count));
          v_paused := v_paused + v_paused_count;
        END IF;
        v_blocked := v_blocked + 1;
      END IF;
    -- Hard block (daily)
    ELSIF r.hard_stop AND r.daily_limit_usd IS NOT NULL AND v_daily >= r.daily_limit_usd THEN
      IF NOT EXISTS (SELECT 1 FROM public.budget_events WHERE workspace_id=r.workspace_id AND event_type='hard_block' AND period='daily' AND triggered_at >= date_trunc('day', now())) THEN
        INSERT INTO public.budget_events(workspace_id,event_type,period,period_spend_usd,period_limit_usd,pct_used)
          VALUES(r.workspace_id,'hard_block','daily',v_daily,r.daily_limit_usd,v_daily_pct);
        v_blocked := v_blocked + 1;
      END IF;
    -- Soft warning
    ELSIF v_monthly_pct >= r.soft_threshold_pct AND r.monthly_limit_usd IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.budget_events WHERE workspace_id=r.workspace_id AND event_type='soft_warning' AND period='monthly' AND triggered_at >= now() - interval '6 hours') THEN
        INSERT INTO public.budget_events(workspace_id,event_type,period,period_spend_usd,period_limit_usd,pct_used)
          VALUES(r.workspace_id,'soft_warning','monthly',v_monthly,r.monthly_limit_usd,v_monthly_pct);
        v_warned := v_warned + 1;
      END IF;
    ELSIF v_daily_pct >= r.soft_threshold_pct AND r.daily_limit_usd IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.budget_events WHERE workspace_id=r.workspace_id AND event_type='soft_warning' AND period='daily' AND triggered_at >= now() - interval '6 hours') THEN
        INSERT INTO public.budget_events(workspace_id,event_type,period,period_spend_usd,period_limit_usd,pct_used)
          VALUES(r.workspace_id,'soft_warning','daily',v_daily,r.daily_limit_usd,v_daily_pct);
        v_warned := v_warned + 1;
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('blocked',v_blocked,'warned',v_warned,'agents_paused',v_paused,'checked_at',now());
END;
$function$;
REVOKE ALL ON FUNCTION public.enforce_budget() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.enforce_budget() TO service_role;

CREATE OR REPLACE FUNCTION internal.check_partition_health()
 RETURNS TABLE(parent_table text, missing_partition text, severity text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'internal', 'pg_temp'
AS $function$DECLARE f record; v_next_month timestamptz; v_partition_name text; BEGIN FOR f IN SELECT * FROM internal.partitioned_families ORDER BY 1 LOOP v_next_month := date_trunc('month', now() + interval '1 month'); v_partition_name := format('%s_%s', f.partition_prefix, to_char(v_next_month, 'YYYY_MM')); IF NOT EXISTS ( SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = v_partition_name ) THEN PERFORM internal.ensure_monthly_partitions(); IF NOT EXISTS ( SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = v_partition_name ) THEN parent_table := f.parent_table; missing_partition := v_partition_name; severity := 'critical'; INSERT INTO public.security_alerts(severity, category, message, metadata) VALUES ( 'critical', 'partition_missing', format('A partição %s da tabela %s não pôde ser criada automaticamente.', v_partition_name, f.parent_table), jsonb_build_object('parent', f.parent_table, 'partition', v_partition_name) ); RETURN NEXT; END IF; END IF; END LOOP; END;$function$;
REVOKE ALL ON FUNCTION internal.check_partition_health() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION internal.check_partition_health() TO service_role;

CREATE OR REPLACE FUNCTION public.get_tool_failure_summary(p_window_hours integer DEFAULT 24)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_total bigint := 0;
  v_falhas bigint := 0;
  v_taxa numeric := 0;
  v_por_ferramenta jsonb := '[]'::jsonb;
  v_series jsonb := '[]'::jsonb;
  v_since timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;
  v_since := now() - (p_window_hours || ' hours')::interval;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE tool_success IS FALSE)
  INTO v_total, v_falhas
  FROM public.agent_traces
  WHERE user_id = v_user_id
    AND created_at >= v_since
    AND tool_name IS NOT NULL;

  IF v_total > 0 THEN
    v_taxa := ROUND(v_falhas::numeric / v_total * 100, 2);
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(f) ORDER BY f.falhas DESC, f.chamadas DESC), '[]'::jsonb)
  INTO v_por_ferramenta
  FROM (
    SELECT
      tool_name,
      COUNT(*) AS chamadas,
      COUNT(*) FILTER (WHERE tool_success IS FALSE) AS falhas,
      CASE WHEN COUNT(*) > 0
           THEN ROUND((COUNT(*) FILTER (WHERE tool_success IS FALSE))::numeric / COUNT(*) * 100, 2)
           ELSE 0 END AS taxa_erro_pct,
      COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY tool_latency_ms), 0)::int AS p95_ms
    FROM public.agent_traces
    WHERE user_id = v_user_id
      AND created_at >= v_since
      AND tool_name IS NOT NULL
    GROUP BY tool_name
  ) f;

  SELECT COALESCE(jsonb_agg(row_to_json(h) ORDER BY h.bucket_hour), '[]'::jsonb)
  INTO v_series
  FROM (
    SELECT
      date_trunc('hour', created_at) AS bucket_hour,
      COUNT(*) AS chamadas,
      COUNT(*) FILTER (WHERE tool_success IS FALSE) AS falhas
    FROM public.agent_traces
    WHERE user_id = v_user_id
      AND created_at >= v_since
      AND tool_name IS NOT NULL
    GROUP BY 1
  ) h;

  RETURN jsonb_build_object(
    'window_hours', p_window_hours,
    'since', v_since,
    'chamadas', v_total,
    'falhas', v_falhas,
    'taxa_erro_pct', v_taxa,
    'por_ferramenta', v_por_ferramenta,
    'timeseries', v_series,
    'disponivel', v_total > 0
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.get_tool_failure_summary(integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.get_tool_failure_summary(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_tool_failure_summary(integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_edge_slo_summary(p_window_hours integer DEFAULT 24)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_total bigint := 0;
  v_falhas bigint := 0;
  v_taxa numeric := 0;
  v_por_funcao jsonb := '[]'::jsonb;
  v_since timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;
  v_since := now() - (p_window_hours || ' hours')::interval;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE NOT ok)
  INTO v_total, v_falhas
  FROM public.edge_invocations
  WHERE user_id = v_user_id
    AND created_at >= v_since;

  IF v_total > 0 THEN
    v_taxa := ROUND(v_falhas::numeric / v_total * 100, 2);
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(f) ORDER BY f.falhas DESC, f.invocacoes DESC), '[]'::jsonb)
  INTO v_por_funcao
  FROM (
    SELECT
      function_name,
      COUNT(*) AS invocacoes,
      COUNT(*) FILTER (WHERE NOT ok) AS falhas,
      CASE WHEN COUNT(*) > 0
           THEN ROUND((COUNT(*) FILTER (WHERE NOT ok))::numeric / COUNT(*) * 100, 2)
           ELSE 0 END AS taxa_erro_pct,
      COALESCE(percentile_cont(0.50) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p50_ms,
      COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p95_ms,
      COALESCE(percentile_cont(0.99) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p99_ms,
      MAX(created_at) AS ultima_invocacao
    FROM public.edge_invocations
    WHERE user_id = v_user_id
      AND created_at >= v_since
    GROUP BY function_name
  ) f;

  RETURN jsonb_build_object(
    'window_hours', p_window_hours,
    'since', v_since,
    'invocacoes', v_total,
    'falhas', v_falhas,
    'taxa_erro_pct', v_taxa,
    'por_funcao', v_por_funcao,
    'disponivel', v_total > 0
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.get_edge_slo_summary(integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.get_edge_slo_summary(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_edge_slo_summary(integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION internal.detect_health_trend_and_alert()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public', 'pg_temp'
AS $function$ DECLARE v_latest internal.db_health_samples; v_prev_hour internal.db_health_samples; v_last3 internal.db_health_samples[]; v_last2 internal.db_health_samples[]; v_alerts_created int := 0; v_wal_ratio numeric; v_wal_delta bigint; v_all_high boolean; v_all_slow boolean; BEGIN SELECT * INTO v_latest FROM internal.db_health_samples ORDER BY captured_at DESC LIMIT 1; IF v_latest IS NULL THEN RETURN jsonb_build_object('status','no_samples','alerts',0); END IF; SELECT * INTO v_prev_hour FROM internal.db_health_samples WHERE captured_at <= now() - interval '55 minutes' AND captured_at >= now() - interval '75 minutes' ORDER BY captured_at DESC LIMIT 1; IF v_prev_hour IS NOT NULL AND v_prev_hour.wal_bytes > 0 THEN v_wal_ratio := v_latest.wal_bytes::numeric / v_prev_hour.wal_bytes::numeric; v_wal_delta := v_latest.wal_bytes - v_prev_hour.wal_bytes; IF v_wal_ratio >= 1.5 AND v_wal_delta >= 128 * 1024 * 1024 THEN IF NOT EXISTS ( SELECT 1 FROM public.security_alerts WHERE category = 'performance.wal_growth' AND created_at > now() - interval '60 minutes' ) THEN INSERT INTO public.security_alerts (severity, category, message, metadata) VALUES ( 'warning', 'performance.wal_growth', format('WAL cresceu %sx em 1h (+%s MB)', round(v_wal_ratio, 2), round(v_wal_delta::numeric / (1024*1024), 1)), jsonb_build_object( 'wal_bytes_now', v_latest.wal_bytes, 'wal_bytes_prev', v_prev_hour.wal_bytes, 'ratio', round(v_wal_ratio, 3), 'delta_mb', round(v_wal_delta::numeric / (1024*1024), 1) ) ); v_alerts_created := v_alerts_created + 1; END IF; END IF; END IF; SELECT array_agg(s ORDER BY s.captured_at DESC) INTO v_last3 FROM ( SELECT * FROM internal.db_health_samples ORDER BY captured_at DESC LIMIT 3 ) s; IF v_last3 IS NOT NULL AND array_length(v_last3, 1) = 3 THEN v_all_high := v_last3[1].connections_pct >= 80 AND v_last3[2].connections_pct >= 80 AND v_last3[3].connections_pct >= 80; IF v_all_high THEN IF NOT EXISTS ( SELECT 1 FROM public.security_alerts WHERE category = 'performance.connections_saturation' AND created_at > now() - interval '60 minutes' ) THEN INSERT INTO public.security_alerts (severity, category, message, metadata) VALUES ( 'critical', 'performance.connections_saturation', format('Conexões ≥ 80%% em 3 amostras (última: %s%%)', v_last3[1].connections_pct), jsonb_build_object( 'samples_pct', jsonb_build_array( v_last3[1].connections_pct, v_last3[2].connections_pct, v_last3[3].connections_pct ) ) ); v_alerts_created := v_alerts_created + 1; END IF; END IF; END IF; SELECT array_agg(s ORDER BY s.captured_at DESC) INTO v_last2 FROM ( SELECT * FROM internal.db_health_samples ORDER BY captured_at DESC LIMIT 2 ) s; IF v_last2 IS NOT NULL AND array_length(v_last2, 1) = 2 THEN v_all_slow := v_last2[1].top_slow_mean_ms >= 5000 AND v_last2[2].top_slow_mean_ms >= 5000; IF v_all_slow THEN IF NOT EXISTS ( SELECT 1 FROM public.security_alerts WHERE category = 'performance.slow_query_spike' AND created_at > now() - interval '60 minutes' ) THEN INSERT INTO public.security_alerts (severity, category, message, metadata) VALUES ( 'warning', 'performance.slow_query_spike', format('Query mais lenta em %s ms (2 amostras seguidas)', round(v_last2[1].top_slow_mean_ms)), jsonb_build_object( 'samples_mean_ms', jsonb_build_array( v_last2[1].top_slow_mean_ms, v_last2[2].top_slow_mean_ms ) ) ); v_alerts_created := v_alerts_created + 1; END IF; END IF; END IF; RETURN jsonb_build_object( 'status', 'ok', 'alerts_created', v_alerts_created, 'checked_at', now() ); END; $function$;
REVOKE ALL ON FUNCTION internal.detect_health_trend_and_alert() FROM PUBLIC, anon, authenticated, service_role;

CREATE VIEW public.audit_log_safe WITH (security_invoker=true) AS
 SELECT id,
    workspace_id,
    user_id,
    event_type AS action,
    resource_type AS resource,
    resource_id,
    ip_address,
    created_at
   FROM public.audit_events ae
  WHERE ((workspace_id IS NULL) OR (workspace_id IN ( SELECT wm.workspace_id
           FROM public.workspace_members wm
          WHERE (wm.user_id = auth.uid()))));

REVOKE ALL ON public.audit_log_safe FROM anon, authenticated, service_role;

GRANT SELECT, REFERENCES, TRIGGER ON public.audit_log_safe TO anon;

GRANT INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.audit_log_safe TO authenticated;

GRANT INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.audit_log_safe TO service_role;

ALTER TABLE public.agents DROP CONSTRAINT IF EXISTS agents_status_check;

ALTER TABLE public.alert_rules DROP CONSTRAINT IF EXISTS alert_rules_aggregation_check;

ALTER TABLE public.alert_rules ADD CONSTRAINT alert_rules_aggregation_check CHECK ((aggregation = ANY (ARRAY['avg'::text, 'sum'::text, 'max'::text, 'min'::text, 'p95'::text, 'count'::text]))) NOT VALID;

ALTER TABLE public.evaluation_runs DROP CONSTRAINT IF EXISTS chk_evaluation_runs_status;

ALTER TABLE public.evaluation_runs ADD CONSTRAINT chk_evaluation_runs_status CHECK (((status IS NULL) OR (status = ANY (ARRAY['queued'::text, 'running'::text, 'completed'::text, 'failed'::text])))) NOT VALID;

ALTER TABLE public.usage_records DROP CONSTRAINT IF EXISTS usage_records_cost_nao_negativo;

ALTER TABLE public.workflow_runs DROP CONSTRAINT IF EXISTS workflow_runs_status_check;

ALTER TABLE public.workflow_runs ADD CONSTRAINT workflow_runs_status_check CHECK ((status = ANY (ARRAY['running'::text, 'completed'::text, 'failed'::text, 'cancelled'::text, 'timeout'::text]))) NOT VALID;

ALTER TABLE public.workspace_members DROP CONSTRAINT IF EXISTS workspace_members_role_check;

ALTER TABLE public.workspace_members ADD CONSTRAINT workspace_members_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'editor'::text, 'viewer'::text, 'operator'::text]))) NOT VALID;

create policy templates_insert on public.agent_templates as PERMISSIVE for INSERT to authenticated with check (((created_by = ( SELECT auth.uid() AS uid)) AND ((workspace_id IS NULL) OR (workspace_id IN ( SELECT public.get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids))) AND ((COALESCE(is_public, false) = false) OR public.is_workspace_admin(( SELECT auth.uid() AS uid)))));

create policy templates_update on public.agent_templates as PERMISSIVE for UPDATE to authenticated using ((created_by = ( SELECT auth.uid() AS uid))) with check (((created_by = ( SELECT auth.uid() AS uid)) AND ((workspace_id IS NULL) OR (workspace_id IN ( SELECT public.get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids))) AND ((COALESCE(is_public, false) = false) OR public.is_workspace_admin(( SELECT auth.uid() AS uid)))));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2026_10;
create policy "Admins only" on public.audit_log_v2_2026_10 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2027_01;
create policy "Admins only" on public.audit_log_v2_2027_01 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2027_05;
create policy "Admins only" on public.audit_log_v2_2027_05 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2027_08;
create policy "Admins only" on public.audit_log_v2_2027_08 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2027_12;
create policy "Admins only" on public.audit_log_v2_2027_12 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

create policy admin_read_dictionary on public.semantic_dictionary as PERMISSIVE for SELECT to authenticated using (public.is_workspace_admin(auth.uid()));

DROP POLICY IF EXISTS skill_harvest_runs_public_read ON public.skill_harvest_runs;
create policy skill_harvest_runs_public_read on public.skill_harvest_runs as PERMISSIVE for SELECT to authenticated using (true);

create policy "Admins inspect slack event dedupe" on public.slack_event_dedupe as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM public.user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role_key = ANY (ARRAY['admin'::text, 'owner'::text]))))));

create policy "Admins can view audit logs" on public.audit_log_v2 as PERMISSIVE for SELECT to public using ((auth.uid() IN ( SELECT user_roles.user_id
   FROM public.user_roles
  WHERE (user_roles.role_key = 'admin'::text))));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2026_09;
create policy "Admins only" on public.audit_log_v2_2026_09 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2026_11;
create policy "Admins only" on public.audit_log_v2_2026_11 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2026_12;
create policy "Admins only" on public.audit_log_v2_2026_12 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2027_02;
create policy "Admins only" on public.audit_log_v2_2027_02 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2027_03;
create policy "Admins only" on public.audit_log_v2_2027_03 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2027_04;
create policy "Admins only" on public.audit_log_v2_2027_04 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2027_06;
create policy "Admins only" on public.audit_log_v2_2027_06 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2027_07;
create policy "Admins only" on public.audit_log_v2_2027_07 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2027_09;
create policy "Admins only" on public.audit_log_v2_2027_09 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2027_10;
create policy "Admins only" on public.audit_log_v2_2027_10 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2_2027_11;
create policy "Admins only" on public.audit_log_v2_2027_11 as PERMISSIVE for ALL to authenticated using (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) with check (public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));

create policy permissions_member_delete on public.permissions as PERMISSIVE for DELETE to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)));

create policy permissions_member_insert on public.permissions as PERMISSIVE for INSERT to authenticated with check (((workspace_id IN ( SELECT public.get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) AND ((user_id = auth.uid()) OR public.is_workspace_admin(auth.uid(), workspace_id))));

create policy permissions_member_update on public.permissions as PERMISSIVE for UPDATE to authenticated using (((user_id = auth.uid()) OR public.is_workspace_admin(auth.uid(), workspace_id))) with check (((workspace_id IN ( SELECT public.get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) OR ((workspace_id IS NULL) AND (user_id = auth.uid()))));

create policy "Platform admins can read pg_net smoke runs" on public.pg_net_smoke_runs as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM public.user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role_key = 'platform_admin'::text)))));

DROP TRIGGER IF EXISTS trg_audit_log_partition ON public.audit_log;
CREATE TRIGGER trg_audit_log_partition BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.trg_auto_partition();
