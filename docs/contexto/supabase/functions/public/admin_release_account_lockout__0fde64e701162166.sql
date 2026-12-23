CREATE OR REPLACE FUNCTION public.admin_release_account_lockout(p_lockout uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_email text;
  v_failures integer;
BEGIN
  SELECT email, failure_count INTO v_email, v_failures
  FROM public.account_lockouts WHERE id = p_lockout;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bloqueio nao encontrado' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.account_lockouts
     SET unlocked_at = now(), released_at = now(), unlocked_by = auth.uid()
   WHERE id = p_lockout AND unlocked_at IS NULL;

  -- Zera o contador: sem isso o proximo login reabre o bloqueio na hora.
  DELETE FROM public.auth_attempts
   WHERE email = v_email
     AND success = false
     AND created_at > (now() - interval '15 minutes');

  INSERT INTO public.security_events (event_type, severity, user_id, details)
  VALUES ('account_lockout_released', 'warning', auth.uid(),
          jsonb_build_object('lockout_id', p_lockout, 'email', v_email,
                             'previous_failure_count', v_failures));

  RETURN jsonb_build_object('released', true, 'email', v_email);
END;
$function$
