# public.document_ingestions

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.document_ingestions
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
document_ingestions_collection_id_fkey: FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE SET NULL
document_ingestions_deduped_from_fkey: FOREIGN KEY (deduped_from) REFERENCES documents(id) ON DELETE SET NULL
document_ingestions_document_id_fkey: FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE SET NULL
document_ingestions_extraction_method_check: CHECK (extraction_method = ANY (ARRAY['text'::text, 'ocr'::text, 'hybrid'::text, 'docx'::text]))
document_ingestions_pkey: PRIMARY KEY (id)
document_ingestions_progress_pct_check: CHECK (progress_pct >= 0 AND progress_pct <= 100)
document_ingestions_status_check: CHECK (status = ANY (ARRAY['pending'::text, 'uploading'::text, 'parsing'::text, 'ocr'::text, 'chunking'::text, 'embedding'::text, 'ready'::text, 'error'::text, 'cancelled'::text]))

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 4 |
| realtime (publication) | sim |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de document ingestions. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: document_ingestions_pkey: PRIMARY KEY (id) |
| 2 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 3 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 4 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 5 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 6 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 7 | `version` | `integer` | sim | `1` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de version; unidade e escala não são presumidas além das constraints. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 1. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 8 | `document_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: document_ingestions_document_id_fkey: FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE SET NULL Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: document_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: document_ingestions_document_id_fkey: FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE SET NULL Relacionamento: document_ingestions_document_id_fkey referencia public.documents.id. |
| 9 | `collection_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: document_ingestions_collection_id_fkey: FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE SET NULL Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: collection_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: document_ingestions_collection_id_fkey: FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE SET NULL Relacionamento: document_ingestions_collection_id_fkey referencia public.collections.id. |
| 10 | `filename` | `text` | não | `''::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para filename; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: filename Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL DEFAULT ''::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 11 | `mime` | `text` | não | `''::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para mime; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: mime Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL DEFAULT ''::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 12 | `size_bytes` | `bigint` | não | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Tamanho expresso em bytes conforme o nome da coluna. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: size_bytes Função: Tamanho ou quantidade expressa em bytes, conforme indicado pelo nome. Tipo PostgreSQL: bigint Nulabilidade: NOT NULL DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 13 | `pages` | `integer` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de pages; unidade e escala não são presumidas além das constraints. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: pages Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 14 | `extraction_method` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para extraction method; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: extraction_method Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: document_ingestions_extraction_method_check: CHECK (extraction_method = ANY (ARRAY['text'::text, 'ocr'::text, 'hybrid'::text, 'docx'::text])) |
| 15 | `status` | `text` | não | `'pending'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para status; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: status Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL DEFAULT 'pending'::text. Constraints aplicáveis: document_ingestions_status_check: CHECK (status = ANY (ARRAY['pending'::text, 'uploading'::text, 'parsing'::text, 'ocr'::text, 'chunking'::text, 'embedding'::text, 'ready'::text, 'error'::text, 'cancelled'::text])) |
| 16 | `progress_pct` | `integer` | não | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Medida percentual; escala e intervalo somente são determinados por constraints ou documentação explícita. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: progress_pct Função: Medida percentual indicada pelo nome; a escala (por exemplo, 0–1 ou 0–100) não é inferida sem constraint ou documentação adicional. Tipo PostgreSQL: integer Nulabilidade: NOT NULL DEFAULT 0. Constraints aplicáveis: document_ingestions_progress_pct_check: CHECK (progress_pct >= 0 AND progress_pct <= 100) |
| 17 | `storage_path` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para storage path; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: storage_path Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 18 | `error_message` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para error message; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: error_message Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 19 | `content_hash` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para content hash; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: content_hash Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 20 | `deduped_from` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: document_ingestions_deduped_from_fkey: FOREIGN KEY (deduped_from) REFERENCES documents(id) ON DELETE SET NULL Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: deduped_from Função: Valor armazenado no tipo indicado. A semântica adicional não está totalmente especificada no catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: document_ingestions_deduped_from_fkey: FOREIGN KEY (deduped_from) REFERENCES documents(id) ON DELETE SET NULL Relacionamento: document_ingestions_deduped_from_fkey referencia public.documents.id. |
| 21 | `cancel_requested` | `boolean` | não | `false` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Indicador lógico de cancel requested; a regra de negócio depende do consumidor. Contexto da relação: Controle do ciclo de ingestão de documentos, com progresso, método de extração, arquivo e resultado; CHECKs enumeram estados e limites declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: cancel_requested Função: Estado lógico do conceito indicado pelo nome: TRUE representa a condição nomeada; FALSE representa sua negação. Tipo PostgreSQL: boolean Nulabilidade: NOT NULL DEFAULT false. |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| document_ingestions_collection_id_fkey | FOREIGN KEY | `FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |
| document_ingestions_deduped_from_fkey | FOREIGN KEY | `FOREIGN KEY (deduped_from) REFERENCES documents(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |
| document_ingestions_document_id_fkey | FOREIGN KEY | `FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |
| document_ingestions_extraction_method_check | CHECK | `CHECK (extraction_method = ANY (ARRAY['text'::text, 'ocr'::text, 'hybrid'::text, 'docx'::text]))` |  |  | sim |
| document_ingestions_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| document_ingestions_progress_pct_check | CHECK | `CHECK (progress_pct >= 0 AND progress_pct <= 100)` |  |  | sim |
| document_ingestions_status_check | CHECK | `CHECK (status = ANY (ARRAY['pending'::text, 'uploading'::text, 'parsing'::text, 'ocr'::text, 'chunking'::text, 'embedding'::text, 'ready'::text, 'error'::text, 'cancelled'::text]))` |  |  | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.document_ingestion_events | document_ingestion_events_ingestion_id_fkey | ingestion_id | CASCADE |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| document_ingestions_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX document_ingestions_pkey ON public.document_ingestions USING btree (id)` |
| idx_doc_ingestions_collection | btree | collection_id | não | sim |  | `CREATE INDEX idx_doc_ingestions_collection ON public.document_ingestions USING btree (collection_id)` |
| idx_doc_ingestions_user | btree | user_id, created_at | não | sim |  | `CREATE INDEX idx_doc_ingestions_user ON public.document_ingestions USING btree (user_id, created_at DESC)` |
| idx_document_ingestions_deduped_from_fk | btree | deduped_from | não | sim |  | `CREATE INDEX idx_document_ingestions_deduped_from_fk ON public.document_ingestions USING btree (deduped_from)` |
| idx_document_ingestions_document_id_fk | btree | document_id | não | sim |  | `CREATE INDEX idx_document_ingestions_document_id_fk ON public.document_ingestions USING btree (document_id)` |


## Policies (RLS)

### `document_ingestions_member_delete`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = ( SELECT auth.uid() AS uid)) OR is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id))` |
| WITH CHECK |  |

### `document_ingestions_member_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` |

### `document_ingestions_member_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids)) OR (user_id = ( SELECT auth.uid() AS uid)))` |
| WITH CHECK |  |

### `document_ingestions_member_update`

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
| trg_log_ingestion_event_ins | AFTER | INSERT | ROW | enabled | public.log_ingestion_event |
| trg_log_ingestion_event_upd | AFTER | UPDATE | ROW | enabled | public.log_ingestion_event |
| trg_touch_document_ingestions | BEFORE | UPDATE | ROW | enabled | public.touch_document_ingestions |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
