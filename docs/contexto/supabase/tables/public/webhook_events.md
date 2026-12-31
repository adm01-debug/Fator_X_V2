# public.webhook_events

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.webhook_events
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
webhook_events_pkey: PRIMARY KEY (id)
webhook_events_status_check: CHECK (status = ANY (ARRAY['received'::text, 'processed'::text, 'failed'::text, 'rejected'::text]))
webhook_events_webhook_id_fkey: FOREIGN KEY (webhook_id) REFERENCES webhook_endpoints(id) ON DELETE CASCADE
Índices únicos adicionais:
CREATE UNIQUE INDEX idx_webhook_events_source_event ON public.webhook_events USING btree (webhook_id, external_event_id) WHERE (external_event_id IS NOT NULL)

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 4 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de webhook events. Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: webhook_events_pkey: PRIMARY KEY (id) |
| 2 | `webhook_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: webhook_events_webhook_id_fkey: FOREIGN KEY (webhook_id) REFERENCES webhook_endpoints(id) ON DELETE CASCADE Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: webhook_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Constraints aplicáveis: webhook_events_webhook_id_fkey: FOREIGN KEY (webhook_id) REFERENCES webhook_endpoints(id) ON DELETE CASCADE Relacionamento: webhook_events_webhook_id_fkey referencia public.webhook_endpoints.id. |
| 3 | `method` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para method; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: method Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 4 | `headers` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de headers; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: headers Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 5 | `query_params` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de query params; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: query_params Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 6 | `body` | `jsonb` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de body; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: body Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 7 | `source_ip` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para source ip; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: source_ip Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 8 | `status` | `text` | sim | `'received'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para status; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: status Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'received'::text. Constraints aplicáveis: webhook_events_status_check: CHECK (status = ANY (ARRAY['received'::text, 'processed'::text, 'failed'::text, 'rejected'::text])) |
| 9 | `response_code` | `integer` | sim | `200` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de response code; unidade e escala não são presumidas além das constraints. Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: response_code Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 200. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 10 | `response_body` | `jsonb` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de response body; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: response_body Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 11 | `processing_time_ms` | `integer` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Duração/medida em milissegundos conforme o nome da coluna. Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: processing_time_ms Função: Duração ou medida expressa em milissegundos, conforme indicado pelo nome. Tipo PostgreSQL: integer Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 12 | `error` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para error; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: error Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 13 | `source` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para source; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: source Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 14 | `external_event_id` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: external_event_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 15 | `workspace_id` | `uuid` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL Nenhum DEFAULT declarado. |
| 16 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Recebimentos e processamento de eventos de webhook; FK declara endpoint de origem e CHECK enumera os estados permitidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| webhook_events_origem_check | CHECK | `CHECK (webhook_id IS NOT NULL OR source IS NOT NULL)` |  |  | sim |
| webhook_events_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| webhook_events_status_check | CHECK | `CHECK (status = ANY (ARRAY['received'::text, 'processed'::text, 'failed'::text, 'rejected'::text]))` |  |  | sim |
| webhook_events_webhook_id_fkey | FOREIGN KEY | `FOREIGN KEY (webhook_id) REFERENCES webhook_endpoints(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_webhook_events_source_created | btree | source, created_at | não | sim | `(source IS NOT NULL)` | `CREATE INDEX idx_webhook_events_source_created ON public.webhook_events USING btree (source, created_at DESC) WHERE (source IS NOT NULL)` |
| idx_webhook_events_source_event | btree | webhook_id, external_event_id | sim | sim | `(external_event_id IS NOT NULL)` | `CREATE UNIQUE INDEX idx_webhook_events_source_event ON public.webhook_events USING btree (webhook_id, external_event_id) WHERE (external_event_id IS NOT NULL)` |
| idx_webhook_events_webhook | btree | webhook_id, created_at | não | sim |  | `CREATE INDEX idx_webhook_events_webhook ON public.webhook_events USING btree (webhook_id, created_at DESC)` |
| idx_webhook_events_workspace | btree | workspace_id | não | sim |  | `CREATE INDEX idx_webhook_events_workspace ON public.webhook_events USING btree (workspace_id)` |
| uq_webhook_events_origem_externa | btree | workspace_id, source, external_event_id | sim | sim | `((webhook_id IS NULL) AND (external_event_id IS NOT NULL))` | `CREATE UNIQUE INDEX uq_webhook_events_origem_externa ON public.webhook_events USING btree (workspace_id, source, external_event_id) WHERE ((webhook_id IS NULL) AND (external_event_id IS NOT NULL))` |
| webhook_events_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX webhook_events_pkey ON public.webhook_events USING btree (id)` |


## Policies (RLS)

### `webhook_events_delete`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids))` |
| WITH CHECK |  |

### `webhook_events_member_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `(workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids))` |

### `webhook_events_member_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids))` |
| WITH CHECK |  |

### `webhook_events_update`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids))` |
| WITH CHECK | `(workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids))` |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
