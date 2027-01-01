CREATE OR REPLACE FUNCTION public.log_audit_entry(p_action text, p_entity_type text, p_entity_id uuid DEFAULT NULL::uuid, p_metadata jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ws uuid;
BEGIN
  IF pg_input_is_valid(p_metadata->>'workspace_id', 'uuid') THEN
    v_ws := (p_metadata->>'workspace_id')::uuid;
    IF auth.uid() IS NOT NULL
       AND v_ws NOT IN (SELECT public.get_user_workspace_ids(auth.uid())) THEN
      v_ws := NULL;
    END IF;
  END IF;

  -- Sem workspace informado, vale o unico do autor; com mais de um, fica nulo.
  IF v_ws IS NULL AND auth.uid() IS NOT NULL THEN
    SELECT (array_agg(w))[1] INTO v_ws
      FROM public.get_user_workspace_ids(auth.uid()) AS w
    HAVING count(*) = 1;
  END IF;

  INSERT INTO public.audit_log_v2 (user_id, workspace_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), v_ws, p_action, p_entity_type, p_entity_id, p_entity_type, p_metadata);
END;
$function$
