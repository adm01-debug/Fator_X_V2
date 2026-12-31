# public.pg_net_smoke_runs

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  |  |
| 2 | `run_at` | `timestamp with time zone` | não | `now()` |  |  |
| 3 | `request_id` | `bigint` | sim |  |  |  |
| 4 | `target_url` | `text` | não |  |  |  |
| 5 | `status_code` | `integer` | sim |  |  |  |
| 6 | `error_msg` | `text` | sim |  |  |  |
| 7 | `latency_ms` | `integer` | sim |  |  |  |
| 8 | `succeeded` | `boolean` | não | `false` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| pg_net_smoke_runs_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_pg_net_smoke_runs_run_at | btree | run_at | não | sim |  | `CREATE INDEX idx_pg_net_smoke_runs_run_at ON public.pg_net_smoke_runs USING btree (run_at DESC)` |
| pg_net_smoke_runs_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX pg_net_smoke_runs_pkey ON public.pg_net_smoke_runs USING btree (id)` |


## Policies (RLS)

### `Platform admins can read pg_net smoke runs`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(EXISTS ( SELECT 1    FROM user_roles ur   WHERE ((ur.user_id = auth.uid()) AND (ur.role_key = 'platform_admin'::text))))` |
| WITH CHECK |  |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
