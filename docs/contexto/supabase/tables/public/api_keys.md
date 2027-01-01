# public.api_keys

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.api_keys
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
api_keys_pkey: PRIMARY KEY (id)

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 6 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de api keys. Contexto da relação: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: api_keys_pkey: PRIMARY KEY (id) |
| 2 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 3 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 4 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 5 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 6 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 7 | `version` | `integer` | sim | `1` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de version; unidade e escala não são presumidas além das constraints. Contexto da relação: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 1. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 8 | `key_prefix` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para key prefix; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: key_prefix Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 9 | `scopes` | `text[]` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo scopes da relação api keys; consultar tipo, default e constraints para interpretar seu domínio. Contexto da relação: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: scopes Função: Lista/array tipado conforme o tipo indicado; a semântica adicional depende do nome e das regras abaixo. Tipo PostgreSQL: text[] Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 10 | `is_active` | `boolean` | sim | `true` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Indicador booleano da condição nomeada; TRUE indica a condição e FALSE sua negação. Contexto da relação: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: is_active Função: Estado lógico do conceito indicado pelo nome: TRUE representa a condição nomeada; FALSE representa sua negação. Tipo PostgreSQL: boolean Nulabilidade: NULL permitido DEFAULT true. |
| 11 | `last_used_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal last used at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: last_used_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 12 | `name` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para name; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: name Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 13 | `hashed_key` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para hashed key; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: hashed_key Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 14 | `key_hash` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para key hash; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Metadados de chaves de API; a tabela não deve ser interpretada como armazenamento de segredo em claro sem confirmar as colunas e aplicação. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: key_hash Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 15 | `created_by` | `uuid` | sim |  |  |  |
| 16 | `expires_at` | `timestamp with time zone` | sim |  |  |  |
| 17 | `rate_limit_tier` | `text` | sim | `'standard'::text` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| api_keys_created_by_fkey | FOREIGN KEY | `FOREIGN KEY (created_by) REFERENCES auth.users(id)` | NO ACTION | NO ACTION | sim |
| api_keys_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| api_keys_created_by_fkey_idx | btree | created_by | não | sim |  | `CREATE INDEX api_keys_created_by_fkey_idx ON public.api_keys USING btree (created_by)` |
| api_keys_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX api_keys_pkey ON public.api_keys USING btree (id)` |
| idx_api_keys_agent_id | btree | agent_id | não | sim |  | `CREATE INDEX idx_api_keys_agent_id ON public.api_keys USING btree (agent_id)` |
| idx_api_keys_hash | btree | key_hash | não | sim |  | `CREATE INDEX idx_api_keys_hash ON public.api_keys USING btree (key_hash)` |


## Policies (RLS)

### `api_keys_insert_so_admin`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | RESTRICTIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `(is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) OR (EXISTS ( SELECT 1    FROM user_roles ur   WHERE ((ur.user_id = ( SELECT auth.uid() AS uid)) AND (ur.workspace_id = api_keys.workspace_id) AND (ur.role_key = 'workspace_admin'::text)))))` |

### `api_keys_member_delete`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = ( SELECT auth.uid() AS uid)) OR is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id))` |
| WITH CHECK |  |

### `api_keys_member_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` |

### `api_keys_member_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids)) OR (user_id = ( SELECT auth.uid() AS uid)))` |
| WITH CHECK |  |

### `api_keys_member_update`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) OR ((workspace_id IS NULL) AND (user_id = auth.uid())))` |

### `api_keys_update_so_admin`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | RESTRICTIVE |
| roles | authenticated |
| USING | `true` |
| WITH CHECK | `((is_active IS FALSE) OR is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) OR (EXISTS ( SELECT 1    FROM user_roles ur   WHERE ((ur.user_id = ( SELECT auth.uid() AS uid)) AND (ur.workspace_id = api_keys.workspace_id) AND (ur.role_key = 'workspace_admin'::text)))))` |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| update_api_keys_updated_at | BEFORE | UPDATE | ROW | enabled | public.update_updated_at_column |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
