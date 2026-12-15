# 10 — Inventário de exports sem consumidor (medido)

Data: 2026-12-14. Escopo: `src/services`, `src/hooks`, `src/lib` do Fator_X_V2, base `d9b4e579c`.

Objetivo: fechar a última lacuna da auditoria de descartado — provar, arquivo por arquivo, se algum
export sem consumidor é **trabalho parcial de outro agente** (função pronta que ficou sem porta de
entrada) ou apenas helper interno de um módulo vivo.

## Método

1. `_orph.py` listou todo `export` de `services/`, `hooks/` e `lib/` cujo símbolo não aparece em nenhum
   outro arquivo fora de testes e stories: **469 símbolos em 139 arquivos** (`_tmp/copilot/orph.txt`).
2. Para cada arquivo, contagem de arquivos vivos (fora de teste/story) que citam o basename:
   **138 arquivos avaliados, 0 sem referência** (`_tmp/copilot/triage2.txt`).
3. Cada candidato de negócio foi aberto para confirmar o consumidor real de UI.

## Placar

| Referências ao arquivo | Arquivos |
|---|---|
| 1 | 38 |
| 2 | 32 |
| 3 | 16 |
| 4 | 13 |
| 5 | 11 |
| 6 a 9 | 13 |
| 11 a 154 | 15 |

Nenhum arquivo ficou órfão de fato — coincide com `06-ORFAOS-UI.md` e `07-AUDITORIA-DESCARTADO.md`,
que já haviam medido 33 arquivos órfãos (1 categoria A, 5 B, 7 C, 20 D) e concluído que o único
trabalho parcial real era `config/auto-facts.ts`, **já concluído** (`AutoFactsTab.tsx`,
`SuperCerebroPage.tsx:23,235`, rota `/brain` em `App.tsx:399-402`, teste `fatos-institucionais.test.ts`).

Os 469 exports sem consumidor são, na totalidade, sub-funções de módulos vivos: a UI usa parte do
serviço e o resto é API interna. Não são código morto nem trabalho perdido — apagar violaria a regra
de nunca destruir trabalho de outro agente.

## Os 38 módulos com um único consumidor

Amostra dos que têm página/componente real:

| Módulo | Consumidor |
|---|---|
| `services/postmortemService.ts` | `pages/PostmortemEditorPage.tsx` |
| `services/riskService.ts` | `pages/RiskRegisterPage.tsx` |
| `services/pentestService.ts` | `pages/PentestFindingsPage.tsx` |
| `services/marketplaceService.ts` | `pages/MarketplaceMonetizedPage.tsx` |
| `services/lgpdGovernanceService.ts` | `pages/LGPDGovernancePage.tsx` |
| `services/agentRoutingService.ts` | `pages/RoutingConfigPage.tsx` |
| `services/agentSimulationRunService.ts` | `pages/AgentSimulationPage.tsx` |
| `services/secretsRotationService.ts` | `pages/SecretsRotationPage.tsx` |
| `services/kanbanService.ts` | `components/super-cerebro/notebook/KanbanBoard.tsx` |
| `services/ragPipelineService.ts` | `components/knowledge/RagRerankTestDialog.tsx` |
| `services/skillDemandService.ts` | `components/skills/SkillDemandPanel.tsx` |
| `services/whatsappOutboundService.ts` | `components/deployments/WhatsAppSendDialog.tsx` |

Todos estão ligados ponta a ponta: página registrada em `App.tsx`, serviço chamado, resultado renderizado.

## Único achado acionável

`services/whatsappOutboundService.ts` exporta quatro caminhos de envio, mas a UI só expõe um:

| Função | Linha | Chamador |
|---|---|---|
| `sendWhatsAppMessage` | :56 | `WhatsAppSendDialog.tsx:18,32` |
| `sendWhatsAppImage` | :89 | só `src/test/whatsapp-outbound.test.ts:28` |
| `sendWhatsAppDocument` | :100 | nenhum |
| `sendWhatsAppTemplate` | :112 | nenhum |

Varredura em `src/`, `supabase/` e `scripts/`: nenhum chamador de produção para os três.

Isso é capacidade construída sem porta de entrada — o usuário não consegue enviar imagem, documento
nem template pela tela de deploy. **Não foi implementado neste PR**: a porta única de mensagem do
ecossistema é o Zapp (`external-send-message`, PR #4017 naquele repositório, 8 correções pendentes),
e a troca do caminho de envio é decisão do coordenador já registrada no mural. Ligar mídia aqui antes
do contrato criaria um segundo caminho de mensagem — exatamente o que a coordenação proíbe.

## Varreduras complementares desta rodada

- **Placeholders em `src/`**: 3 ocorrências. `SLODashboard.tsx` (filtro "em breve" de falha por
  ferramenta) **resolvido na PR #519**; `MobileSDKPage.tsx:239` é "em breve" honesto para
  WatchOS/Wear OS (sem SDK publicado); `agentTracesService.ts:3` é comentário de leitura de tabela real.
- **Edges (88)**: 20 com uma única referência foram triadas; 16 são chamadas de verdade, 2 são
  receptoras inbound declaradas (`openclaw-webhook`, `slack-events-webhook`), 1 é acionada por trigger
  `AFTER INSERT` (`whatsapp-router`) e `bitrix24-webhook` é inbound. Nenhuma edge órfã. O guard
  `src/test/architecture-edge-callers.test.ts` institucionaliza a prova para toda edge nova.
- **Backlog** (`docs/pendencias/_ordem.md`): todo P0–P4 fechado, exceto a view `edge_function_slo`
  (**bloqueada** pela telemetria `agent_traces` da PR #481, DDL aguardando o dono), os 525 `any`
  (ratchet incremental) e itens de dono (exfil, branches `master`/`contexto`, rotação de segredo).

## Conclusão

Zero trabalho parcial de outro agente escondido em export sem consumidor. A única capacidade
construída e não exposta é o envio de mídia/template por WhatsApp, e sua ligação depende do contrato
do Zapp — registrado, não apagado.