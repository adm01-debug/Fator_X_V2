# public.chunks

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.chunks
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
chunks_knowledge_base_id_fkey: FOREIGN KEY (knowledge_base_id) REFERENCES knowledge_bases(id) ON DELETE CASCADE
chunks_parent_chunk_id_fkey: FOREIGN KEY (parent_chunk_id) REFERENCES chunks(id)
chunks_pkey: PRIMARY KEY (id)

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de chunks. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: chunks_pkey: PRIMARY KEY (id) |
| 2 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 3 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 4 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 5 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 6 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 7 | `version` | `integer` | sim | `1` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de version; unidade e escala não são presumidas além das constraints. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 1. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 8 | `embedding_status` | `text` | sim | `'pending'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para embedding status; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: embedding_status Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'pending'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 9 | `embedding` | `vector(1536)` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo embedding da relação chunks; consultar tipo, default e constraints para interpretar seu domínio. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: embedding Função: Valor armazenado no tipo indicado. A semântica adicional não está totalmente especificada no catálogo. Tipo PostgreSQL: vector(1536) Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 10 | `content` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para content; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: content Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 11 | `chunk_index` | `integer` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de chunk index; unidade e escala não são presumidas além das constraints. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: chunk_index Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 12 | `token_count` | `integer` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de token count; unidade e escala não são presumidas além das constraints. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: token_count Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 13 | `document_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: document_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 14 | `knowledge_base_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: chunks_knowledge_base_id_fkey: FOREIGN KEY (knowledge_base_id) REFERENCES knowledge_bases(id) ON DELETE CASCADE Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: knowledge_base_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: chunks_knowledge_base_id_fkey: FOREIGN KEY (knowledge_base_id) REFERENCES knowledge_bases(id) ON DELETE CASCADE Relacionamento: chunks_knowledge_base_id_fkey referencia public.knowledge_bases.id. |
| 15 | `parent_chunk_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: chunks_parent_chunk_id_fkey: FOREIGN KEY (parent_chunk_id) REFERENCES chunks(id) Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: parent_chunk_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: chunks_parent_chunk_id_fkey: FOREIGN KEY (parent_chunk_id) REFERENCES chunks(id) Relacionamento: chunks_parent_chunk_id_fkey referencia public.chunks.id. |
| 16 | `chunk_level` | `text` | sim | `'child'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para chunk level; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: chunk_level Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'child'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 17 | `bm25_tsvector` | `tsvector` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo bm25 tsvector da relação chunks; consultar tipo, default e constraints para interpretar seu domínio. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: bm25_tsvector Função: Valor armazenado no tipo indicado. A semântica adicional não está totalmente especificada no catálogo. Tipo PostgreSQL: tsvector Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 18 | `embedding_model` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para embedding model; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: embedding_model Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 19 | `embedded_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal embedded at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: embedded_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 20 | `chunk_version` | `integer` | não | `1` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de chunk version; unidade e escala não são presumidas além das constraints. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: chunk_version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NOT NULL DEFAULT 1. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 21 | `is_active` | `boolean` | não | `true` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Indicador booleano da condição nomeada; TRUE indica a condição e FALSE sua negação. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: is_active Função: Estado lógico do conceito indicado pelo nome: TRUE representa a condição nomeada; FALSE representa sua negação. Tipo PostgreSQL: boolean Nulabilidade: NOT NULL DEFAULT true. |
| 22 | `metadata` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de metadata; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: metadata Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 23 | `embed_attempts` | `integer` | não | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de embed attempts; unidade e escala não são presumidas além das constraints. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: embed_attempts Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NOT NULL DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 24 | `embed_last_error` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para embed last error; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: embed_last_error Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 25 | `embed_last_attempt_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal embed last attempt at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Fragmentos textuais de documentos/base de conhecimento, incluindo índice, hierarquia opcional e embedding vetorial; FKs declaram vínculos de conhecimento e auto-referência. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: embed_last_attempt_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 26 | `l1_overview` | `text` | sim |  |  |  |
| 27 | `l0_abstract` | `text` | sim |  |  |  |
| 28 | `search_vector` | `tsvector` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| chunks_knowledge_base_id_fkey | FOREIGN KEY | `FOREIGN KEY (knowledge_base_id) REFERENCES knowledge_bases(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |
| chunks_parent_chunk_id_fkey | FOREIGN KEY | `FOREIGN KEY (parent_chunk_id) REFERENCES chunks(id)` | NO ACTION | NO ACTION | sim |
| chunks_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.chunks | chunks_parent_chunk_id_fkey | parent_chunk_id | NO ACTION |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| chunks_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX chunks_pkey ON public.chunks USING btree (id)` |
| idx_chunks_active_doc | btree | document_id, chunk_version | não | sim | `is_active` | `CREATE INDEX idx_chunks_active_doc ON public.chunks USING btree (document_id, chunk_version) WHERE is_active` |
| idx_chunks_bm25 | gin | bm25_tsvector | não | sim |  | `CREATE INDEX idx_chunks_bm25 ON public.chunks USING gin (bm25_tsvector)` |
| idx_chunks_embed_retry | btree | created_at | não | sim | `((embedding IS NULL) AND (embed_attempts < 5))` | `CREATE INDEX idx_chunks_embed_retry ON public.chunks USING btree (created_at) WHERE ((embedding IS NULL) AND (embed_attempts < 5))` |
| idx_chunks_embedding_hnsw | hnsw | embedding | não | sim | `(embedding IS NOT NULL)` | `CREATE INDEX idx_chunks_embedding_hnsw ON public.chunks USING hnsw (embedding vector_cosine_ops) WITH (m='16', ef_construction='64') WHERE (embedding IS NOT NULL)` |
| idx_chunks_embedding_pending | btree | created_at | não | sim | `((embedding IS NULL) AND (embedding_status = 'pending'::text))` | `CREATE INDEX idx_chunks_embedding_pending ON public.chunks USING btree (created_at) WHERE ((embedding IS NULL) AND (embedding_status = 'pending'::text))` |
| idx_chunks_embedding_status | btree | embedding_status | não | sim | `(embedding_status IS NOT NULL)` | `CREATE INDEX idx_chunks_embedding_status ON public.chunks USING btree (embedding_status) WHERE (embedding_status IS NOT NULL)` |
| idx_chunks_knowledge_base_id | btree | knowledge_base_id | não | sim |  | `CREATE INDEX idx_chunks_knowledge_base_id ON public.chunks USING btree (knowledge_base_id)` |
| idx_chunks_level | btree | chunk_level | não | sim |  | `CREATE INDEX idx_chunks_level ON public.chunks USING btree (chunk_level)` |
| idx_chunks_parent | btree | parent_chunk_id | não | sim |  | `CREATE INDEX idx_chunks_parent ON public.chunks USING btree (parent_chunk_id)` |
| idx_chunks_search_vector | gin | search_vector | não | sim |  | `CREATE INDEX idx_chunks_search_vector ON public.chunks USING gin (search_vector)` |


## Policies (RLS)

### `chunks_member_delete`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = ( SELECT auth.uid() AS uid)) OR is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id))` |
| WITH CHECK |  |

### `chunks_member_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` |

### `chunks_member_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids)) OR (user_id = ( SELECT auth.uid() AS uid)))` |
| WITH CHECK |  |

### `chunks_member_update`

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

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| trg_chunks_bm25 | BEFORE | INSERT OR UPDATE | ROW | enabled | public.chunks_update_bm25 |
| trg_chunks_fill_context_tiers | BEFORE | INSERT OR UPDATE | ROW | enabled | public.chunks_fill_context_tiers |
| trg_chunks_search_vector | BEFORE | INSERT OR UPDATE | ROW | enabled | public.chunks_search_vector_trigger |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
