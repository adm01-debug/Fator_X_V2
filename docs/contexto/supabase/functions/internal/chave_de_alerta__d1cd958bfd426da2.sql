CREATE OR REPLACE FUNCTION internal.chave_de_alerta(p_severity text, p_message text, p_metadata jsonb)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  SELECT COALESCE(p_severity, '') || '|' || COALESCE(
    p_metadata->>'relname',
    regexp_replace(COALESCE(p_message, ''), '[0-9]+(\.[0-9]+)?', '#', 'g'))
$function$
