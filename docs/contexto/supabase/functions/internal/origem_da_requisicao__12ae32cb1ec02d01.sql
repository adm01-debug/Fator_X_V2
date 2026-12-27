CREATE OR REPLACE FUNCTION internal.origem_da_requisicao()
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_headers jsonb;
BEGIN
  v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  -- Sem cf-connecting-ip, vale a cadeia inteira de x-forwarded-for.
  RETURN left(coalesce(
    nullif(btrim(v_headers ->> 'cf-connecting-ip'), ''),
    nullif(regexp_replace(v_headers ->> 'x-forwarded-for', '\s', '', 'g'), '')
  ), 200);
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END;
$function$
