# internal.db_health_samples

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | não |
| RLS forçado (owner) | não |
| policies | 0 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `bigint` | não | `nextval('internal.db_health_samples_id_seq'::regclass)` |  |  |
| 2 | `captured_at` | `timestamp with time zone` | não | `now()` |  |  |
| 3 | `wal_bytes` | `bigint` | não | `0` |  |  |
| 4 | `connections_used` | `integer` | não | `0` |  |  |
| 5 | `connections_max` | `integer` | não | `0` |  |  |
| 6 | `connections_pct` | `numeric(5,2)` | não | `0` |  |  |
| 7 | `long_running_count` | `integer` | não | `0` |  |  |
| 8 | `top_slow_mean_ms` | `numeric` | não | `0` |  |  |
| 9 | `top_slow_preview` | `text` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| db_health_samples_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| db_health_samples_captured_at_idx | btree | captured_at | não | sim |  | `CREATE INDEX db_health_samples_captured_at_idx ON internal.db_health_samples USING btree (captured_at DESC)` |
| db_health_samples_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX db_health_samples_pkey ON internal.db_health_samples USING btree (id)` |


## Policies (RLS)

> ⚠️ RLS **desabilitado** nesta tabela.



## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
