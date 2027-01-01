# public.ia_credito_lancamento

> Extrato da carteira em tokens, com cadeia de hash. So acrescimo: sem UPDATE/DELETE.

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
| usada por views | public.ia_credito_saldo |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `seq` | `bigint` | não |  | a |  |
| 2 | `id` | `uuid` | não | `gen_random_uuid()` |  |  |
| 3 | `dp_colaborador_id` | `text` | não |  |  |  |
| 4 | `tipo` | `text` | não |  |  |  |
| 5 | `tokens` | `bigint` | não |  |  |  |
| 6 | `sistema_origem` | `text` | sim |  |  |  |
| 7 | `funcao` | `text` | sim |  |  |  |
| 8 | `agente_id` | `uuid` | sim |  |  |  |
| 9 | `referencia` | `text` | sim |  |  |  |
| 10 | `modelo` | `text` | sim |  |  |  |
| 11 | `custo_usd` | `numeric(14,6)` | sim |  |  |  |
| 12 | `competencia` | `date` | sim |  |  |  |
| 13 | `hash_anterior` | `text` | sim |  |  |  |
| 14 | `hash` | `text` | sim |  |  |  |
| 15 | `criado_em` | `timestamp with time zone` | não | `now()` |  |  |
| 16 | `feito_por` | `uuid` | sim |  |  | Quem fez, quando o lançamento é ajuste manual. |
| 17 | `motivo` | `text` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| ia_credito_lancamento_dp_colaborador_id_fkey | FOREIGN KEY | `FOREIGN KEY (dp_colaborador_id) REFERENCES ia_credito_colaborador(dp_colaborador_id) ON DELETE RESTRICT` | RESTRICT | NO ACTION | sim |
| ia_credito_lancamento_feito_por_fkey | FOREIGN KEY | `FOREIGN KEY (feito_por) REFERENCES auth.users(id)` | NO ACTION | NO ACTION | sim |
| ia_credito_lancamento_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| ia_credito_lancamento_seq_key | UNIQUE | `UNIQUE (seq)` |  |  | sim |
| ia_credito_lancamento_tipo_check | CHECK | `CHECK (tipo = ANY (ARRAY['renovacao_mensal'::text, 'venda'::text, 'estorno_venda'::text, 'consumo'::text, 'credito_extra'::text, 'ajuste'::text, 'medicao'::text]))` |  |  | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.ia_credito_pedido_extra | ia_credito_pedido_extra_lancamento_id_fkey | lancamento_id | NO ACTION |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| ia_credito_lancamento_feito_por_fkey_idx | btree | feito_por | não | sim |  | `CREATE INDEX ia_credito_lancamento_feito_por_fkey_idx ON public.ia_credito_lancamento USING btree (feito_por)` |
| ia_credito_lancamento_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX ia_credito_lancamento_pkey ON public.ia_credito_lancamento USING btree (id)` |
| ia_credito_lancamento_seq_key | btree | seq | sim | sim |  | `CREATE UNIQUE INDEX ia_credito_lancamento_seq_key ON public.ia_credito_lancamento USING btree (seq)` |
| ix_ia_credito_lancamento_extrato | btree | dp_colaborador_id, criado_em | não | sim |  | `CREATE INDEX ix_ia_credito_lancamento_extrato ON public.ia_credito_lancamento USING btree (dp_colaborador_id, criado_em DESC)` |
| ix_ia_credito_lancamento_sistema | btree | sistema_origem, funcao, criado_em | não | sim |  | `CREATE INDEX ix_ia_credito_lancamento_sistema ON public.ia_credito_lancamento USING btree (sistema_origem, funcao, criado_em DESC)` |
| ux_ia_credito_lancamento_idempotencia | btree | tipo, dp_colaborador_id, referencia | sim | sim | `(referencia IS NOT NULL)` | `CREATE UNIQUE INDEX ux_ia_credito_lancamento_idempotencia ON public.ia_credito_lancamento USING btree (tipo, dp_colaborador_id, referencia) WHERE (referencia IS NOT NULL)` |


## Policies (RLS)

### `ia_credito_lancamento_admin`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `( SELECT ia_credito_ve_painel() AS ia_credito_ve_painel)` |
| WITH CHECK |  |

### `ia_credito_lancamento_self`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(EXISTS ( SELECT 1    FROM ia_credito_colaborador c   WHERE ((c.dp_colaborador_id = ia_credito_lancamento.dp_colaborador_id) AND (c.user_id = auth.uid()))))` |
| WITH CHECK |  |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| trg_nao_esvazia | BEFORE | TRUNCATE | STATEMENT | enabled | public.ia_credito_so_acrescimo |
| trg_so_acrescimo | BEFORE | DELETE OR UPDATE | ROW | enabled | public.ia_credito_so_acrescimo |


## Grants

| role | privilégios |
|---|---|
| authenticated | REFERENCES, SELECT, TRIGGER |
| service_role | REFERENCES, SELECT, TRIGGER |
