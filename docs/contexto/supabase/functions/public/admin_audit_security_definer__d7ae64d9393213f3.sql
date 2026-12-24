CREATE OR REPLACE FUNCTION public.admin_audit_security_definer(p_workspace uuid)
 RETURNS TABLE(function_name text, schema text, has_search_path boolean, needs_review boolean, comment text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace) THEN
    RAISE EXCEPTION 'Acesso negado: requer administrador do workspace' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT v.function_name::text,
         v.schema::text,
         v.has_search_path,
         v.needs_review,
         v.comment::text
  FROM public._audit_security_definer v
  ORDER BY v.needs_review DESC, v.function_name
  LIMIT 1000;
END;
$function$
