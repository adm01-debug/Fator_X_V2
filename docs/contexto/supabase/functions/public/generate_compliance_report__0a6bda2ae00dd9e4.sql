CREATE OR REPLACE FUNCTION public.generate_compliance_report(_workspace_id uuid, _framework_code text, _name text, _period_start date, _period_end date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _report_id UUID;
  _framework_id UUID;
  _control RECORD;
  _passed INTEGER := 0;
  _failed INTEGER := 0;
  _total INTEGER := 0;
  _check_count BIGINT;
  _evidence_status TEXT;
BEGIN
  IF NOT public.is_workspace_admin(_workspace_id, auth.uid()) THEN
    RAISE EXCEPTION 'Only admins can generate compliance reports';
  END IF;

  SELECT id INTO _framework_id FROM public.compliance_frameworks WHERE code = _framework_code;
  IF _framework_id IS NULL THEN
    RAISE EXCEPTION 'Framework % not found', _framework_code;
  END IF;

  INSERT INTO public.compliance_reports (
    workspace_id, framework_id, name, period_start, period_end, status, generated_by
  ) VALUES (
    _workspace_id, _framework_id, _name, _period_start, _period_end, 'draft', auth.uid()
  ) RETURNING id INTO _report_id;

  FOR _control IN
    SELECT * FROM public.compliance_controls WHERE framework_id = _framework_id
  LOOP
    _total := _total + 1;
    _evidence_status := 'pending';
    _check_count := 0;

    IF _control.evidence_type = 'auto' AND _control.auto_check_query IS NOT NULL THEN
      BEGIN
        EXECUTE _control.auto_check_query INTO _check_count;
        IF _check_count > 0 THEN
          _evidence_status := 'passed';
          _passed := _passed + 1;
        ELSE
          _evidence_status := 'failed';
          _failed := _failed + 1;
        END IF;
      EXCEPTION WHEN OTHERS THEN
        _evidence_status := 'failed';
        _failed := _failed + 1;
      END;
    END IF;

    INSERT INTO public.compliance_evidence (
      report_id, control_id, status, evidence_data
    ) VALUES (
      _report_id, _control.id, _evidence_status,
      jsonb_build_object('check_count', _check_count, 'auto', _control.evidence_type = 'auto')
    );
  END LOOP;

  UPDATE public.compliance_reports SET
    total_controls = _total,
    passed_controls = _passed,
    failed_controls = _failed,
    score = CASE WHEN _total > 0 THEN ROUND((_passed::numeric / _total) * 100, 2) ELSE 0 END
  WHERE id = _report_id;

  RETURN _report_id;
END;
$function$
