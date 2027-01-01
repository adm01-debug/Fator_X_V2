# public.platform_admins

> Quem administra o catalogo global (todos os inquilinos). Escrita so por service_role; nenhuma policy: sem policy, authenticated nao ve nada.

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | sim |
| policies | 1 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `user_id` | `uuid` | não |  |  |  |
| 2 | `granted_by` | `uuid` | sim |  |  |  |
| 3 | `created_at` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| platform_admins_granted_by_fkey | FOREIGN KEY | `FOREIGN KEY (granted_by) REFERENCES auth.users(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |
| platform_admins_pkey | PRIMARY KEY | `PRIMARY KEY (user_id)` |  |  | sim |
| platform_admins_user_id_fkey | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| platform_admins_granted_by_fkey_idx | btree | granted_by | não | sim |  | `CREATE INDEX platform_admins_granted_by_fkey_idx ON public.platform_admins USING btree (granted_by)` |
| platform_admins_pkey | btree | user_id | sim | sim |  | `CREATE UNIQUE INDEX platform_admins_pkey ON public.platform_admins USING btree (user_id)` |


## Policies (RLS)

### `sem_acesso_pela_api`

| campo | valor |
|---|---|
| comando | ALL |
| tipo | PERMISSIVE |
| roles | anon, authenticated |
| USING | `false` |
| WITH CHECK | `false` |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
