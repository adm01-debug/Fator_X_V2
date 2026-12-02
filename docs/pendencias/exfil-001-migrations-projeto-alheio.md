# P0 · Exfil-001 — Migrations apontam para Supabase de terceiro

**Regra**: RN-9 · **Status**: **reescopada** (medido em 02/12/2026) · **Tipo**: fix · **Regra 8**: nao, com a correcao abaixo

## ⚠️ Medicao de 02/12/2026 — nao ha exfiltracao ativa; a migration corretiva deste arquivo nao e necessaria

Esta pendencia conclui "se vivo e de terceiro = exfiltracao de dados". **Nao esta vivo.** Medido no banco de
producao `qdlnzopxrlsoljcrcmzv`:

| Onde procurei por `fqdohnmgmtaycfwsioik`                                                                                                                                                 | Resultado                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Corpo de todas as funcoes em `public` e `internal` (`pg_get_functiondef`)                                                                                                                | **0**                                      |
| `cron.job.command` (27 jobs ativos)                                                                                                                                                      | **0**                                      |
| Colunas de URL/endpoint/webhook das tabelas que poderiam guardar destino (`deploy_connections`, `mcp_servers`, `hf_config`, `connector_registry`, `pg_net_smoke_runs`, `skill_registry`) | **0** — e todas essas tabelas estao vazias |

Ou seja: **nenhum alerta e nenhuma mensagem de WhatsApp esta sendo POSTado para o projeto de terceiro.** O
`AGENTS.md` ja registrava isso corretamente ("historico; banco sem referencia ativa"); esta pendencia nao
tinha sido atualizada.

**A `UPDATE` corretiva proposta abaixo nao tem o que atualizar** — rodaria contra 0 linhas. Escrever uma
migration de DDL em producao para isto e risco sem retorno.

**O que continua sendo risco real, e que esta pendencia deve passar a cobrir:** as 3 migrations versionadas
seguem com o host errado no repositorio. Quem levantar um ambiente novo as aplica e passa a POSTar para o
projeto alheio desde o primeiro minuto. A correcao certa e no **repositorio** (corrigir o host nos arquivos de
migration, ou neutraliza-los com um comentario que explique por que nao devem ser reaplicados), nao no banco
de producao.

O texto abaixo e o registro historico e esta mantido de proposito.

## Problema

3 migrations versionadas hardcodam `https://fqdohnmgmtaycfwsioik.supabase.co/functions/v1/*` — projeto que NAO e o de producao (`qdlnzopxrlsoljcrcmzv`):

- `supabase/migrations/20260722112903_e4950969...sql` -> slack-alert-dispatcher (:132)
- `supabase/migrations/20260721155600_72a5ec4e...sql` -> whatsapp-router (:65)
- `supabase/migrations/20260722115149_be884e60...sql` (:4)

## Impacto

Alertas de seguranca e mensagens de WhatsApp do sistema sao POSTados para infra de outro projeto. Se vivo e de terceiro = exfiltracao de dados.

## Solucao

Migration corretiva: UPDATE das URLs para `https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/slack-alert-dispatcher` e `/whatsapp-router`. Mesma migration corrige a anon_key do projeto errado (Exfil-002).

## Validacao

- SELECT nas colunas afetadas apos aplicar -> host correto.
- Testar disparo de alerta -> chega no projeto certo.
