# CHANGELOG do snapshot Supabase

Diff semântico gerado a cada coleta em que algo mudou.

## 2026-12-28 20:21 UTC

- **constraints** adicionado (1): `public.user_roles.user_roles_papel_de_area`
- **functions** alterado (4): `public.explain_query_plan(_query text)`, `public.is_platform_admin(_user_id uuid)`, `public.is_workspace_admin(_user_id uuid)`, `public.is_workspace_admin(_user_id uuid, _workspace_id uuid)`
- **migrations** adicionado (2): `20261227155950_administrador_da_plataforma`, `20261227155955_plano_de_consulta_com_a_permissao_de_quem_pede`

## 2026-12-27 22:15 UTC

- **functions** adicionado (1): `internal.origem_da_requisicao()`
- **functions** alterado (12): `public.check_auth_security(p_email text, p_ip_address text, p_action text)`, `public.claim_due_cadence_enrollments(p_limit integer, p_lease_minutes integer)`, `public.create_incident_run(p_playbook_id uuid, p_triggered_by text, p_trigger_event jsonb)`, `public.get_knowledge_graph_health(p_workspace_id uuid)`, `public.handle_auth_failure_alert()`, `public.is_user_locked_out(target_email text)`, `public.pg_net_smoke_post(_url text, _body jsonb)`, `public.pg_net_smoke_response(_request_id bigint)`, `public.prune_traces_retention(_days integer)`, `public.record_auth_attempt(p_email text, p_success boolean, p_ip_address text, p_requires_captcha boolean, p_captcha_token text, p_lockout_id uuid)`, `public.record_dr_step(p_drill_id uuid, p_step text, p_status text, p_metadata jsonb, p_error text)`, `public.update_incident_run(p_run_id uuid, p_status text, p_action_results jsonb, p_notes text)`
- **lints** removido (1): `rpc_anon_executable:public.is_user_locked_out(target_email text)`
- **migrations** adicionado (1): `20261227155900_rotinas_internas_e_limite_de_login`

## 2026-12-27 18:18 UTC

- **functions** alterado (7): `public.exec_sql(query text)`, `public.get_current_oncall(p_workspace_id uuid)`, `public.ia_credito_portao(p_user_id uuid)`, `public.ia_creditos_consumir(p_user_id uuid, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text, p_agente_id uuid, p_modelo text, p_custo_usd numeric)`, `public.is_platform_admin(_user_id uuid)`, `public.is_workspace_admin(_user_id uuid)`, `public.is_workspace_admin(_user_id uuid, _workspace_id uuid)`

## 2026-12-27 17:24 UTC

- **functions** alterado (1): `public.agent_knowledge_context(p_agente uuid, p_consulta text, p_limite integer)`

## 2026-12-27 16:23 UTC

- **colunas** adicionado (2): `public.agents.knowledge_base_ids`, `public.agents.regras_fixas`
- **colunas** alterado (1): `public.webhook_events.webhook_id`
- **constraints** adicionado (1): `public.webhook_events.webhook_events_origem_check`
- **functions** adicionado (1): `public.agent_knowledge_context(p_agente uuid, p_consulta text, p_limite integer)`
- **functions** alterado (1): `public.compute_experiment_stats(p_experiment_id uuid)`
- **indexes** adicionado (1): `public.uq_webhook_events_origem_externa`
- **migrations** adicionado (3): `20261226160500_base_de_conhecimento_do_agente`, `20261226160600_webhook_events_sem_endpoint`, `20261226160700_estatistica_de_experimento_para_membro`

## 2026-12-26 16:24 UTC

- **cron jobs** alterado (1): `2:auth-attempts-cleanup-daily`
- **functions** alterado (1): `public.cleanup_auth_attempts()`

## 2026-12-26 04:20 UTC

- **functions** removido (1): `pg_temp_2.t()`
- **functions** alterado (1): `public.hash_api_key_bcrypt(p_raw_key text)`

## 2026-12-26 03:21 UTC

- **functions** adicionado (1): `pg_temp_2.t()`
- **functions** alterado (1): `public.hash_api_key_bcrypt(p_raw_key text)`

## 2026-12-25 19:13 UTC

