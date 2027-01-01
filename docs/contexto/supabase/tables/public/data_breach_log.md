# public.data_breach_log

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Registros de data breach log. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.data_breach_log
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
data_breach_log_pkey: PRIMARY KEY (id)

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 4 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de data breach log. Contexto da relação: Registros de data breach log. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: data_breach_log_pkey: PRIMARY KEY (id) |
| 2 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Registros de data breach log. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 3 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Registros de data breach log. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 4 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Registros de data breach log. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 5 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Registros de data breach log. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 6 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Registros de data breach log. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 7 | `version` | `integer` | sim | `1` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de version; unidade e escala não são presumidas além das constraints. Contexto da relação: Registros de data breach log. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 1. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 8 | `affected_data_categories` | `text[]` | sim |  |  |  |
| 9 | `affected_tables` | `text[]` | sim |  |  |  |
| 10 | `affected_users_count` | `integer` | sim |  |  |  |
| 11 | `anpd_incident_id` | `text` | sim |  |  |  |
| 12 | `breach_type` | `text` | não |  |  |  |
| 13 | `containment_at` | `timestamp with time zone` | sim |  |  |  |
| 14 | `description` | `text` | não |  |  |  |
| 15 | `detection_at` | `timestamp with time zone` | não | `now()` |  |  |
| 16 | `detection_method` | `text` | sim |  |  |  |
| 17 | `metadata` | `jsonb` | sim | `'{}'::jsonb` |  |  |
| 18 | `mitigation_steps` | `jsonb` | sim | `'[]'::jsonb` |  |  |
| 19 | `notification_to_authority_at` | `timestamp with time zone` | sim |  |  |  |
| 20 | `notification_to_users_at` | `timestamp with time zone` | sim |  |  |  |
| 21 | `reported_by` | `uuid` | sim |  |  |  |
| 22 | `resolved_at` | `timestamp with time zone` | sim |  |  |  |
| 23 | `severity` | `text` | não | `'medium'::text` |  |  |
| 24 | `status` | `text` | sim | `'investigating'::text` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| data_breach_log_breach_type_check | CHECK | `CHECK (breach_type = ANY (ARRAY['unauthorized_access'::text, 'data_leak'::text, 'system_compromise'::text, 'insider_threat'::text, 'phishing'::text, 'ransomware'::text, 'lost_device'::text, 'other'::text]))` |  |  | sim |
| data_breach_log_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| data_breach_log_reported_by_fkey | FOREIGN KEY | `FOREIGN KEY (reported_by) REFERENCES auth.users(id)` | NO ACTION | NO ACTION | sim |
| data_breach_log_severity_check | CHECK | `CHECK (severity = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text, 'critical'::text]))` |  |  | sim |
| data_breach_log_status_check | CHECK | `CHECK (status = ANY (ARRAY['investigating'::text, 'contained'::text, 'resolved'::text, 'open'::text]))` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| data_breach_log_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX data_breach_log_pkey ON public.data_breach_log USING btree (id)` |
| data_breach_log_reported_by_fkey_idx | btree | reported_by | não | sim |  | `CREATE INDEX data_breach_log_reported_by_fkey_idx ON public.data_breach_log USING btree (reported_by)` |


## Policies (RLS)

### `data_breach_log_member_delete`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = ( SELECT auth.uid() AS uid)) OR is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id))` |
| WITH CHECK |  |

### `data_breach_log_member_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` |

### `data_breach_log_member_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids)) OR (user_id = ( SELECT auth.uid() AS uid)))` |
| WITH CHECK |  |

### `data_breach_log_member_update`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) OR ((workspace_id IS NULL) AND (user_id = auth.uid())))` |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| update_dbl_at | BEFORE | UPDATE | ROW | enabled | public.update_updated_at_column |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
