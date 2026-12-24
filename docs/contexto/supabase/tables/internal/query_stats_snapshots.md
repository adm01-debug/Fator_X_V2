# internal.query_stats_snapshots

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
| 1 | `id` | `bigint` | não | `nextval('internal.query_stats_snapshots_id_seq'::regclass)` |  |  |
| 2 | `captured_at` | `timestamp with time zone` | não | `now()` |  |  |
| 3 | `queryid` | `bigint` | não |  |  |  |
| 4 | `query_sample` | `text` | não |  |  |  |
| 5 | `calls` | `bigint` | não |  |  |  |
| 6 | `total_exec_ms` | `numeric` | não |  |  |  |
| 7 | `mean_exec_ms` | `numeric` | não |  |  |  |
| 8 | `max_exec_ms` | `numeric` | não |  |  |  |
| 9 | `rows_returned` | `bigint` | não |  |  |  |
| 10 | `shared_blks_hit` | `bigint` | não |  |  |  |
| 11 | `shared_blks_read` | `bigint` | não |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| query_stats_snapshots_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_query_stats_snap_captured | btree | captured_at | não | sim |  | `CREATE INDEX idx_query_stats_snap_captured ON internal.query_stats_snapshots USING btree (captured_at DESC)` |
| idx_query_stats_snap_queryid | btree | queryid, captured_at | não | sim |  | `CREATE INDEX idx_query_stats_snap_queryid ON internal.query_stats_snapshots USING btree (queryid, captured_at DESC)` |
| query_stats_snapshots_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX query_stats_snapshots_pkey ON internal.query_stats_snapshots USING btree (id)` |


## Policies (RLS)

> ⚠️ RLS **desabilitado** nesta tabela.



## Triggers

_nenhum_


## Grants

_nenhum_
