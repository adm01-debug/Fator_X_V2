# internal.detector_slo_state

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
| 1 | `job_name` | `text` | não |  |  |  |
| 2 | `consecutive_failures` | `integer` | não | `0` |  |  |
| 3 | `last_alerted_at` | `timestamp with time zone` | sim |  |  |  |
| 4 | `last_checked_at` | `timestamp with time zone` | não | `now()` |  |  |
| 5 | `updated_at` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| detector_slo_state_pkey | PRIMARY KEY | `PRIMARY KEY (job_name)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| detector_slo_state_pkey | btree | job_name | sim | sim |  | `CREATE UNIQUE INDEX detector_slo_state_pkey ON internal.detector_slo_state USING btree (job_name)` |


## Policies (RLS)

> ⚠️ RLS **desabilitado** nesta tabela.



## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
