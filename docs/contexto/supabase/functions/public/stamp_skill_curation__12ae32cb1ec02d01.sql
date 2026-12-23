CREATE OR REPLACE FUNCTION public.stamp_skill_curation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.department IS DISTINCT FROM OLD.department
     OR NEW.tags IS DISTINCT FROM OLD.tags
     OR NEW.category IS DISTINCT FROM OLD.category THEN
    NEW.curated_by := auth.uid();
    NEW.curated_at := now();
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$
