-- E761 / etapa 026: painel de saude da porta de modelo — no ar, taxa de erro e tempo de resposta.
--
-- A fonte e o registro de requisicoes que TODA funcao ja grava: `edge_invocations`, escrito pelo
-- envelope `_shared/edgeTelemetry.ts` (status_code, ok, latency_ms, error_message). Medido em
-- producao em 30/12/2026: `llm-gateway` com 345 registros (226 de 401 e 119 de 204), ultimo em
-- 30/12 09:45 UTC. Nao se cria tabela nova nem contador no gateway: o registro ja existe.
--
-- Medido no mesmo dia, o que o painel NAO pode usar como zero: `usage_records`, `agent_traces` e
-- `openclaw_events` estao vazios, e `workspace_budgets` so existe em 1 dos 12 espacos. Por isso o
-- painel devolve `medido: false` e a tela mostra "sem medicao" quando nao ha requisicao na janela
-- — zero inventado esconderia que a porta nao esta sendo usada.
--
-- Quem ve: administrador da plataforma (todos os espacos) e administrador de um espaco (so o que e
-- dele). A tabela `edge_invocations` nao tem dono por espaco — a funcao nao tem como saber de qual
-- espaco era a requisicao —, entao o recorte por espaco vale para os indicadores que TEM espaco:
-- gasto do mes, ultimo consumo e o teto. O admin de espaco ve a saude da porta (servico unico) sem
-- nome de cliente.
--
-- Volta: docs/db/voltas/20261230070000_painel_de_saude_da_porta.sql

CREATE OR REPLACE FUNCTION public.porta_de_modelo_saude(
  p_horas integer DEFAULT 24,
  p_workspace_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_horas integer;
  v_uid uuid := auth.uid();
  v_plataforma boolean := false;
  v_escopo uuid;
  v_teto numeric;
  v_limiar numeric;
  v_reqs integer;
  v_erros integer;
  v_lat_media numeric;
  v_p95 numeric;
  v_ultima timestamptz;
  v_por_status jsonb;
  v_gasto_mes numeric;
  v_ultimo_consumo timestamptz;
  v_janela timestamptz;
  v_do_espaco integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'porta_de_modelo_saude: precisa de pessoa logada' USING ERRCODE = '42501';
  END IF;

  v_horas := greatest(1, least(coalesce(p_horas, 24), 720));
  v_janela := now() - make_interval(hours => v_horas);
  v_plataforma := public.is_platform_admin(v_uid);

  IF NOT v_plataforma THEN
    IF p_workspace_id IS NULL
       OR p_workspace_id NOT IN (SELECT public.get_user_workspace_ids(v_uid)) THEN
      RAISE EXCEPTION 'porta_de_modelo_saude: espaco fora do seu alcance' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.workspace_members m
       WHERE m.workspace_id = p_workspace_id
         AND m.user_id = v_uid
         AND m.role IN ('admin', 'workspace_admin')
    ) THEN
      RAISE EXCEPTION 'porta_de_modelo_saude: so administrador do espaco ve o painel'
        USING ERRCODE = '42501';
    END IF;
    v_escopo := p_workspace_id;
  ELSE
    v_escopo := p_workspace_id;
  END IF;

  SELECT count(*),
         count(*) FILTER (WHERE e.ok = false),
         round(avg(e.latency_ms)),
         round(percentile_cont(0.95) WITHIN GROUP (ORDER BY e.latency_ms)),
         max(e.created_at),
         count(*) FILTER (WHERE e.workspace_id = v_escopo)
    INTO v_reqs, v_erros, v_lat_media, v_p95, v_ultima, v_do_espaco
    FROM public.edge_invocations e
   WHERE e.function_name = 'llm-gateway'
     AND e.created_at >= v_janela
     AND (v_escopo IS NULL OR e.workspace_id IS NOT DISTINCT FROM v_escopo);

  SELECT coalesce(jsonb_object_agg(s.status_code::text, s.n ORDER BY s.status_code), '{}'::jsonb)
    INTO v_por_status
    FROM (
      SELECT e.status_code, count(*) AS n
        FROM public.edge_invocations e
       WHERE e.function_name = 'llm-gateway'
         AND e.created_at >= v_janela
         AND (v_escopo IS NULL OR e.workspace_id IS NOT DISTINCT FROM v_escopo)
       GROUP BY e.status_code
    ) s;

  IF v_escopo IS NOT NULL THEN
    SELECT wb.monthly_limit_usd, wb.soft_threshold_pct
      INTO v_teto, v_limiar
      FROM public.workspace_budgets wb
     WHERE wb.workspace_id = v_escopo;

    SELECT coalesce(sum(u.cost_usd), 0), max(u.created_at)
      INTO v_gasto_mes, v_ultimo_consumo
      FROM public.usage_records u
     WHERE u.workspace_id = v_escopo
       AND u.created_at >= date_trunc('month', now());
  END IF;

  RETURN jsonb_build_object(
    'medido', v_reqs > 0,
    'horas', v_horas,
    'desde', v_janela,
    'requisicoes', v_reqs,
    'erros', v_erros,
    'taxa_de_erro_pct', CASE WHEN v_reqs > 0 THEN round(100.0 * v_erros / v_reqs, 2) END,
    'latencia_media_ms', v_lat_media,
    'latencia_p95_ms', v_p95,
    'ultima_requisicao', v_ultima,
    'por_status', v_por_status,
    'requisicoes_com_espaco', v_do_espaco,
    'espaco', v_escopo,
    'teto_mensal_usd', v_teto,
    'limiar_de_aviso_pct', v_limiar,
    'gasto_do_mes_usd', v_gasto_mes,
    'ultimo_consumo', v_ultimo_consumo
  );
END;
$function$;

COMMENT ON FUNCTION public.porta_de_modelo_saude(integer, uuid) IS
  'E761/026: saude da porta de modelo (no ar, taxa de erro, latencia media e p95) a partir de edge_invocations, mais o teto e o gasto do mes do espaco. medido=false quando nao ha requisicao na janela — nunca zero inventado.';

REVOKE ALL ON FUNCTION public.porta_de_modelo_saude(integer, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.porta_de_modelo_saude(integer, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.porta_de_modelo_saude(integer, uuid) TO authenticated, service_role;
