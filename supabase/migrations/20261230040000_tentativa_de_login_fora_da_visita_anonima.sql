-- E099 — tentativa de login: a origem gravada e a origem contada vêm de quem chamou.
--
-- Medido em produção (30/12/2026, só leitura): `anon` tem EXECUTE nas cinco funções
-- SECURITY DEFINER de login e de relatório. As duas de parâmetro de IA já foram fechadas
-- na 20261230030000. Sobraram estas, e as duas de tentativa de login precisam mesmo rodar
-- antes do login: o produto consulta "posso entrar?" e grava a falha ANTES de existir
-- sessão (`src/contexts/AuthContext.tsx`). O conserto é outro: fechar o corpo, não o GRANT.
--
-- Furo real: com `service_role` (a chave de serviço está em qualquer lugar) a origem vinha
-- do CORPO. Qualquer um inflava a contagem de qualquer IP e bloqueava outro cliente, e a
-- falha gravada não dizia de onde veio. E `record_auth_attempt` não olhava se quem chama já
-- tinha sessão: dava para gravar tentativa falha em nome de outra pessoa.
--
-- O que muda:
--   1. a origem gravada é SEMPRE a da requisição — o corpo nunca decide de onde veio;
--   2. a contagem de falhas por origem continua sendo só do navegador (`v_do_navegador`).
--      Isso é de propósito e fica: o escritório inteiro sai por um IP só, e dez senhas
--      erradas de qualquer pessoa bloqueariam a empresa toda. O bloqueio por e-mail
--      (`account_lockouts`) é o que protege a conta;
--   3. falha de quem já tem sessão é recusada em `record_auth_attempt`.

-- Volta: docs/db/voltas/20261230040000_tentativa_de_login_fora_da_visita_anonima.sql

BEGIN;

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
    v_do_navegador boolean := coalesce(auth.role(), '') IN ('anon', 'authenticated');
    -- Navegador: o cabeçalho da requisição. Servidor: a origem que o corpo mandou.
    v_ip text := coalesce(
      NULLIF(internal.origem_da_requisicao(), ''),
      CASE WHEN v_do_navegador THEN NULL ELSE p_ip_address END
    );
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
             ELSE encode(extensions.digest(p_captcha_token, 'sha256'), 'hex') END,
        p_lockout_id
    ) RETURNING id INTO v_new_id;

    -- O limite só por origem vale para quem a informa pelo servidor (escritório por 1 IP).
    IF p_success = false AND NOT v_do_navegador AND v_ip IS NOT NULL THEN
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
  v_do_navegador boolean := coalesce(auth.role(), '') IN ('anon', 'authenticated');
  -- Navegador: só o cabeçalho da requisição. Servidor: o cabeçalho ou a origem que ele avisou.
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
  v_ip := coalesce(
    NULLIF(internal.origem_da_requisicao(), ''),
    CASE WHEN v_do_navegador THEN NULL ELSE NULLIF(btrim(p_ip_address), '') END
  );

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

  -- Limite por origem só para quem avisa pelo servidor; origem ausente nunca vira balde.
  -- O navegador fica de fora de propósito: o escritório inteiro sai por um IP só, e dez
  -- senhas erradas de qualquer pessoa bloqueariam a empresa toda.
  IF NOT v_do_navegador AND v_ip IS NOT NULL THEN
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
    AND (ip_address = v_ip OR v_ip IS NULL)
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

-- As de relatório barram sessão vazia no corpo; o EXECUTE para PUBLIC/anon era só o padrão
-- do Postgres na criação. Conferido com has_function_privilege em produção, não pela ACL.
REVOKE ALL ON FUNCTION public.get_edge_slo_summary(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_tool_failure_summary(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_role_permission(uuid, uuid, boolean) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_edge_slo_summary(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_tool_failure_summary(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_role_permission(uuid, uuid, boolean) TO authenticated, service_role;

COMMENT ON FUNCTION public.record_auth_attempt(text, boolean, text, boolean, text, uuid) IS
  'E099: grava tentativa de login com a origem da requisicao (nunca so a do corpo) e recusa falha de quem ja tem sessao.';
COMMENT ON FUNCTION public.check_auth_security(text, text, text) IS
  'E099: consulta publica "posso tentar login?". Precisa de anon: o visitante chama antes de ter login. Limite por origem so para quem avisa pelo servidor.';

COMMIT;
