# public.webhook_endpoints

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.webhook_endpoints
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
webhook_endpoints_auth_type_check: CHECK (auth_type = ANY (ARRAY['none'::text, 'header'::text, 'hmac_sha256'::text, 'basic'::text, 'bearer'::text, 'api_key'::text]))
webhook_endpoints_path_key: UNIQUE (path)
webhook_endpoints_pkey: PRIMARY KEY (id)
webhook_endpoints_status_check: CHECK (status = ANY (ARRAY['active'::text, 'inactive'::text, 'rate_limited'::text, 'revoked'::text]))
webhook_endpoints_target_type_check: CHECK (target_type = ANY (ARRAY['workflow'::text, 'agent'::text, 'edge_function'::text, 'custom'::text]))
Índices únicos adicionais:
CREATE UNIQUE INDEX webhook_endpoints_path_key ON public.webhook_endpoints USING btree (path)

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
| usada por views | public.webhook_endpoints_public |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de webhook endpoints. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: webhook_endpoints_pkey: PRIMARY KEY (id) |
| 2 | `name` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para name; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: name Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 3 | `description` | `text` | sim | `''::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para description; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: description Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT ''::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 4 | `path` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para path; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: path Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Constraints aplicáveis: webhook_endpoints_path_key: UNIQUE (path) |
| 5 | `secret` | `text` | não | `encode(gen_random_bytes(32), 'hex'::text)` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para secret; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: secret Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL DEFAULT ''::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 6 | `methods` | `text[]` | sim | `ARRAY['POST'::text]` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo methods da relação webhook endpoints; consultar tipo, default e constraints para interpretar seu domínio. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: methods Função: Lista/array tipado conforme o tipo indicado; a semântica adicional depende do nome e das regras abaixo. Tipo PostgreSQL: text[] Nulabilidade: NULL permitido DEFAULT ARRAY['POST'::text]. |
| 7 | `auth_type` | `text` | sim | `'hmac_sha256'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para auth type; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: auth_type Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'hmac_sha256'::text. Constraints aplicáveis: webhook_endpoints_auth_type_check: CHECK (auth_type = ANY (ARRAY['none'::text, 'header'::text, 'hmac_sha256'::text, 'basic'::text, 'bearer'::text, 'api_key'::text])) |
| 8 | `auth_config` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de auth config; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: auth_config Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 9 | `status` | `text` | sim | `'active'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para status; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: status Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'active'::text. Constraints aplicáveis: webhook_endpoints_status_check: CHECK (status = ANY (ARRAY['active'::text, 'inactive'::text, 'rate_limited'::text, 'revoked'::text])) |
| 10 | `target_type` | `text` | não | `'workflow'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para target type; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: target_type Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL DEFAULT 'workflow'::text. Constraints aplicáveis: webhook_endpoints_target_type_check: CHECK (target_type = ANY (ARRAY['workflow'::text, 'agent'::text, 'edge_function'::text, 'custom'::text])) |
| 11 | `target_id` | `text` | não | `''::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: target_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: text Nulabilidade: NOT NULL DEFAULT ''::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 12 | `target_config` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de target config; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: target_config Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 13 | `transform_script` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para transform script; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: transform_script Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 14 | `rate_limit_per_minute` | `integer` | sim | `60` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de rate limit per minute; unidade e escala não são presumidas além das constraints. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: rate_limit_per_minute Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 60. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 15 | `request_count` | `integer` | sim | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de request count; unidade e escala não são presumidas além das constraints. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: request_count Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 16 | `last_triggered_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal last triggered at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: last_triggered_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 17 | `ip_whitelist` | `text[]` | sim | `ARRAY[]::text[]` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo ip whitelist da relação webhook endpoints; consultar tipo, default e constraints para interpretar seu domínio. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: ip_whitelist Função: Lista/array tipado conforme o tipo indicado; a semântica adicional depende do nome e das regras abaixo. Tipo PostgreSQL: text[] Nulabilidade: NULL permitido DEFAULT ARRAY[]::text[]. |
| 18 | `headers_filter` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de headers filter; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: headers_filter Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 19 | `created_by` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo created by da relação webhook endpoints; consultar tipo, default e constraints para interpretar seu domínio. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_by Função: Valor armazenado no tipo indicado. A semântica adicional não está totalmente especificada no catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 20 | `workspace_id` | `uuid` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL Nenhum DEFAULT declarado. |
| 21 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 22 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 23 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Endpoints de webhook, com caminho, autenticação, alvo e limites; UNIQUE/CHECKs declaram unicidade e opções aceitas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 24 | `is_public` | `boolean` | sim | `false` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| webhook_endpoints_auth_type_check | CHECK | `CHECK (auth_type = ANY (ARRAY['none'::text, 'header'::text, 'hmac_sha256'::text, 'basic'::text, 'bearer'::text, 'api_key'::text]))` |  |  | sim |
| webhook_endpoints_path_key | UNIQUE | `UNIQUE (path)` |  |  | sim |
| webhook_endpoints_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| webhook_endpoints_status_check | CHECK | `CHECK (status = ANY (ARRAY['active'::text, 'inactive'::text, 'rate_limited'::text, 'revoked'::text]))` |  |  | sim |
| webhook_endpoints_target_type_check | CHECK | `CHECK (target_type = ANY (ARRAY['workflow'::text, 'agent'::text, 'edge_function'::text, 'custom'::text]))` |  |  | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.webhook_delivery_logs | webhook_delivery_logs_webhook_endpoint_id_fkey | webhook_endpoint_id | CASCADE |
| public.webhook_events | webhook_events_webhook_id_fkey | webhook_id | CASCADE |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_webhook_endpoints_workspace | btree | workspace_id | não | sim |  | `CREATE INDEX idx_webhook_endpoints_workspace ON public.webhook_endpoints USING btree (workspace_id)` |
| idx_webhooks_path | btree | path | não | sim |  | `CREATE INDEX idx_webhooks_path ON public.webhook_endpoints USING btree (path)` |
| idx_webhooks_status | btree | status | não | sim |  | `CREATE INDEX idx_webhooks_status ON public.webhook_endpoints USING btree (status)` |
| webhook_endpoints_path_key | btree | path | sim | sim |  | `CREATE UNIQUE INDEX webhook_endpoints_path_key ON public.webhook_endpoints USING btree (path)` |
| webhook_endpoints_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX webhook_endpoints_pkey ON public.webhook_endpoints USING btree (id)` |


## Policies (RLS)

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

### `webhook_endpoints_member_delete`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = ( SELECT auth.uid() AS uid)) OR is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id))` |
| WITH CHECK |  |

