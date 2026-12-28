# Data Dictionary

Tabelas do schema `public` do banco oficial (`qdlnzopxrlsoljcrcmzv`), lidas do catálogo do Postgres em 27/12/2026 (somente leitura).
São **248 tabelas** (mais 32 partições das particionadas, que repetem as colunas da mãe e não aparecem). As 248 têm RLS habilitado.

É um retrato: coluna criada depois desta data não está aqui. O que vale para o código é `src/integrations/supabase/types.ts`; a consulta que gerou este arquivo está no fim.

**Como ler:** `PK` = chave primária; `!` = obrigatória (NOT NULL); `>tabela` = chave estrangeira de coluna única; `timestamptz` = data e hora com fuso. "Políticas" é a contagem em `pg_policy` (0 = só `service_role` e funções `SECURITY DEFINER` alcançam as linhas). "Catálogo" é o comentário gravado no próprio banco (só a primeira frase semântica), e não é prova de que a tabela tem uso.

## Tabelas com RLS e sem política (acesso fechado de propósito)

Sem política, `anon` e `authenticated` não leem nem escrevem linha nenhuma, mesmo quando têm `GRANT` na tabela. Não "conserte" criando política sem um caminho de cliente que precise dela. Lista medida em 27/12/2026; nenhuma delas aparece em `.from()` de `src/` ou `supabase/functions/`.

| Tabela | `GRANT` para anon / authenticated | Quem alcança (função no banco) | Por que fica fechada |
|---|---|---|---|
| `platform_admins` | não / não | `is_platform_admin` | Lista de administradores do catálogo global; escrita só por `service_role` (comentário da tabela); `FORCE ROW LEVEL SECURITY` ligado |
| `evento_destino` | não / não | `eventos_publicar`, `eventos_reservar_lote` | Infraestrutura da malha de eventos (nome, URL e nome da env do segredo HMAC) |
| `evento_entrega` | não / não | `eventos_publicar`, `eventos_reservar_lote`, `eventos_finalizar`, `eventos_reenfileirar` | Fila de entrega do despachante |
| `evento_outbox` | não / não | `eventos_publicar`, `eventos_reservar_lote` | Envelopes publicados (append-only) |
| `evento_inbox` | não / não | `eventos_receber`, `ia_creditos_processar_inbox` | Caixa de entrada; só `service_role` grava (comentário da tabela) |
| `rate_limit_hits` | sim / sim | `check_rate_limit_shared` | Contador do limite compartilhado; o acesso é só pela RPC (`supabase/migrations/20261204143000_rate_limit_compartilhado.sql:35-38`) |
| `security_config` | não / sim | `check_auth_security` | Configuração de segurança lida por função |
| `trace_events_v2` | sim / sim | `get_partition_health_snapshot`, `prune_traces_retention`, `internal.test_partition_automation` | Particionada; só rotinas de manutenção do banco a tocam |
| `user_filter_preferences_old` | sim / sim | nenhuma | Tabela antiga sem leitor conhecido (nem função, nem código) |

## Tabelas

### `access_blocked_log`

Catálogo: Registro de tentativas de acesso bloqueadas; agente/workspace/usuário e timestamps seguem as colunas presentes.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `ip_address text`, `metadata jsonb`, `reason text`, `user_agent text`, `country_code text`.

### `account_lockouts`

Catálogo: Bloqueios temporários/permanentes de conta e sua expiração; tipo, motivo e contagem de falhas são os campos declarados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `email text`, `ip_address text`, `lockout_type text`, `reason text`, `failure_count integer !`, `expires_at timestamptz`, `released_at timestamptz`, `locked_at timestamptz !`, `unlocked_at timestamptz`, `unlocked_by uuid >auth.users`.

### `agent_configs`

Catálogo: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis.

Políticas: 1.

Colunas: `id uuid PK`, `name text !`, `description text`, `system_prompt text`, `model text`, `provider text`, `temperature numeric`, `max_tokens integer`, `tools jsonb`, `metadata jsonb`, `status text`, `workspace_id uuid >workspaces`, `created_by uuid >auth.users`, `agent_id uuid >agents`, `created_at timestamptz`, `updated_at timestamptz`.

### `agent_eval_datasets`

Catálogo: Conjuntos de casos de avaliação vinculados pelo identificador do agente/workspace; sem FK, o vínculo é apenas nominal.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `description text`, `items jsonb !`, `name text`, `created_by uuid`.

### `agent_eval_results`

Catálogo: Resultados de avaliação de agente; a estrutura exata do resultado é armazenada nos campos declarados, inclusive JSON quando presente.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `cost_usd numeric`, `error text`, `expected text`, `input text`, `item_index integer`, `judge_reasoning text`, `latency_ms integer`, `passed boolean !`, `run_id uuid >agent_eval_runs`, `score numeric !`, `actual text`.

### `agent_eval_runs`

Catálogo: Execuções de avaliações de agente; status, métricas e timestamps descrevem o ciclo persistido.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `avg_score numeric`, `completed_at timestamptz`, `created_by uuid`, `dataset_id uuid >agent_eval_datasets`, `error_message text`, `failed integer !`, `model text`, `passed integer !`, `started_at timestamptz`, `status text !`, `total_cost_usd numeric`, `total_items integer !`, `avg_latency_ms integer`.

### `agent_experiment_runs`

Catálogo: Execuções de experimentos de agente; resultados, estado e duração seguem os campos declarados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `created_by uuid`, `experiment_id uuid >agent_experiments`, `feedback text`, `input jsonb !`, `latency_ms integer`, `output jsonb`, `score numeric`, `tokens_input integer`, `tokens_output integer`, `variant text`, `cost_usd numeric`.

### `agent_experiments`

Catálogo: Definições de experimentos de agente; variantes e parâmetros são limitados pelas colunas e constraints do schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `description text`, `ended_at timestamptz`, `name text`, `started_at timestamptz`, `status text !`, `traffic_split integer !`, `variant_a_config jsonb !`, `variant_b_config jsonb !`, `winner text`, `created_by uuid`.

### `agent_graphs`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `description text`, `edges jsonb !`, `entry_node_id text`, `name text`, `nodes jsonb !`, `created_by uuid`.

### `agent_installed_skills`

Catálogo: Associação entre agentes e skills instaladas; skill_id possui FK declarada e os demais vínculos dependem de constraints explícitas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `skill_id uuid >skill_registry_old`, `installed_at timestamptz`, `enabled boolean`, `config jsonb`, `config_overrides jsonb`.

### `agent_memories`

Catálogo: Memórias associadas a agentes; tipo, conteúdo, relevância e expiração são os campos armazenados.

Políticas: 1.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `memory_type text`, `source text`, `content text`, `importance numeric`, `tier text`, `expires_at timestamptz`, `metadata jsonb`, `access_count integer`, `last_accessed_at timestamptz`, `relevance_score numeric`, `decay_rate double precision`.

### `agent_memories_v2`

Catálogo: Memórias versionadas/estratificadas de agentes com embeddings e tiers; o CHECK enumera os tiers aceitos.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `memory_type text !`, `content text !`, `embedding extensions.vector(1536)`, `importance_score double precision`, `context_tier text`, `decay_rate double precision`, `last_accessed_at timestamptz`, `created_at timestamptz`, `metadata jsonb`, `access_count integer !`, `half_life_days integer !`, `strength numeric`, `memory_tier text !`, `pinned boolean !`, `embed_attempts integer !`, `embed_last_error text`, `embed_last_attempt_at timestamptz`, `workspace_id uuid`, `source_type text`, `source_ref jsonb`, `tier text`, `importance double precision`, `embedding_model text`, `embedded_at timestamptz`.

### `agent_permissions`

Catálogo: Vínculos de participação/autorização relacionados a agent permissions; somente FKs e RLS declaram relacionamentos e acesso no banco.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `granted_by uuid >auth.users`, `permission_level text !`.

### `agent_routing_config`

Catálogo: Configuração/política de agent routing config; a regra efetiva é a expressa pelas colunas, constraints e RLS, não pelo nome isolado.

Políticas: 1.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `source text`, `event_type text`, `priority integer`, `enabled boolean`, `conditions jsonb`, `created_by uuid`, `metadata jsonb`, `is_enabled boolean !`, `filter_json jsonb`.

### `agent_sandbox_configs`

Políticas: 2.

Colunas: `agent_id uuid PK >agents`, `workspace_id uuid ! >workspaces`, `config jsonb !`, `updated_by uuid`, `updated_at timestamptz !`.

### `agent_skills`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid >agents`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `skill_name text`, `pattern text`, `description text`, `confidence numeric`, `success_count integer`, `failure_count integer`, `source_trace_id uuid`.

### `agent_templates`

Catálogo: Catalogo de 32 arquetipos (docs/AGENTES-A-IMPLEMENTAR.md). system_prompt operacional desde 20261224000000: papel, sequencia de trabalho e limites por arquetipo. Sem dependencia de Bitrix24: a tool de CRM e crm_action.

Políticas: 4.

Colunas: `id uuid PK`, `name text !`, `description text`, `category text`, `icon text`, `config jsonb !`, `is_public boolean`, `usage_count integer`, `created_by uuid >auth.users`, `created_at timestamptz`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `updated_at timestamptz`, `version integer`.

### `agent_traces`

Catálogo: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas.

Políticas: 7.

Colunas: `id uuid PK`, `agent_id uuid >agents`, `user_id uuid`, `level text`, `created_at timestamptz`, `workspace_id uuid`, `updated_at timestamptz`, `version integer`, `cost_usd numeric`, `event text`, `input jsonb`, `latency_ms integer`, `metadata jsonb`, `output jsonb`, `session_id text`, `tokens_used integer`, `tool_name text`, `tool_success boolean`, `tool_latency_ms integer`.

### `agent_traces_v2`

Políticas: 1. Particionada (0 partições).

Colunas: `id uuid PK`, `agent_id uuid`, `user_id uuid`, `session_id text`, `level trace_level`, `event text`, `input jsonb`, `output jsonb`, `metadata jsonb`, `latency_ms integer`, `tokens_used integer`, `cost_usd numeric`, `created_at timestamptz PK`.

### `agent_usage`

Catálogo: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas.

Políticas: 7.

Colunas: `id uuid PK`, `agent_id uuid`, `user_id uuid`, `date date`, `created_at timestamptz`, `workspace_id uuid`, `updated_at timestamptz`, `version integer`, `requests integer`, `tokens_input integer`, `tokens_output integer`, `total_cost_usd numeric(10,6)`, `avg_latency_ms integer`, `error_count integer`.

### `agent_versions`

Catálogo: Histórico/versionamento de agent versions; ordenação, retenção e vínculo são os declarados por colunas e FKs.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `name text`, `persona text`, `mission text`, `system_prompt text`, `environment text`, `promoted_at timestamptz`, `config jsonb`, `created_by uuid`, `model text`, `change_summary text`.

### `agent_workflow_runs`

Catálogo: Execuções/trabalhos de agent workflow runs; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `created_by uuid`, `error_message text`, `input jsonb`, `output jsonb`, `started_at timestamptz !`, `status text !`, `trace jsonb !`, `workflow_id uuid >agent_workflows`, `completed_at timestamptz`.

### `agent_workflows`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `description text`, `edges jsonb !`, `name text`, `nodes jsonb !`, `status text !`, `created_by uuid`.

### `agents`

