# public.crm_events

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
| 2 | `workspace_id` | `uuid` | não |  |  |  |
| 3 | `event_type` | `text` | não |  |  |  |
| 4 | `entity_type` | `text` | não |  |  |  |
| 5 | `entity_id` | `uuid` | sim |  |  |  |
| 6 | `dedupe_key` | `text` | sim |  |  |  |
| 7 | `payload` | `jsonb` | não | `'{}'::jsonb` |  |  |
| 8 | `actor_id` | `uuid` | sim |  |  |  |
| 9 | `routed_agent_id` | `uuid` | sim |  |  |  |
| 10 | `routing_status` | `text` | não | `'pending'::text` |  |  |
| 11 | `routing_error` | `text` | sim |  |  |  |
| 12 | `trace_id` | `text` | sim |  |  |  |
| 13 | `received_at` | `timestamp with time zone` | não | `now()` |  |  |
| 14 | `processed_at` | `timestamp with time zone` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| crm_events_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| crm_events_routing_status_check | CHECK | `CHECK (routing_status = ANY (ARRAY['pending'::text, 'routed'::text, 'no_route'::text, 'failed'::text]))` |  |  | sim |
| crm_events_workspace_id_fkey | FOREIGN KEY | `FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| crm_events_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX crm_events_pkey ON public.crm_events USING btree (id)` |
| idx_crm_events_dedupe | btree | workspace_id, event_type, dedupe_key | sim | sim | `(dedupe_key IS NOT NULL)` | `CREATE UNIQUE INDEX idx_crm_events_dedupe ON public.crm_events USING btree (workspace_id, event_type, dedupe_key) WHERE (dedupe_key IS NOT NULL)` |
| idx_crm_events_workspace_received | btree | workspace_id, received_at | não | sim |  | `CREATE INDEX idx_crm_events_workspace_received ON public.crm_events USING btree (workspace_id, received_at DESC)` |


## Policies (RLS)

### `crm events readable by members`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(EXISTS ( SELECT 1    FROM workspace_members wm   WHERE ((wm.workspace_id = crm_events.workspace_id) AND (wm.user_id = auth.uid()))))` |
| WITH CHECK |  |

### `crm events service write`

| campo | valor |
|---|---|
| comando | ALL |
| tipo | PERMISSIVE |
| roles | service_role |
| USING | `true` |
| WITH CHECK | `true` |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
