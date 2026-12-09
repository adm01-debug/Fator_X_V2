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

Medido por `scripts/components-orphans.mjs`: 22 arquivos de UI (2.921 linhas) e 6 fora da UI
(440 linhas), todos com veredito em `06-ORFAOS-UI.md`. O unico que representava funcionalidade nao
entregue era `SandboxExecutionPanel.tsx` (510 linhas, sem tabela de configuracao). Foi ligado de ponta a ponta (tela, service e migration) na PR #419, o que derruba o baseline para 21.

## Conclusao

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
