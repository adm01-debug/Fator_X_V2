CREATE OR REPLACE FUNCTION public.agents_exige_permissao_de_deploy()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NEW.workspace_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.status IS NULL OR NEW.status::text NOT IN ('production', 'monitoring') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.workspace_id IS NOT DISTINCT FROM OLD.workspace_id THEN
    RETURN NEW;
  END IF;

  IF public.pode_fazer_deploy(NEW.workspace_id) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'sem permissao agents.deploy neste workspace' USING ERRCODE = '42501';
END;
$function$
