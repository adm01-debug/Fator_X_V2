# internal.partitioned_families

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
| 1 | `parent_table` | `text` | não |  |  |  |
| 2 | `partition_prefix` | `text` | não |  |  |  |
| 3 | `retention_days` | `integer` | não |  |  |  |
| 4 | `policy_kind` | `text` | não |  |  |  |
| 5 | `created_at` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| partitioned_families_pkey | PRIMARY KEY | `PRIMARY KEY (parent_table)` |  |  | sim |
| partitioned_families_policy_kind_check | CHECK | `CHECK (policy_kind = ANY (ARRAY['agent_traces'::text, 'workspace_admin'::text, 'service_only'::text]))` |  |  | sim |
| partitioned_families_retention_days_check | CHECK | `CHECK (retention_days >= 1)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| partitioned_families_pkey | btree | parent_table | sim | sim |  | `CREATE UNIQUE INDEX partitioned_families_pkey ON internal.partitioned_families USING btree (parent_table)` |


## Policies (RLS)

> ⚠️ RLS **desabilitado** nesta tabela.



## Triggers

_nenhum_


## Grants

_nenhum_
