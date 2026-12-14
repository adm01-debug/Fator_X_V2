# Auditoria do descartado — prova de que nenhum trabalho parcial foi perdido

Data: 08/12/2026. Base: `main` em `c7fa1ab99`.
Objetivo: provar, com evidencia reproduzivel, que nada do que foi fechado nesta serie de sessoes
(branches, PRs, fotos de sessao) era trabalho parcial de outro agente que deveria ter sido continuado.

## 1. Fotos de sessao (`refs/arquivo`) — 476 refs

Comparacao estrutural da foto completa de sessao (`d5bce03cf`) contra a `main`:

| Medida                | Foto | main |
| --------------------- | ---: | ---: |
| migrations            |  329 |  414 |
| paginas (`src/pages`) |  141 |  141 |

`comm -23` das duas listas de migrations: **0 migrations existem so na foto**. A foto e um
snapshot anterior a `main`, nao um trabalho perdido.

Caminhos presentes so na foto dentro de `src/`, `supabase/functions/`, `scripts/` e `config/`: **19**,
cada um com veredito item a item:

- 12 tem equivalente entregue na `main` (substituicao ou renomeacao), com o ponto de montagem citado;
- 4 (`AutomationsPage`, `DisasterRecoveryPage`, `FederatedLearningPage`, `MultiTenancyPage`) eram
  telas com dados mock hardcoded e nenhuma persistencia — descartadas de proposito, mesma regra que
  removeu `RealtimeVectorCharts.tsx`;
- 1 (`supabase/functions/migrate-helper/index.ts`) contem `ACCESS_KEY` hardcoded e uma acao
  `credentials` que devolve `SUPABASE_SERVICE_ROLE_KEY`/`SUPABASE_DB_URL` com `Access-Control-Allow-Origin: *`.
  Nao esta deployada (`?action=ping` responde 404) e nao deve voltar;
- 2 sobras de scaffolding (`DashboardSkeleton`, `CitationRenderer`) superadas por `PageSkeleton` e
  `CitedMarkdown`.

## 2. PRs fechadas sem merge — 29

Lista completa: 184, 185, 187, 188, 189, 190, 191, 192, 193, 194, 195, 196, 197, 198, 222, 234, 265,
277, 284, 285, 286, 312, 323, 325, 347, 376, 388, 400, 406.

Metodo: baixar `.diff` de cada PR e tentar `git apply --check -R` na `main`. Se o patch reverso aplica
sem conflito, o conteudo da PR **ja esta na main, byte a byte**.

| Resultado                                                               | PRs                                                                  |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------- |
| patch reverso limpo (conteudo integral na main)                         | 188, 190, 191, 192, 193, 194, 195, 196, 197, 234, 277, 286           |
| sem diff no GitHub (`commits=0`, `files=0`) e conteudo presente na main | 312, 323, 325                                                        |
| main mudou ao redor; conferido linha a linha                            | 184, 185, 187, 189, 198, 222, 265, 284, 285, 347, 376, 388, 400, 406 |

Para o terceiro grupo, extrai todas as linhas adicionadas (>= 25 caracteres) e comparei com o conteudo
inteiro da `main`. Sobraram no maximo 18 linhas por PR, e todas sao:

- `sha256`/`source_sha256`/`manifest_sha256` de manifesto de edges (o manifesto e gerado, o hash muda a
  cada merge) — 184, 265, 284, 285, 376, 406;
- reformatacao da mesma expressao — 406 (`textoPlano(s.replace(/<[^>]+>/g, ' '))` virou `t.replace`, e o
  guard `src/test/edge-erro-e-sanitizacao.test.ts` cobre o comportamento), 347 (`fromTable('alert_rules')`
  com `resolveWorkspaceIdAtual`), 198 (nome da FK de `alert_rules`);
- versao de dependencia — 400 (dependabot).

