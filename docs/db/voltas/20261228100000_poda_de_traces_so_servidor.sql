-- Volta de 20261228100000_poda_de_traces_so_servidor.sql.
-- Devolve os grants de EXECUTE de public.prune_traces_retention(integer) ao
-- estado anterior (20260711144656 / 20260711144725): PUBLIC, anon e
-- authenticated podiam executar; service_role continua podendo.

BEGIN;

REVOKE ALL ON FUNCTION public.prune_traces_retention(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_traces_retention(integer) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.prune_traces_retention(integer) TO anon;
GRANT EXECUTE ON FUNCTION public.prune_traces_retention(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.prune_traces_retention(integer) TO service_role;

COMMIT;