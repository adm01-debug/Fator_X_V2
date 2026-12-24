CREATE OR REPLACE FUNCTION public.webhook_rotate_secret(p_webhook_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_workspace UUID;
  v_secret TEXT;
BEGIN
  SELECT workspace_id INTO v_workspace FROM public.webhook_endpoints WHERE id = p_webhook_id;

  IF v_workspace IS NULL THEN
    RAISE EXCEPTION 'webhook % nao encontrado', p_webhook_id USING ERRCODE = 'P0002';
  END IF;

  IF NOT (
    public.is_workspace_admin(auth.uid(), v_workspace)
    OR EXISTS (SELECT 1 FROM public.webhook_endpoints WHERE id = p_webhook_id AND user_id = auth.uid())
  ) THEN
    RAISE EXCEPTION 'sem permissao para rotacionar o segredo deste webhook' USING ERRCODE = '42501';
  END IF;

  v_secret := encode(gen_random_bytes(32), 'hex');

  UPDATE public.webhook_endpoints
     SET secret = v_secret, updated_at = now()
   WHERE id = p_webhook_id;

  RETURN v_secret;
END;
$function$
