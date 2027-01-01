-- Volta de 20261228500600_cron_crm_cadence_runner.sql.
-- Ela nao cria nada no banco: apenas agenda o job `crm-cadence-runner` com
-- cadencia inerte (`0 0 1 1 *`, corpo `SELECT 1;`). A volta remove o job.
-- Pode rodar duas vezes: so age se o job existir.

BEGIN;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'crm-cadence-runner';

COMMIT;