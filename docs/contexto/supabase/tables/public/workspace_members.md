# public.workspace_members

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Vínculo entre usuários e workspaces, incluindo dados de convite/participação e papel de acesso; UNIQUE(workspace_id, user_id) evita duplicar o mesmo membro no workspace.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.workspace_members
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
workspace_members_pkey: PRIMARY KEY (id)
workspace_members_workspace_id_fkey: FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
workspace_members_workspace_id_user_id_key: UNIQUE (workspace_id, user_id)
Índices únicos adicionais:
CREATE UNIQUE INDEX workspace_members_workspace_id_user_id_key ON public.workspace_members USING btree (workspace_id, user_id)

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
| usada por views | public.audit_log_safe, public.knowledge_graph_health_v, public.llm_cost_by_caller, public.slack_dispatch_health, public.workspace_members_directory, public.workspace_members_public, public.workspace_members_safe |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de workspace members. Contexto da relação: Vínculo entre usuários e workspaces, incluindo dados de convite/participação e papel de acesso; UNIQUE(workspace_id, user_id) evita duplicar o mesmo membro no workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: workspace_members_pkey: PRIMARY KEY (id) |
| 2 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de workspace/tenant com chave estrangeira declarada; delimita o escopo relacional conforme a FK registrada. Contexto da relação: Vínculo entre usuários e workspaces, incluindo dados de convite/participação e papel de acesso; UNIQUE(workspace_id, user_id) evita duplicar o mesmo membro no workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: workspace_members_workspace_id_fkey: FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE workspace_members_workspace_id_user_id_key: UNIQUE (workspace_id, user_id) Relacionamento: workspace_members_workspace_id_fkey referencia public.workspaces.id. |
| 3 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Vínculo entre usuários e workspaces, incluindo dados de convite/participação e papel de acesso; UNIQUE(workspace_id, user_id) evita duplicar o mesmo membro no workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: workspace_members_workspace_id_user_id_key: UNIQUE (workspace_id, user_id) |
| 4 | `role` | `text` | sim | `'editor'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para role; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Vínculo entre usuários e workspaces, incluindo dados de convite/participação e papel de acesso; UNIQUE(workspace_id, user_id) evita duplicar o mesmo membro no workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: role Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'editor'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 5 | `email` | `text` | sim |  |  | PII: visible only to self and workspace admins. Use workspace_members_safe view. |
| 6 | `name` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para name; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Vínculo entre usuários e workspaces, incluindo dados de convite/participação e papel de acesso; UNIQUE(workspace_id, user_id) evita duplicar o mesmo membro no workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: name Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 7 | `invited_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal invited at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Vínculo entre usuários e workspaces, incluindo dados de convite/participação e papel de acesso; UNIQUE(workspace_id, user_id) evita duplicar o mesmo membro no workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: invited_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 8 | `accepted_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal accepted at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Vínculo entre usuários e workspaces, incluindo dados de convite/participação e papel de acesso; UNIQUE(workspace_id, user_id) evita duplicar o mesmo membro no workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: accepted_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 9 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Vínculo entre usuários e workspaces, incluindo dados de convite/participação e papel de acesso; UNIQUE(workspace_id, user_id) evita duplicar o mesmo membro no workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 10 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Vínculo entre usuários e workspaces, incluindo dados de convite/participação e papel de acesso; UNIQUE(workspace_id, user_id) evita duplicar o mesmo membro no workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 11 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Vínculo entre usuários e workspaces, incluindo dados de convite/participação e papel de acesso; UNIQUE(workspace_id, user_id) evita duplicar o mesmo membro no workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 12 | `version` | `integer` | sim | `1` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de version; unidade e escala não são presumidas além das constraints. Contexto da relação: Vínculo entre usuários e workspaces, incluindo dados de convite/participação e papel de acesso; UNIQUE(workspace_id, user_id) evita duplicar o mesmo membro no workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 1. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 13 | `invited_by` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo invited by da relação workspace members; consultar tipo, default e constraints para interpretar seu domínio. Contexto da relação: Vínculo entre usuários e workspaces, incluindo dados de convite/participação e papel de acesso; UNIQUE(workspace_id, user_id) evita duplicar o mesmo membro no workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: invited_by Função: Valor armazenado no tipo indicado. A semântica adicional não está totalmente especificada no catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 14 | `joined_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal joined at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Vínculo entre usuários e workspaces, incluindo dados de convite/participação e papel de acesso; UNIQUE(workspace_id, user_id) evita duplicar o mesmo membro no workspace. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: joined_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| workspace_members_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| workspace_members_role_check | CHECK | `CHECK (role = ANY (ARRAY['admin'::text, 'editor'::text, 'viewer'::text, 'operator'::text, 'workspace_admin'::text, 'agent_editor'::text, 'agent_viewer'::text, 'auditor'::text])) NOT VALID` |  |  | não |
| workspace_members_workspace_id_fkey | FOREIGN KEY | `FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |
| workspace_members_workspace_id_user_id_key | UNIQUE | `UNIQUE (workspace_id, user_id)` |  |  | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.workspace_member_emails | workspace_member_emails_member_id_fkey | member_id | CASCADE |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_workspace_members_user_id | btree | user_id | não | sim |  | `CREATE INDEX idx_workspace_members_user_id ON public.workspace_members USING btree (user_id)` |
| idx_workspace_members_workspace_id | btree | workspace_id | não | sim |  | `CREATE INDEX idx_workspace_members_workspace_id ON public.workspace_members USING btree (workspace_id)` |
| workspace_members_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX workspace_members_pkey ON public.workspace_members USING btree (id)` |
| workspace_members_workspace_id_user_id_key | btree | workspace_id, user_id | sim | sim |  | `CREATE UNIQUE INDEX workspace_members_workspace_id_user_id_key ON public.workspace_members USING btree (workspace_id, user_id)` |


## Policies (RLS)

### `members_admin_delete`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)` |
| WITH CHECK |  |

### `members_admin_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)` |

### `members_admin_update`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)` |
| WITH CHECK | `is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)` |

### `members_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids))` |
| WITH CHECK |  |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| trg_auto_assign_admin | AFTER | INSERT | ROW | enabled | public.auto_assign_admin_role |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
