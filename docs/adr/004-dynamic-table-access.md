# ADR-004: Dynamic Table Access Pattern

**Status:** Superseded — ver ADR-006 e a etapa 163 de `docs/qa/04-PLANO.md`
**Date:** 2026-04-05
**Revogado em:** 2026-12-02
**Context:** Some services reference tables not yet in the DB schema.

## Por que foi revogado

Este ADR autorizava, por escrito, escrever service contra tabela que **não existe**
— `(supabase as any).from('table')` para "tables planned but not yet created" — e a
própria seção Consequences admitia que "these services will fail at runtime until
tables are created".

O efeito medido: `agentCardService` acessou `agent_configs` em 4 pontos, com entrada
na UI, durante meses. A tabela nunca existiu em migration nenhuma. As telas
"Registro Global A2A" e o diálogo "Agent Card" pareciam funcionar e estavam mortas
(achado SRV-DEAD-01, etapas 163–166).

O problema não era o código: era **este documento**. Enquanto ele estivesse
`Accepted`, qualquer agente que revisasse aquele service encontrava justificativa
para deixar como estava — e foi o que aconteceu desde 2026-04-05.

Mantido como `Superseded` em vez de apagado, de propósito: apagar removeria o rastro
de por que ~10 services usam `fromTable()` e faria a próxima pessoa reinventar a
discussão.

## Decision (reescrita para o que o repositório de fato faz)

`fromTable()` / `rpcCall()` (`src/lib/supabaseExtended.ts`) existem **só para relaxar
a tipagem gerada**, para tabela ou view que **existe no banco** e ainda não entrou em
`src/integrations/supabase/types.ts`. É o que o comentário do próprio helper já diz:
_"existem só para relaxar a tipagem gerada — NÃO para trocar de banco"_.

Nunca para antecipar tabela inexistente. Quem precisa de tabela nova abre a migration
primeiro; o código vem depois.

`src/test/architecture-dynamic-tables.test.ts` faz a regra valer: para cada literal
passado a `fromTable('x')` em `src/`, exige `CREATE TABLE` ou `CREATE VIEW` de `x` em
`supabase/migrations/`. Falha no CI, não em produção.

Escolha de banco é assunto do ADR-006 (dois clients: `client.ts` só auth,
`externalClient.ts` para `from()`/RPC).

## Planned Tables — estado medido em 2026-12-02

| Table                  | Service                   | Estado medido                                                    |
| ---------------------- | ------------------------- | ---------------------------------------------------------------- |
| `workflow_executions`  | workflowCheckpointService | **criada** — `CREATE TABLE` presente em `supabase/migrations/`   |
| `workflow_checkpoints` | workflowCheckpointService | **criada** — idem                                                |
| `workflow_handoffs`    | agentHandoffService       | **criada** — idem                                                |
| `agent_configs`        | ~~agentCardService~~      | **nunca existiu** — e não é mais referenciada por nada em `src/` |

`agent_configs` saiu do código: `agentCardService` aponta para `agents` (PR #199 e
etapas 164–166). A linha fica na tabela como registro histórico do defeito, não como
tabela planejada.

## Consequences da revogação

- Nenhum service novo pode nascer apontando para tabela inexistente: o guard barra no CI.
- `fromTable()` continua em uso legítimo em 71 literais, todos com tabela ou view
  criada em migration (medido em 02/12).
- Trocar `fromTable()` por acesso tipado, onde a tabela já está no `types.ts`, é
  trabalho das etapas 167–172 — não é requisito desta revogação.
