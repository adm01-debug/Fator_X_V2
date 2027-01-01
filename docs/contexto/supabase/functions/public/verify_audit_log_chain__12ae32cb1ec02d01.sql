CREATE OR REPLACE FUNCTION public.verify_audit_log_chain()
 RETURNS TABLE(id uuid, chain_seq bigint, problema text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'internal', 'pg_catalog'
AS $function$
  WITH cadeia AS (
    SELECT a.id, a.chain_seq, a.prev_hash, a.row_hash,
           internal.audit_log_v2_hash(a) AS esperado,
           lag(a.row_hash) OVER (ORDER BY a.chain_seq) AS anterior
      FROM public.audit_log_v2 AS a
     WHERE a.chain_seq IS NOT NULL
  )
  SELECT c.id, c.chain_seq,
         CASE WHEN c.row_hash IS DISTINCT FROM c.esperado THEN 'linha alterada'
              ELSE 'elo quebrado: linha anterior removida ou alterada' END
    FROM cadeia AS c
   WHERE c.row_hash IS DISTINCT FROM c.esperado
      OR (c.anterior IS NOT NULL AND c.prev_hash IS DISTINCT FROM c.anterior)
   ORDER BY c.chain_seq
$function$
