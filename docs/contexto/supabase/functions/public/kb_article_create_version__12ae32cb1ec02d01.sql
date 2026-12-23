CREATE OR REPLACE FUNCTION public.kb_article_create_version()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF (OLD.content_json IS DISTINCT FROM NEW.content_json) OR (OLD.title IS DISTINCT FROM NEW.title) THEN
    NEW.current_version := OLD.current_version + 1;
    INSERT INTO public.kb_article_versions(article_id, version, title, content_json, content_html, author_id)
    VALUES (OLD.id, OLD.current_version, OLD.title, OLD.content_json, OLD.content_html, OLD.author_id);
  END IF;
  RETURN NEW;
END $function$