Catálogo: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace.

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid >workspaces`, `user_id uuid >auth.users`, `status text`, `updated_at timestamptz`, `agent_id uuid`, `created_at timestamptz`, `version integer`, `is_template boolean`, `name text !`, `mission text`, `avatar_emoji text`, `model text`, `tags text[]`, `config jsonb`, `persona text`, `reasoning text`, `template_category text`, `knowledge_base_ids uuid[] !`, `regras_fixas text[] !`.

### `alert_rules`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `cooldown_minutes integer`, `is_enabled boolean`, `last_triggered_at timestamptz`, `metric text !`, `name text !`, `operator text !`, `severity text`, `threshold numeric !`, `description text`, `aggregation text !`, `window_minutes integer !`, `channels text[] !`.

### `alerts`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `message text`, `resolved_at timestamptz`, `severity text`, `title text`, `is_resolved boolean`.

### `api_keys`

Catálogo: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `key_prefix text`, `scopes text[]`, `is_active boolean`, `last_used_at timestamptz`, `name text`, `hashed_key text`, `key_hash text`, `created_by uuid >auth.users`, `expires_at timestamptz`, `rate_limit_tier text`.

### `asset_audits`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `audited_at timestamptz !`, `audited_by uuid`, `findings text`, `notes text`, `asset_id uuid >assets`, `status_after asset_status !`.

### `assets`

Catálogo: Inventário de ativos; hostname, tipo, ambiente, localização e criticidade são os atributos declarados.

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid !`, `name text !`, `hostname text`, `asset_type text`, `category text`, `environment text`, `status text`, `criticality text`, `ip_address text`, `mac_address text`, `serial_number text`, `os text`, `os_version text`, `software text`, `version text`, `manufacturer text`, `model text`, `location text`, `cloud_provider text`, `owner_id uuid`, `last_audit_date date`, `next_audit_date date`, `warranty_expires_at date`, `tags text[]`, `metadata jsonb`, `created_at timestamptz`, `updated_at timestamptz`, `created_by uuid`, `custodian_id uuid`, `last_seen_at timestamptz`, `linked_system_id uuid`, `linked_vendor_id uuid`, `purchased_at date`, `vendor text`, `warranty_until date`, `classification asset_classification !`.

### `audit_events`

Catálogo: Eventos de auditoria associados ao escopo de workspace/usuário; ação, recurso e metadados são os campos do schema.

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid`, `user_id uuid`, `event_type text !`, `resource_type text`, `resource_id text`, `ip_address inet`, `metadata jsonb`, `created_at timestamptz`, `user_agent text`, `action text`.

### `audit_log`

Catálogo: Eventos de auditoria de ações e entidades; metadados adicionais são armazenados conforme as colunas declaradas.

Políticas: 1.

Colunas: `id uuid PK`, `action text`, `entity_type text`, `entity_id uuid`, `metadata jsonb`, `user_id uuid`, `workspace_id uuid`, `ip_address text`, `user_agent text`, `created_at timestamptz`, `new_value jsonb`, `old_value jsonb`, `prev_hash text`, `resource_id text`, `resource_type text`, `user_email text`.

### `audit_log_old`

Políticas: 1.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `action text`, `entity_type text`, `entity_id uuid`, `metadata jsonb`, `ip_address text`, `user_agent text`.

### `audit_log_v2`

Políticas: 1. Particionada (16 partições).

Colunas: `id uuid PK`, `user_id uuid`, `workspace_id uuid`, `action text !`, `resource_type text !`, `resource_id text`, `resource_name text`, `reason text`, `status text`, `metadata jsonb`, `ip_address text`, `user_agent text`, `created_at timestamptz PK`, `entity_id text`, `entity_type text`.

### `auth_attempts`

Catálogo: Tentativas de autenticação e sinais associados; sucesso, captcha e origem são descritos pelos campos presentes.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `email text !`, `ip_address text`, `success boolean`, `requires_captcha boolean !`, `captcha_token_hash text`, `lockout_id uuid`.

### `automation_logs`

Catálogo: Registros de eventos/observabilidade de automation logs; o significado detalhado de cada evento depende dos campos, constraints e produtor da aplicação.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `error_message text`, `result jsonb`, `rule_id uuid >automation_rules`, `status text`, `trigger_payload jsonb`, `duration_ms integer`.

### `automation_rules`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `action_type text`, `created_by uuid`, `description text`, `is_active boolean !`, `last_run_at timestamptz`, `name text`, `run_count integer !`, `trigger_config jsonb !`, `trigger_type text`, `action_config jsonb !`.

### `automation_templates`

Catálogo: Modelos reutilizáveis de automation templates; conteúdo e escopo são os definidos pelas colunas e relações do schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `author text`, `category text !`, `color text`, `description text !`, `difficulty text`, `estimated_setup_minutes integer`, `icon text`, `installs integer`, `is_active boolean`, `is_featured boolean`, `long_description text`, `name text !`, `rating numeric(3,2)`, `required_credentials text[]`, `required_integrations text[]`, `slug text !`, `steps jsonb !`, `tags text[]`, `trigger_type text !`.

### `batch_jobs`

Catálogo: Execuções ou lotes de trabalho; progresso e resultados dependem dos campos declarados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `avg_item_ms integer`, `batch_size integer`, `completed_at timestamptz`, `concurrency integer`, `created_by uuid >auth.users`, `current_batch integer`, `description text`, `duration_ms integer`, `error_policy text`, `error_threshold_pct numeric(5,2)`, `errors jsonb`, `estimated_completion timestamptz`, `failed_items integer`, `metadata jsonb`, `name text !`, `paused_at timestamptz`, `processed_items integer`, `progress_pct integer`, `skipped_items integer`, `started_at timestamptz`, `status text`, `successful_items integer`, `total_batches integer`, `total_items integer !`.

### `bcp_test_runs`

Catálogo: Execuções/trabalhos de bcp test runs; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `actual_rpo_minutes integer`, `actual_rto_minutes integer`, `executed_at timestamptz !`, `executed_by uuid`, `gaps text[] !`, `notes text`, `scenario text`, `success boolean !`, `system_id uuid >business_systems`, `action_items text`, `test_type bcp_test_type !`.

### `browser_sessions`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `ended_at timestamptz`, `error_message text`, `final_result text`, `goal text`, `max_steps integer !`, `start_url text`, `started_at timestamptz !`, `status text !`, `steps jsonb !`, `steps_count integer !`, `cost_cents integer !`.

### `budget_events`

Políticas: 1.

Colunas: `id uuid PK`, `workspace_id uuid ! >workspaces`, `event_type text !`, `period text !`, `period_spend_usd numeric(12,4) !`, `period_limit_usd numeric(12,2) !`, `pct_used numeric(6,2) !`, `triggered_at timestamptz !`, `metadata jsonb !`.

### `budgets`

Catálogo: Orçamentos/limites de consumo; período, unidade e escopo devem ser interpretados a partir das colunas e constraints.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `current_usd numeric`, `is_active boolean`, `limit_usd numeric !`, `name text !`, `period text`, `alert_threshold numeric`.

### `business_systems`

Catálogo: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos.

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid !`, `name text !`, `description text`, `category text`, `criticality text`, `status text`, `rto_minutes integer`, `rpo_minutes integer`, `mtpd_hours integer`, `tier integer`, `owner_id uuid`, `last_test_date date`, `next_test_date date`, `last_test_result text`, `recovery_strategy text`, `dependencies text`, `metadata jsonb`, `created_at timestamptz`, `updated_at timestamptz`, `last_tested_at timestamptz`, `next_test_due timestamptz`, `created_by uuid`.

### `change_approvals`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `change_id uuid >change_requests`, `comment text`, `decided_at timestamptz !`, `approver_id uuid`, `decision change_decision`.

### `change_requests`

