CREATE OR REPLACE FUNCTION public.audit_log_v2_preencher_workspace()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_ws uuid;
BEGIN
  IF NEW.workspace_id IS NULL AND pg_input_is_valid(NEW.metadata->>'workspace_id', 'uuid') THEN
    v_ws := (NEW.metadata->>'workspace_id')::uuid;
    -- metadata pode vir do cliente: so vale o workspace do proprio autor.
    IF NEW.user_id IS NULL
       OR EXISTS (SELECT 1 FROM public.workspace_members AS wm
                   WHERE wm.workspace_id = v_ws AND wm.user_id = NEW.user_id)
       OR EXISTS (SELECT 1 FROM public.workspaces AS w
                   WHERE w.id = v_ws AND w.owner_id = NEW.user_id) THEN
      NEW.workspace_id := v_ws;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$
