# public.workspace_member_emails

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 4 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |
| usada por views | public.workspace_members_directory, public.workspace_members_safe |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `member_id` | `uuid` | não |  |  |  |
| 2 | `workspace_id` | `uuid` | não |  |  |  |
| 3 | `user_id` | `uuid` | não |  |  |  |
| 4 | `email` | `text` | não |  |  |  |
| 5 | `updated_at` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| workspace_member_emails_member_id_fkey | FOREIGN KEY | `FOREIGN KEY (member_id) REFERENCES workspace_members(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |
| workspace_member_emails_pkey | PRIMARY KEY | `PRIMARY KEY (member_id)` |  |  | sim |
| workspace_member_emails_workspace_id_fkey | FOREIGN KEY | `FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_wme_user | btree | user_id | não | sim |  | `CREATE INDEX idx_wme_user ON public.workspace_member_emails USING btree (user_id)` |
| idx_wme_workspace | btree | workspace_id | não | sim |  | `CREATE INDEX idx_wme_workspace ON public.workspace_member_emails USING btree (workspace_id)` |
| workspace_member_emails_pkey | btree | member_id | sim | sim |  | `CREATE UNIQUE INDEX workspace_member_emails_pkey ON public.workspace_member_emails USING btree (member_id)` |


## Policies (RLS)

### `admin deletes emails`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `is_workspace_admin(auth.uid(), workspace_id)` |
| WITH CHECK |  |

### `owner inserts emails`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `((EXISTS ( SELECT 1    FROM workspaces w   WHERE ((w.id = w.workspace_id) AND (w.owner_id = auth.uid())))) OR is_workspace_admin(auth.uid(), workspace_id))` |

### `self or admin reads email`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` |
| WITH CHECK |  |

### `self or admin updates email`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` |
| WITH CHECK | `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
