# Auditoria de `src/lib` (consumo, testes e varredura de riscos)

Retrato de 27/12/2026 sobre `origin/main` no commit `17efebc71`. Mudou o código, confira de novo.

## Escopo

- 116 arquivos `.ts`/`.tsx`: 110 módulos (18542 linhas) e 6 de teste.
- Consumo: imports lidos com o `preProcessFile` do TypeScript (inclui `import type` e `import()`), seguindo o grafo a
  partir de `src/main.tsx`.
- "Teste direto" = um arquivo de teste (`src/`, `tests/` ou `e2e/`) importa o módulo. Não mede cobertura de linhas.
- Não foi feita revisão linha a linha. Os achados abaixo são só os das buscas listadas.
- O levantamento anterior, de 16/08/2026, está em `docs/auditoria-estado-2026-08/08-lib-hooks-rbac.md`.

## Resultado

- Os 110 módulos são alcançados a partir de `src/main.tsx` (por import direto ou indireto). 37 têm um só importador
  fora dos testes. Ser importado não prova que a função roda nem que o banco responde.
- 33 módulos não têm teste direto (marcados com 0 na tabela).
- Sem ocorrência: `eval(`/`new Function(`, `innerHTML`, `any` explícito, `@ts-ignore`/`@ts-nocheck` e id de outro projeto
  Supabase.
- `console.*` só em `logger.ts` e no log de depuração de `signedUrlCache.ts:99`, coberto pelo único `eslint-disable`
  da pasta (linha 98).

## Achados

1. `researchConfig.ts:97-115` lê e grava `user_research_configs` pelo client de auth, contra o ADR 006 (todo `from()`
   passa pelo `supabaseExternal`). Hoje os dois clients apontam para o mesmo projeto, então não falha em execução.
2. `supabaseExtended.ts:52` chama a RPC `is_user_locked_out` pelo client de auth; o arquivo é exceção declarada do
   `scripts/ci/adr006-ratchet.mjs`.
3. `Math.random` aparece em `signedUrlCache.ts:158` (jitter de retry), `skills/llmClassificationQueue.ts:165`
   (padrão injetável do jitter da fila), `skillComposer/skillDraft.ts:451` e `slo/useDrilldownAuditLog.ts:152`
   (identificador local). Nenhum gera segredo ou token.
4. Guardam estado em `localStorage`: `agentService.ts`, `ingestionConfig.ts`, `metricsAlertRules.ts`, `replayState.ts`, `researchConfig.ts`, `signedUrlCache.ts`, `skills/attribution.ts`, `traceBookmarks.ts`, `validations/researchConfig.ts`.

## Tabela por módulo

Caminhos relativos a `src/lib/`. "Usos" = arquivos fora de teste que importam o módulo; "Testes" = arquivos de teste que
o importam.

