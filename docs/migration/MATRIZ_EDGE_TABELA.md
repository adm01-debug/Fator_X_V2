# Matriz edge function x tabela

> Gerado por `node scripts/ci/gerar-matriz-edge-tabela.mjs` — não editar à mão.
> Fonte: chamadas `.from('tabela')` em `supabase/functions/<funcao>/**/*.ts` (sem testes e sem `_shared`).
>
> Não cobre: tabelas acessadas por `.rpc()` (chamada de função, não de tabela), por nome em variável
> (`from(nome)`) nem por SQL cru. Chamadas `storage.from('bucket')` são bucket de storage, não tabela, e ficam de fora.

## Por função

| Função | Tabelas |
|---|---|
| `a2a-server` | `agent_traces`, `agents` |
| `agent-conversational-builder` | — |
| `agent-eval-runner` | `agent_eval_datasets`, `agent_eval_results`, `agent_eval_runs`, `agents`, `idempotency_keys`, `workspace_members` |
| `agent-invoke` | `agent_memories`, `agent_traces`, `agent_versions`, `agents` |
| `agent-workflow-runner` | `agent_workflow_runs`, `agent_workflows`, `agents`, `crm_companies`, `crm_contacts`, `crm_deals` |
| `audio-transcribe` | `usage_records` |
| `automation-pipeline` | `automation_logs`, `automation_rules`, `workspace_members` |
| `browser-agent-run` | `browser_sessions` |
| `browser-session-cancel` | `browser_sessions` |
| `cerebro-brain` | `agent_memories`, `agent_traces`, `agents`, `chunks`, `documents`, `entity_resolution_logs`, `knowledge_bases`, `knowledge_entities`, `knowledge_relations`, `tool_integrations`, `workflow_steps`, `workflows`, `workspace_members` |
| `cerebro-query` | `agent_memories`, `agent_traces`, `agents`, `chunks`, `collections`, `documents`, `knowledge_bases`, `notebook_notes`, `workspace_members` |
| `code-interpreter-execute` | `code_executions` |
| `computer-use-execute` | — |
| `cost-calculator` | `model_pricing` |
| `crm-bitrix-sync` | `crm_activities` |
| `crm-cadence-runner` | `crm_activities`, `crm_cadence_enrollments`, `crm_cadence_runs`, `crm_cadence_steps`, `crm_cadences`, `crm_companies`, `crm_contacts`, `crm_deals`, `slack_channel_routes` |
| `crm-enrich` | `crm_activities`, `crm_companies`, `crm_contacts` |
| `crm-event-dispatch` | `agent_routing_config`, `crm_events`, `trace_events`, `workspace_members` |
| `cron-executor` | `cron_schedule_executions`, `cron_schedules` |
| `datahub-mcp-server` | — |
| `datahub-query` | `datahub_sync_state` |
| `doc-ocr` | — |
| `doc-parse` | `audit_events`, `chunks`, `collections`, `document_ingestions`, `documents`, `usage_records` |
| `doc-rechunk` | `audit_events`, `chunks`, `documents`, `workspace_members` |
| `dr-orchestrator` | `dr_drills`, `dr_snapshots` |
| `eval-engine-v2` | `agents`, `eval_runs` |
| `eval-judge` | `agents`, `evaluation_datasets`, `evaluation_runs`, `test_cases` |
| `eventos-despachante` | — |
| `eventos-inbox` | — |
| `geo-code` | — |
| `global-search` | `agent_eval_datasets`, `agent_memories`, `agent_workflows`, `agents`, `automation_rules`, `chunks`, `documents`, `kb_articles`, `knowledge_bases`, `notebook_notes` |
| `graph-execute` | `agent_graphs`, `agents`, `graph_executions`, `workspace_members` |
| `guardrails-engine` | `agents`, `audit_events`, `guardrail_policies` |
| `guardrails-ml` | `guardrail_policies` |
| `health-check` | `workspaces` |
| `hf-autotrain` | `agent_traces`, `agents` |
| `image-analysis` | — |
| `incident-orchestrator` | `agents`, `alerts`, `chaos_experiments`, `incident_playbooks`, `oncall_schedule`, `oncall_schedule_emails`, `slack_channel_routes` |
| `kb-analyze-gaps` | `kb_query_gaps`, `knowledge_bases`, `oracle_history`, `workspace_members` |
| `kb-translate-article` | `kb_articles`, `kb_translations` |
| `lgpd-manager` | `consent_records`, `data_deletion_requests`, `security_events`, `usage_records`, `workspace_members`, `workspaces` |
| `llm-gateway` | `agent_memories`, `agent_traces`, `agent_usage`, `agent_versions`, `agents`, `audit_events`, `budgets`, `model_pricing`, `prompt_experiment_runs`, `prompt_experiments`, `prompt_versions`, `session_traces`, `sessions`, `trace_events`, `usage_records` |
| `memory-manager` | `agent_memories` |
| `memory-tools` | `agent_memories` |
| `nlp-pipeline` | — |
| `notebook-podcast-generate` | `collections`, `document_ingestions`, `documents`, `notebook_notes`, `notebook_podcasts`, `usage_records`, `workspace_members` |
| `notification-sender` | `crm_contacts`, `notification_templates`, `notifications`, `slack_agent_notifications`, `slack_channel_routes`, `workspace_members` |
| `openclaw-proxy` | `idempotency_keys`, `openclaw_events` |
| `openclaw-webhook` | `openclaw_events`, `openclaw_whatsapp_instances`, `openclaw_whatsapp_messages`, `webhook_events` |
| `oracle-council` | — |
| `oracle-research` | `agents`, `oracle_history` |
| `pg-net-smoke-test` | — |
| `product-mockup` | — |
| `queue-worker` | `queue_items`, `task_queues` |
| `quick-agent-test` | — |
| `rag-embed-backfill` | `agent_memories_v2`, `chunks`, `documents` |
| `rag-embed-v2` | `workspace_members` |
| `rag-ingest` | `chunks`, `documents`, `workspace_members` |
| `rag-rerank` | `workspace_members` |
| `rag-rerank-v2` | `workspace_members` |
| `replay-fork-execute` | `agents`, `replay_forks` |
| `sbom-scanner` | `sbom_components`, `sbom_snapshots` |
| `semantic-search` | `chunks`, `documents` |
| `skill-classify-llm` | `workspace_members` |
| `skill-describe-llm` | — |
| `skill-harvester` | `skill_harvest_candidates`, `skill_harvest_runs` |
| `slack-agent-notify` | `audit_events`, `slack_agent_notifications` |
| `slack-alert-dispatcher` | `audit_events`, `slack_channel_routes`, `slack_dispatch_dlq`, `workspace_members` |
| `slack-dlq-discard` | `slack_dispatch_dlq` |
| `slack-dlq-retry` | `slack_dispatch_dlq`, `workspace_members` |
| `slack-events-webhook` | `audit_events`, `slack_bot_bindings`, `slack_workspace_config` |
| `slack-rag-sync` | `agent_memories_v2`, `slack_rag_sources` |
| `slack-verify-connection` | `audit_events`, `slack_workspace_config` |
| `smart-model-router` | `agent_traces` |
| `smolagent-runtime` | `agent_sandbox_configs`, `agent_traces`, `agents`, `tool_policies` |
| `synthetic-runner` | `synthetic_checks`, `synthetic_results` |
| `test-runner` | `agents`, `evaluation_runs`, `test_cases` |
| `text-to-speech` | `usage_records` |
| `validate-access` | `access_blocked_log`, `geo_allowed_countries`, `ip_whitelist` |
| `visual-search` | `knowledge_bases` |
| `voice-session` | `voice_sessions` |
| `voice-synthesize` | `agents`, `voice_sessions` |
| `voice-transcribe` | `voice_sessions` |
| `webhook-receiver` | `webhook_endpoints`, `webhook_events` |
| `whatsapp-outbound` | `workspace_secrets` |
| `whatsapp-router` | `openclaw_events`, `openclaw_whatsapp_instances`, `openclaw_whatsapp_messages` |
| `whatsapp-webhook` | `agent_routing_config`, `openclaw_events`, `openclaw_whatsapp_instances`, `openclaw_whatsapp_messages`, `trace_events`, `whatsapp_webhook_events`, `workspace_secrets` |
| `widget-proxy` | `agents`, `session_traces`, `sessions` |
| `workflow-engine-v2` | `mcp_servers`, `queue_items`, `workflow_runs`, `workflow_steps`, `workflows` |

