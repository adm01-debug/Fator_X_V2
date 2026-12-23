# GitHub (perímetro, CI, workflows) — referência para agentes

Ler quando mexer em branch protection, settings do repo, `.github/workflows/`, ou quando um merge/CI der
errado. Resumo no `AGENTS.md`.

## Escrita no GitHub

- Repo: `adm01-debug/Fator_X_V2`, **público**, default `main`, linguagem TypeScript.
- Escrita (branch, commit, PR, merge): MCP **`GITHUB - MCP - FOREVER`**. `github_push_files` cria a branch
  (`create_branch_from`) e grava `files` + `delete` num único commit — use isso em vez de vários commits.
- `git push`/`gh` só funcionam se o repo estiver autorizado na sessão; o MCP padrão do GitHub devolve 403 em
  escrita.
- Branch: `claude/<fix|feat|chore|ci>-<slug>-<AAMMDD-HHMM>`, sempre a partir de `main` atualizado. Uma tarefa =
  uma branch = uma PR. Só escreva na branch que **você** criou nesta sessão.
- Antes de qualquer push: `github_list_pull_requests` (state=open). PR aberta tocando os mesmos arquivos →
  pare e avise o dono.
- Alternativa do Hermes (quando o agente roda local com vários chats no mesmo clone): worktree isolado
  (`git worktree add "$HOME/hermes-workspaces/<id>" -b <branch>`, cleanup com `git worktree remove --force` +
  `git worktree prune`). É só isolamento de disco — as regras de branch/PR acima continuam valendo.
  Na orquestração do Hermes, worker/editor **não** mexe em git, branch ou PR: só o orquestrador.

## Perímetro do GitHub — estado canônico (tudo abaixo remedido em **09/12/2026**)

`main` com branch protection, medido por `GET .../rules/branches/main` em **23/12/2026**
(o endpoint antigo `GET .../branches/main/protection` devolve 403 para o token desta sessão):

| Item                                | Valor medido                                                                                                                                             |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Checks obrigatórios                 | **9**: `Security Audit`, `Lint & Typecheck`, `Unit Tests`, `Build`, `DB Drift Check`, `Guards`, `E2E Tests`, `Edge Function Contract Tests`, `RLS Tests` |
| `strict` (exigir branch atualizada) | **false** (`strict_required_status_checks_policy: false`) — PR atrasada **não** é barrada; rebase quando o diff da `main` importar                       |
| Histórico linear                    | **true** (merge commit em PR não passa; use squash)                                                                                                      |
| `enforce_admins`                    | **true** — nem o dono empurra direto                                                                                                                     |
| Force-push / deleção de `main`      | bloqueados                                                                                                                                               |
| Review obrigatório                  | **não configurado**                                                                                                                                      |
| Resolução de conversa obrigatória   | não                                                                                                                                                      |
| Merges permitidos no repo           | squash, merge e rebase (use **squash**); `delete_branch_on_merge` = **true** — a branch some no merge                                                    |

Os 9 nomes acima são os que **bloqueiam** merge.

**Rodam mas não bloqueiam** (não estão na lista de contexts obrigatórios): `Ratchets (lint, typecheck,
implicit-any, a11y, math-random, adr-006)`, `Testes dos próprios guards`, `Segredos no bundle e nos
artefatos de E2E`, `Artefatos gerados em dia (matriz e manifesto de edges)`, `OpenAPI Sync`,
`Lighthouse CI`, `Analyze (javascript-typescript)`, `Dependency Review`, `Contratos da automação local`,
`Achados herdados (informativo)` e `update_release_draft`. Não leia "todos os checks verdes" como "os
obrigatórios passaram": confira os 9.

**CODEOWNERS é válido e aponta para o dono.** Até a etapa 066 o arquivo listava 28 entradas `@nexus/...` para
times que não existem (o repo é de conta pessoal, não de organização) e o GitHub não atribuía revisor
nenhum. Hoje tem **6 caminhos protegidos, todos `@adm01-debug`** (`.github/`, `supabase/migrations/`, `scripts/`,
`vercel.json`, `bundle-budget.json`, `vite.config.ts`) e `GET .../codeowners/errors` devolve `{"errors":[]}`.
O GitHub passa a pedir review do dono nesses caminhos — mas **não bloqueia**, porque review obrigatório
não está configurado. Quem bloqueia nesses caminhos é a regra 8 do `AGENTS.md`, não o CODEOWNERS.

Outros fatos do perímetro:

- Existem **dois** templates de PR: `.github/PULL_REQUEST_TEMPLATE.md` e `.github/pull_request_template.md`,
  com conteúdos diferentes. Ao mudar o template, mude o que o GitHub está servindo (confira na UI) ou unifique.
- Dependabot e Renovate estão os dois configurados (`.github/dependabot.yml`, `.github/renovate.json`) — daí a
  fila constante de PRs em `package.json`/`package-lock.json`.
- `release-drafter.yml` monta o rascunho de release a partir dos títulos de PR: título de PR ruim vira
  changelog ruim.

## Workflows (`.github/workflows/`) — **15 arquivos**

