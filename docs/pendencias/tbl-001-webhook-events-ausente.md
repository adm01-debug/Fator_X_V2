# P2 · Tbl-001 — webhook_events nao existe no banco de producao

**Regra**: RN-15/RN-16 · **Status**: **RESOLVIDA** (medido em 02/12/2026) · **Tipo**: DDL · **Regra 8**: era SIM; nao ha mais DDL a fazer

## ⚠️ Medicao de 02/12/2026 — NAO escreva migration para isto

`to_regclass('public.webhook_events')` **nao e mais NULL**: a tabela **existe**, e o RPC
`increment_webhook_counter` **existe** em `pg_proc` (schema `public`). Algum agente aplicou isso entre 20/11 e
02/12 — provavelmente pelas migrations de recuperacao `20261126220000_align_prod_objetos_ausentes.sql`,
`20261126230000_recuperar_funcoes_e_triggers.sql` e `20261127000000_recuperar_objetos_internos.sql`.

**Escrever `CREATE TABLE` agora e arriscado**, nao so redundante: um `CREATE TABLE` sem `IF NOT EXISTS`
falha a migration, e um que recrie policies pode trocar as que hoje valem. O que resta verificar, se alguem
quiser fechar de ponta a ponta, e **comportamento**: `logWebhookEvent` e `getWebhookEvents`
(`src/services/webhookTriggerService.ts:215,230`) rodando sem erro contra a tabela que existe. Isso NAO foi
executado.

O texto abaixo e o registro historico do estado em 20/11 e esta mantido de proposito.

## Problema

Verificado no banco (2026-11-20): `to_regclass('public.webhook_events')` = NULL. Mas o codigo usa:

- `src/services/webhookTriggerService.ts:215,230` -> `.from('webhook_events')` (logWebhookEvent, getWebhookEvents)
  Migrations que criam a tabela existem (`20260521103753`, `20260721153331` citam webhook_events) mas NAO aplicaram em prod (334/334 migrations aplicadas, entao a tabela nao foi criada por nenhuma delas ou foi dropada depois).

## Impacto

- `logWebhookEvent` e `getWebhookEvents` quebram (erro de tabela inexistente).
- WebhookTriggerService: increment_webhook_counter RPC tambem ausente.

## Solucao

Migration corretiva: `CREATE TABLE IF NOT EXISTS public.webhook_events (...)` + RLS + `increment_webhook_counter` RPC + policy, espelhando a intencao das migrations citadas.

## Validacao

- to_regclass != NULL apos aplicar.
- WebhookTriggerService log + list ok.
