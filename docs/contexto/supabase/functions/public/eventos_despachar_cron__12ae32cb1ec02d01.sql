CREATE OR REPLACE FUNCTION public.eventos_despachar_cron()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_base   text;
  v_secret text;
BEGIN
  SELECT NULLIF(ds.decrypted_secret, '') INTO v_secret
    FROM vault.decrypted_secrets AS ds WHERE ds.name = 'eventos_cron_secret' LIMIT 1;
  IF v_secret IS NULL THEN
    RETURN;
  END IF;

  SELECT NULLIF(ds.decrypted_secret, '') INTO v_base
    FROM vault.decrypted_secrets AS ds WHERE ds.name = 'supabase_url' LIMIT 1;
  v_base := COALESCE(v_base, 'https://qdlnzopxrlsoljcrcmzv.supabase.co');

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
