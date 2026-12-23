# internal.rollback_snapshots

> DICIONARIO_SEMANTICO_REFINADO_V2
Semântica: Histórico/versionamento de rollback snapshots; ordenação, retenção e vínculo são os declarados por colunas e FKs.
Base: nomes, tipos, FKs/constraints e metadados do catálogo. Regras não declaradas permanecem como hipóteses a validar com a aplicação.

Detalhes originais do catálogo:
DICIONARIO_SEMANTICO_AUTO_V1
Tabela: internal.rollback_snapshots
Finalidade: o catálogo identifica a tabela pelo nome, mas não registra por si só toda a regra de negócio. A descrição limita-se à estrutura e às restrições declaradas no banco.
Tipo de relação: tabela
RLS: habilitada
Constraints declaradas:
rollback_snapshots_pkey: PRIMARY KEY (id)

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 0 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `bigint` | não | `nextval('internal.rollback_snapshots_id_seq'::regclass)` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Identificador de chave primária de rollback snapshots. Contexto da relação: Histórico/versionamento de rollback snapshots; ordenação, retenção e vínculo são os declarados por colunas e FKs. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: id Função: Identificador do registro; sua função de chave é determinada pelas constraints declaradas. Tipo PostgreSQL: bigint Nulabilidade: NOT NULL DEFAULT nextval('internal.rollback_snapshots_id_seq'::regclass). Constraints aplicáveis: rollback_snapshots_pkey: PRIMARY KEY (id) |
| 2 | `captured_at` | `timestamp with time zone` | não | `now()` |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Campo temporal captured at; semântica funcional vem do nome, enquanto o tipo define se é data ou timestamp. Contexto da relação: Histórico/versionamento de rollback snapshots; ordenação, retenção e vínculo são os declarados por colunas e FKs. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: captured_at Função: Instante temporal com semântica de fuso horário (timestamptz); o PostgreSQL armazena o instante, não o nome do fuso original. Tipo PostgreSQL: timestamp with time zone Nulabilidade: NOT NULL DEFAULT now(). |
| 3 | `xact_commit` | `bigint` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de xact commit; unidade e escala não são presumidas além das constraints. Contexto da relação: Histórico/versionamento de rollback snapshots; ordenação, retenção e vínculo são os declarados por colunas e FKs. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: xact_commit Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: bigint Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 4 | `xact_rollback` | `bigint` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de xact rollback; unidade e escala não são presumidas além das constraints. Contexto da relação: Histórico/versionamento de rollback snapshots; ordenação, retenção e vínculo são os declarados por colunas e FKs. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: xact_rollback Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: bigint Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |
| 5 | `deadlocks` | `bigint` | não |  |  | DICIONARIO_SEMANTICO_REFINADO_V2 Semântica: Quantidade/medida numérica de deadlocks; unidade e escala não são presumidas além das constraints. Contexto da relação: Histórico/versionamento de rollback snapshots; ordenação, retenção e vínculo são os declarados por colunas e FKs. Base: nome, tipo PostgreSQL e constraints/FKs declaradas; validar regras de negócio não representadas no catálogo.  Detalhes originais do catálogo: DICIONARIO_SEMANTICO_AUTO_V1 Coluna: deadlocks Função: Medida ou quantidade numérica indicada pelo nome. Unidade, escala ou intervalo não são presumidos, salvo constraints abaixo. Tipo PostgreSQL: bigint Nulabilidade: NOT NULL Nenhum DEFAULT declarado. Regra de domínio: não há intervalo numérico ou escala declarados por enum/CHECK para esta coluna. |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| rollback_snapshots_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_rollback_snapshots_captured_at | btree | captured_at | não | sim |  | `CREATE INDEX idx_rollback_snapshots_captured_at ON internal.rollback_snapshots USING btree (captured_at DESC)` |
| rollback_snapshots_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX rollback_snapshots_pkey ON internal.rollback_snapshots USING btree (id)` |


## Policies (RLS)

> ⚠️ RLS habilitado **sem policies**: nenhum acesso via API (anon/authenticated).



## Triggers

_nenhum_


## Grants

_nenhum_
