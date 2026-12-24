CREATE OR REPLACE FUNCTION public.get_mfa_enforcement_status()
 RETURNS TABLE(is_admin boolean, has_2fa boolean, deadline date, days_left integer, blocked boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  -- Data limite para os administradores ativarem o segundo fator.
  v_deadline CONSTANT date := DATE '2027-01-31';
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_has_2fa boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = v_uid AND ur.role_key = 'workspace_admin'
  ) INTO v_is_admin;

  SELECT EXISTS (
    SELECT 1 FROM public.user_2fa u
    WHERE u.user_id = v_uid AND u.enabled AND u.last_verified_at IS NOT NULL
  ) INTO v_has_2fa;

  RETURN QUERY SELECT
    v_is_admin,
    v_has_2fa,
    v_deadline,
    GREATEST(0, v_deadline - CURRENT_DATE),
    -- Etapa 1: nunca bloqueia. Só sinaliza quem está em falta.
    false;
END;
$function$
