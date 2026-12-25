# CHANGELOG do snapshot Supabase

Diff semântico gerado a cada coleta em que algo mudou.

## 2026-12-25 14:13 UTC

- **functions** alterado (3): `internal.cleanup_orphan_sessions()`, `internal.sample_rollback_stats()`, `internal.slack_cleanup_dedupe()`

## 2026-12-25 13:24 UTC

- **cron jobs** alterado (9): `145:drop-old-partitions`, `148:prune-perf-snapshots`, `152:prune-wal-snapshots`, `157:prune-db-health-samples-daily`, `164:prune-traces-retention-daily`, `165:retention-job-health-watchdog`, `171:purge-telemetry-daily`, `177:purge-edge-invocations-daily`, `31:purge-crm-cadence-runs-daily`
- **migrations** adicionado (1): `20261225120000_pausa_rotinas_de_expurgo`

## 2026-12-24 18:30 UTC

- **functions** alterado (22): `internal.purge_edge_invocations()`, `internal.purge_telemetry()`, `public.audit_trigger_fn()`, `public.create_api_key_bcrypt(p_workspace_id uuid, p_name text, p_scopes text[], p_agent_id uuid, p_created_by uuid)`, `public.ia_credito_autorizado(p_user_id uuid)`, `public.ia_credito_cota_do_colaborador(p_dp_colaborador_id text)`, `public.ia_credito_lancar(p_dp_colaborador_id text, p_tipo text, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text, p_agente_id uuid, p_modelo text, p_custo_usd numeric, p_competencia date)`, `public.ia_creditos_processar_evento(p_evento jsonb)`, `public.ia_creditos_processar_inbox(p_limite integer)`, `public.ia_creditos_renovar_mensal(p_competencia date)`, `public.is_workspace_admin(_user_id uuid)`, `public.is_workspace_admin(_user_id uuid, _workspace_id uuid)`, `public.learn_agent_skill(p_agent_id uuid, p_skill_name text, p_description text, p_pattern text, p_workspace_id uuid, p_user_id uuid, p_trace_id uuid)`, `public.search_context_l0(p_query text, p_collection_id uuid, p_limit integer)`, `public.tg_datahub_sync_state_touch()`, `public.vault_caller_can_read(_ref text)`, `public.vault_caller_can_write(_ref text)`, `public.vault_caller_is_service()`, `public.vault_caller_manages_a_workspace()`, `public.vault_create_credential(_name text, _plaintext text)`, `public.vault_read_credential(_ref text)`, `public.vault_update_credential(_ref text, _plaintext text)`

## 2026-12-24 08:08 UTC

- Snapshot inicial.

