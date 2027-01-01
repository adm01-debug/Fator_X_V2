# public.crm_deals

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Negócios/oportunidades do domínio CRM; estágio, pipeline, valores e vínculos dependem das colunas e constraints declaradas.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.crm_deals
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
crm_deals_pkey: PRIMARY KEY (id)

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 7 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de crm deals. Contexto da relação: Negócios/oportunidades do domínio CRM; estágio, pipeline, valores e vínculos dependem das colunas e constraints declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: crm_deals_pkey: PRIMARY KEY (id) |
| 2 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Negócios/oportunidades do domínio CRM; estágio, pipeline, valores e vínculos dependem das colunas e constraints declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 3 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Negócios/oportunidades do domínio CRM; estágio, pipeline, valores e vínculos dependem das colunas e constraints declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 4 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Negócios/oportunidades do domínio CRM; estágio, pipeline, valores e vínculos dependem das colunas e constraints declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 5 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Negócios/oportunidades do domínio CRM; estágio, pipeline, valores e vínculos dependem das colunas e constraints declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 6 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Negócios/oportunidades do domínio CRM; estágio, pipeline, valores e vínculos dependem das colunas e constraints declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 7 | `version` | `integer` | sim | `1` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de version; unidade e escala não são presumidas além das constraints. Contexto da relação: Negócios/oportunidades do domínio CRM; estágio, pipeline, valores e vínculos dependem das colunas e constraints declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 1. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 8 | `closed_at` | `timestamp with time zone` | sim |  |  |  |
| 9 | `company_id` | `uuid` | sim |  |  |  |
| 10 | `contact_id` | `uuid` | sim |  |  |  |
| 11 | `currency` | `text` | não | `'BRL'::text` |  |  |
| 12 | `deleted_at` | `timestamp with time zone` | sim |  |  |  |
| 13 | `expected_close_at` | `timestamp with time zone` | sim |  |  |  |
| 14 | `external_ref` | `text` | sim |  |  |  |
| 15 | `icp_profile_id` | `uuid` | sim |  |  |  |
| 16 | `last_activity_at` | `timestamp with time zone` | sim |  |  |  |
| 17 | `lead_score` | `numeric(5,2)` | sim |  |  |  |
| 18 | `owner_id` | `uuid` | sim |  |  |  |
| 19 | `pipeline_id` | `uuid` | sim |  |  |  |
| 20 | `score_breakdown` | `jsonb` | não | `'{}'::jsonb` |  |  |
| 21 | `score_reason` | `jsonb` | não | `'{}'::jsonb` |  |  |
| 22 | `scored_at` | `timestamp with time zone` | sim |  |  |  |
| 23 | `stage_id` | `uuid` | sim |  |  |  |
| 24 | `status` | `text` | não | `'open'::text` |  |  |
| 25 | `title` | `text` | sim |  |  |  |
| 26 | `amount` | `numeric(14,2)` | não | `0` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| crm_deals_company_id_fkey | FOREIGN KEY | `FOREIGN KEY (company_id) REFERENCES crm_companies(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |
| crm_deals_contact_id_fkey | FOREIGN KEY | `FOREIGN KEY (contact_id) REFERENCES crm_contacts(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |
| crm_deals_pipeline_id_fkey | FOREIGN KEY | `FOREIGN KEY (pipeline_id) REFERENCES crm_pipelines(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |
| crm_deals_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| crm_deals_stage_id_fkey | FOREIGN KEY | `FOREIGN KEY (stage_id) REFERENCES crm_stages(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |
| crm_deals_status_check | CHECK | `CHECK (status = ANY (ARRAY['open'::text, 'won'::text, 'lost'::text]))` |  |  | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.crm_activities | crm_activities_deal_id_fkey | deal_id | CASCADE |
| public.crm_cadence_enrollments | crm_cadence_enrollments_deal_id_fkey | deal_id | CASCADE |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| crm_deals_company_id_fkey_idx | btree | company_id | não | sim |  | `CREATE INDEX crm_deals_company_id_fkey_idx ON public.crm_deals USING btree (company_id)` |
| crm_deals_contact_id_fkey_idx | btree | contact_id | não | sim |  | `CREATE INDEX crm_deals_contact_id_fkey_idx ON public.crm_deals USING btree (contact_id)` |
| crm_deals_pipeline_id_fkey_idx | btree | pipeline_id | não | sim |  | `CREATE INDEX crm_deals_pipeline_id_fkey_idx ON public.crm_deals USING btree (pipeline_id)` |
| crm_deals_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX crm_deals_pkey ON public.crm_deals USING btree (id)` |
| crm_deals_stage_id_fkey_idx | btree | stage_id | não | sim |  | `CREATE INDEX crm_deals_stage_id_fkey_idx ON public.crm_deals USING btree (stage_id)` |


## Policies (RLS)

### `crm_deals_member_delete`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = ( SELECT auth.uid() AS uid)) OR is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id))` |
| WITH CHECK |  |

### `crm_deals_member_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` |

### `crm_deals_member_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids)) OR (user_id = ( SELECT auth.uid() AS uid)))` |
| WITH CHECK |  |

### `crm_deals_member_update`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) OR ((workspace_id IS NULL) AND (user_id = auth.uid())))` |

### `somente_leitura_del`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | RESTRICTIVE |
| roles | authenticated |
| USING | `((workspace_id IS NULL) OR (NOT (workspace_id IN ( SELECT get_my_readonly_workspace_ids() AS get_my_readonly_workspace_ids))))` |
| WITH CHECK |  |

### `somente_leitura_ins`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | RESTRICTIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `((workspace_id IS NULL) OR (NOT (workspace_id IN ( SELECT get_my_readonly_workspace_ids() AS get_my_readonly_workspace_ids))))` |

### `somente_leitura_upd`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | RESTRICTIVE |
| roles | authenticated |
| USING | `((workspace_id IS NULL) OR (NOT (workspace_id IN ( SELECT get_my_readonly_workspace_ids() AS get_my_readonly_workspace_ids))))` |
| WITH CHECK | `((workspace_id IS NULL) OR (NOT (workspace_id IN ( SELECT get_my_readonly_workspace_ids() AS get_my_readonly_workspace_ids))))` |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| update_crm_deals_updated_at | BEFORE | UPDATE | ROW | enabled | public.update_updated_at_column |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
