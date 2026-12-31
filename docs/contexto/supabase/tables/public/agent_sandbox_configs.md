# public.agent_sandbox_configs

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
| 1 | `agent_id` | `uuid` | não |  |  |  |
| 2 | `workspace_id` | `uuid` | não |  |  |  |
| 3 | `config` | `jsonb` | não | `'{}'::jsonb` |  |  |
| 4 | `updated_by` | `uuid` | sim |  |  |  |
| 5 | `updated_at` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| agent_sandbox_configs_agent_id_fkey | FOREIGN KEY | `FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |
| agent_sandbox_configs_config_objeto | CHECK | `CHECK (jsonb_typeof(config) = 'object'::text)` |  |  | sim |
| agent_sandbox_configs_pkey | PRIMARY KEY | `PRIMARY KEY (agent_id)` |  |  | sim |
| agent_sandbox_configs_workspace_id_fkey | FOREIGN KEY | `FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| agent_sandbox_configs_pkey | btree | agent_id | sim | sim |  | `CREATE UNIQUE INDEX agent_sandbox_configs_pkey ON public.agent_sandbox_configs USING btree (agent_id)` |
| agent_sandbox_configs_workspace_idx | btree | workspace_id | não | sim |  | `CREATE INDEX agent_sandbox_configs_workspace_idx ON public.agent_sandbox_configs USING btree (workspace_id)` |


## Policies (RLS)

### `Admins escrevem config de sandbox do agente`

| campo | valor |
|---|---|
| comando | ALL |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)` |
| WITH CHECK | `is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)` |

### `Membros leem config de sandbox do agente`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(EXISTS ( SELECT 1    FROM workspace_members wm   WHERE ((wm.workspace_id = agent_sandbox_configs.workspace_id) AND (wm.user_id = ( SELECT auth.uid() AS uid)))))` |
| WITH CHECK |  |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| agent_sandbox_configs_workspace | BEFORE | INSERT OR UPDATE | ROW | enabled | internal.agent_sandbox_config_workspace |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
