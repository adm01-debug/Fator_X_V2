# public.documents

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.documents
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
documents_chunk_size_check: CHECK (chunk_size >= 200 AND chunk_size <= 4000 AND chunk_overlap >= 0 AND chunk_overlap < chunk_size)
documents_chunk_strategy_check: CHECK (chunk_strategy = ANY (ARRAY['fixed'::text, 'paragraph'::text, 'sentence'::text]))
documents_collection_id_fkey: FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE
documents_pkey: PRIMARY KEY (id)
documents_status_check: CHECK (status = ANY (ARRAY['pending'::text, 'processing'::text, 'indexed'::text, 'failed'::text]))
Índices únicos adicionais:
CREATE UNIQUE INDEX uniq_documents_collection_hash ON public.documents USING btree (collection_id, content_hash) WHERE (content_hash IS NOT NULL)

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de documents. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: documents_pkey: PRIMARY KEY (id) |
| 2 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 3 | `workspace_id` | `uuid` | sim |  |  | Workspace dono do documento. Usada por rag_embed_pending_chunks (etapa 172) e pelo escopo de cobertura de embedding. |
| 4 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 5 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 6 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 7 | `version` | `integer` | sim | `1` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de version; unidade e escala não são presumidas além das constraints. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 1. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 8 | `collection_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: documents_collection_id_fkey: FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: collection_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: documents_collection_id_fkey: FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE Relacionamento: documents_collection_id_fkey referencia public.collections.id. |
| 9 | `title` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para title; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: title Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 10 | `source_type` | `text` | sim | `'upload'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para source type; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: source_type Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'upload'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 11 | `source_url` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para source url; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: source_url Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 12 | `mime_type` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para mime type; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: mime_type Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 13 | `size_bytes` | `bigint` | sim | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Tamanho expresso em bytes conforme o nome da coluna. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: size_bytes Função: Tamanho ou quantidade expressa em bytes, conforme indicado pelo nome. Tipo PostgreSQL: bigint Nulabilidade: NULL permitido DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 14 | `status` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para status; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: status Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: documents_status_check: CHECK (status = ANY (ARRAY['pending'::text, 'processing'::text, 'indexed'::text, 'failed'::text])) |
| 15 | `metadata` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de metadata; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: metadata Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 16 | `parsed_text` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para parsed text; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: parsed_text Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 17 | `content_hash` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para content hash; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: content_hash Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 18 | `chunk_size` | `integer` | sim | `1000` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de chunk size; unidade e escala não são presumidas além das constraints. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: chunk_size Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 1000. Constraints aplicáveis: documents_chunk_size_check: CHECK (chunk_size >= 200 AND chunk_size <= 4000 AND chunk_overlap >= 0 AND chunk_overlap < chunk_size) |
| 19 | `chunk_overlap` | `integer` | sim | `200` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de chunk overlap; unidade e escala não são presumidas além das constraints. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: chunk_overlap Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 200. Constraints aplicáveis: documents_chunk_size_check: CHECK (chunk_size >= 200 AND chunk_size <= 4000 AND chunk_overlap >= 0 AND chunk_overlap < chunk_size) |
| 20 | `chunk_strategy` | `text` | sim | `'fixed'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para chunk strategy; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: chunk_strategy Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'fixed'::text. Constraints aplicáveis: documents_chunk_strategy_check: CHECK (chunk_strategy = ANY (ARRAY['fixed'::text, 'paragraph'::text, 'sentence'::text])) |
| 21 | `chunk_version` | `integer` | sim | `1` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de chunk version; unidade e escala não são presumidas além das constraints. Contexto da relação: Metadados e estado de documentos ingeridos para conhecimento; constraints definem status e parâmetros/limites de chunking. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: chunk_version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 1. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| documents_chunk_size_check | CHECK | `CHECK (chunk_size >= 200 AND chunk_size <= 4000 AND chunk_overlap >= 0 AND chunk_overlap < chunk_size)` |  |  | sim |
| documents_chunk_strategy_check | CHECK | `CHECK (chunk_strategy = ANY (ARRAY['fixed'::text, 'paragraph'::text, 'sentence'::text]))` |  |  | sim |
| documents_collection_id_fkey | FOREIGN KEY | `FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |
| documents_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| documents_status_check | CHECK | `CHECK (status = ANY (ARRAY['pending'::text, 'processing'::text, 'indexed'::text, 'failed'::text]))` |  |  | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.document_ingestions | document_ingestions_deduped_from_fkey | deduped_from | SET NULL |
| public.document_ingestions | document_ingestions_document_id_fkey | document_id | SET NULL |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| documents_collection_id_fkey_idx | btree | collection_id | não | sim |  | `CREATE INDEX documents_collection_id_fkey_idx ON public.documents USING btree (collection_id)` |
| documents_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX documents_pkey ON public.documents USING btree (id)` |
| idx_documents_content_hash | btree | content_hash | não | sim | `(content_hash IS NOT NULL)` | `CREATE INDEX idx_documents_content_hash ON public.documents USING btree (content_hash) WHERE (content_hash IS NOT NULL)` |
| idx_documents_workspace_id | btree | workspace_id | não | sim |  | `CREATE INDEX idx_documents_workspace_id ON public.documents USING btree (workspace_id)` |
| uniq_documents_collection_hash | btree | collection_id, content_hash | sim | sim | `(content_hash IS NOT NULL)` | `CREATE UNIQUE INDEX uniq_documents_collection_hash ON public.documents USING btree (collection_id, content_hash) WHERE (content_hash IS NOT NULL)` |


## Policies (RLS)

### `documents_member_delete`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = ( SELECT auth.uid() AS uid)) OR is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id))` |
| WITH CHECK |  |

### `documents_member_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` |

### `documents_member_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids)) OR (user_id = ( SELECT auth.uid() AS uid)))` |
| WITH CHECK |  |

### `documents_member_update`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) OR ((workspace_id IS NULL) AND (user_id = auth.uid())))` |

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

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
