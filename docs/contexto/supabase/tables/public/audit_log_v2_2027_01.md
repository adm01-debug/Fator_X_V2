# public.audit_log_v2_2027_01

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 0 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |
| partição de | public.audit_log_v2 |
| bound | `FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00')` |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  |  |
| 2 | `user_id` | `uuid` | sim |  |  |  |
| 3 | `workspace_id` | `uuid` | sim |  |  |  |
| 4 | `action` | `text` | não |  |  |  |
| 5 | `resource_type` | `text` | não |  |  |  |
| 6 | `resource_id` | `text` | sim |  |  |  |
| 7 | `resource_name` | `text` | sim |  |  |  |
| 8 | `reason` | `text` | sim |  |  |  |
| 9 | `status` | `text` | sim | `'success'::text` |  |  |
| 10 | `metadata` | `jsonb` | sim | `'{}'::jsonb` |  |  |
| 11 | `ip_address` | `text` | sim |  |  |  |
| 12 | `user_agent` | `text` | sim |  |  |  |
| 13 | `created_at` | `timestamp with time zone` | não | `now()` |  |  |
| 14 | `entity_id` | `text` | sim |  |  |  |
| 15 | `entity_type` | `text` | sim |  |  |  |
| 16 | `chain_seq` | `bigint` | sim |  |  |  |
| 17 | `prev_hash` | `text` | sim |  |  |  |
| 18 | `row_hash` | `text` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| audit_log_v2_2027_01_pkey | PRIMARY KEY | `PRIMARY KEY (id, created_at)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| audit_log_v2_2027_01_chain_seq_idx | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` | `CREATE INDEX audit_log_v2_2027_01_chain_seq_idx ON public.audit_log_v2_2027_01 USING btree (chain_seq) WHERE (chain_seq IS NOT NULL)` |
| audit_log_v2_2027_01_pkey | btree | id, created_at | sim | sim |  | `CREATE UNIQUE INDEX audit_log_v2_2027_01_pkey ON public.audit_log_v2_2027_01 USING btree (id, created_at)` |


## Policies (RLS)

> ⚠️ RLS habilitado **sem policies**: nenhum acesso via API (anon/authenticated).



## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| trg_audit_log_v2_a_workspace | BEFORE | INSERT | ROW | enabled | public.audit_log_v2_preencher_workspace |
| trg_audit_log_v2_cadeia | BEFORE | INSERT | ROW | enabled | internal.audit_log_v2_encadeia |


## Grants

| role | privilégios |
|---|---|
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
