# internal.table_activity_snapshots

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
| usada por views | internal.write_amplification_report |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `bigint` | não | `nextval('internal.table_activity_snapshots_id_seq'::regclass)` |  |  |
| 2 | `captured_at` | `timestamp with time zone` | não | `now()` |  |  |
| 3 | `schemaname` | `text` | não |  |  |  |
| 4 | `relname` | `text` | não |  |  |  |
| 5 | `n_tup_ins` | `bigint` | não |  |  |  |
| 6 | `n_tup_upd` | `bigint` | não |  |  |  |
| 7 | `n_tup_del` | `bigint` | não |  |  |  |
| 8 | `n_tup_hot_upd` | `bigint` | não |  |  |  |
| 9 | `n_live_tup` | `bigint` | não |  |  |  |
| 10 | `n_dead_tup` | `bigint` | não |  |  |  |
| 11 | `table_size_bytes` | `bigint` | não |  |  |  |
| 12 | `indexes_size_bytes` | `bigint` | não |  |  |  |
| 13 | `last_autovacuum` | `timestamp with time zone` | sim |  |  |  |
| 14 | `last_autoanalyze` | `timestamp with time zone` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| table_activity_snapshots_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_table_activity_snap | btree | relname, captured_at | não | sim |  | `CREATE INDEX idx_table_activity_snap ON internal.table_activity_snapshots USING btree (relname, captured_at DESC)` |
| table_activity_snapshots_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX table_activity_snapshots_pkey ON internal.table_activity_snapshots USING btree (id)` |


## Policies (RLS)

> ⚠️ RLS **desabilitado** nesta tabela.



## Triggers

_nenhum_


## Grants

_nenhum_
