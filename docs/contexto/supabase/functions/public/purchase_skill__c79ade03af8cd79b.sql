CREATE OR REPLACE FUNCTION public.purchase_skill(p_skill_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_meta public.skill_marketplace_meta%ROWTYPE;
  v_buyer UUID := auth.uid();
  v_payout INTEGER;
  v_fee INTEGER;
  v_purchase_id UUID;
BEGIN
  IF v_buyer IS NULL THEN RAISE EXCEPTION 'auth required'; END IF;
  SELECT * INTO v_meta FROM public.skill_marketplace_meta WHERE skill_id = p_skill_id;
  IF NOT FOUND THEN
    -- Sem metadata = grátis, registra install só
    INSERT INTO public.skill_purchases (skill_id, buyer_id, creator_id, amount_cents, status, payment_provider)
      VALUES (p_skill_id, v_buyer, v_buyer, 0, 'completed', 'free')
      RETURNING id INTO v_purchase_id;
    RETURN jsonb_build_object('purchase_id', v_purchase_id, 'amount_cents', 0, 'status', 'completed');
  END IF;
  v_payout := (v_meta.price_cents * v_meta.creator_payout_pct) / 100;
  v_fee := v_meta.price_cents - v_payout;
  INSERT INTO public.skill_purchases (skill_id, buyer_id, creator_id, amount_cents, creator_payout_cents, platform_fee_cents, status, payment_provider)
    VALUES (p_skill_id, v_buyer, v_meta.creator_id, v_meta.price_cents, v_payout, v_fee, 'completed', 'mock')
    RETURNING id INTO v_purchase_id;
  UPDATE public.skill_marketplace_meta SET install_count = install_count + 1 WHERE skill_id = p_skill_id;
  RETURN jsonb_build_object('purchase_id', v_purchase_id, 'amount_cents', v_meta.price_cents, 'creator_payout_cents', v_payout, 'platform_fee_cents', v_fee, 'status', 'completed');
END $function$
