-- agent_traces e audit_log têm um gatilho que cria partição de tabela que NÃO é particionada: todo INSERT
-- falhava. agent-invoke devolvia 500, e a execução registrada pelo llm-gateway sumia. As partições das
-- tabelas certas já são criadas por internal.ensure_monthly_partitions(). A função do gatilho fica.
DROP TRIGGER IF EXISTS trg_agent_traces_partition ON public.agent_traces;
DROP TRIGGER IF EXISTS trg_audit_log_partition ON public.audit_log;