- **colunas** adicionado (31): `public.evento_destino.ativo`, `public.evento_destino.atualizado_em`, `public.evento_destino.criado_em`, `public.evento_destino.destino`, `public.evento_destino.segredo_env`, `public.evento_destino.url`, `public.evento_entrega.atualizado_em`, `public.evento_entrega.criado_em`, `public.evento_entrega.destino`, `public.evento_entrega.em_voo_ate`, `public.evento_entrega.evento_id`, `public.evento_entrega.max_tentativas`, `public.evento_entrega.proxima_em`, `public.evento_entrega.status`, `public.evento_entrega.tentativas`, `public.evento_entrega.ultimo_erro`, `public.evento_fila_saude.com_falha`, `public.evento_fila_saude.destino`, `public.evento_fila_saude.entregues`, `public.evento_fila_saude.mortos`, `public.evento_fila_saude.pendentes`, `public.evento_fila_saude.proxima_tentativa`, `public.evento_fila_saude.ultimo_erro`, `public.evento_outbox.dados`, `public.evento_outbox.evento_id`, `public.evento_outbox.ids`, `public.evento_outbox.ocorrido_em`, `public.evento_outbox.origem`, `public.evento_outbox.publicado_em`, `public.evento_outbox.tipo`, `public.evento_outbox.versao`
- **colunas** alterado (1): `public.idempotency_keys.key`
- **constraints** adicionado (13): `public.evento_destino.evento_destino_destino_check`, `public.evento_destino.evento_destino_pkey`, `public.evento_destino.evento_destino_segredo_env_check`, `public.evento_destino.evento_destino_url_check`, `public.evento_entrega.evento_entrega_destino_fkey`, `public.evento_entrega.evento_entrega_evento_id_fkey`, `public.evento_entrega.evento_entrega_max_tentativas_check`, `public.evento_entrega.evento_entrega_pkey`, `public.evento_entrega.evento_entrega_status_check`, `public.evento_entrega.evento_entrega_tentativas_check`, `public.evento_outbox.evento_outbox_pkey`, `public.evento_outbox.evento_outbox_tipo_check`, `public.evento_outbox.evento_outbox_versao_check`
- **constraints** alterado (1): `public.deploy_connections.deploy_connections_channel_check`
- **cron jobs** adicionado (2): `183:autograph_recompute_tier_daily`, `184:eventos-despachante`
- **functions** adicionado (5): `public.eventos_despachar_cron()`, `public.eventos_finalizar(p_evento_id uuid, p_destino text, p_ok boolean, p_erro text)`, `public.eventos_publicar(p_evento_id uuid, p_tipo text, p_origem text, p_ocorrido_em timestamp with time zone, p_ids jsonb, p_dados jsonb, p_destinos text[])`, `public.eventos_reenfileirar(p_evento_id uuid, p_destino text)`, `public.eventos_reservar_lote(p_limite integer)`
- **functions** alterado (18): `internal.check_bloat_and_alert()`, `internal.dispatch_security_alert_to_slack()`, `internal.sample_rollback_stats()`, `public.admin_audit_rls_automation(p_workspace uuid)`, `public.admin_audit_security_definer(p_workspace uuid)`, `public.get_edge_slo_summary(p_window_hours integer)`, `public.get_tool_failure_summary(p_window_hours integer)`, `public.get_user_workspace_ids(_user_id uuid)`, `public.ia_creditos_processar_evento(p_evento jsonb)`, `public.ia_creditos_processar_inbox(p_limite integer)`, `public.is_mfa_valid_for_role()`, `public.is_workspace_admin(_user_id uuid)`, `public.is_workspace_admin(_user_id uuid, _workspace_id uuid)`, `public.purge_removed_template_skill_links(_days integer)`, `public.recompute_memory_tier()`, `public.run_purge_template_skill_links_monitored(_days integer)`, `public.set_role_permission(p_role_id uuid, p_permission_id uuid, p_granted boolean)`, `public.workspace_secret_value(p_workspace_id uuid, p_key_name text)`
- **indexes** adicionado (21): `public.agent_installed_skills_agent_skill_uidx`, `public.agent_routing_config_ws_source_event_uidx`, `public.data_retention_policies_ws_data_type_uidx`, `public.evento_destino_pkey`, `public.evento_entrega_pkey`, `public.evento_entrega_pronta_idx`, `public.evento_outbox_pkey`, `public.evento_outbox_tipo_idx`, `public.hf_config_workspace_uidx`, `public.idempotency_keys_key_uidx`, `public.kb_query_gaps_kb_query_uidx`, `public.lgpd_settings_workspace_uidx`, `public.skill_harvest_candidates_content_hash_uidx`, `public.skill_harvest_checkpoints_user_repo_uidx`, `public.skill_marketplace_meta_skill_uidx`, `public.skill_reviews_skill_reviewer_uidx`, `public.slack_workspace_config_workspace_uidx`, `public.template_skill_links_template_skill_uidx`, `public.user_research_configs_user_uidx`, `public.user_roles_user_workspace_uidx`, `public.workspace_budgets_workspace_uidx`
- **lints** adicionado (5): `fk_without_index:public.evento_entrega.evento_entrega_destino_fkey`, `rls_no_policies:public.evento_destino`, `rls_no_policies:public.evento_entrega`, `rls_no_policies:public.evento_outbox`, `view_security_definer:public.evento_fila_saude`
- **lints** removido (6): `fk_without_index:public.kb_query_gaps.kb_query_gaps_knowledge_base_id_fkey`, `policy_auth_fn_not_wrapped:public.role_permissions.role_permissions_member_insert`, `policy_auth_fn_not_wrapped:public.role_permissions.role_permissions_member_update`, `policy_auth_fn_not_wrapped:public.roles.roles_member_insert`, `policy_auth_fn_not_wrapped:public.roles.roles_member_update`, `view_security_definer:public.ia_credito_saldo`
- **migrations** adicionado (13): `20261223180000_unique_para_alvos_de_upsert`, `20261223181000_catalogo_de_papeis_legivel`, `20261223181100_ia_credito_saldo_security_invoker`, `20261223182000_dispatch_alerta_colunas_reais`, `20261223213000_templates_sem_bitrix24`, `20261223220000_deploy_connections_sem_bitrix24`, `20261223230000_agendar_recompute_memory_tier`, `20261224000000_enriquece_prompts_dos_templates`, `20261224090200_recupera_tabelas_sem_migration`, `20261224090300_recupera_rpcs_diagnostico`, `20261224120000_promo_eventos_outbox`, `20261224200000_corrige_insert_em_security_alerts`, `20261224201000_ia_creditos_processar_inbox_colunas_reais`
- **policies (RLS)** alterado (8): `public.role_permissions.role_permissions_member_delete`, `public.role_permissions.role_permissions_member_insert`, `public.role_permissions.role_permissions_member_select`, `public.role_permissions.role_permissions_member_update`, `public.roles.roles_member_delete`, `public.roles.roles_member_insert`, `public.roles.roles_member_select`, `public.roles.roles_member_update`
- **tabelas** adicionado (3): `public.evento_destino`, `public.evento_entrega`, `public.evento_outbox`
- **tabelas** alterado (1): `public.agent_templates`
- **views** adicionado (1): `public.evento_fila_saude`
- **views** alterado (1): `public.ia_credito_saldo`

