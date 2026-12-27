CREATE OR REPLACE FUNCTION public.check_auth_security(p_email text, p_ip_address text DEFAULT NULL::text, p_action text DEFAULT 'login'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_email text;
  v_action text;
  v_ip text;
  v_config jsonb;
  v_lockout record;
  v_liberado_em timestamptz;
  v_fail_count_15m integer;
  v_fail_count_ip integer;
  v_new_lockout_id uuid;
BEGIN
  v_email := lower(btrim(p_email));
  v_action := lower(btrim(p_action));
  v_ip := CASE WHEN coalesce(auth.role(), '') IN ('anon', 'authenticated')
               THEN internal.origem_da_requisicao() ELSE p_ip_address END;

  IF v_email IS NULL OR v_email = '' THEN
    RAISE EXCEPTION 'email is required' USING ERRCODE = '22023';
  END IF;
  IF v_action IS DISTINCT FROM 'login' THEN
    RAISE EXCEPTION 'unsupported authentication action' USING ERRCODE = '22023';
  END IF;

  SELECT config_value INTO v_config
  FROM public.security_config
  WHERE config_key = 'auth_hardening'
  LIMIT 1;

  IF v_config IS NULL THEN
    v_config := '{"max_failures":5,"lockout_minutes":15,"captcha_threshold":3,"ip_max_15m":10}'::jsonb;
  END IF;

  -- Bloqueio sem origem é o que um administrador aplica à conta inteira.
  SELECT * INTO v_lockout
  FROM public.account_lockouts
  WHERE lower(email) = v_email
    AND (ip_address IS NULL OR ip_address = v_ip)
    AND (expires_at IS NULL OR expires_at > now())
    AND released_at IS NULL
  ORDER BY created_at DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'locked_out',
      'expires_at', v_lockout.expires_at,
      'lockout_id', v_lockout.id
    );
  END IF;

  IF v_ip IS NOT NULL THEN
    SELECT attempt_count INTO v_fail_count_ip
    FROM public.ip_rate_limits
    WHERE ip_address = v_ip
      AND action = v_action
      AND last_attempt_at > now() - interval '15 minutes';

    IF COALESCE(v_fail_count_ip, 0) >= (v_config->>'ip_max_15m')::integer THEN
      UPDATE public.ip_rate_limits
      SET is_blocked = true, blocked_until = now() + interval '15 minutes'
      WHERE ip_address = v_ip AND action = v_action;

      RETURN jsonb_build_object(
        'allowed', false,
        'reason', 'ip_rate_limited',
        'ip_blocked_until', now() + interval '15 minutes'
      );
    END IF;
  END IF;

  -- Depois que um administrador libera, a contagem recomeça sem apagar o histórico de tentativas.
  SELECT max(l.released_at) INTO v_liberado_em
  FROM public.account_lockouts AS l
  WHERE lower(l.email) = v_email;

  SELECT count(*) INTO v_fail_count_15m
  FROM public.auth_attempts
  WHERE lower(email) = v_email
    AND ip_address = v_ip
    AND success = false
    AND created_at > greatest(now() - interval '15 minutes', v_liberado_em);

  IF v_fail_count_15m >= (v_config->>'max_failures')::integer THEN
    INSERT INTO public.account_lockouts (
      email, ip_address, lockout_type, reason, failure_count, expires_at
    ) VALUES (
      v_email, v_ip, 'temporary',
      'Excesso de tentativas de login', v_fail_count_15m,
      now() + ((v_config->>'lockout_minutes')::integer || ' minutes')::interval
    ) RETURNING id INTO v_new_lockout_id;

    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'locked_out',
      'expires_at', now() + ((v_config->>'lockout_minutes')::integer || ' minutes')::interval,
      'failure_count', v_fail_count_15m,
      'lockout_id', v_new_lockout_id
    );
  END IF;

  IF v_fail_count_15m >= (v_config->>'captcha_threshold')::integer THEN
    RETURN jsonb_build_object(
      'allowed', true,
      'requires_captcha', true,
      'failure_count_15m', v_fail_count_15m,
      'message', 'Too many failed attempts. CAPTCHA required.'
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'requires_captcha', false,
    'failure_count_15m', v_fail_count_15m
  );
END;
$function$
