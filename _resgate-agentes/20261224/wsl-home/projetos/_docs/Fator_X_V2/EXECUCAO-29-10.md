# Fator_X_V2: execução de 29/10/2026

## Causas raiz

1. **A main reprova no `Security Audit`** (`npm audit --audit-level=critical --omit=dev`): 2 critical. Um é `dompurify`; o outro é `vitest`/`tinypool`, que iam para produção porque `@vitest/coverage-v8` estava em `dependencies`.
2. **Orçamento de GitHub Actions esgotado** (repo privado): o CI do #68 nem iniciou. **Depende do dono.**
3. Os outros vermelhos dos PRs (Lint & Typecheck, DB Drift) são de execuções de setembro, com log expirado. Na main atual, `tsc` e `eslint --max-warnings 0` passam.

## PR novo

| PR | O que é | Validação | Estado |
|---|---|---|---|
| **#68** | `@vitest/coverage-v8` → devDependencies + `npm audit fix` sem --force | audit critical/prod = 0; tsc ok; eslint ok; vitest com 6.222 testes, todos passando; build ok | **PRONTO quando** o orçamento de Actions voltar |

```
gh pr merge 68 -R adm01-debug/Fator_X_V2 --squash
```
Depois: `@dependabot rebase` em #61, #62, #63, #65 e #67. O #65 (@tiptap/react 2→3) é major; revisar antes de mesclar.

Restam highs que pedem major (zod 4, vite 8, tiptap 3). Eles não bloqueiam o gate (critical).

---
Gerado em 29/10/2026 pelo Claude (dev senior). Nada foi mesclado depois da regra do coordenador; só o #109 do Promo_Brindes_V1 entrou antes dela.
