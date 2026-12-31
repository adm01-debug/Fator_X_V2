# public.game_day_scorecards

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Avaliações/scorecards de game day; score é restringido ao intervalo definido pela constraint.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.game_day_scorecards
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
game_day_scorecards_game_day_id_fkey: FOREIGN KEY (game_day_id) REFERENCES game_days(id) ON DELETE CASCADE
game_day_scorecards_game_day_id_key: UNIQUE (game_day_id)
game_day_scorecards_pkey: PRIMARY KEY (id)
game_day_scorecards_score_check: CHECK (score >= 1 AND score <= 10)
Índices únicos adicionais:
CREATE UNIQUE INDEX game_day_scorecards_game_day_id_key ON public.game_day_scorecards USING btree (game_day_id)

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 2 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de game day scorecards. Contexto da relação: Avaliações/scorecards de game day; score é restringido ao intervalo definido pela constraint. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: game_day_scorecards_pkey: PRIMARY KEY (id) |
| 2 | `game_day_id` | `uuid` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: game_day_scorecards_game_day_id_fkey: FOREIGN KEY (game_day_id) REFERENCES game_days(id) ON DELETE CASCADE Contexto da relação: Avaliações/scorecards de game day; score é restringido ao intervalo definido pela constraint. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: game_day_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Constraints aplicáveis: game_day_scorecards_game_day_id_fkey: FOREIGN KEY (game_day_id) REFERENCES game_days(id) ON DELETE CASCADE game_day_scorecards_game_day_id_key: UNIQUE (game_day_id) Relacionamento: game_day_scorecards_game_day_id_fkey referencia public.game_days.id. |
| 3 | `mttr_seconds` | `integer` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Duração/medida em segundos conforme o nome da coluna. Contexto da relação: Avaliações/scorecards de game day; score é restringido ao intervalo definido pela constraint. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: mttr_seconds Função: Duração ou medida expressa em segundos, conforme indicado pelo nome. Tipo PostgreSQL: integer Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 4 | `mttd_seconds` | `integer` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Duração/medida em segundos conforme o nome da coluna. Contexto da relação: Avaliações/scorecards de game day; score é restringido ao intervalo definido pela constraint. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: mttd_seconds Função: Duração ou medida expressa em segundos, conforme indicado pelo nome. Tipo PostgreSQL: integer Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 5 | `runbook_followed` | `boolean` | não | `true` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Indicador lógico de runbook followed; a regra de negócio depende do consumidor. Contexto da relação: Avaliações/scorecards de game day; score é restringido ao intervalo definido pela constraint. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: runbook_followed Função: Estado lógico do conceito indicado pelo nome: TRUE representa a condição nomeada; FALSE representa sua negação. Tipo PostgreSQL: boolean Nulabilidade: NOT NULL DEFAULT true. |
| 6 | `gaps_found` | `text[]` | não | `'{}'::text[]` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo gaps found da relação game day scorecards; consultar tipo, default e constraints para interpretar seu domínio. Contexto da relação: Avaliações/scorecards de game day; score é restringido ao intervalo definido pela constraint. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: gaps_found Função: Lista/array tipado conforme o tipo indicado; a semântica adicional depende do nome e das regras abaixo. Tipo PostgreSQL: text[] Nulabilidade: NOT NULL DEFAULT '{}'::text[]. |
| 7 | `score` | `integer` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de score; unidade e escala não são presumidas além das constraints. Contexto da relação: Avaliações/scorecards de game day; score é restringido ao intervalo definido pela constraint. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: score Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: game_day_scorecards_score_check: CHECK (score >= 1 AND score <= 10) |
| 8 | `retrospective_notes` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para retrospective notes; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Avaliações/scorecards de game day; score é restringido ao intervalo definido pela constraint. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: retrospective_notes Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 9 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Avaliações/scorecards de game day; score é restringido ao intervalo definido pela constraint. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 10 | `created_at` | `timestamp with time zone` | não | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Avaliações/scorecards de game day; score é restringido ao intervalo definido pela constraint. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NOT NULL DEFAULT now(). |
| 11 | `created_by` | `uuid` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo created by da relação game day scorecards; consultar tipo, default e constraints para interpretar seu domínio. Contexto da relação: Avaliações/scorecards de game day; score é restringido ao intervalo definido pela constraint. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_by Função: Valor armazenado no tipo indicado. A semântica adicional não está totalmente especificada no catálogo. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL Nenhum DEFAULT declarado. |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| game_day_scorecards_game_day_id_fkey | FOREIGN KEY | `FOREIGN KEY (game_day_id) REFERENCES game_days(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |
| game_day_scorecards_game_day_id_key | UNIQUE | `UNIQUE (game_day_id)` |  |  | sim |
| game_day_scorecards_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| game_day_scorecards_score_check | CHECK | `CHECK (score >= 1 AND score <= 10)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| game_day_scorecards_game_day_id_key | btree | game_day_id | sim | sim |  | `CREATE UNIQUE INDEX game_day_scorecards_game_day_id_key ON public.game_day_scorecards USING btree (game_day_id)` |
| game_day_scorecards_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX game_day_scorecards_pkey ON public.game_day_scorecards USING btree (id)` |


## Policies (RLS)

### `game_day_scorecards_member_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `((created_by = ( SELECT auth.uid() AS uid)) AND (game_day_id IN ( SELECT game_days.id    FROM game_days   WHERE ((game_days.facilitator_id = ( SELECT auth.uid() AS uid)) OR is_workspace_admin(( SELECT auth.uid() AS uid), game_days.workspace_id)))))` |

### `game_day_scorecards_member_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(game_day_id IN ( SELECT game_days.id    FROM game_days   WHERE (game_days.workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids))))` |
| WITH CHECK |  |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
