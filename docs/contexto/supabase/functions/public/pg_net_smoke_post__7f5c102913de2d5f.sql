CREATE OR REPLACE FUNCTION public.pg_net_smoke_post(_url text, _body jsonb DEFAULT '{}'::jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'net', 'pg_catalog'
AS $function$
DECLARE
  req_id bigint;
BEGIN
  SELECT net.http_post(
    url := _url,
    headers := '{"Content-Type":"application/json","X-Smoke-Test":"pg-net"}'::jsonb,
    body := _body,
    timeout_milliseconds := 8000
  ) INTO req_id;
  RETURN req_id;
END;
$function$
