CREATE OR REPLACE FUNCTION public.validate_oncall_workspace_consistency()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = NEW.workspace_id
      AND user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'User % is not a member of workspace %', NEW.user_id, NEW.workspace_id
      USING ERRCODE = 'check_violation';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = NEW.workspace_id
      AND user_id = NEW.created_by
  ) THEN
    RAISE EXCEPTION 'Creator % is not a member of workspace %', NEW.created_by, NEW.workspace_id
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$function$
