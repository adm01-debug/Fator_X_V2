# public.rate_limit_entries

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Contadores/janelas de rate limiting; identificador e timestamp são únicos conforme constraint declarada.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.rate_limit_entries
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
rate_limit_entries_pkey: PRIMARY KEY (id)
rate_limit_entries_unique: UNIQUE (identifier, timestamp_ms)
Índices únicos adicionais:
CREATE UNIQUE INDEX rate_limit_entries_unique ON public.rate_limit_entries USING btree (identifier, timestamp_ms)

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de rate limit entries. Contexto da relação: Contadores/janelas de rate limiting; identificador e timestamp são únicos conforme constraint declarada. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: rate_limit_entries_pkey: PRIMARY KEY (id) |
| 2 | `identifier` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para identifier; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Contadores/janelas de rate limiting; identificador e timestamp são únicos conforme constraint declarada. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: identifier Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Constraints aplicáveis: rate_limit_entries_unique: UNIQUE (identifier, timestamp_ms) |
| 3 | `timestamp_ms` | `bigint` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Duração/medida em milissegundos conforme o nome da coluna. Contexto da relação: Contadores/janelas de rate limiting; identificador e timestamp são únicos conforme constraint declarada. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: timestamp_ms Função: Duração ou medida expressa em milissegundos, conforme indicado pelo nome. Tipo PostgreSQL: bigint Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Constraints aplicáveis: rate_limit_entries_unique: UNIQUE (identifier, timestamp_ms) |
| 4 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Contadores/janelas de rate limiting; identificador e timestamp são únicos conforme constraint declarada. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| rate_limit_entries_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| rate_limit_entries_unique | UNIQUE | `UNIQUE (identifier, timestamp_ms)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_rate_limit_entries_id_ts | btree | identifier, timestamp_ms | não | sim |  | `CREATE INDEX idx_rate_limit_entries_id_ts ON public.rate_limit_entries USING btree (identifier, timestamp_ms DESC)` |
| idx_rate_limit_entries_identifier | btree | identifier | não | sim |  | `CREATE INDEX idx_rate_limit_entries_identifier ON public.rate_limit_entries USING btree (identifier)` |
| idx_rate_limit_entries_timestamp | btree | timestamp_ms | não | sim |  | `CREATE INDEX idx_rate_limit_entries_timestamp ON public.rate_limit_entries USING btree (timestamp_ms)` |
| rate_limit_entries_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX rate_limit_entries_pkey ON public.rate_limit_entries USING btree (id)` |
| rate_limit_entries_unique | btree | identifier, timestamp_ms | sim | sim |  | `CREATE UNIQUE INDEX rate_limit_entries_unique ON public.rate_limit_entries USING btree (identifier, timestamp_ms)` |


## Policies (RLS)

### `rate_limit_entries_no_direct_access`

| campo | valor |
|---|---|
| comando | ALL |
| tipo | PERMISSIVE |
| roles | public |
| USING | `false` |
| WITH CHECK |  |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
