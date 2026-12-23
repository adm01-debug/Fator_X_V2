CREATE OR REPLACE FUNCTION public.purge_stale_harvest_checkpoints(_max_age interval DEFAULT '24:00:00'::interval)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _deleted integer := 0;
BEGIN
  DELETE FROM public.skill_harvest_checkpoints
  WHERE updated_at < now() - _max_age;
  GET DIAGNOSTICS _deleted = ROW_COUNT;
  RETURN _deleted;
END;
$function$
