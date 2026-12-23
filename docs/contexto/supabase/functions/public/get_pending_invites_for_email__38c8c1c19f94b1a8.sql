CREATE OR REPLACE FUNCTION public.get_pending_invites_for_email(_email text)
 RETURNS TABLE(id uuid, workspace_id uuid, role text, name text, invited_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_email text;
BEGIN
  SELECT email INTO v_user_email FROM auth.users WHERE id = auth.uid();
  IF v_user_email IS NULL OR lower(v_user_email) <> lower(_email) THEN
    RAISE EXCEPTION 'forbidden: can only query own invites';
  END IF;

  RETURN QUERY
    SELECT m.id, m.workspace_id, m.role, m.name, m.invited_at
    FROM public.workspace_members m
    JOIN public.workspace_member_emails wme ON wme.member_id = m.id
    WHERE lower(wme.email) = lower(_email)
      AND m.accepted_at IS NULL;
END $function$
