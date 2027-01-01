# public.ia_parametro

> E766: parâmetros de comportamento da IA (cargos, pesos da maestria, procedimentos da Visão, teto de alertas). Cada mudança é versão nova; só vale a mais recente com origem real, e só depois de ligar em ia_parametro_estado. Sem leitura direta: usa ia_parametro_vigente / ia_parametro_cargos.

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 0 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `bigint` | não | `nextval('ia_parametro_id_seq'::regclass)` |  |  |
| 2 | `chave` | `text` | não |  |  |  |
| 3 | `valor` | `jsonb` | não |  |  |  |
| 4 | `origem` | `text` | não |  |  |  |
| 5 | `motivo` | `text` | não |  |  |  |
| 6 | `criado_por` | `uuid` | sim |  |  |  |
| 7 | `criado_em` | `timestamp with time zone` | não | `clock_timestamp()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| ia_parametro_chave_check | CHECK | `CHECK (chave = ANY (ARRAY['cargos_vigentes'::text, 'maestria_pesos'::text, 'visao_procedimentos'::text, 'copiloto_teto_alertas'::text]))` |  |  | sim |
| ia_parametro_criado_por_fkey | FOREIGN KEY | `FOREIGN KEY (criado_por) REFERENCES auth.users(id)` | NO ACTION | NO ACTION | sim |
| ia_parametro_motivo_check | CHECK | `CHECK (btrim(motivo) <> ''::text)` |  |  | sim |
| ia_parametro_origem_check | CHECK | `CHECK (origem = ANY (ARRAY['banco'::text, 'dp'::text, 'manual'::text, 'resposta_do_plano'::text]))` |  |  | sim |
| ia_parametro_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| ia_parametro_criado_por_fkey_idx | btree | criado_por | não | sim |  | `CREATE INDEX ia_parametro_criado_por_fkey_idx ON public.ia_parametro USING btree (criado_por)` |
| ia_parametro_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX ia_parametro_pkey ON public.ia_parametro USING btree (id)` |
| ix_ia_parametro_chave_versao | btree | chave, criado_em, id | não | sim |  | `CREATE INDEX ix_ia_parametro_chave_versao ON public.ia_parametro USING btree (chave, criado_em DESC, id DESC)` |


## Policies (RLS)

> ⚠️ RLS habilitado **sem policies**: nenhum acesso via API (anon/authenticated).



## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
