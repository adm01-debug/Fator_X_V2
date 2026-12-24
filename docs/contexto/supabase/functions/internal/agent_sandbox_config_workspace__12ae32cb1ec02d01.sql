CREATE OR REPLACE FUNCTION internal.agent_sandbox_config_workspace()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  _workspace_id uuid;
BEGIN
  SELECT a.workspace_id INTO _workspace_id FROM public.agents a WHERE a.id = NEW.agent_id;
  IF _workspace_id IS NULL THEN
    RAISE EXCEPTION 'agente inexistente: %', NEW.agent_id USING ERRCODE = '23503';
  END IF;
  NEW.workspace_id := _workspace_id;
  NEW.updated_at := now();
  NEW.updated_by := COALESCE(NEW.updated_by, auth.uid());
  RETURN NEW;
END;
$function$
