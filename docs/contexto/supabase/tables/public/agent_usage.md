# public.agent_usage

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.agent_usage
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
agent_usage_pkey: PRIMARY KEY (id)
Índices únicos adicionais:
CREATE UNIQUE INDEX agent_usage_agent_date_unique ON public.agent_usage USING btree (agent_id, date)

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 7 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de agent usage. Contexto da relação: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: agent_usage_pkey: PRIMARY KEY (id) |
| 2 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 3 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 4 | `date` | `date` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal date; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: date Função: Data de calendário sem componente de horário. Tipo PostgreSQL: date Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 5 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 6 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 7 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 8 | `version` | `integer` | sim | `1` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de version; unidade e escala não são presumidas além das constraints. Contexto da relação: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 1. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 9 | `requests` | `integer` | sim | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de requests; unidade e escala não são presumidas além das constraints. Contexto da relação: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: requests Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 10 | `tokens_input` | `integer` | sim | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de tokens input; unidade e escala não são presumidas além das constraints. Contexto da relação: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: tokens_input Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 11 | `tokens_output` | `integer` | sim | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de tokens output; unidade e escala não são presumidas além das constraints. Contexto da relação: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: tokens_output Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 12 | `total_cost_usd` | `numeric(10,6)` | sim | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Valor monetário denominado em USD pelo nome da coluna; escala e precisão são as declaradas pelo tipo e constraints. Contexto da relação: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: total_cost_usd Função: Valor denominado em dólares dos Estados Unidos (USD) pelo nome da coluna; escala e precisão seguem o tipo e as constraints. Tipo PostgreSQL: numeric(10,6) Nulabilidade: NULL permitido DEFAULT 0. |
| 13 | `avg_latency_ms` | `integer` | sim | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Duração/medida em milissegundos conforme o nome da coluna. Contexto da relação: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: avg_latency_ms Função: Duração ou medida expressa em milissegundos, conforme indicado pelo nome. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 14 | `error_count` | `integer` | sim | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de error count; unidade e escala não são presumidas além das constraints. Contexto da relação: Agregados de uso de agentes por data/escopo; contagens, tokens, latência e custos têm as unidades indicadas pelos nomes das colunas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: error_count Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| agent_usage_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| agent_usage_agent_date_unique | btree | agent_id, date | sim | sim |  | `CREATE UNIQUE INDEX agent_usage_agent_date_unique ON public.agent_usage USING btree (agent_id, date)` |
| agent_usage_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX agent_usage_pkey ON public.agent_usage USING btree (id)` |
| idx_agent_usage_agent_date | btree | agent_id, date | não | sim |  | `CREATE INDEX idx_agent_usage_agent_date ON public.agent_usage USING btree (agent_id, date DESC)` |
| idx_agent_usage_user_date | btree | user_id, date | não | sim |  | `CREATE INDEX idx_agent_usage_user_date ON public.agent_usage USING btree (user_id, date DESC)` |
| idx_agent_usage_user_id | btree | user_id | não | sim |  | `CREATE INDEX idx_agent_usage_user_id ON public.agent_usage USING btree (user_id)` |


## Policies (RLS)

### `Admin do workspace le o uso`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(EXISTS ( SELECT 1    FROM agents a   WHERE ((a.id = agent_usage.agent_id) AND is_workspace_admin(( SELECT auth.uid() AS uid), a.workspace_id))))` |
| WITH CHECK |  |

### `Users can delete own usage`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(user_id = ( SELECT auth.uid() AS uid))` |
| WITH CHECK |  |

### `Users can insert own usage`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `(user_id = ( SELECT auth.uid() AS uid))` |

### `Users can update own usage`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(user_id = ( SELECT auth.uid() AS uid))` |
| WITH CHECK | `(user_id = ( SELECT auth.uid() AS uid))` |

### `Users can view own usage`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(user_id = ( SELECT auth.uid() AS uid))` |
| WITH CHECK |  |

### `Usuario le o proprio uso`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(user_id = ( SELECT auth.uid() AS uid))` |
| WITH CHECK |  |

### `Usuario registra o proprio uso`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `(user_id = ( SELECT auth.uid() AS uid))` |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
