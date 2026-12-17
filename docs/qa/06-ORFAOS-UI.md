# Orfaos de UI — medicao e veredito

Fonte: `scripts/components-orphans.mjs` (medidor) + `scripts/components-orphans-baseline.json` (baseline)

- `src/test/architecture-components-orphans.test.ts` (guard). Medido em 08/12/2026.

**Grau 1: 15 arquivos / 1.386 linhas.** Grau 2 (cadeia de codigo morto): 0. (Era 21 / 2.411; as 6
`duplicata superada` foram removidas em 12/12/2026 ? ver Limpeza no fim. Antes disso era 22 / 2.921,
com `SandboxExecutionPanel` sem tela.)

O numero anterior em circulacao era **3.741 linhas**, de uma varredura manual que casava so
`from '...'`. Ela dava por orfao todo `lazy(() => import('@/pages/X'))` e todo import por string —
quase 8x de falso positivo. O medidor conta qualquer string entre aspas que termine em `/<basename>`.

Guard: o numero nao pode subir, e nao pode descer sem o baseline ser apertado. Testes nao contam
como consumidor (componente que so o teste importa nao chegou ao produto).

## Veredito por arquivo

| Arquivo                                  | Linhas | Veredito                                | Evidencia                                                                                                                                                                                                                                                                 |
| ---------------------------------------- | -----: | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `components/ui/*` (13)                   |  1.400 | manter — scaffold shadcn                | primitivos gerados pelo CLI; remover quebra a proxima tela criada por `npx shadcn add`                                                                                                                                                                                    |
| `pages/Index.tsx`                        |      6 | resto de scaffolding                    | `<Navigate to="/" replace />` — redireciona para a propria rota; nunca foi rota                                                                                                                                                                                           |
| `super-cerebro/tabs/HealthTab.tsx`       |    142 | duplicata superada, removido 12/12/2026 | sucessor `KnowledgeHealthTab.tsx`, e as contagens reais (chunks, KBs, agentes) ja aparecem em `OverviewTab.tsx:166-168`; 3 das 6 metricas sao constantes hardcoded (`score: 65`, `issues: 12`, `total: 50`) — mesmo defeito que removeu `RealtimeVectorCharts.tsx`        |
| `super-cerebro/tabs/SandboxTab.tsx`      |    166 | duplicata superada, removido 12/12/2026 | sucessor `BrainSandboxTab.tsx` (5 modos de contexto, custo, tamanho de contexto, "rodar todos")                                                                                                                                                                           |
| `super-cerebro/CerebroTabNav.tsx`        |     58 | duplicata superada, removido 12/12/2026 | `SuperCerebroPage.tsx:6` importa `Tabs` do shadcn e mantem estado de aba                                                                                                                                                                                                  |
| `workflows/WorkflowScheduler.tsx`        |     96 | duplicata superada, removido 12/12/2026 | `workflows/WorkflowSchedulerTab.tsx`: 3 ocorrencias de `cronLabels` em cada, mesma logica                                                                                                                                                                                 |
| `agents/wizard/WizardStepComponents.tsx` |    498 | duplicata superada, removido 12/12/2026 | `agents/wizard/QuickCreateWizard.tsx` + `agents/wizard/quickSteps/`                                                                                                                                                                                                       |
| `agents/detail/SLOPanel.tsx`             |     65 | duplicata superada, removido 12/12/2026 | `InteractiveSLOPanel.tsx` faz `computeSLO` + health inline (`:63-70`) + `SLOViolationTimeline`, montado em `AgentRichMetrics.tsx`. `buildSLOTargets` (`agentMetricsHelpers.ts:97`) fica sem consumidor por isso                                                           |
| `shared/LoadingSpinner.tsx`              |     35 | primitivo generico                      | sem consumidor, mas e spinner reutilizavel com `aria-label`; manter                                                                                                                                                                                                       |
| `workflows/SandboxExecutionPanel.tsx`    |    510 | **montado** (era o unico sem tela)      | limites de execucao por agente; agora tem tabela (`agent_sandbox_configs`, migration `20261208010000`), service, wrapper `agents/detail/AgentSandboxTab.tsx` montado em `AgentDetailPage.tsx` e execucao pelo `code-interpreter-execute` (historico em `code_executions`) |

Nenhum dos 21 restantes era trabalho parcial inacabado. Os 4 primeiros grupos de duplicata tem
sucessor vivo no produto; `SandboxExecutionPanel` era o unico que representava feature nao entregue
e foi entregue: a decisao de arquitetura (tabela propria por agente, historico reaproveitando
`code_executions`) esta na migration `20261208010000_sandbox_config_por_agente.sql`, e o painel
esta montado em `AgentDetailPage.tsx` via `AgentSandboxTab`.

