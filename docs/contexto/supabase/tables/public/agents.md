# public.agents

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.agents
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
agents_pkey: PRIMARY KEY (id)
agents_user_id_fkey: FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
agents_workspace_id_fkey: FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE SET NULL

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 7 |
| realtime (publication) | sim |
| replica identity | default |
| vem de extensão | não |
| usada por views | public.agent_daily_metrics |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de agents. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: agents_pkey: PRIMARY KEY (id) |
| 2 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de workspace/tenant com chave estrangeira declarada; delimita o escopo relacional conforme a FK registrada. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: agents_workspace_id_fkey: FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE SET NULL Relacionamento: agents_workspace_id_fkey referencia public.workspaces.id. |
| 3 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: agents_user_id_fkey: FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: agents_user_id_fkey: FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE Relacionamento: agents_user_id_fkey referencia auth.users.id. |
| 4 | `status` | `text` | sim | `'draft'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para status; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: status Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'draft'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 5 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 6 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 7 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 8 | `version` | `integer` | sim | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de version; unidade e escala não são presumidas além das constraints. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 9 | `is_template` | `boolean` | sim | `false` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Indicador booleano da condição nomeada; TRUE indica a condição e FALSE sua negação. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: is_template Função: Estado lógico do conceito indicado pelo nome: TRUE representa a condição nomeada; FALSE representa sua negação. Tipo PostgreSQL: boolean Nulabilidade: NULL permitido DEFAULT false. |
| 10 | `name` | `text` | não | `'Novo Agente'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para name; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: name Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL DEFAULT 'Novo Agente'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 11 | `mission` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para mission; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: mission Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 12 | `avatar_emoji` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para avatar emoji; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: avatar_emoji Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 13 | `model` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para model; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: model Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 14 | `tags` | `text[]` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo tags da relação agents; consultar tipo, default e constraints para interpretar seu domínio. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: tags Função: Lista/array tipado conforme o tipo indicado; a semântica adicional depende do nome e das regras abaixo. Tipo PostgreSQL: text[] Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 15 | `config` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de config; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: config Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 16 | `persona` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para persona; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: persona Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 17 | `reasoning` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para reasoning; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: reasoning Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 18 | `template_category` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para template category; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Registro principal de agentes automatizados; as colunas de identidade, prompt, modelo e configuração descrevem sua definição, enquanto as FKs declaram o vínculo com usuário e workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: template_category Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 19 | `knowledge_base_ids` | `uuid[]` | não | `'{}'::uuid[]` |  | Bases (knowledge_bases.id) que entram no contexto do agente. Vazio = sem base. |
| 20 | `regras_fixas` | `text[]` | não | `'{}'::text[]` |  | Regras que valem acima do material recuperado. Entram no system prompt. |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| agents_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| agents_status_check | CHECK | `CHECK (status = ANY (ARRAY['draft'::text, 'configured'::text, 'testing'::text, 'staging'::text, 'review'::text, 'production'::text, 'monitoring'::text, 'deprecated'::text, 'archived'::text, 'active'::text, 'paused'::text])) NOT VALID` |  |  | não |
| agents_user_id_fkey | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |
| agents_workspace_id_fkey | FOREIGN KEY | `FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| arquivo.bitrix24_webhook_events | bitrix24_webhook_events_agent_id_fkey | agent_id | SET NULL |
| arquivo.bitrix24_webhook_events | bitrix24_webhook_events_routed_agent_id_fkey | routed_agent_id | SET NULL |
| public.agent_configs | agent_configs_agent_id_fkey | agent_id | SET NULL |
| public.agent_sandbox_configs | agent_sandbox_configs_agent_id_fkey | agent_id | CASCADE |
| public.agent_skills | agent_skills_agent_id_fkey | agent_id | CASCADE |
| public.agent_traces | agent_traces_agent_id_fkey | agent_id | SET NULL |
| public.evaluation_runs | evaluation_runs_agent_id_fkey | agent_id | CASCADE |
| public.whatsapp_webhook_events | whatsapp_webhook_events_agent_id_fkey | agent_id | SET NULL |
| public.whatsapp_webhook_events | whatsapp_webhook_events_routed_agent_id_fkey | routed_agent_id | SET NULL |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| agents_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX agents_pkey ON public.agents USING btree (id)` |
| idx_agents_updated_at | btree | updated_at | não | sim |  | `CREATE INDEX idx_agents_updated_at ON public.agents USING btree (updated_at DESC)` |
| idx_agents_user_id | btree | user_id | não | sim |  | `CREATE INDEX idx_agents_user_id ON public.agents USING btree (user_id)` |
| idx_agents_user_status | btree | user_id, status | não | sim |  | `CREATE INDEX idx_agents_user_status ON public.agents USING btree (user_id, status)` |
| idx_agents_user_updated | btree | user_id, updated_at | não | sim |  | `CREATE INDEX idx_agents_user_updated ON public.agents USING btree (user_id, updated_at DESC)` |
| idx_agents_workspace_id_fk | btree | workspace_id | não | sim |  | `CREATE INDEX idx_agents_workspace_id_fk ON public.agents USING btree (workspace_id)` |


## Policies (RLS)

### `Authenticated users can view templates`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = ( SELECT auth.uid() AS uid)) OR ((is_template = true) AND (workspace_id IN ( SELECT wm.workspace_id    FROM workspace_members wm   WHERE (wm.user_id = ( SELECT auth.uid() AS uid))))))` |
| WITH CHECK |  |

### `Users can delete own agents`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(user_id = ( SELECT auth.uid() AS uid))` |
| WITH CHECK |  |

### `Users can insert own agents`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `(user_id = ( SELECT auth.uid() AS uid))` |

### `Users can update own agents`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(user_id = ( SELECT auth.uid() AS uid))` |
| WITH CHECK | `(user_id = ( SELECT auth.uid() AS uid))` |

### `somente_leitura_del`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | RESTRICTIVE |
| roles | authenticated |
| USING | `((workspace_id IS NULL) OR (NOT (workspace_id IN ( SELECT get_my_readonly_workspace_ids() AS get_my_readonly_workspace_ids))))` |
| WITH CHECK |  |

### `somente_leitura_ins`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | RESTRICTIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `((workspace_id IS NULL) OR (NOT (workspace_id IN ( SELECT get_my_readonly_workspace_ids() AS get_my_readonly_workspace_ids))))` |

### `somente_leitura_upd`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | RESTRICTIVE |
| roles | authenticated |
| USING | `((workspace_id IS NULL) OR (NOT (workspace_id IN ( SELECT get_my_readonly_workspace_ids() AS get_my_readonly_workspace_ids))))` |
| WITH CHECK | `((workspace_id IS NULL) OR (NOT (workspace_id IN ( SELECT get_my_readonly_workspace_ids() AS get_my_readonly_workspace_ids))))` |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| trg_agents_permissao_de_deploy | BEFORE | INSERT OR UPDATE | ROW | enabled | public.agents_exige_permissao_de_deploy |
| trg_audit_agents | AFTER | INSERT OR DELETE OR UPDATE | ROW | enabled | public.audit_trigger_fn |
| update_agents_updated_at | BEFORE | UPDATE | ROW | enabled | public.update_updated_at_column |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
