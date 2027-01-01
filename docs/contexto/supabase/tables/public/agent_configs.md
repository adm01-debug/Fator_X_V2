# public.agent_configs

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.agent_configs
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
agent_configs_agent_id_fkey: FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL
agent_configs_created_by_fkey: FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL
agent_configs_pkey: PRIMARY KEY (id)
agent_configs_workspace_id_fkey: FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de agent configs. Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: agent_configs_pkey: PRIMARY KEY (id) |
| 2 | `name` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para name; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: name Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 3 | `description` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para description; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: description Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 4 | `system_prompt` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para system prompt; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: system_prompt Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 5 | `model` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para model; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: model Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 6 | `provider` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para provider; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: provider Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 7 | `temperature` | `numeric` | sim | `0.7` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de temperature; unidade e escala não são presumidas além das constraints. Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: temperature Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: numeric Nulabilidade: NULL permitido DEFAULT 0.7. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 8 | `max_tokens` | `integer` | sim | `2000` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de max tokens; unidade e escala não são presumidas além das constraints. Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: max_tokens Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 2000. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 9 | `tools` | `jsonb` | sim | `'[]'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de tools; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: tools Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '[]'::jsonb. |
| 10 | `metadata` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de metadata; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: metadata Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 11 | `status` | `text` | sim | `'active'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para status; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: status Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'active'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 12 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de workspace/tenant com chave estrangeira declarada; delimita o escopo relacional conforme a FK registrada. Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: agent_configs_workspace_id_fkey: FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE Relacionamento: agent_configs_workspace_id_fkey referencia public.workspaces.id. |
| 13 | `created_by` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: agent_configs_created_by_fkey: FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_by Função: Valor armazenado no tipo indicado. A semântica adicional não está totalmente especificada no catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: agent_configs_created_by_fkey: FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL Relacionamento: agent_configs_created_by_fkey referencia auth.users.id. |
| 14 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador relacional com chave estrangeira declarada: agent_configs_agent_id_fkey: FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: agent_configs_agent_id_fkey: FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL Relacionamento: agent_configs_agent_id_fkey referencia public.agents.id. |
| 15 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 16 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Configurações de agente, associadas por FKs declaradas a agente, workspace e criador; prompt, modelo, provider e JSON de tools/config representam opções configuráveis. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| agent_configs_agent_id_fkey | FOREIGN KEY | `FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |
| agent_configs_created_by_fkey | FOREIGN KEY | `FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL` | SET NULL | NO ACTION | sim |
| agent_configs_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| agent_configs_workspace_id_fkey | FOREIGN KEY | `FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| agent_configs_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX agent_configs_pkey ON public.agent_configs USING btree (id)` |
| idx_agent_configs_agent_id_fk | btree | agent_id | não | sim |  | `CREATE INDEX idx_agent_configs_agent_id_fk ON public.agent_configs USING btree (agent_id)` |
| idx_agent_configs_created_by_fk | btree | created_by | não | sim |  | `CREATE INDEX idx_agent_configs_created_by_fk ON public.agent_configs USING btree (created_by)` |
| idx_agent_configs_workspace_id_fk | btree | workspace_id | não | sim |  | `CREATE INDEX idx_agent_configs_workspace_id_fk ON public.agent_configs USING btree (workspace_id)` |


## Policies (RLS)

### `agent_configs_all`

| campo | valor |
|---|---|
| comando | ALL |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(workspace_id IN ( SELECT workspaces.id    FROM workspaces   WHERE (workspaces.owner_id = ( SELECT auth.uid() AS uid))))` |
| WITH CHECK | `(workspace_id IN ( SELECT workspaces.id    FROM workspaces   WHERE (workspaces.owner_id = ( SELECT auth.uid() AS uid))))` |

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

_nenhum_


## Grants

| role | privilégios |
|---|---|
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
