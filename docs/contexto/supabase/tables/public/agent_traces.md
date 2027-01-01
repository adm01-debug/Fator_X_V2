# public.agent_traces

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.agent_traces
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
agent_traces_agent_id_fkey: FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL
agent_traces_pkey: PRIMARY KEY (id)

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
| usada por views | internal.agent_daily_metrics, public.slo_metrics_hourly |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de agent traces. Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: agent_traces_pkey: PRIMARY KEY (id) |
| 2 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: agent_traces_agent_id_fkey: FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: agent_traces_agent_id_fkey: FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL Relacionamento: agent_traces_agent_id_fkey referencia public.agents.id. |
| 3 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 4 | `level` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para level; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: level Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 5 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 6 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 7 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 8 | `version` | `integer` | sim | `1` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de version; unidade e escala não são presumidas além das constraints. Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 1. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 9 | `cost_usd` | `numeric` | sim | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Valor monetário denominado em USD pelo nome da coluna; escala e precisão são as declaradas pelo tipo e constraints. Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: cost_usd Função: Valor denominado em dólares dos Estados Unidos (USD) pelo nome da coluna; escala e precisão seguem o tipo e as constraints. Tipo PostgreSQL: numeric Nulabilidade: NULL permitido DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 10 | `event` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para event; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: event Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 11 | `input` | `jsonb` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de input; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: input Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 12 | `latency_ms` | `integer` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Duração/medida em milissegundos conforme o nome da coluna. Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: latency_ms Função: Duração ou medida expressa em milissegundos, conforme indicado pelo nome. Tipo PostgreSQL: integer Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 13 | `metadata` | `jsonb` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de metadata; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: metadata Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 14 | `output` | `jsonb` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de output; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: output Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 15 | `session_id` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: session_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 16 | `tokens_used` | `integer` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de tokens used; unidade e escala não são presumidas além das constraints. Contexto da relação: Traces/eventos de execução de agentes, com custos, latência, tokens e payloads conforme colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: tokens_used Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 17 | `tool_name` | `text` | sim |  |  | Ferramenta chamada no turno; NULL quando nenhuma foi chamada. |
| 18 | `tool_success` | `boolean` | sim |  |  | Resultado da chamada de ferramenta; NULL quando nao reportado. |
| 19 | `tool_latency_ms` | `integer` | sim |  |  | Duracao da chamada de ferramenta, separada de latency_ms (turno inteiro). |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| agent_traces_agent_id_fkey | FOREIGN KEY | `FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |
| agent_traces_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| agent_traces_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX agent_traces_pkey ON public.agent_traces USING btree (id)` |
| idx_agent_traces_agent_created | btree | agent_id, created_at | não | sim |  | `CREATE INDEX idx_agent_traces_agent_created ON public.agent_traces USING btree (agent_id, created_at DESC)` |
| idx_agent_traces_agent_id | btree | agent_id | não | sim |  | `CREATE INDEX idx_agent_traces_agent_id ON public.agent_traces USING btree (agent_id)` |
| idx_agent_traces_level | btree | level | não | sim |  | `CREATE INDEX idx_agent_traces_level ON public.agent_traces USING btree (level)` |
| idx_agent_traces_tool_falhas | btree | created_at | não | sim | `(tool_success IS FALSE)` | `CREATE INDEX idx_agent_traces_tool_falhas ON public.agent_traces USING btree (created_at DESC) WHERE (tool_success IS FALSE)` |
| idx_agent_traces_user_created | btree | user_id, created_at | não | sim |  | `CREATE INDEX idx_agent_traces_user_created ON public.agent_traces USING btree (user_id, created_at DESC)` |
| idx_agent_traces_user_level | btree | user_id, level | não | sim |  | `CREATE INDEX idx_agent_traces_user_level ON public.agent_traces USING btree (user_id, level)` |
| idx_agent_traces_ws_sem_agente | btree | workspace_id, created_at | não | sim | `(agent_id IS NULL)` | `CREATE INDEX idx_agent_traces_ws_sem_agente ON public.agent_traces USING btree (workspace_id, created_at) WHERE (agent_id IS NULL)` |


## Policies (RLS)

### `Admin do workspace le as traces`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(EXISTS ( SELECT 1    FROM agents a   WHERE ((a.id = agent_traces.agent_id) AND is_workspace_admin(( SELECT auth.uid() AS uid), a.workspace_id))))` |
| WITH CHECK |  |

### `Dono insere traces dos proprios agentes`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `(EXISTS ( SELECT 1    FROM agents a   WHERE ((a.id = agent_traces.agent_id) AND (a.user_id = ( SELECT auth.uid() AS uid)))))` |

### `Dono le as proprias traces`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(EXISTS ( SELECT 1    FROM agents a   WHERE ((a.id = agent_traces.agent_id) AND (a.user_id = ( SELECT auth.uid() AS uid)))))` |
| WITH CHECK |  |

### `Users can delete own traces`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(user_id = ( SELECT auth.uid() AS uid))` |
| WITH CHECK |  |

### `Users can insert own traces`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `(user_id = ( SELECT auth.uid() AS uid))` |

### `Users can update own traces`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(user_id = ( SELECT auth.uid() AS uid))` |
| WITH CHECK | `(user_id = ( SELECT auth.uid() AS uid))` |

### `Users can view own traces`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(user_id = ( SELECT auth.uid() AS uid))` |
| WITH CHECK |  |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| trg_agent_traces_partition | BEFORE | INSERT | ROW | enabled | public.trg_auto_partition |
| trg_agent_traces_sem_agente | BEFORE | INSERT | ROW | enabled | public.agent_traces_sem_agente |
| trg_notify_slack_on_agent_trace | AFTER | INSERT | ROW | enabled | public.notify_slack_on_agent_run |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
