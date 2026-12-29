# Calendário de revisão de segurança

O que roda sozinho hoje (conferido em `.github/` em 27/12/2026). **Não há revisão humana periódica agendada** nem
responsável ou prazo definidos: isso é decisão do dono.

| Quando                                      | O quê                                                                                                                  | Onde                                          |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Diário, 05:17 UTC                           | Copia os alertas do Dependabot para `/security/vulnerabilities`                                                        | `.github/workflows/sync-vulnerabilities.yml`  |
| Segunda, 05:17 UTC (e em push/PR)           | Análise estática CodeQL                                                                                                | `.github/workflows/codeql.yml`                |
| Segunda, 06:00 UTC                          | PRs de atualização de dependências                                                                                     | `.github/dependabot.yml`                      |
| Sexta, 06:42 UTC                            | Aviso de PR do Dependabot parada                                                                                       | `.github/workflows/anti-stale-dependabot.yml` |
| Todo PR e push                              | Job `Security Audit` (vulnerabilidade HIGH/CRITICAL de runtime bloqueia; exceções em `scripts/ci/audit-baseline.json`) | `.github/workflows/ci.yml`                    |
| PR que mexe em dependência ou em `.github/` | Dependency Review                                                                                                      | `.github/workflows/dependency-review.yml`     |

Exceção do `audit-baseline.json` tem `revisar_em`: vencida, o job falha.
