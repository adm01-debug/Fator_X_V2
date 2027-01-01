# public.evento_destino

> Quem recebe evento do Fator X: nome -> URL https e nome da env do segredo HMAC. Vazia ate o dono cadastrar.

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
| 1 | `destino` | `text` | não |  |  |  |
| 2 | `url` | `text` | não |  |  |  |
| 3 | `segredo_env` | `text` | não |  |  |  |
| 4 | `ativo` | `boolean` | não | `true` |  |  |
| 5 | `criado_em` | `timestamp with time zone` | não | `now()` |  |  |
| 6 | `atualizado_em` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| evento_destino_destino_check | CHECK | `CHECK (destino ~ '^[a-z0-9][a-z0-9._-]*$'::text)` |  |  | sim |
| evento_destino_pkey | PRIMARY KEY | `PRIMARY KEY (destino)` |  |  | sim |
| evento_destino_segredo_env_check | CHECK | `CHECK (segredo_env ~ '^[A-Z][A-Z0-9_]*$'::text)` |  |  | sim |
| evento_destino_url_check | CHECK | `CHECK (url ~ '^https://'::text)` |  |  | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.evento_entrega | evento_entrega_destino_fkey | destino | CASCADE |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| evento_destino_pkey | btree | destino | sim | sim |  | `CREATE UNIQUE INDEX evento_destino_pkey ON public.evento_destino USING btree (destino)` |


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
