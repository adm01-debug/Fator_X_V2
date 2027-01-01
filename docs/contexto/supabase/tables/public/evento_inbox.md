# public.evento_inbox

> Caixa de entrada da malha de eventos (kit promo-tarefas). Só service_role grava, via public.eventos_receber. As ações por tipo (cota de IA) entram na migration da carteira de créditos.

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
| 1 | `evento_id` | `uuid` | não |  |  |  |
| 2 | `tipo` | `text` | não |  |  |  |
| 3 | `origem` | `text` | sim |  |  |  |
| 4 | `ocorrido_em` | `timestamp with time zone` | sim |  |  |  |
| 5 | `ids` | `jsonb` | não | `'{}'::jsonb` |  |  |
| 6 | `dados` | `jsonb` | não | `'{}'::jsonb` |  |  |
| 7 | `recebido_em` | `timestamp with time zone` | não | `now()` |  |  |
| 8 | `processado_em` | `timestamp with time zone` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| evento_inbox_pkey | PRIMARY KEY | `PRIMARY KEY (evento_id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| evento_inbox_pkey | btree | evento_id | sim | sim |  | `CREATE UNIQUE INDEX evento_inbox_pkey ON public.evento_inbox USING btree (evento_id)` |
| evento_inbox_tipo_idx | btree | tipo, recebido_em | não | sim |  | `CREATE INDEX evento_inbox_tipo_idx ON public.evento_inbox USING btree (tipo, recebido_em)` |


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
