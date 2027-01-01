-- Volta de 20261228100000_poda_de_traces_so_servidor.sql.
-- Devolve os grants de EXECUTE de public.prune_traces_retention(integer) ao
-- estado da producao: so service_role executa (o dono confirmou que a funcao
-- apaga particoes e nao deve voltar para anon/authenticated).

BEGIN;

REVOKE ALL ON FUNCTION public.prune_traces_retention(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_traces_retention(integer) TO service_role;

COMMIT;