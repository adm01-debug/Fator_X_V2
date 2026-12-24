# internal.index_usage_snapshots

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
| usada por views | internal.index_audit_report |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `bigint` | não | `nextval('internal.index_usage_snapshots_id_seq'::regclass)` |  |  |
| 2 | `captured_at` | `timestamp with time zone` | não | `now()` |  |  |
| 3 | `schemaname` | `text` | não |  |  |  |
| 4 | `relname` | `text` | não |  |  |  |
| 5 | `indexrelname` | `text` | não |  |  |  |
| 6 | `idx_scan` | `bigint` | não |  |  |  |
| 7 | `idx_tup_read` | `bigint` | não |  |  |  |
| 8 | `idx_tup_fetch` | `bigint` | não |  |  |  |
| 9 | `index_size_bytes` | `bigint` | não |  |  |  |
| 10 | `table_size_bytes` | `bigint` | não |  |  |  |
| 11 | `is_unique` | `boolean` | não |  |  |  |
| 12 | `is_primary` | `boolean` | não |  |  |  |
| 13 | `is_partial` | `boolean` | não |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| index_usage_snapshots_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_index_usage_snap_captured | btree | captured_at | não | sim |  | `CREATE INDEX idx_index_usage_snap_captured ON internal.index_usage_snapshots USING btree (captured_at DESC)` |
| idx_index_usage_snap_rel | btree | relname, indexrelname, captured_at | não | sim |  | `CREATE INDEX idx_index_usage_snap_rel ON internal.index_usage_snapshots USING btree (relname, indexrelname, captured_at DESC)` |
| index_usage_snapshots_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX index_usage_snapshots_pkey ON internal.index_usage_snapshots USING btree (id)` |


## Policies (RLS)

> ⚠️ RLS **desabilitado** nesta tabela.



## Triggers

_nenhum_


## Grants

_nenhum_
