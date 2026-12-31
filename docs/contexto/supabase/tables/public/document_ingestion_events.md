# public.document_ingestion_events

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Eventos de progresso/estado ligados a uma ingestão por FK; message, status, progress e metadata registram os detalhes declarados do evento.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.document_ingestion_events
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
document_ingestion_events_ingestion_id_fkey: FOREIGN KEY (ingestion_id) REFERENCES document_ingestions(id) ON DELETE CASCADE
document_ingestion_events_pkey: PRIMARY KEY (id)

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 1 |
| realtime (publication) | sim |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de document ingestion events. Contexto da relação: Eventos de progresso/estado ligados a uma ingestão por FK; message, status, progress e metadata registram os detalhes declarados do evento. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: document_ingestion_events_pkey: PRIMARY KEY (id) |
| 2 | `ingestion_id` | `uuid` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: document_ingestion_events_ingestion_id_fkey: FOREIGN KEY (ingestion_id) REFERENCES document_ingestions(id) ON DELETE CASCADE Contexto da relação: Eventos de progresso/estado ligados a uma ingestão por FK; message, status, progress e metadata registram os detalhes declarados do evento. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: ingestion_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Constraints aplicáveis: document_ingestion_events_ingestion_id_fkey: FOREIGN KEY (ingestion_id) REFERENCES document_ingestions(id) ON DELETE CASCADE Relacionamento: document_ingestion_events_ingestion_id_fkey referencia public.document_ingestions.id. |
| 3 | `user_id` | `uuid` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Eventos de progresso/estado ligados a uma ingestão por FK; message, status, progress e metadata registram os detalhes declarados do evento. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL Nenhum DEFAULT declarado. |
| 4 | `status` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para status; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Eventos de progresso/estado ligados a uma ingestão por FK; message, status, progress e metadata registram os detalhes declarados do evento. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: status Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 5 | `progress_pct` | `integer` | não | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Medida percentual; escala e intervalo somente são determinados por constraints ou documentação explícita. Contexto da relação: Eventos de progresso/estado ligados a uma ingestão por FK; message, status, progress e metadata registram os detalhes declarados do evento. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: progress_pct Função: Medida percentual indicada pelo nome; a escala (por exemplo, 0–1 ou 0–100) não é inferida sem constraint ou documentação adicional. Tipo PostgreSQL: integer Nulabilidade: NOT NULL DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 6 | `message` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para message; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Eventos de progresso/estado ligados a uma ingestão por FK; message, status, progress e metadata registram os detalhes declarados do evento. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: message Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 7 | `metadata` | `jsonb` | não | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de metadata; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Eventos de progresso/estado ligados a uma ingestão por FK; message, status, progress e metadata registram os detalhes declarados do evento. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: metadata Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NOT NULL DEFAULT '{}'::jsonb. |
| 8 | `created_at` | `timestamp with time zone` | não | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Eventos de progresso/estado ligados a uma ingestão por FK; message, status, progress e metadata registram os detalhes declarados do evento. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NOT NULL DEFAULT now(). |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| document_ingestion_events_ingestion_id_fkey | FOREIGN KEY | `FOREIGN KEY (ingestion_id) REFERENCES document_ingestions(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |
| document_ingestion_events_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| document_ingestion_events_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX document_ingestion_events_pkey ON public.document_ingestion_events USING btree (id)` |
| idx_ingestion_events_ingestion | btree | ingestion_id, created_at | não | sim |  | `CREATE INDEX idx_ingestion_events_ingestion ON public.document_ingestion_events USING btree (ingestion_id, created_at DESC)` |
| idx_ingestion_events_user | btree | user_id, created_at | não | sim |  | `CREATE INDEX idx_ingestion_events_user ON public.document_ingestion_events USING btree (user_id, created_at DESC)` |


## Policies (RLS)

### `users_read_own_ingestion_events`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(user_id = ( SELECT auth.uid() AS uid))` |
| WITH CHECK |  |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
