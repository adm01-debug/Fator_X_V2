CREATE OR REPLACE FUNCTION public.recalc_skill_rating()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_skill_id UUID := COALESCE(NEW.skill_id, OLD.skill_id);
  v_avg NUMERIC(3,2);
  v_count INTEGER;
BEGIN
  SELECT COALESCE(AVG(rating)::numeric(3,2), 0), COUNT(*)
    INTO v_avg, v_count
    FROM public.skill_reviews WHERE skill_id = v_skill_id;
  UPDATE public.skill_marketplace_meta
    SET avg_rating = v_avg, review_count = v_count, updated_at = now()
    WHERE skill_id = v_skill_id;
  RETURN COALESCE(NEW, OLD);
END $function$
