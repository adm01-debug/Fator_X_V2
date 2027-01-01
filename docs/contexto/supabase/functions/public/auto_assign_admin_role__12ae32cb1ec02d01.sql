CREATE OR REPLACE FUNCTION public.auto_assign_admin_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.workspace_id IS NULL OR NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.role IN ('owner', 'admin', 'workspace_admin')
     OR (
       EXISTS (
         SELECT 1 FROM public.workspaces AS w
         WHERE w.id = NEW.workspace_id AND w.owner_id = NEW.user_id
       )
       AND NOT EXISTS (
         SELECT 1 FROM public.user_roles AS ur
         WHERE ur.workspace_id = NEW.workspace_id AND ur.role_key = 'workspace_admin'
       )
     ) THEN
    INSERT INTO public.user_roles (user_id, role_key, workspace_id, assigned_by)
    VALUES (NEW.user_id, 'workspace_admin', NEW.workspace_id, NEW.user_id)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$
