CREATE OR REPLACE FUNCTION public.admin_list_account_lockouts(p_workspace uuid)
 RETURNS TABLE(id uuid, email text, ip_address text, lockout_type text, reason text, failure_count integer, locked_at timestamp with time zone, expires_at timestamp with time zone, unlocked_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (public.is_workspace_admin(auth.uid(), p_workspace)) THEN
    RAISE EXCEPTION 'Acesso negado: requer administrador do workspace' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT l.id, l.email, l.ip_address, l.lockout_type, l.reason,
         l.failure_count, l.locked_at, l.expires_at, l.unlocked_at
  FROM public.account_lockouts l
  WHERE l.workspace_id = p_workspace
     OR (l.workspace_id IS NULL AND l.unlocked_at IS NULL)
  ORDER BY l.locked_at DESC
  LIMIT 200;
END;
$function$
