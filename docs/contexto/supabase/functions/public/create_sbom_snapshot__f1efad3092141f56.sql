CREATE OR REPLACE FUNCTION public.create_sbom_snapshot(p_workspace_id uuid, p_name text, p_format text, p_source text, p_components jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_snapshot_id UUID;
  v_comp JSONB;
  v_count INTEGER := 0;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;

  INSERT INTO public.sbom_snapshots(workspace_id, name, format, source, generated_by, total_components)
  VALUES (p_workspace_id, p_name, COALESCE(p_format,'cyclonedx'), COALESCE(p_source,'package.json'), auth.uid(), 0)
  RETURNING id INTO v_snapshot_id;

  FOR v_comp IN SELECT * FROM jsonb_array_elements(p_components) LOOP
    INSERT INTO public.sbom_components(snapshot_id, name, version, ecosystem, license, direct, supplier, purl)
    VALUES (
      v_snapshot_id,
      v_comp->>'name',
      v_comp->>'version',
      COALESCE(v_comp->>'ecosystem','npm'),
      v_comp->>'license',
      COALESCE((v_comp->>'direct')::boolean, true),
      v_comp->>'supplier',
      v_comp->>'purl'
    );
    v_count := v_count + 1;
  END LOOP;

  UPDATE public.sbom_snapshots SET total_components = v_count WHERE id = v_snapshot_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'sbom.created', 'sbom_snapshot', v_snapshot_id::text, 'sbom_snapshot', jsonb_build_object('components', v_count, 'name', p_name));

  RETURN v_snapshot_id;
END;$function$
