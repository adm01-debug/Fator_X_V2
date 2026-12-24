CREATE OR REPLACE FUNCTION public.insert_audit_log(p_action text, p_entity_type text, p_entity_id text DEFAULT NULL::text, p_metadata jsonb DEFAULT '{}'::jsonb, p_ip_address text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_actor_id UUID := NULLIF(current_setting('request.jwt.claim.sub', TRUE), '')::UUID;
    v_workspace_id UUID := NULLIF(current_setting('request.jwt.claim.workspace_id', TRUE), '')::UUID;
    v_new_id UUID;
BEGIN
    PERFORM public.validate_audit_log_fields(p_action, p_entity_type, p_entity_id, p_ip_address);

    INSERT INTO public.audit_log_v2 (
        user_id, action, entity_type, entity_id, resource_type,
        metadata, ip_address, workspace_id
    ) VALUES (
        COALESCE(v_actor_id, auth.uid()),
        p_action,
        p_entity_type,
        p_entity_id,
        p_entity_type,
        p_metadata,
        p_ip_address,
        v_workspace_id
    ) RETURNING id INTO v_new_id;

    RETURN v_new_id;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'insert_audit_log falhou (action=%): % (%)', p_action, SQLERRM, SQLSTATE;
    RETURN NULL;
END;
$function$
