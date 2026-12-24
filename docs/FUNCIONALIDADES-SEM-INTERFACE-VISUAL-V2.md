# 🕳️ Funcionalidades sem Interface Visual Completa — V2

> **Documento gerado:** 2026-04-21
> **Escopo:** Auditoria atualizada pós-V6 — cruza o estado real do código (`src/services/`, `src/hooks/`, `src/lib/`, `supabase/functions/`) com o consumo real em `src/pages/` e `src/components/`.
> **Metodologia:** grep de imports + invocações `supabase.functions.invoke()` + análise de uso real (não apenas presença em `index.ts`).
> **Versão anterior:** [V1](./FUNCIONALIDADES-SEM-INTERFACE-VISUAL.md) (2026-04-16).

---

## ⚠️ Leia primeiro — o que mudou depois deste documento

Este documento e de **2026-04-21**. O texto abaixo fica como registro historico;
a situacao real mudou em dois pontos e nao se deve agir pelos numeros antigos:

1. **O Bitrix24 saiu do sistema.** As edges `bitrix24-api`, `bitrix24-oauth` e
   `bitrix24-webhook` (linhas 37-39, 164-166, 300, 316) **nao existem mais** —
   foram extintas no sunset, e `ToolsPage`/`SettingsPage` estao limpos. Toda
   referencia a "conectar Bitrix24" e a "console de webhooks" e obsoleta: o CRM
   nativo (tabelas `deals`/`contacts` + `crm-event-dispatch`) e o `crm_nativo`
   nos templates de agente assumem o papel.
2. **Cobertura de UI medida em 2026-12-23:** o guard `check-ui-coverage` acusa
   **437 de 546** objetos de backend citados por modulo alcancavel a partir de
   `src/App.tsx`; os 109 restantes estao justificados um a um na baseline
   (`scripts/ci/ui-coverage-baseline.json`), todos por desenho (particoes
   mensais, helpers de cron/policy, views de auditoria de CI). Nao ha objeto de
   backend sem tela e sem justificativa.

## 📊 1. Sumário Executivo

| Camada | Total | Sem UI / Parcial | % Órfão | Δ vs V1 |
|---|---:|---:|---:|---:|
| **Edge Functions** | 63 | 12 | **19%** | ⬇️ -10pp |
| **Services frontend** | 93 | ~25 | **27%** | ⬇️ -9pp |
| **Hooks customizados** | 26 | 0 | **0%** | ⬇️ -19pp ✅ |
| **Stores Zustand** | 6 | 0 | **0%** | ⬇️ -33pp ✅ |
| **Libs de infraestrutura** | 18 | 8 | **44%** | ➡️ +1pp |
| **Páginas placeholder** | 98 | 3 | **3%** | ⬇️ -1pp |

> **Diagnóstico geral:** Capacidade exposta ao usuário evoluiu de **~65% (V1)** para **~75% (V2)**. As maiores conquistas: hooks e stores 100% consumidos. Os maiores débitos remanescentes: integrações externas (Bitrix24/WhatsApp/A2A) e libs de infraestrutura (MCP Registry, Tracing, OTel).

---

## Estado real verificado em 2026-12-01

> Reauditoria feita medida por medida neste repositorio, na `main` em `bcb2a01b`.
> Cada linha abaixo foi confirmada por `grep` de import **e** de montagem JSX.

### 1. Edge Functions antes listadas como orfas: **0 orfas**

| Edge | Consumidor real |
|---|---|
| `oracle-council` | OraclePage |
| `oracle-research` | OraclePage (modo Deep Research) |
| `guardrails-engine` | painel Guardrails do AgentBuilder |
| `bitrix24-api` | `ToolsPage` -> `Bitrix24ApiTester` |
| `bitrix24-oauth` | `ToolsPage` -> `Bitrix24Connect` |
| `bitrix24-webhook` | `ToolsPage` -> `Bitrix24WebhookPanel` |
| `whatsapp-webhook` | `ToolsPage` -> `WhatsAppWebhookPanel` + `whatsappWebhookService` |
| `a2a-server` | `DeploymentsPage:33` -> `A2APanel` |
| `agent-conversational-builder` | `AgentBuilderLayout:27` -> `ConversationalBuilder` |
| `doc-ocr` | painel de OCR em Knowledge |
| `rag-ingest` | ingestao em Knowledge |
| `text-to-speech` | AI Studio |

### 2. Services antes listados como sem UI: todos montados

