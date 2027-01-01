# public.budget_events

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 1 |
| realtime (publication) | sim |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  |  |
| 2 | `workspace_id` | `uuid` | não |  |  |  |
| 3 | `event_type` | `text` | não |  |  |  |
| 4 | `period` | `text` | não |  |  |  |
| 5 | `period_spend_usd` | `numeric(12,4)` | não | `0` |  |  |
| 6 | `period_limit_usd` | `numeric(12,2)` | não | `0` |  |  |
| 7 | `pct_used` | `numeric(6,2)` | não | `0` |  |  |
| 8 | `triggered_at` | `timestamp with time zone` | não | `now()` |  |  |
| 9 | `metadata` | `jsonb` | não | `'{}'::jsonb` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| budget_events_event_type_check | CHECK | `CHECK (event_type = ANY (ARRAY['soft_warning'::text, 'hard_block'::text, 'agent_paused'::text, 'reset'::text]))` |  |  | sim |
| budget_events_period_check | CHECK | `CHECK (period = ANY (ARRAY['daily'::text, 'monthly'::text]))` |  |  | sim |
| budget_events_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| budget_events_workspace_id_fkey | FOREIGN KEY | `FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| budget_events_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX budget_events_pkey ON public.budget_events USING btree (id)` |
| idx_budget_events_type | btree | event_type | não | sim |  | `CREATE INDEX idx_budget_events_type ON public.budget_events USING btree (event_type)` |
| idx_budget_events_workspace_time | btree | workspace_id, triggered_at | não | sim |  | `CREATE INDEX idx_budget_events_workspace_time ON public.budget_events USING btree (workspace_id, triggered_at DESC)` |


## Policies (RLS)

### `Members can view budget events`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids))` |
| WITH CHECK |  |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
