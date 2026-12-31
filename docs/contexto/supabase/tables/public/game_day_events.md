# public.game_day_events

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Eventos de execução de game day; tipo, ator e horário são armazenados conforme as colunas e FKs.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.game_day_events
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
game_day_events_event_type_check: CHECK (event_type = ANY (ARRAY['fault_injected'::text, 'detection'::text, 'mitigation'::text, 'resolution'::text, 'note'::text]))
game_day_events_game_day_id_fkey: FOREIGN KEY (game_day_id) REFERENCES game_days(id) ON DELETE CASCADE
game_day_events_pkey: PRIMARY KEY (id)

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 2 |
| realtime (publication) | sim |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de game day events. Contexto da relação: Eventos de execução de game day; tipo, ator e horário são armazenados conforme as colunas e FKs. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: game_day_events_pkey: PRIMARY KEY (id) |
| 2 | `game_day_id` | `uuid` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: game_day_events_game_day_id_fkey: FOREIGN KEY (game_day_id) REFERENCES game_days(id) ON DELETE CASCADE Contexto da relação: Eventos de execução de game day; tipo, ator e horário são armazenados conforme as colunas e FKs. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: game_day_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Constraints aplicáveis: game_day_events_game_day_id_fkey: FOREIGN KEY (game_day_id) REFERENCES game_days(id) ON DELETE CASCADE Relacionamento: game_day_events_game_day_id_fkey referencia public.game_days.id. |
| 3 | `event_type` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para event type; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Eventos de execução de game day; tipo, ator e horário são armazenados conforme as colunas e FKs. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: event_type Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Constraints aplicáveis: game_day_events_event_type_check: CHECK (event_type = ANY (ARRAY['fault_injected'::text, 'detection'::text, 'mitigation'::text, 'resolution'::text, 'note'::text])) |
| 4 | `actor_id` | `uuid` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Eventos de execução de game day; tipo, ator e horário são armazenados conforme as colunas e FKs. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: actor_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL Nenhum DEFAULT declarado. |
| 5 | `occurred_at` | `timestamp with time zone` | não | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Eventos de execução de game day; tipo, ator e horário são armazenados conforme as colunas e FKs. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: occurred_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NOT NULL DEFAULT now(). |
| 6 | `description` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para description; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Eventos de execução de game day; tipo, ator e horário são armazenados conforme as colunas e FKs. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: description Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 7 | `metadata` | `jsonb` | não | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de metadata; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Eventos de execução de game day; tipo, ator e horário são armazenados conforme as colunas e FKs. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: metadata Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NOT NULL DEFAULT '{}'::jsonb. |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| game_day_events_event_type_check | CHECK | `CHECK (event_type = ANY (ARRAY['fault_injected'::text, 'detection'::text, 'mitigation'::text, 'resolution'::text, 'note'::text]))` |  |  | sim |
| game_day_events_game_day_id_fkey | FOREIGN KEY | `FOREIGN KEY (game_day_id) REFERENCES game_days(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |
| game_day_events_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| game_day_events_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX game_day_events_pkey ON public.game_day_events USING btree (id)` |
| idx_game_day_events_drill | btree | game_day_id, occurred_at | não | sim |  | `CREATE INDEX idx_game_day_events_drill ON public.game_day_events USING btree (game_day_id, occurred_at)` |


## Policies (RLS)

### `game_day_events_member_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `((actor_id = ( SELECT auth.uid() AS uid)) AND (game_day_id IN ( SELECT game_days.id    FROM game_days   WHERE ((game_days.status = 'running'::text) AND ((game_days.facilitator_id = ( SELECT auth.uid() AS uid)) OR (( SELECT auth.uid() AS uid) = ANY (game_days.participants)) OR is_workspace_admin(( SELECT auth.uid() AS uid), game_days.workspace_id))))))` |

### `game_day_events_member_select`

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