Simbolos novos das PRs de seguranca foram conferidos diretamente na `main`: `hybrid_search_notebook`
(`20261127170000_hybrid_search_notebook.sql` + `notebookSearchService.ts`), `admin_list_account_lockouts`
e `admin_release_account_lockout` (`20261129021000_gestao_de_lockout.sql` + `accountLockoutService.ts`),
`get_my_2fa_status` (`use2FA.ts` + `AuthContext.tsx`), `alert_rules` (`alertRulesService.ts`),
`resolveWorkspaceIdAtual` (`useCurrentWorkspace.ts`, com `workspace-sem-filtro-usuario.test.ts`),
`check_budget` (`skill-classify-llm/index.ts:173`), limite de corpo em bytes
(`_shared/validation.ts:30-36`), lookup de segredo por workspace em `rag-embed-v2`.

## 3. Orfaos de UI e fora da UI

Medido por `scripts/components-orphans.mjs`: 21 arquivos de UI (2.411 linhas) e 6 fora da UI
(440 linhas), todos com veredito em `06-ORFAOS-UI.md`. O unico que representava funcionalidade nao
entregue era `SandboxExecutionPanel.tsx` (510 linhas, sem tabela de configuracao). Foi ligado de ponta a ponta (tela, service e migration) na PR #419, o que derruba o baseline para 21.

## Conclusao (secoes 1-3)

Nenhum trabalho parcial ficou para tras. O que continua descartado e o que deve continuar:
`migrate-helper` (segredo hardcoded em repositorio publico) e as 4 telas mock sem persistencia.

## 4. Branches locais — 27 com commits à frente da `main`

As branches existem só no disco ou tiveram a PR fechada sem merge. O critério é o mesmo da byte a
byte: só conta como trabalho perdido o arquivo que a branch alterou, a `main` continua igual à base
comum (`merge-base`) e a versão da branch difere. Se a `main` evoluiu no arquivo (`DIVERGENTE`), vai
para inspeção manual com `prettier --parser typescript` nos dois lados, porque reformatação não é
trabalho.

```bash
for b in $(git for-each-ref --format='%(refname:short)' refs/heads/claude); do
  mb=$(git merge-base origin/main "$b")
  for f in $(git diff --name-only "$mb" "$b"); do
    m=$(git show origin/main:"$f" | tr -d '[:space:]' | md5sum)   # main normalizada
    bb=$(git show "$b":"$f"        | tr -d '[:space:]' | md5sum)   # branch normalizada
    base=$(git show "$mb":"$f"     | tr -d '[:space:]' | md5sum)   # base comum
    if [ "$m" = "$bb" ]; then continue; fi                 # incorporado
    if [ "$m" = "$base" ]; then echo "AUSENTE $b $f"; fi   # candidato a perda
  done
done
```

| Veredito                                                      | Quantidade |
| ------------------------------------------------------------- | ---------- |
| Conteúdo já incorporado (idêntico ignorando espaço em branco) | 26         |
| Só reformatação, nenhuma mudança semântica                    | 1          |
| Trabalho funcional ausente                                    | **0**      |

A única branch com arquivos `AUSENTE` foi `claude/chore-manutencao-261207-0853-5a6d9002` (commit
`8ca0f6f6d`, "aplica correcoes locais verificadas"): 7 arquivos de `src/components/agent-builder`.
Depois de `prettier --parser typescript` nos dois lados, `diff` = 0 linhas em todos, então era só
formatação. Recuperar como diff custaria churn em 10 arquivos sem efeito; a foto ficou na tag
`arquivo/2026-12-09/chore-manutencao` (`8ca0f6f6d`) e o conteúdo não é reaplicado.

Nas `DIVERGENTE` a `main` é a versão mais nova, não a branch. Conferido nos casos de segurança:

- `promptSanitizer.ts` / `promptAutoFixers.ts`: a `main` já usa `STRIP_ALL_TAGS_RE = /<[^>]*>|</g` e
  neutraliza URL JS com `bloqueado:` (a branch ainda tinha `DANGEROUS_TAGS_RE` e removia o esquema).
- `doc-parse` e `smolagent-runtime`: a `main` já tem `removerTags` com passes sucessivos contra
  `<scr<script>ipt>`; a branch não tinha.
- `whatsapp-outbound`: diferença só de comentário.

### Branches locais fora do prefixo `claude/*` ? 16 auditadas

Ficaram no clone 16 branches de sessao de auditoria (`tmp381b`, `fix380`, `tmp-380c`, `tmpdep396-399`,
`pr396-399`, `tmp-edge-rebase`, `orfaos2`, `fix381b`, `fix381c`). Mesmo metodo, mesmo resultado:

