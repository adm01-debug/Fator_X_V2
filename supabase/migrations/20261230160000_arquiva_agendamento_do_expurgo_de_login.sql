-- E734: guarda o agendamento do expurgo de login e o tira do ar, pelo comando e nao pelo nome.
--
-- Por que de novo: a 20261230150000 procurou o job pelo nome `lgpd-cleanup-auth-attempts`, que nao
-- existe. O job de verdade e `auth-attempts-cleanup-daily` (jobid 2, `15 3 * * *`, comando
-- `SELECT public.cleanup_auth_attempts()`), e por isso continuou ativo. Esta migration procura pelo
-- comando que chama a rotina, copia nome, horario e comando para `public.rotina_agendamento_arquivado`
-- e so entao desliga o job.
--
-- Idempotente: rodar duas vezes nao duplica a copia (chave unica por nome) nem erra ao desligar.
-- Nao apaga linha nenhuma. O DESLIGAR em `cron.job` e so `active = false`: o agendamento pode ser
-- reativado com `select cron.alter_job(jobid, active := true) from cron.job where jobname =
-- 'auth-attempts-cleanup-daily';`.
-- VOLTA: docs/db/voltas/20261230160000_arquiva_agendamento_do_expurgo_de_login.sql

-- cron.schedule(nome, horario, comando) nao recebe o parametro active: o religar do agendamento usa o comando exato, que bate com o da copia.

BEGIN;

-- 1) Onde fica a copia do agendamento.
CREATE TABLE IF NOT EXISTS public.rotina_agendamento_arquivado (
  jobname text PRIMARY KEY,
  jobid bigint,
  schedule text NOT NULL,
  command text NOT NULL,
  ativo_antes boolean NOT NULL,
  copiado_em timestamptz NOT NULL DEFAULT now(),
  motivo text
);
COMMENT ON TABLE public.rotina_agendamento_arquivado IS
  'Copia dos agendamentos de pg_cron desligados a pedido do dono (ordem de 14/12/2026: guardar tentativa de login). Serve para religar com nome, horario e comando exatos. Somente admin da plataforma le; ninguem escreve pela API.';

ALTER TABLE public.rotina_agendamento_arquivado ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rotina_agendamento_arquivado FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.rotina_agendamento_arquivado TO authenticated;
GRANT ALL ON public.rotina_agendamento_arquivado TO service_role;

DROP POLICY IF EXISTS rotina_agendamento_arquivado_admin_le ON public.rotina_agendamento_arquivado;
CREATE POLICY rotina_agendamento_arquivado_admin_le ON public.rotina_agendamento_arquivado
  FOR SELECT TO authenticated
  USING (public.is_platform_admin((SELECT auth.uid())));

-- 2) Copia e desliga todo job cujo comando chama o expurgo de login.
DO $arquiva$
DECLARE
  alvo record;
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    RETURN;
  END IF;

  FOR alvo IN
    EXECUTE $q$
      SELECT jobid, jobname, schedule, command, active
        FROM cron.job
       WHERE command LIKE '%cleanup_auth_attempts%'
       ORDER BY jobid
    $q$
  LOOP
    INSERT INTO public.rotina_agendamento_arquivado
      (jobname, jobid, schedule, command, ativo_antes, copiado_em, motivo)
    VALUES
      (alvo.jobname, alvo.jobid, alvo.schedule, alvo.command, alvo.active, now(),
       'Guardar historico de acesso: a rotina deixa de apagar tentativa de login (ordem do dono, 14/12/2026)')
    ON CONFLICT (jobname) DO UPDATE
      SET jobid = EXCLUDED.jobid,
          schedule = EXCLUDED.schedule,
          command = EXCLUDED.command,
          ativo_antes = EXCLUDED.ativo_antes,
          copiado_em = EXCLUDED.copiado_em,
          motivo = EXCLUDED.motivo;

    IF alvo.active
       AND EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'cron' AND p.proname = 'alter_job') THEN
      EXECUTE format('SELECT cron.alter_job(%s::bigint, p_active => false)', alvo.jobid);
    END IF;
  END LOOP;
END
$arquiva$;

-- 3) Sem job, a copia vem da propria migration: nome, horario e comando que existiam em producao.
INSERT INTO public.rotina_agendamento_arquivado
  (jobname, jobid, schedule, command, ativo_antes, copiado_em, motivo)
VALUES
  ('auth-attempts-cleanup-daily', NULL, '15 3 * * *', 'SELECT public.cleanup_auth_attempts()', true, now(),
   'Agendamento lido em producao em 01/01/2027 (cron.job: jobid 2, active = true); guardado aqui para religar com nome, horario e comando exatos')
ON CONFLICT (jobname) DO NOTHING;

-- 4) Conferencia: se o job ainda existe, tem que estar desligado, e a copia tem que ter o comando igual.
DO $conferir$
DECLARE
  job_vivo boolean;
  copia_ok boolean;
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    RETURN;
  END IF;
  EXECUTE format('SELECT active FROM cron.job WHERE jobname = %L', 'auth-attempts-cleanup-daily') INTO job_vivo;
  SELECT EXISTS (
    SELECT 1 FROM public.rotina_agendamento_arquivado
     WHERE jobname = 'auth-attempts-cleanup-daily'
       AND command = 'SELECT public.cleanup_auth_attempts()'
       AND schedule = '15 3 * * *'
  ) INTO copia_ok;
  IF job_vivo IS TRUE AND EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'cron' AND p.proname = 'alter_job') THEN
    RAISE EXCEPTION 'O job auth-attempts-cleanup-daily continua ativo depois da copia.';
  END IF;
  IF NOT copia_ok THEN
    RAISE EXCEPTION 'Sem copia do agendamento em public.rotina_agendamento_arquivado.';
  END IF;
END
$conferir$;

COMMIT;