| Service | Tela que o consome |
|---|---|
| `contextTiersService` | `SuperCerebroPage:231` -> `ContextTiersTab` (aba "tiers") |
| `progressiveSkillLoader` | SkillsMarketplacePage |
| `widgetService` | `DeploymentsPage:102` -> `WebWidgetPanel` |
| `agentCardService` | painel A2A |
| `agentHandoffService` | `RoutingConfigPage` |
| `productMockupService` | `ToolsPage` -> `ProductMockupPanel` |
| `middlewarePipelineService` | `MonitoringPage:682` -> `MiddlewarePipelinePanel` |
| `costCalculatorService` | widget de simulacao de custo |
| `healthAlertsService` | `App.tsx:228` -> `HealthAlertsMounter` (global) |

### 3. Libs de infraestrutura: todas com tela

| Lib | Tela |
|---|---|
| `lib/otel-genai.ts` | `MonitoringPage:688` -> `GenAIProtocolPanel` (aba Protocolo) |
| `lib/ag-ui/` | consumida por `useStreamingResponse` (chat streaming) |
| `lib/tracing/` | `MonitoringPage` (aba Tracing) |
| `lib/webVitals.ts` | `src/main.tsx` (RUM global) |
| `lib/mcp/` | `ToolsPage` -> `MCPServerManager` |

### 4. Paginas placeholder: nenhuma das 3 continua minima

`RoutingConfigPage`, `EmailCalendarTriggersPage` e `MobileSDKPage` foram expandidas depois desta
auditoria. Nenhuma exibe apenas documentacao estatica.

---

## Debitos — estado verificado em 2026-12-09

Dois dos quatro debitos abaixo foram fechados por migration que ja esta aplicada no projeto oficial
(`supabase migration list` contra `qdlnzopxrlsoljcrcmzv` = 0 pendentes, run 48312659964).

| Item | Estado |
|---|---|
| Marketplace de agentes | **aberto — decisao de produto.** Nao existe tabela, coluna de visibilidade, RPC de compra nem fluxo de publicacao. Construir = feature nova com DDL e decisao de preco |
| Squads de agentes | **aberto — decisao de produto.** Sem modelagem no banco e sem componente; a promessa foi retirada da UI e falta decidir se vira feature |
| Context Tiers L0/L1/L2 preenchidos | **fechado.** `20261130150000_context_l0_usa_colunas_reais.sql` cria `trg_chunks_fill_context_tiers` (`BEFORE INSERT OR UPDATE OF content`) e faz o backfill de `l0_abstract`/`l1_overview`; consumido por `contextTiersService.ts:29` -> `ContextTiersTab.tsx` |
| Forum publico sem `is_published` na projecao | **fechado.** `20261126130000_forum_safe_views_is_published.sql` poe `WHERE is_published` nas duas views `_safe`, e `knowledgeManagementService.ts:328,341,365` le exatamente essas views; as escritas seguem nas tabelas |

---

## Componentes órfãos ? verificação byte a byte em 2026-12-13

Varredura: nome do arquivo não aparece em nenhum outro `.ts`/`.tsx` de `src/`. 15 resultados.
9 são primitivos shadcn (`accordion`, `aspect-ratio`, `carousel`, `context-menu`, `input-otp`,
`menubar`, `navigation-menu`, `resizable`, `ui/*`) e ficam: são biblioteca, não feature.
Os 6 restantes foram lidos um a um. **Nenhum é funcionalidade removida** ? cada um é uma iteração
anterior substituída por versão mais completa, ou feature de camada de dados que não existe neste projeto.

