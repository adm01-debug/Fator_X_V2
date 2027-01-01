# CHANGELOG do snapshot Supabase

Diff semântico gerado a cada coleta em que algo mudou.

## 2027-01-01 14:12 UTC

- **functions** alterado (22): `internal.check_partition_health()`, `internal.ensure_monthly_partitions(p_months_ahead integer)`, `internal.smoke_test_connections_saturation()`, `internal.smoke_test_wal_growth()`, `internal.test_partition_automation()`, `public.audit_trigger_fn()`, `public.check_budget(p_workspace_id uuid)`, `public.compute_cost_baselines()`, `public.compute_experiment_stats(p_experiment_id uuid)`, `public.detect_cost_anomalies()`, `public.detect_slow_queries_and_alert()`, `public.enforce_budget()`, `public.get_user_workspace_ids(_user_id uuid)`, `public.ia_creditos_painel()`, `public.is_platform_admin(_user_id uuid)`, `public.is_workspace_admin(_user_id uuid)`, `public.is_workspace_admin(_user_id uuid, _workspace_id uuid)`, `public.lgpd_check_sar_deadlines()`, `public.lgpd_send_review_reminders()`, `public.memory_relevance(p_id uuid)`, `public.refresh_secrets_status()`, `public.user_has_permission(p_user_id uuid, p_workspace_id uuid, p_permission_key text)`

## 2027-01-01 13:11 UTC

- **functions** alterado (1): `public.cleanup_auth_attempts()`
- **migrations** adicionado (1): `20261230150000_pausa_expurgo_de_login`

## 2027-01-01 12:16 UTC

- **functions** alterado (1): `public.cleanup_auth_attempts()`

## 2027-01-01 04:14 UTC

- **lints** adicionado (14): `realtime_replica_identity:public.agent_traces`, `realtime_replica_identity:public.agents`, `realtime_replica_identity:public.alerts`, `realtime_replica_identity:public.budget_events`, `realtime_replica_identity:public.cost_alerts`, `realtime_replica_identity:public.dr_drills`, `realtime_replica_identity:public.dr_restore_logs`, `realtime_replica_identity:public.evaluation_runs`, `realtime_replica_identity:public.incident_runs`, `realtime_replica_identity:public.openclaw_whatsapp_messages`, `realtime_replica_identity:public.security_alerts`, `realtime_replica_identity:public.synthetic_results`, `realtime_replica_identity:public.template_skill_links`, `realtime_replica_identity:public.usage_records`
- **migrations** adicionado (1): `20261228500300_realtime_tabelas_assinadas`
- **policies (RLS)** alterado (1): `public.budget_events.Members can view budget events`
- **realtime** adicionado (14): `supabase_realtime:public.agent_traces`, `supabase_realtime:public.agents`, `supabase_realtime:public.alerts`, `supabase_realtime:public.budget_events`, `supabase_realtime:public.cost_alerts`, `supabase_realtime:public.dr_drills`, `supabase_realtime:public.dr_restore_logs`, `supabase_realtime:public.evaluation_runs`, `supabase_realtime:public.incident_runs`, `supabase_realtime:public.openclaw_whatsapp_messages`, `supabase_realtime:public.security_alerts`, `supabase_realtime:public.synthetic_results`, `supabase_realtime:public.template_skill_links`, `supabase_realtime:public.usage_records`

## 2027-01-01 03:15 UTC

