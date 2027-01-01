-- L10-053: a trilha nao tinha como mostrar que uma linha foi alterada ou
-- removida. Cada linha nova guarda o hash da anterior e o proprio. As linhas
-- antigas ficam sem hash (nao sao reescritas). A insercao passa a ser
-- serializada por advisory lock, o que o volume atual comporta.
--
-- Conferir: SELECT * FROM public.verify_audit_log_chain();  (service_role)
-- Desfazer: DROP TRIGGER trg_audit_log_v2_cadeia ON public.audit_log_v2;

-- Volta: docs/db/voltas/20261228401400_audit_log_v2_cadeia_de_hash.sql
ALTER TABLE public.audit_log_v2
  ADD COLUMN IF NOT EXISTS chain_seq bigint,
  ADD COLUMN IF NOT EXISTS prev_hash text,
  ADD COLUMN IF NOT EXISTS row_hash text;

CREATE SEQUENCE IF NOT EXISTS internal.audit_log_v2_chain_seq;

CREATE INDEX IF NOT EXISTS idx_audit_log_v2_chain
  ON public.audit_log_v2 (chain_seq) WHERE chain_seq IS NOT NULL;

CREATE OR REPLACE FUNCTION internal.audit_log_v2_hash(r public.audit_log_v2)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog'
AS $function$
  SELECT encode(sha256(convert_to(jsonb_build_array(
    r.prev_hash, r.chain_seq, r.id, r.user_id, r.workspace_id, r.action, r.resource_type,
    r.resource_id, r.resource_name, r.reason, r.status, r.metadata, r.ip_address,
    r.user_agent, extract(epoch FROM r.created_at), r.entity_id, r.entity_type)::text, 'UTF8')), 'hex')
$function$;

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
END $function$;

DROP TRIGGER IF EXISTS trg_audit_log_v2_cadeia ON public.audit_log_v2;
CREATE TRIGGER trg_audit_log_v2_cadeia
  BEFORE INSERT ON public.audit_log_v2
  FOR EACH ROW EXECUTE FUNCTION internal.audit_log_v2_encadeia();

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
$function$;

REVOKE ALL ON FUNCTION public.verify_audit_log_chain() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_audit_log_chain() TO service_role;
