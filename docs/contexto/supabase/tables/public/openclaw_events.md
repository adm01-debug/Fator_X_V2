# public.openclaw_events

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


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  |  |
| 2 | `workspace_id` | `uuid` | sim |  |  |  |
| 3 | `kind` | `text` | não |  |  |  |
| 4 | `level` | `text` | não | `'info'::text` |  |  |
| 5 | `source` | `text` | não | `'proxy'::text` |  |  |
| 6 | `payload` | `jsonb` | não | `'{}'::jsonb` |  |  |
| 7 | `created_at` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| openclaw_events_level_check | CHECK | `CHECK (level = ANY (ARRAY['info'::text, 'warn'::text, 'error'::text]))` |  |  | sim |
| openclaw_events_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| openclaw_events_source_check | CHECK | `CHECK (source = ANY (ARRAY['proxy'::text, 'webhook'::text, 'router'::text, 'other'::text]))` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_openclaw_events_kind_created | btree | kind, created_at | não | sim |  | `CREATE INDEX idx_openclaw_events_kind_created ON public.openclaw_events USING btree (kind, created_at DESC)` |
| idx_openclaw_events_wh_nonce | btree | created_at | não | sim | `(kind = 'wh.nonce'::text)` | `CREATE INDEX idx_openclaw_events_wh_nonce ON public.openclaw_events USING btree (created_at DESC) WHERE (kind = 'wh.nonce'::text)` |
| idx_openclaw_events_workspace_created | btree | workspace_id, created_at | não | sim |  | `CREATE INDEX idx_openclaw_events_workspace_created ON public.openclaw_events USING btree (workspace_id, created_at DESC)` |
| openclaw_events_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX openclaw_events_pkey ON public.openclaw_events USING btree (id)` |


## Policies (RLS)

### `Members read own workspace events`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((workspace_id IS NULL) OR (EXISTS ( SELECT 1    FROM workspace_members wm   WHERE ((wm.workspace_id = openclaw_events.workspace_id) AND (wm.user_id = auth.uid())))))` |
| WITH CHECK |  |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