Catálogo: Solicitações de mudança e seu fluxo de aprovação/implementação; estados e relações são os declarados.

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid !`, `title text !`, `description text`, `change_type text`, `priority text`, `status text`, `risk_level text`, `requested_by uuid`, `approver_id uuid`, `scheduled_at timestamptz`, `implemented_at timestamptz`, `closed_at timestamptz`, `rollback_plan text`, `implementation_notes text`, `success boolean`, `metadata jsonb`, `created_at timestamptz`, `updated_at timestamptz`, `assigned_to uuid`, `completed_at timestamptz`, `executed_at timestamptz`, `post_mortem_url text`, `scheduled_for timestamptz`, `validation_steps text`, `affected_systems text[] !`.

### `chaos_experiments`

Catálogo: Definições de experimentos de injeção de falhas; tipo, alvo, probabilidade e latência são limitados pelos CHECKs.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `name text`, `description text`, `enabled boolean`, `created_by uuid`, `expires_at timestamptz`, `target text`, `fault_type text`, `probability numeric(4,3) !`, `latency_ms integer`.

### `chat_messages`

Catálogo: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `thread_id uuid >chat_threads`, `parent_id uuid >chat_messages`, `role text !`, `content text !`, `model text`, `tokens_in integer`, `tokens_out integer`, `latency_ms integer`, `failed boolean !`, `attachments jsonb !`.

### `chat_threads`

Catálogo: Conversas/sessões de chat; título, arquivamento e contadores de mensagens são metadados declarados da conversa.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `title text !`, `is_archived boolean !`, `last_message_at timestamptz !`, `message_count integer !`.

### `chunks`

Catálogo: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `embedding_status text`, `embedding extensions.vector(1536)`, `content text`, `chunk_index integer`, `token_count integer`, `document_id uuid`, `knowledge_base_id uuid >knowledge_bases`, `parent_chunk_id uuid >chunks`, `chunk_level text`, `bm25_tsvector tsvector`, `embedding_model text`, `embedded_at timestamptz`, `chunk_version integer !`, `is_active boolean !`, `metadata jsonb`, `embed_attempts integer !`, `embed_last_error text`, `embed_last_attempt_at timestamptz`, `l1_overview text`, `l0_abstract text`.

### `citation_telemetry`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `citation_n smallint`, `closed_at timestamptz`, `document_id uuid`, `document_title text`, `dwell_ms integer`, `notebook_id uuid`, `opened_at timestamptz !`, `opened_document boolean !`, `page integer`, `section text`, `chunk_id text`.

### `code_executions`

Catálogo: Execuções/trabalhos de code executions; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `duration_ms integer`, `error_message text`, `exit_code integer`, `files jsonb`, `memory_mb numeric`, `runtime text`, `simulated boolean !`, `status text !`, `stderr text`, `stdout text`, `code text`.

### `collections`

Catálogo: Agrupamentos de documentos dentro de uma base de conhecimento; a FK knowledge_base_id declara a base associada.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `knowledge_base_id uuid >knowledge_bases`, `name text`, `description text`, `metadata jsonb`, `icon text`, `is_archived boolean`, `color text`.

### `compliance_controls`

Catálogo: Controles de conformidade associados ao framework/escopo definido pelas colunas e FKs.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `category text`, `code text`, `description text`, `evidence_type text !`, `framework_id uuid >compliance_frameworks`, `title text`, `auto_check_query text`.

### `compliance_evidence`

Catálogo: Evidências de controles de conformidade; origem e vínculo são os registrados no schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `control_id uuid >compliance_controls`, `evidence_data jsonb !`, `notes text`, `report_id uuid >compliance_reports`, `reviewed_at timestamptz`, `reviewed_by uuid`, `status text !`, `collected_at timestamptz !`.

### `compliance_frameworks`

Catálogo: Frameworks de conformidade cadastrados; estrutura e escopo são os campos declarados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `description text`, `name text`, `code text`.

### `compliance_reports`

Catálogo: Relatórios de conformidade gerados; conteúdo, estado e associação são os campos persistidos.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `framework_id uuid >compliance_frameworks`, `generated_by uuid`, `na_controls integer !`, `name text`, `notes text`, `passed_controls integer !`, `period_end date`, `period_start date`, `published_at timestamptz`, `score numeric(5,2)`, `status text !`, `total_controls integer !`, `failed_controls integer !`.

### `connector_instances`

Catálogo: Instâncias de conectores externos; estado e configuração dependem dos campos do schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `config jsonb`, `connector_id uuid ! >connector_registry`, `created_by uuid >auth.users`, `credential_id uuid`, `error_count integer`, `health_check_result jsonb`, `last_health_check timestamptz`, `last_used_at timestamptz`, `name text !`, `status text`, `usage_count integer`.

### `connector_registry`

Catálogo: Catálogo de conectores disponíveis; metadados e capacidades são os campos registrados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `api_version text`, `auth_config_schema jsonb`, `auth_type text`, `base_url text !`, `category text !`, `color text`, `description text !`, `documentation_url text`, `health_check_endpoint text`, `icon text`, `name text !`, `operations jsonb !`, `rate_limit_per_minute integer`, `slug text !`, `status text`, `supports_polling boolean`, `supports_webhooks boolean`, `tags text[]`.

### `consent_records`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `granted boolean !`, `ip_address text`, `metadata jsonb`, `consent_type text`, `granted_at timestamptz`, `legal_basis text !`, `purpose text !`, `revoked_at timestamptz`.

### `cost_alerts`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `acknowledged_by uuid`, `baseline_cost_usd numeric`, `observed_cost_usd numeric`, `scope text`, `scope_id text`, `scope_label text`, `severity text`, `triggered_at timestamptz !`, `z_score numeric`, `acknowledged_at timestamptz`.

### `cost_baselines`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `computed_at timestamptz !`, `day_of_week integer`, `hour_of_day integer`, `sample_count integer !`, `scope text`, `scope_id text`, `stddev_cost_usd numeric !`, `avg_cost_usd numeric !`.

### `creator_payouts`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `payout_method text`, `payout_ref text`, `period_end date`, `period_start date`, `status text !`, `total_cents integer !`, `creator_id uuid`.

### `credential_audit_logs`

Catálogo: Auditoria de operações sobre credenciais; ações e recursos são os identificadores persistidos.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `action text !`, `actor_id text`, `actor_type text`, `credential_id uuid ! >credential_vault`, `details jsonb`, `ip_address text`.

### `credential_vault`

Catálogo: Registros de credenciais; o modelo de proteção/armazenamento não deve ser inferido sem definição explícita no schema ou aplicação.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `access_count integer`, `allowed_agents text[]`, `allowed_workflows text[]`, `created_by uuid >auth.users`, `credential_type text !`, `description text`, `encrypted_data text !`, `expires_at timestamptz`, `last_accessed_at timestamptz`, `last_rotated_at timestamptz`, `name text !`, `next_rotation_at timestamptz`, `rotation_interval_days integer`, `service_name text !`, `status text`, `tags text[]`.

### `crm_activities`

Catálogo: Atividades/interações do CRM; tipo, data, estado e entidade relacionada seguem os campos existentes.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `actor_id uuid`, `body text`, `company_id uuid >crm_companies`, `contact_id uuid >crm_contacts`, `deal_id uuid >crm_deals`, `deleted_at timestamptz`, `metadata jsonb !`, `occurred_at timestamptz !`, `source text !`, `trace_id text`, `activity_type text`.

### `crm_cadence_enrollments`

Catálogo: Inscrições de entidades/contatos em cadências de CRM; o estado da inscrição segue os campos disponíveis.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `cadence_id uuid >crm_cadences`, `contact_id uuid >crm_contacts`, `current_step integer !`, `deal_id uuid >crm_deals`, `last_error text`, `last_sent_at timestamptz`, `next_run_at timestamptz !`, `status text !`, `stop_reason text`, `attempts integer !`.

### `crm_cadence_runs`

Catálogo: Execuções de cadências de CRM; resultados e estado são os persistidos no schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `claimed integer !`, `completed integer !`, `dry_run boolean !`, `duration_ms integer !`, `error_message text`, `failed integer !`, `sent integer !`, `skipped integer !`, `stopped integer !`, `triggered_by text !`, `capped integer !`.

### `crm_cadence_steps`

Catálogo: Etapas de cadências de CRM; sequência e conteúdo seguem as colunas declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `cadence_id uuid >crm_cadences`, `channel text`, `delay_hours integer !`, `position integer`, `subject text`, `body text`.

### `crm_cadences`

Catálogo: Definições de cadências de contato; etapas e regras são persistidas nas tabelas/colunas relacionadas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `deleted_at timestamptz`, `description text`, `is_active boolean !`, `name text`, `trigger_tier text`, `daily_send_cap integer !`.

### `crm_companies`

Catálogo: Registros de empresas do domínio CRM; campos de identidade e contato são os definidos no schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `deleted_at timestamptz`, `domain text`, `enrichment_json jsonb !`, `external_ref text`, `icp_profile_id uuid`, `icp_score numeric(5,2)`, `industry text`, `name text`, `score_reason jsonb !`, `scored_at timestamptz`, `size_band text`, `country text`.

### `crm_contacts`

Catálogo: Contatos do domínio CRM; os relacionamentos com empresas/negócios só existem onde FKs estão declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `deleted_at timestamptz`, `email text`, `enrichment_json jsonb !`, `external_ref text`, `full_name text`, `job_title text`, `opted_out boolean !`, `phone text`, `company_id uuid >crm_companies`.

### `crm_deals`

Catálogo: Negócios/oportunidades do domínio CRM; estágio, pipeline, valores e vínculos dependem das colunas e constraints declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `closed_at timestamptz`, `company_id uuid >crm_companies`, `contact_id uuid >crm_contacts`, `currency text !`, `deleted_at timestamptz`, `expected_close_at timestamptz`, `external_ref text`, `icp_profile_id uuid`, `last_activity_at timestamptz`, `lead_score numeric(5,2)`, `owner_id uuid`, `pipeline_id uuid >crm_pipelines`, `score_breakdown jsonb !`, `score_reason jsonb !`, `scored_at timestamptz`, `stage_id uuid >crm_stages`, `status text !`, `title text`, `amount numeric(14,2) !`.

### `crm_events`

Políticas: 2.

Colunas: `id uuid PK`, `workspace_id uuid ! >workspaces`, `event_type text !`, `entity_type text !`, `entity_id uuid`, `dedupe_key text`, `payload jsonb !`, `actor_id uuid`, `routed_agent_id uuid`, `routing_status text !`, `routing_error text`, `trace_id text`, `received_at timestamptz !`, `processed_at timestamptz`.

### `crm_icp_profiles`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `description text`, `hot_threshold numeric !`, `is_default boolean !`, `max_company_size integer`, `min_company_size integer`, `name text`, `qualified_threshold numeric !`, `target_industries text[] !`, `target_job_titles text[] !`, `weight_company_size numeric !`, `weight_engagement numeric !`, `weight_industry numeric !`, `weight_job_title numeric !`, `deleted_at timestamptz`.

### `crm_pipelines`

Catálogo: Pipelines de vendas do CRM; estágios e ordem são determinados pelos campos/relacionamentos disponíveis.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `external_ref text`, `is_default boolean !`, `name text`, `deleted_at timestamptz`.

### `crm_stages`

Catálogo: Estágios de pipeline do CRM; posição e vínculo a pipeline são os declarados pelo schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `external_ref text`, `is_lost boolean !`, `is_won boolean !`, `name text`, `pipeline_id uuid >crm_pipelines`, `position integer !`, `win_probability numeric(5,2) !`, `deleted_at timestamptz`.

### `cron_schedule_executions`

Catálogo: Histórico de execuções de agendamentos da aplicação; status, duração e resultado são os campos persistidos.

Políticas: 1.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `schedule_id uuid`, `status text`, `started_at timestamptz`, `finished_at timestamptz`, `duration_ms integer`, `result jsonb`, `error text`, `triggered_by uuid`, `completed_at timestamptz`, `attempt integer`.

### `cron_schedules`

Catálogo: Agendamentos de tarefas da aplicação; expressão, payload e próximo/último disparo são os campos declarados.

Políticas: 1.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `name text`, `description text`, `cron_expression text`, `task_name text`, `task_payload jsonb`, `is_active boolean`, `next_run_at timestamptz`, `last_run_at timestamptz`, `last_status text`, `run_count integer`, `failure_count integer`, `created_by uuid`, `metadata jsonb`, `max_runs integer`, `status text`, `target_config jsonb`, `target_id text`, `target_type text`, `interval_seconds integer`, `frequency text !`, `max_retries integer`, `retry_on_failure boolean`, `timezone text`.

### `data_breach_log`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `affected_data_categories text[]`, `affected_tables text[]`, `affected_users_count integer`, `anpd_incident_id text`, `breach_type text !`, `containment_at timestamptz`, `description text !`, `detection_at timestamptz !`, `detection_method text`, `metadata jsonb`, `mitigation_steps jsonb`, `notification_to_authority_at timestamptz`, `notification_to_users_at timestamptz`, `reported_by uuid >auth.users`, `resolved_at timestamptz`, `severity text !`, `status text`.

### `data_deletion_requests`

Catálogo: Solicitações de exclusão de dados e acompanhamento de estado; detalhes dependem do schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `metadata jsonb`, `reason text`, `requested_at timestamptz`, `status text !`, `completed_at timestamptz`, `error text`, `items_deleted integer`, `scope text !`.

### `data_processing_register`

Catálogo: Registro de atividades de tratamento de dados; finalidade, base e escopo são os definidos pelas colunas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `created_by uuid >auth.users`, `data_category text !`, `data_sources text[]`, `data_type text !`, `description text`, `has_international_transfer boolean`, `last_reviewed_at timestamptz`, `legal_basis text !`, `next_review_due timestamptz`, `processing_purpose text !`, `recipients text[]`, `retention_period text`, `risk_level text`, `security_measures text[]`, `transfer_countries text[]`.

### `data_retention_policies`

Catálogo: Políticas de retenção armazenadas; duração, alvo e execução são os campos definidos no banco.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `anonymization_method text`, `auto_anonymize boolean`, `created_by uuid >auth.users`, `data_type text !`, `escalation_before_delete boolean`, `is_active boolean`, `retention_days integer !`.

### `data_subject_requests`

Catálogo: Solicitações de titulares de dados; FK, status e timestamps definem o ciclo registrado.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid >auth.users`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `deadline_at timestamptz !`, `denied_reason text`, `description text`, `ip_address text`, `metadata jsonb`, `request_type text !`, `responded_at timestamptz`, `response_data jsonb`, `status text !`.

### `datahub_sync_state`

Catálogo: Estado da sincronizacao de cada tabela de origem lida pelo DataHub (aba Sync).

Políticas: 1.

Colunas: `id uuid PK`, `source_db text !`, `source_table text !`, `records_total integer !`, `records_synced integer !`, `last_sync_at timestamptz`, `next_sync_at timestamptz`, `status text !`, `enabled boolean !`, `error text`, `created_at timestamptz !`, `updated_at timestamptz !`.

### `dead_letter_queue`

Catálogo: Mensagens/trabalhos que não foram processados com sucesso; motivo, tentativas e payload são definidos pelo schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `attempts integer`, `error text !`, `operation text !`, `payload jsonb`, `resolved_at timestamptz`, `retry_policy jsonb`, `source text !`, `status text`.

### `deploy_connections`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `config jsonb`, `error_message text`, `last_message_at timestamptz`, `message_count integer`, `status text`, `channel text`, `webhook_url text`.

### `document_ingestion_events`

Catálogo: Eventos de progresso/estado ligados a uma ingestão por FK; message, status, progress e metadata registram os detalhes declarados do evento.

Políticas: 1.

Colunas: `id uuid PK`, `ingestion_id uuid ! >document_ingestions`, `user_id uuid !`, `status text !`, `progress_pct integer !`, `message text`, `metadata jsonb !`, `created_at timestamptz !`.

### `document_ingestions`

Catálogo: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `document_id uuid >documents`, `collection_id uuid >collections`, `filename text !`, `mime text !`, `size_bytes bigint !`, `pages integer`, `extraction_method text`, `status text !`, `progress_pct integer !`, `storage_path text`, `error_message text`, `content_hash text`, `deduped_from uuid >documents`, `cancel_requested boolean !`.