### `webhook_endpoints_member_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` |

### `webhook_endpoints_member_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids)) OR (user_id = ( SELECT auth.uid() AS uid)))` |
| WITH CHECK |  |

### `webhook_endpoints_member_update`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) OR ((workspace_id IS NULL) AND (user_id = auth.uid())))` |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| authenticated | DELETE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |


Grants por coluna:

| coluna | role | privilégios |
|---|---|---|
| auth_config | authenticated | INSERT, SELECT, UPDATE |
| auth_type | authenticated | INSERT, SELECT, UPDATE |
| created_at | authenticated | SELECT |
| created_by | authenticated | INSERT, SELECT |
| description | authenticated | INSERT, SELECT, UPDATE |
| headers_filter | authenticated | INSERT, SELECT, UPDATE |
| id | anon | SELECT |
| id | authenticated | SELECT |
| ip_whitelist | authenticated | INSERT, SELECT, UPDATE |
| is_public | authenticated | SELECT, UPDATE |
| last_triggered_at | authenticated | SELECT |
| methods | authenticated | INSERT, SELECT, UPDATE |
| name | authenticated | INSERT, SELECT, UPDATE |
| path | authenticated | INSERT, SELECT, UPDATE |
| rate_limit_per_minute | authenticated | INSERT, SELECT, UPDATE |
| request_count | authenticated | SELECT |
| secret | authenticated | INSERT |
| status | authenticated | INSERT, SELECT, UPDATE |
| target_config | authenticated | INSERT, SELECT, UPDATE |
| target_id | authenticated | INSERT, SELECT, UPDATE |
| target_type | authenticated | INSERT, SELECT, UPDATE |
| transform_script | authenticated | INSERT, SELECT, UPDATE |
| updated_at | authenticated | SELECT, UPDATE |
| user_id | authenticated | INSERT, SELECT, UPDATE |
| workspace_id | authenticated | INSERT, SELECT, UPDATE |
