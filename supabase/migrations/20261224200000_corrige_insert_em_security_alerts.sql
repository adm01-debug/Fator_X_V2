-- =======================================================================
-- security_alerts: tira a ultima funcao que grava em coluna inexistente.
--
-- Medido em 24/12/2026 (pg_get_functiondef do corpo vivo + pg_attribute):
-- so `public.run_purge_template_skill_links_monitored` ainda insere em
-- `title`/`description`. As colunas reais de `public.security_alerts` sao
-- id, agent_id, workspace_id, user_id, created_at, updated_at, version,
-- is_resolved, message, metadata, resolved_at, resolved_by, severity,
-- category -- `title` e `description` nunca existiram nessa tabela.
--
-- Por que nunca explodiu: nenhum dos 32 jobs de `cron.job` chama essa
-- funcao (`select count(*) from cron.job where command ilike
-- '%run_purge_template_skill_links_monitored%'` = 0) e o INSERT so roda
-- dentro do bloco EXCEPTION, se `purge_removed_template_skill_links`
-- falhar. E divida, nao incendio.
--
-- O ganho NAO e "o alarme passa a chegar ao painel": o `RAISE;` no fim do
-- bloco propaga a excecao e desfaz o INSERT na mesma transacao, antes e
-- depois desta migration. O ganho e parar de MASCARAR a causa: hoje, se o
-- expurgo falhar, o erro que sobe para o log do pg_cron e "column title of
-- relation security_alerts does not exist", e nao o erro de verdade. Fazer
-- o alerta persistir exige mexer no `RAISE;`, que e decisao de
-- comportamento, nao conserto de bug -- fica fora desta migration.
--
-- `severity = 'medium'` ja e aceito pelo CHECK (info, low, warning,
-- medium, high, critical) e fica como esta. A unica mudanca e trocar
-- (title, description) por `message`, no mesmo formato que a funcao irma
-- `public.run_prune_traces_retention_monitored` ja usa. O resto do corpo
-- segue palavra por palavra o que esta em producao.
--
-- NAO entram aqui (medido, ja corrigidos pela 20261129120000):
--   * sample-rollback-stats -- as 1803 falhas de "column title" sao de
--     27/11 02:08 a 29/11 02:53 e as 3 de `unrecognized format() type
--     specifier "."` de 29/11 02:54 a 29/11 02:56. Ultima falha 29/11
--     02:56; ultimo sucesso 24/12 21:29. O corpo vivo de
--     `internal.sample_rollback_stats()` ja grava (severity, category,
--     message, metadata) e ja usa `round(v_rate, 2)` no format().
--   * check-db-bloat -- as 2 falhas de `security_alerts_severity_check`
--     sao de 27/11 03:45 e 28/11 03:45. Ultimo sucesso 24/12 03:45. O
--     corpo vivo de `internal.check_bloat_and_alert()` grava 'warning'
--     ou 'info', ambos aceitos pelo CHECK.
-- =======================================================================

CREATE OR REPLACE FUNCTION public.run_purge_template_skill_links_monitored(_days integer DEFAULT 90)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  run_id uuid;
  started timestamptz := clock_timestamp();
  removidos integer := 0;
BEGIN
  INSERT INTO public.retention_job_runs (job_name, started_at, status)
  VALUES ('purge_template_skill_links', started, 'running')
  RETURNING id INTO run_id;

  BEGIN
    SELECT public.purge_removed_template_skill_links(_days) INTO removidos;

    UPDATE public.retention_job_runs
       SET finished_at = clock_timestamp(),
           duration_ms = (EXTRACT(EPOCH FROM (clock_timestamp() - started)) * 1000)::int,
           partitions_dropped = removidos,
           details = jsonb_build_object('rows_deleted', removidos, 'days', _days),
           status = 'success'
     WHERE id = run_id;
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.retention_job_runs
       SET finished_at = clock_timestamp(),
           duration_ms = (EXTRACT(EPOCH FROM (clock_timestamp() - started)) * 1000)::int,
           status = 'failed',
           error_message = SQLERRM
     WHERE id = run_id;

    INSERT INTO public.security_alerts (severity, category, message, metadata)
    VALUES (
      'medium', 'retention_job',
      format('Falha no expurgo de vínculos removidos (90d): %s', SQLERRM),
      jsonb_build_object('run_id', run_id, 'days', _days)
    );
    RAISE;
  END;

  RETURN run_id;
END;
$$;
