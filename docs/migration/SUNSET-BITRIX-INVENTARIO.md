# Inventario do sunset do Bitrix24

Medido em 2026-12-23 sobre a fold #582 (`claude/merge-fold-582-2212-2400`).
Objetivo do dono: nenhuma funcionalidade que hoje passa pelo Bitrix24 pode ser perdida;
so desligar depois que o substituto estiver implementado, testado e com os dados migrados.

## 1. Tudo o que dependia do Bitrix24

| Dependencia                                                     | Onde vivia                                                                                             | Substituto                                                | Situacao                                                       |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- | -------------------------------------------------------------- |
| `bitrix24-webhook` (recebe evento do Bitrix e grava)            | edge                                                                                                   | `crm-event-dispatch` + tabela `crm_events`                | removida do codigo                                             |
| `bitrix24-api` (chamadas REST ao Bitrix)                        | edge                                                                                                   | CRM nativo (`crm_deals`, `crm_contacts`, `crm_companies`) | removida do codigo                                             |
| `bitrix24-oauth` (autorizacao do app)                           | edge                                                                                                   | cofre por workspace (`workspace_secrets`)                 | removida do codigo                                             |
| `crm-bitrix-sync` (espelhamento CRM <-> Bitrix)                 | edge                                                                                                   | escrita direta no CRM nativo                              | removida do codigo                                             |
| `crmNormalize.ts` (normalizador compartilhado das edges Bitrix) | `_shared`                                                                                              | dentro de `crm-event-dispatch`                            | removido do codigo                                             |
| Painel de webhook do Bitrix                                     | `Bitrix24WebhookPanel.tsx`, `bitrix24WebhookService.ts`                                                | `CrmEventAutomationPanel.tsx`                             | removido do codigo                                             |
| Tela de conexao do Bitrix                                       | `Bitrix24Connect.tsx`                                                                                  | cofre + conexao por integracao                            | removido do codigo                                             |
| Testador da API do Bitrix                                       | `Bitrix24ApiTester.tsx`                                                                                | — (nao ha API de terceiro a testar)                       | removido do codigo                                             |
| `skillsSimulationService.ts`                                    | `src/services`                                                                                         | — (servico orfao, sem chamador)                           | removido do codigo                                             |
| Testes das pecas acima                                          | `bitrix24-webhook.test.ts`, `bitrix24-oauth-state-assinado.test.ts`, `bitrix-ordem-assinatura.test.ts` | `crm-event-dispatch` tem teste proprio                    | removidos                                                      |
| Env `BITRIX24_CLIENT_ID/CLIENT_SECRET/DOMAIN/APP_TOKEN`         | `.env.example`                                                                                         | —                                                         | saem no sunset                                                 |
| MCP Bitrix24 no manifesto                                       | `agent.json`                                                                                           | CRM nativo e o dono do dado                               | ja fora do manifesto                                           |
| Tabela `public.bitrix`                                          | banco (criada fora do repo)                                                                            | CRM nativo                                                | **arquivada em `arquivo.bitrix`**                              |
| Tabela `public.bitrix24_webhook_events`                         | banco                                                                                                  | `public.crm_events`                                       | **arquivada em `arquivo.bitrix24_webhook_events`**             |
| Fonte `'bitrix24'` em `agent_routing_config.source`             | CHECK constraint                                                                                       | `'crm'`                                                   | linhas migradas para `'crm'` e CHECK recriado sem `'bitrix24'` |

Migration do sunset: `supabase/migrations/20261222120000_sunset_bitrix_tabelas.sql`.

## 2. Por que arquivar e nao DROP

`bitrix` nao tem `CREATE TABLE` versionado (nasceu fora do repo) e `bitrix24_webhook_events`
pode guardar historico de webhooks. A regra do dono e zero perda de dado, entao as tabelas saem
de `public` — saem do PostgREST, da API e dos tipos gerados — preservando o conteudo no schema
`arquivo`. Um `DROP` em `arquivo.*` pode ser feito depois, sem pressa e sem perda.

Antes do sunset, as regras de roteamento que apontavam para `'bitrix24'` sao reescritas para
`'crm'` (mesmo evento, mesmo agente): sem isso a remocao do valor no CHECK falharia em ambiente
com linhas antigas — ou seja, o roteamento continuaria funcionando, agora pelo CRM nativo.

## 3. O que ainda cita Bitrix e por que esta correto

- `supabase/migrations/2026*.sql` anteriores ao sunset: historico imutavel. Um `grep` acha
  `'bitrix24'` em CHECKs antigos porque migrations nao se reescrevem; o estado final e o da
  migration de sunset.
- Comentarios em `src/services/crmEventDispatch.ts` e `CrmEventAutomationPanel.tsx`: explicam
  de onde o fluxo veio ("o Bitrix era o emissor anterior"). Nao sao dependencia.
- `docs/agentes/integracoes.md` e os relatorios de auditoria: registro historico.

## 4. Ponto aberto — ferramenta `"bitrix24"` nos templates de agente

`supabase/migrations/20261201000000_catalogo_de_agentes_por_squad.sql` cria quatro agentes de
squad (Vendas Closer, Pos-Venda CS, Gestor de Pedidos, Contas a Pagar e Receber) com
`"tools": [... "bitrix24" ...]` na configuracao. A string e um rotulo de catalogo, sem executor
correspondente no runtime (`agent-invoke` e `datahub-mcp-server` sao os unicos que resolvem
ferramentas e nenhum trata `bitrix24`); nenhuma chamada real ao Bitrix sai dali. Fica registrado
como divida: quando o catalogo de ferramentas de agente for aplicado de verdade, o rotulo
`bitrix24` desses templates precisa apontar para a ferramenta equivalente do CRM nativo.
