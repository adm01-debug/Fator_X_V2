CREATE OR REPLACE FUNCTION public.get_creator_earnings(p_creator_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'total_sales', COALESCE(COUNT(*), 0),
    'total_revenue_cents', COALESCE(SUM(amount_cents), 0),
    'total_payout_cents', COALESCE(SUM(creator_payout_cents), 0),
    'total_fees_cents', COALESCE(SUM(platform_fee_cents), 0)
  )
  FROM public.skill_purchases
  WHERE creator_id = COALESCE(p_creator_id, auth.uid())
    AND status = 'completed';
$function$
