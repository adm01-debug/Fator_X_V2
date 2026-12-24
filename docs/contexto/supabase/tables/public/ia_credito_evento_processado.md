# public.ia_credito_evento_processado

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
| 1 | `evento_id` | `text` | não |  |  |  |
| 2 | `tipo` | `text` | não |  |  |  |
| 3 | `efeito` | `jsonb` | não | `'{}'::jsonb` |  |  |
| 4 | `processado_em` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| ia_credito_evento_processado_pkey | PRIMARY KEY | `PRIMARY KEY (evento_id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| ia_credito_evento_processado_pkey | btree | evento_id | sim | sim |  | `CREATE UNIQUE INDEX ia_credito_evento_processado_pkey ON public.ia_credito_evento_processado USING btree (evento_id)` |


## Policies (RLS)

### `ia_credito_evento_processado_nada`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `false` |
| WITH CHECK |  |


## Triggers

_nenhum_


## Grants

_nenhum_
