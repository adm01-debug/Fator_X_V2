CREATE OR REPLACE FUNCTION public.assign_variant(p_experiment_id uuid, p_session_key text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_split INTEGER;
  v_status TEXT;
  v_hash INTEGER;
  v_key TEXT;
BEGIN
  SELECT traffic_split, status INTO v_split, v_status
    FROM public.prompt_experiments WHERE id = p_experiment_id;
  IF NOT FOUND OR v_status <> 'running' THEN
    RETURN 'a';
  END IF;
  v_key := COALESCE(p_session_key, gen_random_uuid()::text);
  v_hash := abs(hashtext(v_key)) % 100;
  IF v_hash < v_split THEN
    RETURN 'a';
  ELSE
    RETURN 'b';
  END IF;
END $function$
