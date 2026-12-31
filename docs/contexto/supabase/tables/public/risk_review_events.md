# public.risk_review_events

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
| 2 | `risk_id` | `uuid` | não |  |  |  |
| 3 | `reviewed_by` | `uuid` | não |  |  |  |
| 4 | `reviewed_at` | `timestamp with time zone` | não | `now()` |  |  |
| 5 | `previous_residual_score` | `integer` | sim |  |  |  |
| 6 | `new_residual_score` | `integer` | sim |  |  |  |
| 7 | `notes` | `text` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| risk_review_events_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| risk_review_events_risk_id_fkey | FOREIGN KEY | `FOREIGN KEY (risk_id) REFERENCES risk_register(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_risk_reviews_risk | btree | risk_id, reviewed_at | não | sim |  | `CREATE INDEX idx_risk_reviews_risk ON public.risk_review_events USING btree (risk_id, reviewed_at DESC)` |
| risk_review_events_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX risk_review_events_pkey ON public.risk_review_events USING btree (id)` |


## Policies (RLS)

### `Admins insert reviews`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | public |
| USING |  |
| WITH CHECK | `(risk_id IN ( SELECT risk_register.id    FROM risk_register   WHERE is_workspace_admin(auth.uid(), risk_register.workspace_id)))` |

### `Members view reviews`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | public |
| USING | `(risk_id IN ( SELECT risk_register.id    FROM risk_register   WHERE (risk_register.workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids))))` |
| WITH CHECK |  |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| trg_risk_review_event | AFTER | INSERT | ROW | enabled | public.handle_risk_review_event |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