### `documents`

Catálogo: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `collection_id uuid >collections`, `title text`, `source_type text`, `source_url text`, `mime_type text`, `size_bytes bigint`, `status text`, `metadata jsonb`, `parsed_text text`, `content_hash text`, `chunk_size integer`, `chunk_overlap integer`, `chunk_strategy text`, `chunk_version integer`.

### `dr_drills`

Catálogo: Exercícios de recuperação de desastre; cenário, data e resultado dependem dos campos definidos.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `actual_rto_seconds integer`, `created_by uuid`, `description text`, `ended_at timestamptz`, `error_message text`, `executor_id uuid`, `name text`, `rpo_target_seconds integer !`, `rto_target_seconds integer !`, `scheduled_at timestamptz !`, `scope text`, `started_at timestamptz`, `status text !`, `success boolean`, `target_tables text[] !`, `actual_rpo_seconds integer`.

### `dr_restore_logs`

Catálogo: Histórico de operações de restauração; estado, duração e resultado seguem o schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `duration_ms integer`, `ended_at timestamptz`, `error_message text`, `metadata jsonb !`, `started_at timestamptz !`, `status text`, `step text`, `drill_id uuid >dr_drills`.

### `dr_snapshots`

Catálogo: Metadados de snapshots para recuperação; conteúdo efetivo e retenção dependem do armazenamento e da aplicação.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `checksum text !`, `drill_id uuid >dr_drills`, `row_count bigint !`, `size_bytes bigint !`, `snapshot_data jsonb !`, `table_name text`, `captured_at timestamptz !`.

### `edge_invocations`

Catálogo: Uma linha por invocacao de edge function (telemetria de SLO). Retencao 90 dias.

Políticas: 1.

Colunas: `id bigint PK`, `function_name text !`, `ok boolean !`, `status_code integer`, `latency_ms integer`, `workspace_id uuid`, `user_id uuid`, `agent_id uuid`, `trace_id text`, `error_message text`, `created_at timestamptz !`.

### `entity_resolution_logs`

Catálogo: Registros de eventos/observabilidade de entity resolution logs; o significado detalhado de cada evento depende dos campos, constraints e produtor da aplicação.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `merged_entity_id uuid`, `primary_entity_id uuid >knowledge_entities`, `resolution_method text`, `confidence double precision`.

### `environments`

Catálogo: Ambientes de execução/configuração; nome, tipo e estado são os campos armazenados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `name text !`, `config jsonb`.

### `eval_runs`

Catálogo: Execuções/trabalhos de eval runs; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `metric_type text`, `sample_count integer !`, `scores jsonb !`, `created_by uuid`.

### `evaluation_datasets`

Catálogo: Conjuntos de dados usados em avaliação; pertencimento a agente/workspace deve ser confirmado pelas FKs declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `description text`, `name text`, `case_count integer`.

### `evaluation_runs`

Catálogo: Execuções de avaliação de agentes; FKs declaram agente/workspace e os campos results, pass_rate e status guardam o resultado registrado.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid >agents`, `workspace_id uuid >workspaces`, `name text !`, `status text`, `test_cases integer`, `pass_rate numeric`, `results jsonb`, `created_at timestamptz`, `completed_at timestamptz`, `user_id uuid`, `updated_at timestamptz`, `version integer`.

### `evento_destino`

Catálogo: Quem recebe evento do Fator X: nome -> URL https e nome da env do segredo HMAC. Vazia ate o dono cadastrar.

Políticas: 0.

Colunas: `destino text PK`, `url text !`, `segredo_env text !`, `ativo boolean !`, `criado_em timestamptz !`, `atualizado_em timestamptz !`.

### `evento_entrega`

Catálogo: Uma linha por (evento, destino). `em_voo_ate` e o travao do despachante: venceu, volta para a fila.

Políticas: 0.

Colunas: `evento_id uuid PK >evento_outbox`, `destino text PK >evento_destino`, `status text !`, `tentativas integer !`, `max_tentativas integer !`, `proxima_em timestamptz !`, `em_voo_ate timestamptz`, `ultimo_erro text`, `criado_em timestamptz !`, `atualizado_em timestamptz !`.

### `evento_inbox`

Catálogo: Caixa de entrada da malha de eventos (kit promo-tarefas). Só service_role grava, via public.eventos_receber. As ações por tipo (cota de IA) entram na migration da carteira de créditos.

Políticas: 0.

Colunas: `evento_id uuid PK`, `tipo text !`, `origem text`, `ocorrido_em timestamptz`, `ids jsonb !`, `dados jsonb !`, `recebido_em timestamptz !`, `processado_em timestamptz`.

### `evento_outbox`

Catálogo: Envelope publicado pelo Fator X (append-only). Uma linha por fato; as entregas ficam em evento_entrega.

Políticas: 0.

Colunas: `evento_id uuid PK`, `tipo text !`, `versao integer !`, `origem text`, `ocorrido_em timestamptz !`, `ids jsonb !`, `dados jsonb !`, `publicado_em timestamptz !`.

### `execution_history`

Catálogo: Histórico/versionamento de execution history; ordenação, retenção e vínculo são os declarados por colunas e FKs.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `completed_at timestamptz`, `cost_brl numeric(10,4)`, `created_by uuid >auth.users`, `duration_ms integer`, `error text`, `error_stack text`, `execution_type text !`, `input_data jsonb`, `output_data jsonb`, `parent_execution_id uuid`, `retry_of uuid`, `source_id text !`, `source_name text !`, `started_at timestamptz`, `status text`, `steps jsonb`, `tags text[]`, `tokens_used integer`, `trigger text !`.

### `finetune_jobs`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `base_model text !`, `completed_at timestamptz`, `config jsonb`, `dataset_format text`, `dataset_size integer`, `error text`, `hf_model_url text`, `hf_repo_id text !`, `metrics jsonb`, `result_model_id text`, `started_at timestamptz`, `status text`, `task text !`.

### `forensic_snapshots`

Políticas: 1.

Colunas: `id uuid PK`, `workspace_id uuid >workspaces`, `execution_id text !`, `agent_id uuid`, `step_index integer !`, `decision_type text !`, `state_before jsonb`, `state_after jsonb`, `decision_rationale text`, `input_hash text`, `output_hash text`, `chain_hash text`, `previous_hash text`, `metadata jsonb !`, `created_at timestamptz !`.

### `forum_posts`

Políticas: 5.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `author_name text !`, `body text`, `is_answer boolean !`, `is_published boolean !`, `parent_post_id uuid >forum_posts`, `thread_id uuid >forum_threads`, `upvotes integer !`, `author_id uuid`.

### `forum_threads`

Políticas: 5.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `author_name text !`, `body text`, `category text`, `help_center_id uuid >help_centers`, `is_locked boolean !`, `is_pinned boolean !`, `is_published boolean !`, `is_resolved boolean !`, `last_activity_at timestamptz !`, `reply_count integer !`, `title text`, `upvotes integer !`, `view_count integer !`, `author_id uuid`.

### `freeze_windows`

Catálogo: Janelas de congelamento de mudanças; intervalo temporal, razão e estado são os atributos armazenados.

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid !`, `title text !`, `reason text`, `starts_at timestamptz !`, `ends_at timestamptz !`, `severity text`, `status text`, `created_by uuid`, `metadata jsonb`, `created_at timestamptz`, `updated_at timestamptz`, `name text`, `allow_emergency boolean !`.

### `game_day_events`

Catálogo: Eventos de execução de game day; tipo, ator e horário são armazenados conforme as colunas e FKs.

Políticas: 2.

Colunas: `id uuid PK`, `game_day_id uuid ! >game_days`, `event_type text !`, `actor_id uuid !`, `occurred_at timestamptz !`, `description text !`, `metadata jsonb !`.

### `game_day_scorecards`

Catálogo: Avaliações/scorecards de game day; score é restringido ao intervalo definido pela constraint.

Políticas: 2.

Colunas: `id uuid PK`, `game_day_id uuid ! >game_days`, `mttr_seconds integer`, `mttd_seconds integer`, `runbook_followed boolean !`, `gaps_found text[] !`, `score integer`, `retrospective_notes text`, `user_id uuid`, `created_at timestamptz !`, `created_by uuid !`.

### `game_days`

Catálogo: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados.

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid !`, `title text !`, `description text`, `scenario text !`, `status text !`, `scheduled_at timestamptz !`, `started_at timestamptz`, `ended_at timestamptz`, `facilitator_id uuid !`, `participants uuid[] !`, `runbook_section text`, `chaos_experiment_id uuid`, `user_id uuid`, `created_at timestamptz !`, `updated_at timestamptz !`.

### `geo_allowed_countries`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `country_name text`, `created_by uuid`, `country_code text`.

### `graph_executions`

Catálogo: Execuções/trabalhos de graph executions; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `ended_at timestamptz`, `error_message text`, `final_output text`, `graph_id uuid >agent_graphs`, `input text`, `started_at timestamptz !`, `status text !`, `total_cost_cents integer !`, `trace jsonb !`, `current_node_id text`.

### `guardrail_policies`

Catálogo: Configuração/política de guardrail policies; a regra efetiva é a expressa pelas colunas, constraints e RLS, não pelo nome isolado.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `is_enabled boolean`, `name text`, `type text !`, `config jsonb`.

### `help_centers`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `description text`, `is_published boolean !`, `knowledge_base_id uuid >knowledge_bases`, `logo_url text`, `primary_color text`, `seo_meta jsonb`, `slug text`, `title text !`, `custom_domain text`.

### `hf_config`

Catálogo: Configuração/política de hf config; a regra efetiva é a expressa pelas colunas, constraints e RLS, não pelo nome isolado.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `enable_auto_classify boolean`, `enable_hf_embeddings boolean`, `enable_hf_reranker boolean`, `enable_ml_injection boolean`, `preferred_classify_model text`, `preferred_embedding_model text`, `preferred_injection_model text`, `preferred_reranker_model text`, `tei_embeddings_endpoint text`, `tei_rerank_endpoint text`.

### `ia_credito_colaborador`

Catálogo: Vinculo colaborador (dono: Departamento Pessoal) -> usuario. Casado pelo e-mail corporativo do evento colaborador.*.

Políticas: 2.

Colunas: `dp_colaborador_id text PK`, `user_id uuid >auth.users`, `email_corporativo text !`, `cargo text`, `ativo boolean !`, `origem_evento_id text`, `identificado_por text !`, `criado_em timestamptz !`, `atualizado_em timestamptz !`.

### `ia_credito_evento_processado`

Políticas: 1.

Colunas: `evento_id text PK`, `tipo text !`, `efeito jsonb !`, `processado_em timestamptz !`.

### `ia_credito_lancamento`

Catálogo: Extrato da carteira em tokens, com cadeia de hash. So acrescimo: sem UPDATE/DELETE.

Políticas: 2.

Colunas: `seq bigint !`, `id uuid PK`, `dp_colaborador_id text ! >ia_credito_colaborador`, `tipo text !`, `tokens bigint !`, `sistema_origem text`, `funcao text`, `agente_id uuid`, `referencia text`, `modelo text`, `custo_usd numeric(14,6)`, `competencia date`, `hash_anterior text`, `hash text`, `criado_em timestamptz !`.

### `ia_credito_pedido_extra`

Políticas: 2.

Colunas: `id uuid PK`, `dp_colaborador_id text ! >ia_credito_colaborador`, `tokens_solicitados bigint !`, `motivo text !`, `situacao text !`, `decidido_por uuid >auth.users`, `decidido_em timestamptz`, `decisao_motivo text`, `lancamento_id uuid >ia_credito_lancamento`, `criado_em timestamptz !`.

### `ia_credito_regra`

Catálogo: Versao vigente da carteira (append-only). carteira_ativa nasce false: ligar so depois de definir cotas.

Políticas: 1.

Colunas: `id uuid PK`, `carteira_ativa boolean !`, `cota_mensal_padrao_tokens bigint !`, `cota_por_cargo jsonb !`, `excecoes jsonb !`, `venda_x_reais numeric(14,2) !`, `venda_closer_tokens bigint !`, `venda_sdr_tokens bigint !`, `provedor text`, `modelo text`, `teto_acumulo_tokens bigint`, `criado_por uuid >auth.users`, `criado_em timestamptz !`, `motivo text !`.

### `idempotency_keys`

Catálogo: Chaves de idempotência para deduplicação de operações; escopo, expiração e resposta dependem das colunas declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `key text !`, `response_body jsonb`, `status_code integer`, `expires_at timestamptz`.

### `incident_playbooks`

Catálogo: Playbooks de resposta a incidentes; etapas, severidade e versão são definidos pelas colunas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `cooldown_minutes integer !`, `created_by uuid`, `description text`, `enabled boolean !`, `last_triggered_at timestamptz`, `name text`, `run_count integer !`, `trigger_config jsonb !`, `trigger_type text`, `actions jsonb !`.

### `incident_runs`

Catálogo: Execuções de resposta a incidentes; timestamps, estado e responsáveis são os armazenados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `ended_at timestamptz`, `notes text`, `playbook_id uuid >incident_playbooks`, `started_at timestamptz !`, `status text !`, `trigger_event jsonb`, `triggered_by text`, `triggered_by_user uuid`, `action_results jsonb !`.

### `installed_templates`

Catálogo: Registros de templates instalados; a associação exata com template/agent depende das FKs presentes no catálogo.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `config_overrides jsonb`, `installed_at timestamptz`, `installed_by uuid >auth.users`, `status text`, `template_id uuid ! >automation_templates`, `workflow_id uuid`.

### `ip_rate_limits`

Catálogo: Estado de limitação de requisições por endereço/ação; política concreta decorre das colunas e índices.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `ip_address text`, `action text`, `attempt_count integer !`, `last_attempt_at timestamptz`, `is_blocked boolean !`, `blocked_until timestamptz`, `first_attempt_at timestamptz !`.

### `ip_whitelist`

Catálogo: Entradas de allowlist de endereços IP; escopo e validade dependem das colunas declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `ip_address text`, `is_active boolean !`, `label text`, `created_by uuid`.

### `ir_playbook_steps`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `expected_duration_minutes integer`, `instructions text`, `playbook_id uuid >ir_playbooks`, `responsible_role text`, `step_order integer !`, `title text`, `automation_hint text`, `phase ir_phase`.

### `ir_playbooks`

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid !`, `title text !`, `description text`, `incident_type text`, `severity text`, `status text`, `steps jsonb`, `roles jsonb`, `version integer`, `last_review_at timestamptz`, `next_review_at timestamptz`, `owner_id uuid`, `metadata jsonb`, `created_at timestamptz`, `updated_at timestamptz`, `last_reviewed_at timestamptz`, `name text`, `next_review_due timestamptz`, `created_by uuid`, `severity_default ir_severity !`.

