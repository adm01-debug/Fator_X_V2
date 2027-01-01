# public.whatsapp_webhook_events

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Eventos de webhook de WhatsApp recebidos; payload, agente/workspace e estado de processamento são os campos/FKs declarados.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.whatsapp_webhook_events
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
whatsapp_webhook_events_agent_id_fkey: FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL
whatsapp_webhook_events_pkey: PRIMARY KEY (id)
whatsapp_webhook_events_workspace_id_fkey: FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 1 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de whatsapp webhook events. Contexto da relação: Eventos de webhook de WhatsApp recebidos; payload, agente/workspace e estado de processamento são os campos/FKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: whatsapp_webhook_events_pkey: PRIMARY KEY (id) |
| 2 | `event_type` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para event type; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Eventos de webhook de WhatsApp recebidos; payload, agente/workspace e estado de processamento são os campos/FKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: event_type Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 3 | `payload` | `jsonb` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de payload; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Eventos de webhook de WhatsApp recebidos; payload, agente/workspace e estado de processamento são os campos/FKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: payload Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 4 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: whatsapp_webhook_events_agent_id_fkey: FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL Contexto da relação: Eventos de webhook de WhatsApp recebidos; payload, agente/workspace e estado de processamento são os campos/FKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: whatsapp_webhook_events_agent_id_fkey: FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL Relacionamento: whatsapp_webhook_events_agent_id_fkey referencia public.agents.id. |
| 5 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de workspace/tenant com chave estrangeira declarada; delimita o escopo relacional conforme a FK registrada. Contexto da relação: Eventos de webhook de WhatsApp recebidos; payload, agente/workspace e estado de processamento são os campos/FKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: whatsapp_webhook_events_workspace_id_fkey: FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE Relacionamento: whatsapp_webhook_events_workspace_id_fkey referencia public.workspaces.id. |
| 6 | `received_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Eventos de webhook de WhatsApp recebidos; payload, agente/workspace e estado de processamento são os campos/FKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: received_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 7 | `processed_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal processed at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Eventos de webhook de WhatsApp recebidos; payload, agente/workspace e estado de processamento são os campos/FKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: processed_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 8 | `status` | `text` | sim | `'received'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para status; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Eventos de webhook de WhatsApp recebidos; payload, agente/workspace e estado de processamento são os campos/FKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: status Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'received'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 9 | `metadata` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de metadata; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Eventos de webhook de WhatsApp recebidos; payload, agente/workspace e estado de processamento são os campos/FKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: metadata Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 10 | `created_at` | `timestamp with time zone` | não | `now()` |  |  |
| 11 | `from_phone` | `text` | sim |  |  |  |
| 12 | `message_id` | `text` | sim |  |  |  |
| 13 | `provider` | `text` | não | `'unknown'::text` |  |  |
| 14 | `raw_payload` | `jsonb` | sim |  |  |  |
| 15 | `routed_agent_id` | `uuid` | sim |  |  |  |
| 16 | `routing_error` | `text` | sim |  |  |  |
| 17 | `routing_status` | `text` | não | `'pending'::text` |  |  |
| 18 | `signature_valid` | `boolean` | não | `false` |  |  |
| 19 | `to_phone` | `text` | sim |  |  |  |
| 20 | `trace_id` | `text` | sim |  |  |  |
| 21 | `body_preview` | `text` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| whatsapp_webhook_events_agent_id_fkey | FOREIGN KEY | `FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |
| whatsapp_webhook_events_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| whatsapp_webhook_events_routed_agent_id_fkey | FOREIGN KEY | `FOREIGN KEY (routed_agent_id) REFERENCES agents(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |
| whatsapp_webhook_events_workspace_id_fkey | FOREIGN KEY | `FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_wa_webhook_dedup | btree | provider, message_id | sim | sim | `(message_id IS NOT NULL)` | `CREATE UNIQUE INDEX idx_wa_webhook_dedup ON public.whatsapp_webhook_events USING btree (provider, message_id) WHERE (message_id IS NOT NULL)` |
| idx_whatsapp_webhook_events_agent_id_fk | btree | agent_id | não | sim |  | `CREATE INDEX idx_whatsapp_webhook_events_agent_id_fk ON public.whatsapp_webhook_events USING btree (agent_id)` |
| idx_whatsapp_webhook_events_workspace_id_fk | btree | workspace_id | não | sim |  | `CREATE INDEX idx_whatsapp_webhook_events_workspace_id_fk ON public.whatsapp_webhook_events USING btree (workspace_id)` |
| whatsapp_webhook_events_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX whatsapp_webhook_events_pkey ON public.whatsapp_webhook_events USING btree (id)` |
| whatsapp_webhook_events_routed_agent_id_fkey_idx | btree | routed_agent_id | não | sim |  | `CREATE INDEX whatsapp_webhook_events_routed_agent_id_fkey_idx ON public.whatsapp_webhook_events USING btree (routed_agent_id)` |


## Policies (RLS)

### `whatsapp_events_all`

| campo | valor |
|---|---|
| comando | ALL |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(workspace_id IN ( SELECT workspaces.id    FROM workspaces   WHERE (workspaces.owner_id = ( SELECT auth.uid() AS uid))))` |
| WITH CHECK | `(workspace_id IN ( SELECT workspaces.id    FROM workspaces   WHERE (workspaces.owner_id = ( SELECT auth.uid() AS uid))))` |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
