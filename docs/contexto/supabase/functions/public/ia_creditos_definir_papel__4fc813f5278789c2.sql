CREATE OR REPLACE FUNCTION public.ia_creditos_definir_papel(p_email text, p_papel text, p_conceder boolean, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid;
  v_id   uuid;
BEGIN
  IF NOT public.ia_credito_admin_da_plataforma() THEN
    RAISE EXCEPTION 'ia_creditos_definir_papel: exige administrador da plataforma' USING ERRCODE = '42501';
  END IF;
  IF p_papel IS NULL OR p_papel NOT IN ('gestor_ti', 'gestor_venda') THEN
    RAISE EXCEPTION 'ia_creditos_definir_papel: papel inválido';
  END IF;
  IF p_conceder IS NULL OR COALESCE(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'ia_creditos_definir_papel: informe conceder ou revogar, e o motivo';
  END IF;

  SELECT id INTO v_user FROM auth.users
   WHERE lower(email) = lower(btrim(p_email)) AND email_confirmed_at IS NOT NULL LIMIT 1;
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_definir_papel: esse e-mail não tem login confirmado no Fator X';
  END IF;

  IF p_conceder THEN
    INSERT INTO public.ia_credito_papel (user_id, papel, motivo, concedido_por)
    VALUES (v_user, p_papel, btrim(p_motivo), auth.uid())
    ON CONFLICT (user_id, papel) WHERE revogado_em IS NULL DO NOTHING
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.ia_credito_papel
       SET revogado_por = auth.uid(), revogado_em = now(), revogado_motivo = btrim(p_motivo)
     WHERE user_id = v_user AND papel = p_papel AND revogado_em IS NULL
    RETURNING id INTO v_id;
  END IF;
  RETURN jsonb_build_object('papel_id', v_id, 'mudou', v_id IS NOT NULL);
END;
$function$
