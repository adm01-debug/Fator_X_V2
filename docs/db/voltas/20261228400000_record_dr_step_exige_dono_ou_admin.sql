BEGIN;
-- VOLTA de 20261228400000_record_dr_step_exige_dono_ou_admin.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.

-- public.record_dr_step: definicao anterior, de 20261126230000_recuperar_funcoes_e_triggers.sql
CREATE OR REPLACE FUNCTION public.record_dr_step(
  p_drill_id UUID,
  p_step TEXT,
  p_status TEXT,
  p_metadata JSONB DEFAULT '{}'::jsonb,
  p_error TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
  v_drill_status TEXT;
  -- Whitelist de steps válidos (impede injeção via p_step)
  v_valid_steps TEXT[] := ARRAY['isolate','restore','validate','snapshot',
                                'restore_started','restore_completed','backup'];
BEGIN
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
$$;

REVOKE EXECUTE ON FUNCTION public.record_dr_step(uuid, text, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_dr_step(uuid, text, text, jsonb, text) TO authenticated, service_role;

COMMIT;
