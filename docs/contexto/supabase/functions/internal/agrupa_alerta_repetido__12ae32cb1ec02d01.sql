CREATE OR REPLACE FUNCTION internal.agrupa_alerta_repetido()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public', 'pg_catalog'
AS $function$
DECLARE
  v_id uuid;
BEGIN
  IF COALESCE(auth.role(), '') IN ('anon', 'authenticated')
     OR COALESCE(NEW.is_resolved, false)
     OR NEW.category IS NULL
     OR NEW.category NOT IN ('database_health', 'db_bloat', 'performance.smoke_test') THEN
    RETURN NEW;
  END IF;

  SELECT a.id INTO v_id
    FROM public.security_alerts AS a
   WHERE a.category = NEW.category
     AND a.is_resolved = false
     AND a.workspace_id IS NOT DISTINCT FROM NEW.workspace_id
     AND a.user_id IS NOT DISTINCT FROM NEW.user_id
     AND internal.chave_de_alerta(a.severity, a.message, a.metadata)
         = internal.chave_de_alerta(NEW.severity, NEW.message, NEW.metadata)
   ORDER BY a.created_at DESC
   LIMIT 1;

  IF v_id IS NULL THEN
    NEW.metadata := COALESCE(NEW.metadata, '{}'::jsonb)
      || jsonb_build_object('occurrences', 1, 'last_seen_at', now());
    RETURN NEW;
  END IF;

  UPDATE public.security_alerts AS a
     SET message = NEW.message,
         metadata = COALESCE(a.metadata, '{}'::jsonb) || COALESCE(NEW.metadata, '{}'::jsonb)
           || jsonb_build_object(
                -- metadata tambem e gravada por cliente: valor invalido nao derruba o INSERT.
                'occurrences', CASE WHEN pg_input_is_valid(a.metadata->>'occurrences', 'integer')
                                    THEN (a.metadata->>'occurrences')::int ELSE 1 END + 1,
                'last_seen_at', now()),
         updated_at = now()
   WHERE a.id = v_id;
  RETURN NULL;
END $function$