### `ir_tabletop_exercises`

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid !`, `playbook_id uuid`, `title text !`, `description text`, `scheduled_for timestamptz`, `conducted_at timestamptz`, `status text`, `participants jsonb`, `findings text`, `lessons_learned text`, `mttr_minutes integer`, `gaps_identified integer`, `metadata jsonb`, `created_at timestamptz`, `updated_at timestamptz`, `created_by uuid`, `executed_at timestamptz`, `facilitator_id uuid`, `gaps text[] !`, `mttr_actual_minutes integer`, `notes text`, `scenario text`, `action_items text`, `outcome ir_tabletop_outcome !`.

### `kb_article_versions`

Catálogo: Histórico/versionamento de artigos de conhecimento; a relação com o artigo depende das FKs presentes no catálogo.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `author_id uuid`, `change_summary text`, `content_html text`, `content_json jsonb`, `title text`, `article_id uuid >kb_articles`.

### `kb_articles`

Catálogo: Artigos de base de conhecimento; conteúdo, estado, versão e escopo seguem as colunas e constraints declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `content_html text`, `content_json jsonb !`, `current_version integer !`, `excerpt text`, `help_center_id uuid >help_centers`, `helpful_count integer !`, `knowledge_base_id uuid >knowledge_bases`, `language text !`, `not_helpful_count integer !`, `slug text`, `status text !`, `tags text[]`, `title text`, `view_count integer !`, `author_id uuid`.

### `kb_query_gaps`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `best_match_score numeric`, `knowledge_base_id uuid >knowledge_bases`, `last_seen_at timestamptz !`, `occurrences integer !`, `query text`, `query_normalized text`, `resolved_article_id uuid >kb_articles`, `status text !`, `suggested_outline jsonb`, `suggested_topic text`, `best_match_chunk_id uuid`.

### `kb_translations`

Catálogo: Traduções/localizações de conteúdo de conhecimento; idioma e vínculo de origem são definidos pelos campos/constraints declarados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `reviewed boolean !`, `source_hash text`, `source_language text`, `target_language text`, `translated_content_json jsonb`, `translated_title text`, `translation_method text !`, `article_id uuid >kb_articles`.

### `knowledge_bases`

Catálogo: Metadados de bases de conhecimento por workspace, incluindo configuração do provedor/modelo de embeddings e contagens armazenadas.

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid >workspaces`, `name text !`, `description text`, `vector_db text`, `embedding_model text`, `document_count integer`, `chunk_count integer`, `status text`, `created_at timestamptz`, `updated_at timestamptz`, `agent_id uuid`, `user_id uuid`, `version integer`, `created_by uuid`, `chunking_strategy text`, `chunk_size integer`, `chunk_overlap integer`, `metadata jsonb`.

### `knowledge_entities`

Catálogo: Entidades extraídas/registradas no domínio de conhecimento; relações com outras entidades só são confirmadas quando há FK explícita.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `importance_score double precision`, `last_seen_at timestamptz`, `metadata jsonb`, `name text`, `properties jsonb`, `entity_type text`.

### `knowledge_links`

Catálogo: Ligações entre elementos de conhecimento; os campos e FKs determinam quais entidades são relacionadas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `created_by uuid`, `link_kind text !`, `source_id uuid`, `source_type text`, `target_id uuid`, `target_label text`, `target_type text`, `context text`.

### `knowledge_relations`

Catálogo: Relações semânticas registradas entre entidades de conhecimento; a estrutura/participantes exatos dependem das colunas e constraints.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `relation_type text`, `source_id uuid >knowledge_entities`, `strength double precision`, `target_id uuid >knowledge_entities`, `properties jsonb`, `metadata jsonb`.

### `lgpd_settings`

Catálogo: Configuração/política de lgpd settings; a regra efetiva é a expressa pelas colunas, constraints e RLS, não pelo nome isolado.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `allow_third_party_sharing boolean`, `anonymize_after_days integer`, `auto_delete_inactive_days integer`, `breach_notification_days integer`, `consent_version text`, `default_retention_days integer`, `dpo_email text`, `dpo_name text`, `dpo_phone text`, `has_risk_assessment boolean`, `last_risk_assessment timestamptz`, `lgpd_accepted_at timestamptz`, `lgpd_accepted_by uuid >auth.users`, `notify_anpd_on_breach boolean`, `privacy_policy_url text`, `require_dpa boolean`, `require_explicit_consent boolean`, `terms_url text`.

### `managed_secrets`

Catálogo: Metadados de segredos gerenciados por workspace/owner; o schema não prova, por si só, que valores estejam criptografados.

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid !`, `name text`, `category text`, `secret_type text`, `status text`, `rotation_interval_days integer`, `last_rotated_at timestamptz`, `next_rotation_due timestamptz`, `owner_id uuid`, `description text`, `metadata jsonb`, `created_at timestamptz`, `updated_at timestamptz`, `environment text !`, `notes text`, `provider text`, `created_by uuid`.

### `mcp_servers`

Catálogo: Configuração de servidores MCP; transporte, endpoint/comando e ambiente são os campos persistidos.

Políticas: 1.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `name text !`, `display_name text`, `description text`, `transport text`, `endpoint text`, `command text`, `args jsonb`, `env jsonb`, `status text`, `is_active boolean`, `created_by uuid`, `last_connected_at timestamptz`, `last_error text`, `config jsonb`, `metadata jsonb`, `last_connected timestamptz`, `owner_id uuid`, `resources jsonb !`, `tools jsonb !`, `tools_discovered jsonb`, `url text`, `error text`, `auth_config jsonb`, `auth_type text`, `resources_discovered jsonb`.

### `mcp_tools`

Catálogo: Ferramentas expostas por servidores MCP; a FK declara servidor e workspace, enquanto input_schema descreve o contrato armazenado.

Políticas: 1.

Colunas: `id uuid PK`, `server_id uuid >mcp_servers`, `name text !`, `description text`, `input_schema jsonb`, `is_active boolean`, `workspace_id uuid >workspaces`, `created_at timestamptz`, `updated_at timestamptz`.

### `model_pricing`

Catálogo: Preços/unidades de custo associados a modelos; moeda, faixas e valores são definidos pelos tipos e constraints existentes.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `model_pattern text`, `output_cost_per_1k numeric !`, `input_cost_per_1k numeric !`, `effective_from timestamptz !`, `effective_to timestamptz`.

### `notebook_canvases`

Catálogo: Canvas/documentos de trabalho; conteúdo estruturado depende das colunas e JSON persistidos.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `description text`, `edges jsonb !`, `is_archived boolean !`, `name text !`, `nodes jsonb !`, `notebook_id uuid >collections`, `viewport jsonb !`, `created_by uuid`.

### `notebook_note_templates`

Catálogo: Modelos reutilizáveis de notas/cadernos; conteúdo e escopo são os campos armazenados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `collection_id uuid >collections`, `created_by uuid`, `description text`, `is_builtin boolean !`, `name text`, `scope text !`, `tags text[] !`, `title_pattern text !`, `body_md text !`.

### `notebook_note_versions`

Catálogo: Histórico de versões de notas de caderno; a associação exata depende das FKs declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `created_by uuid`, `note_id uuid >notebook_notes`, `reason text`, `tags text[] !`, `title text`, `version_number integer`, `body_md text`.

### `notebook_notes`

Catálogo: Notas/conteúdo de caderno associadas a usuário/workspace; versão e permissões seguem as constraints/RLS.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `collection_id uuid >collections`, `created_by uuid`, `is_archived boolean !`, `is_daily boolean`, `note_date date`, `tags text[] !`, `title text`, `body_md text !`.

### `notebook_podcasts`

Catálogo: Metadados de podcasts gerados a partir de conteúdo; estado e referências seguem o schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `audio_url text`, `cancel_requested boolean !`, `content_hash text`, `created_by uuid`, `duration_seconds integer`, `error text`, `notebook_id uuid >collections`, `script_md text`, `status text !`, `title text !`, `voice text !`, `audio_path text`.

### `notification_templates`

Catálogo: Modelos de conteúdo de notificação e variáveis; canal/categoria/status são campos, não enums, salvo constraint explícita.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `name text !`, `channel text`, `body_template text`, `body_html_template text`, `category text`, `is_active boolean`, `subject_template text`, `variables text[]`.

### `notifications`

Catálogo: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `recipient_id uuid`, `body text !`, `channel text !`, `error text`, `failed_at timestamptz`, `metadata jsonb`, `priority text`, `recipient_address text`, `sent_at timestamptz`, `source_type text`, `status text`, `subject text`, `template_id uuid >notification_templates`, `template_vars jsonb`, `read_at timestamptz`, `body_html text`, `delivered_at timestamptz`, `max_retries integer`, `retry_count integer`, `scheduled_at timestamptz`, `source_id text`.

### `oncall_schedule`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `ends_at timestamptz`, `escalation_order integer !`, `notes text`, `starts_at timestamptz`, `user_name text`, `created_by uuid`, `user_email text`.

### `oncall_schedule_emails`

Políticas: 6.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `user_email text`, `schedule_id uuid >oncall_schedule`.

### `openclaw_agent_templates`

Catálogo: Modelos reutilizáveis de openclaw agent templates; conteúdo e escopo são os definidos pelas colunas e relações do schema.

Políticas: 7.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `category text`, `cron_schedule text`, `description_pt text`, `difficulty smallint`, `is_available boolean !`, `name_pt text`, `origin text !`, `required_channels jsonb !`, `skills jsonb !`, `slug text`, `soul_md text`, `source_url text`, `agents_md text`.

### `openclaw_deployments`

Catálogo: Registros de deployments OpenClaw; destino, estado e versão são os atributos persistidos.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `deployed_by uuid`, `error text`, `manifest jsonb !`, `openclaw_agent_id text`, `status text !`, `deployed_at timestamptz`.

### `openclaw_events`

Políticas: 1.

Colunas: `id uuid PK`, `workspace_id uuid`, `kind text !`, `level text !`, `source text !`, `payload jsonb !`, `created_at timestamptz !`.

### `openclaw_whatsapp_instances`

Catálogo: Instâncias OpenClaw/WhatsApp; conexão, estado e configuração dependem das colunas definidas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `error text`, `instance_name text`, `last_seen_at timestamptz`, `phone_number text`, `qr_code text`, `status text !`, `auto_reply boolean`.

### `openclaw_whatsapp_messages`

Catálogo: Mensagens associadas a instâncias OpenClaw/WhatsApp; conteúdo e delivery state seguem o schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `direction text`, `external_message_id text`, `handled_by uuid`, `instance_id uuid >openclaw_whatsapp_instances`, `media_url text`, `metadata jsonb !`, `remote_phone text`, `status text !`, `body text`.

### `oracle_history`

Catálogo: Histórico de consultas e resultados do Oracle por usuário; modo, preset e resultados são os campos registrados.

Políticas: 4.

Colunas: `id uuid PK`, `user_id uuid !`, `query text !`, `mode text !`, `preset_id text !`, `preset_name text`, `chairman_model text`, `enable_thinking boolean`, `results jsonb !`, `confidence_score numeric`, `consensus_degree numeric`, `total_cost_usd numeric`, `total_latency_ms integer`, `total_tokens integer`, `models_used integer`, `created_at timestamptz !`, `agent_id uuid`, `workspace_id uuid`, `updated_at timestamptz`, `version integer`.

### `pentest_engagements`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `created_by uuid`, `engagement_type text`, `executive_summary text`, `lead_contact text`, `name text`, `notes text`, `report_url text`, `scope jsonb !`, `started_at timestamptz`, `status text !`, `total_findings integer !`, `vendor text`, `completed_at timestamptz`.

### `pentest_findings`

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid !`, `engagement_id uuid`, `title text !`, `description text`, `severity text`, `status text`, `category text`, `cwe text`, `cvss_score numeric`, `affected_asset text`, `remediation text`, `discovered_at timestamptz`, `resolved_at timestamptz`, `assignee_id uuid`, `reporter_id uuid`, `metadata jsonb`, `created_at timestamptz`, `updated_at timestamptz`, `assigned_to uuid`, `created_by uuid`, `due_date timestamptz`, `fixed_at timestamptz`, `impact text`, `recommendation text`, `reproduction_steps text`, `verification_notes text`, `affected_assets text[] !`.