- **colunas** adicionado (24): `public.audit_log_v2_2028_01.action`, `public.audit_log_v2_2028_01.created_at`, `public.audit_log_v2_2028_01.entity_id`, `public.audit_log_v2_2028_01.entity_type`, `public.audit_log_v2_2028_01.id`, `public.audit_log_v2_2028_01.ip_address`, `public.audit_log_v2_2028_01.metadata`, `public.audit_log_v2_2028_01.reason`, `public.audit_log_v2_2028_01.resource_id`, `public.audit_log_v2_2028_01.resource_name`, `public.audit_log_v2_2028_01.resource_type`, `public.audit_log_v2_2028_01.status`, `public.audit_log_v2_2028_01.user_agent`, `public.audit_log_v2_2028_01.user_id`, `public.audit_log_v2_2028_01.workspace_id`, `public.trace_events_v2_2028_01.agent_id`, `public.trace_events_v2_2028_01.created_at`, `public.trace_events_v2_2028_01.data`, `public.trace_events_v2_2028_01.duration_ms`, `public.trace_events_v2_2028_01.event_type`, `public.trace_events_v2_2028_01.id`, `public.trace_events_v2_2028_01.status`, `public.trace_events_v2_2028_01.trace_id`, `public.trace_events_v2_2028_01.workspace_id`
- **constraints** adicionado (2): `public.audit_log_v2_2028_01.audit_log_v2_2028_01_pkey`, `public.trace_events_v2_2028_01.trace_events_v2_2028_01_pkey`
- **grants** adicionado (6): `public.audit_log_v2_2028_01:anon`, `public.audit_log_v2_2028_01:authenticated`, `public.audit_log_v2_2028_01:service_role`, `public.trace_events_v2_2028_01:anon`, `public.trace_events_v2_2028_01:authenticated`, `public.trace_events_v2_2028_01:service_role`
- **indexes** adicionado (2): `public.audit_log_v2_2028_01_pkey`, `public.trace_events_v2_2028_01_pkey`
- **policies (RLS)** adicionado (2): `public.audit_log_v2_2028_01.Admins only`, `public.trace_events_v2_2028_01.Admins only`
- **tabelas** adicionado (2): `public.audit_log_v2_2028_01`, `public.trace_events_v2_2028_01`

## 2026-12-31 12:52 UTC

- **grants** adicionado (921): `arquivo.bitrix24_webhook_events:service_role`, `arquivo.bitrix:service_role`, `internal.db_health_samples:service_role`, `internal.detector_slo_state:service_role`, `public._audit_rls_automation:service_role`, `public._audit_security_definer:service_role`, `public.access_blocked_log:anon`, `public.access_blocked_log:authenticated`, `public.access_blocked_log:service_role`, `public.account_lockouts:anon`, `public.account_lockouts:authenticated`, `public.account_lockouts:service_role`, `public.agent_configs:authenticated`, `public.agent_configs:service_role`, `public.agent_daily_metrics:anon`, `public.agent_daily_metrics:authenticated`, `public.agent_daily_metrics:service_role`, `public.agent_eval_datasets:anon`, `public.agent_eval_datasets:authenticated`, `public.agent_eval_datasets:service_role`, `public.agent_eval_results:anon`, `public.agent_eval_results:authenticated`, `public.agent_eval_results:service_role`, `public.agent_eval_runs:anon`, `public.agent_eval_runs:authenticated`, `public.agent_eval_runs:service_role`, `public.agent_experiment_runs:anon`, `public.agent_experiment_runs:authenticated`, `public.agent_experiment_runs:service_role`, `public.agent_experiments:anon`, `public.agent_experiments:authenticated`, `public.agent_experiments:service_role`, `public.agent_graphs:anon`, `public.agent_graphs:authenticated`, `public.agent_graphs:service_role`, `public.agent_installed_skills:anon`, `public.agent_installed_skills:authenticated`, `public.agent_installed_skills:service_role`, `public.agent_memories:anon`, `public.agent_memories:authenticated` … (+881)

## 2026-12-31 12:30 UTC

- **functions** alterado (1): `public.ia_credito_renovar_carteira(p_carteira text, p_competencia date, p_desde date)`
- **migrations** adicionado (1): `20261230080000_creditos_consumo_debita_e_renovacao_nao_derruba_saldo`

## 2026-12-30 20:14 UTC

- **functions** alterado (2): `public.ia_credito_cota_do_colaborador(p_dp_colaborador_id text)`, `public.ia_credito_lancar(p_dp_colaborador_id text, p_tipo text, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text, p_agente_id uuid, p_modelo text, p_custo_usd numeric, p_competencia date)`

## 2026-12-30 05:14 UTC

- **functions** alterado (4): `public.ia_parametro_cargos()`, `public.ia_parametro_vigente(p_chave text)`, `public.ia_parametros_ligar(p_ligar boolean, p_motivo text)`, `public.ia_parametros_salvar(p_chave text, p_valor jsonb, p_origem text, p_motivo text)`

## 2026-12-30 02:17 UTC

- **migrations** adicionado (1): `20261230020000_parametros_de_ia_regras_soltas`

## 2026-12-30 01:16 UTC

