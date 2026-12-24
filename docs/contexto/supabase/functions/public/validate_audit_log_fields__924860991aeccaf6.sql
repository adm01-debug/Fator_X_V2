CREATE OR REPLACE FUNCTION public.validate_audit_log_fields(p_action text, p_entity_type text, p_entity_id text DEFAULT NULL::text, p_ip_address text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
BEGIN
    -- Verifica NULL bytes (indicação de Log Injection)
    IF p_action LIKE '%' || chr(0) || '%' THEN
        RAISE EXCEPTION 'Invalid action: NULL byte detected';
    END IF;
    IF p_entity_type LIKE '%' || chr(0) || '%' THEN
        RAISE EXCEPTION 'Invalid entity_type: NULL byte detected';
    END IF;
    IF p_entity_id LIKE '%' || chr(0) || '%' THEN
        RAISE EXCEPTION 'Invalid entity_id: NULL byte detected';
    END IF;
    IF p_ip_address LIKE '%' || chr(0) || '%' THEN
        RAISE EXCEPTION 'Invalid ip_address: NULL byte detected';
    END IF;
END;
$function$