### `permissions`

Catálogo: Catálogo de permissões ou capacidades; campos de chave, módulo e categoria descrevem sua organização, sem inferir autorização efetiva fora das políticas RLS.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `key text`, `name text`, `description text`, `module text`, `category text`, `is_system boolean`.

### `personal_data_inventory`

Catálogo: Inventário de dados pessoais; categorias, sujeitos e finalidades são limitados aos campos declarados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `anonymization_method text`, `column_name text !`, `created_by uuid >auth.users`, `data_category text !`, `encryption_at_rest boolean`, `encryption_in_transit boolean`, `is_pii boolean`, `is_sensitive boolean`, `legal_basis text`, `notes text`, `purpose text`, `retention_days integer`, `sensitivity_level text`, `table_name text !`.

### `pg_net_smoke_runs`

Políticas: 1.

Colunas: `id uuid PK`, `run_at timestamptz !`, `request_id bigint`, `target_url text !`, `status_code integer`, `error_msg text`, `latency_ms integer`, `succeeded boolean !`.

### `platform_admins`

Catálogo: Quem administra o catalogo global (todos os inquilinos). Escrita so por service_role; nenhuma policy: sem policy, authenticated nao ve nada.

Políticas: 0.

Colunas: `user_id uuid PK >auth.users`, `granted_by uuid >auth.users`, `created_at timestamptz !`.

### `postmortem_action_items`

Catálogo: Itens de ação derivados de postmortems; responsável, prazo e estado são os campos disponíveis.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `description text`, `due_date date`, `owner_id uuid`, `owner_name text`, `postmortem_id uuid >postmortems`, `priority text !`, `status text !`, `completed_at timestamptz`.

### `postmortems`

Catálogo: Relatórios post-incident; causas, impacto e conclusões estão limitados às colunas declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `contributing_factors text[] !`, `incident_source text !`, `lessons_learned text`, `published_at timestamptz`, `reviewer_id uuid`, `root_cause text`, `severity text !`, `source_id uuid`, `status text !`, `summary text`, `timeline jsonb !`, `title text`, `what_went_well text[] !`, `what_went_wrong text[] !`, `author_id uuid`.

### `prompt_ab_tests`

Catálogo: Experimentos A/B de prompts; grupo/variante e resultados dependem dos campos e relações declarados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `completed_at timestamptz`, `metrics jsonb`, `name text !`, `started_at timestamptz`, `status text`, `traffic_split numeric`, `variant_a_prompt_id uuid >prompt_versions`, `variant_b_prompt_id uuid >prompt_versions`, `winner text`.

### `prompt_experiment_runs`

Catálogo: Execuções de experimentos de prompts; status, métricas e resultado são os dados armazenados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `experiment_id uuid >prompt_experiments`, `latency_ms integer !`, `prompt_version_id uuid`, `quality_score numeric(4,3)`, `session_key text`, `success boolean !`, `tokens_input integer !`, `tokens_output integer !`, `trace_id uuid`, `variant text`, `cost_cents numeric(10,4) !`, `origin text !`.

### `prompt_experiments`

Catálogo: Definições de experimentos de prompts; variantes e configuração seguem os campos do schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `description text`, `ended_at timestamptz`, `guardrails jsonb !`, `name text`, `started_at timestamptz`, `status text !`, `success_metric text !`, `traffic_split integer !`, `variant_a_label text !`, `variant_a_version_id uuid`, `variant_b_label text !`, `variant_b_version_id uuid`, `winner text`, `created_by uuid`.

### `prompt_versions`

Catálogo: Versões de prompts; conteúdo e ciclo de publicação são descritos pelas colunas persistidas.

Políticas: 7.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `content text`, `is_active boolean`, `change_summary text`.

### `queue_items`

Catálogo: Itens de fila de trabalho; status, payload e tentativas são os dados persistidos.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `completed_at timestamptz`, `error text`, `locked_by text`, `locked_until timestamptz`, `max_retries integer`, `payload jsonb !`, `priority integer`, `queue_id uuid >task_queues`, `result jsonb`, `started_at timestamptz`, `status text`, `timeout_ms integer`, `attempt integer`, `scheduled_at timestamptz`, `tags text[]`.

### `rate_limit_entries`

Catálogo: Contadores/janelas de rate limiting; identificador e timestamp são únicos conforme constraint declarada.

Políticas: 1.

Colunas: `id uuid PK`, `identifier text !`, `timestamp_ms bigint !`, `created_at timestamptz`.

### `rate_limit_hits`

Políticas: 0.

Colunas: `id bigint PK`, `identifier text !`, `bucket text !`, `created_at timestamptz !`.

### `rate_limit_logs`

Catálogo: Registros de eventos/observabilidade de rate limit logs; o significado detalhado de cada evento depende dos campos, constraints e produtor da aplicação.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `endpoint text !`, `identifier text !`, `ip_address text`, `limit_name text !`, `max_requests integer !`, `request_count integer`, `user_agent text`, `was_blocked boolean`, `window_ms integer !`.

### `replay_forks`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `cost_usd numeric(10,6)`, `deterministic_seed text`, `duration_ms integer`, `error_message text`, `fork_step_index integer !`, `name text !`, `new_execution_id text`, `override_input jsonb`, `parent_agent_id text`, `parent_chain_hash text`, `parent_execution_id text`, `result jsonb`, `state_snapshot jsonb`, `status text !`, `total_steps integer`, `completed_at timestamptz`.

### `restore_field_presets`

Políticas: 4.

Colunas: `id uuid PK`, `user_id uuid !`, `name text !`, `copy_prompt boolean !`, `copy_tools boolean !`, `copy_model boolean !`, `is_default boolean !`, `created_at timestamptz !`, `updated_at timestamptz !`.

### `retention_job_runs`

Catálogo: Execuções/trabalhos de retention job runs; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `duration_ms integer`, `error_message text`, `finished_at timestamptz`, `job_name text`, `partitions_dropped integer !`, `started_at timestamptz !`, `status text !`, `details jsonb !`.

### `risk_register`

