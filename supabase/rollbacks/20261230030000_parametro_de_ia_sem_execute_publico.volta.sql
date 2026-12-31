-- Volta de 20261230030000_parametro_de_ia_sem_execute_publico.sql.
-- Devolve só o que a 20261229181100 deixou para além de PUBLIC: o EXECUTE de authenticated
-- (que continua) e o de service_role. PUBLIC NÃO volta: o original tinha EXECUTE para PUBLIC,
-- que é justamente o buraco que esta migration fecha — devolver isso abriria de novo para
-- visitante sem login.
GRANT EXECUTE ON FUNCTION public.ia_parametro_vigente(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ia_parametro_cargos() TO authenticated, service_role;