# public.audit_log_v2

| propriedade | valor |
|---|---|
| tipo | partitioned |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 1 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |
| chave de partição | `RANGE (created_at)` |
| usada por views | public.audit_log_safe |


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
| audit_log_v2_pkey | PRIMARY KEY | `PRIMARY KEY (id, created_at)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| audit_log_v2_pkey | btree | id, created_at | sim | sim |  | `CREATE UNIQUE INDEX audit_log_v2_pkey ON ONLY public.audit_log_v2 USING btree (id, created_at)` |
| idx_audit_log_v2_chain | btree | chain_seq | não | sim | `(chain_seq IS NOT NULL)` | `CREATE INDEX idx_audit_log_v2_chain ON ONLY public.audit_log_v2 USING btree (chain_seq) WHERE (chain_seq IS NOT NULL)` |


## Policies (RLS)

### `Admins can view audit logs`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) AND ((COALESCE(entity_type, ''::text) <> ALL (ARRAY['workspace_secrets'::text, 'deploy_connections'::text])) OR (EXISTS ( SELECT 1    FROM workspaces w   WHERE ((w.id = audit_log_v2.workspace_id) AND (w.owner_id = ( SELECT auth.uid() AS uid)))))))` |
| WITH CHECK |  |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| trg_audit_log_v2_a_workspace | BEFORE | INSERT | ROW | enabled | public.audit_log_v2_preencher_workspace |
| trg_audit_log_v2_cadeia | BEFORE | INSERT | ROW | enabled | internal.audit_log_v2_encadeia |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
