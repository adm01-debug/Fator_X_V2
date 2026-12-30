-- VOLTA da 20261228500600_cron_crm_cadence_runner.sql. Nao e migration: rodar a mao, com o dono.
-- Medido em producao (qdlnzopxrlsoljcrcmzv) em 30/12/2026, so leitura.
--
-- Este arquivo devolve exatamente isto:
--   - o job 'crm-cadence-runner' do pg_cron nunca existiu em producao (cron.job
--     nao tinha a linha em 30/12). Depois da migration ele existe: a volta o desliga.

--
-- Pode rodar duas vezes (IF EXISTS / CREATE OR REPLACE). Nao apaga dado.
BEGIN;
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'crm-cadence-runner';

COMMIT;
