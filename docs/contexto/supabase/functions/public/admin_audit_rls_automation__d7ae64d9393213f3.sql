CREATE OR REPLACE FUNCTION public.admin_audit_rls_automation(p_workspace uuid)
 RETURNS TABLE(schemaname text, tablename text, policyname text, cmd text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace) THEN
    RAISE EXCEPTION 'Acesso negado: requer administrador do workspace' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT v.schemaname::text,
         v.tablename::text,
         v.policyname::text,
         v.cmd::text
  FROM public._audit_rls_automation v
  ORDER BY v.tablename, v.cmd
  LIMIT 1000;
END;
$function$
