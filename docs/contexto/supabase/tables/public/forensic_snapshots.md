# public.forensic_snapshots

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
| 3 | `execution_id` | `text` | não |  |  |  |
| 4 | `agent_id` | `uuid` | sim |  |  |  |
| 5 | `step_index` | `integer` | não | `0` |  |  |
| 6 | `decision_type` | `text` | não | `'unknown'::text` |  |  |
| 7 | `state_before` | `jsonb` | sim |  |  |  |
| 8 | `state_after` | `jsonb` | sim |  |  |  |
| 9 | `decision_rationale` | `text` | sim |  |  |  |
| 10 | `input_hash` | `text` | sim |  |  |  |
| 11 | `output_hash` | `text` | sim |  |  |  |
| 12 | `chain_hash` | `text` | sim |  |  |  |
| 13 | `previous_hash` | `text` | sim |  |  |  |
| 14 | `metadata` | `jsonb` | não | `'{}'::jsonb` |  |  |
| 15 | `created_at` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| forensic_snapshots_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| forensic_snapshots_workspace_id_fkey | FOREIGN KEY | `FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| forensic_snapshots_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX forensic_snapshots_pkey ON public.forensic_snapshots USING btree (id)` |
| forensic_snapshots_workspace_id_fkey_idx | btree | workspace_id | não | sim |  | `CREATE INDEX forensic_snapshots_workspace_id_fkey_idx ON public.forensic_snapshots USING btree (workspace_id)` |
| idx_forensic_snapshots_created | btree | created_at | não | sim |  | `CREATE INDEX idx_forensic_snapshots_created ON public.forensic_snapshots USING btree (created_at DESC)` |
| idx_forensic_snapshots_execution | btree | execution_id, step_index | não | sim |  | `CREATE INDEX idx_forensic_snapshots_execution ON public.forensic_snapshots USING btree (execution_id, step_index)` |


## Policies (RLS)

### `Members view own workspace forensic snapshots`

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
