CREATE OR REPLACE FUNCTION public.verify_api_key(p_raw_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE v_key RECORD; v_sha256_hash TEXT;
BEGIN
    -- Chaves bcrypt tem prefixo $2a$/$2b$; so elas passam pelo bcrypt.
    FOR v_key IN
        SELECT id, workspace_id, agent_id, key_hash FROM public.api_keys
        WHERE is_active = true AND key_hash LIKE '$2%'
    LOOP
        IF public.verify_api_key_bcrypt(p_raw_key, v_key.key_hash) THEN
            UPDATE public.api_keys SET last_used_at = now() WHERE id = v_key.id;
            RETURN jsonb_build_object('valid', true, 'workspace_id', v_key.workspace_id,
                                      'agent_id', v_key.agent_id, 'key_id', v_key.id);
        END IF;
    END LOOP;

    -- Fallback SHA-256 legado (chaves com 64 hex, sem prefixo bcrypt).
    v_sha256_hash := encode(sha256(p_raw_key::bytea), 'hex');
    FOR v_key IN
        SELECT id, workspace_id, agent_id, key_hash FROM public.api_keys
        WHERE is_active = true AND key_hash NOT LIKE '$2%'
    LOOP
        IF v_key.key_hash = v_sha256_hash THEN
            UPDATE public.api_keys SET last_used_at = now() WHERE id = v_key.id;
            RETURN jsonb_build_object('valid', true, 'workspace_id', v_key.workspace_id,
                                      'agent_id', v_key.agent_id, 'key_id', v_key.id, 'legacy', true);
        END IF;
    END LOOP;
    RETURN jsonb_build_object('valid', false);
END; $function$
