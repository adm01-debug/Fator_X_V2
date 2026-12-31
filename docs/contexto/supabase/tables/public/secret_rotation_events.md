# public.secret_rotation_events

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 2 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  |  |
| 2 | `secret_id` | `uuid` | não |  |  |  |
| 3 | `rotated_by` | `uuid` | não |  |  |  |
| 4 | `rotated_at` | `timestamp with time zone` | não | `now()` |  |  |
| 5 | `reason` | `text` | não |  |  |  |
| 6 | `previous_age_days` | `integer` | sim |  |  |  |
| 7 | `notes` | `text` | sim |  |  |  |
| 8 | `created_at` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| secret_rotation_events_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| secret_rotation_events_reason_check | CHECK | `CHECK (reason = ANY (ARRAY['scheduled'::text, 'compromised'::text, 'employee_offboarding'::text, 'manual'::text, 'policy_change'::text]))` |  |  | sim |
| secret_rotation_events_secret_id_fkey | FOREIGN KEY | `FOREIGN KEY (secret_id) REFERENCES managed_secrets(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_secret_rotation_events_secret | btree | secret_id, rotated_at | não | sim |  | `CREATE INDEX idx_secret_rotation_events_secret ON public.secret_rotation_events USING btree (secret_id, rotated_at DESC)` |
| secret_rotation_events_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX secret_rotation_events_pkey ON public.secret_rotation_events USING btree (id)` |


## Policies (RLS)

### `Workspace admins can insert rotation events`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | public |
| USING |  |
| WITH CHECK | `((rotated_by = auth.uid()) AND (secret_id IN ( SELECT managed_secrets.id    FROM managed_secrets   WHERE is_workspace_admin(auth.uid(), managed_secrets.workspace_id))))` |

### `Workspace members can view rotation events`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | public |
| USING | `(secret_id IN ( SELECT managed_secrets.id    FROM managed_secrets   WHERE (managed_secrets.workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids))))` |
| WITH CHECK |  |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| trg_secret_rotation_event | AFTER | INSERT | ROW | enabled | public.handle_secret_rotation_event |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
