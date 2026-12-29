CREATE OR REPLACE FUNCTION public.create_api_key_bcrypt(p_workspace_id uuid, p_name text, p_scopes text[] DEFAULT ARRAY['read'::text, 'execute'::text], p_agent_id uuid DEFAULT NULL::uuid, p_created_by uuid DEFAULT NULL::uuid)
 RETURNS TABLE(key_id uuid, raw_key text, key_hash text, key_prefix text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_raw_key TEXT := 'nxs_' || encode(gen_random_bytes(32), 'hex');
    v_hash TEXT; v_prefix TEXT; v_key_id UUID;
BEGIN
    v_prefix := substr(replace(v_raw_key, '-', ''), 1, 8);
    v_hash := public.hash_api_key_bcrypt(v_raw_key);
    INSERT INTO public.api_keys (workspace_id, name, key_hash, key_prefix, scopes, agent_id, is_active, created_by)
    VALUES (p_workspace_id, p_name, v_hash, v_prefix, p_scopes, p_agent_id, true, p_created_by)
    RETURNING id INTO v_key_id;
    RETURN QUERY SELECT v_key_id, v_raw_key, v_hash, v_prefix;
END; $function$