| Arquivo | Linhas | Veredito | Evidência |
|---|---|---|---|
| `src/components/super-cerebro/CerebroTabNav.tsx` | ? | **iteração anterior.** Nav de 9 abas com emoji, substituída por 22 `TabsTrigger` inline na página. As 2 abas que só existem no nav (`facts`, `collections`) nunca tiveram componente: não há `FactsTab.tsx` nem `CollectionsTab.tsx` em `src/components/super-cerebro/` | `SuperCerebroPage.tsx:170-191`; 0 imports de `CerebroTabNav` |
| `src/components/super-cerebro/tabs/HealthTab.tsx` | 141 | **iteração anterior.** Versão mais pobre de saúde do cérebro | substituída por `KnowledgeHealthTab.tsx` (179 linhas), renderizada em `SuperCerebroPage.tsx:237` |
| `src/components/super-cerebro/tabs/SandboxTab.tsx` | 165 | **iteração anterior.** Versão mais pobre do sandbox | substituída por `BrainSandboxTab.tsx` (205 linhas), renderizada em `SuperCerebroPage.tsx:240` |
| `src/components/agents/wizard/WizardStepComponents.tsx` | 497 | **iteração anterior.** Wizard de 7 passos (Identity, Type, Model, Prompt, Tools, Memory, Knowledge, Deploy) sem validação, sem diagnóstico de prompt e sem passo de skills | wizard vivo = `QuickCreateWizard.tsx:28-32` ? `quickSteps/StepQuickIdentity|Type|Model|Prompt|Skills` + diagnósticos/variantes/preflight (19 componentes em `quickSteps/`), usado por `CreateAgentWizard.tsx` |
| `src/hooks/useRetryAction.ts` | 114 | **nunca ligado.** Hook genérico que embrulha `executeWithRetry`/`executeWithCircuitBreaker` com toast; o serviço já tem painel próprio em produção | `RetryEnginePanel.tsx:3` (?Wires retryEngineService into MonitoringPage?) | 
| `src/config/auto-facts.ts` | 64 | **bloqueado por camada de dados.** "Fatos institucionais" derivados de `config_regras_negocio` (banco externo `bancodadosclientes`), que não existe neste projeto | `grep -n config_regras_negocio src/**/*.{ts,tsx}` = só o próprio `auto-facts.ts:3,20`; 0 consumidores |
| `src/config/huggingface-models.ts` + `src/types/hfTypes.ts` | ? | **bloqueado por schema.** Tipos de RAGAS, `embedding_configs`, `nlp_extractions`, `guardrail_ml_logs`, `model_pricing_v2`: nenhuma dessas 5 tabelas está em `src/integrations/supabase/types.ts` e não há migration que as crie | 0 hits de cada tabela em `supabase/migrations/` e em `types.ts`; 0 consumidores dos 2 arquivos |
| `src/integrations/supabase/types.extended.ts` | ? | **obsoleto pelo critério do próprio arquivo** (comentário: fica redundante depois de `supabase gen types`): `agent_memories` e `alert_rules` já estão em `types.ts` | `grep -c agent_memories types.ts` = 1; idem `alert_rules` |

Conclusão de perda: **zero regressão**. As 4 iterações anteriores são subconjuntos das versões vivas
(Health e Sandbox têm menos linhas e menos serviços; o wizard antigo não tem validação). `auto-facts` e
`huggingface-models`/`hfTypes` são trabalho de agente anterior para features cuja camada de dados nunca
foi construída (M01-M42 de HF e os fatos do MES externo) ? implementar exige DDL e decisão de produto,
não é "ligar botão".

**Atualização 2026-12-13 — etapa 202: o que era recuperável foi recuperado.** O catálogo
`huggingface-models.ts` não precisa da camada de dados para ter valor: o **preço** dele é dado que
faltava na fonte única. Dos 7 modelos que `smart-model-router/index.ts` recomenda, **4 não tinham
linha em `PRICES_PER_1M`** (`claude-haiku-4-5-20251001`, `claude-sonnet-4-6`, `claude-opus-4-6`,
`gemini-3.1-pro-preview`) e o custo da tela saia do `FALLBACK_PRICE_PER_1M` (0.1/0.4) — 37x abaixo do
real no Opus. As 4 entraram em `supabase/functions/_shared/ai-provider.ts`, junto de
`Qwen/Qwen3-30B-A3B` (4 chamadas vivas nas edges de NLP/RAG, valor tirado do próprio catálogo). O
card de escolha de modelo do wizard (`StepQuickModel.tsx`) passou a mostrar **contexto** e **preço de
entrada**, que antes só apareciam como "Baixo/Médio/Alto". Guard:
`src/test/catalogo-modelos.test.ts` falha se um id do roteador ou um `recommendedModel` de template
ficar sem preço, ou se o preço do wizard divergir da fonte única. As 5 tabelas de `hfTypes.ts`
continuam sem existir — isso segue sendo DDL, não código.

---

## Regra de manutencao deste documento

Nao atualizar por leitura de codigo isolada. Cada afirmacao de "sem UI" precisa citar a pagina que
deveria consumir **e** o `grep` que provou a ausencia do import. Sem isso, a afirmacao e descartada.


## 📊 1. Sumário Executivo

