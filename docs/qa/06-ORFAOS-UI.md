# Orfaos de UI — medicao e veredito

Fonte: `scripts/components-orphans.mjs` (medidor) + `scripts/components-orphans-baseline.json` (baseline)
+ `src/test/architecture-components-orphans.test.ts` (guard). Medido em 08/12/2026.

**Grau 1: 21 arquivos / 2.411 linhas.** Grau 2 (cadeia de codigo morto): 0. (Era 22 / 2.921 antes de
`SandboxExecutionPanel` ser montado — ver abaixo.)

O numero anterior em circulacao era **3.741 linhas**, de uma varredura manual que casava so
`from '...'`. Ela dava por orfao todo `lazy(() => import('@/pages/X'))` e todo import por string —
quase 8x de falso positivo. O medidor conta qualquer string entre aspas que termine em `/<basename>`.

Guard: o numero nao pode subir, e nao pode descer sem o baseline ser apertado. Testes nao contam
como consumidor (componente que so o teste importa nao chegou ao produto).

## Veredito por arquivo

| Arquivo | Linhas | Veredito | Evidencia |
|---|---:|---|---|
| `components/ui/*` (13) | 1.400 | manter — scaffold shadcn | primitivos gerados pelo CLI; remover quebra a proxima tela criada por `npx shadcn add` |
| `pages/Index.tsx` | 6 | resto de scaffolding | `<Navigate to="/" replace />` — redireciona para a propria rota; nunca foi rota |
| `super-cerebro/tabs/HealthTab.tsx` | 142 | duplicata superada | sucessor `KnowledgeHealthTab.tsx`, e as contagens reais (chunks, KBs, agentes) ja aparecem em `OverviewTab.tsx:166-168`; 3 das 6 metricas sao constantes hardcoded (`score: 65`, `issues: 12`, `total: 50`) — mesmo defeito que removeu `RealtimeVectorCharts.tsx` |
| `super-cerebro/tabs/SandboxTab.tsx` | 166 | duplicata superada | sucessor `BrainSandboxTab.tsx` (5 modos de contexto, custo, tamanho de contexto, "rodar todos") |
| `super-cerebro/CerebroTabNav.tsx` | 58 | duplicata superada | `SuperCerebroPage.tsx:6` importa `Tabs` do shadcn e mantem estado de aba |
| `workflows/WorkflowScheduler.tsx` | 96 | duplicata superada | `workflows/WorkflowSchedulerTab.tsx`: 3 ocorrencias de `cronLabels` em cada, mesma logica |
| `agents/wizard/WizardStepComponents.tsx` | 498 | duplicata superada | `agents/wizard/QuickCreateWizard.tsx` + `agents/wizard/quickSteps/` |
| `agents/detail/SLOPanel.tsx` | 65 | duplicata superada | `InteractiveSLOPanel.tsx` faz `computeSLO` + health inline (`:63-70`) + `SLOViolationTimeline`, montado em `AgentRichMetrics.tsx`. `buildSLOTargets` (`agentMetricsHelpers.ts:97`) fica sem consumidor por isso |
| `shared/LoadingSpinner.tsx` | 35 | primitivo generico | sem consumidor, mas e spinner reutilizavel com `aria-label`; manter |
| `workflows/SandboxExecutionPanel.tsx` | 510 | **montado** (era o unico sem tela) | limites de execucao por agente; agora tem tabela (`agent_sandbox_configs`, migration `20261208010000`), service, wrapper `agents/detail/AgentSandboxTab.tsx` montado em `AgentDetailPage.tsx` e execucao pelo `code-interpreter-execute` (historico em `code_executions`) |

Nenhum dos 22 era trabalho parcial inacabado. Os 4 primeiros grupos de duplicata tem sucessor vivo
no produto; `SandboxExecutionPanel` era o unico que representava feature nao entregue e foi entregue:
a decisao de arquitetura (tabela propria por agente + historico reaproveitando `code_executions`)
esta na migration `20261208010000_sandbox_config_por_agente.sql`.
