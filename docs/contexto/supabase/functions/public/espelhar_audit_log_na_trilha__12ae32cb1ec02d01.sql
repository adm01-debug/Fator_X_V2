CREATE OR REPLACE FUNCTION public.espelhar_audit_log_na_trilha()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.audit_log_v2
    (user_id, workspace_id, action, entity_type, resource_type, resource_id,
     resource_name, reason, status, metadata, user_agent)
  VALUES
    (NEW.user_id, NEW.workspace_id, NEW.action, NEW.resource_type,
     COALESCE(NEW.resource_type, 'desconhecido'), NEW.resource_id, NEW.resource_name,
     NEW.reason, COALESCE(NEW.status, 'success'), COALESCE(NEW.metadata, '{}'::jsonb),
     NEW.user_agent);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'espelhar_audit_log_na_trilha falhou: %', SQLERRM;
  RETURN NEW;
END;
$function$
