CREATE OR REPLACE FUNCTION public.update_engagement_finding_count()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.pentest_engagements SET total_findings = total_findings + 1, updated_at = now() WHERE id = NEW.engagement_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.pentest_engagements SET total_findings = GREATEST(0, total_findings - 1), updated_at = now() WHERE id = OLD.engagement_id;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$
