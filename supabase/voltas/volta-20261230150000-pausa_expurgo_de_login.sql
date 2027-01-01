-- Desfazer de 20261230150000_pausa_expurgo_de_login.sql (etapa E734).
-- Devolve o expurgo de login ao estado real de producao de 2026-12-30:
--   * cleanup_auth_attempts() volta a apagar auth_attempts com mais de 90 dias
--     (definicao lida de pg_get_functiondef no laudo do conferente);
--   * o agendamento lgpd-cleanup-auth-attempts volta a ficar ativo.
-- Escrita a mao a partir do rascunho do conferente, que ja reproduz o original.
-- O rascunho so trazia a funcao; o reagendamento abaixo foi conferido contra
-- pg_cron desta versao: cron.schedule com o mesmo nome NAO reativa job desligado,
-- por isso o desfazer religa com cron.alter_job.

-- RASCUNHO gerado por conferir-entrega.py a partir da estrutura real. Leia, complete o que estiver em FALTA e rode a conferencia de novo.
BEGIN;
CREATE OR REPLACE FUNCTION public.cleanup_auth_attempts()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    -- Remove tentativas de login com mais de 90 dias (LGPD)
    DELETE FROM public.auth_attempts
    WHERE created_at < (now() - interval '90 days');

    -- Remove lockouts expirados
    DELETE FROM public.account_lockouts
    WHERE expires_at IS NOT NULL
      AND expires_at < (now() - interval '1 day');

    -- Remove rate limits por IP antigos
    DELETE FROM public.ip_rate_limits
    WHERE last_attempt_at < (now() - interval '24 hours');
END;
$function$;
COMMIT;

-- Religar o agendamento. Separado do bloco acima de proposito: se a funcao for
-- restaurada e o reagendamento falhar, o desfazer nao mente dizendo que voltou tudo.
-- Onde o agendador ou o job nao existem, nao faz nada.
do $religa$
begin
  if to_regclass('cron.job') is null
     or to_regprocedure('cron.alter_job(bigint,text,text,text,text,boolean)') is null then
    return;
  end if;
  -- Se o job sumiu, recria com a mesma agenda e o mesmo comando de producao.
  if not exists (select 1 from cron.job where jobname = 'lgpd-cleanup-auth-attempts') then
    perform cron.schedule(
      'lgpd-cleanup-auth-attempts',
      '0 2 * * *',
      'SELECT public.cleanup_auth_attempts()'
    );
  end if;
  perform cron.alter_job(jobid, active := true)
    from cron.job
   where jobname = 'lgpd-cleanup-auth-attempts';
end $religa$;
