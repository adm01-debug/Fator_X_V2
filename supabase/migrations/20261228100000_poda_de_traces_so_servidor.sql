-- L10-042: `prune_traces_retention` e SECURITY DEFINER, faz DROP TABLE de
-- particao e nao confere quem chama; qualquer logado podia executa-la por RPC.
-- A tela de rotinas usa `run_prune_traces_retention_monitored`, que continua
-- chamando esta por dentro (mesmo dono).

-- Volta: docs/db/voltas/20261228100000_poda_de_traces_so_servidor.sql
REVOKE EXECUTE ON FUNCTION public.prune_traces_retention(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_traces_retention(integer) TO service_role;
