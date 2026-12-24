CREATE OR REPLACE FUNCTION public.increment_template_installs(template_uuid uuid)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
BEGIN
  UPDATE public.automation_templates SET installs = installs + 1 WHERE id = template_uuid;
END;
$function$
