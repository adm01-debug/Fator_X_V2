-- Os dois triggers de auto-participacao fazem DDL a cada linha inserida -- e quebram.
--
-- 20260513143630 criou
--   trg_audit_log_partition  BEFORE INSERT ON public.audit_log     FOR EACH ROW
--   trg_agent_traces_partition BEFORE INSERT ON public.agent_traces FOR EACH ROW
-- ambos chamando public.trg_auto_partition() -> create_partition_if_not_exists(),
-- que executa CREATE TABLE ... PARTITION OF dentro do INSERT do chamador.
--
-- Em contexto de RPC o Postgres recusa DDL com 55006:
--   cannot CREATE TABLE .. PARTITION OF "audit_log" because it is being used by
--   active queries in this session
-- e a funcao inteira falha. 20261203000000 mediu isso em producao e desviou
-- public.log_audit_entry para audit_log_v2; 20261204180000 fez o mesmo com as outras
-- 16 funcoes que auditavam. Mesmo assim os triggers continuaram existindo: qualquer
-- INSERT direto em public.audit_log -- as 3 migrations de abril que ainda citam a
-- tabela, scripts e ferramentas -- morre com o mesmo 55006.
--
-- As particoes ja sao criadas de forma correta e antecipada por
-- internal.ensure_monthly_partitions() (20260711192438), que pre-cria -3..+3 meses
-- para agent_traces, audit_log_v2 e trace_events_v2 e pula parent nao particionado.
-- Ou seja: o trigger e redundante para o caminho bom e venenoso para o resto.
--
-- Este arquivo remove os dois triggers. public.audit_log (legado, 2 linhas) e
-- public.agent_traces deixam de criar particao sob demanda -- nao precisam, porque
-- nenhuma das duas e a trilha consultada pelo produto.
--
-- Nao apaga funcao nenhuma: trg_auto_partition e create_partition_if_not_exists
-- continuam existindo (outros ambientes/branches podem referencia-las).
--
-- Reverter: recriar os dois triggers com o corpo de 20260513143630:118-125.

-- Volta: docs/db/voltas/20261229070000_remove_triggers_de_particao_por_linha.sql
BEGIN;

DROP TRIGGER IF EXISTS trg_audit_log_partition ON public.audit_log;
DROP TRIGGER IF EXISTS trg_agent_traces_partition ON public.agent_traces;

COMMENT ON FUNCTION public.trg_auto_partition() IS
  'OBSOLETO: fazia DDL por linha e abortava com 55006 em contexto de RPC. As particoes sao criadas por internal.ensure_monthly_partitions(). Os triggers trg_audit_log_partition e trg_agent_traces_partition foram removidos em 20261229070000.';

COMMIT;
