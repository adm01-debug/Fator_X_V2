CREATE OR REPLACE FUNCTION public.get_risk_summary(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_total INTEGER; v_critical INTEGER; v_high INTEGER; v_medium INTEGER; v_low INTEGER;
  v_overdue INTEGER; v_untreated INTEGER; v_closed INTEGER;
  v_by_category JSONB; v_by_treatment JSONB; v_heatmap JSONB;
BEGIN
  IF NOT (p_workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE status != 'closed'),
    COUNT(*) FILTER (WHERE status != 'closed' AND COALESCE(residual_score, inherent_score) >= 15),
    COUNT(*) FILTER (WHERE status != 'closed' AND COALESCE(residual_score, inherent_score) BETWEEN 9 AND 14),
    COUNT(*) FILTER (WHERE status != 'closed' AND COALESCE(residual_score, inherent_score) BETWEEN 4 AND 8),
    COUNT(*) FILTER (WHERE status != 'closed' AND COALESCE(residual_score, inherent_score) <= 3),
    COUNT(*) FILTER (WHERE status != 'closed' AND next_review_due < now()),
    COUNT(*) FILTER (WHERE status IN ('identified','assessed') AND residual_score IS NULL),
    COUNT(*) FILTER (WHERE status = 'closed')
  INTO v_total, v_critical, v_high, v_medium, v_low, v_overdue, v_untreated, v_closed
  FROM public.risk_register WHERE workspace_id = p_workspace_id;

  SELECT COALESCE(jsonb_object_agg(category, cnt), '{}'::jsonb) INTO v_by_category FROM (
    SELECT category, COUNT(*) AS cnt FROM public.risk_register
    WHERE workspace_id = p_workspace_id AND status != 'closed' GROUP BY category
  ) x;

  SELECT COALESCE(jsonb_object_agg(treatment, cnt), '{}'::jsonb) INTO v_by_treatment FROM (
    SELECT treatment, COUNT(*) AS cnt FROM public.risk_register
    WHERE workspace_id = p_workspace_id AND status != 'closed' GROUP BY treatment
  ) x;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('likelihood', likelihood, 'impact', impact, 'count', cnt)), '[]'::jsonb)
  INTO v_heatmap FROM (
    SELECT likelihood, impact, COUNT(*) AS cnt FROM public.risk_register
    WHERE workspace_id = p_workspace_id AND status != 'closed' GROUP BY likelihood, impact
  ) x;

  RETURN jsonb_build_object(
    'total', v_total, 'critical', v_critical, 'high', v_high, 'medium', v_medium, 'low', v_low,
    'overdue_reviews', v_overdue, 'untreated', v_untreated, 'closed', v_closed,
    'by_category', v_by_category, 'by_treatment', v_by_treatment, 'heatmap', v_heatmap
  );
END $function$