## 2026-12-25 14:13 UTC

- **functions** alterado (3): `internal.cleanup_orphan_sessions()`, `internal.sample_rollback_stats()`, `internal.slack_cleanup_dedupe()`

## 2026-12-25 13:24 UTC

- **cron jobs** alterado (9): `145:drop-old-partitions`, `148:prune-perf-snapshots`, `152:prune-wal-snapshots`, `157:prune-db-health-samples-daily`, `164:prune-traces-retention-daily`, `165:retention-job-health-watchdog`, `171:purge-telemetry-daily`, `177:purge-edge-invocations-daily`, `31:purge-crm-cadence-runs-daily`
- **migrations** adicionado (1): `20261225120000_pausa_rotinas_de_expurgo`

## 2026-12-24 18:30 UTC

- **functions** alterado (22): `internal.purge_edge_invocations()`, `internal.purge_telemetry()`, `public.audit_trigger_fn()`, `public.create_api_key_bcrypt(p_workspace_id uuid, p_name text, p_scopes text[], p_agent_id uuid, p_created_by uuid)`, `public.ia_credito_autorizado(p_user_id uuid)`, `public.ia_credito_cota_do_colaborador(p_dp_colaborador_id text)`, `public.ia_credito_lancar(p_dp_colaborador_id text, p_tipo text, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text, p_agente_id uuid, p_modelo text, p_custo_usd numeric, p_competencia date)`, `public.ia_creditos_processar_evento(p_evento jsonb)`, `public.ia_creditos_processar_inbox(p_limite integer)`, `public.ia_creditos_renovar_mensal(p_competencia date)`, `public.is_workspace_admin(_user_id uuid)`, `public.is_workspace_admin(_user_id uuid, _workspace_id uuid)`, `public.learn_agent_skill(p_agent_id uuid, p_skill_name text, p_description text, p_pattern text, p_workspace_id uuid, p_user_id uuid, p_trace_id uuid)`, `public.search_context_l0(p_query text, p_collection_id uuid, p_limit integer)`, `public.tg_datahub_sync_state_touch()`, `public.vault_caller_can_read(_ref text)`, `public.vault_caller_can_write(_ref text)`, `public.vault_caller_is_service()`, `public.vault_caller_manages_a_workspace()`, `public.vault_create_credential(_name text, _plaintext text)`, `public.vault_read_credential(_ref text)`, `public.vault_update_credential(_ref text, _plaintext text)`

## 2026-12-24 08:08 UTC

- Snapshot inicial.

