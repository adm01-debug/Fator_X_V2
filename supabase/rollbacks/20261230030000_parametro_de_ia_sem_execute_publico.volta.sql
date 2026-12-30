-- Volta de 20261230030000_parametro_de_ia_sem_execute_publico.sql.
-- Devolve exatamente o que a 20261229181100 deixou: EXECUTE para PUBLIC (e portanto para anon).
GRANT ALL ON FUNCTION public.ia_parametro_vigente(text) TO PUBLIC;
GRANT ALL ON FUNCTION public.ia_parametro_cargos() TO PUBLIC;