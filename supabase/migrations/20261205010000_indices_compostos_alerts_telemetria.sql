-- Etapa 252 do docs/qa/04-PLANO.md (PERF-03, parte de banco).
--
-- As consultas paginadas de monitoringService filtram por uma coluna e ordenam
-- por created_at. Os indices existentes cobrem a FK (achar o filho pelo pai) e
-- nao a consulta da tela (achar o filho pelo pai EM ORDEM de tempo).
--
-- Medido em producao (qdlnzopxrlsoljcrcmzv) antes desta migration:
--   alerts          -> so a pkey
--   session_traces  -> so a pkey
--   trace_events    -> idx_trace_events_session, idx_trace_events_session_trace_id
-- Ou seja, alerts e session_traces nao tinham NENHUM indice de FK (o plano
-- supunha indices de uma coluna que nao existem).
--
-- As tres tabelas estao vazias (0 linhas), entao CREATE INDEX sem CONCURRENTLY
-- nao segura escrita de ninguem: nao ha linha para bloquear nem ingestao de
-- telemetria em andamento. Isso permite um arquivo unico; quando as tabelas
-- tiverem volume, indice novo aqui tem de ser CONCURRENTLY em arquivo separado.
--
-- IF NOT EXISTS: o projeto tem drift confirmado (migration registrada != aplicada).

CREATE INDEX IF NOT EXISTS idx_session_traces_session_created
  ON public.session_traces (session_id, created_at);

CREATE INDEX IF NOT EXISTS idx_trace_events_trace_created
  ON public.trace_events (session_trace_id, created_at);

CREATE INDEX IF NOT EXISTS idx_trace_events_created_desc
  ON public.trace_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_alerts_resolved_created_desc
  ON public.alerts (is_resolved, created_at DESC);

-- Nao criado de proposito: alerts(severity). Filtro opcional, baixa
-- cardinalidade, e o composto acima ja resolve o caminho da consulta.
-- Nenhum DROP INDEX: remover o de FK "porque o composto substitui" exige
-- medicao em pg_stat_user_indexes e autorizacao propria.

COMMENT ON INDEX public.idx_alerts_resolved_created_desc IS
  'Etapa 252: cobre monitoringService .eq(is_resolved).order(created_at desc)';
