# Auditoria byte a byte das branches — 23/12/2026

Ordem do dono: nenhuma branch ou PR é apagada sem prova de que o trabalho já está na `main`
ou em `claude/merge-fold-582-2212-2400` (a fold da #607). Este documento registra a prova.

Método: para cada `refs/heads` remoto, `git cherry HEAD origin/<branch>` (mostra commit cujo patch
**não** existe na fold) + `git diff` por arquivo. Linha de base: `6968b70fd`.

## Incorpradas (prova: `git rev-list --count HEAD..origin/<branch>` = 0)

| Branch                                               | Estado                                              |
| ---------------------------------------------------- | --------------------------------------------------- |
| `claude/feat-branches-antigas-fold-261221-1900`      | ancestral da fold                                   |
| `claude/feat-lote-prs-261223-0830`                   | ancestral da fold                                   |
| `computador_local`                                   | ancestral da fold                                   |
| `claude/fix-contexto-banco-indisponivel-261223-0800` | nenhum patch exclusivo                              |
| `claude/fix-fold-582-conflito-ci-261223-1100`        | nenhum patch exclusivo                              |
| `contexto`                                           | só regeneração automática (`[skip ci]`), 0 arquivos |

## Conteúdo idêntico (arquivos comparados um a um)

| Branch                                       | Evidência                                                                     |
| -------------------------------------------- | ----------------------------------------------------------------------------- |
| `claude/chore-auditoria-design-261223-0925`  | `AUDITORIA.md`, `BRIEFING.md`, `PADRAO-ALVO.md`, `PLANO-150.md` — **IGUAL**   |
| `claude_pink/sleepy-shannon-9mdsz1`          | `.gitignore`, `AGENTS.md`, `RUNBOOK.md`, `adr006-ratchet.mjs` — **IGUAL**     |
| `claude/feat-creditos-ia-261223-1545`        | `CreditosIA*Page.tsx`, `creditosIAService.ts`, `routePrefetch.ts` — **IGUAL** |
| `claude/chore-auditoria-sandbox-261223-0900` | `docs/qa/05-PROGRESSO.md` — conteúdo já absorvido                             |

## Superadas pela fold (a fold tem mais)

| Branch                                                              | O que a branch faria                                                                                                                          | Veredito                                                                        |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `claude/feat-creditos-ia-261223-1545` (`App.tsx`, `AppSidebar.tsx`) | **removeria** `SecondFactorRequiredGate`, `/portal/agente` e o filtro RBAC do menu                                                            | fold tem +11 e +12 linhas que a branch não tem. Regressão se aplicada           |
| `copilot/infra-prune-guarda-main-231223-2305`                       | versão anterior do guard de `edge-prune.yml` (sem a leitura da main remota e sem o jq v3)                                                     | fold já tem a versão melhor (4 ocorrências de `origin/main:supabase/functions`) |
| `copilot/infra-resgata-migrations-drift-231223-2320`                | as 10 migrations + remoção de comentário                                                                                                      | migrations **já presentes** na fold (verificado arquivo a arquivo)              |
| `claude/resgate-530-543-547-261223-1105` (`hf-autotrain`)           | +185 linhas: **só reformatação de lint** (aspas, quebras, tipos documentais `TracesLlmCall`/`HfModel`). Mesmas 8 ações do Zod, mesmo contrato | nada funcional exclusivo                                                        |
| `dependabot/*` (react, sentry, sonner, lucide)                      | **regridem** versões: `@supabase/supabase-js` 2.120.1→2.120.0, `lucide-react` 1.90.0→0.462.0, `react-router-dom` 7.18.8→7.18.7                | fold está à frente em todas                                                     |

## Reintroduzem o Bitrix24 — NÃO resgatar

| Branch                                               | Por quê                                                                                                                                                                                               |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `copilot/feat-monitor-eventos-crm-261231`            | **adiciona aba Bitrix24** e importa `listRecentBitrix24Events` de `bitrix24WebhookService`                                                                                                            |
| `copilot/chore-aposenta-edges-bitrix-fatorx-261231`  | importa `Bitrix24Connect`/`Bitrix24WebhookPanel` em `SettingsPage` e `ToolsPage`; adiciona `syncFromBitrix24()` que invoca a edge `crm-bitrix-sync`; troca evento de `CRM_Event` para `Bitrix24_Sync` |
| `copilot/infra-aposenta-bitrix-fatorx-261224-0000`   | contraparte de infra acima                                                                                                                                                                            |
| `copilot/infra-restaura-crm-bitrix-sync-231223-2310` | "restaura" — declara as 4 edges Bitrix no manifesto                                                                                                                                                   |
| `copilot/fix-painel-eventos-erro-261231`             | `Bitrix24WebhookPanel` — painel de integração aposentada                                                                                                                                              |

Estas cinco foram escritas **antes** do sunset e apontam para edges e componentes que **não existem mais** —
verificado: `supabase/functions/{crm-bitrix-sync,bitrix24-oauth,bitrix24-webhook,bitrix24-api}` ausentes e
`src/services/bitrix24WebhookService.ts`, `src/components/integrations/Bitrix24Connect.tsx`,
`src/components/integrations/Bitrix24WebhookPanel.tsx` ausentes. Aplicar qualquer uma delas **quebra o build**
por import não resolvido. O conteúdo fica preservado no GitHub — nada é apagado.

## Conclusão

- Trabalho exclusivo relevante: **0** (zero)
- Branches que seriam regressão se aplicadas: **7**
- Dados perdidos: **0**

As branches só podem ser apagadas depois do merge da #607, e as 5 do Bitrix devem ser fechadas
com nota, não mergeadas.
