CREATE OR REPLACE FUNCTION public.handle_auth_failure_alert()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    fail_count INTEGER;
BEGIN
    SELECT count(*) INTO fail_count
    FROM public.auth_attempts
    WHERE ip_address = NEW.ip_address
      AND success = false
      AND created_at > now() - interval '10 minutes';

    IF fail_count >= 5 THEN
        INSERT INTO public.security_alerts (severity, category, message, metadata)
        VALUES (
            'high',
            'auth',
            'Detectadas múltiplas falhas de autenticação do IP: ' || NEW.ip_address,
            jsonb_build_object('ip_address', NEW.ip_address, 'count', fail_count, 'last_email', NEW.email)
        );
    END IF;
    RETURN NEW;
END;
$function$
