# public.skill_harvest_runs

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Execuções/trabalhos de skill harvest runs; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: public.skill_harvest_runs
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
skill_harvest_runs_pkey1: PRIMARY KEY (id)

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
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de skill harvest runs. Contexto da relação: Execuções/trabalhos de skill harvest runs; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: uuid Nulabilidade: NOT NULL DEFAULT gen_random_uuid(). Constraints aplicáveis: skill_harvest_runs_pkey1: PRIMARY KEY (id) |
| 2 | `status` | `text` | não | `'pending'::text` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para status; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Execuções/trabalhos de skill harvest runs; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: status Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NOT NULL DEFAULT 'pending'::text. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 3 | `repos_scanned` | `integer` | sim | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de repos scanned; unidade e escala não são presumidas além das constraints. Contexto da relação: Execuções/trabalhos de skill harvest runs; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: repos_scanned Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 4 | `candidates_found` | `integer` | sim | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de candidates found; unidade e escala não são presumidas além das constraints. Contexto da relação: Execuções/trabalhos de skill harvest runs; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: candidates_found Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 5 | `candidates_accepted` | `integer` | sim | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de candidates accepted; unidade e escala não são presumidas além das constraints. Contexto da relação: Execuções/trabalhos de skill harvest runs; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: candidates_accepted Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 6 | `duration_ms` | `integer` | sim | `0` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Duração/medida em milissegundos conforme o nome da coluna. Contexto da relação: Execuções/trabalhos de skill harvest runs; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: duration_ms Função: Duração ou medida expressa em milissegundos, conforme indicado pelo nome. Tipo PostgreSQL: integer Nulabilidade: NULL permitido DEFAULT 0. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 7 | `error` | `text` | sim |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Texto para error; valores aceitos não são fechados salvo CHECK/enum. Contexto da relação: Execuções/trabalhos de skill harvest runs; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: error Função: Texto que representa o conceito indicado pelo nome. O banco não define conjunto fechado de valores, salvo constraints abaixo. Tipo PostgreSQL: text Nulabilidade: NULL permitido Nenhum DEFAULT declarado. Regra de domínio: o schema não enumera todos os valores válidos; DEFAULT, quando existe, indica apenas o valor inicial padrão. |
| 8 | `created_at` | `timestamp with time zone` | sim | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Instante associado à criação/início/recebimento do registro, conforme o nome; o tipo PostgreSQL define a precisão/fuso armazenado. Contexto da relação: Execuções/trabalhos de skill harvest runs; status, timestamps, payload e resultados são delimitados pelas colunas e constraints declaradas. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: created_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NULL permitido DEFAULT now(). |
| 9 | `departments` | `text[]` | não | `'{}'::text[]` |  |  |
| 10 | `queries` | `text[]` | não | `'{}'::text[]` |  |  |
| 11 | `triggered_by` | `uuid` | sim |  |  |  |
| 12 | `updated_at` | `timestamp with time zone` | não | `now()` |  |  |
| 13 | `candidates_rejected` | `integer` | não | `0` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| skill_harvest_runs_pkey1 | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Referenciada por (FKs de outras tabelas)

| tabela | constraint | colunas | on delete |
|---|---|---|---|
| public.skill_harvest_candidates | skill_harvest_candidates_run_id_fkey | run_id | SET NULL |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| skill_harvest_runs_pkey1 | btree | id | sim | sim |  | `CREATE UNIQUE INDEX skill_harvest_runs_pkey1 ON public.skill_harvest_runs USING btree (id)` |


## Policies (RLS)

### `skill_harvest_runs_plataforma_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `((triggered_by = ( SELECT auth.uid() AS uid)) OR is_platform_admin(( SELECT auth.uid() AS uid)))` |
| WITH CHECK |  |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| trg_shr_updated_at | BEFORE | UPDATE | ROW | enabled | public.update_updated_at_column |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
