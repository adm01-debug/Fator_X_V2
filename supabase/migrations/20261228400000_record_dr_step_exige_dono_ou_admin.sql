-- L09-108: record_dr_step e SECURITY DEFINER e executavel por `authenticated`
-- sem conferir de quem e o drill: qualquer logado gravava passo em drill alheio
-- e mudava o status dele. Medido em producao (27/12/2026). Agora passa o
-- service_role (dr-orchestrator), o dono/criador do drill ou o admin do
-- workspace. O restante do corpo nao muda.

-- Volta: docs/db/voltas/20261228400000_record_dr_step_exige_dono_ou_admin.sql
CREATE OR REPLACE FUNCTION public.record_dr_step(p_drill_id uuid, p_step text, p_status text, p_metadata jsonb DEFAULT '{}'::jsonb, p_error text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id UUID;
  v_drill_status TEXT;
  -- Whitelist de steps válidos (impede injeção via p_step)
  v_valid_steps TEXT[] := ARRAY['isolate','restore','validate','snapshot',
                                'restore_started','restore_completed','backup'];
BEGIN
  -- Drill inexistente tambem cai aqui, para nao revelar quais ids existem.
  IF COALESCE(auth.role(), '') <> 'service_role' AND NOT EXISTS (
    SELECT 1 FROM public.dr_drills AS d
    WHERE d.id = p_drill_id
      AND (d.user_id = auth.uid()
           OR d.created_by = auth.uid()
           OR public.is_workspace_admin(auth.uid(), d.workspace_id))
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  -- Validação: p_step deve estar na whitelist
  IF NOT p_step = ANY(v_valid_steps) THEN
    RAISE EXCEPTION 'Invalid step name: "%". Allowed: %', p_step, v_valid_steps;
  END IF;

  -- Validação: p_status deve ser válido
  IF NOT p_status = ANY(ARRAY['started','succeeded','failed','skipped']) THEN
    RAISE EXCEPTION 'Invalid step status: "%"', p_status;
  END IF;

  INSERT INTO public.dr_restore_logs(drill_id, step, status, ended_at, error_message, metadata)
  VALUES (p_drill_id, p_step, p_status,
          CASE WHEN p_status IN ('succeeded','failed','skipped') THEN now() ELSE NULL END,
          p_error, p_metadata)
  RETURNING id INTO v_id;

  -- Advance drill status based on step (usando CASE, não IF dinâmico)
  v_drill_status := CASE p_step
    WHEN 'isolate' THEN 'restoring'
    WHEN 'restore' THEN 'restoring'
    WHEN 'validate' THEN 'validating'
    ELSE NULL
  END;

  IF v_drill_status IS NOT NULL AND p_status = 'started' THEN
    UPDATE public.dr_drills SET status = v_drill_status WHERE id = p_drill_id;
  END IF;

  RETURN v_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.record_dr_step(uuid, text, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_dr_step(uuid, text, text, jsonb, text) TO authenticated, service_role;