- **functions** alterado (5): `public.ia_credito_ve_painel()`, `public.ia_parametro_cargos()`, `public.ia_parametro_vigente(p_chave text)`, `public.ia_parametros_ligar(p_ligar boolean, p_motivo text)`, `public.ia_parametros_salvar(p_chave text, p_valor jsonb, p_origem text, p_motivo text)`
- **lints** adicionado (2): `rls_no_policies:public.ia_parametro`, `rls_no_policies:public.ia_parametro_estado`
- **migrations** adicionado (1): `20261230010050_parametros_de_ia_sem_leitura_direta`
- **policies (RLS)** removido (2): `public.ia_parametro.ia_parametro_leitura`, `public.ia_parametro_estado.ia_parametro_estado_leitura`
- **tabelas** alterado (2): `public.ia_parametro`, `public.ia_parametro_estado`

## 2026-12-29 23:24 UTC

- **colunas** adicionado (11): `public.ia_parametro.chave`, `public.ia_parametro.criado_em`, `public.ia_parametro.criado_por`, `public.ia_parametro.id`, `public.ia_parametro.motivo`, `public.ia_parametro.origem`, `public.ia_parametro.valor`, `public.ia_parametro_estado.id`, `public.ia_parametro_estado.ligado_por`, `public.ia_parametro_estado.motivo`, `public.ia_parametro_estado.para_ligar_em`
- **constraints** adicionado (8): `public.ia_parametro.ia_parametro_chave_check`, `public.ia_parametro.ia_parametro_criado_por_fkey`, `public.ia_parametro.ia_parametro_motivo_check`, `public.ia_parametro.ia_parametro_origem_check`, `public.ia_parametro.ia_parametro_pkey`, `public.ia_parametro_estado.ia_parametro_estado_id_check`, `public.ia_parametro_estado.ia_parametro_estado_ligado_por_fkey`, `public.ia_parametro_estado.ia_parametro_estado_pkey`
- **functions** adicionado (8): `public.ia_parametro_cargos()`, `public.ia_parametro_cargos_valido(p jsonb)`, `public.ia_parametro_maestria_valido(p jsonb)`, `public.ia_parametro_teto_valido(p jsonb)`, `public.ia_parametro_vigente(p_chave text)`, `public.ia_parametro_visao_valido(p jsonb)`, `public.ia_parametros_ligar(p_ligar boolean, p_motivo text)`, `public.ia_parametros_salvar(p_chave text, p_valor jsonb, p_origem text, p_motivo text)`
- **functions** alterado (2): `public.ia_credito_tem_papel(p_papel text)`, `public.ia_credito_ve_painel()`
- **indexes** adicionado (3): `public.ia_parametro_estado_pkey`, `public.ia_parametro_pkey`, `public.ix_ia_parametro_chave_versao`
- **lints** adicionado (4): `fk_without_index:public.ia_parametro.ia_parametro_criado_por_fkey`, `fk_without_index:public.ia_parametro_estado.ia_parametro_estado_ligado_por_fkey`, `rpc_anon_executable:public.ia_parametro_cargos()`, `rpc_anon_executable:public.ia_parametro_vigente(p_chave text)`
- **migrations** adicionado (1): `20261229181100_parametros_do_plano_de_ia`
- **policies (RLS)** adicionado (2): `public.ia_parametro.ia_parametro_leitura`, `public.ia_parametro_estado.ia_parametro_estado_leitura`
- **tabelas** adicionado (2): `public.ia_parametro`, `public.ia_parametro_estado`

## 2026-12-29 17:17 UTC

- **functions** alterado (6): `public.create_api_key_bcrypt(p_workspace_id uuid, p_name text, p_scopes text[], p_agent_id uuid, p_created_by uuid)`, `public.hash_api_key_bcrypt(p_raw_key text)`, `public.is_workspace_admin(_user_id uuid)`, `public.is_workspace_admin(_user_id uuid, _workspace_id uuid)`, `public.verify_api_key(p_raw_key text)`, `public.verify_api_key_bcrypt(p_raw_key text, p_stored_hash text)`

## 2026-12-29 15:19 UTC

