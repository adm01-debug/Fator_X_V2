# public.workflows

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.workflows
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
workflows_pkey: PRIMARY KEY (id)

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de workflows. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: workflows_pkey: PRIMARY KEY (id) |
| 2 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 3 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 4 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 5 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 6 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 7 | `version` | `integer` | sim | `1` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de version; unidade e escala não são presumidas além das constraints. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 1. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 8 | `name` | `text` | não | `'Sem nome'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para name; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: name Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL DEFAULT 'Sem nome'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 9 | `description` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para description; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: description Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 10 | `status` | `text` | sim | `'active'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para status; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: status Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'active'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 11 | `config` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de config; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: config Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 12 | `nodes` | `jsonb` | sim | `'[]'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de nodes; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: nodes Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '[]'::jsonb. |
| 13 | `edges` | `jsonb` | sim | `'[]'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de edges; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: edges Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '[]'::jsonb. |
| 14 | `created_by` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo created by da relação workflows; consultar tipo, default e constraints para interpretar seu domínio. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_by Função: Valor armazenado no tipo indicado. A semântica adicional não está totalmente especificada no catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 15 | `is_template` | `boolean` | sim | `false` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Indicador booleano da condição nomeada; TRUE indica a condição e FALSE sua negação. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: is_template Função: Estado lógico do conceito indicado pelo nome: TRUE representa a condição nomeada; FALSE representa sua negação. Tipo PostgreSQL: boolean Nulabilidade: NULL permitido DEFAULT false. |
| 16 | `template_category` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para template category; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: template_category Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 17 | `last_run_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal last run at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: last_run_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 18 | `run_count` | `integer` | sim | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de run count; unidade e escala não são presumidas além das constraints. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: run_count Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 19 | `metadata` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de metadata; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Definições de workflows e seus nós/arestas/configuração; execução e regras de autorização permanecem determinadas por FKs e políticas RLS. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: metadata Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| workflows_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.workflow_runs | workflow_runs_workflow_id_fkey | workflow_id | CASCADE |
| public.workflow_steps | workflow_steps_workflow_id_fkey | workflow_id | CASCADE |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_workflows_workspace | btree | workspace_id | não | sim |  | `CREATE INDEX idx_workflows_workspace ON public.workflows USING btree (workspace_id)` |
| workflows_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX workflows_pkey ON public.workflows USING btree (id)` |


## Policies (RLS)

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

### `ws_workflows_all`

| campo | valor |
|---|---|
| comando | ALL |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(workspace_id IN ( SELECT workspaces.id    FROM workspaces   WHERE (workspaces.owner_id = ( SELECT auth.uid() AS uid))))` |
| WITH CHECK | `(workspace_id IN ( SELECT workspaces.id    FROM workspaces   WHERE (workspaces.owner_id = ( SELECT auth.uid() AS uid))))` |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
