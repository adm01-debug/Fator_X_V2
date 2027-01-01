# public.ia_credito_papel

> Quem administra a carteira de IA. gestor_ti: tudo; gestor_venda: só a regra de venda. Nada é apagado: revogar preenche revogado_em.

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  |  |
| 2 | `user_id` | `uuid` | não |  |  |  |
| 3 | `papel` | `text` | não |  |  |  |
| 4 | `motivo` | `text` | não |  |  |  |
| 5 | `concedido_por` | `uuid` | não |  |  |  |
| 6 | `concedido_em` | `timestamp with time zone` | não | `now()` |  |  |
| 7 | `revogado_por` | `uuid` | sim |  |  |  |
| 8 | `revogado_em` | `timestamp with time zone` | sim |  |  |  |
| 9 | `revogado_motivo` | `text` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| ia_credito_papel_check | CHECK | `CHECK ((revogado_em IS NULL) = (revogado_por IS NULL))` |  |  | sim |
| ia_credito_papel_concedido_por_fkey | FOREIGN KEY | `FOREIGN KEY (concedido_por) REFERENCES auth.users(id)` | NO ACTION | NO ACTION | sim |
| ia_credito_papel_papel_check | CHECK | `CHECK (papel = ANY (ARRAY['gestor_ti'::text, 'gestor_venda'::text]))` |  |  | sim |
| ia_credito_papel_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| ia_credito_papel_revogado_por_fkey | FOREIGN KEY | `FOREIGN KEY (revogado_por) REFERENCES auth.users(id)` | NO ACTION | NO ACTION | sim |
| ia_credito_papel_user_id_fkey | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES auth.users(id)` | NO ACTION | NO ACTION | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| ia_credito_papel_concedido_por_fkey_idx | btree | concedido_por | não | sim |  | `CREATE INDEX ia_credito_papel_concedido_por_fkey_idx ON public.ia_credito_papel USING btree (concedido_por)` |
| ia_credito_papel_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX ia_credito_papel_pkey ON public.ia_credito_papel USING btree (id)` |
| ia_credito_papel_revogado_por_fkey_idx | btree | revogado_por | não | sim |  | `CREATE INDEX ia_credito_papel_revogado_por_fkey_idx ON public.ia_credito_papel USING btree (revogado_por)` |
| ia_credito_papel_user_id_fkey_idx | btree | user_id | não | sim |  | `CREATE INDEX ia_credito_papel_user_id_fkey_idx ON public.ia_credito_papel USING btree (user_id)` |
| ux_ia_credito_papel_ativo | btree | user_id, papel | sim | sim | `(revogado_em IS NULL)` | `CREATE UNIQUE INDEX ux_ia_credito_papel_ativo ON public.ia_credito_papel USING btree (user_id, papel) WHERE (revogado_em IS NULL)` |


## Policies (RLS)

### `ia_credito_papel_leitura`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT ia_credito_ve_painel() AS ia_credito_ve_painel))` |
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