Catálogo: Registro de riscos, avaliação e tratamento; likelihood/impact e scores não recebem escalas além das constraints existentes.

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid !`, `title text !`, `description text`, `category text`, `likelihood integer`, `impact integer`, `inherent_score integer`, `residual_score integer`, `treatment text`, `mitigation_plan text`, `status text`, `next_review_due timestamptz`, `owner_id uuid`, `metadata jsonb`, `created_at timestamptz`, `updated_at timestamptz`, `created_by uuid`, `identified_at timestamptz !`, `related_finding_id uuid >pentest_findings`, `closed_at timestamptz`.

### `risk_review_events`

Políticas: 2.

Colunas: `id uuid PK`, `risk_id uuid ! >risk_register`, `reviewed_by uuid !`, `reviewed_at timestamptz !`, `previous_residual_score integer`, `new_residual_score integer`, `notes text`.

### `role_permissions`

Catálogo: Tabela de associação entre papéis e permissões; colunas *_id sem FK declarada não comprovam, por si só, os relacionamentos pretendidos.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `role_id uuid`, `permission_id uuid`.

### `roles`

Catálogo: Catálogo de papéis disponíveis no produto; campos e índices únicos declaram identidade, nome/chave e apresentação do papel.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `name text`, `key text`, `description text`, `level integer`, `color text`, `icon text`, `is_system boolean`, `is_active boolean`.

### `sbom_components`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `ecosystem text !`, `license text`, `name text`, `purl text`, `snapshot_id uuid >sbom_snapshots`, `supplier text`, `direct boolean !`.

### `sbom_snapshots`

Catálogo: Histórico/versionamento de sbom snapshots; ordenação, retenção e vínculo são os declarados por colunas e FKs.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `generated_by uuid`, `name text`, `notes text`, `source text !`, `total_components integer !`, `format text !`.

### `secret_rotation_events`

Políticas: 2.

Colunas: `id uuid PK`, `secret_id uuid ! >managed_secrets`, `rotated_by uuid !`, `rotated_at timestamptz !`, `reason text !`, `previous_age_days integer`, `notes text`, `created_at timestamptz !`.

### `security_alerts`

Catálogo: Alertas de segurança e estado de resolução; origem, severidade e dados complementares seguem o schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `is_resolved boolean`, `message text`, `metadata jsonb`, `resolved_at timestamptz`, `resolved_by uuid`, `severity text`, `category text`.

### `security_config`

Catálogo: Configuração de segurança em pares chave/JSON; CHECK restringe config_value a objetos JSON.

Políticas: 0.

Colunas: `config_key text PK`, `config_value jsonb !`, `updated_at timestamptz !`.

### `security_events`

Catálogo: Eventos de segurança com severidade; o CHECK declara o conjunto de severidades aceitas.

Políticas: 2.

Colunas: `id uuid PK`, `event_type text !`, `severity text !`, `user_id uuid`, `workspace_id uuid`, `details jsonb !`, `created_at timestamptz !`, `ip_address text`, `user_agent text`.

### `semantic_dictionary`

Catálogo: Dicionário estrutural do catálogo PostgreSQL. Inclui schemas, tabelas e colunas que não podem receber COMMENT ON diretamente por restrições de ownership; as descrições são geradas a partir de metadados, não presumem regras de negócio.

Políticas: 1.

Colunas: `object_key text PK`, `object_kind text !`, `schema_name text !`, `relation_name text`, `attribute_name text`, `owner_name text`, `description text !`, `existing_comment text`, `catalog_metadata jsonb !`, `captured_at timestamptz !`.

### `session_traces`

Catálogo: Registros de eventos/observabilidade de session traces; o significado detalhado de cada evento depende dos campos, constraints e produtor da aplicação.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `input jsonb`, `latency_ms integer`, `metadata jsonb`, `output jsonb`, `session_id uuid >sessions`, `tokens_used integer`, `trace_type text !`, `cost_usd numeric`.

### `sessions`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `metadata jsonb`, `started_at timestamptz`, `status text`, `ended_at timestamptz`.

### `skill_harvest_candidates`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `category text !`, `content_hash text`, `department text`, `department_confidence numeric(4,3) !`, `department_source text !`, `description text !`, `last_commit_at timestamptz`, `mcp_server_url text`, `name text`, `promoted_skill_id uuid >skill_registry`, `quality_score numeric(5,2) !`, `raw_content text`, `rejection_reasons text[] !`, `reviewed_at timestamptz`, `reviewed_by uuid`, `run_id uuid >skill_harvest_runs`, `skill_config jsonb !`, `slug text`, `source_commit text`, `source_license text`, `source_path text`, `source_repo text`, `source_url text`, `stars integer !`, `status text !`, `tags text[] !`, `author text !`.

### `skill_harvest_checkpoints`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `inserted_total integer !`, `last_run_id uuid`, `repo_key text`, `repos text[] !`, `total_files integer !`, `file_offset integer !`.

### `skill_harvest_runs`

Catálogo: Execuções/trabalhos de skill harvest runs; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas.

Políticas: 1.

Colunas: `id uuid PK`, `status text !`, `repos_scanned integer`, `candidates_found integer`, `candidates_accepted integer`, `duration_ms integer`, `error text`, `created_at timestamptz`, `departments text[] !`, `queries text[] !`, `triggered_by uuid`, `updated_at timestamptz !`, `candidates_rejected integer !`.

### `skill_harvest_runs_old`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `status text`, `repos_scanned integer`, `candidates_found integer`, `candidates_accepted integer`, `duration_ms integer`.

### `skill_marketplace_meta`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `creator_id uuid`, `creator_payout_pct integer !`, `install_count integer !`, `price_cents integer !`, `pricing_model text !`, `review_count integer !`, `skill_id uuid`, `verified boolean !`, `avg_rating numeric(3,2) !`.

### `skill_purchases`

Catálogo: Registros de aquisição/compra de skills; valor, moeda, comprador e estado seguem os campos declarados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `buyer_id uuid`, `creator_id uuid`, `creator_payout_cents integer !`, `payment_provider text !`, `payment_ref text`, `platform_fee_cents integer !`, `skill_id uuid`, `status text !`, `amount_cents integer !`.

### `skill_reclassification_reviews`

Políticas: 4.

Colunas: `id uuid PK`, `skill_id uuid !`, `skill_slug text`, `skill_name text`, `department_from text`, `department_to text !`, `confidence numeric`, `margin numeric`, `confidence_threshold numeric`, `runner_up text`, `matched_terms text[]`, `source text`, `rationale text`, `status text`, `decision_reason text`, `requested_by uuid`, `reviewed_by uuid`, `reviewed_at timestamptz`, `created_at timestamptz`, `updated_at timestamptz`.

### `skill_reclassification_reviews_old`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `source text`, `rationale text`, `status text`, `decision_reason text`, `reviewed_by uuid`, `reviewed_at timestamptz`, `confidence numeric`, `margin numeric`, `matched_terms text[]`, `requested_by uuid`.

### `skill_registry`

Catálogo: Registro de skills publicadas ou catalogadas; metadados e estado são os campos armazenados.

Políticas: 4.

Colunas: `id uuid PK`, `name text !`, `slug text !`, `author text !`, `description text !`, `category text !`, `department text`, `department_confidence numeric`, `department_source text`, `is_public boolean`, `is_verified boolean`, `is_meta_collection boolean`, `install_count integer`, `rating numeric`, `quality_score numeric`, `source_repo text`, `source_url text`, `source_license text`, `source_commit text`, `mcp_server_url text`, `skill_config jsonb`, `tags text[]`, `version text`, `created_by uuid`, `curated_by uuid`, `curated_at timestamptz`, `description_source text`, `description_confidence numeric`, `description_generated_at timestamptz`, `description_model text`, `workspace_id uuid`, `created_at timestamptz`, `updated_at timestamptz`.

### `skill_registry_old`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `install_count integer`, `department_source text`, `success_rate numeric`, `total_runs integer`, `is_public boolean`, `confidence numeric`, `is_verified boolean !`, `is_meta_collection boolean !`, `name text !`, `slug text !`, `author text !`, `department text`, `department_confidence numeric`, `source_repo text`.

### `skill_reviews`

Catálogo: Revisões de skills; avaliador, decisão e justificativa dependem das colunas existentes.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `rating integer`, `reviewer_id uuid`, `skill_id uuid`, `comment text`.

### `slack_agent_notifications`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `channel_name text`, `enabled boolean !`, `notify_on text !`, `template text`, `channel_id text`.

### `slack_bot_bindings`

Catálogo: Vínculos entre bots Slack, workspaces e agentes; relações adicionais dependem das FKs declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `default_agent_id uuid`, `enabled boolean !`, `channel_overrides jsonb !`.

### `slack_channel_routes`

Catálogo: Rotas de mensagens Slack para agentes/workflows; canais e destinos são os campos persistidos.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `category_label text`, `channel_id text`, `channel_name text`, `created_by uuid`, `enabled boolean !`, `mention_users text[] !`, `min_severity text !`, `category text`.

### `slack_dispatch_dlq`

Catálogo: Fila de mensagens Slack com falha de despacho; payload, tentativas e erro são os campos definidos.

Políticas: 6.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `attempts integer !`, `error text`, `next_retry_at timestamptz !`, `payload jsonb`, `resolved_at timestamptz`, `alert_id uuid`.

### `slack_event_dedupe`

Políticas: 2.

Colunas: `event_id text PK`, `event_type text !`, `team_id text !`, `received_at timestamptz !`, `expires_at timestamptz !`.

### `slack_rag_sources`

Catálogo: Fontes de conhecimento indexadas a partir do Slack; origem, sincronização e estado seguem as colunas existentes.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `channel_name text`, `enabled boolean !`, `last_sync_error text`, `last_sync_status text`, `last_synced_at timestamptz`, `message_count integer !`, `oldest_ts text`, `channel_id text`.

### `slack_user_cache`

Catálogo: Cache de identidade/perfil de usuários Slack; chaves externas e expiração dependem do schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `display_name text`, `email text`, `expires_at timestamptz !`, `is_bot boolean !`, `real_name text`, `slack_user_id text`, `team_id text`, `cached_at timestamptz !`.

### `slack_workspace_config`

Catálogo: Configuração Slack por workspace; credenciais e parâmetros são os campos definidos, sem inferir proteção criptográfica.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `bot_user_id text`, `installed_at timestamptz !`, `installed_by uuid`, `is_active boolean !`, `last_verified_at timestamptz`, `metadata jsonb !`, `slack_team_id text`, `slack_team_name text`, `bot_display_name text`.

### `spans`

Catálogo: Spans de observabilidade, normalmente unidades de trabalho dentro de traces; relações são confirmadas apenas por FKs presentes.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `duration_ms integer`, `end_time timestamptz`, `events jsonb !`, `kind text`, `name text`, `parent_span_id text`, `span_id text`, `start_time timestamptz`, `status text`, `status_message text`, `trace_id text`, `attributes jsonb !`.

### `synthetic_checks`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `created_by uuid`, `enabled boolean !`, `expected_status_max_ms integer !`, `interval_minutes integer !`, `last_run_at timestamptz`, `name text`, `target text`, `consecutive_failures integer !`.

### `synthetic_results`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `error_message text`, `latency_ms integer`, `ran_at timestamptz !`, `status_code integer`, `success boolean`, `check_id uuid >synthetic_checks`.

### `task_queues`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `description text`, `failed_count integer`, `is_paused boolean`, `max_concurrency integer`, `name text`, `processed_count integer`, `strategy text`, `current_size integer`, `avg_processing_ms integer`, `dead_letter_queue_id uuid`, `default_max_retries integer`, `default_timeout_ms integer`, `max_size integer`, `rate_limit_per_second integer`.

### `template_skill_links`

Catálogo: Associações entre templates e skills; a semântica relacional é limitada pelas FKs efetivamente declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `deleted_at timestamptz`, `deleted_by uuid`, `department_match boolean !`, `is_strong_match boolean !`, `matched_keywords text[] !`, `origin text !`, `reason text !`, `score numeric(6,3) !`, `skill_id uuid >skill_registry`, `template_id text`, `updated_by uuid`, `created_by uuid`.

### `test_cases`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `expected_output text`, `input text`, `metadata jsonb`, `tags text[]`, `dataset_id uuid >evaluation_datasets`.

### `tool_integrations`

Catálogo: Integrações de ferramentas externas; credenciais/configuração não são presumidas seguras sem confirmar criptografia.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `description text`, `is_enabled boolean`, `name text`, `type text !`, `config jsonb`.

### `tool_policies`

Catálogo: Políticas de uso de ferramentas; regras e escopo são os campos e constraints declarados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `environment text`, `is_allowed boolean`, `max_calls_per_run integer`, `requires_approval boolean`, `tool_integration_id uuid >tool_integrations`, `config jsonb`.

### `trace_events`

Políticas: 4.

Colunas: `id uuid PK`, `session_trace_id uuid >session_traces`, `event_type text !`, `data jsonb`, `created_at timestamptz`.

### `trace_events_v2`

Políticas: 0. Particionada (16 partições).

Colunas: `id uuid PK`, `trace_id text !`, `agent_id uuid`, `workspace_id uuid`, `event_type text !`, `data jsonb`, `status text`, `duration_ms integer`, `created_at timestamptz PK`.

### `traces`

Catálogo: Registros de traces de execução/observabilidade; parent/trace IDs e atributos dependem das colunas e FKs disponíveis.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `root_name text`, `session_id uuid`, `source text`, `span_count integer !`, `start_time timestamptz`, `status text !`, `trace_id text`, `workflow_id uuid`, `end_time timestamptz`.

### `usage_records`

Catálogo: Registros de consumo/uso; granularidade, unidade e sujeito são definidos pelos campos e relações declarados.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `metadata jsonb`, `record_type text !`, `tokens integer`, `cost_usd numeric`.

### `user_2fa`

Catálogo: Configuração de autenticação de dois fatores por usuário; contém campos de estado e credenciais sensíveis conforme as colunas declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `user_id uuid !`, `enabled boolean`, `secret text`, `backup_codes text[]`, `created_at timestamptz`, `updated_at timestamptz`, `last_verified_at timestamptz`.

### `user_filter_preferences`

Catálogo: Preferências de filtros por usuário e escopo; UNIQUE(user_id, scope) declara a unicidade dessa combinação.

Políticas: 4.

Colunas: `id uuid PK`, `user_id uuid !`, `scope text !`, `filters jsonb !`, `created_at timestamptz`, `updated_at timestamptz`.

### `user_filter_preferences_old`

Políticas: 0.

Colunas: `id uuid PK`, `user_id uuid`, `agent_id uuid`, `workspace_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`.

### `user_research_configs`

Catálogo: Configurações de pesquisa por usuário/workspace; consultas, parâmetros e estado são os campos persistidos.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `config jsonb`.

### `user_roles`

Catálogo: Atribuições de papéis a usuários no contexto de workspace; a FK declarada determina o vínculo com workspace, enquanto o catálogo não confirma a semântica de cada role_key.

Políticas: 4.

Colunas: `id uuid PK`, `user_id uuid`, `role text`, `agent_id uuid`, `workspace_id uuid >workspaces`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `assigned_by uuid`, `role_key text !`.

### `vector_indexes`

Catálogo: Configuração/estado de índices vetoriais ligados a uma base de conhecimento; modelo, provedor, dimensões e config descrevem os parâmetros persistidos.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `knowledge_base_id uuid >knowledge_bases`, `model text`, `dimensions integer`, `provider text`, `config jsonb`, `status text`.

### `vendor_assessments`

Catálogo: Avaliações de fornecedores; scores, evidências e estado são os definidos pelas colunas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `assessed_by uuid`, `compliance_score integer`, `findings text[] !`, `next_review_due timestamptz`, `operational_score integer`, `recommendations text`, `security_score integer`, `vendor_id uuid >vendors`, `risk_score integer`, `assessed_at timestamptz !`.

### `vendor_documents`

Catálogo: Documentos associados a fornecedores; metadados e referências são as relações explicitamente declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `file_url text`, `notes text`, `title text`, `uploaded_at timestamptz !`, `uploaded_by uuid`, `valid_until timestamptz`, `vendor_id uuid >vendors`, `doc_type text`.

### `vendors`

Catálogo: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados.

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid !`, `name text !`, `legal_name text`, `tax_id text`, `contact_email text`, `contact_phone text`, `website text`, `country text`, `category text`, `vendor_type text`, `criticality text`, `status text`, `risk_score numeric`, `data_access_level text`, `has_dpa boolean`, `has_soc2 boolean`, `has_iso27001 boolean`, `dpa_signed_at timestamptz`, `dpa_expires_at timestamptz`, `last_review_at timestamptz`, `next_review_at timestamptz`, `contract_start date`, `contract_end date`, `services_provided text`, `notes text`, `metadata jsonb`, `created_at timestamptz`, `updated_at timestamptz`, `data_classification text !`, `dpa_signed boolean !`, `iso27001_valid_until timestamptz`, `next_review_due timestamptz`, `offboarded_at timestamptz`, `onboarded_at timestamptz !`, `owner_id uuid`, `soc2_valid_until timestamptz`, `created_by uuid`.

