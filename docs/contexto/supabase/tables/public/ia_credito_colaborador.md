# public.ia_credito_colaborador

> Vinculo colaborador (dono: Departamento Pessoal) -> usuario. Casado pelo e-mail corporativo do evento colaborador.*.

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
| 1 | `dp_colaborador_id` | `text` | não |  |  |  |
| 2 | `user_id` | `uuid` | sim |  |  |  |
| 3 | `email_corporativo` | `text` | sim |  |  |  |
| 4 | `cargo` | `text` | sim |  |  |  |
| 5 | `ativo` | `boolean` | não | `true` |  |  |
| 6 | `origem_evento_id` | `text` | sim |  |  |  |
| 7 | `identificado_por` | `text` | não | `'evento_email'::text` |  |  |
| 8 | `criado_em` | `timestamp with time zone` | não | `now()` |  |  |
| 9 | `atualizado_em` | `timestamp with time zone` | não | `now()` |  |  |
| 10 | `tipo` | `text` | não | `'pessoa'::text` |  | pessoa = colaborador do DP; rotina = automação sem pessoa, com dp_colaborador_id "rotina:<sistema>:<função>". |
| 11 | `dp_atualizado_em` | `timestamp with time zone` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| ia_credito_colaborador_identificado_por_check | CHECK | `CHECK (identificado_por = ANY (ARRAY['evento_email'::text, 'manual'::text, 'evento_venda'::text, 'rotina'::text]))` |  |  | sim |
| ia_credito_colaborador_pkey | PRIMARY KEY | `PRIMARY KEY (dp_colaborador_id)` |  |  | sim |
| ia_credito_colaborador_tipo_check | CHECK | `CHECK ((tipo = ANY (ARRAY['pessoa'::text, 'rotina'::text])) AND (tipo = 'rotina'::text) = (dp_colaborador_id ~~ 'rotina:%'::text))` |  |  | sim |
| ia_credito_colaborador_user_id_fkey | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.ia_credito_acerto_de_venda | ia_credito_acerto_de_venda_dp_colaborador_id_fkey | dp_colaborador_id | NO ACTION |
| public.ia_credito_lancamento | ia_credito_lancamento_dp_colaborador_id_fkey | dp_colaborador_id | RESTRICT |
| public.ia_credito_pedido_extra | ia_credito_pedido_extra_dp_colaborador_id_fkey | dp_colaborador_id | RESTRICT |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| ia_credito_colaborador_pkey | btree | dp_colaborador_id | sim | sim |  | `CREATE UNIQUE INDEX ia_credito_colaborador_pkey ON public.ia_credito_colaborador USING btree (dp_colaborador_id)` |
| ia_credito_colaborador_user_id_fkey_idx | btree | user_id | não | sim |  | `CREATE INDEX ia_credito_colaborador_user_id_fkey_idx ON public.ia_credito_colaborador USING btree (user_id)` |
| ux_ia_credito_colaborador_email_ativo | btree |  | sim | sim | `ativo` | `CREATE UNIQUE INDEX ux_ia_credito_colaborador_email_ativo ON public.ia_credito_colaborador USING btree (lower(email_corporativo)) WHERE ativo` |
| ux_ia_credito_colaborador_user | btree | user_id | sim | sim | `(user_id IS NOT NULL)` | `CREATE UNIQUE INDEX ux_ia_credito_colaborador_user ON public.ia_credito_colaborador USING btree (user_id) WHERE (user_id IS NOT NULL)` |


## Policies (RLS)

### `ia_credito_colaborador_admin`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `( SELECT ia_credito_ve_painel() AS ia_credito_ve_painel)` |
| WITH CHECK |  |

### `ia_credito_colaborador_self`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(user_id = auth.uid())` |
| WITH CHECK |  |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| authenticated | REFERENCES, SELECT, TRIGGER |
| service_role | REFERENCES, SELECT, TRIGGER |
