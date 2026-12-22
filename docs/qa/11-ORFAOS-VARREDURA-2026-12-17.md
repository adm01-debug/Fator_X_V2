# 11 — Varredura de órfãos e de rotas sem porta (medida em 17/12/2026)

Base: `7a820b016b0c5e962f3f3869f1a97d18b7ca505d` (`origin/main`). Escopo: **todo** o `src/`, não só
`components/` e `pages/`. Critério de órfão: arquivo de produção de `src/` **inalcançável a partir de
`src/main.tsx`**, com `export … from` em barrel **não** contando como uso, teste e story **não** contando
como consumidor. Complementa `06-ORFAOS-UI.md` (mesmos medidores) e `10-ORFAOS-EXPORTS.md` (nível de
símbolo); aqui o eixo novo é **rota registrada sem nenhuma porta de entrada**.

## Comandos e números

```
node -e "import('./scripts/components-orphans.mjs').then(m=>console.log(m.medirInalcancaveis('.')))"
```

| Medida                                                            |           Valor |
| ----------------------------------------------------------------- | --------------: |
| Arquivos `.ts`/`.tsx` em `src/` (programa de `tsconfig.app.json`) |           1.431 |
| Alcançáveis a partir de `src/main.tsx`                            |           1.400 |
| **Órfãos (antes desta PR)**                                       |          **31** |
| Linhas nos órfãos                                                 |           3.451 |
| Rotas `path=` em `src/App.tsx`                                    |             150 |
| Rotas no menu lateral (`AppSidebar.tsx`)                          |             111 |
| **Rotas sem menu, sem `Link`, sem `navigate`, sem `href`**        |          **11** |
| Páginas em `src/pages` sem rota em `App.tsx`                      | 1 (`Index.tsx`) |
| `lazy()` declarado em `App.tsx` sem `<Componente/>`               |               0 |

Órfãos por pasta: `components/ui` 14 · `config` 3 · `hooks` 2 · `services` 2 · demais 1 cada
(`components/agent-builder/ui`, `components/automation`, `components/charts`, `components/shared`,
`data`, `integrations/supabase`, `pages`, `services/types`, `stores`, `types`).

## Classificação

- **A — feature perdida: 4 arquivos** (`config/huggingface.ts`, `config/huggingface-models.ts`,
  `services/middlewarePipelineService.ts`, `services/types/middlewarePipelineTypes.ts`), em 3 features.
- **B — duplicata/substituído: 5** · **C — morto: 3** · **D — intencional: 19**.

### A1 — `middlewarePipelineService.ts` + `middlewarePipelineTypes.ts` (505 linhas) → BLOQUEADO

Pipeline de interceptors de LLM (cache, retry, contagem de token, redação de PII, custo). Único
importador de produção é o barril `src/services/index.ts:71`. `middlewarePipelineTypes.ts` é ilha:
só o próprio service o importa (`middlewarePipelineService.ts:41,47`).
Não foi ligado porque `docs/adr/009-middleware-pipeline-desligado.md` decide mantê-lo desligado, e
`src/test/middleware-pipeline-desligado.test.ts:30-35` reprova qualquer importador de produção.
Adotar = reescrita de ~400 linhas para `supabase/functions/_shared/`, com ADR próprio.

### A2 — `config/huggingface.ts` (173 linhas) → **LIGADO nesta PR (parcial)**

Config central das 26 integrações HuggingFace. Ligada à aba viva `components/settings/HuggingFaceTab.tsx`
(montada em `pages/SettingsPage.tsx:398`) pelo bloco "Self-Hosted (TEI)". Detalhe do defeito corrigido
na seção seguinte. O restante do arquivo (ids de guardrail, RAG, NLP, áudio, visão) continua sem
consumidor de front **por desenho**: o contrato vivo desses ids é
`supabase/functions/_shared/hf-config.ts:27-35`, declarado em `src/services/hfConfigService.ts:5-13`,
e roda em Deno — apontar o front para `src/config/huggingface.ts` criaria uma terceira fonte da mesma
verdade. Consolidar exige mexer em edge function; segue como pendência, não como refatoração oportunista.

### A3 — `config/huggingface-models.ts` (32 linhas) → EM PR ABERTA #566

Catálogo de 13 modelos com custo por 1M e janela de contexto. O consumidor natural
(`components/agent-builder/modules/BrainModule.tsx`, `components/agents/wizard/wizardConstants.ts`) está
na PR aberta #566, "preço real dos modelos do roteador". Além disso os preços aqui são **não
verificados** (ex.: `qwen3.5-397b-a17b` a 0,15/0,60): ligar propagaria dado sintético para a UI.

