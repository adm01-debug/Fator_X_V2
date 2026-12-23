# internal.query_perf_baseline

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
| 1 | `queryid` | `bigint` | não |  |  |  |
| 2 | `query_sample` | `text` | não |  |  |  |
| 3 | `calls` | `bigint` | não |  |  |  |
| 4 | `total_exec_ms` | `numeric` | não |  |  |  |
| 5 | `mean_exec_ms` | `numeric` | não |  |  |  |
| 6 | `stddev_exec_ms` | `numeric` | não |  |  |  |
| 7 | `rows_returned` | `bigint` | não |  |  |  |
| 8 | `captured_at` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| query_perf_baseline_pkey | PRIMARY KEY | `PRIMARY KEY (queryid)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| query_perf_baseline_pkey | btree | queryid | sim | sim |  | `CREATE UNIQUE INDEX query_perf_baseline_pkey ON internal.query_perf_baseline USING btree (queryid)` |


## Policies (RLS)

> ⚠️ RLS **desabilitado** nesta tabela.



## Triggers

_nenhum_


## Grants

_nenhum_
