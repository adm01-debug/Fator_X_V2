# public.edge_invocations

> Uma linha por invocacao de edge function (telemetria de SLO). Retencao 90 dias.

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
| usada por views | public.edge_function_slo |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `bigint` | não |  | a |  |
| 2 | `function_name` | `text` | não |  |  |  |
| 3 | `ok` | `boolean` | não | `true` |  |  |
| 4 | `status_code` | `integer` | sim |  |  |  |
| 5 | `latency_ms` | `integer` | sim |  |  |  |
| 6 | `workspace_id` | `uuid` | sim |  |  |  |
| 7 | `user_id` | `uuid` | sim |  |  |  |
| 8 | `agent_id` | `uuid` | sim |  |  |  |
| 9 | `trace_id` | `text` | sim |  |  |  |
| 10 | `error_message` | `text` | sim |  |  |  |
| 11 | `created_at` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| edge_invocations_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| edge_invocations_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX edge_invocations_pkey ON public.edge_invocations USING btree (id)` |
| idx_edge_invocations_falhas | btree | function_name, created_at | não | sim | `(ok IS FALSE)` | `CREATE INDEX idx_edge_invocations_falhas ON public.edge_invocations USING btree (function_name, created_at DESC) WHERE (ok IS FALSE)` |
| idx_edge_invocations_fn_created | btree | function_name, created_at | não | sim |  | `CREATE INDEX idx_edge_invocations_fn_created ON public.edge_invocations USING btree (function_name, created_at DESC)` |
| idx_edge_invocations_user_created | btree | user_id, created_at | não | sim |  | `CREATE INDEX idx_edge_invocations_user_created ON public.edge_invocations USING btree (user_id, created_at DESC)` |


## Policies (RLS)

### `edge_invocations do proprio usuario`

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
| authenticated | SELECT |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
