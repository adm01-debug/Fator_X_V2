-- E766 — parâmetros de comportamento da IA, com padrão reversível.
--
-- Quatro pendências de ajuste fino (29/12/2026):
--   1. lista de cargos que vale hoje (vem do DP; até o DP ter o quadro real, a do manual);
--   2. pesos da maestria (etapa 466), um por prova, somando 100;
--   3. procedimentos da Visão que o agente acompanha primeiro (etapa 474);
--   4. teto de alertas por conversa do copiloto (etapa 401).
--
-- Padrão reversível, como a carteira de IA (20261215234500 e 20261229100000):
--   * cada mudança é uma versão nova; a que vale é a mais recente da chave;
--   * nada é apagado e nada é editado no lugar;
--   * toda versão tem `origem` ('banco', 'dp', 'manual' ou 'resposta_do_plano') e `motivo`;
--   * todo valor tem forma conferida pelo banco, então valor torto não entra.
--
-- Desfazer: as versões `resposta_do_plano` são só sugestão e não valem até alguém ligar.
-- Desligar os parâmetros por inteiro é voltar `para_ligar_em` de `ia_parametro_estado` para NULL
-- e as funções passam a devolver o padrão embutido (o mesmo que a versão inicial grava).

-- ── 1. Versões dos parâmetros ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ia_parametro (
  id                    bigserial PRIMARY KEY,
  chave                 text NOT NULL CHECK (chave IN (
                          'cargos_vigentes',
                          'maestria_pesos',
                          'visao_procedimentos',
                          'copiloto_teto_alertas'
                        )),
  valor                 jsonb NOT NULL,
  origem                text NOT NULL CHECK (origem IN ('banco', 'dp', 'manual', 'resposta_do_plano')),
  motivo                text NOT NULL CHECK (btrim(motivo) <> ''),
  criado_por            uuid REFERENCES auth.users(id),
  criado_em             timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS ix_ia_parametro_chave_versao
  ON public.ia_parametro (chave, criado_em DESC, id DESC);

-- ── 2. Estado: os parâmetros só valem depois que alguém liga ─────────────────
CREATE TABLE IF NOT EXISTS public.ia_parametro_estado (
  id            boolean PRIMARY KEY DEFAULT true CHECK (id),
  para_ligar_em timestamptz,
  ligado_por    uuid REFERENCES auth.users(id),
  motivo        text
);
INSERT INTO public.ia_parametro_estado (id, para_ligar_em, motivo)
VALUES (true, NULL, 'nasce desligado: a resposta do plano é sugestão até o dono decidir')
ON CONFLICT (id) DO NOTHING;

-- ── 3. Forma de cada valor ──────────────────────────────────────────────────
-- Cargo: nome como está no manual/DP, setor em que trabalha e se é coordenação.
CREATE OR REPLACE FUNCTION public.ia_parametro_cargos_valido(p jsonb)
RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT jsonb_typeof(p) = 'object'
     AND p ? 'cargos'
     AND jsonb_typeof(p -> 'cargos') = 'array'
     AND jsonb_array_length(p -> 'cargos') > 0
     AND NOT EXISTS (
           SELECT 1 FROM jsonb_array_elements(p -> 'cargos') AS c
            WHERE jsonb_typeof(c) <> 'object'
               OR COALESCE(btrim(c ->> 'nome'), '') = ''
               OR COALESCE(btrim(c ->> 'setor'), '') = ''
               OR jsonb_typeof(c -> 'coordenacao') IS DISTINCT FROM 'boolean'
         )
     AND (SELECT count(*) FROM jsonb_array_elements(p -> 'cargos')) =
         (SELECT count(DISTINCT lower(btrim(c ->> 'nome'))) FROM jsonb_array_elements(p -> 'cargos') AS c);
$$;

-- Maestria: uma nota de 0 a 100 por habilidade, somando os pesos de cada habilidade.
CREATE OR REPLACE FUNCTION public.ia_parametro_maestria_valido(p jsonb)
RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT jsonb_typeof(p) = 'object'
     AND p ? 'habilidades'
     AND jsonb_typeof(p -> 'habilidades') = 'array'
     AND jsonb_array_length(p -> 'habilidades') > 0
     AND NOT EXISTS (
           SELECT 1 FROM jsonb_array_elements(p -> 'habilidades') AS h
            WHERE COALESCE(btrim(h ->> 'habilidade'), '') = ''
               OR jsonb_typeof(h -> 'pesos') IS DISTINCT FROM 'object'
               -- As três provas do método aprovado (D258): treino, aplicação e resultado.
               OR NOT ((h -> 'pesos') ? 'treino')
               OR NOT ((h -> 'pesos') ? 'aplicacao')
               OR NOT ((h -> 'pesos') ? 'resultado')
               OR EXISTS (
                    SELECT 1 FROM jsonb_each_text(h -> 'pesos') AS w
                     WHERE w.key NOT IN ('treino', 'aplicacao', 'resultado')
                        OR w.value !~ '^[0-9]+$'
                        OR w.value::numeric < 0
                        OR w.value::numeric > 100
                  )
               OR (SELECT sum(w.value::numeric) FROM jsonb_each_text(h -> 'pesos') AS w) <> 100
         )
     AND (SELECT count(*) FROM jsonb_array_elements(p -> 'habilidades')) =
         (SELECT count(DISTINCT lower(btrim(h ->> 'habilidade'))) FROM jsonb_array_elements(p -> 'habilidades') AS h);
$$;

-- Visão: procedimento com passos nomeados, em ordem, e o responsável por receber o aviso.
CREATE OR REPLACE FUNCTION public.ia_parametro_visao_valido(p jsonb)
RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT jsonb_typeof(p) = 'object'
     AND p ? 'procedimentos'
     AND jsonb_typeof(p -> 'procedimentos') = 'array'
     AND jsonb_array_length(p -> 'procedimentos') > 0
     AND NOT EXISTS (
           SELECT 1 FROM jsonb_array_elements(p -> 'procedimentos') AS pr
            WHERE COALESCE(btrim(pr ->> 'procedimento'), '') = ''
               OR jsonb_typeof(pr -> 'passos') IS DISTINCT FROM 'array'
               OR jsonb_array_length(pr -> 'passos') = 0
               OR EXISTS (
                    SELECT 1 FROM jsonb_array_elements(pr -> 'passos') AS s
                     WHERE COALESCE(btrim(s #>> '{}'), '') = ''
                  )
               OR COALESCE(btrim(pr ->> 'avisa'), '') = ''
         )
     AND (SELECT count(*) FROM jsonb_array_elements(p -> 'procedimentos')) =
         (SELECT count(DISTINCT lower(btrim(pr ->> 'procedimento'))) FROM jsonb_array_elements(p -> 'procedimentos') AS pr);
$$;

-- Teto de alertas: número inteiro de alertas por conversa, zero ou mais, e o que acontece ao passar.
CREATE OR REPLACE FUNCTION public.ia_parametro_teto_valido(p jsonb)
RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT jsonb_typeof(p) = 'object'
     AND (p ->> 'alertas_por_conversa') ~ '^[0-9]+$'
     AND (p ->> 'alertas_por_conversa')::numeric <= 100
     AND COALESCE(p ->> 'ao_passar', '') IN ('segura_e_avisa', 'descarta_os_extras', 'junta_num_resumo');
$$;

-- ── 4. Gravar uma versão nova ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.ia_parametros_salvar(
  p_chave text, p_valor jsonb, p_origem text, p_motivo text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_valido  boolean;
  v_id      bigint;
  v_ligado  boolean;
BEGIN
  IF NOT public.ia_credito_tem_papel('gestor_ti') THEN
    RAISE EXCEPTION 'ia_parametros_salvar: exige gestor de TI da carteira de IA' USING ERRCODE = '42501';
  END IF;
  IF p_origem IS NULL OR p_origem NOT IN ('banco', 'dp', 'manual', 'resposta_do_plano') THEN
    RAISE EXCEPTION 'ia_parametros_salvar: origem inválida (banco, dp, manual ou resposta_do_plano)';
  END IF;
  IF COALESCE(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'ia_parametros_salvar: informe o motivo (histórico só cresce)';
  END IF;

  v_valido := CASE p_chave
    WHEN 'cargos_vigentes'      THEN public.ia_parametro_cargos_valido(p_valor)
    WHEN 'maestria_pesos'       THEN public.ia_parametro_maestria_valido(p_valor)
    WHEN 'visao_procedimentos'  THEN public.ia_parametro_visao_valido(p_valor)
    WHEN 'copiloto_teto_alertas' THEN public.ia_parametro_teto_valido(p_valor)
    ELSE NULL
  END;
  IF v_valido IS NULL THEN
    RAISE EXCEPTION 'ia_parametros_salvar: chave desconhecida %', p_chave;
  END IF;
  IF NOT v_valido THEN
    RAISE EXCEPTION 'ia_parametros_salvar: valor fora da forma da chave %', p_chave;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('ia_parametro:' || p_chave));
  INSERT INTO public.ia_parametro (chave, valor, origem, motivo, criado_por)
  VALUES (p_chave, p_valor, p_origem, btrim(p_motivo), auth.uid())
  RETURNING id INTO v_id;

  SELECT para_ligar_em IS NOT NULL INTO v_ligado FROM public.ia_parametro_estado WHERE id;
  RETURN jsonb_build_object('id', v_id, 'chave', p_chave, 'vale_agora', v_ligado AND p_origem <> 'resposta_do_plano');
END;
$$;

-- ── 5. Ler o valor que vale ─────────────────────────────────────────────────
-- Devolve NULL quando os parâmetros estão desligados ou a chave não tem versão de valor real
-- (só sugestão do plano). Quem chama cai no padrão embutido.
CREATE OR REPLACE FUNCTION public.ia_parametro_vigente(p_chave text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_ligado boolean;
  v_valor  jsonb;
BEGIN
  SELECT para_ligar_em IS NOT NULL INTO v_ligado FROM public.ia_parametro_estado WHERE id;
  IF NOT COALESCE(v_ligado, false) THEN RETURN NULL; END IF;
  SELECT valor INTO v_valor
    FROM public.ia_parametro
   WHERE chave = p_chave AND origem <> 'resposta_do_plano'
   ORDER BY criado_em DESC, id DESC
   LIMIT 1;
  RETURN v_valor;
END;
$$;

-- Cota por cargo lê a lista vigente de cargos; o mapa de cotas continua sendo o de `ia_credito_regra`.
CREATE OR REPLACE FUNCTION public.ia_parametro_cargos()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT COALESCE(public.ia_parametro_vigente('cargos_vigentes') -> 'cargos', '[]'::jsonb);
$$;

-- ── 6. Ligar e desligar (só gestor de TI, com motivo) ───────────────────────
CREATE OR REPLACE FUNCTION public.ia_parametros_ligar(p_ligar boolean, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_em timestamptz;
BEGIN
  IF NOT public.ia_credito_tem_papel('gestor_ti') THEN
    RAISE EXCEPTION 'ia_parametros_ligar: exige gestor de TI da carteira de IA' USING ERRCODE = '42501';
  END IF;
  IF p_ligar IS NULL OR COALESCE(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'ia_parametros_ligar: informe ligar/desligar e o motivo';
  END IF;
  v_em := CASE WHEN p_ligar THEN clock_timestamp() ELSE NULL END;
  UPDATE public.ia_parametro_estado
     SET para_ligar_em = v_em, ligado_por = CASE WHEN p_ligar THEN auth.uid() ELSE NULL END,
         motivo = btrim(p_motivo)
   WHERE id;
  RETURN jsonb_build_object('ligado', p_ligar, 'para_ligar_em', v_em);
END;
$$;

-- ── 7. Acesso ───────────────────────────────────────────────────────────────
ALTER TABLE public.ia_parametro ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ia_parametro_estado ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ia_parametro, public.ia_parametro_estado FROM anon, authenticated;
GRANT SELECT ON public.ia_parametro, public.ia_parametro_estado TO authenticated;
GRANT SELECT, INSERT ON public.ia_parametro TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.ia_parametro_estado TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.ia_parametro_id_seq TO service_role;

-- E766: os parametros sao UMA tabela de configuracao do sistema inteiro, nao de
-- inquilino (nao existe workspace_id aqui, e o valor vale para todo mundo). Ler
-- por linha com `ia_credito_ve_painel()` fazia o checador de drift cobrar separacao
-- de inquilino de uma policy que nunca vai ter. Quem le e quem chama as funcoes
-- `ia_parametro_vigente`/`ia_parametro_cargos` (SECURITY DEFINER, com a permissao
-- de verdade dentro). authenticated nao le a tabela direto: foi assim desde a
-- primeira versao, e o GRANT acima so serve para as funcoes.
REVOKE SELECT ON public.ia_parametro, public.ia_parametro_estado FROM authenticated;

REVOKE ALL ON FUNCTION public.ia_parametros_salvar(text, jsonb, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ia_parametros_ligar(boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ia_parametros_salvar(text, jsonb, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ia_parametros_ligar(boolean, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ia_parametro_vigente(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ia_parametro_cargos() TO authenticated, service_role;

COMMENT ON TABLE public.ia_parametro IS
  'E766: parâmetros de comportamento da IA (cargos, pesos da maestria, procedimentos da Visão, teto de alertas). Cada mudança é versão nova; só vale a mais recente com origem real, e só depois de ligar em ia_parametro_estado.';
COMMENT ON TABLE public.ia_parametro_estado IS
  'E766: os parâmetros nascem desligados. Ligar exige gestor_ti e motivo. Desligado, ia_parametro_vigente devolve NULL e quem chama usa o padrão embutido.';