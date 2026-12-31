# public.notifications

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.notifications
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
notifications_pkey: PRIMARY KEY (id)
notifications_template_id_fkey: FOREIGN KEY (template_id) REFERENCES notification_templates(id) ON DELETE SET NULL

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de notifications. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: notifications_pkey: PRIMARY KEY (id) |
| 2 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 3 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 4 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 5 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 6 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 7 | `version` | `integer` | sim | `1` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de version; unidade e escala não são presumidas além das constraints. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 1. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 8 | `recipient_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: recipient_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 9 | `body` | `text` | não | `''::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para body; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: body Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL DEFAULT ''::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 10 | `channel` | `text` | não | `'in_app'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para channel; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: channel Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL DEFAULT 'in_app'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 11 | `error` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para error; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: error Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 12 | `failed_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal failed at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: failed_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 13 | `metadata` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de metadata; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: metadata Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 14 | `priority` | `text` | sim | `'normal'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para priority; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: priority Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'normal'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 15 | `recipient_address` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para recipient address; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: recipient_address Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 16 | `sent_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal sent at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: sent_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 17 | `source_type` | `text` | sim | `'system'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para source type; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: source_type Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'system'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 18 | `status` | `text` | sim | `'pending'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para status; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: status Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'pending'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 19 | `subject` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para subject; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: subject Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 20 | `template_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: notifications_template_id_fkey: FOREIGN KEY (template_id) REFERENCES notification_templates(id) ON DELETE SET NULL Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: template_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: notifications_template_id_fkey: FOREIGN KEY (template_id) REFERENCES notification_templates(id) ON DELETE SET NULL Relacionamento: notifications_template_id_fkey referencia public.notification_templates.id. |
| 21 | `template_vars` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de template vars; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: template_vars Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 22 | `read_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal read at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Notificações destinadas a usuários/canais; template, status, prioridade e timestamps são os atributos armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: read_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 23 | `body_html` | `text` | sim |  |  |  |
| 24 | `delivered_at` | `timestamp with time zone` | sim |  |  |  |
| 25 | `max_retries` | `integer` | sim | `3` |  |  |
| 26 | `retry_count` | `integer` | sim | `0` |  |  |
| 27 | `scheduled_at` | `timestamp with time zone` | sim |  |  |  |
| 28 | `source_id` | `text` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| notifications_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| notifications_template_id_fkey | FOREIGN KEY | `FOREIGN KEY (template_id) REFERENCES notification_templates(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_notifications_template_id | btree | template_id | não | sim |  | `CREATE INDEX idx_notifications_template_id ON public.notifications USING btree (template_id)` |
| notifications_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX notifications_pkey ON public.notifications USING btree (id)` |


## Policies (RLS)

### `notifications_member_delete`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = ( SELECT auth.uid() AS uid)) OR is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id))` |
| WITH CHECK |  |

### `notifications_member_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` |

### `notifications_member_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids)) OR (user_id = ( SELECT auth.uid() AS uid)))` |
| WITH CHECK |  |

### `notifications_member_update`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` |
| WITH CHECK | `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) OR ((workspace_id IS NULL) AND (user_id = auth.uid())))` |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
