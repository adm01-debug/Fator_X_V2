CREATE OR REPLACE FUNCTION public.purge_removed_template_skill_links(_days integer DEFAULT 90)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  removidos integer := 0;
BEGIN
  IF _days IS NULL OR _days < 1 THEN
    RAISE EXCEPTION 'janela de retenção inválida: %', _days;
  END IF;

  WITH apagados AS (
    DELETE FROM public.template_skill_links
     WHERE deleted_at IS NOT NULL
       AND deleted_at < now() - make_interval(days => _days)
    RETURNING 1
  )
  SELECT count(*)::int INTO removidos FROM apagados;

  RETURN removidos;
END;
$function$
