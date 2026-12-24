CREATE OR REPLACE FUNCTION public.normalize_skill_meta_collection()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.is_meta_collection THEN
    NEW.is_public := false;
    NEW.is_verified := false;
  END IF;
  RETURN NEW;
END;
$function$