## Por tabela

| Tabela | Funções |
|---|---|
| `access_blocked_log` | `validate-access` |
| `agent_eval_datasets` | `agent-eval-runner`, `global-search` |
| `agent_eval_results` | `agent-eval-runner` |
| `agent_eval_runs` | `agent-eval-runner` |
| `agent_graphs` | `graph-execute` |
| `agent_memories` | `agent-invoke`, `cerebro-brain`, `cerebro-query`, `global-search`, `llm-gateway`, `memory-manager`, `memory-tools` |
| `agent_memories_v2` | `rag-embed-backfill`, `slack-rag-sync` |
| `agent_routing_config` | `crm-event-dispatch`, `whatsapp-webhook` |
| `agent_sandbox_configs` | `smolagent-runtime` |
| `agent_traces` | `a2a-server`, `agent-invoke`, `cerebro-brain`, `cerebro-query`, `hf-autotrain`, `llm-gateway`, `smart-model-router`, `smolagent-runtime` |
| `agent_usage` | `llm-gateway` |
| `agent_versions` | `agent-invoke`, `llm-gateway` |
| `agent_workflow_runs` | `agent-workflow-runner` |
| `agent_workflows` | `agent-workflow-runner`, `global-search` |
| `agents` | `a2a-server`, `agent-eval-runner`, `agent-invoke`, `agent-workflow-runner`, `cerebro-brain`, `cerebro-query`, `eval-engine-v2`, `eval-judge`, `global-search`, `graph-execute`, `guardrails-engine`, `hf-autotrain`, `incident-orchestrator`, `llm-gateway`, `oracle-research`, `replay-fork-execute`, `smolagent-runtime`, `test-runner`, `voice-synthesize`, `widget-proxy` |
| `alerts` | `incident-orchestrator` |
| `audit_events` | `doc-parse`, `doc-rechunk`, `guardrails-engine`, `llm-gateway`, `slack-agent-notify`, `slack-alert-dispatcher`, `slack-events-webhook`, `slack-verify-connection` |
| `automation_logs` | `automation-pipeline` |
| `automation_rules` | `automation-pipeline`, `global-search` |
| `browser_sessions` | `browser-agent-run`, `browser-session-cancel` |
| `budgets` | `llm-gateway` |
| `chaos_experiments` | `incident-orchestrator` |
| `chunks` | `cerebro-brain`, `cerebro-query`, `doc-parse`, `doc-rechunk`, `global-search`, `rag-embed-backfill`, `rag-ingest`, `semantic-search` |
| `code_executions` | `code-interpreter-execute` |
| `collections` | `cerebro-query`, `doc-parse`, `notebook-podcast-generate` |
| `consent_records` | `lgpd-manager` |
| `crm_activities` | `crm-bitrix-sync`, `crm-cadence-runner`, `crm-enrich` |
| `crm_cadence_enrollments` | `crm-cadence-runner` |
| `crm_cadence_runs` | `crm-cadence-runner` |
| `crm_cadence_steps` | `crm-cadence-runner` |
| `crm_cadences` | `crm-cadence-runner` |
| `crm_companies` | `agent-workflow-runner`, `crm-cadence-runner`, `crm-enrich` |
| `crm_contacts` | `agent-workflow-runner`, `crm-cadence-runner`, `crm-enrich`, `notification-sender` |
| `crm_deals` | `agent-workflow-runner`, `crm-cadence-runner` |
| `crm_events` | `crm-event-dispatch` |
| `cron_schedule_executions` | `cron-executor` |
| `cron_schedules` | `cron-executor` |
| `data_deletion_requests` | `lgpd-manager` |
| `datahub_sync_state` | `datahub-query` |
| `document_ingestions` | `doc-parse`, `notebook-podcast-generate` |
| `documents` | `cerebro-brain`, `cerebro-query`, `doc-parse`, `doc-rechunk`, `global-search`, `notebook-podcast-generate`, `rag-embed-backfill`, `rag-ingest`, `semantic-search` |
| `dr_drills` | `dr-orchestrator` |
| `dr_snapshots` | `dr-orchestrator` |
| `entity_resolution_logs` | `cerebro-brain` |
| `eval_runs` | `eval-engine-v2` |
| `evaluation_datasets` | `eval-judge` |
| `evaluation_runs` | `eval-judge`, `test-runner` |
| `geo_allowed_countries` | `validate-access` |
| `graph_executions` | `graph-execute` |
| `guardrail_policies` | `guardrails-engine`, `guardrails-ml` |
| `idempotency_keys` | `agent-eval-runner`, `openclaw-proxy` |
| `incident_playbooks` | `incident-orchestrator` |
| `ip_whitelist` | `validate-access` |
| `kb_articles` | `global-search`, `kb-translate-article` |
| `kb_query_gaps` | `kb-analyze-gaps` |
| `kb_translations` | `kb-translate-article` |
| `knowledge_bases` | `cerebro-brain`, `cerebro-query`, `global-search`, `kb-analyze-gaps`, `visual-search` |
| `knowledge_entities` | `cerebro-brain` |
| `knowledge_relations` | `cerebro-brain` |
| `mcp_servers` | `workflow-engine-v2` |
| `model_pricing` | `cost-calculator`, `llm-gateway` |
| `notebook_notes` | `cerebro-query`, `global-search`, `notebook-podcast-generate` |
| `notebook_podcasts` | `notebook-podcast-generate` |
| `notification_templates` | `notification-sender` |
| `notifications` | `notification-sender` |
| `oncall_schedule` | `incident-orchestrator` |
| `oncall_schedule_emails` | `incident-orchestrator` |
| `openclaw_events` | `openclaw-proxy`, `openclaw-webhook`, `whatsapp-router`, `whatsapp-webhook` |
| `openclaw_whatsapp_instances` | `openclaw-webhook`, `whatsapp-router`, `whatsapp-webhook` |
| `openclaw_whatsapp_messages` | `openclaw-webhook`, `whatsapp-router`, `whatsapp-webhook` |
| `oracle_history` | `kb-analyze-gaps`, `oracle-research` |
| `prompt_experiment_runs` | `llm-gateway` |
| `prompt_experiments` | `llm-gateway` |
| `prompt_versions` | `llm-gateway` |
| `queue_items` | `queue-worker`, `workflow-engine-v2` |
| `replay_forks` | `replay-fork-execute` |
| `sbom_components` | `sbom-scanner` |
| `sbom_snapshots` | `sbom-scanner` |
| `security_events` | `lgpd-manager` |
| `session_traces` | `llm-gateway`, `widget-proxy` |
| `sessions` | `llm-gateway`, `widget-proxy` |
| `skill_harvest_candidates` | `skill-harvester` |
| `skill_harvest_runs` | `skill-harvester` |
| `slack_agent_notifications` | `notification-sender`, `slack-agent-notify` |
| `slack_bot_bindings` | `slack-events-webhook` |
| `slack_channel_routes` | `crm-cadence-runner`, `incident-orchestrator`, `notification-sender`, `slack-alert-dispatcher` |
| `slack_dispatch_dlq` | `slack-alert-dispatcher`, `slack-dlq-discard`, `slack-dlq-retry` |
| `slack_rag_sources` | `slack-rag-sync` |
| `slack_workspace_config` | `slack-events-webhook`, `slack-verify-connection` |
| `synthetic_checks` | `synthetic-runner` |
| `synthetic_results` | `synthetic-runner` |
| `task_queues` | `queue-worker` |
| `test_cases` | `eval-judge`, `test-runner` |
| `tool_integrations` | `cerebro-brain` |
| `tool_policies` | `smolagent-runtime` |
| `trace_events` | `crm-event-dispatch`, `llm-gateway`, `whatsapp-webhook` |
| `usage_records` | `audio-transcribe`, `doc-parse`, `lgpd-manager`, `llm-gateway`, `notebook-podcast-generate`, `text-to-speech` |
| `voice_sessions` | `voice-session`, `voice-synthesize`, `voice-transcribe` |
| `webhook_endpoints` | `webhook-receiver` |
| `webhook_events` | `openclaw-webhook`, `webhook-receiver` |
| `whatsapp_webhook_events` | `whatsapp-webhook` |
| `workflow_runs` | `workflow-engine-v2` |
| `workflow_steps` | `cerebro-brain`, `workflow-engine-v2` |
| `workflows` | `cerebro-brain`, `workflow-engine-v2` |
| `workspace_members` | `agent-eval-runner`, `automation-pipeline`, `cerebro-brain`, `cerebro-query`, `crm-event-dispatch`, `doc-rechunk`, `graph-execute`, `kb-analyze-gaps`, `lgpd-manager`, `notebook-podcast-generate`, `notification-sender`, `rag-embed-v2`, `rag-ingest`, `rag-rerank`, `rag-rerank-v2`, `skill-classify-llm`, `slack-alert-dispatcher`, `slack-dlq-retry` |
| `workspace_secrets` | `whatsapp-outbound`, `whatsapp-webhook` |
| `workspaces` | `health-check`, `lgpd-manager` |