- **colunas** adicionado (22): `public.ia_credito_acerto_de_venda.acerto`, `public.ia_credito_acerto_de_venda.criado_em`, `public.ia_credito_acerto_de_venda.dp_colaborador_id`, `public.ia_credito_acerto_de_venda.evento_id`, `public.ia_credito_acerto_de_venda.lancado`, `public.ia_credito_acerto_de_venda.papel`, `public.ia_credito_acerto_de_venda.pedido_id`, `public.ia_credito_colaborador.dp_atualizado_em`, `public.ia_credito_colaborador.tipo`, `public.ia_credito_lancamento.feito_por`, `public.ia_credito_lancamento.motivo`, `public.ia_credito_papel.concedido_em`, `public.ia_credito_papel.concedido_por`, `public.ia_credito_papel.id`, `public.ia_credito_papel.motivo`, `public.ia_credito_papel.papel`, `public.ia_credito_papel.revogado_em`, `public.ia_credito_papel.revogado_motivo`, `public.ia_credito_papel.revogado_por`, `public.ia_credito_papel.user_id`, `public.ia_credito_regra.bloqueia`, `public.ia_credito_regra.venda_por`
- **colunas** alterado (1): `public.ia_credito_colaborador.email_corporativo`
- **constraints** adicionado (13): `public.ia_credito_acerto_de_venda.ia_credito_acerto_de_venda_dp_colaborador_id_fkey`, `public.ia_credito_acerto_de_venda.ia_credito_acerto_de_venda_evento_id_fkey`, `public.ia_credito_acerto_de_venda.ia_credito_acerto_de_venda_papel_check`, `public.ia_credito_acerto_de_venda.ia_credito_acerto_de_venda_pkey`, `public.ia_credito_colaborador.ia_credito_colaborador_tipo_check`, `public.ia_credito_lancamento.ia_credito_lancamento_feito_por_fkey`, `public.ia_credito_papel.ia_credito_papel_check`, `public.ia_credito_papel.ia_credito_papel_concedido_por_fkey`, `public.ia_credito_papel.ia_credito_papel_papel_check`, `public.ia_credito_papel.ia_credito_papel_pkey`, `public.ia_credito_papel.ia_credito_papel_revogado_por_fkey`, `public.ia_credito_papel.ia_credito_papel_user_id_fkey`, `public.ia_credito_regra.ia_credito_regra_venda_por_fkey`
- **constraints** alterado (2): `public.ia_credito_colaborador.ia_credito_colaborador_identificado_por_check`, `public.ia_credito_lancamento.ia_credito_lancamento_tipo_check`
- **functions** adicionado (25): `public.ia_credito_admin_da_plataforma()`, `public.ia_credito_avisar_dono(p_assunto text, p_texto text, p_origem text)`, `public.ia_credito_avisar_gestor(p_assunto text, p_texto text, p_origem text)`, `public.ia_credito_avisar_pessoa(p_carteira text, p_excedente bigint, p_origem text)`, `public.ia_credito_carteira_de(p_user_id uuid, p_dp_colaborador_id text, p_email text)`, `public.ia_credito_carteira_de_rotina(p_sistema text, p_funcao text)`, `public.ia_credito_cota_na_regra(p_dp_colaborador_id text, p_regra ia_credito_regra)`, `public.ia_credito_eu_promovi(p_carteiras text[])`, `public.ia_credito_eu_vendo()`, `public.ia_credito_fracao_do_pedido(p_pedido text, p_itens jsonb)`, `public.ia_credito_hash(l ia_credito_lancamento)`, `public.ia_credito_lancar_com_autor(p_dp_colaborador_id text, p_tipo text, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text, p_agente_id uuid, p_modelo text, p_custo_usd numeric, p_competencia date, p_feito_por uuid, p_motivo text)`, `public.ia_credito_logins_da_carteira(p_carteira text)`, `public.ia_credito_mapa_de_cotas_valido(p_mapa jsonb)`, `public.ia_credito_minhas_carteiras()`, `public.ia_credito_papel_recente(p_carteiras text[])`, `public.ia_credito_renovar_carteira(p_carteira text, p_competencia date, p_desde date)`, `public.ia_credito_retirar(p_carteira text, p_tokens bigint, p_tipo text, p_referencia text, p_funcao text, p_autor uuid, p_motivo text)`, `public.ia_credito_so_acrescimo()`, `public.ia_credito_tem_papel(p_papel text)`, `public.ia_credito_ve_painel()`, `public.ia_creditos_ajustar(p_dp_colaborador_id text, p_tokens bigint, p_motivo text, p_referencia text)`, `public.ia_creditos_autorizar(p_sistema text, p_funcao text, p_user_id uuid, p_dp_colaborador_id text, p_email text, p_rotina boolean)`, `public.ia_creditos_definir_papel(p_email text, p_papel text, p_conceder boolean, p_motivo text)`, `public.ia_creditos_registrar(p_sistema text, p_funcao text, p_referencia text, p_tokens bigint, p_user_id uuid, p_dp_colaborador_id text, p_email text, p_rotina boolean, p_modelo text, p_agente_id uuid, p_custo_usd numeric)`
- **functions** alterado (15): `public.ia_credito_autorizado(p_user_id uuid)`, `public.ia_credito_cota_do_colaborador(p_dp_colaborador_id text)`, `public.ia_credito_lancar(p_dp_colaborador_id text, p_tipo text, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text, p_agente_id uuid, p_modelo text, p_custo_usd numeric, p_competencia date)`, `public.ia_credito_portao(p_user_id uuid)`, `public.ia_creditos_consumir(p_user_id uuid, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text, p_agente_id uuid, p_modelo text, p_custo_usd numeric)`, `public.ia_creditos_decidir_pedido(p_pedido_id uuid, p_aprovar boolean, p_motivo text)`, `public.ia_creditos_meus()`, `public.ia_creditos_painel()`, `public.ia_creditos_pedir_extra(p_tokens bigint, p_motivo text)`, `public.ia_creditos_processar_evento(p_evento jsonb)`, `public.ia_creditos_processar_inbox(p_limite integer)`, `public.ia_creditos_renovar_mensal(p_competencia date)`, `public.ia_creditos_salvar_regra(p_regra jsonb)`, `public.is_workspace_admin(_user_id uuid)`, `public.is_workspace_admin(_user_id uuid, _workspace_id uuid)`
- **indexes** adicionado (4): `public.ia_credito_acerto_de_venda_pkey`, `public.ia_credito_papel_pkey`, `public.ix_ia_credito_acerto_de_venda_pedido`, `public.ux_ia_credito_papel_ativo`
- **lints** adicionado (5): `fk_without_index:public.ia_credito_acerto_de_venda.ia_credito_acerto_de_venda_dp_colaborador_id_fkey`, `fk_without_index:public.ia_credito_lancamento.ia_credito_lancamento_feito_por_fkey`, `fk_without_index:public.ia_credito_papel.ia_credito_papel_concedido_por_fkey`, `fk_without_index:public.ia_credito_papel.ia_credito_papel_revogado_por_fkey`, `fk_without_index:public.ia_credito_regra.ia_credito_regra_venda_por_fkey`
- **lints** removido (4): `policy_auth_fn_not_wrapped:public.ia_credito_colaborador.ia_credito_colaborador_admin`, `policy_auth_fn_not_wrapped:public.ia_credito_lancamento.ia_credito_lancamento_admin`, `policy_auth_fn_not_wrapped:public.ia_credito_pedido_extra.ia_credito_pedido_extra_admin`, `policy_auth_fn_not_wrapped:public.ia_credito_regra.ia_credito_regra_admin`
- **migrations** adicionado (1): `20261229100000_carteira_de_ia_conforme_decisoes`
- **policies (RLS)** adicionado (2): `public.ia_credito_acerto_de_venda.ia_credito_acerto_de_venda_painel`, `public.ia_credito_papel.ia_credito_papel_leitura`
- **policies (RLS)** alterado (4): `public.ia_credito_colaborador.ia_credito_colaborador_admin`, `public.ia_credito_lancamento.ia_credito_lancamento_admin`, `public.ia_credito_pedido_extra.ia_credito_pedido_extra_admin`, `public.ia_credito_regra.ia_credito_regra_admin`
- **tabelas** adicionado (2): `public.ia_credito_acerto_de_venda`, `public.ia_credito_papel`
- **triggers** adicionado (10): `public.ia_credito_acerto_de_venda.trg_nao_esvazia`, `public.ia_credito_acerto_de_venda.trg_so_acrescimo`, `public.ia_credito_evento_processado.trg_nao_esvazia`, `public.ia_credito_evento_processado.trg_so_acrescimo`, `public.ia_credito_lancamento.trg_nao_esvazia`, `public.ia_credito_lancamento.trg_so_acrescimo`, `public.ia_credito_papel.trg_nao_esvazia`, `public.ia_credito_papel.trg_so_acrescimo`, `public.ia_credito_regra.trg_nao_esvazia`, `public.ia_credito_regra.trg_so_acrescimo`
- **views** alterado (1): `public.ia_credito_saldo`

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

