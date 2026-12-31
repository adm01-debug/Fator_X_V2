# Inventario do sunset do Bitrix24

Medido em 2026-12-23 sobre a fold #582 e **remedido em 2026-12-24 sobre o disco**, depois de
descobrir que a primeira versao deste documento marcava como "removida do codigo" pecas que
estavam vivas na `main`. Documento escrito por agente nao e prova: cada linha abaixo foi
conferida com `ls`/`git ls-tree`.

Objetivo do dono: nenhuma funcionalidade que hoje passa pelo Bitrix24 pode ser perdida; so
desligar depois que o substituto estiver implementado, testado e com os dados migrados.

## 1. O que ja saiu do codigo (commit `e2e207c33`, branch `copilot/feat-resgata-lote-orfao-241224-1200`)

| Dependencia                                          | Onde vivia                                                                                             | Substituto                                                | Situacao                                                      |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- | ------------------------------------------------------------- |
| `bitrix24-webhook` (recebe evento do Bitrix e grava) | edge                                                                                                   | `crm-event-dispatch` + tabela `crm_events`                | removida                                                      |
| `bitrix24-api` (chamadas REST ao Bitrix)             | edge                                                                                                   | CRM nativo (`crm_deals`, `crm_contacts`, `crm_companies`) | removida                                                      |
| `bitrix24-oauth` (autorizacao do app)                | edge                                                                                                   | cofre por workspace (`workspace_secrets`)                 | removida                                                      |
| Painel de webhook do Bitrix                          | `Bitrix24WebhookPanel.tsx`, `bitrix24WebhookService.ts`                                                | `CrmEventAutomationPanel.tsx`                             | removido                                                      |
| Testador da API do Bitrix                            | `Bitrix24ApiTester.tsx`                                                                                | nao ha API de terceiro a testar                           | removido                                                      |
| Wrappers `invokeBitrix24Api` / `invokeBitrix24OAuth` | `llmGatewayService.ts`                                                                                 | `invokeTracedFunction` cobre o caso generico              | removidos                                                     |
| Feed "Bitrix24" do monitor de roteamento             | `RoutingEventsMonitor.tsx` lia `bitrix24_webhook_events`                                               | aba "CRM" lendo `public.crm_events`                       | religado                                                      |
| Testes das pecas acima                               | `bitrix24-webhook.test.ts`, `bitrix24-oauth-state-assinado.test.ts`, `bitrix-ordem-assinatura.test.ts` | `crm-event-dispatch` tem teste proprio                    | removidos                                                     |
| Env `BITRIX24_CLIENT_ID/CLIENT_SECRET/APP_TOKEN`     | `.env.example`                                                                                         | nenhum leitor restante                                    | removidas                                                     |
| `skillsSimulationService.ts`                         | `src/services`                                                                                         | servico orfao, sem chamador                               | removido                                                      |
| Tabela `public.bitrix`                               | banco                                                                                                  | CRM nativo                                                | arquivada em `arquivo.bitrix`                                 |
| Tabela `public.bitrix24_webhook_events`              | banco                                                                                                  | `public.crm_events`                                       | arquivada em `arquivo.bitrix24_webhook_events`                |
| Fonte `'bitrix24'` em `agent_routing_config.source`  | CHECK constraint                                                                                       | `'crm'`                                                   | linhas migradas para `'crm'`; CHECK recriado sem `'bitrix24'` |

Migration do sunset: `supabase/migrations/20261222120000_sunset_bitrix_tabelas.sql` (ja na `main`).

## 2. O que continua vivo de proposito — e por que **nao** pode sair agora

| Dependencia                                               | Onde                                                                         | Por que fica                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `crm-bitrix-sync` (importa contatos/empresas/deals)       | edge, `supabase/functions/crm-bitrix-sync`                                   | **E o canal de migracao dos dados historicos.** O botao "Migrar dados" do CRM nativo chama `crmService.ts:643,677`. Remover antes da migracao conferida = perda de dado. Le `BITRIX24_DOMAIN` (linha 138) e o token no cofre.                                                                                                                   |
| `crmNormalize.ts` (normalizador Bitrix -> modelo `crm_*`) | `supabase/functions/_shared`                                                 | Importado por `crm-bitrix-sync:34` (`upsertFromBitrix`). Sai junto com o sincronizador.                                                                                                                                                                                                                                                         |
| `Bitrix24Connect.tsx` (formulario de conexao)             | `src/components/integrations`, usado em `SettingsPage:495` e `ToolsPage:684` | E a porta que grava o token do portal no cofre, sem a qual o `crm-bitrix-sync` nao autentica.                                                                                                                                                                                                                                                   |
| Env `BITRIX24_DOMAIN`                                     | `.env.example`                                                               | Lido por `crm-bitrix-sync:138`. Sai quando o sincronizador sair.                                                                                                                                                                                                                                                                                |
| Servidor MCP `bitrix24`                                   | `agent.json`, `bitrix24-mcp-server.adm01.workers.dev`                        | Expoe deals/contatos/empresas/tarefas ao agente comercial. **Substituto pronto na #705**: o `datahub-mcp-server` ganhou `crm_list_deals`, `crm_search`, `crm_pipeline_summary`, `crm_create_deal`, `crm_create_task` e `crm_list_tasks`, e o `agent.json` ja aponta para ele. Falta o aval da migration `crm_tarefas` para aplicar em producao. |
| Rotulo `"bitrix24"` nos templates do catalogo de agentes  | `20261201000000_catalogo_de_agentes_por_squad.sql`                           | Ver secao 4.                                                                                                                                                                                                                                                                                                                                    |

