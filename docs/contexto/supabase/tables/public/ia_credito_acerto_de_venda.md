# public.ia_credito_acerto_de_venda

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
| 2 | `pedido_id` | `text` | não |  |  |  |
| 3 | `papel` | `text` | não |  |  |  |
| 4 | `dp_colaborador_id` | `text` | não |  |  |  |
| 5 | `acerto` | `bigint` | não |  |  |  |
| 6 | `lancado` | `bigint` | não |  |  |  |
| 7 | `criado_em` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| ia_credito_acerto_de_venda_dp_colaborador_id_fkey | FOREIGN KEY | `FOREIGN KEY (dp_colaborador_id) REFERENCES ia_credito_colaborador(dp_colaborador_id)` | NO ACTION | NO ACTION | sim |
| ia_credito_acerto_de_venda_evento_id_fkey | FOREIGN KEY | `FOREIGN KEY (evento_id) REFERENCES ia_credito_evento_processado(evento_id)` | NO ACTION | NO ACTION | sim |
| ia_credito_acerto_de_venda_papel_check | CHECK | `CHECK (papel = ANY (ARRAY['closer'::text, 'sdr'::text]))` |  |  | sim |
| ia_credito_acerto_de_venda_pkey | PRIMARY KEY | `PRIMARY KEY (evento_id, papel)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| ia_credito_acerto_de_venda_dp_colaborador_id_fkey_idx | btree | dp_colaborador_id | não | sim |  | `CREATE INDEX ia_credito_acerto_de_venda_dp_colaborador_id_fkey_idx ON public.ia_credito_acerto_de_venda USING btree (dp_colaborador_id)` |
| ia_credito_acerto_de_venda_pkey | btree | evento_id, papel | sim | sim |  | `CREATE UNIQUE INDEX ia_credito_acerto_de_venda_pkey ON public.ia_credito_acerto_de_venda USING btree (evento_id, papel)` |
| ix_ia_credito_acerto_de_venda_pedido | btree | pedido_id, papel | não | sim |  | `CREATE INDEX ix_ia_credito_acerto_de_venda_pedido ON public.ia_credito_acerto_de_venda USING btree (pedido_id, papel)` |


## Policies (RLS)

### `ia_credito_acerto_de_venda_painel`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `( SELECT ia_credito_ve_painel() AS ia_credito_ve_painel)` |
| WITH CHECK |  |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| trg_nao_esvazia | BEFORE | TRUNCATE | STATEMENT | enabled | public.ia_credito_so_acrescimo |
| trg_so_acrescimo | BEFORE | DELETE OR UPDATE | ROW | enabled | public.ia_credito_so_acrescimo |


## Grants

| role | privilégios |
|---|---|
| authenticated | SELECT |
| service_role | REFERENCES, SELECT, TRIGGER |