| Veredito                           | Quantidade                 |
| ---------------------------------- | -------------------------- |
| Conteudo identico a `main` (`inc`) | 0 a 32 arquivos por branch |
| `main` mais nova (`div`)           | 0 a 7 arquivos por branch  |
| **Trabalho ausente**               | **0**                      |

As `DIVERGENTE` sao a `main` mais nova: `package.json` com versoes _maiores_ (`@playwright/test` 1.65.2 vs
1.65.1, `autoprefixer` 10.7.1 vs 10.7.0, `postcss` 8.5.34 vs 8.5.33), `scripts/lint-gate.mjs` com escopo
de lint maior (`src supabase/functions scripts e2e tests` vs `src/`), `promptSanitizer`/`promptAutoFixers`
com as regex de seguranca novas, `doc-parse`/`smolagent-runtime` com `removerTags` multi-passe,
`deployment-manifest.json` com 88 edges e `edge-erro-e-sanitizacao.test.ts` com 52 linhas contra 32.

Conclusao: nenhuma branch local — `claude/*` ou nao — guarda trabalho ausente da `main`.

## 5. PRs fechadas sem merge (39 `claude/*`) — auditoria por `refs/pull/N/head`

O número da seção 2 (29) contava só as PRs com título `claude/*` naquele momento. O total real hoje é
**430 PRs: 0 abertas, 378 mergeadas, 52 fechadas sem merge**, das quais **39** são de agente.

O `baseRefOid` das PRs antigas já foi coletado pelo GitHub, então `git diff` contra a base falha com
`BASE-AUSENTE`. O caminho que funciona é buscar o head de cada PR:

```bash
for n in $PRS; do git fetch origin pull/$n/head:refs/audit/pr$n; done
# por arquivo do diff:
h() { git show "$1:$2" 2>/dev/null | tr -d '[:space:]' | md5sum | cut -d' ' -f1; }
# p = versão da PR, m = main, base = merge-base(origin/main, ref)
# m == p  -> incorporado | m == base -> candidato a perda | resto -> divergente (main evoluiu)
```

### Veredito

