CREATE OR REPLACE FUNCTION public.get_wal_generation_rate(_minutes integer DEFAULT 60)
 RETURNS TABLE(captured_at timestamp with time zone, bytes_per_min numeric, mb_per_min numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'internal'
AS $function$
BEGIN
  IF NOT public.is_workspace_admin(auth.uid()) THEN
    RAISE EXCEPTION 'access denied' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    s.captured_at,
    CASE
      WHEN s.seconds_since_last > 0
        THEN (s.bytes_since_last::numeric / s.seconds_since_last) * 60
      ELSE 0
    END AS bytes_per_min,
    CASE
      WHEN s.seconds_since_last > 0
        THEN round(((s.bytes_since_last::numeric / s.seconds_since_last) * 60) / (1024*1024), 2)
      ELSE 0
    END AS mb_per_min
  FROM internal.wal_snapshots s
  WHERE s.captured_at > now() - make_interval(mins => _minutes)
    AND s.bytes_since_last IS NOT NULL
  ORDER BY s.captured_at DESC;
END;
$function$