**Ordem para matar o que sobrou:** migrar dados com `crm-bitrix-sync` -> conferir contagem e
amostra contra o Bitrix -> so entao remover `crm-bitrix-sync`, `crmNormalize.ts`,
`Bitrix24Connect.tsx`, `BITRIX24_DOMAIN` e o servidor MCP `bitrix24` (substituindo antes por
ferramentas de CRM no `datahub-mcp-server`).

## 3. O que ainda cita Bitrix e por que esta correto

- `supabase/migrations/2026*.sql` anteriores ao sunset: historico imutavel. Um `grep` acha
  `'bitrix24'` em CHECKs antigos porque migrations nao se reescrevem; o estado final e o da
  migration de sunset.
- Comentarios em `src/services/crmEventDispatch.ts`, `CrmEventAutomationPanel.tsx` e
  `WhatsAppWebhookPanel.tsx`: explicam de onde o fluxo veio. Nao sao dependencia.
- `supabase/functions/test-runner/contract_test.ts` e `versioning_contract_test.ts`: exercitam o
  **contrato** `Bitrix24WebhookContracts` de `_shared/contracts.ts`, que e o formato de payload
  aceito; o contrato e dado, nao integracao.
- `scripts/ci/unbounded-select-baseline.json` e `20261223180000_unique_para_alvos_de_upsert.sql`:
  citam `bitrix24WebhookService.ts` como referencia historica de linha de base. O arquivo nao
  existe mais; a linha pode ser podada na proxima revisao do baseline.
- `docs/agentes/integracoes.md` e os relatorios de auditoria: registro historico.

## 4. Ponto aberto — ferramenta `"bitrix24"` nos templates de agente

`supabase/migrations/20261201000000_catalogo_de_agentes_por_squad.sql` cria arquétipos de squad
com `"bitrix24"` na lista de `tools`. Essa string virou `'crm_action'` pela migration
`20261223213000_templates_sem_bitrix24.sql`, entao o template ja aponta para o CRM nativo.
Fica a divida maior, medida em 2026-12-24: das 10 ferramentas citadas no catalogo, **so
`crm_action` tem no no `agent-workflow-runner`**; `catalogo_produtos`, `calculadora_precos`,
`gerador_pdf`, `email_send`, `nps_survey`, `n8n`, `rastreio_transportadora`, `open_finance` e
`boleto` nao tem executor. Ver `docs/qa/12-HEADS-ARQUIVADOS-AUDITORIA.md`.

## Nota de 2026-12-29 - o que travava o sunset

O bloqueio real era so a falta de ferramenta de CRM no MCP nativo, e essa parte esta feita (#705).
Duas coisas que pareciam bloqueio e nao eram:

- **`agent.json` e arquivo morto.** Nada no codigo o le: a unica ocorrencia e o `a2a-server`, que
  serve `/.well-known/agent.json` **gerado do banco** por `getAgentCard`. Trocar o `url` dele e
  declarativo, para consumo externo - nao muda o comportamento do nosso agente.
  O `docs/auditoria-estado-2026-08/09-integracoes.md` ja registrava isso.
- **`crm-bitrix-sync` nao pode ser removido agora.** Ele e o canal da migracao historica: e
  chamado por `src/services/crmService.ts:643` e `:684`, com botao em
  `src/components/integrations/MigracaoCrmLegado.tsx`. Apagar antes de migrar e conferir perde
  dado. As branches que o removiam (#621, #630) estavam certas na intencao e erradas na ordem.

Ordem que vale: aplicar a migration `crm_tarefas` -> migrar os dados pela tela existente ->
conferir -> so entao remover `crm-bitrix-sync`, `_shared/crmNormalize.ts`, `Bitrix24Connect.tsx`
e `BITRIX24_DOMAIN`.
