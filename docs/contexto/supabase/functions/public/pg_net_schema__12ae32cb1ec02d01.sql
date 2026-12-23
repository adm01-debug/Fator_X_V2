CREATE OR REPLACE FUNCTION public.pg_net_schema()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  SELECT extnamespace::regnamespace::text FROM pg_extension WHERE extname = 'pg_net';
$function$
