CREATE OR REPLACE FUNCTION public.chunks_update_bm25()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  NEW.bm25_tsvector := to_tsvector('portuguese', COALESCE(NEW.content, ''));
  RETURN NEW;
END;
$function$