| Camada | Total | Sem UI / Parcial | % Órfão | Δ vs V1 |
|---|---:|---:|---:|---:|
| **Edge Functions** | 63 | 12 | **19%** | ⬇️ -10pp |
| **Services frontend** | 93 | ~25 | **27%** | ⬇️ -9pp |
| **Hooks customizados** | 26 | 0 | **0%** | ⬇️ -19pp ✅ |
| **Stores Zustand** | 6 | 0 | **0%** | ⬇️ -33pp ✅ |
| **Libs de infraestrutura** | 18 | 8 | **44%** | ➡️ +1pp |
| **Páginas placeholder** | 98 | 3 | **3%** | ⬇️ -1pp |

> **Diagnóstico geral:** Capacidade exposta ao usuário evoluiu de **~65% (V1)** para **~75% (V2)**. As maiores conquistas: hooks e stores 100% consumidos. Os maiores débitos remanescentes: integrações externas (Bitrix24/WhatsApp/A2A) e libs de infraestrutura (MCP Registry, Tracing, OTel).

---

## 1️⃣ Edge Functions órfãs (12)

Edge functions presentes em `supabase/functions/` mas **não invocadas** em `src/`.

### 🔴 Severidade ALTA — funcionalidades core sem entrada no frontend (9)

| # | Edge Function | O que faz | UI faltando |
|---|---|---|---|
| 1 | `oracle-council` | Conselho multi-LLM (GPT-5 + Gemini Pro + Claude) | Botão "Conselho" na **OraclePage** |
| 2 | `oracle-research` | Deep Research iterativo multi-step | Modo "Deep Research" na **OraclePage** |
| 3 | `guardrails-engine` | 4 camadas de proteção determinísticas | Painel Guardrails no **AgentBuilder** (só `guardrails-ml` é chamado) |
| 4 | `bitrix24-api` | Proxy autenticado API Bitrix24 | Console em **ToolsPage** ou **IntegrationsPage** |
| 5 | `bitrix24-oauth` | Fluxo OAuth Bitrix24 | Botão "Conectar Bitrix24" em **SettingsPage** |
| 6 | `bitrix24-webhook` | Recebimento eventos Bitrix24 | Console em **RoutingConfigPage** |
| 7 | `whatsapp-webhook` | Inbound WhatsApp | Console de inbound em **DeploymentsPage** |
| 8 | `a2a-server` | Agent-to-Agent Protocol (Cards + Task) | Painel A2A em **DeploymentsPage** |
| 9 | `agent-conversational-builder` | Builder conversacional de agentes via chat | Modo "Chat" no **AgentBuilder** |

### 🟡 Severidade MÉDIA — features sem ponto de entrada (3)

| # | Edge Function | Melhoria sugerida |
|---|---|---|
| 10 | `doc-ocr` | Botão "Extrair texto (OCR)" em **KnowledgePage** |
| 11 | `rag-ingest` | Wizard de ingestão direto em **KnowledgePage** |
| 12 | `text-to-speech` | Player TTS standalone em **AIStudioPage** |

---

## 2️⃣ Services com UI parcial ou ausente (~25)

Agrupados em **5 clusters funcionais**.

### 🔴 Cluster Automação (10) — abas dedicadas faltando

A `AutomationCenterPage` foi expandida em V5/V6 com 9 abas, mas alguns services ainda estão **subutilizados** (chamados em demos isolados, sem CRUD completo na UI):

| Service | Status atual | Falta |
|---|---|---|
| `cronSchedulerService` | Aba "Agendamentos" exibe lista | Editor visual de cron expression |
| `webhookTriggerService` | Aba "Webhooks" lista triggers | Tester inline + replay |
| `retryEngineService` | Usado internamente | Painel de configuração de policies |
| `credentialVaultService` | Aba "Credenciais" lista | Rotação automática + audit trail |
| `notificationEngineService` | Aba "Notificações" exibe canais | Composer de templates multi-canal |
| `automationTemplateService` | Aba "Templates" lista | Marketplace + preview interativo |
| `executionHistoryService` | Aba "Histórico" lista runs | Filtros forenses + replay |
| `queueManagerService` | Aba "Filas" exibe métricas | Pause/resume/retry por job |
| `batchProcessorService` | Aba "Batch" lista jobs | Upload de CSV + preview |
| `connectorRegistryService` | Aba "Conectores" lista | Add custom connector wizard |

### 🔴 Cluster Memória avançada (5) — abas no SuperCerebro

