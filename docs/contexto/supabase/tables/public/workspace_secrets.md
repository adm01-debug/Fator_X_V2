# public.workspace_secrets

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Registros de workspace secrets. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.workspace_secrets
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
workspace_secrets_pkey: PRIMARY KEY (id)
workspace_secrets_workspace_id_fkey: FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
workspace_secrets_workspace_id_key_name_key: UNIQUE (workspace_id, key_name)
Índices únicos adicionais:
CREATE UNIQUE INDEX workspace_secrets_workspace_id_key_name_key ON public.workspace_secrets USING btree (workspace_id, key_name)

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de workspace secrets. Contexto da relação: Registros de workspace secrets. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: workspace_secrets_pkey: PRIMARY KEY (id) |
| 2 | `workspace_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de workspace/tenant com chave estrangeira declarada; delimita o escopo relacional conforme a FK registrada. Contexto da relação: Registros de workspace secrets. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Identificador relacionado por chave estrangeira, conforme o relacionamento abaixo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Constraints aplicáveis: workspace_secrets_workspace_id_fkey: FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE workspace_secrets_workspace_id_key_name_key: UNIQUE (workspace_id, key_name) Relacionamento: workspace_secrets_workspace_id_fkey referencia public.workspaces.id. |
| 3 | `key_name` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para key name; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Registros de workspace secrets. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: key_name Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Constraints aplicáveis: workspace_secrets_workspace_id_key_name_key: UNIQUE (workspace_id, key_name) |
| 4 | `key_value` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para key value; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Registros de workspace secrets. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: key_value Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão.  Comentário preexistente preservado: Valor da chave em texto. Restaurado em 2026-11-21 (Int-001): o esquema de criptografia (encrypted_value) nunca entrou em producao. |
| 5 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Registros de workspace secrets. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 6 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Registros de workspace secrets. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 7 | `agent_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Registros de workspace secrets. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: agent_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 8 | `user_id` | `uuid` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Registros de workspace secrets. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: user_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 9 | `version` | `integer` | sim | `1` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de version; unidade e escala não são presumidas além das constraints. Contexto da relação: Registros de workspace secrets. Descrição semântica preliminar baseada no nome da relação; confirmar finalidade e regras de negócio com a aplicação. Constraints e FKs continuam sendo a fonte estrutural do banco. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: version Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 1. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 10 | `encrypted_value` | `bytea` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| workspace_secrets_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| workspace_secrets_workspace_id_fkey | FOREIGN KEY | `FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |
| workspace_secrets_workspace_id_key_name_key | UNIQUE | `UNIQUE (workspace_id, key_name)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_workspace_secrets_workspace | btree | workspace_id, key_name | não | sim |  | `CREATE INDEX idx_workspace_secrets_workspace ON public.workspace_secrets USING btree (workspace_id, key_name)` |
| workspace_secrets_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX workspace_secrets_pkey ON public.workspace_secrets USING btree (id)` |
| workspace_secrets_workspace_id_key_name_key | btree | workspace_id, key_name | sim | sim |  | `CREATE UNIQUE INDEX workspace_secrets_workspace_id_key_name_key ON public.workspace_secrets USING btree (workspace_id, key_name)` |


## Policies (RLS)

### `Admins can delete workspace secrets`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(workspace_id IN ( SELECT ws.id    FROM workspaces ws   WHERE (ws.owner_id = ( SELECT auth.uid() AS uid))))` |
| WITH CHECK |  |

### `Admins can insert workspace secrets`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `(workspace_id IN ( SELECT ws.id    FROM workspaces ws   WHERE (ws.owner_id = ( SELECT auth.uid() AS uid))))` |

### `Admins can update workspace secrets`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(workspace_id IN ( SELECT ws.id    FROM workspaces ws   WHERE (ws.owner_id = ( SELECT auth.uid() AS uid))))` |
| WITH CHECK |  |

### `Owners can view workspace secrets`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(workspace_id IN ( SELECT ws.id    FROM workspaces ws   WHERE (ws.owner_id = ( SELECT auth.uid() AS uid))))` |
| WITH CHECK |  |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| trg_audit_workspace_secrets | AFTER | INSERT OR DELETE OR UPDATE | ROW | enabled | public.audit_trigger_fn |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
