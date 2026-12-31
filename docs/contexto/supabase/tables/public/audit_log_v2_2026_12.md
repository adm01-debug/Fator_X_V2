# public.audit_log_v2_2026_12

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
| partição de | public.audit_log_v2 |
| bound | `FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00')` |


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


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| audit_log_v2_2026_12_pkey | PRIMARY KEY | `PRIMARY KEY (id, created_at)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| audit_log_v2_2026_12_pkey | btree | id, created_at | sim | sim |  | `CREATE UNIQUE INDEX audit_log_v2_2026_12_pkey ON public.audit_log_v2_2026_12 USING btree (id, created_at)` |


## Policies (RLS)

### `Admins only`

| campo | valor |
|---|---|
| comando | ALL |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)` |
| WITH CHECK | `is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)` |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
