CREATE OR REPLACE FUNCTION public.collections_fill_workspace()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.workspace_id IS NULL AND NEW.knowledge_base_id IS NOT NULL THEN
    SELECT workspace_id INTO NEW.workspace_id FROM public.knowledge_bases WHERE id = NEW.knowledge_base_id;
  END IF;
  RETURN NEW;
END;
$function$
