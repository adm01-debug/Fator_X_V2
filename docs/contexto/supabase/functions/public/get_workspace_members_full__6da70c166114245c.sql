CREATE OR REPLACE FUNCTION public.get_workspace_members_full(_workspace_id uuid)
 RETURNS TABLE(id uuid, workspace_id uuid, user_id uuid, role text, email text, name text, invited_at timestamp with time zone, accepted_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), _workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT m.id,
           m.workspace_id,
           m.user_id,
           m.role,
           public.mask_email(e.email) AS email,
           m.name,
           m.invited_at,
           m.accepted_at
      FROM public.workspace_members m
      LEFT JOIN public.workspace_member_emails e ON e.member_id = m.id
     WHERE m.workspace_id = _workspace_id;
END;
$function$
