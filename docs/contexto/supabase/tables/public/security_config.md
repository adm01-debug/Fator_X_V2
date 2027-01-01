# public.security_config

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Configuração de segurança em pares chave/JSON; CHECK restringe config_value a objetos JSON.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.security_config
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
security_config_pkey: PRIMARY KEY (config_key)
security_config_value_is_object: CHECK (jsonb_typeof(config_value) = 'object'::text)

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
| 1 | `config_key` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de security config. Contexto da relação: Configuração de segurança em pares chave/JSON; CHECK restringe config_value a objetos JSON. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: config_key Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Constraints aplicáveis: security_config_pkey: PRIMARY KEY (config_key) |
| 2 | `config_value` | `jsonb` | não | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de config value; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Configuração de segurança em pares chave/JSON; CHECK restringe config_value a objetos JSON. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: config_value Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NOT NULL DEFAULT '{}'::jsonb. Constraints aplicáveis: security_config_value_is_object: CHECK (jsonb_typeof(config_value) = 'object'::text) |
| 3 | `updated_at` | `timestamp with time zone` | não | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Configuração de segurança em pares chave/JSON; CHECK restringe config_value a objetos JSON. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NOT NULL DEFAULT now(). |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| security_config_pkey | PRIMARY KEY | `PRIMARY KEY (config_key)` |  |  | sim |
| security_config_value_is_object | CHECK | `CHECK (jsonb_typeof(config_value) = 'object'::text)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| security_config_pkey | btree | config_key | sim | sim |  | `CREATE UNIQUE INDEX security_config_pkey ON public.security_config USING btree (config_key)` |


## Policies (RLS)

### `sem_acesso_pela_api`

| campo | valor |
|---|---|
| comando | ALL |
| tipo | PERMISSIVE |
| roles | anon, authenticated |
| USING | `false` |
| WITH CHECK | `false` |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| authenticated | DELETE, INSERT, SELECT, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
