CREATE OR REPLACE FUNCTION public.record_auth_attempt(p_email text, p_success boolean, p_ip_address text DEFAULT NULL::text, p_requires_captcha boolean DEFAULT false, p_captcha_token text DEFAULT NULL::text, p_lockout_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_new_id UUID;
BEGIN
    INSERT INTO public.auth_attempts (
        email, ip_address, success,
        requires_captcha, captcha_token_hash, lockout_id
    ) VALUES (
        p_email, p_ip_address, p_success,
        p_requires_captcha,
        -- Token de captcha nunca em claro: só o digest.
        CASE WHEN p_captcha_token IS NULL THEN NULL
             ELSE encode(digest(p_captcha_token, 'sha256'), 'hex') END,
        p_lockout_id
    ) RETURNING id INTO v_new_id;

    IF p_success = false AND p_ip_address IS NOT NULL THEN
        INSERT INTO public.ip_rate_limits (ip_address, action, attempt_count, last_attempt_at)
        VALUES (p_ip_address, 'login', 1, now())
        ON CONFLICT (ip_address, action)
        DO UPDATE SET
            attempt_count = ip_rate_limits.attempt_count + 1,
            last_attempt_at = now();
    END IF;

    RETURN v_new_id;
END;
$function$
