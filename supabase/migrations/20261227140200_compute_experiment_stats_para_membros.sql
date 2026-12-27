-- /ab-test mostrava `permission denied for function compute_experiment_stats`:
-- 20261129009000 deixou a funcao so para `service_role`, mas a tela a chama com
-- a sessao do usuario. O corpo e o de 20261204141000 mais a checagem de membro
-- do workspace, que precisa existir antes do GRANT.

CREATE OR REPLACE FUNCTION public.compute_experiment_stats(p_experiment_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_metric TEXT;
  v_a_n INTEGER; v_b_n INTEGER;
  v_a_success INTEGER; v_b_success INTEGER;
  v_a_lat NUMERIC; v_b_lat NUMERIC;
  v_a_cost NUMERIC; v_b_cost NUMERIC;
  v_a_qual NUMERIC; v_b_qual NUMERIC;
  v_p1 NUMERIC; v_p2 NUMERIC; v_p_pool NUMERIC;
  v_se NUMERIC; v_z NUMERIC; v_p_value NUMERIC;
  v_winner TEXT;
  v_significant BOOLEAN;
  v_excluded INTEGER;
BEGIN
  -- SECURITY DEFINER ignora RLS: sem esta checagem qualquer sessao autenticada
  -- leria a estatistica de experimento de outro workspace. Experimento
  -- inexistente tambem cai aqui, para nao revelar quais ids existem.
  IF COALESCE(auth.role(), '') <> 'service_role' AND NOT EXISTS (
    SELECT 1 FROM public.prompt_experiments e
    WHERE e.id = p_experiment_id
      AND e.workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT success_metric INTO v_metric FROM public.prompt_experiments WHERE id = p_experiment_id;

  SELECT COUNT(*) INTO v_excluded
    FROM public.prompt_experiment_runs
    WHERE experiment_id = p_experiment_id AND origin <> 'measured';

  SELECT COUNT(*), COUNT(*) FILTER (WHERE success),
         COALESCE(AVG(latency_ms),0), COALESCE(AVG(cost_cents),0), COALESCE(AVG(quality_score),0)
    INTO v_a_n, v_a_success, v_a_lat, v_a_cost, v_a_qual
    FROM public.prompt_experiment_runs
    WHERE experiment_id = p_experiment_id AND variant = 'a' AND origin = 'measured';

  SELECT COUNT(*), COUNT(*) FILTER (WHERE success),
         COALESCE(AVG(latency_ms),0), COALESCE(AVG(cost_cents),0), COALESCE(AVG(quality_score),0)
    INTO v_b_n, v_b_success, v_b_lat, v_b_cost, v_b_qual
    FROM public.prompt_experiment_runs
    WHERE experiment_id = p_experiment_id AND variant = 'b' AND origin = 'measured';

  -- Z-test de proporcoes (success rate)
  IF v_a_n > 0 AND v_b_n > 0 THEN
    v_p1 := v_a_success::NUMERIC / v_a_n;
    v_p2 := v_b_success::NUMERIC / v_b_n;
    v_p_pool := (v_a_success + v_b_success)::NUMERIC / (v_a_n + v_b_n);
    v_se := sqrt(v_p_pool * (1 - v_p_pool) * (1.0/v_a_n + 1.0/v_b_n));
    IF v_se > 0 THEN
      v_z := (v_p2 - v_p1) / v_se;
      -- Aproximacao de p-value (two-tailed) via formula de erro
      v_p_value := 2 * (1 - (0.5 * (1 + (
        CASE WHEN abs(v_z) > 6 THEN 1
        ELSE (1 - exp(-0.717*abs(v_z) - 0.416*v_z*v_z)) END
      ))));
    ELSE
      v_p_value := 1;
    END IF;
  ELSE
    v_p_value := 1; v_z := 0;
  END IF;

  -- Winner candidato pela metrica
  v_winner := CASE
    WHEN v_metric = 'latency' THEN CASE WHEN v_a_lat <= v_b_lat THEN 'a' ELSE 'b' END
    WHEN v_metric = 'cost' THEN CASE WHEN v_a_cost <= v_b_cost THEN 'a' ELSE 'b' END
    WHEN v_metric = 'quality' THEN CASE WHEN v_a_qual >= v_b_qual THEN 'a' ELSE 'b' END
    ELSE CASE WHEN v_p1 >= v_p2 THEN 'a' ELSE 'b' END
  END;

  v_significant := (v_p_value < 0.05) AND (v_a_n >= 100) AND (v_b_n >= 100);

  RETURN jsonb_build_object(
    'variant_a', jsonb_build_object('runs', v_a_n, 'success', v_a_success, 'avg_latency_ms', v_a_lat, 'avg_cost_cents', v_a_cost, 'avg_quality', v_a_qual, 'success_rate', COALESCE(v_p1,0)),
    'variant_b', jsonb_build_object('runs', v_b_n, 'success', v_b_success, 'avg_latency_ms', v_b_lat, 'avg_cost_cents', v_b_cost, 'avg_quality', v_b_qual, 'success_rate', COALESCE(v_p2,0)),
    'p_value', COALESCE(v_p_value, 1),
    'z_score', COALESCE(v_z, 0),
    'significant', v_significant,
    'winner_candidate', v_winner,
    'metric', v_metric,
    'excluded_runs', v_excluded
  );
END $function$;

REVOKE EXECUTE ON FUNCTION public.compute_experiment_stats(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compute_experiment_stats(uuid) TO authenticated, service_role;
