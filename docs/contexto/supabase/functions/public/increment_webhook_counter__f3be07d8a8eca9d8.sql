CREATE OR REPLACE FUNCTION public.increment_webhook_counter(webhook_uuid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.webhook_endpoints
  SET request_count = request_count + 1, last_triggered_at = now()
  WHERE id = webhook_uuid;
END;
$function$
