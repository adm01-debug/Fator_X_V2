# Métricas (voláteis — mudam sem alteração de schema)

Valores aproximados de propósito, para não gerar commits a cada coleta. Fora de `snapshot.json`; o bruto está em `stats.json`.

## Banco

| métrica | valor |
|---|---|
| tamanho | 183.3 MB |
| schema public | 48.6 MB |
| schema internal | 29.9 MB |
| schema arquivo | 40.0 KB |


## Tabelas (ordenadas por tamanho)

| tabela | linhas (~) | total | heap | índices | linhas mortas (~) | seq scans (~) | idx scans (~) | último autovacuum |
|---|---|---|---|---|---|---|---|---|
| public.edge_invocations | ~80.8k | 21.9 MB | 6.5 MB | 15.4 MB | 0 | ~120 | ~1.3k | 2026-12-31 |
| internal.index_usage_snapshots | ~34.8k | 9.7 MB | 4.9 MB | 4.8 MB | 0 | 5 | 5 | 2026-12-27 |
| internal.wal_snapshots | ~50.3k | 6.9 MB | 3.8 MB | 3.1 MB | 0 | 5 | ~26.3k | 2026-12-25 |
| public.semantic_dictionary | ~3k | 6.8 MB | 6.3 MB | 392.0 KB | 4 | ~40 | ~10 |  |
| public.security_alerts | ~7.6k | 5.9 MB | 5.2 MB | 720.0 KB | 2 | ~5.3k | ~100 | 2027-01-01 |
| internal.table_activity_snapshots | ~19.7k | 4.7 MB | 2.9 MB | 1.7 MB | 0 | ~50 | ~20 | 2026-12-30 |
| internal.query_stats_snapshots | ~7.1k | 3.9 MB | 3.2 MB | 616.0 KB | 0 | ~10 | 3 | 2026-12-25 |
| internal.rollback_snapshots | ~20.2k | 2.7 MB | 1.3 MB | 1.3 MB | 0 | 8 | ~71.4k | 2026-12-30 |
| public.spans | ~5.2k | 1.6 MB | 1.3 MB | 224.0 KB | 0 | ~80 | ~20 | 2026-12-30 |
| public.auth_attempts | ~4.4k | 1.6 MB | 584.0 KB | 976.0 KB | 0 | ~90 | ~3.2k | 2026-12-31 |
| internal.db_health_samples | ~10.2k | 1.6 MB | 864.0 KB | 688.0 KB | ~50 | ~240 | ~11.8k | 2026-12-30 |
| public.whatsapp_webhook_events | ~2.6k | 872.0 KB | 576.0 KB | 256.0 KB | 0 | ~640 | ~1.4k |  |
| public.traces | ~2.6k | 592.0 KB | 416.0 KB | 136.0 KB | 0 | ~100 | 1 |  |
| public.audit_log_v2_2026_12 | ~1.2k | 576.0 KB | 432.0 KB | 96.0 KB | 8 | ~200 | 1 |  |
| public.chunks | 2 | 312.0 KB | 24.0 KB | 192.0 KB | ~20 | ~200 | ~500 |  |
| internal.query_perf_snapshots | ~400 | 296.0 KB | 184.0 KB | 72.0 KB | 0 | ~10 | 0 |  |
| public.vulnerability_findings | ~170 | 200.0 KB | 120.0 KB | 48.0 KB | ~20 | ~140 | 0 |  |
| public.agents | 3 | 168.0 KB | 16.0 KB | 96.0 KB | ~40 | ~7.2k | ~720 | 2026-12-31 |
| public.agent_templates | ~30 | 160.0 KB | 72.0 KB | 48.0 KB | ~30 | ~100 | ~2.2k | 2026-12-24 |
| public.agent_memories_v2 | 0 | 152.0 KB | 8.0 KB | 136.0 KB | 3 | ~580 | 0 |  |
| public.api_keys | 2 | 112.0 KB | 8.0 KB | 64.0 KB | ~40 | ~3.3k | 0 | 2026-12-31 |
| public.oracle_history | 0 | 112.0 KB | 8.0 KB | 96.0 KB | 2 | ~80 | 0 |  |
| public.workspace_members | ~10 | 112.0 KB | 8.0 KB | 64.0 KB | ~10 | ~37.1k | ~370 | 2027-01-01 |
| public.role_permissions | ~110 | 104.0 KB | 16.0 KB | 64.0 KB | 0 | ~120 | ~160 |  |
| public.skill_registry | ~70 | 104.0 KB | 40.0 KB | 32.0 KB | 0 | ~190 | ~70 |  |
| public.audit_log_v2_2027_01 | ~70 | 96.0 KB | 40.0 KB | 24.0 KB | 0 | ~200 | 0 |  |
| public.document_ingestions | 2 | 96.0 KB | 8.0 KB | 80.0 KB | ~30 | ~100 | 0 |  |
| public.documents | 2 | 96.0 KB | 8.0 KB | 80.0 KB | 7 | ~150 | ~20 |  |
| public.user_roles | 1 | 96.0 KB | 8.0 KB | 48.0 KB | 2 | ~3.6k | ~2.6k | 2027-01-01 |
| public.webhook_endpoints | 0 | 96.0 KB | 8.0 KB | 80.0 KB | 4 | ~100 | 0 |  |
| public.webhook_events | 0 | 88.0 KB | 8.0 KB | 72.0 KB | 3 | ~110 | 0 |  |
| public.chat_threads | 1 | 80.0 KB | 8.0 KB | 64.0 KB | 4 | ~60 | 0 |  |
| public.ia_credito_regra | 1 | 80.0 KB | 8.0 KB | 64.0 KB | 0 | ~2.4k | ~10 |  |
| public.workspaces | ~10 | 80.0 KB | 8.0 KB | 32.0 KB | ~40 | ~31.3k | ~230 | 2026-12-31 |
| public.agent_traces | 0 | 72.0 KB | 0 B | 64.0 KB | 0 | ~2.3k | 0 |  |
| internal.detector_slo_state | 4 | 64.0 KB | 8.0 KB | 16.0 KB | ~40 | ~20 | ~7k | 2027-01-01 |
| public.chat_messages | 0 | 64.0 KB | 8.0 KB | 48.0 KB | 1 | ~50 | 0 |  |
| public.document_ingestion_events | ~20 | 64.0 KB | 8.0 KB | 48.0 KB | 2 | ~40 | 0 |  |
| public.security_events | 0 | 64.0 KB | 8.0 KB | 48.0 KB | 1 | ~60 | 0 |  |
| public.vendors | 0 | 64.0 KB | 8.0 KB | 48.0 KB | ~20 | ~90 | 0 |  |
| public.workspace_member_emails | 6 | 64.0 KB | 8.0 KB | 48.0 KB | ~10 | ~1.7k | 4 |  |
| public.ia_credito_lancamento | 0 | 56.0 KB | 0 B | 48.0 KB | 0 | ~730 | 0 |  |
| public.collections | 2 | 48.0 KB | 8.0 KB | 32.0 KB | 0 | ~100 | ~30 |  |
| public.consent_records | 0 | 48.0 KB | 0 B | 40.0 KB | 0 | ~60 | 0 |  |
| public.crm_deals | 0 | 48.0 KB | 0 B | 40.0 KB | 0 | ~90 | 0 |  |
| public.ia_credito_papel | 0 | 48.0 KB | 0 B | 40.0 KB | 0 | ~1.9k | 0 |  |
| public.ia_credito_pedido_extra | 0 | 48.0 KB | 0 B | 40.0 KB | 0 | ~1.8k | 0 |  |
| public.ia_parametro_estado | 1 | 48.0 KB | 8.0 KB | 32.0 KB | 0 | ~600 | 2 |  |
| public.knowledge_bases | 0 | 48.0 KB | 8.0 KB | 32.0 KB | 1 | ~920 | 0 |  |
| public.notification_templates | 1 | 48.0 KB | 8.0 KB | 32.0 KB | 0 | ~50 | 0 |  |
| public.permissions | ~40 | 48.0 KB | 8.0 KB | 32.0 KB | 0 | ~180 | ~290 |  |
| public.rate_limit_entries | 0 | 48.0 KB | 0 B | 40.0 KB | 0 | ~460 | 0 |  |
| public.roles | 6 | 48.0 KB | 8.0 KB | 32.0 KB | 0 | ~720 | ~130 |  |
| public.trace_events | 0 | 48.0 KB | 0 B | 40.0 KB | 0 | ~60 | 0 |  |
| public.user_2fa | 0 | 48.0 KB | 8.0 KB | 32.0 KB | 6 | ~1.8k | 1 |  |
| public.workspace_budgets | 0 | 48.0 KB | 8.0 KB | 32.0 KB | 2 | ~70 | 0 |  |
| public.account_lockouts | 0 | 40.0 KB | 0 B | 32.0 KB | 0 | ~5.1k | 0 |  |
| public.agent_configs | 0 | 40.0 KB | 0 B | 32.0 KB | 0 | ~3.5k | 0 |  |
| public.agent_memories | 0 | 40.0 KB | 0 B | 32.0 KB | 0 | ~90 | 0 |  |
| public.agent_usage | 0 | 40.0 KB | 0 B | 40.0 KB | 0 | ~1.6k | 0 |  |
| public.crm_activities | 0 | 40.0 KB | 0 B | 32.0 KB | 0 | ~60 | 0 |  |
| public.crm_cadence_enrollments | 0 | 40.0 KB | 0 B | 32.0 KB | 0 | ~50 | 0 |  |
| public.data_retention_policies | 0 | 40.0 KB | 0 B | 32.0 KB | 0 | ~2.2k | 0 |  |
| public.forensic_snapshots | 0 | 40.0 KB | 0 B | 32.0 KB | 0 | ~890 | 0 |  |
| public.ia_credito_colaborador | 0 | 40.0 KB | 0 B | 32.0 KB | 0 | ~60 | ~1.7k |  |
| public.oncall_schedule_emails | 0 | 40.0 KB | 0 B | 32.0 KB | 0 | ~20 | 0 |  |
| public.openclaw_events | 0 | 40.0 KB | 0 B | 32.0 KB | 0 | ~50 | 0 |  |
| public.platform_admins | 1 | 40.0 KB | 8.0 KB | 32.0 KB | ~20 | ~4.5k | ~30 |  |
| public.prompt_ab_tests | 0 | 40.0 KB | 0 B | 32.0 KB | 0 | ~40 | 0 |  |
| public.prompt_experiment_runs | 0 | 40.0 KB | 8.0 KB | 24.0 KB | 7 | ~40 | 0 |  |
| public.restore_field_presets | 0 | 40.0 KB | 0 B | 32.0 KB | 0 | ~20 | 0 |  |
| public.skill_harvest_candidates | 0 | 40.0 KB | 0 B | 32.0 KB | 0 | ~100 | 0 |  |
| arquivo.bitrix24_webhook_events | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~1.9k | 0 |  |
| internal.cron_tokens | 7 | 32.0 KB | 8.0 KB | 16.0 KB | 0 | ~120.2k | 4 |  |
| internal.partitioned_families | 5 | 32.0 KB | 8.0 KB | 16.0 KB | ~40 | ~40 | 5 |  |
| public.agent_installed_skills | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~70 | 0 |  |
| public.agent_routing_config | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~80 | 0 |  |
| public.agent_skills | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~590 | 0 |  |
| public.alert_rules | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~60 | 0 |  |
| public.assets | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~100 | 0 |  |
| public.audit_events | 0 | 32.0 KB | 8.0 KB | 16.0 KB | 0 | ~90 | 0 |  |
| public.audit_log | 2 | 32.0 KB | 8.0 KB | 16.0 KB | 3 | ~120 | 0 |  |
| public.audit_log_old | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~40 | 0 |  |
| public.budget_events | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~860 | 0 |  |
| public.business_systems | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~60 | 0 |  |
| public.chaos_experiments | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~3.9k | 0 |  |
| public.compliance_evidence | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~30 | 0 |  |
| public.connector_instances | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~2.2k | 0 |  |
| public.crm_cadence_runs | 0 | 32.0 KB | 8.0 KB | 16.0 KB | 0 | ~40 | 0 |  |
| public.crm_events | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~20 | ~340 |  |
| public.datahub_sync_state | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~50 | 4 |  |
| public.evaluation_runs | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~1.4k | 0 |  |
| public.evento_entrega | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~20 | 0 |  |
| public.forum_posts | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~40 | 0 |  |
| public.freeze_windows | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~50 | 0 |  |
| public.game_days | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~50 | 0 |  |
| public.hf_config | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~50 | 0 |  |
| public.ia_credito_acerto_de_venda | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | 5 | 0 |  |
| public.ia_parametro | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~600 | 0 |  |
| public.installed_templates | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~2.2k | 0 |  |
| public.ir_tabletop_exercises | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~60 | 0 |  |
| public.kb_articles | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~60 | 0 |  |
| public.kb_query_gaps | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~50 | 0 |  |
| public.knowledge_relations | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~40 | 0 |  |
| public.lgpd_settings | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~2.2k | 0 |  |
| public.managed_secrets | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~70 | 0 |  |
| public.mcp_tools | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~860 | 0 |  |
| public.model_pricing | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~70 | 0 |  |
| public.openclaw_whatsapp_messages | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~60 | 0 |  |
| public.pentest_findings | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~70 | 0 |  |
| public.prompt_experiments | 0 | 32.0 KB | 8.0 KB | 16.0 KB | 1 | ~60 | 0 |  |
| public.retention_job_runs | ~20 | 32.0 KB | 8.0 KB | 16.0 KB | 1 | ~580 | 0 |  |
| public.risk_register | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~50 | 0 |  |
| public.sbom_snapshots | ~10 | 32.0 KB | 8.0 KB | 16.0 KB | 0 | ~50 | 0 |  |
| public.slack_dispatch_dlq | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~6.3k | 0 |  |
| public.template_skill_links | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~60 | 0 |  |
| public.tool_policies | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~40 | 0 |  |
| public.workflow_executions | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~50 | 0 |  |
| public.workflow_step_runs | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~40 | 0 |  |
| public.workspace_secrets | 0 | 32.0 KB | 0 B | 24.0 KB | 0 | ~3k | 0 |  |
| public.agent_eval_results | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.agent_eval_runs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.agent_experiment_runs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.agent_permissions | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~2.2k | 0 |  |
| public.agent_sandbox_configs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~1.4k | 0 |  |
| public.agent_workflow_runs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~50 | 0 |  |
| public.alerts | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~50 | 0 |  |
| public.asset_audits | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.audit_log_v2_2026_09 | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~200 | 0 |  |
| public.audit_log_v2_2026_10 | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~200 | 0 |  |
| public.audit_log_v2_2026_11 | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~200 | 0 |  |
| public.audit_log_v2_2027_02 | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~200 | 0 |  |
| public.audit_log_v2_2027_03 | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~200 | 0 |  |
| public.audit_log_v2_2027_04 | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~200 | 0 |  |
| public.audit_log_v2_2027_05 | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~200 | 0 |  |
| public.audit_log_v2_2027_06 | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~200 | 0 |  |
| public.audit_log_v2_2027_07 | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~200 | 0 |  |
| public.audit_log_v2_2027_08 | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~200 | 0 |  |
| public.audit_log_v2_2027_09 | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~200 | 0 |  |
| public.audit_log_v2_2027_10 | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~200 | 0 |  |
| public.audit_log_v2_2027_11 | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~200 | 0 |  |
| public.audit_log_v2_2027_12 | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~200 | 0 |  |
| public.audit_log_v2_2028_01 | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | 6 | 0 |  |
| public.automation_logs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.automation_templates | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~70 | 0 |  |
| public.batch_jobs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~2.2k | 0 |  |
| public.bcp_test_runs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.change_approvals | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~20 | 0 |  |
| public.change_requests | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~70 | 0 |  |
| public.compliance_controls | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~60 | 0 |  |
| public.compliance_reports | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.connector_registry | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~80 | 0 |  |
| public.cost_baselines | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.credential_audit_logs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.credential_vault | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~2.4k | 0 |  |
| public.crm_cadence_steps | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.crm_contacts | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~70 | 0 |  |
| public.crm_stages | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.cron_schedule_executions | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~240 | 0 |  |
| public.data_breach_log | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~2.2k | 0 |  |
| public.data_deletion_requests | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.data_processing_register | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~2.2k | 0 |  |
| public.data_subject_requests | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~2.2k | 0 |  |
| public.dr_restore_logs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.dr_snapshots | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.entity_resolution_logs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.evento_inbox | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~2.1k | 3 |  |
| public.evento_outbox | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~20 | 0 |  |
| public.execution_history | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~2.4k | 0 |  |
| public.forum_threads | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.game_day_events | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.game_day_scorecards | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~20 | 0 |  |
| public.graph_executions | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~50 | 0 |  |
| public.help_centers | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~50 | 0 |  |
| public.idempotency_keys | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.incident_runs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.ip_rate_limits | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~870 | 0 |  |
| public.ir_playbook_steps | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.ir_playbooks | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~60 | 0 |  |
| public.kb_article_versions | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.kb_translations | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~50 | 0 |  |
| public.mcp_servers | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~130 | 0 |  |
| public.notebook_canvases | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.notebook_note_templates | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.notebook_note_versions | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.notebook_notes | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~50 | 0 |  |
| public.notebook_podcasts | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~60 | 0 |  |
| public.notifications | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~6.6k | 0 |  |
| public.personal_data_inventory | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~2.2k | 0 |  |
| public.pg_net_smoke_runs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.postmortem_action_items | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.prompt_versions | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.queue_items | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~70 | 0 |  |
| public.rate_limit_hits | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.risk_review_events | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~20 | 0 |  |
| public.sbom_components | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.secret_rotation_events | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~20 | 0 |  |
| public.session_traces | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~50 | 0 |  |
| public.skill_harvest_checkpoints | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.skill_marketplace_meta | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.skill_reviews | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~20 | 0 |  |
| public.slack_event_dedupe | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~1.8k | 0 |  |
| public.slack_workspace_config | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.synthetic_results | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~20 | 0 |  |
| public.test_cases | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.usage_records | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~100 | 0 |  |
| public.user_filter_preferences | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~1.5k | 0 |  |
| public.user_research_configs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.vector_indexes | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.vendor_assessments | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~30 | 0 |  |
| public.vendor_documents | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.webhook_delivery_logs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~50 | 0 |  |
| public.workflow_checkpoints | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~50 | 0 |  |
| public.workflow_handoffs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.workflow_runs | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~80 | 0 |  |
| public.workflow_steps | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~40 | 0 |  |
| public.workflows | 0 | 24.0 KB | 0 B | 16.0 KB | 0 | ~100 | 0 |  |
| internal.query_perf_baseline | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~10 | 0 |  |
| public.access_blocked_log | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.agent_eval_datasets | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~30 | 0 |  |
| public.agent_experiments | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.agent_graphs | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.agent_versions | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~90 | 0 |  |
| public.agent_workflows | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.automation_rules | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~50 | 0 |  |
| public.browser_sessions | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~4.3k | 0 |  |
| public.budgets | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~70 | 0 |  |
| public.citation_telemetry | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~30 | 0 |  |
| public.code_executions | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~50 | 0 |  |
| public.compliance_frameworks | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.cost_alerts | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~70 | 0 |  |
| public.creator_payouts | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~30 | 0 |  |
| public.crm_cadences | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.crm_companies | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~80 | 0 |  |
| public.crm_icp_profiles | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~20 | 0 |  |
| public.crm_pipelines | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~30 | 0 |  |
| public.cron_schedules | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~26.5k | 0 |  |
| public.dead_letter_queue | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.deploy_connections | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.dr_drills | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~50 | 0 |  |
| public.environments | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~20 | 0 |  |
| public.eval_runs | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~20 | 0 |  |
| public.evaluation_datasets | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~30 | 0 |  |
| public.evento_destino | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~10 | 0 |  |
| public.finetune_jobs | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.geo_allowed_countries | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~20 | 0 |  |
| public.guardrail_policies | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~50 | 0 |  |
| public.ia_credito_evento_processado | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~30 | 0 |  |
| public.incident_playbooks | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.ip_whitelist | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~20 | 0 |  |
| public.knowledge_entities | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~70 | 0 |  |
| public.knowledge_links | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.oncall_schedule | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.openclaw_agent_templates | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.openclaw_deployments | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.openclaw_whatsapp_instances | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~50 | 0 |  |
| public.pentest_engagements | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~50 | 0 |  |
| public.postmortems | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~50 | 0 |  |
| public.rate_limit_logs | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.replay_forks | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~70 | 0 |  |
| public.security_config | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~2.1k | 0 |  |
| public.sessions | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.skill_harvest_runs | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.skill_harvest_runs_old | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~20 | 0 |  |
| public.skill_purchases | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~30 | 0 |  |
| public.skill_reclassification_reviews | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.skill_reclassification_reviews_old | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~30 | 0 |  |
| public.skill_registry_old | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~70 | 0 |  |
| public.slack_agent_notifications | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.slack_bot_bindings | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~20 | 0 |  |
| public.slack_channel_routes | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~3.5k | 0 |  |
| public.slack_rag_sources | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.slack_user_cache | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~1.8k | 0 |  |
| public.synthetic_checks | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.task_queues | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~40 | 0 |  |
| public.tool_integrations | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~50 | 0 |  |
| public.trace_events_v2_2026_09 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2026_10 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2026_11 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2026_12 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2027_01 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2027_02 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2027_03 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2027_04 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2027_05 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2027_06 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2027_07 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2027_08 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2027_09 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2027_10 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2027_11 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2027_12 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~60 | 0 |  |
| public.trace_events_v2_2028_01 | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | 1 | 0 |  |
| public.voice_sessions | 0 | 16.0 KB | 0 B | 8.0 KB | 0 | ~4.2k | 0 |  |
| arquivo.bitrix | 0 | 8.0 KB | 0 B | 8.0 KB | 0 | ~20 | 0 |  |
| public.user_filter_preferences_old | 0 | 8.0 KB | 0 B | 8.0 KB | 0 | ~20 | 0 |  |
| public.agent_traces_v2 | 0 | 0 B | 0 B | 0 B | 0 | 0 | 0 |  |
| public.audit_log_v2 | ~310 | 0 B | 0 B | 0 B | 0 | 0 | 0 |  |
| public.trace_events_v2 | 0 | 0 B | 0 B | 0 B | 0 | 0 | 0 |  |


