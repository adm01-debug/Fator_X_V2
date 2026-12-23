CREATE OR REPLACE FUNCTION public.start_dr_drill(p_drill_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_drill public.dr_drills%ROWTYPE;
  v_table TEXT;
  v_validated_tables TEXT[];
  v_count BIGINT;
  v_checksum TEXT;
  v_total_tables INTEGER := 0;
BEGIN
  SELECT * INTO v_drill FROM public.dr_drills WHERE id = p_drill_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'drill not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_drill.workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  IF v_drill.status NOT IN ('scheduled','failed') THEN
    RAISE EXCEPTION 'drill not in scheduled state (current: %)', v_drill.status;
  END IF;

  UPDATE public.dr_drills
    SET status = 'snapshotting', started_at = now(), executor_id = auth.uid()
    WHERE id = p_drill_id;

  INSERT INTO public.dr_restore_logs(drill_id, step, status, metadata)
  VALUES (p_drill_id, 'snapshot', 'started',
          jsonb_build_object('tables', v_drill.target_tables,
                             'allowed_tables', v_drill.allowed_target_tables));

  -- Validação: rejeita tabelas fora da allowlist
  v_validated_tables := public.validate_table_names_for_drill(
      v_drill.target_tables,
      v_drill.allowed_target_tables
  );

  -- Snapshot row counts + checksums para cada tabela validada
  FOREACH v_table IN ARRAY v_validated_tables LOOP
    BEGIN
      -- %I = identifier (tabela) — AGORA validado acima
      EXECUTE format('SELECT count(*) FROM public.%I', v_table) INTO v_count;
      EXECUTE format(
          'SELECT md5(string_agg(t::text, '''' ORDER BY t::text)) ' ||
          'FROM (SELECT * FROM public.%I LIMIT 1000) t',
          v_table
      ) INTO v_checksum;

      INSERT INTO public.dr_snapshots(drill_id, table_name, row_count, checksum, snapshot_data)
      VALUES (p_drill_id, v_table, COALESCE(v_count, 0), COALESCE(v_checksum, ''),
              jsonb_build_object('captured_at', now(), 'method', 'count+md5'));
      v_total_tables := v_total_tables + 1;
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO public.dr_restore_logs(drill_id, step, status, error_message, metadata)
      VALUES (p_drill_id, 'snapshot', 'failed', SQLERRM,
              jsonb_build_object('table', v_table, 'sqlstate', SQLSTATE));
    END;
  END LOOP;

  INSERT INTO public.dr_restore_logs(drill_id, step, status, ended_at, duration_ms, metadata)
  VALUES (p_drill_id, 'snapshot', 'succeeded', now(), 0,
          jsonb_build_object('tables_snapshotted', v_total_tables));

  RETURN jsonb_build_object(
      'status', 'snapshotting',
      'tables_snapshotted', v_total_tables,
      'started_at', now()
  );
END;
$function$
