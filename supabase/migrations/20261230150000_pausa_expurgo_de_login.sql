-- Pausa o expurgo de login: tentativa de login passa a ser guardada (ordem do dono, 14/12/2026).
-- Idempotente; nao apaga nada e nao muda tabela. Onde o job ou a extensao nao existem, nao faz nada.
--
-- O que estava acontecendo: o job `lgpd-cleanup-auth-attempts` (`0 2 * * *`) chama
-- `public.cleanup_auth_attempts()`, que faz `DELETE FROM auth_attempts WHERE created_at < now() - 90 days`.
-- A primeira linha a cair completava 90 dias em 27/02/2027 (a mais antiga e de 29/11/2026).
-- A pausa de 25/12 (20261225120000_pausa_rotinas_de_expurgo.sql) nao cobriu esta rotina.
--
-- A rotina continua rodando; so deixa de apagar a tentativa de login. Os outros dois DELETEs
-- (lockout expirado e rate limit por IP com mais de 24 h) seguem, porque sao estado operacional
-- que ja venceu, e nao historico de acesso.
--
-- Como religar o agendamento:
--   select cron.alter_job(jobid, active := true) from cron.job where jobname = 'lgpd-cleanup-auth-attempts';
-- Como religar o expurgo abaixo:
--   reaplicar o CREATE OR REPLACE FUNCTION da 20261126230000_recuperar_funcoes_e_triggers.sql.

-- 1) O job nao roda mais. `cron.schedule` com o mesmo nome reativa o job existente, entao
--    procura-se pelo nome em vez de re-agendar.
do $pausa$
declare
  alvo record;
begin
  if to_regclass('cron.job') is null
     or to_regprocedure('cron.alter_job(bigint,text,text,text,text,boolean)') is null then
    return;
  end if;
  for alvo in execute 'select jobid from cron.job where jobname = $1'
    using 'lgpd-cleanup-auth-attempts' loop
    perform cron.alter_job(alvo.jobid, active := false);
  end loop;
end
$pausa$;

-- 2) A rotina deixa de apagar auth_attempts e preserva o resto da definicao em vigor
--    (dono, permissoes, search_path e comentario inclusos).
do $rotina$
declare
  alvo regprocedure;
  def text;
begin
  alvo := to_regprocedure('public.cleanup_auth_attempts()');
  if alvo is null then
    return;
  end if;
  def := pg_get_functiondef(alvo);
  if def ~* 'delete\s+?from\s+?(?:public\.)?auth_attempts\M' then
    execute regexp_replace(
      def,
      'delete\s+?from\s+?(?:public\.)?auth_attempts\M.*?;',
      'PERFORM 1 WHERE false;',
      'gi');
  end if;
  if pg_get_functiondef(alvo) ~* 'delete\s+from\s+(?:public\.)?auth_attempts\M' then
    raise exception 'pausa de expurgo de login nao aplicada em public.cleanup_auth_attempts()';
  end if;
  execute 'COMMENT ON FUNCTION public.cleanup_auth_attempts() IS '
    || quote_literal('Guardar historico de acesso (ordem do dono, 14/12/2026): nao apaga auth_attempts. '
                   || 'Limpa so lockout expirado e rate limit por IP vencido. Rotina de cron; somente service_role.');
end
$rotina$;