### `voice_sessions`

Catálogo: Sessões de voz; início/fim, transcrição e resultados dependem das colunas declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `audio_out_seconds numeric(10,2) !`, `cost_cents integer !`, `duration_ms integer !`, `ended_at timestamptz`, `metadata jsonb !`, `started_at timestamptz !`, `status text !`, `transcript jsonb !`, `audio_in_seconds numeric(10,2) !`.

### `vulnerability_findings`

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `discovered_at timestamptz`, `resolved_at timestamptz`, `sla_deadline timestamptz`, `cve_id text`, `package_name text`, `package_version text`, `severity text`, `cvss_score numeric`, `description text`, `fixed_version text`, `status text`, `sbom_id uuid`, `metadata jsonb`, `component_id uuid >sbom_components`, `notes text`, `reference_url text`, `resolved_by uuid`, `snapshot_id uuid >sbom_snapshots`, `summary text`, `acknowledged_by uuid`.

### `webhook_delivery_logs`

Catálogo: Histórico de tentativas/entregas de webhooks; resultados e erros dependem das colunas declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `delivered_at timestamptz`, `duration_ms integer`, `error_message text`, `event text`, `payload jsonb !`, `response_body text`, `status text`, `status_code integer`, `webhook_endpoint_id uuid >webhook_endpoints`, `attempts integer !`.

### `webhook_endpoints`

Catálogo: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas.

Políticas: 4.

Colunas: `id uuid PK`, `name text !`, `description text`, `path text !`, `secret text !`, `methods text[]`, `auth_type text`, `auth_config jsonb`, `status text`, `target_type text !`, `target_id text !`, `target_config jsonb`, `transform_script text`, `rate_limit_per_minute integer`, `request_count integer`, `last_triggered_at timestamptz`, `ip_whitelist text[]`, `headers_filter jsonb`, `created_by uuid`, `workspace_id uuid !`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `is_public boolean`.

### `webhook_events`

Catálogo: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos.

Políticas: 4.

Colunas: `id uuid PK`, `webhook_id uuid >webhook_endpoints`, `method text !`, `headers jsonb`, `query_params jsonb`, `body jsonb`, `source_ip text`, `status text`, `response_code integer`, `response_body jsonb`, `processing_time_ms integer`, `error text`, `source text`, `external_event_id text`, `workspace_id uuid !`, `created_at timestamptz`.

### `whatsapp_webhook_events`

Catálogo: Eventos de webhook de WhatsApp recebidos; payload, agente/workspace e estado de processamento são os campos/FKs declarados.

Políticas: 1.

Colunas: `id uuid PK`, `event_type text`, `payload jsonb`, `agent_id uuid >agents`, `workspace_id uuid >workspaces`, `received_at timestamptz`, `processed_at timestamptz`, `status text`, `metadata jsonb`, `created_at timestamptz !`, `from_phone text`, `message_id text`, `provider text !`, `raw_payload jsonb`, `routed_agent_id uuid >agents`, `routing_error text`, `routing_status text !`, `signature_valid boolean !`, `to_phone text`, `trace_id text`, `body_preview text`.

### `workflow_checkpoints`

Catálogo: Pontos de retomada/checkpoint de workflows; posição e estado são descritos pelas colunas armazenadas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `cost_usd numeric(10,6)`, `duration_ms integer`, `error text`, `execution_id uuid ! >workflow_executions`, `node_id text !`, `node_input jsonb`, `node_output jsonb`, `node_type text !`, `state jsonb !`, `status text !`, `step_index integer !`, `tokens_used integer`.

### `workflow_executions`

Catálogo: Execuções de workflows no escopo de workspace; o catálogo registra estado e payloads, sem inferir regras externas de orquestração.

Políticas: 1.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `workflow_id uuid`, `status text`, `started_at timestamptz`, `finished_at timestamptz`, `duration_ms integer`, `result jsonb`, `error text`, `input jsonb`, `output jsonb`, `triggered_by uuid`, `completed_at timestamptz`, `total_cost_usd numeric(10,6)`, `total_duration_ms integer`, `total_tokens integer`.

### `workflow_handoffs`

Catálogo: Registros de transferência de controle entre agentes/etapas; origem, destino e estado dependem das colunas efetivamente declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `context jsonb !`, `execution_id uuid ! >workflow_executions`, `reason text`, `source_agent_id uuid`, `source_node_id text !`, `status text !`, `target_agent_id uuid`, `target_node_id text !`.

### `workflow_runs`

Catálogo: Execuções de workflows, com status, entrada/saída e timestamps quando presentes; relacionamento a workflow depende das FKs declaradas.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `current_step integer`, `error text`, `output jsonb`, `started_at timestamptz`, `status text`, `total_steps integer`, `workflow_id uuid >workflows`, `completed_at timestamptz`, `input jsonb`, `total_cost_usd numeric`, `total_tokens integer`.

### `workflow_step_runs`

Catálogo: Execuções individuais de etapas de workflow; status, entrada/saída e erro são registrados conforme as colunas disponíveis.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `completed_at timestamptz`, `cost_usd numeric`, `error text`, `input jsonb`, `latency_ms integer`, `output jsonb`, `started_at timestamptz`, `status text`, `step_order integer !`, `tokens_used integer`, `workflow_run_id uuid >workflow_runs`, `workflow_step_id uuid >workflow_steps`.

### `workflow_steps`

Catálogo: Etapas definidas de workflows; ordem, configuração e vínculo ao workflow são os declarados pelas colunas/constraints.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `name text`, `role text`, `step_order integer !`, `workflow_id uuid >workflows`, `config jsonb`.

### `workflows`

Catálogo: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS.

Políticas: 1.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `name text !`, `description text`, `status text`, `config jsonb`, `nodes jsonb`, `edges jsonb`, `created_by uuid`, `is_template boolean`, `template_category text`, `last_run_at timestamptz`, `run_count integer`, `metadata jsonb`.

### `workspace_budgets`

Catálogo: Orçamentos ou limites de consumo no escopo de workspace; a unidade e a janela são as declaradas no schema.

Políticas: 4.

Colunas: `id uuid PK`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `daily_limit_usd numeric(12,2)`, `hard_stop boolean !`, `monthly_limit_usd numeric(12,2)`, `notify_emails text[] !`, `soft_threshold_pct integer !`, `created_by uuid`.

### `workspace_member_emails`

Políticas: 4.

Colunas: `member_id uuid PK >workspace_members`, `workspace_id uuid ! >workspaces`, `user_id uuid !`, `email text !`, `updated_at timestamptz !`.

### `workspace_members`

Catálogo: Vínculo entre usuários e workspaces, incluindo dados de convite/participação e papel de acesso; UNIQUE(workspace_id, user_id) evita duplicar o mesmo membro no workspace.

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid >workspaces`, `user_id uuid`, `role text`, `email text`, `name text`, `invited_at timestamptz`, `accepted_at timestamptz`, `agent_id uuid`, `created_at timestamptz`, `updated_at timestamptz`, `version integer`, `invited_by uuid`, `joined_at timestamptz`.

### `workspace_secrets`

Políticas: 4.

Colunas: `id uuid PK`, `workspace_id uuid >workspaces`, `key_name text !`, `key_value text !`, `created_at timestamptz`, `updated_at timestamptz`, `agent_id uuid`, `user_id uuid`, `version integer`, `encrypted_value bytea`.

### `workspaces`

Catálogo: Registro de workspace/tenant e de seus limites de configuração; a FK owner_id identifica a conta proprietária e os campos de plano/capacidade declaram limites armazenados.

Políticas: 2.

Colunas: `id uuid PK`, `name text !`, `owner_id uuid >auth.users`, `plan text`, `max_agents integer`, `created_at timestamptz`, `agent_id uuid`, `workspace_id uuid`, `user_id uuid`, `updated_at timestamptz`, `version integer`, `slug text`, `description text`, `logo_url text`, `settings jsonb`, `is_active boolean`.

## Como regenerar

Rodar no banco, só leitura, e formatar o resultado:

```sql
SELECT c.relname, c.relkind,
  (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid) AS politicas,
  obj_description(c.oid, 'pg_class') AS comentario,
  (SELECT string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod)
          || CASE WHEN a.attnotnull THEN ' !' ELSE '' END, '; ' ORDER BY a.attnum)
     FROM pg_attribute a
    WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped) AS colunas
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND NOT c.relispartition
ORDER BY c.relname;
```