## Orfaos fora da UI (hooks, lib, utils, config, services)

O mesmo medidor roda em `src/hooks`, `src/lib`, `src/utils`, `src/config` e `src/services`
(`medirOrfaosNaoUi`), com baseline proprio em `components-orphans-baseline.json` → `naoUi`.

**Grau 1: 4 arquivos.** Medido em 17/12/2026, depois de `config/auto-facts.ts` (13/12) e
`config/huggingface.ts` (17/12) ganharem consumidor. Era 6 em 08/12/2026, depois de `brazilianDocuments.ts` e
`invokeWithRetry.ts` ganharem consumidor (PRs #416 e #417) — os dois eram orfaos e foram ligados.

| Arquivo                               | Linhas | Veredito                                         | Evidencia                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------- | -----: | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hooks/useRetryAction.ts`             |    115 | manter — redundante com o motor vivo             | embrulha `executeWithCircuitBreaker`/`executeWithRetry` de `retryEngineService` para uso em componente, mas `RetryEnginePanel.tsx` exibe presets e `useAutomation.ts` le os breakers direto. Retry de edge agora passa por `invokeWithRetry` (ligado nas leituras do DataHub). Nao apagar: e a unica ponte pronta entre o motor e um componente com toast/loading                                                                                                                                                                                  |
| `config/env.ts`                       |     47 | manter — contradiz o desenho de degradacao       | `validateEnv()` lanca se faltar `VITE_SUPABASE_URL`/`PUBLISHABLE_KEY`, mas `client.ts:8` expoe `isSupabaseConfigured` e `AuthContext.tsx:38` usa esse booleano para rodar sem Supabase. Ligar `env` no bootstrap quebraria esse modo                                                                                                                                                                                                                                                                                                               |
| `config/auto-facts.ts`                |     65 | **ligado em 13/12 - a fonte que faltava existe** | catalogo de fatos institucionais sem consumidor. `supabase/functions/datahub-query/index.ts:503` (acao `query_entity`) devolve `{data,total,...}` por entidade e `src/services/datahubService.ts:65` expoe `queryEntity`. Virou a aba "Fatos" do Super Cerebro: `components/super-cerebro/AutoFactsTab.tsx` + `services/autoFactsService.ts` + gatilho em `pages/SuperCerebroPage.tsx`, com teste `src/test/fatos-institucionais.test.ts` (6 casos). Os 15 fatos de `config_regras_negocio` ficam listados como "aguardando fonte" em vez de sumir |
| `config/huggingface.ts`               |    173 | **ligado em 17/12 (parcial)**                    | `TEI_DOCKER_COMMANDS` e `HF_MODELS_RAG` passam a alimentar o bloco "Self-Hosted (TEI)" de `components/settings/HuggingFaceTab.tsx` (aba montada em `pages/SettingsPage.tsx:398`), que antes trazia um `docker run` escrito a mao para so um dos dois endpoints. Guard: `src/test/hf-tei-self-hosted.test.ts`. O resto do arquivo segue sem consumidor de front por desenho: o contrato vivo dos ids e `supabase/functions/_shared/hf-config.ts:27-35` (declarado em `src/services/hfConfigService.ts:5-13`), em Deno                               |
| `config/huggingface-models.ts`        |     32 | manter — catalogo de referencia                  | tabela de 13 modelos com custo por 1M (tier, contexto, capabilities); `BrainModule.tsx:16` tem lista propria (`id`/`title`) que nao usa esses campos. Nao ha UI parcial esperando por ele                                                                                                                                                                                                                                                                                                                                                          |
| `services/skillsSimulationService.ts` |      8 | manter — barril legado                           | `export *` de `@/lib/skills/skillsSimulation`, que tem consumidor real (`SkillSimulationPanel.tsx:23`); o docstring diz "para os consumidores que ja importavam daqui", e hoje nenhum importa. Remover seria churn                                                                                                                                                                                                                                                                                                                                 |

## Limpeza de 12/12/2026

As 6 duplicatas superadas abaixo foram apagadas por nao terem consumidor nem teste que as importe, com o
sucessor vivo montado no produto. Nenhuma funcionalidade sai: cada linha de cada arquivo tem equivalente no
sucessor, e o baseline (`grau1`) foi apertado de 21 para 15 no mesmo commit.

| Removido                                 | Linhas | Sucessor vivo no produto                                                                                                                     |
| ---------------------------------------- | -----: | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `super-cerebro/tabs/HealthTab.tsx`       |    142 | `KnowledgeHealthTab.tsx` (aba montada em `SuperCerebroPage.tsx`)                                                                             |
| `super-cerebro/tabs/SandboxTab.tsx`      |    166 | `BrainSandboxTab.tsx`                                                                                                                        |
| `super-cerebro/CerebroTabNav.tsx`        |     58 | `Tabs` do shadcn + estado de aba em `SuperCerebroPage.tsx:6`                                                                                 |
| `workflows/WorkflowScheduler.tsx`        |     96 | `WorkflowSchedulerTab.tsx`, montado em `WorkflowsPage.tsx:277`                                                                               |
| `agents/wizard/WizardStepComponents.tsx` |    498 | `QuickCreateWizard.tsx` + `quickSteps/`; Passo Memoria/RAG/Deploy existem em `MemoryModule`/`RAGModule`/`DeployModule` de `AgentBuilder.tsx` |
| `agents/detail/SLOPanel.tsx`             |     65 | `InteractiveSLOPanel.tsx` + `SLOViolationTimeline`, montados em `AgentRichMetrics.tsx`                                                       |

`hooks/useRetryAction.ts` continua mantido pela razao registrada na tabela acima.

## Alcancabilidade a partir de `src/main.tsx` (14/12/2026)

O medidor por string acima da por usado qualquer arquivo cujo nome aparece entre aspas. Isso deixa
passar tres casos: barrel que so re-exporta (`export { X } from './X'` contava como uso de `X`),
homonimo (`@/hooks/use-toast` "consumia" `components/ui/use-toast.ts`) e pastas fora das listas
medidas (`src/data`, `src/types`, `src/stores`, `src/integrations`). `medirInalcancaveis` resolve os
imports pelo compilador do TypeScript (`tsconfig.app.json`), anda a partir de `src/main.tsx` e lista o
que nenhum caminho alcanca. Baseline em `components-orphans-baseline.json` → `alcancabilidade`, guard em
`src/test/architecture-components-orphans.test.ts`.

**30 arquivos** (eram 31 ate 17/12/2026; `config/huggingface.ts` saiu da lista ao ser ligado — ver
`11-ORFAOS-VARREDURA-2026-12-17.md`, que mede o mesmo eixo mais as rotas sem porta de entrada). Os 20 que o
medidor antigo ja via (tabelas acima e `grau1Arquivos`) mais os que escapavam:

| Arquivo                                         | Por que escapava                               | Veredito                                                                                             |
| ----------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `components/agent-builder/ui/StepIndicator.tsx` | so re-export em `agent-builder/ui/index.ts:13` | manter — superado: o indicador de passo vivo esta inline em `AgentBuilderLayout.tsx:262-296`         |
| `components/charts/ChartAnnotation.tsx`         | so re-export em `charts/index.ts:8`            | manter — nenhuma tela passa anotacoes; primitivo sem uso                                             |
| `components/ui/use-toast.ts`                    | homonimo de `hooks/use-toast`                  | manter — scaffold do shadcn que so re-exporta o hook vivo (`ui/toaster.tsx:1`)                       |
| `components/automation/index.ts`                | barrel, fora do criterio por nome              | manter — paineis sao importados direto (`AutomationCenterPage.tsx:6-8`)                              |
| `hooks/index.ts`                                | barrel                                         | manter — todo consumidor importa `@/hooks/<arquivo>`                                                 |
| `stores/index.ts`                               | barrel, pasta nao medida                       | manter — idem                                                                                        |
| `data/curatedSkills.ts`                         | pasta nao medida; so testes importam           | manter — espelho TS do seed de `skill_registry`, usado por 3 testes e pela recarga da PR #489        |
| `integrations/supabase/types.extended.ts`       | pasta nao medida                               | manter — o proprio cabecalho (`:4-5`) diz que vira redundante quando `types.ts` for regerado         |
| `types/hfTypes.ts`                              | pasta nao medida                               | manter — ja marcado `MORTO_OU_ABANDONADO` em `docs/auditoria-estado-2026-08/08-lib-hooks-rbac.md:47` |
| `services/middlewarePipelineService.ts`         | so re-export em `services/index.ts` e testes   | manter — desligado por decisao (`docs/adr/009-middleware-pipeline-desligado.md`)                     |
| `services/types/middlewarePipelineTypes.ts`     | so o servico acima o importa                   | manter — acompanha o servico desligado                                                               |

Nenhum dos 11 e funcionalidade pela metade: sao barrels, duplicatas superadas ou codigo desligado por
decisao. O ganho do medidor e travar o proximo: arquivo novo que nenhuma tela alcanca reprova no CI,
mesmo que um barrel o re-exporte.
