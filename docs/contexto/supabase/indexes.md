# Índices

Uso e tamanho em `stats.md`.

| tabela | índice | método | colunas | único | válido | predicado |
|---|---|---|---|---|---|---|
| arquivo.bitrix | bitrix_pkey | btree | id | sim | sim |  |
| arquivo.bitrix24_webhook_events | bitrix24_webhook_events_pkey | btree | id | sim | sim |  |
| arquivo.bitrix24_webhook_events | idx_bitrix24_webhook_events_agent_id_fk | btree | agent_id | não | sim |  |
| arquivo.bitrix24_webhook_events | idx_bitrix24_webhook_events_workspace_id_fk | btree | workspace_id | não | sim |  |
| internal.agent_daily_metrics | agent_daily_metrics_day_idx | btree | day | não | sim |  |
| internal.agent_daily_metrics | agent_daily_metrics_pk | btree | agent_id, day | sim | sim |  |
| internal.cron_tokens | cron_tokens_pkey | btree | name | sim | sim |  |
| internal.db_health_samples | db_health_samples_captured_at_idx | btree | captured_at | não | sim |  |
| internal.db_health_samples | db_health_samples_pkey | btree | id | sim | sim |  |
| internal.detector_slo_state | detector_slo_state_pkey | btree | job_name | sim | sim |  |
| internal.index_usage_snapshots | idx_index_usage_snap_captured | btree | captured_at | não | sim |  |
| internal.index_usage_snapshots | idx_index_usage_snap_rel | btree | relname, indexrelname, captured_at | não | sim |  |
| internal.index_usage_snapshots | index_usage_snapshots_pkey | btree | id | sim | sim |  |
| internal.partitioned_families | partitioned_families_pkey | btree | parent_table | sim | sim |  |
| internal.query_perf_baseline | query_perf_baseline_pkey | btree | queryid | sim | sim |  |
| internal.query_perf_snapshots | idx_query_perf_snapshots_at | btree | snapshot_at | não | sim |  |
| internal.query_perf_snapshots | idx_query_perf_snapshots_queryid | btree | queryid, snapshot_at | não | sim |  |
| internal.query_perf_snapshots | query_perf_snapshots_pkey | btree | id | sim | sim |  |
| internal.query_stats_snapshots | idx_query_stats_snap_captured | btree | captured_at | não | sim |  |
| internal.query_stats_snapshots | idx_query_stats_snap_queryid | btree | queryid, captured_at | não | sim |  |
| internal.query_stats_snapshots | query_stats_snapshots_pkey | btree | id | sim | sim |  |
| internal.rollback_snapshots | idx_rollback_snapshots_captured_at | btree | captured_at | não | sim |  |
| internal.rollback_snapshots | rollback_snapshots_pkey | btree | id | sim | sim |  |
| internal.table_activity_snapshots | idx_table_activity_snap | btree | relname, captured_at | não | sim |  |
| internal.table_activity_snapshots | table_activity_snapshots_pkey | btree | id | sim | sim |  |
| internal.wal_snapshots | idx_wal_snapshots_captured_at | btree | captured_at | não | sim |  |
| internal.wal_snapshots | wal_snapshots_pkey | btree | id | sim | sim |  |
| public.access_blocked_log | access_blocked_log_pkey | btree | id | sim | sim |  |
| public.account_lockouts | account_lockouts_pkey | btree | id | sim | sim |  |
| public.account_lockouts | account_lockouts_unlocked_by_fkey_idx | btree | unlocked_by | não | sim |  |
| public.account_lockouts | idx_account_lockouts_email_active | btree | email, created_at | não | sim | `(released_at IS NULL)` |
| public.account_lockouts | idx_account_lockouts_email_lower_active | btree | created_at | não | sim | `(released_at IS NULL)` |
| public.agent_configs | agent_configs_pkey | btree | id | sim | sim |  |
| public.agent_configs | idx_agent_configs_agent_id_fk | btree | agent_id | não | sim |  |
| public.agent_configs | idx_agent_configs_created_by_fk | btree | created_by | não | sim |  |
| public.agent_configs | idx_agent_configs_workspace_id_fk | btree | workspace_id | não | sim |  |
| public.agent_eval_datasets | agent_eval_datasets_pkey | btree | id | sim | sim |  |
| public.agent_eval_results | agent_eval_results_pkey | btree | id | sim | sim |  |
| public.agent_eval_results | agent_eval_results_run_id_fkey_idx | btree | run_id | não | sim |  |
| public.agent_eval_runs | agent_eval_runs_dataset_id_fkey_idx | btree | dataset_id | não | sim |  |
| public.agent_eval_runs | agent_eval_runs_pkey | btree | id | sim | sim |  |
| public.agent_experiment_runs | agent_experiment_runs_experiment_id_fkey_idx | btree | experiment_id | não | sim |  |
| public.agent_experiment_runs | agent_experiment_runs_pkey | btree | id | sim | sim |  |
| public.agent_experiments | agent_experiments_pkey | btree | id | sim | sim |  |
| public.agent_graphs | agent_graphs_pkey | btree | id | sim | sim |  |
| public.agent_installed_skills | agent_installed_skills_agent_skill_uidx | btree | agent_id, skill_id | sim | sim |  |
| public.agent_installed_skills | agent_installed_skills_pkey | btree | id | sim | sim |  |
| public.agent_installed_skills | idx_agent_installed_skills_skill_id_fk | btree | skill_id | não | sim |  |
| public.agent_memories | agent_memories_pkey | btree | id | sim | sim |  |
| public.agent_memories | idx_agent_memories_agent | btree | agent_id | não | sim |  |
| public.agent_memories | idx_agent_memories_memory_type | btree | memory_type | não | sim |  |
| public.agent_memories | idx_agent_memories_workspace | btree | workspace_id | não | sim |  |
| public.agent_memories_v2 | agent_memories_v2_pkey | btree | id | sim | sim |  |
| public.agent_memories_v2 | agent_memories_v2_slack_dedup_idx | btree | workspace_id, source_type, source_ref | sim | sim |  |
| public.agent_memories_v2 | idx_agent_memories_v2_backfill_ready | btree | created_at | não | sim | `((embedding IS NULL) AND (embed_attempts < 3))` |
| public.agent_memories_v2 | idx_agent_memories_v2_embedding_hnsw | hnsw | embedding | não | sim | `(embedding IS NOT NULL)` |
| public.agent_memories_v2 | idx_agent_memories_v2_pinned | btree | agent_id | não | sim | `(pinned = true)` |
| public.agent_memories_v2 | idx_agent_memories_v2_tier | btree | agent_id, memory_tier | não | sim |  |
| public.agent_memories_v2 | idx_agent_memories_v2_tier_decay | btree | context_tier, last_accessed_at | não | sim | `(workspace_id IS NOT NULL)` |
| public.agent_memories_v2 | idx_agent_memories_v2_type | btree | memory_type | não | sim |  |
| public.agent_memories_v2 | idx_agent_memories_v2_workspace | btree | workspace_id | não | sim | `(workspace_id IS NOT NULL)` |
| public.agent_permissions | agent_permissions_granted_by_fkey_idx | btree | granted_by | não | sim |  |
| public.agent_permissions | agent_permissions_pkey | btree | id | sim | sim |  |
| public.agent_routing_config | agent_routing_config_pkey | btree | id | sim | sim |  |
| public.agent_routing_config | agent_routing_config_ws_source_event_uidx | btree | workspace_id, source, event_type | sim | sim |  |
| public.agent_routing_config | idx_agent_routing_config_agent_id | btree | agent_id | não | sim |  |
| public.agent_sandbox_configs | agent_sandbox_configs_pkey | btree | agent_id | sim | sim |  |
| public.agent_sandbox_configs | agent_sandbox_configs_workspace_idx | btree | workspace_id | não | sim |  |
| public.agent_skills | agent_skills_agent_nome_uidx | btree | agent_id, skill_name | sim | sim |  |
| public.agent_skills | agent_skills_pkey | btree | id | sim | sim |  |
| public.agent_skills | idx_agent_skills_agent_id_fk | btree | agent_id | não | sim |  |
| public.agent_templates | agent_templates_name_public_key | btree | name | sim | sim | `is_public` |
| public.agent_templates | agent_templates_pkey | btree | id | sim | sim |  |
| public.agent_templates | idx_agent_templates_created_by_fk | btree | created_by | não | sim |  |
| public.agent_traces | agent_traces_pkey | btree | id | sim | sim |  |
| public.agent_traces | idx_agent_traces_agent_created | btree | agent_id, created_at | não | sim |  |
| public.agent_traces | idx_agent_traces_agent_id | btree | agent_id | não | sim |  |
| public.agent_traces | idx_agent_traces_level | btree | level | não | sim |  |
| public.agent_traces | idx_agent_traces_tool_falhas | btree | created_at | não | sim | `(tool_success IS FALSE)` |
| public.agent_traces | idx_agent_traces_user_created | btree | user_id, created_at | não | sim |  |
| public.agent_traces | idx_agent_traces_user_level | btree | user_id, level | não | sim |  |
| public.agent_traces | idx_agent_traces_ws_sem_agente | btree | workspace_id, created_at | não | sim | `(agent_id IS NULL)` |
| public.agent_traces_v2 | agent_traces_v2_pkey | btree | id, created_at | sim | sim |  |
| public.agent_usage | agent_usage_agent_date_unique | btree | agent_id, date | sim | sim |  |
| public.agent_usage | agent_usage_pkey | btree | id | sim | sim |  |
| public.agent_usage | idx_agent_usage_agent_date | btree | agent_id, date | não | sim |  |
| public.agent_usage | idx_agent_usage_user_date | btree | user_id, date | não | sim |  |
| public.agent_usage | idx_agent_usage_user_id | btree | user_id | não | sim |  |
| public.agent_versions | agent_versions_pkey | btree | id | sim | sim |  |
| public.agent_workflow_runs | agent_workflow_runs_pkey | btree | id | sim | sim |  |
| public.agent_workflow_runs | agent_workflow_runs_workflow_id_fkey_idx | btree | workflow_id | não | sim |  |
| public.agent_workflows | agent_workflows_pkey | btree | id | sim | sim |  |
| public.agents | agents_pkey | btree | id | sim | sim |  |
| public.agents | idx_agents_updated_at | btree | updated_at | não | sim |  |
| public.agents | idx_agents_user_id | btree | user_id | não | sim |  |
| public.agents | idx_agents_user_status | btree | user_id, status | não | sim |  |
| public.agents | idx_agents_user_updated | btree | user_id, updated_at | não | sim |  |
| public.agents | idx_agents_workspace_id_fk | btree | workspace_id | não | sim |  |
| public.alert_rules | alert_rules_pkey | btree | id | sim | sim |  |
| public.alert_rules | idx_alert_rules_agent_id | btree | agent_id, created_at | não | sim | `(agent_id IS NOT NULL)` |
| public.alert_rules | idx_alert_rules_workspace_id | btree | workspace_id | não | sim |  |
| public.alerts | alerts_pkey | btree | id | sim | sim |  |
| public.alerts | idx_alerts_resolved_created_desc | btree | is_resolved, created_at | não | sim |  |
| public.api_keys | api_keys_created_by_fkey_idx | btree | created_by | não | sim |  |
| public.api_keys | api_keys_pkey | btree | id | sim | sim |  |
| public.api_keys | idx_api_keys_agent_id | btree | agent_id | não | sim |  |
| public.api_keys | idx_api_keys_hash | btree | key_hash | não | sim |  |
| public.asset_audits | asset_audits_asset_id_fkey_idx | btree | asset_id | não | sim |  |
| public.asset_audits | asset_audits_pkey | btree | id | sim | sim |  |
| public.assets | assets_pkey | btree | id | sim | sim |  |
| public.assets | idx_assets_type | btree | asset_type | não | sim |  |
| public.assets | idx_assets_workspace | btree | workspace_id | não | sim |  |
| public.audit_events | audit_events_pkey | btree | id | sim | sim |  |
| public.audit_log | audit_log_pkey1 | btree | id | sim | sim |  |
| public.audit_log_old | audit_log_pkey | btree | id | sim | sim |  |
| public.audit_log_old | idx_audit_log_action | btree | action | não | sim |  |
| public.audit_log_old | idx_audit_log_workspace | btree | workspace_id | não | sim |  |
| public.audit_log_v2 | audit_log_v2_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2 | idx_audit_log_v2_chain | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2026_09 | audit_log_v2_2026_09_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2026_09 | audit_log_v2_2026_09_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2026_10 | audit_log_v2_2026_10_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2026_10 | audit_log_v2_2026_10_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2026_11 | audit_log_v2_2026_11_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2026_11 | audit_log_v2_2026_11_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2026_12 | audit_log_v2_2026_12_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2026_12 | audit_log_v2_2026_12_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2027_01 | audit_log_v2_2027_01_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2027_01 | audit_log_v2_2027_01_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2027_02 | audit_log_v2_2027_02_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2027_02 | audit_log_v2_2027_02_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2027_03 | audit_log_v2_2027_03_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2027_03 | audit_log_v2_2027_03_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2027_04 | audit_log_v2_2027_04_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2027_04 | audit_log_v2_2027_04_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2027_05 | audit_log_v2_2027_05_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2027_05 | audit_log_v2_2027_05_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2027_06 | audit_log_v2_2027_06_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2027_06 | audit_log_v2_2027_06_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2027_07 | audit_log_v2_2027_07_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2027_07 | audit_log_v2_2027_07_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2027_08 | audit_log_v2_2027_08_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2027_08 | audit_log_v2_2027_08_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2027_09 | audit_log_v2_2027_09_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2027_09 | audit_log_v2_2027_09_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2027_10 | audit_log_v2_2027_10_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2027_10 | audit_log_v2_2027_10_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2027_11 | audit_log_v2_2027_11_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2027_11 | audit_log_v2_2027_11_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2027_12 | audit_log_v2_2027_12_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2027_12 | audit_log_v2_2027_12_pkey | btree | id, created_at | sim | sim |  |
| public.audit_log_v2_2028_01 | audit_log_v2_2028_01_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` |
| public.audit_log_v2_2028_01 | audit_log_v2_2028_01_pkey | btree | id, created_at | sim | sim |  |
| public.auth_attempts | auth_attempts_pkey | btree | id | sim | sim |  |
| public.auth_attempts | idx_auth_attempts_email_lower_success_created | btree | success, created_at | não | sim |  |
| public.auth_attempts | idx_auth_attempts_email_success_created | btree | email, success, created_at | não | sim |  |
| public.automation_logs | automation_logs_pkey | btree | id | sim | sim |  |
| public.automation_logs | automation_logs_rule_id_fkey_idx | btree | rule_id | não | sim |  |
| public.automation_rules | automation_rules_pkey | btree | id | sim | sim |  |
| public.automation_templates | automation_templates_pkey | btree | id | sim | sim |  |
| public.automation_templates | automation_templates_slug_key | btree | slug | sim | sim |  |
| public.batch_jobs | batch_jobs_created_by_fkey_idx | btree | created_by | não | sim |  |
| public.batch_jobs | batch_jobs_pkey | btree | id | sim | sim |  |
| public.bcp_test_runs | bcp_test_runs_pkey | btree | id | sim | sim |  |
| public.bcp_test_runs | bcp_test_runs_system_id_fkey_idx | btree | system_id | não | sim |  |
| public.browser_sessions | browser_sessions_pkey | btree | id | sim | sim |  |
| public.budget_events | budget_events_pkey | btree | id | sim | sim |  |
| public.budget_events | idx_budget_events_type | btree | event_type | não | sim |  |
| public.budget_events | idx_budget_events_workspace_time | btree | workspace_id, triggered_at | não | sim |  |
| public.budgets | budgets_pkey | btree | id | sim | sim |  |
| public.business_systems | business_systems_pkey | btree | id | sim | sim |  |
| public.business_systems | idx_business_systems_criticality | btree | criticality | não | sim |  |
| public.business_systems | idx_business_systems_workspace | btree | workspace_id | não | sim |  |
| public.change_approvals | change_approvals_change_id_fkey_idx | btree | change_id | não | sim |  |
| public.change_approvals | change_approvals_pkey | btree | id | sim | sim |  |
| public.change_requests | change_requests_pkey | btree | id | sim | sim |  |
| public.change_requests | idx_change_requests_workspace | btree | workspace_id | não | sim |  |
| public.chaos_experiments | chaos_experiments_pkey | btree | id | sim | sim |  |
| public.chaos_experiments | idx_chaos_active | btree | target, enabled, expires_at | não | sim | `(enabled = true)` |
| public.chaos_experiments | idx_chaos_workspace | btree | workspace_id, created_at | não | sim |  |
| public.chat_messages | chat_messages_parent_id_fkey_idx | btree | parent_id | não | sim |  |
| public.chat_messages | chat_messages_pkey | btree | id | sim | sim |  |
| public.chat_messages | idx_chat_messages_parent | btree | parent_id | não | sim | `(parent_id IS NOT NULL)` |
| public.chat_messages | idx_chat_messages_thread_created | btree | thread_id, created_at | não | sim |  |
| public.chat_threads | chat_threads_pkey | btree | id | sim | sim |  |
| public.chat_threads | idx_chat_threads_id_user | btree | id, user_id | não | sim |  |
| public.chat_threads | idx_chat_threads_user_agent | btree | user_id, agent_id, last_message_at | não | sim | `(is_archived = false)` |
| public.chat_threads | idx_chat_threads_workspace_id | btree | workspace_id | não | sim |  |
| public.chunks | chunks_pkey | btree | id | sim | sim |  |
| public.chunks | idx_chunks_active_doc | btree | document_id, chunk_version | não | sim | `is_active` |
| public.chunks | idx_chunks_bm25 | gin | bm25_tsvector | não | sim |  |
| public.chunks | idx_chunks_embed_retry | btree | created_at | não | sim | `((embedding IS NULL) AND (embed_attempts < 5))` |
| public.chunks | idx_chunks_embedding_hnsw | hnsw | embedding | não | sim | `(embedding IS NOT NULL)` |
| public.chunks | idx_chunks_embedding_pending | btree | created_at | não | sim | `((embedding IS NULL) AND (embedding_status = 'pending'::text))` |
| public.chunks | idx_chunks_embedding_status | btree | embedding_status | não | sim | `(embedding_status IS NOT NULL)` |
| public.chunks | idx_chunks_knowledge_base_id | btree | knowledge_base_id | não | sim |  |
| public.chunks | idx_chunks_level | btree | chunk_level | não | sim |  |
| public.chunks | idx_chunks_parent | btree | parent_chunk_id | não | sim |  |
| public.chunks | idx_chunks_search_vector | gin | search_vector | não | sim |  |
| public.citation_telemetry | citation_telemetry_pkey | btree | id | sim | sim |  |
| public.code_executions | code_executions_pkey | btree | id | sim | sim |  |
| public.collections | collections_pkey | btree | id | sim | sim |  |
| public.collections | idx_collections_knowledge_base_id_fk | btree | knowledge_base_id | não | sim |  |
| public.compliance_controls | compliance_controls_framework_id_fkey_idx | btree | framework_id | não | sim |  |
| public.compliance_controls | compliance_controls_pkey | btree | id | sim | sim |  |
| public.compliance_evidence | compliance_evidence_control_id_fkey_idx | btree | control_id | não | sim |  |
| public.compliance_evidence | compliance_evidence_pkey | btree | id | sim | sim |  |
| public.compliance_evidence | compliance_evidence_report_id_fkey_idx | btree | report_id | não | sim |  |
| public.compliance_frameworks | compliance_frameworks_pkey | btree | id | sim | sim |  |
| public.compliance_reports | compliance_reports_framework_id_fkey_idx | btree | framework_id | não | sim |  |
| public.compliance_reports | compliance_reports_pkey | btree | id | sim | sim |  |
| public.connector_instances | connector_instances_connector_id_fkey_idx | btree | connector_id | não | sim |  |
| public.connector_instances | connector_instances_created_by_fkey_idx | btree | created_by | não | sim |  |
| public.connector_instances | connector_instances_pkey | btree | id | sim | sim |  |
| public.connector_registry | connector_registry_pkey | btree | id | sim | sim |  |
| public.connector_registry | connector_registry_slug_key | btree | slug | sim | sim |  |
| public.consent_records | consent_records_pkey | btree | id | sim | sim |  |
| public.consent_records | consent_records_user_purpose_uidx | btree | user_id, purpose | sim | sim |  |
| public.consent_records | idx_consent_records_workspace | btree | workspace_id | não | sim |  |
| public.consent_records | idx_consent_records_workspace_id | btree | workspace_id | não | sim |  |
| public.consent_records | uq_consent_records_user_type | btree | user_id, consent_type | sim | sim |  |
| public.cost_alerts | cost_alerts_pkey | btree | id | sim | sim |  |
| public.cost_baselines | cost_baselines_escopo_uidx | btree | workspace_id, scope, scope_id, hour_of_day, day_of_week | sim | sim |  |
| public.cost_baselines | cost_baselines_pkey | btree | id | sim | sim |  |
| public.creator_payouts | creator_payouts_pkey | btree | id | sim | sim |  |
| public.credential_audit_logs | credential_audit_logs_credential_id_fkey_idx | btree | credential_id | não | sim |  |
| public.credential_audit_logs | credential_audit_logs_pkey | btree | id | sim | sim |  |
| public.credential_vault | credential_vault_created_by_fkey_idx | btree | created_by | não | sim |  |
| public.credential_vault | credential_vault_pkey | btree | id | sim | sim |  |
| public.crm_activities | crm_activities_company_id_fkey_idx | btree | company_id | não | sim |  |
| public.crm_activities | crm_activities_contact_id_fkey_idx | btree | contact_id | não | sim |  |
| public.crm_activities | crm_activities_deal_id_fkey_idx | btree | deal_id | não | sim |  |
| public.crm_activities | crm_activities_pkey | btree | id | sim | sim |  |
| public.crm_cadence_enrollments | crm_cadence_enrollments_cadence_id_fkey_idx | btree | cadence_id | não | sim |  |
| public.crm_cadence_enrollments | crm_cadence_enrollments_contact_id_fkey_idx | btree | contact_id | não | sim |  |
| public.crm_cadence_enrollments | crm_cadence_enrollments_deal_id_fkey_idx | btree | deal_id | não | sim |  |
| public.crm_cadence_enrollments | crm_cadence_enrollments_pkey | btree | id | sim | sim |  |
| public.crm_cadence_runs | crm_cadence_runs_pkey | btree | id | sim | sim |  |
| public.crm_cadence_steps | crm_cadence_steps_cadence_id_fkey_idx | btree | cadence_id | não | sim |  |
| public.crm_cadence_steps | crm_cadence_steps_pkey | btree | id | sim | sim |  |
| public.crm_cadences | crm_cadences_pkey | btree | id | sim | sim |  |
| public.crm_companies | crm_companies_pkey | btree | id | sim | sim |  |
| public.crm_contacts | crm_contacts_company_id_fkey_idx | btree | company_id | não | sim |  |
| public.crm_contacts | crm_contacts_pkey | btree | id | sim | sim |  |
| public.crm_deals | crm_deals_company_id_fkey_idx | btree | company_id | não | sim |  |
| public.crm_deals | crm_deals_contact_id_fkey_idx | btree | contact_id | não | sim |  |
| public.crm_deals | crm_deals_pipeline_id_fkey_idx | btree | pipeline_id | não | sim |  |
| public.crm_deals | crm_deals_pkey | btree | id | sim | sim |  |
| public.crm_deals | crm_deals_stage_id_fkey_idx | btree | stage_id | não | sim |  |
| public.crm_events | crm_events_pkey | btree | id | sim | sim |  |
| public.crm_events | idx_crm_events_dedupe | btree | workspace_id, event_type, dedupe_key | sim | sim | `(dedupe_key IS NOT NULL)` |
| public.crm_events | idx_crm_events_workspace_received | btree | workspace_id, received_at | não | sim |  |
| public.crm_icp_profiles | crm_icp_profiles_pkey | btree | id | sim | sim |  |
| public.crm_pipelines | crm_pipelines_pkey | btree | id | sim | sim |  |
| public.crm_stages | crm_stages_pipeline_id_fkey_idx | btree | pipeline_id | não | sim |  |
| public.crm_stages | crm_stages_pkey | btree | id | sim | sim |  |
| public.cron_schedule_executions | cron_schedule_executions_pkey | btree | id | sim | sim |  |
| public.cron_schedule_executions | idx_cron_exec_schedule | btree | schedule_id | não | sim |  |
| public.cron_schedules | cron_schedules_pkey | btree | id | sim | sim |  |
| public.data_breach_log | data_breach_log_pkey | btree | id | sim | sim |  |
| public.data_breach_log | data_breach_log_reported_by_fkey_idx | btree | reported_by | não | sim |  |
| public.data_deletion_requests | data_deletion_requests_pkey | btree | id | sim | sim |  |
| public.data_deletion_requests | idx_data_deletion_requests_workspace_id | btree | workspace_id | não | sim |  |
| public.data_processing_register | data_processing_register_created_by_fkey_idx | btree | created_by | não | sim |  |
| public.data_processing_register | data_processing_register_pkey | btree | id | sim | sim |  |
| public.data_retention_policies | data_retention_policies_created_by_fkey_idx | btree | created_by | não | sim |  |
| public.data_retention_policies | data_retention_policies_pkey | btree | id | sim | sim |  |
| public.data_retention_policies | data_retention_policies_ws_data_type_uidx | btree | workspace_id, data_type | sim | sim |  |
| public.data_retention_policies | idx_data_retention_policies_workspace_id | btree | workspace_id | não | sim |  |
| public.data_subject_requests | data_subject_requests_pkey | btree | id | sim | sim |  |
| public.data_subject_requests | idx_data_subject_requests_user_id_fk | btree | user_id | não | sim |  |
| public.datahub_sync_state | datahub_sync_state_agenda_idx | btree | enabled, next_sync_at | não | sim | `enabled` |
| public.datahub_sync_state | datahub_sync_state_origem_unica | btree | source_db, source_table | sim | sim |  |
| public.datahub_sync_state | datahub_sync_state_pkey | btree | id | sim | sim |  |
| public.dead_letter_queue | dead_letter_queue_pkey | btree | id | sim | sim |  |
| public.deploy_connections | deploy_connections_pkey | btree | id | sim | sim |  |
| public.document_ingestion_events | document_ingestion_events_pkey | btree | id | sim | sim |  |
| public.document_ingestion_events | idx_ingestion_events_ingestion | btree | ingestion_id, created_at | não | sim |  |
| public.document_ingestion_events | idx_ingestion_events_user | btree | user_id, created_at | não | sim |  |
| public.document_ingestions | document_ingestions_pkey | btree | id | sim | sim |  |
| public.document_ingestions | idx_doc_ingestions_collection | btree | collection_id | não | sim |  |
| public.document_ingestions | idx_doc_ingestions_user | btree | user_id, created_at | não | sim |  |
| public.document_ingestions | idx_document_ingestions_deduped_from_fk | btree | deduped_from | não | sim |  |
| public.document_ingestions | idx_document_ingestions_document_id_fk | btree | document_id | não | sim |  |
| public.documents | documents_collection_id_fkey_idx | btree | collection_id | não | sim |  |
| public.documents | documents_pkey | btree | id | sim | sim |  |
| public.documents | idx_documents_content_hash | btree | content_hash | não | sim | `(content_hash IS NOT NULL)` |
| public.documents | idx_documents_workspace_id | btree | workspace_id | não | sim |  |
| public.documents | uniq_documents_collection_hash | btree | collection_id, content_hash | sim | sim | `(content_hash IS NOT NULL)` |
| public.dr_drills | dr_drills_pkey | btree | id | sim | sim |  |
| public.dr_restore_logs | dr_restore_logs_drill_id_fkey_idx | btree | drill_id | não | sim |  |
| public.dr_restore_logs | dr_restore_logs_pkey | btree | id | sim | sim |  |
| public.dr_snapshots | dr_snapshots_drill_id_fkey_idx | btree | drill_id | não | sim |  |
| public.dr_snapshots | dr_snapshots_pkey | btree | id | sim | sim |  |
| public.edge_invocations | edge_invocations_pkey | btree | id | sim | sim |  |
| public.edge_invocations | idx_edge_invocations_falhas | btree | function_name, created_at | não | sim | `(ok IS FALSE)` |
| public.edge_invocations | idx_edge_invocations_fn_created | btree | function_name, created_at | não | sim |  |
| public.edge_invocations | idx_edge_invocations_user_created | btree | user_id, created_at | não | sim |  |
| public.entity_resolution_logs | entity_resolution_logs_pkey | btree | id | sim | sim |  |
| public.entity_resolution_logs | entity_resolution_logs_primary_entity_id_fkey_idx | btree | primary_entity_id | não | sim |  |
| public.environments | environments_pkey | btree | id | sim | sim |  |
| public.eval_runs | eval_runs_pkey | btree | id | sim | sim |  |
| public.evaluation_datasets | evaluation_datasets_pkey | btree | id | sim | sim |  |
| public.evaluation_runs | evaluation_runs_pkey | btree | id | sim | sim |  |
| public.evaluation_runs | idx_evaluation_runs_agent_id_fk | btree | agent_id | não | sim |  |
| public.evaluation_runs | idx_evaluation_runs_workspace_id | btree | workspace_id | não | sim |  |
| public.evento_destino | evento_destino_pkey | btree | destino | sim | sim |  |
| public.evento_entrega | evento_entrega_destino_fkey_idx | btree | destino | não | sim |  |
| public.evento_entrega | evento_entrega_pkey | btree | evento_id, destino | sim | sim |  |
| public.evento_entrega | evento_entrega_pronta_idx | btree | proxima_em | não | sim | `(status = ANY (ARRAY['pendente'::text, 'falha'::text]))` |
| public.evento_inbox | evento_inbox_pkey | btree | evento_id | sim | sim |  |
| public.evento_inbox | evento_inbox_tipo_idx | btree | tipo, recebido_em | não | sim |  |
| public.evento_outbox | evento_outbox_pkey | btree | evento_id | sim | sim |  |
| public.evento_outbox | evento_outbox_tipo_idx | btree | tipo, publicado_em | não | sim |  |
| public.execution_history | execution_history_created_by_fkey_idx | btree | created_by | não | sim |  |
| public.execution_history | execution_history_pkey | btree | id | sim | sim |  |
| public.finetune_jobs | finetune_jobs_pkey | btree | id | sim | sim |  |
| public.forensic_snapshots | forensic_snapshots_pkey | btree | id | sim | sim |  |
| public.forensic_snapshots | forensic_snapshots_workspace_id_fkey_idx | btree | workspace_id | não | sim |  |
| public.forensic_snapshots | idx_forensic_snapshots_created | btree | created_at | não | sim |  |
| public.forensic_snapshots | idx_forensic_snapshots_execution | btree | execution_id, step_index | não | sim |  |
| public.forum_posts | forum_posts_parent_post_id_fkey_idx | btree | parent_post_id | não | sim |  |
| public.forum_posts | forum_posts_pkey | btree | id | sim | sim |  |
| public.forum_posts | forum_posts_thread_id_fkey_idx | btree | thread_id | não | sim |  |
| public.forum_threads | forum_threads_help_center_id_fkey_idx | btree | help_center_id | não | sim |  |
| public.forum_threads | forum_threads_pkey | btree | id | sim | sim |  |
| public.freeze_windows | freeze_windows_pkey | btree | id | sim | sim |  |
| public.freeze_windows | idx_freeze_windows_starts | btree | starts_at | não | sim |  |
| public.freeze_windows | idx_freeze_windows_workspace | btree | workspace_id | não | sim |  |
| public.game_day_events | game_day_events_pkey | btree | id | sim | sim |  |
| public.game_day_events | idx_game_day_events_drill | btree | game_day_id, occurred_at | não | sim |  |
| public.game_day_scorecards | game_day_scorecards_game_day_id_key | btree | game_day_id | sim | sim |  |
| public.game_day_scorecards | game_day_scorecards_pkey | btree | id | sim | sim |  |
| public.game_days | game_days_pkey | btree | id | sim | sim |  |
| public.game_days | idx_game_days_status | btree | status | não | sim | `(status = ANY (ARRAY['scheduled'::text, 'running'::text]))` |
| public.game_days | idx_game_days_workspace | btree | workspace_id, scheduled_at | não | sim |  |
| public.geo_allowed_countries | geo_allowed_countries_pkey | btree | id | sim | sim |  |
| public.graph_executions | graph_executions_graph_id_fkey_idx | btree | graph_id | não | sim |  |
| public.graph_executions | graph_executions_pkey | btree | id | sim | sim |  |
| public.guardrail_policies | guardrail_policies_pkey | btree | id | sim | sim |  |
| public.help_centers | help_centers_knowledge_base_id_fkey_idx | btree | knowledge_base_id | não | sim |  |
| public.help_centers | help_centers_pkey | btree | id | sim | sim |  |
| public.hf_config | hf_config_pkey | btree | id | sim | sim |  |
| public.hf_config | hf_config_workspace_uidx | btree | workspace_id | sim | sim |  |
| public.hf_config | idx_hf_config_workspace_id | btree | workspace_id | não | sim |  |
| public.ia_credito_acerto_de_venda | ia_credito_acerto_de_venda_dp_colaborador_id_fkey_idx | btree | dp_colaborador_id | não | sim |  |
| public.ia_credito_acerto_de_venda | ia_credito_acerto_de_venda_pkey | btree | evento_id, papel | sim | sim |  |
| public.ia_credito_acerto_de_venda | ix_ia_credito_acerto_de_venda_pedido | btree | pedido_id, papel | não | sim |  |
| public.ia_credito_colaborador | ia_credito_colaborador_pkey | btree | dp_colaborador_id | sim | sim |  |
| public.ia_credito_colaborador | ia_credito_colaborador_user_id_fkey_idx | btree | user_id | não | sim |  |
| public.ia_credito_colaborador | ux_ia_credito_colaborador_email_ativo | btree |  | sim | sim | `ativo` |
| public.ia_credito_colaborador | ux_ia_credito_colaborador_user | btree | user_id | sim | sim | `(user_id IS NOT NULL)` |
| public.ia_credito_evento_processado | ia_credito_evento_processado_pkey | btree | evento_id | sim | sim |  |
| public.ia_credito_lancamento | ia_credito_lancamento_feito_por_fkey_idx | btree | feito_por | não | sim |  |
| public.ia_credito_lancamento | ia_credito_lancamento_pkey | btree | id | sim | sim |  |
| public.ia_credito_lancamento | ia_credito_lancamento_seq_key | btree | seq | sim | sim |  |
| public.ia_credito_lancamento | ix_ia_credito_lancamento_extrato | btree | dp_colaborador_id, criado_em | não | sim |  |
| public.ia_credito_lancamento | ix_ia_credito_lancamento_sistema | btree | sistema_origem, funcao, criado_em | não | sim |  |
| public.ia_credito_lancamento | ux_ia_credito_lancamento_idempotencia | btree | tipo, dp_colaborador_id, referencia | sim | sim | `(referencia IS NOT NULL)` |
| public.ia_credito_papel | ia_credito_papel_concedido_por_fkey_idx | btree | concedido_por | não | sim |  |
| public.ia_credito_papel | ia_credito_papel_pkey | btree | id | sim | sim |  |
| public.ia_credito_papel | ia_credito_papel_revogado_por_fkey_idx | btree | revogado_por | não | sim |  |
| public.ia_credito_papel | ia_credito_papel_user_id_fkey_idx | btree | user_id | não | sim |  |
| public.ia_credito_papel | ux_ia_credito_papel_ativo | btree | user_id, papel | sim | sim | `(revogado_em IS NULL)` |
| public.ia_credito_pedido_extra | ia_credito_pedido_extra_decidido_por_fkey_idx | btree | decidido_por | não | sim |  |
| public.ia_credito_pedido_extra | ia_credito_pedido_extra_dp_colaborador_id_fkey_idx | btree | dp_colaborador_id | não | sim |  |
| public.ia_credito_pedido_extra | ia_credito_pedido_extra_lancamento_id_fkey_idx | btree | lancamento_id | não | sim |  |
| public.ia_credito_pedido_extra | ia_credito_pedido_extra_pkey | btree | id | sim | sim |  |
| public.ia_credito_pedido_extra | ix_ia_credito_pedido_extra_pendente | btree | situacao, criado_em | não | sim |  |
| public.ia_credito_regra | ia_credito_regra_criado_por_fkey_idx | btree | criado_por | não | sim |  |
| public.ia_credito_regra | ia_credito_regra_pkey | btree | id | sim | sim |  |
| public.ia_credito_regra | ia_credito_regra_venda_por_fkey_idx | btree | venda_por | não | sim |  |
| public.ia_credito_regra | ix_ia_credito_regra_vigente | btree | criado_em | não | sim |  |
| public.ia_parametro | ia_parametro_criado_por_fkey_idx | btree | criado_por | não | sim |  |
| public.ia_parametro | ia_parametro_pkey | btree | id | sim | sim |  |
| public.ia_parametro | ix_ia_parametro_chave_versao | btree | chave, criado_em, id | não | sim |  |
| public.ia_parametro_estado | ia_parametro_estado_ligado_por_fkey_idx | btree | ligado_por | não | sim |  |
| public.ia_parametro_estado | ia_parametro_estado_pkey | btree | id | sim | sim |  |
| public.idempotency_keys | idempotency_keys_key_uidx | btree | key | sim | sim |  |
| public.idempotency_keys | idempotency_keys_pkey | btree | id | sim | sim |  |
| public.incident_playbooks | incident_playbooks_pkey | btree | id | sim | sim |  |
| public.incident_runs | incident_runs_pkey | btree | id | sim | sim |  |
| public.incident_runs | incident_runs_playbook_id_fkey_idx | btree | playbook_id | não | sim |  |
| public.installed_templates | installed_templates_installed_by_fkey_idx | btree | installed_by | não | sim |  |
| public.installed_templates | installed_templates_pkey | btree | id | sim | sim |  |
| public.installed_templates | installed_templates_template_id_fkey_idx | btree | template_id | não | sim |  |
| public.ip_rate_limits | ip_rate_limits_pkey | btree | id | sim | sim |  |
| public.ip_rate_limits | ux_ip_rate_limits_ip_action | btree | ip_address, action | sim | sim | `((ip_address IS NOT NULL) AND (action IS NOT NULL))` |
| public.ip_whitelist | ip_whitelist_pkey | btree | id | sim | sim |  |
| public.ir_playbook_steps | ir_playbook_steps_pkey | btree | id | sim | sim |  |
| public.ir_playbook_steps | ir_playbook_steps_playbook_id_fkey_idx | btree | playbook_id | não | sim |  |
| public.ir_playbooks | idx_ir_playbooks_workspace | btree | workspace_id | não | sim |  |
| public.ir_playbooks | ir_playbooks_pkey | btree | id | sim | sim |  |
| public.ir_tabletop_exercises | idx_ir_tabletop_scheduled | btree | scheduled_for | não | sim |  |
| public.ir_tabletop_exercises | idx_ir_tabletop_workspace | btree | workspace_id | não | sim |  |
| public.ir_tabletop_exercises | ir_tabletop_exercises_pkey | btree | id | sim | sim |  |
| public.kb_article_versions | kb_article_versions_article_id_fkey_idx | btree | article_id | não | sim |  |
| public.kb_article_versions | kb_article_versions_pkey | btree | id | sim | sim |  |
| public.kb_articles | kb_articles_help_center_id_fkey_idx | btree | help_center_id | não | sim |  |
| public.kb_articles | kb_articles_knowledge_base_id_fkey_idx | btree | knowledge_base_id | não | sim |  |
| public.kb_articles | kb_articles_pkey | btree | id | sim | sim |  |
| public.kb_query_gaps | kb_query_gaps_kb_query_uidx | btree | knowledge_base_id, query_normalized | sim | sim |  |
| public.kb_query_gaps | kb_query_gaps_pkey | btree | id | sim | sim |  |
| public.kb_query_gaps | kb_query_gaps_resolved_article_id_fkey_idx | btree | resolved_article_id | não | sim |  |
| public.kb_translations | kb_translations_article_id_fkey_idx | btree | article_id | não | sim |  |
| public.kb_translations | kb_translations_pkey | btree | id | sim | sim |  |
| public.knowledge_bases | idx_knowledge_bases_workspace_id | btree | workspace_id | não | sim |  |
| public.knowledge_bases | knowledge_bases_pkey | btree | id | sim | sim |  |
| public.knowledge_entities | knowledge_entities_pkey | btree | id | sim | sim |  |
| public.knowledge_graph_health | idx_knowledge_graph_health_ws | btree | workspace_id | sim | sim |  |
| public.knowledge_links | knowledge_links_pkey | btree | id | sim | sim |  |
| public.knowledge_relations | knowledge_relations_pkey | btree | id | sim | sim |  |
| public.knowledge_relations | knowledge_relations_source_id_fkey_idx | btree | source_id | não | sim |  |
| public.knowledge_relations | knowledge_relations_target_id_fkey_idx | btree | target_id | não | sim |  |
| public.lgpd_settings | lgpd_settings_lgpd_accepted_by_fkey_idx | btree | lgpd_accepted_by | não | sim |  |
| public.lgpd_settings | lgpd_settings_pkey | btree | id | sim | sim |  |
| public.lgpd_settings | lgpd_settings_workspace_uidx | btree | workspace_id | sim | sim |  |
| public.managed_secrets | idx_managed_secrets_next_rotation | btree | next_rotation_due | não | sim |  |
| public.managed_secrets | idx_managed_secrets_workspace | btree | workspace_id | não | sim |  |
| public.managed_secrets | managed_secrets_pkey | btree | id | sim | sim |  |
| public.mcp_servers | idx_mcp_servers_workspace | btree | workspace_id | não | sim |  |
| public.mcp_servers | mcp_servers_pkey | btree | id | sim | sim |  |
| public.mcp_tools | idx_mcp_tools_server_id | btree | server_id | não | sim |  |
| public.mcp_tools | idx_mcp_tools_workspace_id | btree | workspace_id | não | sim |  |
| public.mcp_tools | mcp_tools_pkey | btree | id | sim | sim |  |
| public.model_pricing | model_pricing_pkey | btree | id | sim | sim |  |
| public.model_pricing | model_pricing_uma_faixa_aberta_key | btree | model_pattern | sim | sim | `(effective_to IS NULL)` |
| public.model_pricing | model_pricing_vigencia_idx | btree | model_pattern, effective_from | não | sim |  |
| public.notebook_canvases | notebook_canvases_notebook_id_fkey_idx | btree | notebook_id | não | sim |  |
| public.notebook_canvases | notebook_canvases_pkey | btree | id | sim | sim |  |
| public.notebook_note_templates | notebook_note_templates_collection_id_fkey_idx | btree | collection_id | não | sim |  |
| public.notebook_note_templates | notebook_note_templates_pkey | btree | id | sim | sim |  |
| public.notebook_note_versions | notebook_note_versions_note_id_fkey_idx | btree | note_id | não | sim |  |
| public.notebook_note_versions | notebook_note_versions_pkey | btree | id | sim | sim |  |
| public.notebook_notes | notebook_notes_collection_id_fkey_idx | btree | collection_id | não | sim |  |
| public.notebook_notes | notebook_notes_pkey | btree | id | sim | sim |  |
| public.notebook_podcasts | notebook_podcasts_notebook_id_fkey_idx | btree | notebook_id | não | sim |  |
| public.notebook_podcasts | notebook_podcasts_pkey | btree | id | sim | sim |  |
| public.notification_templates | idx_notification_templates_workspace_id | btree | workspace_id | não | sim |  |
| public.notification_templates | notification_templates_pkey | btree | id | sim | sim |  |
| public.notifications | idx_notifications_template_id | btree | template_id | não | sim |  |
| public.notifications | notifications_pkey | btree | id | sim | sim |  |
| public.oncall_schedule | oncall_schedule_pkey | btree | id | sim | sim |  |
| public.oncall_schedule_emails | idx_oce_user | btree | user_id | não | sim |  |
| public.oncall_schedule_emails | idx_oce_workspace | btree | workspace_id | não | sim |  |
| public.oncall_schedule_emails | oncall_schedule_emails_pkey | btree | id | sim | sim |  |
| public.oncall_schedule_emails | oncall_schedule_emails_schedule_id_fkey_idx | btree | schedule_id | não | sim |  |
| public.openclaw_agent_templates | openclaw_agent_templates_pkey | btree | id | sim | sim |  |
| public.openclaw_deployments | openclaw_deployments_pkey | btree | id | sim | sim |  |
| public.openclaw_events | idx_openclaw_events_kind_created | btree | kind, created_at | não | sim |  |
| public.openclaw_events | idx_openclaw_events_wh_nonce | btree | created_at | não | sim | `(kind = 'wh.nonce'::text)` |
| public.openclaw_events | idx_openclaw_events_workspace_created | btree | workspace_id, created_at | não | sim |  |
| public.openclaw_events | openclaw_events_pkey | btree | id | sim | sim |  |
| public.openclaw_whatsapp_instances | openclaw_whatsapp_instances_pkey | btree | id | sim | sim |  |
| public.openclaw_whatsapp_messages | idx_openclaw_whatsapp_msgs_external | btree | instance_id, external_message_id | sim | sim | `(external_message_id IS NOT NULL)` |
| public.openclaw_whatsapp_messages | openclaw_whatsapp_messages_instance_id_fkey_idx | btree | instance_id | não | sim |  |
| public.openclaw_whatsapp_messages | openclaw_whatsapp_messages_pkey | btree | id | sim | sim |  |
| public.oracle_history | idx_oracle_history_created | btree | created_at | não | sim |  |
| public.oracle_history | idx_oracle_history_mode | btree | mode | não | sim |  |
| public.oracle_history | idx_oracle_history_preset | btree | preset_id | não | sim |  |
| public.oracle_history | idx_oracle_history_user_created | btree | user_id, created_at | não | sim |  |
| public.oracle_history | idx_oracle_history_user_id | btree | user_id | não | sim |  |
| public.oracle_history | oracle_history_pkey | btree | id | sim | sim |  |
| public.pentest_engagements | pentest_engagements_pkey | btree | id | sim | sim |  |
| public.pentest_findings | idx_pentest_findings_discovered | btree | discovered_at | não | sim |  |
| public.pentest_findings | idx_pentest_findings_workspace | btree | workspace_id | não | sim |  |
| public.pentest_findings | pentest_findings_pkey | btree | id | sim | sim |  |
| public.permissions | idx_permissions_key_unique | btree | key | sim | sim | `(key IS NOT NULL)` |
| public.permissions | permissions_pkey | btree | id | sim | sim |  |
| public.personal_data_inventory | personal_data_inventory_created_by_fkey_idx | btree | created_by | não | sim |  |
| public.personal_data_inventory | personal_data_inventory_pkey | btree | id | sim | sim |  |
| public.pg_net_smoke_runs | idx_pg_net_smoke_runs_run_at | btree | run_at | não | sim |  |
| public.pg_net_smoke_runs | pg_net_smoke_runs_pkey | btree | id | sim | sim |  |
| public.platform_admins | platform_admins_granted_by_fkey_idx | btree | granted_by | não | sim |  |
| public.platform_admins | platform_admins_pkey | btree | user_id | sim | sim |  |
| public.postmortem_action_items | postmortem_action_items_pkey | btree | id | sim | sim |  |
| public.postmortem_action_items | postmortem_action_items_postmortem_id_fkey_idx | btree | postmortem_id | não | sim |  |
| public.postmortems | postmortems_pkey | btree | id | sim | sim |  |
| public.prompt_ab_tests | idx_prompt_ab_tests_agent_id | btree | agent_id | não | sim |  |
| public.prompt_ab_tests | prompt_ab_tests_pkey | btree | id | sim | sim |  |
| public.prompt_ab_tests | prompt_ab_tests_variant_a_prompt_id_fkey_idx | btree | variant_a_prompt_id | não | sim |  |
| public.prompt_ab_tests | prompt_ab_tests_variant_b_prompt_id_fkey_idx | btree | variant_b_prompt_id | não | sim |  |
| public.prompt_experiment_runs | prompt_experiment_runs_experiment_id_fkey_idx | btree | experiment_id | não | sim |  |
| public.prompt_experiment_runs | prompt_experiment_runs_pkey | btree | id | sim | sim |  |
| public.prompt_experiments | prompt_experiments_pkey | btree | id | sim | sim |  |
| public.prompt_versions | idx_prompt_versions_agent_version | btree | agent_id, version | não | sim |  |
| public.prompt_versions | prompt_versions_pkey | btree | id | sim | sim |  |
| public.queue_items | queue_items_pkey | btree | id | sim | sim |  |
| public.queue_items | queue_items_queue_id_fkey_idx | btree | queue_id | não | sim |  |
| public.rate_limit_entries | idx_rate_limit_entries_id_ts | btree | identifier, timestamp_ms | não | sim |  |
| public.rate_limit_entries | idx_rate_limit_entries_identifier | btree | identifier | não | sim |  |
| public.rate_limit_entries | idx_rate_limit_entries_timestamp | btree | timestamp_ms | não | sim |  |
| public.rate_limit_entries | rate_limit_entries_pkey | btree | id | sim | sim |  |
| public.rate_limit_entries | rate_limit_entries_unique | btree | identifier, timestamp_ms | sim | sim |  |
| public.rate_limit_hits | idx_rate_limit_hits_lookup | btree | identifier, bucket, created_at | não | sim |  |
| public.rate_limit_hits | rate_limit_hits_pkey | btree | id | sim | sim |  |
| public.rate_limit_logs | rate_limit_logs_pkey | btree | id | sim | sim |  |
| public.replay_forks | replay_forks_pkey | btree | id | sim | sim |  |
| public.restore_field_presets | idx_restore_field_presets_one_default | btree | user_id | sim | sim | `(is_default = true)` |
| public.restore_field_presets | idx_restore_field_presets_user | btree | user_id, created_at | não | sim |  |
| public.restore_field_presets | restore_field_presets_pkey | btree | id | sim | sim |  |
| public.restore_field_presets | restore_field_presets_user_name_unique | btree | user_id, name | sim | sim |  |
| public.retention_job_runs | retention_job_runs_pkey | btree | id | sim | sim |  |
| public.risk_register | idx_risk_register_workspace | btree | workspace_id | não | sim |  |
| public.risk_register | risk_register_pkey | btree | id | sim | sim |  |
| public.risk_register | risk_register_related_finding_id_fkey_idx | btree | related_finding_id | não | sim |  |
| public.risk_review_events | idx_risk_reviews_risk | btree | risk_id, reviewed_at | não | sim |  |
| public.risk_review_events | risk_review_events_pkey | btree | id | sim | sim |  |
| public.role_permissions | idx_role_permissions_permission_id | btree | permission_id | não | sim |  |
| public.role_permissions | idx_role_permissions_role_id | btree | role_id | não | sim |  |
| public.role_permissions | idx_role_permissions_role_permission_unique | btree | role_id, permission_id | sim | sim | `((role_id IS NOT NULL) AND (permission_id IS NOT NULL))` |
| public.role_permissions | role_permissions_pkey | btree | id | sim | sim |  |
| public.roles | roles_key_unique | btree | key | sim | sim |  |
| public.roles | roles_pkey | btree | id | sim | sim |  |
| public.sbom_components | sbom_components_pkey | btree | id | sim | sim |  |
| public.sbom_components | sbom_components_snapshot_id_fkey_idx | btree | snapshot_id | não | sim |  |
| public.sbom_snapshots | sbom_snapshots_pkey | btree | id | sim | sim |  |
| public.secret_rotation_events | idx_secret_rotation_events_secret | btree | secret_id, rotated_at | não | sim |  |
| public.secret_rotation_events | secret_rotation_events_pkey | btree | id | sim | sim |  |
| public.security_alerts | idx_security_alerts_abertos_categoria | btree | category, created_at | não | sim | `(is_resolved = false)` |
| public.security_alerts | security_alerts_pkey | btree | id | sim | sim |  |
| public.security_config | security_config_pkey | btree | config_key | sim | sim |  |
| public.security_events | idx_security_events_severity | btree | severity, created_at | não | sim | `(severity = ANY (ARRAY['high'::text, 'critical'::text]))` |
| public.security_events | idx_security_events_type | btree | event_type | não | sim |  |
| public.security_events | idx_security_events_ws | btree | workspace_id, created_at | não | sim |  |
| public.security_events | security_events_pkey | btree | id | sim | sim |  |
| public.semantic_dictionary | semantic_dictionary_pkey | btree | object_key | sim | sim |  |
| public.session_traces | idx_session_traces_session_created | btree | session_id, created_at | não | sim |  |
| public.session_traces | session_traces_pkey | btree | id | sim | sim |  |
| public.sessions | sessions_pkey | btree | id | sim | sim |  |
| public.skill_harvest_candidates | skill_harvest_candidates_content_hash_uidx | btree | content_hash | sim | sim |  |
| public.skill_harvest_candidates | skill_harvest_candidates_pkey | btree | id | sim | sim |  |
| public.skill_harvest_candidates | skill_harvest_candidates_promoted_skill_id_fkey_idx | btree | promoted_skill_id | não | sim |  |
| public.skill_harvest_candidates | skill_harvest_candidates_run_id_fkey_idx | btree | run_id | não | sim |  |
| public.skill_harvest_checkpoints | skill_harvest_checkpoints_pkey | btree | id | sim | sim |  |
| public.skill_harvest_checkpoints | skill_harvest_checkpoints_user_repo_uidx | btree | user_id, repo_key | sim | sim |  |
| public.skill_harvest_runs | skill_harvest_runs_pkey1 | btree | id | sim | sim |  |
| public.skill_harvest_runs_old | skill_harvest_runs_pkey | btree | id | sim | sim |  |
| public.skill_marketplace_meta | skill_marketplace_meta_pkey | btree | id | sim | sim |  |
| public.skill_marketplace_meta | skill_marketplace_meta_skill_uidx | btree | skill_id | sim | sim |  |
| public.skill_purchases | skill_purchases_pkey | btree | id | sim | sim |  |
| public.skill_reclassification_reviews | skill_reclassification_reviews_pkey1 | btree | id | sim | sim |  |
| public.skill_reclassification_reviews_old | skill_reclassification_reviews_pkey | btree | id | sim | sim |  |
| public.skill_registry | skill_registry_pkey1 | btree | id | sim | sim |  |
| public.skill_registry | skill_registry_slug_key | btree | slug | sim | sim |  |
| public.skill_registry_old | skill_registry_pkey | btree | id | sim | sim |  |
| public.skill_reviews | skill_reviews_pkey | btree | id | sim | sim |  |
| public.skill_reviews | skill_reviews_skill_reviewer_uidx | btree | skill_id, reviewer_id | sim | sim |  |
| public.slack_agent_notifications | slack_agent_notifications_pkey | btree | id | sim | sim |  |
| public.slack_bot_bindings | slack_bot_bindings_pkey | btree | id | sim | sim |  |
| public.slack_channel_routes | slack_channel_routes_pkey | btree | id | sim | sim |  |
| public.slack_dispatch_dlq | idx_slack_dlq_pending | btree | next_retry_at | não | sim | `(resolved_at IS NULL)` |
| public.slack_dispatch_dlq | idx_slack_dlq_workspace | btree | workspace_id, created_at | não | sim |  |
| public.slack_dispatch_dlq | slack_dispatch_dlq_pkey | btree | id | sim | sim |  |
| public.slack_event_dedupe | idx_slack_event_dedupe_expires | btree | expires_at | não | sim |  |
| public.slack_event_dedupe | slack_event_dedupe_pkey | btree | event_id | sim | sim |  |
| public.slack_rag_sources | slack_rag_sources_pkey | btree | id | sim | sim |  |
| public.slack_user_cache | slack_user_cache_pkey | btree | id | sim | sim |  |
| public.slack_workspace_config | slack_workspace_config_pkey | btree | id | sim | sim |  |
| public.slack_workspace_config | slack_workspace_config_workspace_uidx | btree | workspace_id | sim | sim |  |
| public.spans | spans_pkey | btree | id | sim | sim |  |
| public.synthetic_checks | synthetic_checks_pkey | btree | id | sim | sim |  |
| public.synthetic_results | synthetic_results_check_id_fkey_idx | btree | check_id | não | sim |  |
| public.synthetic_results | synthetic_results_pkey | btree | id | sim | sim |  |
| public.task_queues | task_queues_pkey | btree | id | sim | sim |  |
| public.template_skill_links | template_skill_links_pkey | btree | id | sim | sim |  |
| public.template_skill_links | template_skill_links_skill_id_fkey_idx | btree | skill_id | não | sim |  |
| public.template_skill_links | template_skill_links_template_skill_uidx | btree | template_id, skill_id | sim | sim |  |
| public.test_cases | test_cases_dataset_id_fkey_idx | btree | dataset_id | não | sim |  |
| public.test_cases | test_cases_pkey | btree | id | sim | sim |  |
| public.tool_integrations | tool_integrations_pkey | btree | id | sim | sim |  |
| public.tool_policies | tool_policies_pkey | btree | id | sim | sim |  |
| public.tool_policies | tool_policies_tool_integration_id_fkey_idx | btree | tool_integration_id | não | sim |  |
| public.tool_policies | ux_tool_policies_agent_nome | btree | agent_id | sim | sim | `((agent_id IS NOT NULL) AND ((config ->> 'name'::text) IS NOT NULL))` |
| public.trace_events | idx_trace_events_created_desc | btree | created_at | não | sim |  |
| public.trace_events | idx_trace_events_session | btree | session_trace_id, created_at | não | sim |  |
| public.trace_events | idx_trace_events_session_trace_id | btree | session_trace_id | não | sim |  |
| public.trace_events | idx_trace_events_trace_created | btree | session_trace_id, created_at | não | sim |  |
| public.trace_events | trace_events_pkey | btree | id | sim | sim |  |
| public.trace_events_v2 | trace_events_v2_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2026_09 | trace_events_v2_2026_09_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2026_10 | trace_events_v2_2026_10_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2026_11 | trace_events_v2_2026_11_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2026_12 | trace_events_v2_2026_12_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2027_01 | trace_events_v2_2027_01_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2027_02 | trace_events_v2_2027_02_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2027_03 | trace_events_v2_2027_03_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2027_04 | trace_events_v2_2027_04_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2027_05 | trace_events_v2_2027_05_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2027_06 | trace_events_v2_2027_06_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2027_07 | trace_events_v2_2027_07_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2027_08 | trace_events_v2_2027_08_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2027_09 | trace_events_v2_2027_09_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2027_10 | trace_events_v2_2027_10_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2027_11 | trace_events_v2_2027_11_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2027_12 | trace_events_v2_2027_12_pkey | btree | id, created_at | sim | sim |  |
| public.trace_events_v2_2028_01 | trace_events_v2_2028_01_pkey | btree | id, created_at | sim | sim |  |
| public.traces | traces_pkey | btree | id | sim | sim |  |
| public.usage_records | usage_records_caller_idx | btree |  | não | sim | `(record_type = 'llm_call'::text)` |
| public.usage_records | usage_records_pkey | btree | id | sim | sim |  |
| public.user_2fa | user_2fa_pkey | btree | id | sim | sim |  |
| public.user_2fa | user_2fa_user_id_key | btree | user_id | sim | sim |  |
| public.user_filter_preferences | user_filter_preferences_pkey1 | btree | id | sim | sim |  |
| public.user_filter_preferences | user_filter_preferences_user_id_scope_key | btree | user_id, scope | sim | sim |  |
| public.user_filter_preferences_old | user_filter_preferences_pkey | btree | id | sim | sim |  |
| public.user_research_configs | user_research_configs_pkey | btree | id | sim | sim |  |
| public.user_research_configs | user_research_configs_user_uidx | btree | user_id | sim | sim |  |
| public.user_roles | idx_user_roles_workspace_id_fk | btree | workspace_id | não | sim |  |
| public.user_roles | user_roles_pkey | btree | id | sim | sim |  |
| public.user_roles | user_roles_user_workspace_uidx | btree | user_id, workspace_id | sim | sim |  |
| public.vector_indexes | idx_vector_indexes_knowledge_base_id_fk | btree | knowledge_base_id | não | sim |  |
| public.vector_indexes | vector_indexes_pkey | btree | id | sim | sim |  |
| public.vendor_assessments | vendor_assessments_pkey | btree | id | sim | sim |  |
| public.vendor_assessments | vendor_assessments_vendor_id_fkey_idx | btree | vendor_id | não | sim |  |
| public.vendor_documents | vendor_documents_pkey | btree | id | sim | sim |  |
| public.vendor_documents | vendor_documents_vendor_id_fkey_idx | btree | vendor_id | não | sim |  |
| public.vendors | idx_vendors_criticality | btree | criticality | não | sim |  |
| public.vendors | idx_vendors_workspace | btree | workspace_id | não | sim |  |
| public.vendors | vendors_pkey | btree | id | sim | sim |  |
| public.voice_sessions | voice_sessions_pkey | btree | id | sim | sim |  |
| public.vulnerability_findings | vulnerability_findings_component_id_fkey_idx | btree | component_id | não | sim |  |
| public.vulnerability_findings | vulnerability_findings_pkey | btree | id | sim | sim |  |
| public.vulnerability_findings | vulnerability_findings_snapshot_id_fkey_idx | btree | snapshot_id | não | sim |  |
| public.webhook_delivery_logs | webhook_delivery_logs_pkey | btree | id | sim | sim |  |
| public.webhook_delivery_logs | webhook_delivery_logs_webhook_endpoint_id_fkey_idx | btree | webhook_endpoint_id | não | sim |  |
| public.webhook_endpoints | idx_webhook_endpoints_workspace | btree | workspace_id | não | sim |  |
| public.webhook_endpoints | idx_webhooks_path | btree | path | não | sim |  |
| public.webhook_endpoints | idx_webhooks_status | btree | status | não | sim |  |
| public.webhook_endpoints | webhook_endpoints_path_key | btree | path | sim | sim |  |
| public.webhook_endpoints | webhook_endpoints_pkey | btree | id | sim | sim |  |
| public.webhook_events | idx_webhook_events_source_created | btree | source, created_at | não | sim | `(source IS NOT NULL)` |
| public.webhook_events | idx_webhook_events_source_event | btree | webhook_id, external_event_id | sim | sim | `(external_event_id IS NOT NULL)` |
| public.webhook_events | idx_webhook_events_webhook | btree | webhook_id, created_at | não | sim |  |
| public.webhook_events | idx_webhook_events_workspace | btree | workspace_id | não | sim |  |
| public.webhook_events | uq_webhook_events_origem_externa | btree | workspace_id, source, external_event_id | sim | sim | `((webhook_id IS NULL) AND (external_event_id IS NOT NULL))` |
| public.webhook_events | webhook_events_pkey | btree | id | sim | sim |  |
| public.whatsapp_webhook_events | idx_wa_webhook_dedup | btree | provider, message_id | sim | sim | `(message_id IS NOT NULL)` |
| public.whatsapp_webhook_events | idx_whatsapp_webhook_events_agent_id_fk | btree | agent_id | não | sim |  |
| public.whatsapp_webhook_events | idx_whatsapp_webhook_events_workspace_id_fk | btree | workspace_id | não | sim |  |
| public.whatsapp_webhook_events | whatsapp_webhook_events_pkey | btree | id | sim | sim |  |
| public.whatsapp_webhook_events | whatsapp_webhook_events_routed_agent_id_fkey_idx | btree | routed_agent_id | não | sim |  |
| public.workflow_checkpoints | workflow_checkpoints_execution_id_fkey_idx | btree | execution_id | não | sim |  |
| public.workflow_checkpoints | workflow_checkpoints_pkey | btree | id | sim | sim |  |
| public.workflow_executions | idx_workflow_executions_workflow | btree | workflow_id | não | sim |  |
| public.workflow_executions | idx_workflow_executions_workspace_id | btree | workspace_id | não | sim |  |
| public.workflow_executions | workflow_executions_pkey | btree | id | sim | sim |  |
| public.workflow_handoffs | workflow_handoffs_execution_id_fkey_idx | btree | execution_id | não | sim |  |
| public.workflow_handoffs | workflow_handoffs_pkey | btree | id | sim | sim |  |
| public.workflow_runs | workflow_runs_pkey | btree | id | sim | sim |  |
| public.workflow_runs | workflow_runs_workflow_id_fkey_idx | btree | workflow_id | não | sim |  |
| public.workflow_step_runs | workflow_step_runs_pkey | btree | id | sim | sim |  |
| public.workflow_step_runs | workflow_step_runs_workflow_run_id_fkey_idx | btree | workflow_run_id | não | sim |  |
| public.workflow_step_runs | workflow_step_runs_workflow_step_id_fkey_idx | btree | workflow_step_id | não | sim |  |
| public.workflow_steps | workflow_steps_pkey | btree | id | sim | sim |  |
| public.workflow_steps | workflow_steps_workflow_id_fkey_idx | btree | workflow_id | não | sim |  |
| public.workflows | idx_workflows_workspace | btree | workspace_id | não | sim |  |
| public.workflows | workflows_pkey | btree | id | sim | sim |  |
| public.workspace_budgets | workspace_budgets_pkey | btree | id | sim | sim |  |
| public.workspace_budgets | workspace_budgets_workspace_uidx | btree | workspace_id | sim | sim |  |
| public.workspace_member_emails | idx_wme_user | btree | user_id | não | sim |  |
| public.workspace_member_emails | idx_wme_workspace | btree | workspace_id | não | sim |  |
| public.workspace_member_emails | workspace_member_emails_pkey | btree | member_id | sim | sim |  |
| public.workspace_members | idx_workspace_members_user_id | btree | user_id | não | sim |  |
| public.workspace_members | idx_workspace_members_workspace_id | btree | workspace_id | não | sim |  |
| public.workspace_members | workspace_members_pkey | btree | id | sim | sim |  |
| public.workspace_members | workspace_members_workspace_id_user_id_key | btree | workspace_id, user_id | sim | sim |  |
| public.workspace_secrets | idx_workspace_secrets_workspace | btree | workspace_id, key_name | não | sim |  |
| public.workspace_secrets | workspace_secrets_pkey | btree | id | sim | sim |  |
| public.workspace_secrets | workspace_secrets_workspace_id_key_name_key | btree | workspace_id, key_name | sim | sim |  |
| public.workspaces | idx_workspaces_owner_id_fk | btree | owner_id | não | sim |  |
| public.workspaces | workspaces_pkey | btree | id | sim | sim |  |
