CREATE OR REPLACE FUNCTION public.trg_auto_partition()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    PERFORM public.create_partition_if_not_exists(TG_TABLE_NAME::text, NEW.created_at);
    RETURN NEW;
END;
$function$
