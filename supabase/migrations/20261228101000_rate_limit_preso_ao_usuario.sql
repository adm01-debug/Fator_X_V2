-- L10-060: `check_rate_limit_shared` aceitava o identificador do chamador, e um
-- usuario logado esgotava a cota de outro. Com sessao de usuario o
-- identificador passa a ser o proprio `user:<uid>` (o mesmo que as edges ja
-- enviam); service_role nao tem `sub` e segue escolhendo o identificador.

-- Volta: docs/db/voltas/20261228101000_rate_limit_preso_ao_usuario.sql
CREATE OR REPLACE FUNCTION public.check_rate_limit_shared(p_identifier text, p_bucket text, p_window_ms integer, p_max integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_count INTEGER;
  v_identifier text := COALESCE('user:' || auth.uid()::text, p_identifier);
BEGIN
  IF (random() * 50) < 1 THEN
    DELETE FROM public.rate_limit_hits
     WHERE created_at < now() - interval '10 minutes';
  END IF;

  WITH inserted AS (
    INSERT INTO public.rate_limit_hits (identifier, bucket)
    SELECT v_identifier, p_bucket
    WHERE (
      SELECT count(*) FROM public.rate_limit_hits
       WHERE identifier = v_identifier
         AND bucket = p_bucket
         AND created_at > now() - make_interval(secs => p_window_ms / 1000.0)
    ) < p_max
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM inserted;

  RETURN jsonb_build_object('allowed', v_count = 1);
END $function$;
