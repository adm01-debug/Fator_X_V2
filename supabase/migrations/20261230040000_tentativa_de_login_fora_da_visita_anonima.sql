-- E099 — tentativa de login: quem grava é sempre a origem de quem chamou.
--
-- Medido em produção: das 7 funções SECURITY DEFINER abertas a `anon`, três checavam login
-- no corpo e faziam o certo (`get_edge_slo_summary`, `get_tool_failure_summary`,
-- `set_role_permission`); as duas de parâmetro de IA já foram fechadas na 20261230030000.
-- Sobraram as duas de tentativa de login — e estas duas precisam mesmo rodar antes do login,
-- porque o produto consulta "posso entrar?" e grava a falha ANTES de existir sessão
-- (`src/contexts/AuthContext.tsx`). O conserto é outro: fechar o corpo, não o GRANT.
--
-- Furo real: `record_auth_attempt` e `check_auth_security` só trocavam `p_ip_address` pela
-- origem verdadeira quando `auth.role()` era `anon`/`authenticated`. Chamada por
-- `service_role` — e a chave de serviço está em qualquer lugar — ela aceitava a origem
-- DO CORPO, o que deixa qualquer um inflar a contagem de qualquer IP e bloquear outro cliente.
--
-- Aqui as duas passam a usar sempre a origem da requisição, sem depender de quem chama, e
-- `record_auth_attempt` recusa gravar em nome de um login que já tem sessão diferente.

CREATE OR REPLACE FUNCTION internal.origem_da_requisicao()
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path TO 'pg_catalog'
AS $$
DECLARE
  v_headers jsonb;
BEGIN
  v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  -- Sem cf-connecting-ip, vale a cadeia inteira de x-forwarded-for.
  RETURN left(coalesce(
    nullif(btrim(v_headers ->> 'cf-connecting-ip'), ''),
    nullif(regexp_replace(v_headers ->> 'x-forwarded-for', '\s', '', 'g'), '')
  ), 200);
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION internal.origem_da_requisicao() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.record_auth_attempt(
  p_email text,
  p_success boolean,
  p_ip_address text DEFAULT NULL,
  p_requires_captcha boolean DEFAULT false,
  p_captcha_token text DEFAULT NULL,
  p_lockout_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
    v_new_id UUID;
    v_ip text NOT NULL := coalesce(internal.origem_da_requisicao(), 'sem-origem');
BEGIN
    IF auth.uid() IS NOT NULL AND p_success = false THEN
        RAISE EXCEPTION 'record_auth_attempt: tentativa falha de quem ja tem sessao nao e registrada'
          USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.auth_attempts (
        email, ip_address, success,
        requires_captcha, captcha_token_hash, lockout_id
    ) VALUES (
        lower(btrim(p_email)), v_ip, p_success,
        p_requires_captcha,
        -- Token de captcha nunca em claro: só o digest.
        CASE WHEN p_captcha_token IS NULL THEN NULL
             ELSE encode(digest(p_captcha_token, 'sha256'), 'hex') END,
        p_lockout_id
    ) RETURNING id INTO v_new_id;

    IF p_success = false THEN
        INSERT INTO public.ip_rate_limits (ip_address, action, attempt_count, last_attempt_at)
        VALUES (v_ip, 'login', 1, now())
        ON CONFLICT (ip_address, action) WHERE ip_address IS NOT NULL AND action IS NOT NULL
        DO UPDATE SET
            attempt_count = ip_rate_limits.attempt_count + 1,
            last_attempt_at = now();
    END IF;

    RETURN v_new_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_auth_security(
  p_email text,
  p_ip_address text DEFAULT NULL,
  p_action text DEFAULT 'login'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $$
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
  v_ip := coalesce(internal.origem_da_requisicao(), 'sem-origem');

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
$$;

-- As de telemetria e a de papel já barram sessão vazia no corpo; o EXECUTE para
-- PUBLIC/anon era só o que o Postgres dá na criação.
REVOKE ALL ON FUNCTION public.get_edge_slo_summary(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_tool_failure_summary(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_role_permission(uuid, uuid, boolean) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_edge_slo_summary(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_tool_failure_summary(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_role_permission(uuid, uuid, boolean) TO authenticated, service_role;

COMMENT ON FUNCTION public.record_auth_attempt(text, boolean, text, boolean, text, uuid) IS
  'E099: grava tentativa de login. A origem e sempre a da requisicao (nunca a do corpo) e a falha de quem ja tem sessao e recusada.';
COMMENT ON FUNCTION public.check_auth_security(text, text, text) IS
  'E099: consulta publica "posso tentar login?". Precisa de anon: o visitante chama antes de ter login. A origem e sempre a da requisicao.';