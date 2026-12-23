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
$function$
