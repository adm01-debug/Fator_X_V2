# Relacionamentos (chaves estrangeiras)


| de | colunas | para | colunas | on delete | on update |
|---|---|---|---|---|---|
| arquivo.bitrix24_webhook_events | agent_id | public.agents | id | SET NULL | NO ACTION |
| arquivo.bitrix24_webhook_events | routed_agent_id | public.agents | id | SET NULL | NO ACTION |
| arquivo.bitrix24_webhook_events | workspace_id | public.workspaces | id | CASCADE | NO ACTION |
| public.account_lockouts | unlocked_by | auth.users | id | NO ACTION | NO ACTION |
| public.agent_configs | agent_id | public.agents | id | SET NULL | NO ACTION |
| public.agent_configs | created_by | auth.users | id | SET NULL | NO ACTION |
| public.agent_configs | workspace_id | public.workspaces | id | CASCADE | NO ACTION |
| public.agent_eval_results | run_id | public.agent_eval_runs | id | CASCADE | NO ACTION |
| public.agent_eval_runs | dataset_id | public.agent_eval_datasets | id | CASCADE | NO ACTION |
| public.agent_experiment_runs | experiment_id | public.agent_experiments | id | CASCADE | NO ACTION |
| public.agent_installed_skills | skill_id | public.skill_registry_old | id | CASCADE | NO ACTION |
| public.agent_permissions | granted_by | auth.users | id | NO ACTION | NO ACTION |
| public.agent_sandbox_configs | agent_id | public.agents | id | CASCADE | NO ACTION |
| public.agent_sandbox_configs | workspace_id | public.workspaces | id | CASCADE | NO ACTION |
| public.agent_skills | agent_id | public.agents | id | CASCADE | NO ACTION |
| public.agent_templates | created_by | auth.users | id | NO ACTION | NO ACTION |
| public.agent_traces | agent_id | public.agents | id | SET NULL | NO ACTION |
| public.agent_workflow_runs | workflow_id | public.agent_workflows | id | CASCADE | NO ACTION |
| public.agents | user_id | auth.users | id | CASCADE | NO ACTION |
| public.agents | workspace_id | public.workspaces | id | SET NULL | NO ACTION |
| public.api_keys | created_by | auth.users | id | NO ACTION | NO ACTION |
| public.asset_audits | asset_id | public.assets | id | CASCADE | NO ACTION |
| public.automation_logs | rule_id | public.automation_rules | id | CASCADE | NO ACTION |
| public.batch_jobs | created_by | auth.users | id | NO ACTION | NO ACTION |
| public.bcp_test_runs | system_id | public.business_systems | id | CASCADE | NO ACTION |
| public.budget_events | workspace_id | public.workspaces | id | CASCADE | NO ACTION |
| public.change_approvals | change_id | public.change_requests | id | CASCADE | NO ACTION |
| public.chat_messages | parent_id | public.chat_messages | id | CASCADE | NO ACTION |
| public.chat_messages | thread_id | public.chat_threads | id | CASCADE | NO ACTION |
| public.chunks | knowledge_base_id | public.knowledge_bases | id | CASCADE | NO ACTION |
| public.chunks | parent_chunk_id | public.chunks | id | NO ACTION | NO ACTION |
| public.collections | knowledge_base_id | public.knowledge_bases | id | CASCADE | NO ACTION |
| public.compliance_controls | framework_id | public.compliance_frameworks | id | CASCADE | NO ACTION |
| public.compliance_evidence | control_id | public.compliance_controls | id | NO ACTION | NO ACTION |
| public.compliance_evidence | report_id | public.compliance_reports | id | CASCADE | NO ACTION |
| public.compliance_reports | framework_id | public.compliance_frameworks | id | NO ACTION | NO ACTION |
| public.connector_instances | connector_id | public.connector_registry | id | CASCADE | NO ACTION |
| public.connector_instances | created_by | auth.users | id | NO ACTION | NO ACTION |
| public.credential_audit_logs | credential_id | public.credential_vault | id | CASCADE | NO ACTION |
| public.credential_vault | created_by | auth.users | id | NO ACTION | NO ACTION |
| public.crm_activities | company_id | public.crm_companies | id | CASCADE | NO ACTION |
| public.crm_activities | contact_id | public.crm_contacts | id | CASCADE | NO ACTION |
| public.crm_activities | deal_id | public.crm_deals | id | CASCADE | NO ACTION |
| public.crm_cadence_enrollments | cadence_id | public.crm_cadences | id | CASCADE | NO ACTION |
| public.crm_cadence_enrollments | contact_id | public.crm_contacts | id | SET NULL | NO ACTION |
| public.crm_cadence_enrollments | deal_id | public.crm_deals | id | CASCADE | NO ACTION |
| public.crm_cadence_steps | cadence_id | public.crm_cadences | id | CASCADE | NO ACTION |
| public.crm_contacts | company_id | public.crm_companies | id | SET NULL | NO ACTION |
| public.crm_deals | company_id | public.crm_companies | id | SET NULL | NO ACTION |
| public.crm_deals | contact_id | public.crm_contacts | id | SET NULL | NO ACTION |
| public.crm_deals | pipeline_id | public.crm_pipelines | id | SET NULL | NO ACTION |
| public.crm_deals | stage_id | public.crm_stages | id | SET NULL | NO ACTION |
| public.crm_events | workspace_id | public.workspaces | id | CASCADE | NO ACTION |
| public.crm_stages | pipeline_id | public.crm_pipelines | id | CASCADE | NO ACTION |
| public.data_breach_log | reported_by | auth.users | id | NO ACTION | NO ACTION |
| public.data_processing_register | created_by | auth.users | id | NO ACTION | NO ACTION |
| public.data_retention_policies | created_by | auth.users | id | NO ACTION | NO ACTION |
| public.data_subject_requests | user_id | auth.users | id | RESTRICT | NO ACTION |
| public.document_ingestion_events | ingestion_id | public.document_ingestions | id | CASCADE | NO ACTION |
| public.document_ingestions | collection_id | public.collections | id | SET NULL | NO ACTION |
| public.document_ingestions | deduped_from | public.documents | id | SET NULL | NO ACTION |
| public.document_ingestions | document_id | public.documents | id | SET NULL | NO ACTION |
| public.documents | collection_id | public.collections | id | CASCADE | NO ACTION |
| public.dr_restore_logs | drill_id | public.dr_drills | id | CASCADE | NO ACTION |
| public.dr_snapshots | drill_id | public.dr_drills | id | CASCADE | NO ACTION |
| public.entity_resolution_logs | primary_entity_id | public.knowledge_entities | id | NO ACTION | NO ACTION |
| public.evaluation_runs | agent_id | public.agents | id | CASCADE | NO ACTION |
| public.evaluation_runs | workspace_id | public.workspaces | id | NO ACTION | NO ACTION |
| public.evento_entrega | destino | public.evento_destino | destino | CASCADE | NO ACTION |
| public.evento_entrega | evento_id | public.evento_outbox | evento_id | CASCADE | NO ACTION |
| public.execution_history | created_by | auth.users | id | NO ACTION | NO ACTION |
| public.forensic_snapshots | workspace_id | public.workspaces | id | CASCADE | NO ACTION |
| public.forum_posts | parent_post_id | public.forum_posts | id | CASCADE | NO ACTION |
| public.forum_posts | thread_id | public.forum_threads | id | CASCADE | NO ACTION |
| public.forum_threads | help_center_id | public.help_centers | id | CASCADE | NO ACTION |
| public.game_day_events | game_day_id | public.game_days | id | CASCADE | NO ACTION |
| public.game_day_scorecards | game_day_id | public.game_days | id | CASCADE | NO ACTION |
| public.graph_executions | graph_id | public.agent_graphs | id | CASCADE | NO ACTION |
| public.help_centers | knowledge_base_id | public.knowledge_bases | id | SET NULL | NO ACTION |
| public.ia_credito_acerto_de_venda | dp_colaborador_id | public.ia_credito_colaborador | dp_colaborador_id | NO ACTION | NO ACTION |
| public.ia_credito_acerto_de_venda | evento_id | public.ia_credito_evento_processado | evento_id | NO ACTION | NO ACTION |
| public.ia_credito_colaborador | user_id | auth.users | id | SET NULL | NO ACTION |
| public.ia_credito_lancamento | dp_colaborador_id | public.ia_credito_colaborador | dp_colaborador_id | RESTRICT | NO ACTION |
| public.ia_credito_lancamento | feito_por | auth.users | id | NO ACTION | NO ACTION |
| public.ia_credito_papel | concedido_por | auth.users | id | NO ACTION | NO ACTION |
| public.ia_credito_papel | revogado_por | auth.users | id | NO ACTION | NO ACTION |
| public.ia_credito_papel | user_id | auth.users | id | NO ACTION | NO ACTION |
| public.ia_credito_pedido_extra | decidido_por | auth.users | id | NO ACTION | NO ACTION |
| public.ia_credito_pedido_extra | dp_colaborador_id | public.ia_credito_colaborador | dp_colaborador_id | RESTRICT | NO ACTION |
| public.ia_credito_pedido_extra | lancamento_id | public.ia_credito_lancamento | id | NO ACTION | NO ACTION |
| public.ia_credito_regra | criado_por | auth.users | id | NO ACTION | NO ACTION |
| public.ia_credito_regra | venda_por | auth.users | id | NO ACTION | NO ACTION |
| public.ia_parametro | criado_por | auth.users | id | NO ACTION | NO ACTION |
| public.ia_parametro_estado | ligado_por | auth.users | id | NO ACTION | NO ACTION |
| public.incident_runs | playbook_id | public.incident_playbooks | id | CASCADE | NO ACTION |
| public.installed_templates | installed_by | auth.users | id | NO ACTION | NO ACTION |
| public.installed_templates | template_id | public.automation_templates | id | CASCADE | NO ACTION |
| public.ir_playbook_steps | playbook_id | public.ir_playbooks | id | CASCADE | NO ACTION |
| public.kb_article_versions | article_id | public.kb_articles | id | CASCADE | NO ACTION |
| public.kb_articles | help_center_id | public.help_centers | id | SET NULL | NO ACTION |
| public.kb_articles | knowledge_base_id | public.knowledge_bases | id | CASCADE | NO ACTION |
| public.kb_query_gaps | knowledge_base_id | public.knowledge_bases | id | CASCADE | NO ACTION |
| public.kb_query_gaps | resolved_article_id | public.kb_articles | id | SET NULL | NO ACTION |
| public.kb_translations | article_id | public.kb_articles | id | CASCADE | NO ACTION |
| public.knowledge_bases | workspace_id | public.workspaces | id | CASCADE | NO ACTION |
| public.knowledge_relations | source_id | public.knowledge_entities | id | CASCADE | NO ACTION |
| public.knowledge_relations | target_id | public.knowledge_entities | id | CASCADE | NO ACTION |
| public.lgpd_settings | lgpd_accepted_by | auth.users | id | NO ACTION | NO ACTION |
| public.mcp_tools | server_id | public.mcp_servers | id | CASCADE | NO ACTION |
| public.mcp_tools | workspace_id | public.workspaces | id | CASCADE | NO ACTION |
| public.notebook_canvases | notebook_id | public.collections | id | CASCADE | NO ACTION |
| public.notebook_note_templates | collection_id | public.collections | id | CASCADE | NO ACTION |
| public.notebook_note_versions | note_id | public.notebook_notes | id | CASCADE | NO ACTION |
| public.notebook_notes | collection_id | public.collections | id | CASCADE | NO ACTION |
| public.notebook_podcasts | notebook_id | public.collections | id | CASCADE | NO ACTION |
| public.notifications | template_id | public.notification_templates | id | SET NULL | NO ACTION |
| public.oncall_schedule_emails | schedule_id | public.oncall_schedule | id | CASCADE | NO ACTION |
| public.openclaw_whatsapp_messages | instance_id | public.openclaw_whatsapp_instances | id | CASCADE | NO ACTION |
| public.personal_data_inventory | created_by | auth.users | id | NO ACTION | NO ACTION |
| public.platform_admins | granted_by | auth.users | id | SET NULL | NO ACTION |
| public.platform_admins | user_id | auth.users | id | CASCADE | NO ACTION |
| public.postmortem_action_items | postmortem_id | public.postmortems | id | CASCADE | NO ACTION |
| public.prompt_ab_tests | variant_a_prompt_id | public.prompt_versions | id | NO ACTION | NO ACTION |
| public.prompt_ab_tests | variant_b_prompt_id | public.prompt_versions | id | NO ACTION | NO ACTION |
| public.prompt_experiment_runs | experiment_id | public.prompt_experiments | id | CASCADE | NO ACTION |
| public.queue_items | queue_id | public.task_queues | id | CASCADE | NO ACTION |
| public.risk_register | related_finding_id | public.pentest_findings | id | SET NULL | NO ACTION |
| public.risk_review_events | risk_id | public.risk_register | id | CASCADE | NO ACTION |
| public.sbom_components | snapshot_id | public.sbom_snapshots | id | CASCADE | NO ACTION |
| public.secret_rotation_events | secret_id | public.managed_secrets | id | CASCADE | NO ACTION |
| public.session_traces | session_id | public.sessions | id | CASCADE | NO ACTION |
| public.skill_harvest_candidates | promoted_skill_id | public.skill_registry | id | SET NULL | NO ACTION |
| public.skill_harvest_candidates | run_id | public.skill_harvest_runs | id | SET NULL | NO ACTION |
| public.synthetic_results | check_id | public.synthetic_checks | id | CASCADE | NO ACTION |
| public.template_skill_links | skill_id | public.skill_registry | id | CASCADE | NO ACTION |
| public.test_cases | dataset_id | public.evaluation_datasets | id | CASCADE | NO ACTION |
| public.tool_policies | tool_integration_id | public.tool_integrations | id | CASCADE | NO ACTION |
| public.trace_events | session_trace_id | public.session_traces | id | CASCADE | NO ACTION |
| public.user_roles | workspace_id | public.workspaces | id | CASCADE | NO ACTION |
| public.vector_indexes | knowledge_base_id | public.knowledge_bases | id | CASCADE | NO ACTION |
| public.vendor_assessments | vendor_id | public.vendors | id | CASCADE | NO ACTION |
| public.vendor_documents | vendor_id | public.vendors | id | CASCADE | NO ACTION |
| public.vulnerability_findings | component_id | public.sbom_components | id | CASCADE | NO ACTION |
| public.vulnerability_findings | snapshot_id | public.sbom_snapshots | id | CASCADE | NO ACTION |
| public.webhook_delivery_logs | webhook_endpoint_id | public.webhook_endpoints | id | CASCADE | NO ACTION |
| public.webhook_events | webhook_id | public.webhook_endpoints | id | CASCADE | NO ACTION |
| public.whatsapp_webhook_events | agent_id | public.agents | id | SET NULL | NO ACTION |
| public.whatsapp_webhook_events | routed_agent_id | public.agents | id | SET NULL | NO ACTION |
| public.whatsapp_webhook_events | workspace_id | public.workspaces | id | CASCADE | NO ACTION |
| public.workflow_checkpoints | execution_id | public.workflow_executions | id | CASCADE | NO ACTION |
| public.workflow_handoffs | execution_id | public.workflow_executions | id | CASCADE | NO ACTION |
| public.workflow_runs | workflow_id | public.workflows | id | CASCADE | NO ACTION |
| public.workflow_step_runs | workflow_run_id | public.workflow_runs | id | CASCADE | NO ACTION |
| public.workflow_step_runs | workflow_step_id | public.workflow_steps | id | SET NULL | NO ACTION |
| public.workflow_steps | workflow_id | public.workflows | id | CASCADE | NO ACTION |
| public.workspace_member_emails | member_id | public.workspace_members | id | CASCADE | NO ACTION |
| public.workspace_member_emails | workspace_id | public.workspaces | id | CASCADE | NO ACTION |
| public.workspace_members | workspace_id | public.workspaces | id | CASCADE | NO ACTION |
| public.workspace_secrets | workspace_id | public.workspaces | id | CASCADE | NO ACTION |
| public.workspaces | owner_id | auth.users | id | CASCADE | NO ACTION |


_Diagrama omitido: mais de 120 tabelas._
