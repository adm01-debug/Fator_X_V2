# Cobertura frontend × backend — Nexus Agents Studio

**Medido em 17/12/2026** por alcance de import a partir de `src/App.tsx`
(1.048 módulos). A medição é reproduzível e roda em CI:

```bash
node scripts/ci/check-ui-coverage.mjs
```

> Este documento é um retrato. A regra que vale está no guard
> `scripts/ci/check-ui-coverage.mjs` e na sua baseline
> `scripts/ci/ui-coverage-baseline.json`: objeto de backend novo sem nenhum
> módulo alcançável que o cite **reprova o PR**. Documento envelhece em
> silêncio; guard não.

## O que foi medido

Um objeto conta como "com tela" quando algum módulo alcançável a partir de
`src/App.tsx` cita o nome dele (`'tabela'` em `from()`, `'rpc'` em `rpc()`,
`/nome` no caminho da edge). Arquivos de teste ficam de fora de propósito:
teste citar um objeto não dá tela a ninguém. Arquivo existir em `src/` também
não basta — se nenhuma rota chega nele, o usuário não alcança.

| Dimensão | Com tela | Total |
|----------|----------|-------|
| Edge functions | 84 | 88 |
| Tabelas (`types.ts`) | 225 | 268 |
| Views | 16 | 24 |
| RPCs | 102 | 138 |
| **Total** | **427** | **518** |

Comentário não conta como tela: o guard apaga bloco `/** … */` e linha de
comentário antes de procurar o nome, senão bastava citar a tabela num cabeçalho
para ela passar por coberta (11 objetos passavam assim até 17/12/2026).

Os 91 restantes estão registrados na baseline com motivo específico. Só **um** é
capacidade de produto sem tela (`max_gaps_conhecidos: 1`): `security_config`,
que existe em produção sem nenhum `CREATE TABLE` em `supabase/migrations/` — e
`src/test/architecture-dynamic-tables.test.ts` proíbe `.from()` literal em
objeto sem DDL versionado, então a tela só pode existir depois da migration que
falta. Os outros 90: 36 partições de `audit_log` (a tela lê a tabela-pai), 4
tabelas `*_old` de migração, helpers SQL de policy e trigger que só o Postgres
chama, RPCs e views cujo conteúdo chega à tela por outro caminho (edge ou RPC
que as encapsula) e 4 webhooks de entrada, que por definição não têm tela:
`openclaw-webhook`, `slack-agent-notify`, `slack-events-webhook`,
`whatsapp-router`.

## O que mudou desde a auditoria de 05/04/2026

A versão anterior deste arquivo media 27 edge functions e apontava 12 sem UI.
Hoje são 88 edges, e **as 12 têm tela** (medido acima, uma a uma):
`guardrails-engine`, `oracle-research`, `a2a-server`, `bitrix24-oauth`,
`bitrix24-api`, `datahub-mcp-server`, `doc-ocr`, `image-analysis`,
`product-mockup`, `smolagent-runtime`, `test-runner`, `hf-autotrain`.

Ela também dizia que 12 de 13 services não eram consumidos. Hoje são 166
services e 164 alcançáveis; os dois fora do alcance são
`skillsSimulationService.ts` e um `.test.ts` (que não é service).

## Limite desta medição

Alcance de import prova que a tela **cita** o objeto. Não prova que a leitura
funciona no banco oficial `qdlnzopxrlsoljcrcmzv` — migration registrada não é
migration aplicada (`ESTADO-ATUAL.md` §3). Por isso toda tela ligada direto a
objeto de banco usa `src/components/shared/EstadoObjetoBanco.tsx`, que separa
quatro estados: carregando, **objeto ausente** (`42P01`/`PGRST205`), **sem
permissão** (`42501`, RLS ou grant) e vazio de verdade. Tela que mostra
"nenhum registro" quando a tabela não existe faz drift passar por sistema
saudável.

## Como registrar uma exceção

Objeto que legitimamente não deve ter tela entra na baseline com tipo e
motivo (motivo genérico é recusado pelo guard):

```json
"table:audit_log_2026_01": {
  "tipo": "por_desenho",
  "motivo": "partição de audit_log; a tela lê a tabela-pai em src/pages/AuditPage.tsx"
}
```

`tipo` aceita `por_desenho` (nunca terá tela) ou `gap_conhecido` (deveria ter,
ainda não tem). O teto de `gap_conhecido` é ratchet: só pode cair. Hoje é 0.
