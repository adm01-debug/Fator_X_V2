# public.game_days

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.game_days
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
game_days_pkey: PRIMARY KEY (id)
game_days_scenario_check: CHECK (scenario = ANY (ARRAY['provider_outage'::text, 'cost_spike'::text, 'db_slowdown'::text, 'auth_failure'::text, 'custom'::text]))
game_days_status_check: CHECK (status = ANY (ARRAY['scheduled'::text, 'running'::text, 'completed'::text, 'aborted'::text]))

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 7 |
| realtime (publication) | sim |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de game days. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: game_days_pkey: PRIMARY KEY (id) |
| 2 | `workspace_id` | `uuid` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL Nenhum DEFAULT declarado. |
| 3 | `title` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para title; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: title Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 4 | `description` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para description; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: description Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 5 | `scenario` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para scenario; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: scenario Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Constraints aplicáveis: game_days_scenario_check: CHECK (scenario = ANY (ARRAY['provider_outage'::text, 'cost_spike'::text, 'db_slowdown'::text, 'auth_failure'::text, 'custom'::text])) |
| 6 | `status` | `text` | não | `'scheduled'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para status; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: status Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL DEFAULT 'scheduled'::text. Constraints aplicáveis: game_days_status_check: CHECK (status = ANY (ARRAY['scheduled'::text, 'running'::text, 'completed'::text, 'aborted'::text])) |
| 7 | `scheduled_at` | `timestamp with time zone` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal scheduled at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: scheduled_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NOT NULL Nenhum DEFAULT declarado. |
| 8 | `started_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: started_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 9 | `ended_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal ended at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: ended_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 10 | `facilitator_id` | `uuid` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: facilitator_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL Nenhum DEFAULT declarado. |
| 11 | `participants` | `uuid[]` | não | `'{}'::uuid[]` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo participants da relação game days; consultar tipo, default e constraints para interpretar seu domínio. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: participants Função: Lista/array tipado conforme o tipo indicado; a semântica adicional depende do nome e das regras abaixo. Tipo PostgreSQL: uuid[] Nulabilidade: NOT NULL DEFAULT '{}'::uuid[]. |
| 12 | `runbook_section` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para runbook section; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: runbook_section Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 13 | `chaos_experiment_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: chaos_experiment_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 14 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 15 | `created_at` | `timestamp with time zone` | não | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NOT NULL DEFAULT now(). |
| 16 | `updated_at` | `timestamp with time zone` | não | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Exercícios de resiliência/tabletop; cenário e status aceitos são delimitados por CHECKs declarados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NOT NULL DEFAULT now(). |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| game_days_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| game_days_scenario_check | CHECK | `CHECK (scenario = ANY (ARRAY['provider_outage'::text, 'cost_spike'::text, 'db_slowdown'::text, 'auth_failure'::text, 'custom'::text]))` |  |  | sim |
| game_days_status_check | CHECK | `CHECK (status = ANY (ARRAY['scheduled'::text, 'running'::text, 'completed'::text, 'aborted'::text]))` |  |  | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.game_day_events | game_day_events_game_day_id_fkey | game_day_id | CASCADE |
| public.game_day_scorecards | game_day_scorecards_game_day_id_fkey | game_day_id | CASCADE |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| game_days_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX game_days_pkey ON public.game_days USING btree (id)` |
| idx_game_days_status | btree | status | não | sim | `(status = ANY (ARRAY['scheduled'::text, 'running'::text]))` | `CREATE INDEX idx_game_days_status ON public.game_days USING btree (status) WHERE (status = ANY (ARRAY['scheduled'::text, 'running'::text]))` |
| idx_game_days_workspace | btree | workspace_id, scheduled_at | não | sim |  | `CREATE INDEX idx_game_days_workspace ON public.game_days USING btree (workspace_id, scheduled_at DESC)` |


## Policies (RLS)

### `game_days_member_delete`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = ( SELECT auth.uid() AS uid)) OR is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id))` |
| WITH CHECK |  |

### `game_days_member_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` |

### `game_days_member_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids)) OR (user_id = ( SELECT auth.uid() AS uid)))` |
| WITH CHECK |  |

### `game_days_member_update`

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
| game_days_updated_at | BEFORE | UPDATE | ROW | enabled | public.update_updated_at_column |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
