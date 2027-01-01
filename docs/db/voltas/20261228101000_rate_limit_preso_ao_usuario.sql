-- VOLTA de 20261228101000_rate_limit_preso_ao_usuario.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.

-- public.check_rate_limit_shared: definicao anterior, de 20261204143000_rate_limit_compartilhado.sql
CREATE OR REPLACE FUNCTION public.check_rate_limit_shared(
  p_identifier TEXT,
  p_bucket TEXT,
  p_window_ms INTEGER,
  p_max INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_count INTEGER;
BEGIN
  IF (random() * 50) < 1 THEN
    DELETE FROM public.rate_limit_hits
     WHERE created_at < now() - interval '10 minutes';
  END IF;

  WITH inserted AS (
    INSERT INTO public.rate_limit_hits (identifier, bucket)
    SELECT p_identifier, p_bucket
    WHERE (
      SELECT count(*) FROM public.rate_limit_hits
       WHERE identifier = p_identifier
         AND bucket = p_bucket
         AND created_at > now() - make_interval(secs => p_window_ms / 1000.0)
    ) < p_max
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM inserted;

  RETURN jsonb_build_object('allowed', v_count = 1);
END $function$;
