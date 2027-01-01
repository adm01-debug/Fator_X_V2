CREATE OR REPLACE FUNCTION internal.audit_log_v2_encadeia()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public', 'pg_catalog'
AS $function$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('public.audit_log_v2'));
  SELECT a.row_hash INTO NEW.prev_hash
    FROM public.audit_log_v2 AS a
   WHERE a.chain_seq IS NOT NULL
   ORDER BY a.chain_seq DESC
   LIMIT 1;
  NEW.chain_seq := nextval('internal.audit_log_v2_chain_seq');
  NEW.row_hash := internal.audit_log_v2_hash(NEW);
  RETURN NEW;
END $function$
