# Reanálise do que foi excluído (31/12/2026, à tarde)

Pedido do dono: procurar, entre as 63 branches excluídas, trabalho de outro agente que não deveria ter saído, inclusive parcial, e terminar o que estivesse pela metade.

**Nada ficou irrecuperável.** Os 60 heads da primeira exclusão (49 commits distintos) estão presos pela etiqueta `arquivo/2026-12-31/branches-excluidas`. As 3 `pr19-resolved` excluídas depois estão contidas em `resgate/20261223/wt-pr19-alteracoes-12cb114`, mantida. Para reabrir uma branch: `git branch <nome> <SHA da tabela em `docs/auditoria-branches-261231.md`>`.

## Como foi feito

1. Cada linha acrescentada por cada commit exclusivo das branches foi procurada na `main` atual e em todo o histórico da `main`, ignorando formatação.
2. O que sobrou foi comparado por funcionalidade: arquivos, rotas, menu, abas, funções exportadas, ações de edge function, chamadas `rpc` e `functions.invoke`, mensagens de sucesso e rótulos de botão.
3. Cada nome que existia na branch e não existe na `main` foi rastreado até o substituto ou até o commit que o retirou.

## Trabalho parcial encontrado e concluído

| Origem                                                           | O que faltava                                                                                                                                                                             | Entrega |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `fix-tipos-carteira-261229-1108`, `feat-creditos-ia-261223-1545` | A carteira de IA tinha, no banco, conceder papel de gestor e ajustar saldo, sem tela. Em produção ninguém era gestor de TI, então aprovar pedido e salvar regra eram recusados para todos | #773    |
| `pr19-resolved`                                                  | Duas chamadas ao HuggingFace no `llm-gateway` sem limite de tempo                                                                                                                         | #774    |
| `pr6`                                                            | `webhook-receiver` não reconhecia evento repetido por `idempotency-key` nem `x-gitlab-event-uuid`                                                                                         | #774    |
| `master` e outras 20                                             | `/builder`, `/agent-builder` e o link de nota saíram sem redirecionamento                                                                                                                 | #775    |

## O que sumiu da `main` e tem substituto conferido

| Saiu                                                                                            | Hoje                                                                                            |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 4 avisos globais (orçamento, custo, incidente, monitor sintético)                               | `RealtimeAlertsMounter`, as mesmas quatro tabelas e mensagens                                   |
| `AgentCardGrid` (exportar, etiquetar com IA, clonar)                                            | `AgentCard` e `AgentsPage`                                                                      |
| `SLOPanel`, `HealthTab`, `SandboxTab`, `WorkflowScheduler`                                      | `InteractiveSLOPanel`, `KnowledgeHealthTab`, `BrainSandboxTab`, `WorkflowSchedulerTab`          |
| `AutomationsPage`, `/dashboard`, `/super-cerebro`, `/portal-agente`                             | `/automation`, `/`, `/brain`, `/portal/agente`                                                  |
| `ia_credito_portao`, `ia_creditos_consumir`                                                     | `ia_creditos_autorizar`, `ia_creditos_registrar`                                                |
| `sendWhatsAppText`                                                                              | `sendWhatsAppMessage`                                                                           |
| Botões que só mostravam "sucesso" (treinamento, reindexação, teste A/B, 50 execuções simuladas) | Chamadas reais ou aviso do que falta                                                            |
| `FederatedLearningPage`, `MultiTenancyPage`, `DisasterRecoveryPage`                             | Telas fictícias, retiradas de propósito (#273 e seguintes)                                      |
| `bitrix24-api`, `bitrix24-oauth`, `bitrix24-webhook`                                            | CRM próprio e `crm-event-dispatch`; ver `docs/SUBSTITUICAO-BITRIX24.md`                         |
| `docs/garimpo/PLANEJADO.csv` (1.859 linhas)                                                     | Retirado de propósito na #700; continua em `claude/fix-garimpo-lote2-261227-1211` e na etiqueta |

## Pendente, em branch viva de outro agente

- **Avisos em tempo real não chegam.** Em produção, `supabase_realtime` publica só 4 tabelas (`document_ingestions`, `document_ingestion_events`, `game_days`, `game_day_events`), e nenhuma é a dos avisos. A correção existe (`20261228500300_realtime_tabelas_assinadas.sql`) e está na #755, com outras 57 migrations que só existem lá e em branches vizinhas. A #755 não pode ser fechada sem levar essas 58 adiante.
- **Parâmetros da IA** (`ia_parametros_salvar`, `ia_parametros_ligar`): existem no banco, nascem desligados e nenhum código os lê ainda. Não há tela, por depender de decisão do dono.
