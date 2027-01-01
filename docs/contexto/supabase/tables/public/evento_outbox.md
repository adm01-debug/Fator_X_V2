# public.evento_outbox

> Envelope publicado pelo Fator X (append-only). Uma linha por fato; as entregas ficam em evento_entrega.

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
| 1 | `evento_id` | `uuid` | não |  |  |  |
| 2 | `tipo` | `text` | não |  |  |  |
| 3 | `versao` | `integer` | não | `1` |  |  |
| 4 | `origem` | `text` | sim |  |  |  |
| 5 | `ocorrido_em` | `timestamp with time zone` | não | `now()` |  |  |
| 6 | `ids` | `jsonb` | não | `'{}'::jsonb` |  |  |
| 7 | `dados` | `jsonb` | não | `'{}'::jsonb` |  |  |
| 8 | `publicado_em` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| evento_outbox_pkey | PRIMARY KEY | `PRIMARY KEY (evento_id)` |  |  | sim |
| evento_outbox_tipo_check | CHECK | `CHECK (tipo ~ '^[a-z0-9_]+(\.[a-z0-9_]+)+$'::text)` |  |  | sim |
| evento_outbox_versao_check | CHECK | `CHECK (versao > 0)` |  |  | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.evento_entrega | evento_entrega_evento_id_fkey | evento_id | CASCADE |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| evento_outbox_pkey | btree | evento_id | sim | sim |  | `CREATE UNIQUE INDEX evento_outbox_pkey ON public.evento_outbox USING btree (evento_id)` |
| evento_outbox_tipo_idx | btree | tipo, publicado_em | não | sim |  | `CREATE INDEX evento_outbox_tipo_idx ON public.evento_outbox USING btree (tipo, publicado_em DESC)` |


## Policies (RLS)

### `sem_acesso_pela_api`

| campo | valor |
|---|---|
| comando | ALL |
| tipo | PERMISSIVE |
| roles | anon, authenticated |
| USING | `false` |
| WITH CHECK | `false` |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
