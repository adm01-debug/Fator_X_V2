# public.ia_parametro_estado

> E766: os parâmetros nascem desligados. Ligar exige gestor_ti e motivo. Desligado, ia_parametro_vigente devolve NULL e quem chama usa o padrão embutido. Sem leitura direta: usa ia_parametro_vigente.

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 0 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `boolean` | não | `true` |  |  |
| 2 | `para_ligar_em` | `timestamp with time zone` | sim |  |  |  |
| 3 | `ligado_por` | `uuid` | sim |  |  |  |
| 4 | `motivo` | `text` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| ia_parametro_estado_id_check | CHECK | `CHECK (id)` |  |  | sim |
| ia_parametro_estado_ligado_por_fkey | FOREIGN KEY | `FOREIGN KEY (ligado_por) REFERENCES auth.users(id)` | NO ACTION | NO ACTION | sim |
| ia_parametro_estado_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| ia_parametro_estado_ligado_por_fkey_idx | btree | ligado_por | não | sim |  | `CREATE INDEX ia_parametro_estado_ligado_por_fkey_idx ON public.ia_parametro_estado USING btree (ligado_por)` |
| ia_parametro_estado_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX ia_parametro_estado_pkey ON public.ia_parametro_estado USING btree (id)` |


## Policies (RLS)

> ⚠️ RLS habilitado **sem policies**: nenhum acesso via API (anon/authenticated).



## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
