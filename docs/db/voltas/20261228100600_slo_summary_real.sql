-- VOLTA de 20261228100600_slo_summary_real.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.

-- public.get_slo_summary: definicao anterior, de 20260423115924_e275fccc-e6d1-4eda-880a-630f67958f81.sql
CREATE OR REPLACE FUNCTION public.get_slo_summary(p_window_hours integer DEFAULT 24)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'window_hours', p_window_hours,
    'generated_at', NOW(),
    'note', 'SLO tracking stub'
  ) INTO result;
  RETURN result;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_slo_summary(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_slo_summary(integer) TO authenticated, service_role;