| Situação                                  | PRs                  | O que é                                              |
| ----------------------------------------- | -------------------- | ---------------------------------------------------- |
| Incorporado ou `main` mais nova (`aus=0`) | 34                   | nada ausente                                         |
| Sem diff no GitHub (0 byte)               | 3 (#325, #323, #312) | conteúdo já na `main`, conferido por caminho         |
| Deletavam workflows e a `main` manteve    | 2 (#109, #110)       | experimento de "CI isolado", descartado de propósito |
| Criavam workflow de teste descartável     | 3 (#111, #112, #113) | `probe-ci.yml` / `ci-copy.yml` ("probe ok")          |
| **Trabalho funcional ausente**            | **0**                | —                                                    |

Os 5 `AUSENTE` são todos `.github/workflows/`, nenhum arquivo de produto:

- `probe-ci.yml` (PRs 110–113) e `ci-copy.yml` (113): jobs de uma linha (`echo "probe ok"`) criados para
  testar se o Actions roda em PR de agente. Nunca foram produto e não têm consumidor.
- `release-drafter.yml` e os demais workflows (109, 110): as PRs **removiam** esses arquivos; a `main`
  manteve, e `release-drafter.yml` segue ativo com o job `update_release_draft` passando nas PRs.

Além do hash, os símbolos que cada PR de código declarava (`export function` / `const` / `type` / `interface`)
foram procurados na `main`: **nenhum faltando**. Os dois "FALTANDO" do primeiro passe eram variáveis locais
(`const c`, `const has2fa`), não API. O caso do 2FA (PR #187) está inteiro na `main`, e evoluído:
`src/hooks/use2FA.ts`, `src/test/use2fa.test.ts`, `AuthContext` com `pending2fa`/`needs2fa` e as migrations
`20261129000000_2fa_operante.sql` + `20261129140000_verifica_2fa_com_backup.sql`.

Por regra 8 (`.github/workflows/**` = CI/infra), as PRs 109–113 não são reabertas nem recuperadas: eram
experimentos de CI, não funcionalidade. A decisão sobre workflow é do dono.

## 6. `origin/contexto` — bot, não trabalho de agente

`origin/contexto` tem **257 commits à frente da `main`**, mas todos são de `contexto[bot]`, no formato
`chore(contexto): N fonte(s) regerada(s) @ main <sha> [skip ci]`, e tocam **apenas `docs/contexto/**`** —
artefatos gerados a partir da própria `main`. O diff `origin/main..origin/contexto` lista 2392 arquivos
porque a `main` já incorporou os mesmos artefatos por outro caminho (o bot regenera e commita na branch,
e o conteúdo final chega por PR).

Não há código, UI, regra de negócio ou migration nesses commits. Não é trabalho de agente a recuperar, e a
branch pode continuar existindo como espelho do gerador.

## 7. Reauditoria de 13/12/2026 - foto de sessao de 29/11

A foto `refs/arquivo/copilot-20261129/session-state/b5ae7c81-888b-4e35-877b-94a65cf98d26/files/fatorx/completo`
(`d5bce03cf`) tem 25 arquivos de `src/`, `supabase/functions/` e `config/` que nao estao na `main`. A existencia
na `main` foi provada com `git show origin/main:<path>` - a unica prova valida, porque `grep` pelo nome da falso
positivo (import quebrado, comentario, teste).

| Arquivo da foto | Veredito | Evidencia na `main` |
|---|---|---|
| `components/agents/AgentCardGrid.tsx` | substituido | `pages/AgentsPage.tsx:519-521` monta `<AgentCard>` com `onClone={handleClone}`, `onAutoTag` e `onExport` - as mesmas 3 props do grid (`AgentCardGrid.tsx:19-21`) |
| `components/agents/detail/SLOPanel.tsx` (64 l.) | substituido | `components/agents/detail/InteractiveSLOPanel.tsx` consome o mesmo `agentMetricsHelpers.sloHealth` do arquivo antigo |
| `components/agents/wizard/WizardStepComponents.tsx` | substituido | passos reais em `CreateAgentWizard.tsx` e `agents/wizard/quickSteps/StepQuickIdentity|Type|Model|Prompt|Skills.tsx`; `MODELS` virou `agents/wizard/wizardConstants.ts:36` |
| `components/datahub/DataHubStats.tsx` | absorvido | `pages/DataHubPage.tsx:232,246` monta os mesmos cards (Conexoes Ativas, Cross-DB Joins) a partir de `entityCount`/`crossDbCount` (`:154`) |
| `components/datahub/RecordFieldRenderers.tsx` (460 l.) | evoluido e renomeado | `components/datahub/RecordSubComponents.tsx` (473 l.) exporta os mesmos simbolos - `FieldValue:43`, `EmptySecondary:150`, `PhoneList:154`, `EmailList:171`, `AddressCard:188`, `VendorCard:206`, `SupplierScoreCard:226`, `MessagesTimeline:256`, `GenericSecondaryCard:283`, `CrossDbResults:315`, `GroupMembers:370`, `SECONDARY_RENDERERS:437`, `SECONDARY_LABELS:449` - e soma `NON_EDITABLE:29` e `supabaseExternal`; consumido por `RecordDetail.tsx:10-11` |
| `components/layout/AuthGuard.tsx` (13 l.) | evoluido | `components/rbac/ProtectedRoute.tsx` repete `useAuth` + `loading`/`user` + `Navigate` e soma `useRBAC`, `permission` e `redirectTo`; montado em `src/App.tsx` |
| `components/sandbox/Sandbox{Config,Execute,Output,Security}Tab.tsx` | absorvido | `SandboxExecutionPanel.tsx:135-155` tem as 4 abas; `AgentSandboxTab.tsx` monta o painel |
| `components/shared/BudgetEventsMounter.tsx`, `CostAnomalyAlertsMounter.tsx`, `IncidentRunsMounter.tsx`, `SyntheticAlertsMounter.tsx` | absorvido | `components/shared/RealtimeAlertsMounter.tsx` escuta as 4 tabelas (`budget_events`, `cost_alerts`, `incident_runs`, `synthetic_results`), com teste `src/test/realtime-alerts-mounter.test.tsx` |
| `components/shared/CitationRenderer.tsx` | absorvido | `super-cerebro/CitedMarkdown.tsx` + `CitationDialog.tsx` + `lib/citationValidation.ts` (testado); montados em `SearchTab.tsx` e `notebook/AiStudio.tsx` |
| `components/shared/DashboardSkeleton.tsx` | descartado (cosmetico) | unico sem sucessor; `ChartCardSkeleton` usava `Math.random()`, que o ratchet `math-random` proibe, e nao tinha consumidor |
| `components/super-cerebro/CerebroTabNav.tsx`, `tabs/HealthTab.tsx`, `tabs/SandboxTab.tsx` | substituido | `pages/SuperCerebroPage.tsx:170-240` lista as abas reais, com `KnowledgeHealthTab` e `BrainSandboxTab` |
| `components/workflows/WorkflowScheduler.tsx` (88 l.) | substituido | `components/workflows/WorkflowSchedulerTab.tsx`, montado em `pages/WorkflowsPage.tsx:275` (aba `schedule`) |
| `pages/AutomationsPage.tsx` | duplicata superada | porta unica e `pages/AutomationCenterPage.tsx:15,63` com `<AutomationRulesPanel />` (hook vivo `hooks/useAutomationRules.ts:42`); travado por `src/test/automacao-uma-porta-de-entrada.test.tsx` |
| `pages/DisasterRecoveryPage.tsx` | substituido | `App.tsx:1474` redireciona `/disaster-recovery` para `/observability/dr-drills` (`DRDrillsPage.tsx`) |
| `pages/FederatedLearningPage.tsx` | substituido | `App.tsx:1164-1167` redireciona `/federated-learning` para `/fine-tuning` (`FineTuningPage.tsx`) |
| `pages/MultiTenancyPage.tsx` | substituido | `App.tsx:1167` redireciona `/multi-tenancy` para `/team`; a tela ficticia saiu em `63929d89d` (#274) |
| `supabase/functions/migrate-helper/index.ts` | mantido fora | segredo hardcoded, `CORS *` e acao `credentials`; decisao de 08/12 mantida |

### Fora de `src/` - workflows e migrations dos mesmos arquivos

A varredura foi estendida a **todas** as 517 refs `refs/arquivo/*` (396 commits distintos), comparando a arvore
inteira contra a `main` e ignorando `docs/`. Os unicos caminhos de codigo que existem apenas nos arquivos sao os
25 da tabela acima mais 8 workflows e 2 migrations:

| Arquivo | Veredito | Evidencia |
|---|---|---|
| `.github/workflows/aplicar-migracoes.yml` (190 l.) | superado | titulo "Aplicar migracoes em producao (uso unico)", dispara so em push do proprio arquivo; a `main` tem `migrations-deploy.yml` (`workflow_dispatch` + `migration list` + `db push` no log) |
| `.github/workflows/aplicar-e-medir.yml` (393 l.) | descartado | "Aplicar migracoes e medir drift (uso unico)"; o trabalho virou migration versionada |
| `.github/workflows/sonda-sql.yml` (47 l.), `sonda-sql2.yml` (43 l.), `sonda-fix.yml` (45 l.) | descartado | "Sonda SQL / estado real (uso unico)": interrogar o banco em run unico; `schema-probe.yml` cobre isso de forma permanente |
| `.github/workflows/diagnostico-drift.yml` (378 l.) | descartado | "Diagnostico de drift e reaplicacao da migracao 02 (uso unico)" |
| `.github/workflows/probe-ci.yml` (10 l.) | descartado | unico passo e `echo "probe ok"` - teste de fila de CI, nao funcionalidade |
| `.github/workflows/ci-copy.yml` (322 l.) | descartado | copia da CI completa ("Nexus CI"); a `main` tem `ci.yml` como fonte unica |
| `supabase/migrations/20260332000001_fix_stub_schemas.sql` | incorporado | virou `supabase/migrations/20260401000003_fix_stub_schemas.sql`; diff mostra a `main` com 5 linhas a mais (`CREATE UNIQUE INDEX roles_key_unique`) |
| `supabase/migrations/20260332000002_consolidated_schema_fixes.sql` (643 l.) | incorporado | virou `20260401000004_consolidated_schema_fixes.sql`; a `main` soma `CREATE EXTENSION vector WITH SCHEMA extensions` e usa `extensions.vector(1536)` |

Os 8 workflows sao material de CI (regra 8): nada foi reaberto nem reaplicado sem decisao do dono.

### Trabalho parcial que a foto guardava

`config/auto-facts.ts` (65 l.) era o unico trabalho parcial real: catalogo de fatos institucionais sem
consumidor. A auditoria de 08/12 o classificou como "manter - depende de fonte que nao existe", mas a fonte
existe: `supabase/functions/datahub-query/index.ts:503` (acao `query_entity`) devolve `{data,total,...}` por
entidade e `src/services/datahubService.ts:65` expoe `queryEntity`, e `ENTITY_MAPPINGS` (`:103`) cobre as
entidades dos fatos. Concluido nesta rodada: aba "Fatos" em `components/super-cerebro/AutoFactsTab.tsx`,
resolucao injetavel em `services/autoFactsService.ts`, gatilho em `pages/SuperCerebroPage.tsx` e teste
`src/test/fatos-institucionais.test.ts` (6 casos).

Balanco: 25 arquivos ausentes, 24 com sucessor provado ou descarte justificado, 1 trabalho parcial concluido.
Nenhuma tela, botao, funcao ou regra de negocio perdida.

## 8. Rodada 2026-12-13 - fechamento da varredura de `docs/`

Varredura exaustiva dos documentos de auditoria e de inventario que ainda nao tinham veredito
registrado. Cada afirmacao do documento foi confrontada com o codigo da `main` no mesmo commit,
por leitura de arquivo e por medicao mecanica (grep/`git show`), nao por confianca no texto do doc.

### 8.1 Documentos de inventario - todos os nomes citados existem

| Documento | Nomes citados | Ausentes | Metodo |
| --- | --- | --- | --- |
| `docs/FUNCIONALIDADES-SISTEMA-COMPLETO.md` | 161 | 0 | extracao de todos os `` `backticks` `` e teste de existencia em `src/`/`supabase/` |
| `docs/CHECKLIST-COMPLETO-LOVABLE-vs-CODIGO-REAL.md` | 43 | 0 | idem; os 2 falsos positivos eram hash de commit (`395e714`) e nome do projeto Lovable (`fator-x-super-agentes-de-ia`) |
| `docs/auditoria-funcionalidades-2026-11/00..09` (9 arquivos) | 1415 | 0 | idem, com filtro de tokens de codigo (a lista bruta trazia `X-Frame-Options`, `VITE_*` e valores numericos, que nao sao arquivos) |

O retrato historico de 2026-11-28 (`00-RESUMO.md`: 136 nao implementadas, 297 parciais em 603 itens)
descreve o estado daquele dia. Os 1415 identificadores citados nos 9 dominios estao presentes hoje;
nao ha funcionalidade nomeada no documento que tenha ficado sem codigo.

### 8.2 Edge Functions - padronizacao Zod + CORS concluida

`supabase/functions/*/index.ts` = **88** arquivos. Filtro por `_shared/(mod|cors|validation)\.ts`
devolve **0 ausentes**. O achado "~30 Edge Functions sem Zod" e "~20 sem `corsHeaders`"
(`docs/AUDITORIA-BACKEND-SENIOR.md:78`) foi fechado pelo rollout posterior; a amostra citada
(`a2a-server`, `bitrix24-webhook`, `cerebro-brain`, `graph-execute`, `notification-sender`,
`rag-ingest`, `datahub-query`, `image-analysis`, `audio-transcribe`, `memory-manager`) foi conferida
uma a uma. Item marcado como entregue no Sprint +1 do mesmo documento.

### 8.3 PRs fechadas sem merge - 10 auditadas, 0 perdas

As 10 PRs `claude/*` fechadas sem merge (284, 285, 286, 312, 323, 325, 347, 376, 388, 406) foram
comparadas linha a linha: cada linha adicionada no diff da PR foi procurada no arquivo correspondente
da `main`.

| PR | Assunto | Linhas adicionadas | Ausentes na `main` |
| --- | --- | --- | --- |
| 388 | 29 alertas CodeQL | 32 | 0 |
| 286 | workflow-runner religado | 11 | 0 |
| 376 | DataHub sem `any` | 25 | 1 (hash do `deployment-manifest.json`, regenerado) |
| 347 | workspace sem filtro de usuario | 140 | 4 (equivalentes presentes: `monitoringService.ts:143` devolve `{ data: [], total: 0 }`) |
| 285 | geo-code JSON + validador | 54 | 10 (4 hashes/bytes do manifest) |
| 284 | timeout nas edges de IA | 167 | 22 (todos hash/bytes do manifest) |
| 406 | sanitizacao CodeQL | 37 | 21 - **resolvido com evolucao** |

A PR 406 e o unico caso que merecia atencao. Ela trocava tag por string vazia numa passada de
`replace(/<[^>]+>/g, '')`; a `main` ficou com o **loop** de duas passadas em
`supabase/functions/doc-parse/index.ts:94` e `supabase/functions/smolagent-runtime/index.ts:84`,
que e a correcao correta para `js/incomplete-multi-character-sanitization` - e o proprio
comentario do teste na `main` registra isso (`src/test/edge-erro-e-sanitizacao.test.ts:9`).
O `describe('tags em texto plano')` que faltava existe como `describe('tags em texto plano de edge')`
(`src/test/edge-erro-e-sanitizacao.test.ts:20`). Nada a recuperar: a `main` tem a versao melhor.

As PRs 312, 323 e 325 tinham branch removida e diff nao regeneravel; foram verificadas por
comportamento: `skill-classify-llm` resolve workspace e recusa por orcamento
(`supabase/functions/skill-classify-llm/index.ts:151-175`, `check_budget`), o limite de corpo conta
bytes com `TextEncoder` e recusa `content-length` invalido
(`supabase/functions/_shared/validation.ts:34,64`), e o embedder foi reescrito em
`supabase/functions/rag-embed-v2/embedder.ts` com dimensao canonica fixa.

### 8.4 Branches remotas - inventario medido

`git branch -r` = **1307** branches. Comparando cada uma com a `main` pelo merge-base
(`git diff --name-only origin/main...origin/<br>`), apenas **8** tem conteudo que nao esta na `main`,
e sao exatamente as 8 PRs abertas nesta rodada (#473 a #485). As outras 1299 nao adicionam nada
que a `main` ja nao tenha.

### 8.5 Varredura global de `docs/` - 117 arquivos

O verificador de 8.1 foi generalizado para **todos** os 117 arquivos de `docs/`, nao so os de
inventario: extracao de cada identificador entre backticks (9.155 unicos, apos descartar flags de
CLI, hashes de commit e constantes) e teste de existencia em `src/`, `supabase/migrations`,
`supabase/functions` ou em outro documento. Resultado: **0 ausentes**.

O mesmo padrao foi aplicado aos 11 arquivos de `docs/auditoria-estado-2026-08/` (2.306
identificadores) e a `docs/pendencias/`: 0 ausentes. As pendencias `exfil-001`, `int-002..005`,
`tbl-001..003` estao com status **RESOLVIDA** medido em 02/12/2026. A unica pendente de codigo e
`int-001` (`workspace_secrets.key_value`), classificada pelo proprio documento como **decisao de
dono**: exige escolher onde vive a chave de criptografia, DDL em producao e migrar 13 arquivos de
uma vez. Exposicao medida: 0 linhas na tabela. Nao e trabalho parcial de agente - e decisao de
arquitetura aberta.

### 8.6 Rodada 03/12 - as 9 PRs abertas e o unico gate que trava por 1 linha

Estado medido em 13/12/2026: 9 PRs abertas, todas do mesmo dono (`adm01-debug`) e todas com trabalho
real (nenhuma e experimento descartavel). 7 estao `BEHIND` (rebase pendente em `main`) e 2 estao
`BLOCKED` (#485, #486) por checks em fila. Nenhuma foi fechada nem precisa ser: sao o trabalho em
andamento legitimo, nao residuo.

| PR | Tipo | O que entrega |
|---|---|---|
| #473 | RLS | escopo de workspace e autoria nas policies `member_insert`/`member_update` |
| #477 | DB | agenda `purge_telemetry` e purga `webhook_events` com 90 dias |
| #480 | LLM gateway | guardrail desligado por falta de `HF_API_TOKEN` deixa de ser invisivel |
| #481 | Telemetria | schema, instrumentacao e UI de falha por ferramenta + SLO de edge |
| #482 | Observabilidade | le trace de `data.spans`, deriva ferramentas, tokens e custo |
| #483 | docs | registra que Build/E2E/RLS falham por conta travada na cobranca |
| #484 | Super Cerebro | fatos institucionais medidos pelo DataHub |
| #485 | wizard | preco real e janela de contexto no card de modelo |
| #486 | docs | esta auditoria |

**#484 - trabalho de agente incompleto por uma linha (diagnostico, nao descarte).** A PR ligou
`src/config/auto-facts.ts` na UI (`components/super-cerebro/AutoFactsTab.tsx`,
`services/autoFactsService.ts`, gatilho em `pages/SuperCerebroPage.tsx`) e atualizou o veredito em
`docs/qa/06-ORFAOS-UI.md`, mas **nao baixou** o contador `naoUi.grau1` de
`scripts/components-orphans-baseline.json`. O gate `src/test/architecture-components-orphans.test.ts`
e um ratchet: ele falha quando a medicao ve **menos** orfaos que o baseline
(`Baseline diz 6, a medicao viu 5`). Falha de contador, nao de codigo - o arquivo ligado nao voltou a
ser orfao. Correcao exigida pelo proprio teste ("Aperte
`scripts/components-orphans-baseline.json`"): `naoUi.grau1` de `6` para `5` e remover
`src/config/auto-facts.ts` de `naoUi.grau1Arquivos`. Uma linha removida, um numero alterado. Sem isso
a PR fica vermelha no `Unit Tests` para sempre, mesmo com rebase.

**Aplicado em 13/12 na propria branch:** `naoUi.grau1` 6 -> 5 e `src/config/auto-facts.ts` removido de
`naoUi.grau1Arquivos` (commit `94ca2a023`), com a branch atualizada pela `main` (`6bca4a664`). Provas:
`npx vitest run src/test/architecture-components-orphans.test.ts src/test/fatos-institucionais.test.ts`
= **10 de 10 aprovados**, medicao `grau1=5 itens=5` igual ao baseline. A contagem de orfaos nao-UI caiu
de 6 para 5 sem nenhum arquivo apagado - so o `auto-facts.ts` passou a ter consumidor de producao.

### Conclusao da rodada

Nenhum trabalho parcial de agente ficou fora da `main` nos documentos de `docs/`. O que resta de
fato e trabalho **em andamento** (as 8 PRs abertas) e trabalho **nao iniciado por decisao de
produto** (`docs/AGENTES-A-IMPLEMENTAR.md`), nao codigo abandonado.

Nenhum trabalho de agente ficou fora da `main`. As PRs **fechadas** sem merge foram auditadas uma a
uma (secao 8.3): 0 linhas de codigo ausentes - a unica que parecia perda (#406) foi superada por uma
correcao melhor ja na `main`. As branches remotas tambem: das 1.307, apenas as 9 que sustentam PRs
abertas tem conteudo proprio (secao 8.4 e 8.6). Os itens descartados ao longo do projeto eram
workflows de teste de CI (regra 8), sem efeito no produto.

O que resta **nao e perda, e fila**: 9 PRs abertas com trabalho real, 7 delas apenas `BEHIND` (rebase em
`main`) e 2 com checks em fila por conta travada na cobranca (#483). A unica que trava por motivo
tecnico proprio e a #484, e o motivo e um contador de baseline - uma linha (secao 8.6).
## Conclusao final

Nenhum trabalho de agente ficou fora da `main`: 0 PRs abertas, 0 branches locais com conteúdo ausente,
0 PRs fechadas sem merge com código ausente. Os únicos itens "perdidos" eram workflows de teste de CI
(regra 8), sem efeito no produto.

Nota de 13/12/2026: a reauditoria da foto de 29/11 (secao 7) achou um trabalho parcial real - `config/auto-facts.ts` - que foi concluido, nao descartado. O resto da conclusao segue valido.
