# public.chat_messages

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.chat_messages
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
chat_messages_parent_id_fkey: FOREIGN KEY (parent_id) REFERENCES chat_messages(id) ON DELETE CASCADE
chat_messages_pkey: PRIMARY KEY (id)
chat_messages_role_check: CHECK (role = ANY (ARRAY['user'::text, 'assistant'::text, 'system'::text]))
chat_messages_thread_id_fkey: FOREIGN KEY (thread_id) REFERENCES chat_threads(id) ON DELETE CASCADE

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de chat messages. Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: chat_messages_pkey: PRIMARY KEY (id) |
| 2 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 3 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 4 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 5 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 6 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 7 | `version` | `integer` | sim | `1` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de version; unidade e escala não são presumidas além das constraints. Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 1. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 8 | `thread_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: chat_messages_thread_id_fkey: FOREIGN KEY (thread_id) REFERENCES chat_threads(id) ON DELETE CASCADE Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: thread_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: chat_messages_thread_id_fkey: FOREIGN KEY (thread_id) REFERENCES chat_threads(id) ON DELETE CASCADE Relacionamento: chat_messages_thread_id_fkey referencia public.chat_threads.id. |
| 9 | `parent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: chat_messages_parent_id_fkey: FOREIGN KEY (parent_id) REFERENCES chat_messages(id) ON DELETE CASCADE Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: parent_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: chat_messages_parent_id_fkey: FOREIGN KEY (parent_id) REFERENCES chat_messages(id) ON DELETE CASCADE Relacionamento: chat_messages_parent_id_fkey referencia public.chat_messages.id. |
| 10 | `role` | `text` | não | `'user'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para role; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: role Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL DEFAULT 'user'::text. Constraints aplicáveis: chat_messages_role_check: CHECK (role = ANY (ARRAY['user'::text, 'assistant'::text, 'system'::text])) |
| 11 | `content` | `text` | não | `''::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para content; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: content Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL DEFAULT ''::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 12 | `model` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para model; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: model Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 13 | `tokens_in` | `integer` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de tokens in; unidade e escala não são presumidas além das constraints. Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: tokens_in Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 14 | `tokens_out` | `integer` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de tokens out; unidade e escala não são presumidas além das constraints. Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: tokens_out Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 15 | `latency_ms` | `integer` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Duração/medida em milissegundos conforme o nome da coluna. Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: latency_ms Função: Duração ou medida expressa em milissegundos, conforme indicado pelo nome. Tipo PostgreSQL: integer Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 16 | `failed` | `boolean` | não | `false` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Indicador lógico de failed; a regra de negócio depende do consumidor. Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: failed Função: Estado lógico do conceito indicado pelo nome: TRUE representa a condição nomeada; FALSE representa sua negação. Tipo PostgreSQL: boolean Nulabilidade: NOT NULL DEFAULT false. |
| 17 | `attachments` | `jsonb` | não | `'[]'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de attachments; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Mensagens pertencentes a threads, com papel e conteúdo; CHECK enumera os papéis aceitos e FKs declaram thread e relação pai. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: attachments Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NOT NULL DEFAULT '[]'::jsonb. |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| chat_messages_parent_id_fkey | FOREIGN KEY | `FOREIGN KEY (parent_id) REFERENCES chat_messages(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |
| chat_messages_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| chat_messages_role_check | CHECK | `CHECK (role = ANY (ARRAY['user'::text, 'assistant'::text, 'system'::text]))` |  |  | sim |
| chat_messages_thread_id_fkey | FOREIGN KEY | `FOREIGN KEY (thread_id) REFERENCES chat_threads(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.chat_messages | chat_messages_parent_id_fkey | parent_id | CASCADE |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| chat_messages_parent_id_fkey_idx | btree | parent_id | não | sim |  | `CREATE INDEX chat_messages_parent_id_fkey_idx ON public.chat_messages USING btree (parent_id)` |
| chat_messages_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX chat_messages_pkey ON public.chat_messages USING btree (id)` |
| idx_chat_messages_parent | btree | parent_id | não | sim | `(parent_id IS NOT NULL)` | `CREATE INDEX idx_chat_messages_parent ON public.chat_messages USING btree (parent_id) WHERE (parent_id IS NOT NULL)` |
| idx_chat_messages_thread_created | btree | thread_id, created_at | não | sim |  | `CREATE INDEX idx_chat_messages_thread_created ON public.chat_messages USING btree (thread_id, created_at)` |


## Policies (RLS)

### `chat_messages_member_delete`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = ( SELECT auth.uid() AS uid)) OR is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id))` |
| WITH CHECK |  |

### `chat_messages_member_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` |

### `chat_messages_member_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids)) OR (user_id = ( SELECT auth.uid() AS uid)))` |
| WITH CHECK |  |

### `chat_messages_member_update`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) OR ((workspace_id IS NULL) AND (user_id = auth.uid())))` |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| trg_touch_chat_thread | AFTER | INSERT OR DELETE | ROW | enabled | public.touch_chat_thread |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
