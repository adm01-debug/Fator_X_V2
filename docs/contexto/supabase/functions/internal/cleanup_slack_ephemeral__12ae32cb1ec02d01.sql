CREATE OR REPLACE FUNCTION internal.cleanup_slack_ephemeral()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'internal'
AS $function$BEGIN DELETE FROM public.slack_event_dedupe WHERE expires_at < now(); DELETE FROM public.slack_user_cache WHERE expires_at < now(); END;$function$
