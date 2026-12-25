CREATE OR REPLACE FUNCTION public.eventos_despachar_cron()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_base   text := NULLIF(current_setting('app.settings.supabase_url', true), '');
  v_secret text := NULLIF(current_setting('app.settings.eventos_cron_secret', true), '');
BEGIN
  IF v_base IS NULL OR v_secret IS NULL THEN
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := rtrim(v_base, '/') || '/functions/v1/eventos-despachante',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
EXCEPTION WHEN OTHERS THEN
  -- Best-effort: o proximo minuto tenta de novo, e a entrega ficou reservada no banco.
  RAISE WARNING 'eventos_despachar_cron falhou (best-effort): %', SQLERRM;
END;
$function$
