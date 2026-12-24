CREATE OR REPLACE FUNCTION public.snapshot_note_version()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_next INTEGER;
BEGIN
  IF (NEW.title IS DISTINCT FROM OLD.title) OR (NEW.body_md IS DISTINCT FROM OLD.body_md) THEN
    SELECT COALESCE(MAX(version_number), 0) + 1 INTO v_next
      FROM public.notebook_note_versions WHERE note_id = OLD.id;

    INSERT INTO public.notebook_note_versions
      (note_id, workspace_id, title, body_md, tags, version_number, created_by)
    VALUES (OLD.id, OLD.workspace_id, OLD.title, OLD.body_md, OLD.tags, v_next, auth.uid());

    DELETE FROM public.notebook_note_versions
     WHERE note_id = OLD.id
       AND id IN (
         SELECT id FROM public.notebook_note_versions
          WHERE note_id = OLD.id
          ORDER BY version_number DESC OFFSET 50
       );
  END IF;
  RETURN NEW;
END;
$function$
