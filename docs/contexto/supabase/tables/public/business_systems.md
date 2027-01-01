# public.business_systems

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.business_systems
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
business_systems_pkey: PRIMARY KEY (id)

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de business systems. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: business_systems_pkey: PRIMARY KEY (id) |
| 2 | `workspace_id` | `uuid` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL Nenhum DEFAULT declarado. |
| 3 | `name` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para name; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: name Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 4 | `description` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para description; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: description Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 5 | `category` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para category; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: category Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 6 | `criticality` | `text` | sim | `'tier2'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para criticality; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: criticality Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'tier2'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 7 | `status` | `text` | sim | `'active'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para status; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: status Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'active'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 8 | `rto_minutes` | `integer` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Duração/medida em minutos conforme o nome da coluna. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: rto_minutes Função: Duração ou medida expressa em minutos, conforme indicado pelo nome. Tipo PostgreSQL: integer Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 9 | `rpo_minutes` | `integer` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Duração/medida em minutos conforme o nome da coluna. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: rpo_minutes Função: Duração ou medida expressa em minutos, conforme indicado pelo nome. Tipo PostgreSQL: integer Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 10 | `mtpd_hours` | `integer` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Duração/medida em horas conforme o nome da coluna. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: mtpd_hours Função: Duração ou medida expressa em horas, conforme indicado pelo nome. Tipo PostgreSQL: integer Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 11 | `tier` | `integer` | sim | `2` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de tier; unidade e escala não são presumidas além das constraints. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: tier Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 2. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 12 | `owner_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: owner_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 13 | `last_test_date` | `date` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal last test date; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: last_test_date Função: Data de calendário sem componente de horário. Tipo PostgreSQL: date Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 14 | `next_test_date` | `date` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal next test date; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: next_test_date Função: Data de calendário sem componente de horário. Tipo PostgreSQL: date Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 15 | `last_test_result` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para last test result; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: last_test_result Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 16 | `recovery_strategy` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para recovery strategy; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: recovery_strategy Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 17 | `dependencies` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para dependencies; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: dependencies Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 18 | `metadata` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de metadata; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: metadata Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 19 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 20 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Inventário de sistemas de negócio e atributos de criticidade/recuperação, conforme os campos persistidos. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 21 | `last_tested_at` | `timestamp with time zone` | sim |  |  |  |
| 22 | `next_test_due` | `timestamp with time zone` | sim |  |  |  |
| 23 | `created_by` | `uuid` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| business_systems_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.bcp_test_runs | bcp_test_runs_system_id_fkey | system_id | CASCADE |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| business_systems_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX business_systems_pkey ON public.business_systems USING btree (id)` |
| idx_business_systems_criticality | btree | criticality | não | sim |  | `CREATE INDEX idx_business_systems_criticality ON public.business_systems USING btree (criticality)` |
| idx_business_systems_workspace | btree | workspace_id | não | sim |  | `CREATE INDEX idx_business_systems_workspace ON public.business_systems USING btree (workspace_id)` |


## Policies (RLS)

### `business_systems_member_delete`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((owner_id = ( SELECT auth.uid() AS uid)) OR is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id))` |
| WITH CHECK |  |

### `business_systems_member_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `(workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids))` |

### `business_systems_member_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids)) OR (owner_id = ( SELECT auth.uid() AS uid)))` |
| WITH CHECK |  |

### `business_systems_member_update`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((owner_id = ( SELECT auth.uid() AS uid)) OR is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id))` |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids)) OR (owner_id = ( SELECT auth.uid() AS uid)))` |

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
| trg_business_systems_updated | BEFORE | UPDATE | ROW | enabled | public.update_updated_at_column |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
