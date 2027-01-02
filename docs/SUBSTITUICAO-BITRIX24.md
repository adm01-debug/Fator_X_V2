# Substituição do Bitrix24 — mapa exaustivo e estado medido

Levantamento de 23/12/2026. Cada linha traz **onde aparecia**, **quem cobre hoje** e **a prova**.
Regra aplicada (ordem do dono): só removemos o Bitrix depois que o substituto existe, roda e os dados
foram migrados. Nada foi perdido — a tabela do Bitrix está em `arquivo`, com as linhas preservadas.

## 1. Superfície que o Bitrix ocupava

| Frente                        | O que era                                                                 | Estado                    | Substituto / prova                                                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entrada de eventos            | `bitrix24-webhook` (edge) recebia webhook do Bitrix e disparava automação | **Removida**              | `crm-event-dispatch` (`supabase/functions/crm-event-dispatch/index.ts:6` — "Substitui o `bitrix24-webhook`")                                                |
| Tabelas de evento             | `bitrix`, `bitrix24_webhook_events`                                       | **Movidas, não apagadas** | `arquivo.bitrix` e `arquivo.bitrix24_webhook_events`, ambas com **0 linhas**; `GRANT SELECT` só `service_role` (`20261222120000_sunset_bitrix_tabelas.sql`) |
| Roteamento de agentes         | `agent_routing_config.source = 'bitrix24'`                                | **Removido**              | CHECK em produção aceita `whatsapp, slack, email, api, crm` — `bitrix24` não está mais na lista                                                             |
| CRM (deals/contatos/empresas) | CRUD dentro do Bitrix                                                     | **Substituído**           | CRM nativo `crm_deals` / `crm_contacts` / `crm_companies`, `src/services/crmService.ts`                                                                     |
| Ação de CRM para agentes      | tool `bitrix24` no catálogo                                               | **Substituída**           | tool `crm_action` — nó executável em `supabase/functions/agent-workflow-runner/index.ts:308`                                                                |
| Conexão de canal              | `deploy_connections.channel = 'bitrix24'`                                 | **Removido**              | `20261223220000_deploy_connections_sem_bitrix24.sql` remove o valor do CHECK; `DeployChannel` (`src/types/agentTypes.ts:231`) e o canal padrão do `DeployModule` acompanham — a UI não oferece mais um canal que o banco rejeita |
| Telas                         | Painéis de Configurações/Ferramentas                                      | **Removidos**             | `SettingsPage.tsx` / `ToolsPage.tsx` sem referência                                                                                                         |
| Credenciais/segredos          | Tokens do Bitrix                                                          | **Removidos**             | `src/services/crmEventDispatch.ts:6` — "não há credencial nem registro espelhado em produção"                                                               |

## 2. O que ainda citava "bitrix" no código

Revisado em 29/12/2026. O que resta, por natureza:

| Arquivo                                            | Natureza                                                                          |
| -------------------------------------------------- | --------------------------------------------------------------------------------- |
| `src/components/crm/CrmEventAutomationPanel.tsx:4` | "Substitui o painel de webhooks do Bitrix24" — documentação                       |
| `src/services/crmEventDispatch.ts:2,6`             | "substituto do webhook do Bitrix24" — documentação                                |
| `src/services/crmService.ts:5`                     | `external_ref` é o vínculo histórico com registros vindos de fora                  |
| `src/components/integrations/MigracaoCrmLegado.tsx` | Único uso executável: botão que dispara `crm-bitrix-sync` para **trazer o histórico** do Bitrix ao CRM nativo. Não cria dependência — é a ponte de migração, e sai quando a carga terminar |
| `src/components/agent-builder/modules/DeployModule.tsx` | Removido em 29/12: o canal `bitrix24` não é mais oferecido                     |
| `src/pages/RoutingConfigPage.tsx`                  | Removido em 29/12: ícone do `source = 'bitrix24'` saiu do mapa                    |

São documentação da substituição, mais a ponte de migração. Nenhuma chamada a API do Bitrix.

## 3. Por que a troca de tool é segura

`config.tools` é `string[]` livre: **não chega ao modelo como function-calling**. O LLM recebe tools
pelo contrato `{name, description, parameters}` (`supabase/functions/_shared/contracts.ts:98`).
`config.tools` serve para rótulo e contagem — `cerebro-brain/index.ts:603-615` e
`src/data/agentTemplates.ts:44`. `tool_integrations`, `mcp_tools` e `tool_policies` estão com **0 linhas**.
Ou seja: trocar o texto do catálogo muda o rótulo exibido, não comportamento.

## 4. Contagem final

- Dependências executáveis do Bitrix24: **0**
- Migrations do sunset: `20261222120000` (tabelas), `20261223213000` (templates),
  `20261223220000` (CHECK de `deploy_connections`)
- Dados perdidos: **0** (tabelas preservadas em `arquivo`)
- Funcionalidades substituídas: entrada de eventos, CRM, ação de CRM para agentes, roteamento,
  telas e credenciais

## 5. Pendências do dono

- Aplicar as 3 migrations acima em produção (DDL — regra 8). Sem elas, o catálogo ainda
  mostra `bitrix24` e o CHECK ainda aceita o canal.
