# P2 · Tbl-002 — game_day_events nao existe no banco de producao

**Regra**: RN-16 · **Status**: **RESOLVIDA** (medido em 02/12/2026) · **Tipo**: DDL · **Regra 8**: era SIM; nao ha mais DDL a fazer

## ⚠️ Medicao de 02/12/2026 — NAO escreva migration para isto

`to_regclass('public.game_day_events')` **nao e mais NULL**: a tabela **existe**. E os tres RPCs que esta
pendencia da como ausentes **existem** em `pg_proc` (schema `public`): `start_game_day`,
`record_game_day_event`, `complete_game_day`.

O que resta, e **nao foi executado**, e a verificacao de comportamento pela UI: iniciar exercicio, registrar
evento e completar em `GameDayLivePage.tsx`.

O texto abaixo e o registro historico do estado em 20/11 e esta mantido de proposito.

## Problema

Verificado no banco (2026-11-20): `to_regclass('public.game_day_events')` = NULL. Codigo usa:

- `src/services/gameDayService.ts:129` -> `.from('game_day_events')`
  RPCs ausentes: `start_game_day`, `record_game_day_event`, `complete_game_day` (todos com throw).
  Tabelas `game_days` e `game_day_scorecards` EXISTEM. Migration `20260418104142` cria game_day_events mas nao aplicou/prod perdeu.

## Impacto

O ciclo de vida do exercicio Game Day (caos engineering) esta inteiro quebrado — so listar/criar/apagar game day funciona. Page `GameDayLivePage.tsx:18` nao mostra eventos ao vivo.

## Solucao

Migration corretiva: CREATE TABLE IF NOT EXISTS `game_day_events` + 3 RPCs (start/record/complete) + RLS/policies.

## Validacao

- to_regclass != NULL.
- GameDayLivePage: iniciar exercicio, registrar evento, completar.
