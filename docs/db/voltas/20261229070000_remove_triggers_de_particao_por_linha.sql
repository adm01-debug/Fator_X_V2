-- VOLTA da 20261229070000_remove_triggers_de_particao_por_linha.sql. Nao e migration: rodar a mao, com o dono.
-- Medido em producao (qdlnzopxrlsoljcrcmzv) em 30/12/2026, so leitura.
--
-- Este arquivo devolve exatamente isto:
--   - trg_audit_log_partition (audit_log) e trg_agent_traces_partition
--     (agent_traces) existiam em producao; a volta os recria com o corpo de
--     20260513143630.
--   - o COMMENT de public.trg_auto_partition volta a ser o anterior (sem comentario).

--
-- Pode rodar duas vezes (IF EXISTS / CREATE OR REPLACE). Nao apaga dado.
BEGIN;
DROP TRIGGER IF EXISTS trg_audit_log_partition ON public.audit_log;
CREATE TRIGGER trg_audit_log_partition
  BEFORE INSERT ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION public.trg_auto_partition();

DROP TRIGGER IF EXISTS trg_agent_traces_partition ON public.agent_traces;
CREATE TRIGGER trg_agent_traces_partition
  BEFORE INSERT ON public.agent_traces
  FOR EACH ROW EXECUTE FUNCTION public.trg_auto_partition();

COMMENT ON FUNCTION public.trg_auto_partition() IS NULL;

COMMIT;
