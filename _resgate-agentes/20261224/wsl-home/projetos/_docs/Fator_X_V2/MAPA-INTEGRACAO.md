# Fator_X_V2 — mapa de integração (21/11/2026)

Referência: `origin/main` em `b571324bf3`. Comparação por conteúdo, arquivo a arquivo. Só leitura: nada foi mesclado.

| Situação | Peças | Significado |
|---|---:|---|
| na main | 3 | já mesclada |
| incorporada | 5 | conteúdo já está na main (squash/cherry-pick) — pode apagar |
| superada | 4 | a main já tem versão mais nova dos arquivos — pode apagar |
| **pendente** | **6** | tem conteúdo que nunca entrou na main |
| erro | 0 | análise incompleta (git falhou/estourou o tempo) — NÃO apagar; rode de novo |

| gerada | 1 | branch de automação (contexto, gh-pages, release-please, dependabot) — a própria automação a mantém |

Das pendentes: **5 trabalhos únicos** (depois de juntar 2 duplicadas e 0 contidas em outra). PRs abertos: 1.

## Trabalhos pendentes únicos (ordem sugerida: com PR primeiro, depois menores)

| # | Peça | Onde | PR | Arquivos inéditos | Data | Último commit |
|---:|---|---|---|---:|---|---|
| 1 | `claude/fix-exfil-triggers-cron-1120-1629` | github | #130 | 2 | 2026-11-21 | fix(migrations): guarda to_regclass na partition trace_events_v2_2026_06 |
| 2 | `pr10-resolved` | local | — | 7 | 2026-09-05 | Merge origin/main into pr10, resolving conflicts in favor of main |
| 3 | `claude/chore-manutencao-local-261110-0831` | local | — | 7 | 2026-11-10 | fix(manutencao): alinha scripts ao lint e à formatação locais |
| 4 | `claude/chore-manutencao-261120-0840-f3ba4c69` (+1 iguais) | local | — | 8 | 2026-11-20 | style(manutencao): aplica correcoes locais verificadas |
| 5 | `pr10-local` | local | — | 184 | 2026-07-25 | fix(qa): corrigir bugs reais e estabilizar a suíte de testes (squashed) |

## Arquivos disputados (mais de um trabalho pendente mexe neles — risco de conflito)

| Arquivo | Trabalhos |
|---|---:|
| `package.json` | 2 |
| `src/components/automation/CronSchedulerPanel.tsx` | 2 |
| `package-lock.json` | 2 |
| `src/components/oracle/OracleHistory.tsx` | 2 |
| `src/pages/ChangeManagementPage.tsx` | 2 |
| `src/pages/BCPPage.tsx` | 2 |

## Podem ser apagadas sem perda (9)

Branches cujo conteúdo já está na main ou foi superado. Lista completa em `~/.cache/mapa-integracao/Fator_X_V2.json`.

- `fix/security-audit-main-29-10` (superada, local)
- `claude/chore-manutencao-261111-1942-e59883f0` (incorporada, local)
- `claude/chore-manutencao-261111-1942-e59883f0-autor` (incorporada, local)
- `claude/seguranca-workflows-261112` (incorporada, local)
- `claude/k6-4xx-esperado-261113` (incorporada, local)
- `claude/lint-zero-261112` (superada, local)
- `claude/fix-auth-primeira-mensagem-261114` (superada, local)
- `claude/infra-dep-review-261119-1434` (incorporada, local)
- `claude/fix-rls-16-tabelas-261115-0929` (superada, local)
