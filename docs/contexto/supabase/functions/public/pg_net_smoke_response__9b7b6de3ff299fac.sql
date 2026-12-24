CREATE OR REPLACE FUNCTION public.pg_net_smoke_response(_request_id bigint)
 RETURNS TABLE(status_code integer, error_msg text, content_length integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'net', 'pg_catalog'
AS $function$
BEGIN
  RETURN QUERY
  SELECT r.status_code, r.error_msg, coalesce(length(r.content), 0)
  FROM net._http_response r
  WHERE r.id = _request_id
  LIMIT 1;
END;
$function$
