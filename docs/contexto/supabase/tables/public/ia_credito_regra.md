# public.ia_credito_regra

> Versao vigente da carteira (append-only). carteira_ativa nasce false: ligar so depois de definir cotas.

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
| 2 | `carteira_ativa` | `boolean` | não | `false` |  |  |
| 3 | `cota_mensal_padrao_tokens` | `bigint` | não | `0` |  |  |
| 4 | `cota_por_cargo` | `jsonb` | não | `'{}'::jsonb` |  |  |
| 5 | `excecoes` | `jsonb` | não | `'{}'::jsonb` |  |  |
| 6 | `venda_x_reais` | `numeric(14,2)` | não | `0` |  |  |
| 7 | `venda_closer_tokens` | `bigint` | não | `0` |  |  |
| 8 | `venda_sdr_tokens` | `bigint` | não | `0` |  |  |
| 9 | `provedor` | `text` | sim |  |  |  |
| 10 | `modelo` | `text` | sim |  |  |  |
| 11 | `teto_acumulo_tokens` | `bigint` | sim |  |  |  |
| 12 | `criado_por` | `uuid` | sim |  |  |  |
| 13 | `criado_em` | `timestamp with time zone` | não | `now()` |  |  |
| 14 | `motivo` | `text` | não | `'versao inicial'::text` |  |  |
| 15 | `bloqueia` | `boolean` | não | `false` |  | false = só mede; true = sem saldo ou sem vínculo a IA para. Só tem efeito com carteira_ativa. |
| 16 | `venda_por` | `uuid` | sim |  |  | Quem definiu os valores de venda vigentes. Eles não valem para a venda dessa pessoa. |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| ia_credito_regra_cota_mensal_padrao_tokens_check | CHECK | `CHECK (cota_mensal_padrao_tokens >= 0)` |  |  | sim |
| ia_credito_regra_criado_por_fkey | FOREIGN KEY | `FOREIGN KEY (criado_por) REFERENCES auth.users(id)` | NO ACTION | NO ACTION | sim |
| ia_credito_regra_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| ia_credito_regra_teto_acumulo_tokens_check | CHECK | `CHECK (teto_acumulo_tokens IS NULL OR teto_acumulo_tokens >= 0)` |  |  | sim |
| ia_credito_regra_venda_closer_tokens_check | CHECK | `CHECK (venda_closer_tokens >= 0)` |  |  | sim |
| ia_credito_regra_venda_por_fkey | FOREIGN KEY | `FOREIGN KEY (venda_por) REFERENCES auth.users(id)` | NO ACTION | NO ACTION | sim |
| ia_credito_regra_venda_sdr_tokens_check | CHECK | `CHECK (venda_sdr_tokens >= 0)` |  |  | sim |
| ia_credito_regra_venda_x_reais_check | CHECK | `CHECK (venda_x_reais >= 0::numeric)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| ia_credito_regra_criado_por_fkey_idx | btree | criado_por | não | sim |  | `CREATE INDEX ia_credito_regra_criado_por_fkey_idx ON public.ia_credito_regra USING btree (criado_por)` |
| ia_credito_regra_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX ia_credito_regra_pkey ON public.ia_credito_regra USING btree (id)` |
| ia_credito_regra_venda_por_fkey_idx | btree | venda_por | não | sim |  | `CREATE INDEX ia_credito_regra_venda_por_fkey_idx ON public.ia_credito_regra USING btree (venda_por)` |
| ix_ia_credito_regra_vigente | btree | criado_em | não | sim |  | `CREATE INDEX ix_ia_credito_regra_vigente ON public.ia_credito_regra USING btree (criado_em DESC)` |


## Policies (RLS)

### `ia_credito_regra_admin`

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
| authenticated | REFERENCES, SELECT, TRIGGER |
| service_role | REFERENCES, SELECT, TRIGGER |