A `SuperCerebroPage` ganhou 3 abas em V5/V6 (`temporal`, `resolution`, `decay`), mas:

| Service | Status | Falta |
|---|---|---|
| `temporalKnowledgeService` | Aba "Temporal" exibe grafo | Time-travel queries + diff visual |
| `entityResolutionService` | Aba "Resolução" lista clusters | Merge wizard manual |
| `knowledgeDecayService` | Aba "Decay" mostra alertas | Configuração de policies de TTL |
| `contextTiersService` | Sem UI | Painel de tiers (hot/warm/cold) |
| `progressiveSkillLoader` | Sem UI | Painel em **SkillsMarketplacePage** |

### 🟡 Cluster A2A & Multimodal (4)

| Service | Função | UI faltando |
|---|---|---|
| `agentCardService` | Geração de Agent Cards (descoberta) | Tab "Agent Card" no **AgentBuilder** |
| `agentHandoffService` | Handoff entre agentes | Visualizador em **WorkflowsPage** |
| `productMockupService` | Geração de mockup de produto | Tela "AI Studio → Mockup" |
| `widgetService` | Widget embarcável | Tela "Widget Builder" com preview |

### 🟡 Cluster Pipelines & Middleware (3)

| Service | Status | Falta |
|---|---|---|
| `middlewarePipelineService` | **0 refs** em `src/` | Console admin de middleware |
| `nlpPipelineService` | Usado em dialog modal | Tela standalone NLP Pipeline |
| `ragPipelineService` | Usado em RAG v2 | Visualizador de etapas (embed → rerank) |

### 🟡 Cluster Observabilidade & Custos (3)

| Service | Status | Falta |
|---|---|---|
| `costCalculatorService` | Usado em backend | Widget standalone de simulação |
| `healthAlertsService` | Usado em monitoring | Painel dedicado de alertas |
| `fineTuningService` | Listagem em FineTuningPage | Wizard completo (HF AutoTrain) |

---

## 3️⃣ Hooks & Stores — ✅ 100% consumidos

**Conquista do V5/V6:** todos os hooks customizados (`useStreaming`, `useRetryAction`, `useWorkflowAutosave`, `useNLPAnalysis`, `usePasswordBreachCheck`) e stores Zustand (`uiStore`, `datahubStore`) estão integrados em pelo menos uma página.

---

## 4️⃣ Libs de infraestrutura sem exposição UI (8)

Libs declaradas mas com **0 ou 1 referência** no código de aplicação.

| Lib | Refs | Capacidade | Onde deveria aparecer |
|---|---:|---|---|
| `lib/ag-ui/` | 0 | Componentes de UI generativa (AGUI Protocol) | Showcase em **AIStudioPage** |
| `lib/tracing/` | 0 | NexusTracer custom | Aba "Tracing" em **MonitoringPage** |
| `lib/otel-genai.ts` | 0 | OpenTelemetry GenAI semantic conventions | Visualizador OTEL em Monitoring |
| `lib/webVitals.ts` | 0 | Métricas RUM (Core Web Vitals) | Dashboard de performance |
| `lib/normalize.ts` | 0 | Utilitário de normalização | (provavelmente removível) |
| `lib/auditService.ts` | 0 | Wrapper antigo de audit | (substituir por service novo) |
| `lib/middlewarePipelineService.ts` | 0 | Pipeline de middleware | Console admin |
| `lib/mcp/` | 1 | MCP Client + Registry (5.800+ servers) | Tela "MCP Servers" em **SettingsPage** |

---

## 5️⃣ Páginas placeholder / incompletas (3)

Páginas que existem mas têm UI mínima vs backend rico disponível.

| Página | Estado atual | Backend disponível |
|---|---|---|
| `RoutingConfigPage` | UI básica de roteamento | 3 services (webhook + routing + handoff) prontos |
| `EmailCalendarTriggersPage` | Listagem estática | `triggerEngineService` suporta CRUD completo |
| `MobileSDKPage` | Apenas documentação estática | SDK gen + QR code + analytics disponíveis |

---

## 6️⃣ Comparativo V1 → V2

| Métrica | V1 (16/04) | V2 (21/04) | Δ |
|---|---:|---:|---|
| Edge Functions órfãs | 13 / 45 (29%) | 12 / 63 (19%) | ⬇️ -10pp |
| Services órfãos | 24 / 67 (36%) | ~25 / 93 (27%) | ⬇️ -9pp |
| Hooks subutilizados | 5 / 26 (19%) | 0 / 26 (0%) | ✅ -19pp |
| Stores parcialmente usados | 2 / 6 (33%) | 0 / 6 (0%) | ✅ -33pp |
| Libs sem exposição | 6 / 14 (43%) | 8 / 18 (44%) | ➡️ +1pp |
| Capacidade total exposta | ~65% | **~75%** | ⬆️ +10pp |

