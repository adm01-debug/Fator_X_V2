CREATE OR REPLACE FUNCTION public.check_rate_limit(p_identifier text, p_window_ms bigint, p_max_requests integer, p_now bigint)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_window_start BIGINT;
  v_current_count INT;
  v_oldest_timestamp BIGINT;
  v_allowed BOOLEAN;
BEGIN
  v_window_start := p_now - p_window_ms;

  DELETE FROM rate_limit_entries
  WHERE identifier = p_identifier
    AND timestamp_ms < v_window_start;

  SELECT COUNT(*), MIN(timestamp_ms)
  INTO v_current_count, v_oldest_timestamp
  FROM rate_limit_entries
  WHERE identifier = p_identifier
    AND timestamp_ms >= v_window_start;

  IF v_current_count >= p_max_requests THEN
    v_allowed := FALSE;
  ELSE
    v_allowed := TRUE;
    INSERT INTO rate_limit_entries (identifier, timestamp_ms)
    VALUES (p_identifier, p_now)
    ON CONFLICT (identifier, timestamp_ms) DO NOTHING;
    v_current_count := v_current_count + 1;
  END IF;

  RETURN json_build_object(
    'allowed', v_allowed,
    'current_count', v_current_count,
    'oldest_timestamp', v_oldest_timestamp
  );
END;
$function$
