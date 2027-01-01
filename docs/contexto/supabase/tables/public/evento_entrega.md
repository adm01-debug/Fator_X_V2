# public.evento_entrega

> Uma linha por (evento, destino). `em_voo_ate` e o travao do despachante: venceu, volta para a fila.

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
| usada por views | public.evento_fila_saude |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `evento_id` | `uuid` | não |  |  |  |
| 2 | `destino` | `text` | não |  |  |  |
| 3 | `status` | `text` | não | `'pendente'::text` |  |  |
| 4 | `tentativas` | `integer` | não | `0` |  |  |
| 5 | `max_tentativas` | `integer` | não | `8` |  |  |
| 6 | `proxima_em` | `timestamp with time zone` | não | `now()` |  |  |
| 7 | `em_voo_ate` | `timestamp with time zone` | sim |  |  |  |
| 8 | `ultimo_erro` | `text` | sim |  |  |  |
| 9 | `criado_em` | `timestamp with time zone` | não | `now()` |  |  |
| 10 | `atualizado_em` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| evento_entrega_destino_fkey | FOREIGN KEY | `FOREIGN KEY (destino) REFERENCES evento_destino(destino) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |
| evento_entrega_evento_id_fkey | FOREIGN KEY | `FOREIGN KEY (evento_id) REFERENCES evento_outbox(evento_id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |
| evento_entrega_max_tentativas_check | CHECK | `CHECK (max_tentativas > 0)` |  |  | sim |
| evento_entrega_pkey | PRIMARY KEY | `PRIMARY KEY (evento_id, destino)` |  |  | sim |
| evento_entrega_status_check | CHECK | `CHECK (status = ANY (ARRAY['pendente'::text, 'entregue'::text, 'falha'::text, 'morto'::text]))` |  |  | sim |
| evento_entrega_tentativas_check | CHECK | `CHECK (tentativas >= 0)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| evento_entrega_destino_fkey_idx | btree | destino | não | sim |  | `CREATE INDEX evento_entrega_destino_fkey_idx ON public.evento_entrega USING btree (destino)` |
| evento_entrega_pkey | btree | evento_id, destino | sim | sim |  | `CREATE UNIQUE INDEX evento_entrega_pkey ON public.evento_entrega USING btree (evento_id, destino)` |
| evento_entrega_pronta_idx | btree | proxima_em | não | sim | `(status = ANY (ARRAY['pendente'::text, 'falha'::text]))` | `CREATE INDEX evento_entrega_pronta_idx ON public.evento_entrega USING btree (proxima_em) WHERE (status = ANY (ARRAY['pendente'::text, 'falha'::text]))` |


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
