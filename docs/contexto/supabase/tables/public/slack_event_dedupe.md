# public.slack_event_dedupe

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
| 1 | `event_id` | `text` | não |  |  |  |
| 2 | `event_type` | `text` | não |  |  |  |
| 3 | `team_id` | `text` | não |  |  |  |
| 4 | `received_at` | `timestamp with time zone` | não | `now()` |  |  |
| 5 | `expires_at` | `timestamp with time zone` | não | `(now() + '24:00:00'::interval)` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| slack_event_dedupe_pkey | PRIMARY KEY | `PRIMARY KEY (event_id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_slack_event_dedupe_expires | btree | expires_at | não | sim |  | `CREATE INDEX idx_slack_event_dedupe_expires ON public.slack_event_dedupe USING btree (expires_at)` |
| slack_event_dedupe_pkey | btree | event_id | sim | sim |  | `CREATE UNIQUE INDEX slack_event_dedupe_pkey ON public.slack_event_dedupe USING btree (event_id)` |


## Policies (RLS)

### `Admins inspect slack event dedupe`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(EXISTS ( SELECT 1    FROM user_roles ur   WHERE ((ur.user_id = auth.uid()) AND (ur.role_key = ANY (ARRAY['admin'::text, 'owner'::text])))))` |
| WITH CHECK |  |

### `service_role only dedupe`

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
