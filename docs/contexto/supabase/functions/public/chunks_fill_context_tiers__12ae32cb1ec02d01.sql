CREATE OR REPLACE FUNCTION public.chunks_fill_context_tiers()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
    IF NEW.l0_abstract IS NULL AND NEW.content IS NOT NULL THEN
        NEW.l0_abstract := LEFT(NEW.content, 200);
    END IF;
    IF NEW.l1_overview IS NULL AND NEW.content IS NOT NULL THEN
        NEW.l1_overview := LEFT(NEW.content, 2000);
    END IF;
    RETURN NEW;
END;
$function$
