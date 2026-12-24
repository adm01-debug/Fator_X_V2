-- ============================================================================
-- Agenda o recalculo diario dos tiers de memoria (Autograph Memory Layer)
-- (auditoria 2026-12-23)
--
-- `docs/AUTOGRAPH-MEMORY-LAYER.md` promete dois jobs pg_cron:
--   * `autograph_recompute_tier_daily`      — 04:15 UTC
--   * `autograph_refresh_graph_health_daily` — 04:30 UTC
--
-- Medido no catalogo de producao em 2026-12-23: `cron.job` tem 32 jobs
-- ativos e NENHUM chama `recompute_memory_tier()`. O grafo tem job com
-- outro nome (`refresh-knowledge-graph-health-daily`, 20261129014000),
-- mas o de tiers nao existe em nenhuma migration nem no banco.
--
-- Efeito: `recompute_memory_tier()` e orfa. `memory_tier` nunca sai do
-- valor inicial, entao o decay de Ebbinghaus (`memory_relevance`) nao
-- promove nem arquiva nada — `core`/`active`/`warm`/`cold`/`archive` e o
-- `pickRandomRecall` do `oracle-research` (que sorteia apenas `archive`)
-- nunca encontram memoria em `archive`.
--
-- A funcao e SECURITY DEFINER com `search_path = public`, so toca
-- `agent_memories_v2` (RLS por `user_id`) e devolve a contagem de linhas
-- alteradas; nao le nem grava dado de outro tenant.
--
-- Idempotente: desagenda antes de agendar, para poder rodar de novo.
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'autograph_recompute_tier_daily') THEN
      PERFORM cron.unschedule('autograph_recompute_tier_daily');
    END IF;
    PERFORM cron.schedule(
      'autograph_recompute_tier_daily',
      '15 4 * * *',
      'SELECT public.recompute_memory_tier();'
    );
  END IF;
END;
$$;