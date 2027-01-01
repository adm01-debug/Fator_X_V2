# public.mcp_tools

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Ferramentas expostas por servidores MCP; a FK declara servidor e workspace, enquanto input_schema descreve o contrato armazenado.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.mcp_tools
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
mcp_tools_pkey: PRIMARY KEY (id)
mcp_tools_server_id_fkey: FOREIGN KEY (server_id) REFERENCES mcp_servers(id) ON DELETE CASCADE
mcp_tools_workspace_id_fkey: FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de mcp tools. Contexto da relação: Ferramentas expostas por servidores MCP; a FK declara servidor e workspace, enquanto input_schema descreve o contrato armazenado. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: mcp_tools_pkey: PRIMARY KEY (id) |
| 2 | `server_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: mcp_tools_server_id_fkey: FOREIGN KEY (server_id) REFERENCES mcp_servers(id) ON DELETE CASCADE Contexto da relação: Ferramentas expostas por servidores MCP; a FK declara servidor e workspace, enquanto input_schema descreve o contrato armazenado. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: server_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: mcp_tools_server_id_fkey: FOREIGN KEY (server_id) REFERENCES mcp_servers(id) ON DELETE CASCADE Relacionamento: mcp_tools_server_id_fkey referencia public.mcp_servers.id. |
| 3 | `name` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para name; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Ferramentas expostas por servidores MCP; a FK declara servidor e workspace, enquanto input_schema descreve o contrato armazenado. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: name Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 4 | `description` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para description; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Ferramentas expostas por servidores MCP; a FK declara servidor e workspace, enquanto input_schema descreve o contrato armazenado. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: description Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 5 | `input_schema` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de input schema; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Ferramentas expostas por servidores MCP; a FK declara servidor e workspace, enquanto input_schema descreve o contrato armazenado. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: input_schema Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 6 | `is_active` | `boolean` | sim | `true` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Indicador booleano da condição nomeada; TRUE indica a condição e FALSE sua negação. Contexto da relação: Ferramentas expostas por servidores MCP; a FK declara servidor e workspace, enquanto input_schema descreve o contrato armazenado. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: is_active Função: Estado lógico do conceito indicado pelo nome: TRUE representa a condição nomeada; FALSE representa sua negação. Tipo PostgreSQL: boolean Nulabilidade: NULL permitido DEFAULT true. |
| 7 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de workspace/tenant com chave estrangeira declarada; delimita o escopo relacional conforme a FK registrada. Contexto da relação: Ferramentas expostas por servidores MCP; a FK declara servidor e workspace, enquanto input_schema descreve o contrato armazenado. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: mcp_tools_workspace_id_fkey: FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE Relacionamento: mcp_tools_workspace_id_fkey referencia public.workspaces.id. |
| 8 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Ferramentas expostas por servidores MCP; a FK declara servidor e workspace, enquanto input_schema descreve o contrato armazenado. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 9 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Ferramentas expostas por servidores MCP; a FK declara servidor e workspace, enquanto input_schema descreve o contrato armazenado. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| mcp_tools_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| mcp_tools_server_id_fkey | FOREIGN KEY | `FOREIGN KEY (server_id) REFERENCES mcp_servers(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |
| mcp_tools_workspace_id_fkey | FOREIGN KEY | `FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_mcp_tools_server_id | btree | server_id | não | sim |  | `CREATE INDEX idx_mcp_tools_server_id ON public.mcp_tools USING btree (server_id)` |
| idx_mcp_tools_workspace_id | btree | workspace_id | não | sim |  | `CREATE INDEX idx_mcp_tools_workspace_id ON public.mcp_tools USING btree (workspace_id)` |
| mcp_tools_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX mcp_tools_pkey ON public.mcp_tools USING btree (id)` |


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

### `ws_mcp_tools_all`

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
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
