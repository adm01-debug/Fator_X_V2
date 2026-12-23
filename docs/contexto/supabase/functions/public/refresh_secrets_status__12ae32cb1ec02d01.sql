CREATE OR REPLACE FUNCTION public.refresh_secrets_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_overdue INTEGER;
  v_pending INTEGER;
BEGIN
  UPDATE public.managed_secrets
    SET status = 'overdue', updated_at = now()
    WHERE status != 'retired'
      AND status != 'overdue'
      AND next_rotation_due < now();
  GET DIAGNOSTICS v_overdue = ROW_COUNT;

  UPDATE public.managed_secrets
    SET status = 'pending_rotation', updated_at = now()
    WHERE status = 'active'
      AND next_rotation_due BETWEEN now() AND now() + interval '7 days';
  GET DIAGNOSTICS v_pending = ROW_COUNT;

  RETURN jsonb_build_object('marked_overdue', v_overdue, 'marked_pending', v_pending, 'checked_at', now());
END;
$function$
