CREATE OR REPLACE FUNCTION internal.slack_cleanup_dedupe()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'internal'
AS $function$BEGIN DELETE FROM public.slack_event_dedupe WHERE expires_at < now(); DELETE FROM public.slack_user_cache WHERE expires_at < now() - INTERVAL '7 days'; DELETE FROM public.slack_dispatch_dlq WHERE resolved_at IS NOT NULL AND resolved_at < now() - INTERVAL '30 days'; END;$function$
