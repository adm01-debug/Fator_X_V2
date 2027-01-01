# public.ia_credito_pedido_extra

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  |  |
| 2 | `dp_colaborador_id` | `text` | não |  |  |  |
| 3 | `tokens_solicitados` | `bigint` | não |  |  |  |
| 4 | `motivo` | `text` | não |  |  |  |
| 5 | `situacao` | `text` | não | `'pendente'::text` |  |  |
| 6 | `decidido_por` | `uuid` | sim |  |  |  |
| 7 | `decidido_em` | `timestamp with time zone` | sim |  |  |  |
| 8 | `decisao_motivo` | `text` | sim |  |  |  |
| 9 | `lancamento_id` | `uuid` | sim |  |  |  |
| 10 | `criado_em` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| ia_credito_pedido_extra_decidido_por_fkey | FOREIGN KEY | `FOREIGN KEY (decidido_por) REFERENCES auth.users(id)` | NO ACTION | NO ACTION | sim |
| ia_credito_pedido_extra_dp_colaborador_id_fkey | FOREIGN KEY | `FOREIGN KEY (dp_colaborador_id) REFERENCES ia_credito_colaborador(dp_colaborador_id) ON DELETE RESTRICT` | RESTRICT | NO ACTION | sim |
| ia_credito_pedido_extra_lancamento_id_fkey | FOREIGN KEY | `FOREIGN KEY (lancamento_id) REFERENCES ia_credito_lancamento(id)` | NO ACTION | NO ACTION | sim |
| ia_credito_pedido_extra_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| ia_credito_pedido_extra_situacao_check | CHECK | `CHECK (situacao = ANY (ARRAY['pendente'::text, 'aprovado'::text, 'recusado'::text]))` |  |  | sim |
| ia_credito_pedido_extra_tokens_solicitados_check | CHECK | `CHECK (tokens_solicitados > 0)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| ia_credito_pedido_extra_decidido_por_fkey_idx | btree | decidido_por | não | sim |  | `CREATE INDEX ia_credito_pedido_extra_decidido_por_fkey_idx ON public.ia_credito_pedido_extra USING btree (decidido_por)` |
| ia_credito_pedido_extra_dp_colaborador_id_fkey_idx | btree | dp_colaborador_id | não | sim |  | `CREATE INDEX ia_credito_pedido_extra_dp_colaborador_id_fkey_idx ON public.ia_credito_pedido_extra USING btree (dp_colaborador_id)` |
| ia_credito_pedido_extra_lancamento_id_fkey_idx | btree | lancamento_id | não | sim |  | `CREATE INDEX ia_credito_pedido_extra_lancamento_id_fkey_idx ON public.ia_credito_pedido_extra USING btree (lancamento_id)` |
| ia_credito_pedido_extra_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX ia_credito_pedido_extra_pkey ON public.ia_credito_pedido_extra USING btree (id)` |
| ix_ia_credito_pedido_extra_pendente | btree | situacao, criado_em | não | sim |  | `CREATE INDEX ix_ia_credito_pedido_extra_pendente ON public.ia_credito_pedido_extra USING btree (situacao, criado_em DESC)` |


## Policies (RLS)

### `ia_credito_pedido_extra_admin`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `( SELECT ia_credito_ve_painel() AS ia_credito_ve_painel)` |
| WITH CHECK |  |

### `ia_credito_pedido_extra_self`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(EXISTS ( SELECT 1    FROM ia_credito_colaborador c   WHERE ((c.dp_colaborador_id = ia_credito_pedido_extra.dp_colaborador_id) AND (c.user_id = auth.uid()))))` |
| WITH CHECK |  |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| authenticated | REFERENCES, SELECT, TRIGGER |
| service_role | REFERENCES, SELECT, TRIGGER |
