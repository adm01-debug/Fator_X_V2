-- Volta da 20261227160102_destrava_registro_de_execucao.sql.
-- A mudanca apagou os gatilhos de particao trg_agent_traces_partition e
-- trg_audit_log_partition: eles criavam a particao da linha antes de gravar, e por isso
-- o registro de execucao falhava quando a particao do dia nao existia. A volta
-- recoloca os gatilhos, que ja existiam antes e cuja funcao continua no banco.
--
-- Nao ha dado a restaurar: a mudanca nao apagou nem moveu linha.

BEGIN;

DO $volta$
DECLARE
  v_par text;
BEGIN
  FOREACH v_par IN ARRAY ARRAY['agent_traces|trg_agent_traces_partition', 'audit_log|trg_audit_log_partition']
  LOOP
    CONTINUE WHEN to_regclass('public.' || split_part(v_par, '|', 1)) IS NULL;
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger tg
        JOIN pg_class c ON c.oid = tg.tgrelid
       WHERE NOT tg.tgisinternal
         AND c.relname = split_part(v_par, '|', 1)
         AND tg.tgname = split_part(v_par, '|', 2)
    ) THEN
      EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.trg_auto_partition()',
                     split_part(v_par, '|', 2), split_part(v_par, '|', 1));
    END IF;
  END LOOP;
END
$volta$;

COMMIT;