| Workflow                                        | Quando                                                                               | O que faz                                                                                                                               |
| ----------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml` (**Nexus CI**)                         | push em `main`, PR, `workflow_dispatch`                                              | os 13 jobs abaixo                                                                                                                       |
| `guards.yml` (**Guards**)                       | PR e push em `main` que toque `src/`, `supabase/functions/`, `scripts/` ou workflows | ratchets (lint, typecheck, implicit-any, a11y, math-random), bundle sem `service_role`, matriz edge × tabela, manifesto de edges em dia |
| `automation-local.yml`                          | PR                                                                                   | contrato da automação local (job `Contratos da automação local`)                                                                        |
| `dependency-review.yml` (**Dependency Review**) | PR                                                                                   | barra dependência **nova** com vulnerabilidade alta/crítica; dívida antiga não trava PR                                                 |
| `codeql.yml` (**CodeQL**)                       | push e PR                                                                            | análise de código CodeQL                                                                                                                |
| `contexto.yml`                                  | push em `main` que toque código, banco, `scripts/` ou docs/contexto                  | regera `docs/contexto/{codigo,supabase,regras}/` das três fontes de verdade                                                             |
| `edge-deploy.yml` (**Edge Deploy**)             | push em `main` tocando `supabase/functions/`, ou dispatch                            | deploy de todas as edges via Supabase CLI                                                                                               |
| `edge-prune.yml` (**Edge Prune**)               | `workflow_dispatch` (manual de propósito)                                            | confirma que a edge sumiu do repo **e** responde 404 no projeto antes de podar                                                          |
| `gen-types.yml` (**Gerar tipos do Supabase**)   | `workflow_dispatch`                                                                  | regera `src/integrations/supabase/types.ts` a partir do banco                                                                           |
| `migrations-deploy.yml` (**Migrations Deploy**) | `workflow_dispatch` com confirmação explícita                                        | mostra as migrations pendentes e roda o `db push`                                                                                       |
| `schema-probe.yml` (**Schema Probe**)           | `workflow_dispatch` com SQL somente leitura                                          | consulta a Management API (default: confere se as RPCs existem)                                                                         |
| `inventario-estado-semanal.yml`                 | seg 10:23 UTC e dispatch                                                             | regera inventário de estado (banco, edges) a partir do banco oficial                                                                    |
| `sync-vulnerabilities.yml`                      | diário 05:17 UTC e dispatch                                                          | leva os alertas do Dependabot para `/security/vulnerabilities`                                                                          |
| `anti-stale-dependabot.yml`                     | sex 06:42 UTC e dispatch                                                             | rebase das PRs do Dependabot com base atrasada                                                                                          |
| `release-drafter.yml` (**release-drafter**)     | push                                                                                 | rascunho de release a partir dos títulos de PR                                                                                          |

Jobs do `ci.yml` (**13**), na ordem de dependência:

1. `Security Audit` — `npm audit --audit-level=critical --omit=dev`. O nível é `critical` de propósito:
   `react-router` tem advisories HIGH sobrepostos sem versão que limpe os dois (comentário no próprio YAML).
2. `DB Drift Check` — `node scripts/db-drift-check.mjs`; **opt-in** pela secret `DB_MCP_URL` (sem ela:
   warning + exit 0).
3. `Lint & Typecheck` — `npm run typecheck` (app e configuracao Node explicitamente) + `npx eslint src/ --max-warnings 0 --format=json` (o formatter
   `stylish` do ESLint 9.32 quebra; `json` é o estável) + gate de zero regressão em
   `@typescript-eslint/no-explicit-any` e `nexus-design/no-hardcoded-colors|no-adhoc-typography|no-adhoc-shadows`.
4. `Unit Tests` — suíte inteira com cobertura e **orçamento de 300s** (passar de 300s falha o job).
5. `RLS Tests` — prova de policy no banco real; é **required** na branch protection. Foi por ele passar sem
   bloquear que uma PR conseguiu desfazer a etapa 095 em silêncio (ver `docs/qa/06-REVALIDACAO.md`).
6. `E2E Tests` — só em PR; Playwright chromium, refaz baselines visuais antes de rodar.
7. `Edge Function Contract Tests` — só em PR; Deno contra `supabase/functions/_shared/edge-contract_test.ts`;
   sem `VITE_SUPABASE_URL` sai com warning.
8. `Build` — `npm run build` + `npm run docs:pdf` + `npm run check:bundle` (orçamento em `bundle-budget.json`).
9. `Lighthouse CI` — só em PR, matriz desktop/mobile; **não** é required.
10. `Load Test (k6 — llm-gateway)` — só em PR; smoke sempre, carga cheia só com a label `load-test`.
11. `OpenAPI Sync` — confere o contrato OpenAPI contra as edges; **required**.
12. `Notify Slack on Failure` — só em push; sem `SLACK_WEBHOOK_URL` emite warning e fica verde.
13. `Close CI failure issue` — fecha a issue de falha de CI quando o run volta verde.

Observações que já custaram tempo:

- Vários jobs são **opt-in por secret** (`DB_MCP_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_*`,
  `SLACK_WEBHOOK_URL`): verde não prova cobertura. Leia o passo "status" do job antes de afirmar que passou.
- CI roda **Node 20** e `npm ci`. O Vercel builda com **Node 24.x**. `bun.lock`/`bun.lockb` estão no repo mas
  não são usados por nenhum dos dois.
- Mudar `.github/workflows/`, secrets, CODEOWNERS ou branch protection = **PR aberta + chamar o dono**
  (regra do `AGENTS.md`), nunca merge direto.

## Guards que você pode rodar antes da PR

```bash
node scripts/check-agents-md-integrity.mjs    # instruções de agente não foram esvaziadas
node scripts/db-drift-check.mjs               # precisa de DB_MCP_URL; sem ela, skip
npx tsc --noEmit
npx eslint <arquivos que você tocou>
npx vitest run <caminho do teste>
npm run check:bundle                          # depois de npm run build
```
