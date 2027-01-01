# public.vendors

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.vendors
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
vendors_pkey: PRIMARY KEY (id)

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de vendors. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: vendors_pkey: PRIMARY KEY (id) |
| 2 | `workspace_id` | `uuid` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: workspace_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL Nenhum DEFAULT declarado. |
| 3 | `name` | `text` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para name; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: name Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 4 | `legal_name` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para legal name; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: legal_name Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 5 | `tax_id` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador nominal de entidade relacionada; não há FK declarada para esta coluna, portanto o relacionamento não pode ser confirmado pelo catálogo. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: tax_id Função: Campo identificador. Não há FK declarada para esta coluna; o relacionamento pretendido não pode ser confirmado pelo catálogo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 6 | `contact_email` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para contact email; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: contact_email Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 7 | `contact_phone` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para contact phone; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: contact_phone Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 8 | `website` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para website; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: website Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 9 | `country` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para country; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: country Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 10 | `category` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para category; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: category Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 11 | `vendor_type` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para vendor type; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: vendor_type Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 12 | `criticality` | `text` | sim | `'medium'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para criticality; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: criticality Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'medium'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 13 | `status` | `text` | sim | `'active'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para status; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: status Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido DEFAULT 'active'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 14 | `risk_score` | `numeric` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de risk score; unidade e escala não são presumidas além das constraints. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: risk_score Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: numeric Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 15 | `data_access_level` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para data access level; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: data_access_level Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 16 | `has_dpa` | `boolean` | sim | `false` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Indicador booleano da condição nomeada; TRUE indica a condição e FALSE sua negação. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: has_dpa Função: Estado lógico do conceito indicado pelo nome: TRUE representa a condição nomeada; FALSE representa sua negação. Tipo PostgreSQL: boolean Nulabilidade: NULL permitido DEFAULT false. |
| 17 | `has_soc2` | `boolean` | sim | `false` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Indicador booleano da condição nomeada; TRUE indica a condição e FALSE sua negação. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: has_soc2 Função: Estado lógico do conceito indicado pelo nome: TRUE representa a condição nomeada; FALSE representa sua negação. Tipo PostgreSQL: boolean Nulabilidade: NULL permitido DEFAULT false. |
| 18 | `has_iso27001` | `boolean` | sim | `false` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Indicador booleano da condição nomeada; TRUE indica a condição e FALSE sua negação. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: has_iso27001 Função: Estado lógico do conceito indicado pelo nome: TRUE representa a condição nomeada; FALSE representa sua negação. Tipo PostgreSQL: boolean Nulabilidade: NULL permitido DEFAULT false. |
| 19 | `dpa_signed_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal dpa signed at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: dpa_signed_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 20 | `dpa_expires_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal dpa expires at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: dpa_expires_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 21 | `last_review_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal last review at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: last_review_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 22 | `next_review_at` | `timestamp with time zone` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal next review at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: next_review_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 23 | `contract_start` | `date` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal contract start; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: contract_start Função: Data de calendário sem componente de horário. Tipo PostgreSQL: date Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 24 | `contract_end` | `date` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal contract end; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: contract_end Função: Data de calendário sem componente de horário. Tipo PostgreSQL: date Nulabilidade: NULL permitido Nenhum DEFAULT declarado. |
| 25 | `services_provided` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para services provided; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: services_provided Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 26 | `notes` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para notes; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: notes Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 27 | `metadata` | `jsonb` | sim | `'{}'::jsonb` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Documento JSON de metadata; estrutura interna não inferida, salvo constraints declaradas. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: metadata Função: Documento JSON; as chaves e a estrutura interna não são presumidas, exceto quando constraints abaixo as limitam. Tipo PostgreSQL: jsonb Nulabilidade: NULL permitido DEFAULT '{}'::jsonb. |
| 28 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 29 | `updated_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante da última atualização conforme o nome; a atualização automática depende de trigger ou aplicação. Contexto da relação: Cadastro de fornecedores e atributos de avaliação/risco; campos de contato e conformidade são os armazenados. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: updated_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 30 | `data_classification` | `text` | não | `'confidential'::text` |  |  |
| 31 | `dpa_signed` | `boolean` | não | `false` |  |  |
| 32 | `iso27001_valid_until` | `timestamp with time zone` | sim |  |  |  |
| 33 | `next_review_due` | `timestamp with time zone` | sim |  |  |  |
| 34 | `offboarded_at` | `timestamp with time zone` | sim |  |  |  |
| 35 | `onboarded_at` | `timestamp with time zone` | não | `now()` |  |  |
| 36 | `owner_id` | `uuid` | sim |  |  |  |
| 37 | `soc2_valid_until` | `timestamp with time zone` | sim |  |  |  |
| 38 | `created_by` | `uuid` | sim |  |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| vendors_data_classification_check | CHECK | `CHECK (data_classification = ANY (ARRAY['pii'::text, 'phi'::text, 'financial'::text, 'confidential'::text, 'public'::text]))` |  |  | sim |
| vendors_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.vendor_assessments | vendor_assessments_vendor_id_fkey | vendor_id | CASCADE |
| public.vendor_documents | vendor_documents_vendor_id_fkey | vendor_id | CASCADE |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_vendors_criticality | btree | criticality | não | sim |  | `CREATE INDEX idx_vendors_criticality ON public.vendors USING btree (criticality)` |
| idx_vendors_workspace | btree | workspace_id | não | sim |  | `CREATE INDEX idx_vendors_workspace ON public.vendors USING btree (workspace_id)` |
| vendors_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX vendors_pkey ON public.vendors USING btree (id)` |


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

### `vendors_member_delete`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)` |
| WITH CHECK |  |

### `vendors_member_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `(workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids))` |

### `vendors_member_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids))` |
| WITH CHECK |  |

### `vendors_member_update`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)` |
| WITH CHECK | `(workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids))` |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| trg_vendors_updated_at | BEFORE | UPDATE | ROW | enabled | public.update_updated_at_column |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