| Módulo | Linhas | Usos | Testes |
| --- | ---: | ---: | ---: |
| `a11y.ts` | 29 | 30 | 0 |
| `a2ui.ts` | 39 | 2 | 1 |
| `ag-ui/index.ts` | 2 | 2 | 0 |
| `ag-ui/protocol.ts` | 123 | 1 | 1 |
| `agentBulkActions.ts` | 38 | 1 | 0 |
| `agentChangelog.ts` | 277 | 5 | 0 |
| `agentExportImport.ts` | 117 | 2 | 0 |
| `agentInvoke.ts` | 107 | 1 | 0 |
| `agentReadiness.ts` | 128 | 2 | 0 |
| `agentReadinessScore.ts` | 279 | 2 | 1 |
| `agentService.ts` | 294 | 48 | 3 |
| `agente/testeRapido.ts` | 60 | 2 | 1 |
| `aiStudio/contratoEdge.ts` | 144 | 1 | 1 |
| `alertMetrics.ts` | 126 | 4 | 0 |
| `auditService.ts` | 251 | 6 | 1 |
| `canary/criterios.ts` | 211 | 2 | 1 |
| `citationHighlight.ts` | 70 | 2 | 0 |
| `citationValidation.ts` | 167 | 1 | 1 |
| `commands.ts` | 15 | 2 | 0 |
| `curationHighlight.ts` | 108 | 1 | 1 |
| `downloadText.ts` | 9 | 2 | 0 |
| `edgeUrl.ts` | 9 | 3 | 0 |
| `frontmatter.ts` | 134 | 5 | 1 |
| `ingestionConfig.ts` | 60 | 3 | 1 |
| `invokeWithRetry.ts` | 42 | 1 | 1 |
| `lineDiff.ts` | 68 | 2 | 0 |
| `llm-price-table.generated.ts` | 42 | 2 | 2 |
| `llmModel.ts` | 33 | 1 | 1 |
| `llmPricing.ts` | 128 | 5 | 2 |
| `logger.ts` | 92 | 180 | 1 |
| `maturityScore.ts` | 87 | 1 | 0 |
| `mcp/index.ts` | 2 | 2 | 0 |
| `mcp/mcpClient.ts` | 198 | 2 | 1 |
| `mcp/mcpRegistry.ts` | 175 | 2 | 1 |
| `memory/tiers.ts` | 26 | 1 | 1 |
| `metricsAlertRules.ts` | 101 | 1 | 0 |
| `navegacao/permissoesMenu.ts` | 96 | 1 | 1 |
| `normalize.ts` | 97 | 7 | 2 |
| `notifications/preferencias.ts` | 95 | 3 | 1 |
| `openclawCompiler.ts` | 192 | 1 | 1 |
| `oracleExport.ts` | 245 | 3 | 0 |
| `oracleHistory.ts` | 97 | 4 | 0 |
| `otel-genai.ts` | 157 | 1 | 2 |
| `outline.ts` | 52 | 1 | 0 |
| `postgrestAvailability.ts` | 72 | 13 | 1 |
| `promptAutoFixers.ts` | 260 | 2 | 1 |
| `promptCompiler.ts` | 184 | 7 | 5 |
| `promptSectionLocator.ts` | 190 | 5 | 0 |
| `replayState.ts` | 77 | 1 | 0 |
| `researchConfig.ts` | 214 | 2 | 1 |
| `routePrefetch.ts` | 126 | 2 | 0 |
| `sanitize.ts` | 120 | 4 | 1 |
| `searchDsl.ts` | 176 | 1 | 1 |
| `securityGuards.ts` | 131 | 1 | 1 |
| `sentry.ts` | 109 | 3 | 1 |
| `sentryPrivacidade.ts` | 267 | 1 | 1 |
| `signedUrlCache.ts` | 319 | 6 | 1 |
| `skillComposer/skillDraft.ts` | 452 | 5 | 1 |
| `skills/attribution.ts` | 351 | 2 | 3 |
| `skills/calibrationCsv.ts` | 99 | 1 | 3 |
| `skills/calibrationGovernance.ts` | 193 | 2 | 1 |
| `skills/classificationEfficacy.ts` | 427 | 3 | 3 |
| `skills/departmentReclassification.ts` | 401 | 4 | 2 |
| `skills/descriptionEnrichment.ts` | 314 | 2 | 2 |
| `skills/installCapAudit.ts` | 119 | 5 | 1 |
| `skills/installCapLedger.ts` | 279 | 2 | 1 |
| `skills/installGuard.ts` | 170 | 5 | 2 |
| `skills/llmClassificationQueue.ts` | 362 | 4 | 2 |
| `skills/observability.ts` | 547 | 3 | 2 |
| `skills/promptAuditArtifact.ts` | 217 | 3 | 3 |
| `skills/promptDiff.ts` | 172 | 2 | 1 |
| `skills/promptEvidenceLedger.ts` | 294 | 2 | 1 |
| `skills/promptOverflowAlert.ts` | 143 | 3 | 1 |
| `skills/promptSimulation.ts` | 251 | 11 | 7 |
| `skills/queueFailureSummary.ts` | 180 | 1 | 1 |
| `skills/skillDemand.ts` | 526 | 4 | 8 |
| `skills/skillsSimulation.ts` | 1168 | 1 | 1 |
| `skills/thresholdCalibration.ts` | 395 | 6 | 9 |
| `slo/exportDrilldownPdf.ts` | 301 | 1 | 0 |
| `slo/failureModes.ts` | 98 | 1 | 1 |
| `slo/sloService.ts` | 156 | 5 | 2 |
| `slo/sloTargets.ts` | 67 | 4 | 2 |
| `slo/useDrilldownAuditLog.ts` | 176 | 2 | 0 |
| `sourceIdsSync.ts` | 46 | 1 | 1 |
| `supabaseExtended.ts` | 65 | 40 | 1 |
| `templateEngine.ts` | 61 | 1 | 1 |
| `traceBookmarks.ts` | 95 | 3 | 0 |
| `tracing.ts` | 183 | 4 | 2 |
| `tracing/traceEventMapper.ts` | 145 | 1 | 1 |
| `tracing/tracingExporters.ts` | 101 | 1 | 0 |
| `tracing/tracingTypes.ts` | 79 | 3 | 0 |
| `utils.ts` | 6 | 157 | 1 |
| `validations/agentSchema.ts` | 124 | 4 | 1 |
| `validations/agentVersionValidator.ts` | 229 | 2 | 0 |
| `validations/authSchemas.ts` | 51 | 2 | 0 |
| `validations/brazilianDocuments.ts` | 93 | 1 | 0 |
| `validations/contradictionSuggestions.ts` | 328 | 3 | 1 |
| `validations/dialogSchemas.ts` | 45 | 6 | 1 |
| `validations/guardrailPolicy.ts` | 35 | 1 | 1 |
| `validations/promptContradictions.ts` | 292 | 7 | 3 |
| `validations/promptSanitizer.ts` | 482 | 9 | 1 |
| `validations/quickAgentSchema.ts` | 308 | 16 | 2 |
| `validations/researchConfig.ts` | 54 | 1 | 1 |
| `validations/skillImport.ts` | 100 | 1 | 0 |
| `vault/formularioCredencial.ts` | 106 | 1 | 1 |
| `webVitals.ts` | 112 | 1 | 0 |
| `whatsappTarget.ts` | 29 | 1 | 1 |
| `widget/escapeEmbed.ts` | 11 | 1 | 1 |
| `wikilink.ts` | 140 | 6 | 1 |
| `workflows/exportTimeTravelReport.ts` | 297 | 1 | 0 |
