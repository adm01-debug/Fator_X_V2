-- VOLTA de 20261228100600_slo_summary_real.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.

-- public.get_slo_summary: definicao de producao (pg_get_functiondef de 01/01/2027)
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

REVOKE ALL ON FUNCTION public.get_slo_summary(integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_slo_summary(integer) TO PUBLIC, authenticated, service_role;
