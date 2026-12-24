CREATE OR REPLACE FUNCTION public.increment_version_column()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_type text;
BEGIN
  SELECT data_type INTO v_type
  FROM information_schema.columns
  WHERE table_schema = TG_TABLE_SCHEMA
    AND table_name = TG_TABLE_NAME
    AND column_name = 'version';

  -- Só incrementa quando a coluna é numérica; caso contrário mantém o valor.
  IF v_type IN ('integer', 'bigint', 'smallint', 'numeric') THEN
    NEW.version := (OLD.version::bigint + 1)::text::int;
  END IF;

  RETURN NEW;
END;
$function$