### O que foi resolvido entre V1 → V2

✅ `useStreaming` integrado no **AgentBuilder Playground**
✅ `useWorkflowAutosave` integrado no canvas de **WorkflowsPage**
✅ `useRetryAction` em listas de jobs/runs
✅ `useNLPAnalysis` inline em prompts
✅ `uiStore` + `datahubStore` totalmente integrados
✅ **AutomationCenterPage** ganhou 9 abas (Cron, Webhooks, Vault, Filas, Templates, Histórico, Conectores, Credenciais, Batch)
✅ **SuperCerebroPage** ganhou 3 abas (Temporal, Resolution, Decay)
✅ Botão "Deep Research" parcialmente exposto na **OraclePage**

### Débitos remanescentes (ainda em V2)

❌ Conectividade externa: Bitrix24 (3 funções), WhatsApp inbound, A2A
❌ Lib `mcp/` com 5.800+ servers sem tela de gestão
❌ Tracing customizado (NexusTracer) sem visualizador
❌ Widget Builder embarcável
❌ TTS / OCR / Mockup sem entrada no AI Studio

---

## 7️⃣ Plano sugerido — 4 sprints rumo a 100% UI coverage

### Sprint 1 — Polimento de painéis administrativos
- Completar CRUD nas 9 abas do **AutomationCenter** (editor cron visual, tester de webhook, composer de notificação, merge wizard de credenciais)
- Adicionar `contextTiersService` + `progressiveSkillLoader` em SuperCerebro/Skills
- Estimativa: **5 dias**

### Sprint 2 — Conectividade externa
- Botão "Conectar Bitrix24" + console de webhooks em **SettingsPage**
- Console de inbound WhatsApp em **DeploymentsPage**
- Painel A2A com Agent Cards + handoff visualizer
- Modo "Chat" do `agent-conversational-builder` no **AgentBuilder**
- Estimativa: **7 dias**

### Sprint 3 — Multimodal & Polimento
- AI Studio: TTS player, OCR, Mockup gen, Visual Search inline
- Widget Builder embarcável com preview live
- Botão "Conselho Oracle" exposto na **OraclePage**
- Painel Guardrails completo (engine + ml) no **AgentBuilder**
- Estimativa: **6 dias**

### Sprint 4 — Observabilidade & Infraestrutura
- Tela "MCP Servers" em **SettingsPage** (browse 5.800+ registry, install, test)
- Aba "Tracing" em **MonitoringPage** com NexusTracer + OTel viewer
- Dashboard de Web Vitals (RUM)
- Console de Middleware Pipeline (admin)
- Console NLP/RAG Pipeline standalone
- Estimativa: **6 dias**

**Total estimado:** 24 dias úteis (~5 semanas) para atingir **100% de coverage UI**.

---

## 8️⃣ Impacto esperado pós-plano

| Métrica | Atual (V2) | Pós-plano |
|---|---:|---:|
| Edge Functions com UI | 51/63 (81%) | 63/63 (100%) |
| Services consumidos por páginas | 68/93 (73%) | 93/93 (100%) |
| Libs de infra com tela | 10/18 (56%) | 18/18 (100%) |
| Páginas placeholder | 3/98 (3%) | 0/98 (0%) |
| **Capacidade exposta ao usuário** | **~75%** | **100%** |

---

## 📎 Anexos

- 📄 [V1 — Auditoria original (16/04)](./FUNCIONALIDADES-SEM-INTERFACE-VISUAL.md)
- 📄 [Funcionalidades do Sistema (visão geral)](../FUNCIONALIDADES-DO-SISTEMA.md)
- 📄 [NEXUS-AUDITORIA-FRONTEND-COVERAGE.md](../NEXUS-AUDITORIA-FRONTEND-COVERAGE.md)

---

*Documento gerado a partir de análise cruzada de imports reais em `src/pages/` + `src/components/` vs declarações em `src/services/` (93), `src/hooks/` (26), `src/lib/` (18), `src/stores/` (6) e `supabase/functions/` (63). Estado de referência: pós-V6 (10/10 production-ready).*