### A4 (nível de símbolo, fora dos 31) — envio de mídia no WhatsApp → EM PR ABERTA #565

`services/whatsappOutboundService.ts:97,108,131` expõe `sendWhatsAppImage`, `sendWhatsAppDocument` e
`sendWhatsAppTemplate` sem chamador de produção (só `src/test/whatsapp-outbound.test.ts`). A PR aberta
#565 liga os três em `components/deployments/WhatsAppSendDialog.tsx` — confirmado no diff da própria PR.

### B — duplicata/substituído (5)

| Arquivo                                         | Versão viva                                                                        |
| ----------------------------------------------- | ---------------------------------------------------------------------------------- |
| `components/agent-builder/ui/StepIndicator.tsx` | indicador inline em `AgentBuilderLayout.tsx`                                       |
| `components/shared/LoadingSpinner.tsx`          | `Skeleton` + `QueryErrorState` (citado só em comentário, `QueryErrorState.tsx:10`) |
| `config/env.ts`                                 | `isSupabaseConfigured` (`integrations/supabase/client.ts`) + `AuthContext.tsx`     |
| `hooks/useRetryAction.ts`                       | `retryEngineService` + `invokeWithRetry`                                           |
| `services/skillsSimulationService.ts`           | `@/lib/skills/skillsSimulation` (consumidor: `SkillSimulationPanel.tsx`)           |

### C — morto (3)

`pages/Index.tsx` (6 linhas, `<Navigate to="/" replace/>` para a própria rota, nunca citado em
`App.tsx`) · `types/hfTypes.ts` (já `MORTO_OU_ABANDONADO` em
`docs/auditoria-estado-2026-08/08-lib-hooks-rbac.md:47`) · `components/charts/ChartAnnotation.tsx`
(primitivo; nenhuma tela passa anotações).

### D — intencional (19)

13 primitivos `components/ui/*` de scaffold do shadcn (`components.json` → `aliases.ui`) ·
`components/ui/use-toast.ts` (4 linhas, homônimo de `@/hooks/use-toast`, que tem 18 citações vivas) ·
barrels `components/automation/index.ts`, `hooks/index.ts`, `stores/index.ts` ·
`integrations/supabase/types.extended.ts` (o cabeçalho `:4-7` declara a redundância futura) ·
`data/curatedSkills.ts` (807 linhas, espelho TS do seed
`supabase/migrations/20261214120000_recarga_skill_registry_curado.sql:14,71`; o consumidor é o banco).

## Rotas sem porta de entrada (11 de 150) — nenhuma é feature perdida

| Rota                                   | `App.tsx` | Veredito                                                                                             |
| -------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------- |
| `/reset-password`                      | :249      | porta externa (link de e-mail); o comentário `:248` declara "não tem porta interna de propósito"     |
| `/share/n`                             | :259      | porta externa (link público de nota); mesmo comentário em `:258`                                     |
| `/dashboard` → `/`                     | :307      | alias `<Navigate>`                                                                                   |
| `/super-cerebro` → `/brain`            | :406      | alias `<Navigate>`                                                                                   |
| `/automations` → `/automation`         | :543      | alias `<Navigate>`                                                                                   |
| `/deploy/openclaw` → `/openclaw`       | :622      | alias `<Navigate>`                                                                                   |
| `/vendas` → `/crm`                     | :647      | alias `<Navigate>`                                                                                   |
| `/federated-learning` → `/fine-tuning` | :1164     | alias `<Navigate>`                                                                                   |
| `/multi-tenancy` → `/team`             | :1167     | alias `<Navigate>`                                                                                   |
| `/super-cerebro/e2ee-simulacao`        | :408      | ferramenta interna; decisão registrada na etapa 286 do `04-PLANO.md` (não pôr na sidebar do cliente) |
| `/docs/typography`                     | :895      | idem; é também a fonte da verdade cobrada pelo gate `nexus-design/no-adhoc-typography`               |

`/search` e `/settings/slack`, que a etapa 285 listava sem porta, **já têm**:
`components/shared/CommandPalette.tsx:64` ("Busca avançada") e `pages/SettingsPage.tsx:531`.

## Não verificado

- Nenhuma execução em runtime da aba: a verificação é estática (`tsc`, `eslint`, vitest) mais o deploy.
- Estado das tabelas em `qdlnzopxrlsoljcrcmzv`: **não há MCP apontando para o projeto oficial nesta
  sessão** (AGENTS.md § Banco), então `hf_config` e `skill_registry` não foram consultados.
- Preços de `config/huggingface-models.ts` e nome publicado da imagem do TEI: não conferidos contra fonte externa.
