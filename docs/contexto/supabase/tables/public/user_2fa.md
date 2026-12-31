# public.user_2fa

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Configuração de autenticação de dois fatores por usuário; contém campos de estado e credenciais sensíveis conforme as colunas declaradas.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.user_2fa
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
user_2fa_pkey: PRIMARY KEY (id)
user_2fa_user_id_key: UNIQUE (user_id)
Índices únicos adicionais:
CREATE UNIQUE INDEX user_2fa_user_id_key ON public.user_2fa USING btree (user_id)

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de user 2fa. Contexto da relação: Configuração de autenticação de dois fatores por usuário; contém campos de estado e credenciais sensíveis conforme as colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: user_2fa_pkey: PRIMARY KEY (id) |
| 2 | `user_id` | `uuid` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Configuração de autenticação de dois fatores por usuário; contém campos de estado e credenciais sensíveis conforme as colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Constraints aplicáveis: user_2fa_user_id_key: UNIQUE (user_id) |
| 3 | `enabled` | `boolean` | sim | `false` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Indicador lógico de enabled; a regra de negócio depende do consumidor. Contexto da relação: Configuração de autenticação de dois fatores por usuário; contém campos de estado e credenciais sensíveis conforme as colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: enabled Função: Estado lógico do conceito indicado pelo nome: TRUE representa a condição nomeada; FALSE representa sua negação. Tipo PostgreSQL: boolean Nulabilidade: NULL permitido DEFAULT false. |
| 4 | `secret` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para secret; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Configuração de autenticação de dois fatores por usuário; contém campos de estado e credenciais sensíveis conforme as colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: secret Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 5 | `backup_codes` | `text[]` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo backup codes da relação user 2fa; consultar tipo, default e constraints para interpretar seu domínio. Contexto da relação: Configuração de autenticação de dois fatores por usuário; contém campos de estado e credenciais sensíveis conforme as colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: backup_codes Função: Lista/array tipado conforme o tipo indicado; a semântica adicional depende do nome e das regras abaixo. Tipo PostgreSQL: text[] Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 6 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Configuração de autenticação de dois fatores por usuário; contém campos de estado e credenciais sensíveis conforme as colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 7 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Configuração de autenticação de dois fatores por usuário; contém campos de estado e credenciais sensíveis conforme as colunas declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 8 | `last_verified_at` | `timestamp with time zone` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| user_2fa_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| user_2fa_user_id_key | UNIQUE | `UNIQUE (user_id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| user_2fa_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX user_2fa_pkey ON public.user_2fa USING btree (id)` |
| user_2fa_user_id_key | btree | user_id | sim | sim |  | `CREATE UNIQUE INDEX user_2fa_user_id_key ON public.user_2fa USING btree (user_id)` |


## Policies (RLS)

### `user_2fa_own_delete`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(user_id = ( SELECT auth.uid() AS uid))` |
| WITH CHECK |  |

### `user_2fa_own_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `(user_id = ( SELECT auth.uid() AS uid))` |

### `user_2fa_own_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(user_id = ( SELECT auth.uid() AS uid))` |
| WITH CHECK |  |

### `user_2fa_own_update`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(user_id = ( SELECT auth.uid() AS uid))` |
| WITH CHECK | `(user_id = ( SELECT auth.uid() AS uid))` |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| update_user_2fa_updated_at | BEFORE | UPDATE | ROW | enabled | public.update_updated_at_column |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
