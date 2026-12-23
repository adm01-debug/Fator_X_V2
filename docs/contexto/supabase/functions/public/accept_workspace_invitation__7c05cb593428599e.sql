CREATE OR REPLACE FUNCTION public.accept_workspace_invitation(p_member_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.workspace_members
  SET accepted_at = now()
  WHERE id = p_member_id
    AND user_id = auth.uid()
    AND accepted_at IS NULL;
END;
$function$
