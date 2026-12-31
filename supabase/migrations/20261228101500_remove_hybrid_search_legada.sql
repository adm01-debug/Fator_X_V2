-- L05-017/L05-022: 20261126230000 recriou a sobrecarga de 6 argumentos que
-- 20260513000001 tinha removido. Sem chamador no front, nas edges ou em funcao
-- do banco (conferido em 27/12/2026).

DROP FUNCTION IF EXISTS public.hybrid_search(
  text, extensions.vector, integer, double precision, double precision, uuid
);