## Índices nunca usados (candidatos a remoção; ignore PK/UNIQUE)

| índice | tabela | tamanho |
|---|---|---|
| idx_index_usage_snap_rel | internal.index_usage_snapshots | 3.5 MB |
| idx_query_stats_snap_queryid | internal.query_stats_snapshots | 328.0 KB |
| idx_edge_invocations_falhas | public.edge_invocations | 2.9 MB |
| idx_security_alerts_abertos_categoria | public.security_alerts | 152.0 KB |


## Storage

| bucket | objetos (~) | tamanho |
|---|---|---|
| knowledge-uploads | 3 | 2.5 KB |


## Auth (agregados)

| métrica | valor |
|---|---|
| usuários (~) | ~10 |
| confirmados (~) | ~10 |
| criados últimos 30d (~) | 6 |

| provider | usuários (~) |
|---|---|
| email | ~10 |


## Consultas mais custosas (pg_stat_statements, desde o último reset)
| role | chamadas (~) | total ms (~) | média ms | query |
|---|---|---|---|---|
| postgres | ~1.7k | ~432.9k | 247.51 | `SELECT internal.detect_slo_breach_and_alert()` |
| postgres | ~26.2k | ~284.2k | 10.83 | `SELECT internal.sample_rollback_stats()` |
| postgres | ~26.2k | ~208.5k | 7.95 | `SELECT internal.sample_wal_stats()` |
| postgres | ~33.2k | ~193.4k | 5.82 | `SELECT net.http_post( url := $1, headers := jsonb_build_object( $2, $3, $4, (SELECT token FROM internal.cron_tokens WHERE name = $5) ), body := $6::jsonb, timeout_milliseconds := $7 )` |
| service_role | ~6.6k | ~142.9k | 21.54 | `WITH pgrst_source AS (SELECT pgrst_call.pgrst_scalar FROM (SELECT $1 AS json_data) pgrst_payload, LATERAL (SELECT "query" FROM json_to_record(pgrst_payload.json_data) AS _("query" text) LIMIT $4) pgrst_body , LATERAL (SE` |
| postgres | ~5.2k | ~132.8k | 25.31 | `SELECT internal.capture_db_health_sample()` |
| service_role | ~86.9k | ~50.4k | 0.58 | `WITH pgrst_source AS (SELECT pgrst_call.pgrst_scalar FROM (SELECT $1 AS json_data) pgrst_payload, LATERAL (SELECT "_name", "_token" FROM json_to_record(pgrst_payload.json_data) AS _("_name" text, "_token" text) LIMIT $4)` |
| postgres | ~210 | ~34.2k | 165.79 | `SELECT n.nspname AS schema, c.relname AS "table", a.attnum AS position, a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type, NOT a.attnotnull AS nullable, pg_get_expr(d.adbin, d.adrelid) AS "default", NULLIF(` |
| postgres | ~480 | ~32.8k | 68.01 | `SELECT COALESCE(json_agg(q), $1::json) FROM (SELECT c.relname AS tbl, p.polname, p.polcmd::text AS polcmd, coalesce(pg_get_expr(p.polqual, p.polrelid), $2) AS expr, (p.polroles = ARRAY[(SELECT oid FROM pg_roles WHERE rol` |
| postgres | ~2.6k | ~32.3k | 12.30 | `SELECT internal.cleanup_orphan_sessions()` |
| postgres | ~1.7k | ~29.4k | 16.83 | `SELECT internal.detect_health_trend_and_alert()` |
| postgres | ~210 | ~27.2k | 132.19 | `SELECT e.extname AS name, e.extversion AS version, n.nspname AS schema, (SELECT default_version FROM pg_available_extensions a WHERE a.name = e.extname) AS available_version FROM pg_extension e JOIN pg_namespace n ON n.o` |
| postgres | ~210 | ~26.3k | 127.65 | `SELECT jobid, runid, status, start_time, end_time, EXTRACT($2 FROM (end_time - start_time))::numeric(10,2) AS seconds, left(return_message, $3) AS return_message FROM (SELECT *, row_number() OVER (PARTITION BY jobid ORDE` |
| service_role | ~84.8k | ~23.9k | 0.28 | `WITH pgrst_source AS (INSERT INTO "public"."edge_invocations"("error_message", "function_name", "latency_ms", "ok", "status_code") SELECT "pgrst_body"."error_message", "pgrst_body"."function_name", "pgrst_body"."latency_` |
| postgres | ~210 | ~23.9k | 115.98 | `SELECT n.nspname AS schema, c.relname AS name, GREATEST(c.reltuples::bigint, $1) AS est_rows, pg_total_relation_size(c.oid) AS total_bytes, pg_relation_size(c.oid) AS heap_bytes, pg_indexes_size(c.oid) AS index_bytes, s.` |


## Conexões
| usuário | estado | n |
|---|---|---|
| authenticator | idle | 2 |
| pgbouncer | idle | 2 |
| postgres | active | 1 |
| postgres | idle | 1 |
| supabase_admin | idle | 2 |
| supabase_admin |  | 1 |
