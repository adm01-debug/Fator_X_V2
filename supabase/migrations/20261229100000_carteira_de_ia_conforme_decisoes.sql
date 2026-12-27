-- Carteira de tokens de IA por colaborador: corrige o que ainda não cumpria as decisões do dono
-- (14 e 15/12/2026). A base é a 20261215234500; aqui só se acrescenta e se corrige.
--
-- NADA LIGA SOZINHO. São três estados, na regra vigente:
--   desligada  carteira_ativa = false (como está hoje)
--   medindo    carteira_ativa = true, bloqueia = false: registra o consumo e não barra ninguém
--   valendo    carteira_ativa = true, bloqueia = true: sem saldo ou sem vínculo com o DP, a IA para
-- Medir não mexe em saldo: o lançamento é do tipo 'medicao' e o saldo o ignora. Assim ninguém começa
-- o primeiro mês devendo a semana de medição.
--
-- O que muda:
--   1. venda gera crédito só em pedido.formalizado, lendo os campos do contrato v2 (antes lia nomes
--      que o evento não traz, e nunca creditaria), sobre a mesma base da comissão: a venda sem frete;
--   2. cancelamento é por item (contrato v1): estorna a parte do item e só até o saldo existente;
--      o que já foi gasto é perdoado, sem dívida;
--   3. quem não tem vínculo ativo com o DP, inclusive desligado, não usa quando a carteira vale;
--   4. papéis próprios: gestor_ti muda tudo; gestor_venda só a regra de venda. Quem concede o papel é
--      o administrador da plataforma, com histórico;
--   5. rotina sem pessoa tem carteira própria, com cota definida pelo gestor_ti;
--   6. pedido de mais crédito avisa o gestor_ti; ninguém decide o próprio pedido;
--   7. portas para os outros sistemas: ia_creditos_autorizar e ia_creditos_registrar (só servidor).
--
-- Volta: docs/db/voltas/20261229100000_carteira_de_ia_conforme_decisoes.sql (fora de migrations).

-- ── 1. Estrutura ────────────────────────────────────────────────────────────
ALTER TABLE public.ia_credito_regra
  ADD COLUMN IF NOT EXISTS bloqueia boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.ia_credito_regra.bloqueia IS
  'false = só mede; true = sem saldo ou sem vínculo a IA para. Só tem efeito com carteira_ativa.';

ALTER TABLE public.ia_credito_colaborador
  ALTER COLUMN email_corporativo DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS tipo text NOT NULL DEFAULT 'pessoa',
  ADD COLUMN IF NOT EXISTS dp_atualizado_em timestamptz;
COMMENT ON COLUMN public.ia_credito_colaborador.tipo IS
  'pessoa = colaborador do DP; rotina = automação sem pessoa, com dp_colaborador_id "rotina:<sistema>:<função>".';

ALTER TABLE public.ia_credito_colaborador
  DROP CONSTRAINT IF EXISTS ia_credito_colaborador_tipo_check,
  DROP CONSTRAINT IF EXISTS ia_credito_colaborador_identificado_por_check;
ALTER TABLE public.ia_credito_colaborador
  ADD CONSTRAINT ia_credito_colaborador_tipo_check
    CHECK (tipo IN ('pessoa', 'rotina') AND (tipo = 'rotina') = (dp_colaborador_id LIKE 'rotina:%')),
  ADD CONSTRAINT ia_credito_colaborador_identificado_por_check
    CHECK (identificado_por IN ('evento_email', 'manual', 'evento_venda', 'rotina'));

ALTER TABLE public.ia_credito_lancamento
  DROP CONSTRAINT IF EXISTS ia_credito_lancamento_tipo_check;
ALTER TABLE public.ia_credito_lancamento
  ADD CONSTRAINT ia_credito_lancamento_tipo_check CHECK (tipo IN
    ('renovacao_mensal','venda','estorno_venda','consumo','credito_extra','ajuste','medicao'));

CREATE OR REPLACE VIEW public.ia_credito_saldo WITH (security_invoker = true) AS
SELECT dp_colaborador_id,
       COALESCE(sum(tokens) FILTER (WHERE tipo <> 'medicao'), 0)::bigint AS saldo_tokens,
       max(criado_em) AS ultimo_lancamento_em
FROM public.ia_credito_lancamento
GROUP BY dp_colaborador_id;

-- ── 2. Papéis da carteira ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ia_credito_papel (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users(id),
  papel          text NOT NULL CHECK (papel IN ('gestor_ti', 'gestor_venda')),
  motivo         text NOT NULL,
  concedido_por  uuid NOT NULL REFERENCES auth.users(id),
  concedido_em   timestamptz NOT NULL DEFAULT now(),
  revogado_por   uuid REFERENCES auth.users(id),
  revogado_em    timestamptz,
  revogado_motivo text,
  CHECK ((revogado_em IS NULL) = (revogado_por IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_ia_credito_papel_ativo
  ON public.ia_credito_papel (user_id, papel) WHERE revogado_em IS NULL;
COMMENT ON TABLE public.ia_credito_papel IS
  'Quem administra a carteira de IA. gestor_ti: tudo; gestor_venda: só a regra de venda. Nada é apagado: revogar preenche revogado_em.';

ALTER TABLE public.ia_credito_papel ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ia_credito_papel FROM anon, authenticated;
GRANT SELECT ON public.ia_credito_papel TO authenticated;
GRANT SELECT ON public.ia_credito_papel TO service_role;

CREATE OR REPLACE FUNCTION public.ia_credito_tem_papel(p_papel text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.ia_credito_papel
     WHERE user_id = auth.uid() AND papel = p_papel AND revogado_em IS NULL
  );
$$;

-- Ver o painel não é mudar: o administrador da plataforma acompanha, mas só os gestores alteram.
CREATE OR REPLACE FUNCTION public.ia_credito_ve_painel()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.ia_credito_tem_papel('gestor_ti')
      OR public.ia_credito_tem_papel('gestor_venda')
      OR public.is_platform_admin(auth.uid());
$$;

DROP POLICY IF EXISTS ia_credito_papel_leitura ON public.ia_credito_papel;
CREATE POLICY ia_credito_papel_leitura ON public.ia_credito_papel
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.ia_credito_ve_painel()));

DROP POLICY IF EXISTS ia_credito_colaborador_admin ON public.ia_credito_colaborador;
CREATE POLICY ia_credito_colaborador_admin ON public.ia_credito_colaborador
  FOR SELECT TO authenticated USING ((SELECT public.ia_credito_ve_painel()));
DROP POLICY IF EXISTS ia_credito_regra_admin ON public.ia_credito_regra;
CREATE POLICY ia_credito_regra_admin ON public.ia_credito_regra
  FOR SELECT TO authenticated USING ((SELECT public.ia_credito_ve_painel()));
DROP POLICY IF EXISTS ia_credito_lancamento_admin ON public.ia_credito_lancamento;
CREATE POLICY ia_credito_lancamento_admin ON public.ia_credito_lancamento
  FOR SELECT TO authenticated USING ((SELECT public.ia_credito_ve_painel()));
DROP POLICY IF EXISTS ia_credito_pedido_extra_admin ON public.ia_credito_pedido_extra;
CREATE POLICY ia_credito_pedido_extra_admin ON public.ia_credito_pedido_extra
  FOR SELECT TO authenticated USING ((SELECT public.ia_credito_ve_painel()));

CREATE OR REPLACE FUNCTION public.ia_creditos_definir_papel(
  p_email text, p_papel text, p_conceder boolean, p_motivo text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_user uuid;
  v_id   uuid;
BEGIN
  IF NOT public.is_platform_admin(auth.uid()) THEN
    RAISE EXCEPTION 'ia_creditos_definir_papel: exige administrador da plataforma' USING ERRCODE = '42501';
  END IF;
  IF p_papel IS NULL OR p_papel NOT IN ('gestor_ti', 'gestor_venda') THEN
    RAISE EXCEPTION 'ia_creditos_definir_papel: papel inválido';
  END IF;
  IF p_conceder IS NULL OR COALESCE(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'ia_creditos_definir_papel: informe conceder ou revogar, e o motivo';
  END IF;

  SELECT id INTO v_user FROM auth.users
   WHERE lower(email) = lower(btrim(p_email)) AND email_confirmed_at IS NOT NULL LIMIT 1;
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_definir_papel: esse e-mail não tem login confirmado no Fator X';
  END IF;

  IF p_conceder THEN
    INSERT INTO public.ia_credito_papel (user_id, papel, motivo, concedido_por)
    VALUES (v_user, p_papel, btrim(p_motivo), auth.uid())
    ON CONFLICT (user_id, papel) WHERE revogado_em IS NULL DO NOTHING
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.ia_credito_papel
       SET revogado_por = auth.uid(), revogado_em = now(), revogado_motivo = btrim(p_motivo)
     WHERE user_id = v_user AND papel = p_papel AND revogado_em IS NULL
    RETURNING id INTO v_id;
  END IF;
  RETURN jsonb_build_object('papel_id', v_id, 'mudou', v_id IS NOT NULL);
END;
$$;

-- ── 3. Cota, vínculo e avisos ───────────────────────────────────────────────
-- Exceção (pessoa ou rotina) > cargo > padrão. Cargo com cota zero é zero, não cai no padrão.
-- Rotina só tem a cota que o gestor escreveu para ela.
CREATE OR REPLACE FUNCTION public.ia_credito_cota_do_colaborador(p_dp_colaborador_id text)
RETURNS bigint
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_regra public.ia_credito_regra;
  v_colab public.ia_credito_colaborador;
BEGIN
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL THEN RETURN 0; END IF;

  IF v_regra.excecoes ? p_dp_colaborador_id THEN
    RETURN COALESCE((v_regra.excecoes ->> p_dp_colaborador_id)::bigint, 0);
  END IF;

  SELECT * INTO v_colab FROM public.ia_credito_colaborador WHERE dp_colaborador_id = p_dp_colaborador_id;
  IF v_colab.tipo = 'rotina' THEN RETURN 0; END IF;
  IF v_colab.cargo IS NOT NULL AND v_regra.cota_por_cargo ? v_colab.cargo THEN
    RETURN COALESCE((v_regra.cota_por_cargo ->> v_colab.cargo)::bigint, 0);
  END IF;
  RETURN COALESCE(v_regra.cota_mensal_padrao_tokens, 0);
END;
$$;

-- Carteira ATIVA de quem pediu. Vale o id do DP; sem ele, o login; sem ele, o e-mail corporativo.
-- Pelo login também casa o e-mail confirmado: a pessoa pode ter criado o acesso depois do evento do DP.
CREATE OR REPLACE FUNCTION public.ia_credito_carteira_de(
  p_user_id uuid, p_dp_colaborador_id text, p_email text
) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT c.dp_colaborador_id
    FROM public.ia_credito_colaborador c
   WHERE c.ativo AND c.tipo = 'pessoa'
     AND CASE
           WHEN p_dp_colaborador_id IS NOT NULL THEN c.dp_colaborador_id = p_dp_colaborador_id
           WHEN p_user_id IS NOT NULL THEN c.user_id = p_user_id OR (c.user_id IS NULL AND
             lower(c.email_corporativo) = (SELECT lower(u.email) FROM auth.users u
                                            WHERE u.id = p_user_id AND u.email_confirmed_at IS NOT NULL))
           ELSE lower(c.email_corporativo) = lower(btrim(p_email))
         END
   ORDER BY (c.user_id IS NOT NULL) DESC
   LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.ia_credito_carteira_de_rotina(p_sistema text, p_funcao text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id text := 'rotina:' || lower(btrim(p_sistema)) || ':' || lower(btrim(p_funcao));
BEGIN
  INSERT INTO public.ia_credito_colaborador (dp_colaborador_id, tipo, ativo, identificado_por)
  VALUES (v_id, 'rotina', true, 'rotina')
  ON CONFLICT (dp_colaborador_id) DO NOTHING;
  RETURN v_id;
END;
$$;

-- Avisa os gestores de TI; sem nenhum, os administradores da plataforma, para o aviso não se perder.
-- O mesmo p_origem não repete aviso.
CREATE OR REPLACE FUNCTION public.ia_credito_avisar_gestor(p_assunto text, p_texto text, p_origem text)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_total integer;
BEGIN
  INSERT INTO public.notifications
    (user_id, recipient_id, subject, body, channel, source_type, source_id, priority, status)
  SELECT d.user_id, d.user_id, p_assunto, p_texto, 'in_app', 'ia_credito', p_origem, 'high', 'pending'
    FROM (
      SELECT user_id FROM public.ia_credito_papel WHERE papel = 'gestor_ti' AND revogado_em IS NULL
      UNION
      SELECT user_id FROM public.platform_admins
       WHERE NOT EXISTS (SELECT 1 FROM public.ia_credito_papel WHERE papel = 'gestor_ti' AND revogado_em IS NULL)
    ) d
   WHERE NOT EXISTS (
     SELECT 1 FROM public.notifications n
      WHERE n.user_id = d.user_id AND n.source_type = 'ia_credito' AND n.source_id = p_origem
   );
  GET DIAGNOSTICS v_total = ROW_COUNT;
  RETURN v_total;
END;
$$;

-- Quem não tem login no Fator X não recebe aqui: a resposta de ia_creditos_registrar traz 'acabou', e o
-- sistema em que a pessoa trabalha mostra.
CREATE OR REPLACE FUNCTION public.ia_credito_avisar_pessoa(p_carteira text, p_excedente bigint, p_origem text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  INSERT INTO public.notifications
    (user_id, recipient_id, subject, body, channel, source_type, source_id, priority, status)
  SELECT u.id, u.id, 'Seu crédito de IA acabou',
         'A IA volta quando o crédito renovar, no dia 1, ou quando um pedido de mais crédito for aprovado.'
         || CASE WHEN p_excedente > 0
              THEN format(' A última resposta passou %s tokens do saldo; eles saem do crédito do mês seguinte.', p_excedente)
              ELSE '' END,
         'in_app', 'ia_credito', 'acabou:' || p_origem, 'normal', 'pending'
    FROM public.ia_credito_colaborador c
    JOIN auth.users u ON u.id = c.user_id
      OR (c.user_id IS NULL AND u.email_confirmed_at IS NOT NULL AND lower(u.email) = lower(c.email_corporativo))
   WHERE c.dp_colaborador_id = p_carteira AND c.tipo = 'pessoa'
     AND NOT EXISTS (SELECT 1 FROM public.notifications n
                      WHERE n.user_id = u.id AND n.source_type = 'ia_credito' AND n.source_id = 'acabou:' || p_origem)
   LIMIT 1;
$$;

-- Mesma função da 20261215234500, aceitando o tipo 'medicao'.
CREATE OR REPLACE FUNCTION public.ia_credito_lancar(
  p_dp_colaborador_id text,
  p_tipo              text,
  p_tokens            bigint,
  p_referencia        text DEFAULT NULL,
  p_sistema_origem    text DEFAULT NULL,
  p_funcao            text DEFAULT NULL,
  p_agente_id         uuid DEFAULT NULL,
  p_modelo            text DEFAULT NULL,
  p_custo_usd         numeric DEFAULT NULL,
  p_competencia       date DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id       uuid;
  v_anterior text;
  v_hash     text;
BEGIN
  IF p_tipo NOT IN ('renovacao_mensal','venda','estorno_venda','consumo','credito_extra','ajuste','medicao') THEN
    RAISE EXCEPTION 'ia_credito_lancar: tipo invalido %', p_tipo;
  END IF;
  IF p_tokens = 0 THEN
    RAISE EXCEPTION 'ia_credito_lancar: tokens zero nao entra no extrato';
  END IF;
  -- Consumo sem competencia cai no mes corrente (o extrato e o gasto do mes
  -- dependem disso). Renovacao e venda sempre dizem a competencia.
  IF p_competencia IS NULL AND p_tipo IN ('consumo','medicao') THEN
    p_competencia := date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
  END IF;

  -- Serializa a cadeia de hash por colaborador (evita dois lacos concorrentes).
  PERFORM pg_advisory_xact_lock(hashtext('ia_credito:' || p_dp_colaborador_id));

  IF p_referencia IS NOT NULL THEN
    SELECT id INTO v_id FROM public.ia_credito_lancamento
     WHERE tipo = p_tipo AND dp_colaborador_id = p_dp_colaborador_id AND referencia = p_referencia;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  END IF;

  SELECT hash INTO v_anterior FROM public.ia_credito_lancamento
   WHERE dp_colaborador_id = p_dp_colaborador_id
   ORDER BY seq DESC LIMIT 1;

  v_hash := encode(extensions.digest(
    coalesce(v_anterior,'') || '|' || p_dp_colaborador_id || '|' || p_tipo || '|' ||
    p_tokens::text || '|' || coalesce(p_referencia,'') || '|' || coalesce(p_sistema_origem,'') || '|' ||
    coalesce(p_funcao,'') || '|' || coalesce(p_modelo,''), 'sha256'), 'hex');

  INSERT INTO public.ia_credito_lancamento (
    dp_colaborador_id, tipo, tokens, sistema_origem, funcao, agente_id,
    referencia, modelo, custo_usd, competencia, hash_anterior, hash
  ) VALUES (
    p_dp_colaborador_id, p_tipo, p_tokens, p_sistema_origem, p_funcao, p_agente_id,
    p_referencia, p_modelo, p_custo_usd, p_competencia, v_anterior, v_hash
  ) RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- ── 4. Portas: autorizar antes, registrar depois ────────────────────────────
-- Só o servidor chama (llm-gateway e a edge ia-carteira, que confere a assinatura do sistema).
CREATE OR REPLACE FUNCTION public.ia_creditos_autorizar(
  p_sistema           text,
  p_funcao            text,
  p_user_id           uuid    DEFAULT NULL,
  p_dp_colaborador_id text    DEFAULT NULL,
  p_email             text    DEFAULT NULL,
  p_rotina            boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_regra    public.ia_credito_regra;
  v_carteira text;
  v_saldo    bigint := 0;
  v_ok       boolean;
  v_motivo   text;
BEGIN
  IF COALESCE(btrim(p_sistema), '') = '' OR COALESCE(btrim(p_funcao), '') = '' THEN
    RAISE EXCEPTION 'ia_creditos_autorizar: informe sistema e função';
  END IF;

  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL OR NOT v_regra.carteira_ativa THEN
    RETURN jsonb_build_object('aplicavel', false, 'autorizado', true, 'motivo', 'carteira_desligada',
      'provedor', v_regra.provedor, 'modelo', v_regra.modelo);
  END IF;

  IF p_rotina THEN
    v_carteira := public.ia_credito_carteira_de_rotina(p_sistema, p_funcao);
  ELSE
    v_carteira := public.ia_credito_carteira_de(p_user_id, p_dp_colaborador_id, p_email);
  END IF;

  IF v_carteira IS NOT NULL THEN
    SELECT COALESCE(saldo_tokens, 0) INTO v_saldo FROM public.ia_credito_saldo WHERE dp_colaborador_id = v_carteira;
    v_saldo := COALESCE(v_saldo, 0);
  END IF;

  v_ok := NOT v_regra.bloqueia OR (v_carteira IS NOT NULL AND v_saldo > 0);
  v_motivo := CASE
    WHEN v_carteira IS NULL THEN 'sem_vinculo_dp'
    WHEN NOT v_regra.bloqueia THEN 'medindo'
    WHEN v_saldo > 0 THEN 'com_saldo'
    ELSE 'sem_credito'
  END;

  IF p_rotina AND NOT v_ok THEN
    PERFORM public.ia_credito_avisar_gestor(
      'Rotina de IA parada por falta de crédito',
      format('%s, função %s: sem saldo. Defina uma cota para ela voltar.', p_sistema, p_funcao),
      v_carteira || ':' || to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD'));
  END IF;

  RETURN jsonb_build_object(
    'aplicavel', v_regra.bloqueia,
    'autorizado', v_ok,
    'motivo', v_motivo,
    'dp_colaborador_id', v_carteira,
    'saldo_tokens', v_saldo,
    'renovacao_em', (date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date) + interval '1 month')::date,
    'provedor', v_regra.provedor,
    'modelo', v_regra.modelo
  );
END;
$$;

-- Repetir a mesma referência não cobra de novo. Consumo de quem não tem vínculo vai para a carteira
-- "rotina:<sistema>:sem_vinculo": aparece no painel em vez de sumir.
CREATE OR REPLACE FUNCTION public.ia_creditos_registrar(
  p_sistema           text,
  p_funcao            text,
  p_referencia        text,
  p_tokens            bigint,
  p_user_id           uuid    DEFAULT NULL,
  p_dp_colaborador_id text    DEFAULT NULL,
  p_email             text    DEFAULT NULL,
  p_rotina            boolean DEFAULT false,
  p_modelo            text    DEFAULT NULL,
  p_agente_id         uuid    DEFAULT NULL,
  p_custo_usd         numeric DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_regra    public.ia_credito_regra;
  v_carteira text;
  v_id       uuid;
  v_saldo    bigint;
  v_acabou   boolean;
BEGIN
  IF COALESCE(btrim(p_sistema), '') = '' OR COALESCE(btrim(p_funcao), '') = ''
     OR COALESCE(btrim(p_referencia), '') = '' THEN
    RAISE EXCEPTION 'ia_creditos_registrar: informe sistema, função e referência';
  END IF;
  IF p_tokens IS NULL OR p_tokens < 0 THEN
    RAISE EXCEPTION 'ia_creditos_registrar: tokens inválidos';
  END IF;

  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL OR NOT v_regra.carteira_ativa THEN
    RETURN jsonb_build_object('registrado', false, 'aplicavel', false, 'motivo', 'carteira_desligada');
  END IF;
  -- Áudio e imagem ainda não informam tokens: a conversão é decisão pendente do gestor.
  IF p_tokens = 0 THEN
    RETURN jsonb_build_object('registrado', false, 'aplicavel', false, 'motivo', 'sem_tokens');
  END IF;

  IF NOT p_rotina THEN
    v_carteira := public.ia_credito_carteira_de(p_user_id, p_dp_colaborador_id, p_email);
  END IF;
  IF v_carteira IS NULL THEN
    v_carteira := public.ia_credito_carteira_de_rotina(
      p_sistema, CASE WHEN p_rotina THEN p_funcao ELSE 'sem_vinculo' END);
  END IF;

  v_id := public.ia_credito_lancar(
    v_carteira, CASE WHEN v_regra.bloqueia THEN 'consumo' ELSE 'medicao' END, -p_tokens,
    lower(btrim(p_sistema)) || ':' || btrim(p_referencia), lower(btrim(p_sistema)), p_funcao,
    p_agente_id, p_modelo, p_custo_usd, NULL);

  SELECT COALESCE(saldo_tokens, 0) INTO v_saldo FROM public.ia_credito_saldo WHERE dp_colaborador_id = v_carteira;
  -- A última chamada pode passar do saldo: o excedente sai da cota do mês seguinte, e a pessoa é avisada.
  v_acabou := v_regra.bloqueia AND v_saldo <= 0;
  IF v_acabou AND v_saldo + p_tokens > 0 THEN
    PERFORM public.ia_credito_avisar_pessoa(v_carteira, -v_saldo, v_id::text);
  END IF;
  RETURN jsonb_build_object('registrado', true, 'aplicavel', v_regra.bloqueia, 'lancamento_id', v_id,
    'dp_colaborador_id', v_carteira, 'saldo_tokens', v_saldo, 'acabou', v_acabou);
END;
$$;

-- As duas portas antigas, por login, continuam com o mesmo nome e passam a usar a regra nova.
CREATE OR REPLACE FUNCTION public.ia_credito_portao(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.ia_credito_autorizado(p_user_id) THEN
    RAISE EXCEPTION 'ia_credito_portao: sem permissao para a carteira de outro colaborador'
      USING ERRCODE = '42501';
  END IF;
  RETURN public.ia_creditos_autorizar('fator_x', 'llm-gateway', p_user_id);
END;
$$;

-- Só o servidor registra consumo.
CREATE OR REPLACE FUNCTION public.ia_creditos_consumir(
  p_user_id         uuid,
  p_tokens          bigint,
  p_referencia      text,
  p_sistema_origem  text DEFAULT NULL,
  p_funcao          text DEFAULT NULL,
  p_agente_id       uuid DEFAULT NULL,
  p_modelo          text DEFAULT NULL,
  p_custo_usd       numeric DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RETURN jsonb_build_object('registrado', false, 'aplicavel', false, 'motivo', 'so_servidor');
  END IF;
  RETURN public.ia_creditos_registrar(
    COALESCE(p_sistema_origem, 'fator_x'), COALESCE(p_funcao, 'external'), p_referencia, p_tokens,
    p_user_id, NULL, NULL, p_user_id IS NULL, p_modelo, p_agente_id, p_custo_usd);
END;
$$;

-- ── 5. Renovação, regra e pedido extra ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.ia_creditos_renovar_mensal(p_competencia date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_regra     public.ia_credito_regra;
  v_compet    date;
  v_id        text;
  v_cota      bigint;
  v_saldo     bigint;
  v_credito   bigint;
  v_count     int := 0;
  v_ignorados int := 0;
BEGIN
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL OR NOT v_regra.carteira_ativa THEN
    RETURN jsonb_build_object('aplicado', false, 'motivo', 'carteira_desligada');
  END IF;
  IF NOT v_regra.bloqueia THEN
    RETURN jsonb_build_object('aplicado', false, 'motivo', 'medindo');
  END IF;

  v_compet := date_trunc('month', COALESCE(p_competencia, (now() AT TIME ZONE 'America/Sao_Paulo')::date))::date;

  FOR v_id IN
    SELECT dp_colaborador_id FROM public.ia_credito_colaborador WHERE ativo ORDER BY dp_colaborador_id
  LOOP
    v_cota := public.ia_credito_cota_do_colaborador(v_id);
    IF v_cota <= 0 OR EXISTS (
      SELECT 1 FROM public.ia_credito_lancamento
       WHERE dp_colaborador_id = v_id AND tipo = 'renovacao_mensal' AND competencia = v_compet
    ) THEN
      v_ignorados := v_ignorados + 1;
      CONTINUE;
    END IF;

    v_credito := v_cota;
    IF v_regra.teto_acumulo_tokens IS NOT NULL THEN
      SELECT saldo_tokens INTO v_saldo FROM public.ia_credito_saldo WHERE dp_colaborador_id = v_id;
      v_credito := LEAST(v_cota, v_regra.teto_acumulo_tokens - COALESCE(v_saldo, 0));
    END IF;
    IF v_credito <= 0 THEN
      v_ignorados := v_ignorados + 1;
      CONTINUE;
    END IF;

    PERFORM public.ia_credito_lancar(
      v_id, 'renovacao_mensal', v_credito, 'renovacao:' || v_compet::text,
      'fator_x', 'ia_creditos_renovar_mensal', NULL, NULL, NULL, v_compet);
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('aplicado', true, 'competencia', v_compet,
    'renovados', v_count, 'ignorados', v_ignorados);
END;
$$;

CREATE OR REPLACE FUNCTION public.ia_credito_mapa_de_cotas_valido(p_mapa jsonb)
RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT CASE WHEN jsonb_typeof(p_mapa) = 'object' THEN NOT EXISTS (
    SELECT 1 FROM jsonb_each(p_mapa) e
     WHERE jsonb_typeof(e.value) <> 'number' OR (e.value #>> '{}') !~ '^\d{1,15}$'
  ) ELSE false END;
$$;

-- Campo ausente = não mexer (nunca "zerar"). gestor_venda só muda os três campos da venda.
-- regra_base_id, quando vem, impede gravar por cima da mudança de outra pessoa.
CREATE OR REPLACE FUNCTION public.ia_creditos_salvar_regra(p_regra jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_atual public.ia_credito_regra;
  v_nova  public.ia_credito_regra;
  v_ti    boolean := public.ia_credito_tem_papel('gestor_ti');
BEGIN
  IF NOT v_ti AND NOT public.ia_credito_tem_papel('gestor_venda') THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: exige gestor da carteira de IA' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(btrim(p_regra->>'motivo'), '') = '' THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: informe o motivo da mudanca (historico append-only)';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('ia_credito_regra'));
  SELECT * INTO v_atual FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF p_regra ? 'regra_base_id' AND (p_regra->>'regra_base_id') IS DISTINCT FROM v_atual.id::text THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: a regra mudou enquanto voce editava; recarregue' USING ERRCODE = '40001';
  END IF;

  v_nova := v_atual;
  IF p_regra ? 'carteira_ativa' THEN v_nova.carteira_ativa := COALESCE((p_regra->>'carteira_ativa')::boolean, false); END IF;
  IF p_regra ? 'bloqueia' THEN v_nova.bloqueia := COALESCE((p_regra->>'bloqueia')::boolean, false); END IF;
  IF p_regra ? 'cota_mensal_padrao_tokens' THEN v_nova.cota_mensal_padrao_tokens := COALESCE((p_regra->>'cota_mensal_padrao_tokens')::bigint, 0); END IF;
  IF p_regra ? 'cota_por_cargo' THEN v_nova.cota_por_cargo := p_regra->'cota_por_cargo'; END IF;
  IF p_regra ? 'excecoes' THEN v_nova.excecoes := p_regra->'excecoes'; END IF;
  IF p_regra ? 'venda_x_reais' THEN v_nova.venda_x_reais := COALESCE((p_regra->>'venda_x_reais')::numeric, 0); END IF;
  IF p_regra ? 'venda_closer_tokens' THEN v_nova.venda_closer_tokens := COALESCE((p_regra->>'venda_closer_tokens')::bigint, 0); END IF;
  IF p_regra ? 'venda_sdr_tokens' THEN v_nova.venda_sdr_tokens := COALESCE((p_regra->>'venda_sdr_tokens')::bigint, 0); END IF;
  IF p_regra ? 'provedor' THEN v_nova.provedor := NULLIF(lower(btrim(p_regra->>'provedor')), ''); END IF;
  IF p_regra ? 'modelo' THEN v_nova.modelo := NULLIF(btrim(p_regra->>'modelo'), ''); END IF;
  IF p_regra ? 'teto_acumulo_tokens' THEN v_nova.teto_acumulo_tokens := NULLIF(p_regra->>'teto_acumulo_tokens', '')::bigint; END IF;

  IF NOT public.ia_credito_mapa_de_cotas_valido(v_nova.cota_por_cargo)
     OR NOT public.ia_credito_mapa_de_cotas_valido(v_nova.excecoes) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: cota por cargo e por pessoa precisa ser numero inteiro, zero ou mais';
  END IF;

  IF (v_nova.provedor IS NULL) <> (v_nova.modelo IS NULL) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: escolha provedor e modelo juntos, ou deixe os dois em branco';
  END IF;
  IF v_nova.provedor NOT IN ('deepseek', 'openrouter', 'openai', 'anthropic', 'google', 'huggingface', 'hermes') THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: provedor desconhecido. Use deepseek, openrouter, openai, anthropic, google, huggingface ou hermes';
  END IF;
  -- Veto do dono por custo: do DeepSeek, só o Flash.
  IF v_nova.modelo ~* 'deepseek' AND v_nova.modelo ~* '(pro|reasoner|r1)' THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: do DeepSeek só o Flash é permitido';
  END IF;

  IF NOT v_ti AND (v_nova.carteira_ativa, v_nova.bloqueia, v_nova.cota_mensal_padrao_tokens, v_nova.cota_por_cargo,
                   v_nova.excecoes, v_nova.provedor, v_nova.modelo, v_nova.teto_acumulo_tokens)
     IS DISTINCT FROM (v_atual.carteira_ativa, v_atual.bloqueia, v_atual.cota_mensal_padrao_tokens, v_atual.cota_por_cargo,
                   v_atual.excecoes, v_atual.provedor, v_atual.modelo, v_atual.teto_acumulo_tokens) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: seu papel so altera a regra de venda' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.ia_credito_regra (
    carteira_ativa, bloqueia, cota_mensal_padrao_tokens, cota_por_cargo, excecoes,
    venda_x_reais, venda_closer_tokens, venda_sdr_tokens,
    provedor, modelo, teto_acumulo_tokens, criado_por, criado_em, motivo
  ) VALUES (
    v_nova.carteira_ativa, v_nova.bloqueia, v_nova.cota_mensal_padrao_tokens, v_nova.cota_por_cargo, v_nova.excecoes,
    v_nova.venda_x_reais, v_nova.venda_closer_tokens, v_nova.venda_sdr_tokens,
    v_nova.provedor, v_nova.modelo, v_nova.teto_acumulo_tokens, auth.uid(), clock_timestamp(), btrim(p_regra->>'motivo')
  ) RETURNING * INTO v_nova;

  -- Ligou no meio do mês: quem tem cota recebe a do mês agora, em vez de parar até o dia 1.
  IF v_nova.carteira_ativa AND v_nova.bloqueia THEN
    PERFORM public.ia_creditos_renovar_mensal();
  END IF;
  RETURN jsonb_build_object('regra_id', v_nova.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.ia_creditos_pedir_extra(p_tokens bigint, p_motivo text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_carteira text;
  v_email    text;
  v_id       uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: sem sessao' USING ERRCODE = '42501';
  END IF;
  IF p_tokens IS NULL OR p_tokens <= 0 THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: informe tokens positivos';
  END IF;
  IF COALESCE(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: informe o motivo';
  END IF;

  v_carteira := public.ia_credito_carteira_de(auth.uid(), NULL, NULL);
  IF v_carteira IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: colaborador sem vinculo com o DP' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('ia_credito_pedido:' || v_carteira));
  IF EXISTS (SELECT 1 FROM public.ia_credito_pedido_extra
              WHERE dp_colaborador_id = v_carteira AND situacao = 'pendente') THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: voce ja tem um pedido aguardando resposta';
  END IF;

  INSERT INTO public.ia_credito_pedido_extra (dp_colaborador_id, tokens_solicitados, motivo)
  VALUES (v_carteira, p_tokens, btrim(p_motivo))
  RETURNING id INTO v_id;

  SELECT email_corporativo INTO v_email FROM public.ia_credito_colaborador WHERE dp_colaborador_id = v_carteira;
  PERFORM public.ia_credito_avisar_gestor(
    'Pedido de mais crédito de IA',
    format('%s pediu %s tokens. Motivo: %s', COALESCE(v_email, v_carteira), p_tokens, left(btrim(p_motivo), 300)),
    'pedido:' || v_id::text);
  RETURN v_id;
END;
$$;

-- Decide o gestor_ti. O pedido do próprio gestor_ti é decidido por outro gestor_ti ou pelo administrador
-- da plataforma: ninguém aprova o próprio pedido.
CREATE OR REPLACE FUNCTION public.ia_creditos_decidir_pedido(p_pedido_id uuid, p_aprovar boolean, p_motivo text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_pedido  public.ia_credito_pedido_extra;
  v_dono    uuid;
  v_dono_ti boolean;
  v_lanc    uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.ia_credito_tem_papel('gestor_ti') OR public.is_platform_admin(auth.uid())) THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: exige gestor de TI da carteira' USING ERRCODE = '42501';
  END IF;
  IF p_aprovar IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: diga se aprova ou recusa';
  END IF;

  SELECT * INTO v_pedido FROM public.ia_credito_pedido_extra WHERE id = p_pedido_id FOR UPDATE;
  IF v_pedido.id IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: pedido % nao encontrado', p_pedido_id;
  END IF;

  SELECT u.id INTO v_dono FROM public.ia_credito_colaborador c
    JOIN auth.users u ON u.id = c.user_id
      OR (c.user_id IS NULL AND lower(u.email) = lower(c.email_corporativo))
   WHERE c.dp_colaborador_id = v_pedido.dp_colaborador_id LIMIT 1;
  IF v_dono = auth.uid() THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: outra pessoa precisa decidir o seu pedido' USING ERRCODE = '42501';
  END IF;
  v_dono_ti := EXISTS (SELECT 1 FROM public.ia_credito_papel
                        WHERE user_id = v_dono AND papel = 'gestor_ti' AND revogado_em IS NULL);
  IF NOT public.ia_credito_tem_papel('gestor_ti') AND NOT v_dono_ti THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: exige gestor de TI da carteira' USING ERRCODE = '42501';
  END IF;

  IF v_pedido.situacao <> 'pendente' THEN
    RETURN jsonb_build_object('pedido_id', v_pedido.id, 'situacao', v_pedido.situacao, 'ja_decidido', true);
  END IF;

  IF p_aprovar THEN
    v_lanc := public.ia_credito_lancar(
      v_pedido.dp_colaborador_id, 'credito_extra', v_pedido.tokens_solicitados,
      'pedido:' || v_pedido.id::text, 'fator_x', 'ia_creditos_decidir_pedido');
  END IF;

  UPDATE public.ia_credito_pedido_extra
     SET situacao = CASE WHEN p_aprovar THEN 'aprovado' ELSE 'recusado' END,
         decidido_por = auth.uid(), decidido_em = now(), decisao_motivo = p_motivo, lancamento_id = v_lanc
   WHERE id = p_pedido_id;

  RETURN jsonb_build_object('pedido_id', p_pedido_id, 'situacao',
    CASE WHEN p_aprovar THEN 'aprovado' ELSE 'recusado' END, 'lancamento_id', v_lanc);
END;
$$;

-- ── 6. Eventos do kit ───────────────────────────────────────────────────────
-- p_evento = {evento_id, tipo, ids, dados}, como chega em evento_inbox.
CREATE OR REPLACE FUNCTION public.ia_creditos_processar_evento(p_evento jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_evento_id text  := p_evento->>'evento_id';
  v_tipo      text  := p_evento->>'tipo';
  v_ids       jsonb := COALESCE(p_evento->'ids', '{}'::jsonb);
  v_dados     jsonb := COALESCE(p_evento->'dados', '{}'::jsonb);
  v_regra     public.ia_credito_regra;
  v_efeito    jsonb := '{}'::jsonb;
  -- colaborador
  v_dp_id  text;
  v_email  text;
  v_ativo  boolean;
  v_em     timestamptz;
  v_atual  public.ia_credito_colaborador;
  v_user   uuid;
  -- pedido
  v_pedido   text;
  v_item     text;
  v_valor    numeric;
  v_itens    jsonb;
  v_base     numeric;
  v_cancelado numeric;
  v_tokens   bigint;
  v_creditos jsonb := '{}'::jsonb;
  v_estornos jsonb := '{}'::jsonb;
  v_venda    jsonb;
  v_ultimo   boolean;
  v_saldo    bigint;
  r          record;
BEGIN
  IF v_evento_id IS NULL OR v_tipo IS NULL THEN
    RETURN jsonb_build_object('processado', false, 'motivo', 'evento sem id ou tipo');
  END IF;
  IF EXISTS (SELECT 1 FROM public.ia_credito_evento_processado WHERE evento_id = v_evento_id) THEN
    RETURN jsonb_build_object('processado', false, 'motivo', 'evento_ja_processado');
  END IF;

  IF v_tipo LIKE 'colaborador.%' THEN
    v_dp_id := COALESCE(v_ids->>'dp_colaborador_id', v_dados->>'colaborador_id');
    IF COALESCE(v_dp_id, '') = '' OR v_dp_id LIKE 'rotina:%' THEN
      RETURN jsonb_build_object('processado', false, 'motivo', 'colaborador sem id');
    END IF;
    v_email := NULLIF(lower(btrim(v_dados->>'email_corporativo')), '');
    v_ativo := v_tipo <> 'colaborador.desligado' AND COALESCE((v_dados->>'ativo')::boolean, true);
    v_em    := (v_dados->>'atualizado_em')::timestamptz;

    PERFORM pg_advisory_xact_lock(hashtext('ia_credito_vinculo'));
    SELECT * INTO v_atual FROM public.ia_credito_colaborador WHERE dp_colaborador_id = v_dp_id;
    IF v_atual.dp_atualizado_em > v_em THEN
      -- Evento atrasado não religa quem já foi desligado.
      v_efeito := jsonb_build_object('colaborador_id', v_dp_id, 'ignorado', 'evento_mais_antigo');
    ELSE
      SELECT id INTO v_user FROM auth.users
       WHERE lower(email) = v_email AND email_confirmed_at IS NOT NULL LIMIT 1;
      -- Recontratado com cadastro novo: login e e-mail passam para o registro ativo.
      IF v_ativo THEN
        UPDATE public.ia_credito_colaborador
           SET user_id = CASE WHEN user_id = v_user THEN NULL ELSE user_id END,
               email_corporativo = CASE WHEN lower(email_corporativo) = v_email THEN NULL ELSE email_corporativo END,
               atualizado_em = now()
         WHERE dp_colaborador_id <> v_dp_id AND (user_id = v_user OR lower(email_corporativo) = v_email);
      ELSIF EXISTS (SELECT 1 FROM public.ia_credito_colaborador
                     WHERE user_id = v_user AND dp_colaborador_id <> v_dp_id) THEN
        v_user := NULL;
      END IF;

      INSERT INTO public.ia_credito_colaborador AS c (
        dp_colaborador_id, user_id, email_corporativo, cargo, ativo, origem_evento_id, identificado_por, dp_atualizado_em
      ) VALUES (v_dp_id, v_user, v_email, v_dados->>'cargo', v_ativo, v_evento_id, 'evento_email', v_em)
      ON CONFLICT (dp_colaborador_id) DO UPDATE SET
        user_id = COALESCE(EXCLUDED.user_id, c.user_id),
        email_corporativo = COALESCE(EXCLUDED.email_corporativo, c.email_corporativo),
        cargo = COALESCE(EXCLUDED.cargo, c.cargo),
        ativo = EXCLUDED.ativo,
        origem_evento_id = EXCLUDED.origem_evento_id,
        identificado_por = 'evento_email',
        dp_atualizado_em = COALESCE(EXCLUDED.dp_atualizado_em, c.dp_atualizado_em),
        atualizado_em = now();
      v_efeito := jsonb_build_object('colaborador_id', v_dp_id, 'com_login', v_user IS NOT NULL, 'ativo', v_ativo);
    END IF;

  ELSIF v_tipo = 'pedido.formalizado' THEN
    v_pedido := v_ids->>'champions_pedido_id';
    SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
    IF v_pedido IS NULL THEN
      v_efeito := jsonb_build_object('credito', 'pedido_sem_id');
    ELSIF NOT (COALESCE(v_regra.carteira_ativa, false) AND v_regra.bloqueia) THEN
      v_efeito := jsonb_build_object('credito', 'carteira_nao_vale', 'pedido_id', v_pedido);
    ELSE
      PERFORM pg_advisory_xact_lock(hashtext('ia_credito_venda:' || v_pedido));
      -- Mesma base da comissão (DD-21): a venda sem o frete. valor_total do contrato já traz o frete cobrado.
      v_valor := GREATEST(COALESCE((v_dados->>'valor_total')::numeric, 0)
                        - COALESCE((v_dados->>'valor_frete')::numeric, 0), 0);
      SELECT COALESCE(jsonb_object_agg(i->>'champions_item_id',
               COALESCE((i->>'valor_total')::numeric, (i->>'quantidade')::numeric * (i->>'valor_unitario')::numeric, 0)), '{}'::jsonb)
        INTO v_itens
        FROM jsonb_array_elements(COALESCE(v_dados->'itens', '[]'::jsonb)) i
       WHERE i->>'champions_item_id' IS NOT NULL;
      SELECT COALESCE(sum(value::numeric), 0) INTO v_base FROM jsonb_each_text(v_itens);
      -- Cancelamento que chegou antes da formalização: o item já sai sem crédito.
      SELECT COALESCE(sum(value::numeric), 0) INTO v_cancelado FROM jsonb_each_text(v_itens) i
       WHERE EXISTS (SELECT 1 FROM public.ia_credito_evento_processado p
                      WHERE p.tipo = 'pedido.cancelado' AND p.efeito->>'pedido_id' = v_pedido
                        AND p.efeito->>'item_id' = i.key AND p.efeito ? 'estornos');
      IF v_cancelado > 0 THEN
        v_valor := v_valor * (v_base - v_cancelado) / v_base;
        SELECT COALESCE(jsonb_object_agg(i.key, i.value), '{}'::jsonb) INTO v_itens FROM jsonb_each(v_itens) i
         WHERE NOT EXISTS (SELECT 1 FROM public.ia_credito_evento_processado p
                            WHERE p.tipo = 'pedido.cancelado' AND p.efeito->>'pedido_id' = v_pedido
                              AND p.efeito->>'item_id' = i.key AND p.efeito ? 'estornos');
        v_base := v_base - v_cancelado;
      END IF;

      FOR r IN SELECT * FROM (VALUES
          ('closer', v_ids->>'dp_colaborador_id',     v_regra.venda_closer_tokens),
          ('sdr',    v_ids->>'dp_sdr_colaborador_id', v_regra.venda_sdr_tokens)) AS t(papel, pessoa, tokens)
      LOOP
        CONTINUE WHEN COALESCE(r.pessoa, '') = '' OR r.pessoa LIKE 'rotina:%' OR r.tokens <= 0 OR v_regra.venda_x_reais <= 0;
        v_tokens := floor(v_valor / v_regra.venda_x_reais * r.tokens)::bigint;
        CONTINUE WHEN v_tokens <= 0;
        -- O crédito é da pessoa mesmo que o evento dela ainda não tenha chegado do DP.
        INSERT INTO public.ia_credito_colaborador (dp_colaborador_id, identificado_por, origem_evento_id)
        VALUES (r.pessoa, 'evento_venda', v_evento_id) ON CONFLICT (dp_colaborador_id) DO NOTHING;
        PERFORM public.ia_credito_lancar(
          r.pessoa, 'venda', v_tokens, 'venda:' || v_pedido || ':' || r.papel, 'fator_x',
          'ia_creditos_processar_evento', NULL, NULL, NULL,
          date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date);
        v_creditos := v_creditos || jsonb_build_object(r.papel, jsonb_build_object('pessoa', r.pessoa, 'tokens', v_tokens));
      END LOOP;
      v_efeito := jsonb_build_object('pedido_id', v_pedido, 'valor', v_valor, 'itens', v_itens,
        'base_itens', v_base, 'creditos', v_creditos);
    END IF;

  ELSIF v_tipo = 'pedido.cancelado' THEN
    v_pedido := v_ids->>'champions_pedido_id';
    v_item   := v_ids->>'champions_item_id';
    IF jsonb_typeof(v_dados->'alterado_para') = 'object' THEN
      v_efeito := jsonb_build_object('pedido_id', v_pedido, 'item_id', v_item, 'estorno', 'alteracao_nao_estorna');
    ELSE
      PERFORM pg_advisory_xact_lock(hashtext('ia_credito_venda:' || v_pedido));
      SELECT efeito INTO v_venda FROM public.ia_credito_evento_processado
       WHERE tipo = 'pedido.formalizado' AND efeito->>'pedido_id' = v_pedido AND efeito ? 'creditos'
       ORDER BY processado_em LIMIT 1;

      -- Último item que restava (ou pedido sem detalhe de itens): estorna tudo o que falta.
      v_ultimo := v_venda IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM jsonb_object_keys(v_venda->'itens') k
         WHERE k IS DISTINCT FROM v_item AND NOT EXISTS (
           SELECT 1 FROM public.ia_credito_evento_processado p
            WHERE p.tipo = 'pedido.cancelado' AND p.efeito->>'pedido_id' = v_pedido
              AND p.efeito->>'item_id' = k AND p.efeito ? 'estornos'));

      FOR r IN
        SELECT key AS papel, value->>'pessoa' AS pessoa, (value->>'tokens')::bigint AS tokens
          FROM jsonb_each(COALESCE(v_venda->'creditos', '{}'::jsonb))
      LOOP
        SELECT r.tokens - COALESCE(sum((p.efeito->'estornos'->r.papel->>'devido')::bigint), 0) INTO v_tokens
          FROM public.ia_credito_evento_processado p
         WHERE p.tipo = 'pedido.cancelado' AND p.efeito->>'pedido_id' = v_pedido;
        IF NOT v_ultimo THEN
          v_tokens := LEAST(v_tokens, CASE WHEN (v_venda->>'base_itens')::numeric > 0
            THEN floor(r.tokens * COALESCE((v_venda->'itens'->>v_item)::numeric, 0) / (v_venda->>'base_itens')::numeric)::bigint
            ELSE 0 END);
        END IF;
        CONTINUE WHEN v_tokens <= 0;

        -- Só sai do saldo que existe. O que já foi gasto é perdoado: não vira dívida.
        PERFORM pg_advisory_xact_lock(hashtext('ia_credito:' || r.pessoa));
        SELECT GREATEST(COALESCE(sum(tokens) FILTER (WHERE tipo <> 'medicao'), 0), 0)::bigint INTO v_saldo
          FROM public.ia_credito_lancamento WHERE dp_colaborador_id = r.pessoa;
        v_saldo := LEAST(v_saldo, v_tokens);
        IF v_saldo > 0 THEN
          PERFORM public.ia_credito_lancar(
            r.pessoa, 'estorno_venda', -v_saldo, 'estorno:' || v_pedido || ':' || COALESCE(v_item, 'pedido') || ':' || r.papel,
            'fator_x', 'ia_creditos_processar_evento', NULL, NULL, NULL,
            date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date);
        END IF;
        v_estornos := v_estornos || jsonb_build_object(r.papel,
          jsonb_build_object('devido', v_tokens, 'estornado', v_saldo, 'perdoado', v_tokens - v_saldo));
      END LOOP;
      v_efeito := jsonb_build_object('pedido_id', v_pedido, 'item_id', v_item, 'estornos', v_estornos);
    END IF;

  ELSE
    RETURN jsonb_build_object('processado', false, 'motivo', 'tipo_sem_efeito');
  END IF;

  INSERT INTO public.ia_credito_evento_processado (evento_id, tipo, efeito)
  VALUES (v_evento_id, v_tipo, v_efeito)
  ON CONFLICT (evento_id) DO NOTHING;
  RETURN jsonb_build_object('processado', true, 'efeito', v_efeito);
END;
$$;

-- Lê só os tipos que são da carteira: os outros ficam na caixa para quem os consome. Evento com erro
-- não trava a fila: fica por processar e aparece em 'falhas'.
CREATE OR REPLACE FUNCTION public.ia_creditos_processar_inbox(p_limite int DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_total  int := 0;
  v_falhas int := 0;
  r record;
BEGIN
  FOR r IN
    SELECT evento_id, tipo, ids, dados FROM public.evento_inbox
     WHERE processado_em IS NULL
       AND (tipo LIKE 'colaborador.%' OR tipo IN ('pedido.formalizado', 'pedido.cancelado'))
     ORDER BY COALESCE(ocorrido_em, recebido_em), recebido_em
     LIMIT COALESCE(p_limite, 100)
     FOR UPDATE SKIP LOCKED
  LOOP
    BEGIN
      PERFORM public.ia_creditos_processar_evento(
        jsonb_build_object('evento_id', r.evento_id, 'tipo', r.tipo, 'ids', r.ids, 'dados', r.dados));
      UPDATE public.evento_inbox SET processado_em = now() WHERE evento_id = r.evento_id;
      v_total := v_total + 1;
    EXCEPTION WHEN OTHERS THEN
      v_falhas := v_falhas + 1;
      RAISE WARNING 'ia_creditos_processar_inbox: evento % (%): %', r.evento_id, r.tipo, SQLERRM;
    END;
  END LOOP;
  RETURN jsonb_build_object('processados', v_total, 'falhas', v_falhas);
END;
$$;

-- ── 7. Telas ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.ia_creditos_meus()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_colab  public.ia_credito_colaborador;
  v_regra  public.ia_credito_regra;
  v_compet date := date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_meus: sem sessao' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_colab FROM public.ia_credito_colaborador
   WHERE dp_colaborador_id = public.ia_credito_carteira_de(auth.uid(), NULL, NULL);
  IF v_colab.dp_colaborador_id IS NULL THEN
    RETURN jsonb_build_object('vinculado', false, 'motivo', 'sem_vinculo_dp');
  END IF;
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;

  RETURN jsonb_build_object(
    'vinculado', true,
    'carteira_ativa', COALESCE(v_regra.carteira_ativa, false),
    'bloqueia', COALESCE(v_regra.bloqueia, false),
    'dp_colaborador_id', v_colab.dp_colaborador_id,
    'cargo', v_colab.cargo,
    'email_corporativo', v_colab.email_corporativo,
    'saldo_tokens', COALESCE((SELECT saldo_tokens FROM public.ia_credito_saldo
                               WHERE dp_colaborador_id = v_colab.dp_colaborador_id), 0),
    'cota_mensal', public.ia_credito_cota_do_colaborador(v_colab.dp_colaborador_id),
    'gasto_mes', COALESCE((SELECT sum(-tokens) FROM public.ia_credito_lancamento
                            WHERE dp_colaborador_id = v_colab.dp_colaborador_id
                              AND tipo IN ('consumo', 'medicao') AND competencia = v_compet), 0),
    'competencia', v_compet,
    'renovacao_em', (v_compet + interval '1 month')::date,
    'provedor', v_regra.provedor,
    'modelo', v_regra.modelo,
    'por_sistema', COALESCE((SELECT jsonb_object_agg(sistema, total) FROM (
        SELECT COALESCE(sistema_origem, '(sem sistema)') AS sistema, sum(-tokens)::bigint AS total
          FROM public.ia_credito_lancamento
         WHERE dp_colaborador_id = v_colab.dp_colaborador_id
           AND tipo IN ('consumo', 'medicao') AND competencia = v_compet
         GROUP BY 1) g), '{}'::jsonb),
    'extrato', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'tipo', tipo, 'tokens', tokens, 'quando', criado_em, 'sistema', sistema_origem,
        'funcao', funcao, 'modelo', modelo, 'referencia', referencia) ORDER BY seq DESC)
        FROM (SELECT * FROM public.ia_credito_lancamento
               WHERE dp_colaborador_id = v_colab.dp_colaborador_id ORDER BY seq DESC LIMIT 50) t), '[]'::jsonb),
    'pedidos', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', id, 'tokens', tokens_solicitados, 'motivo', motivo, 'situacao', situacao, 'criado_em', criado_em,
        'decidido_em', decidido_em, 'decisao_motivo', decisao_motivo) ORDER BY criado_em DESC)
        FROM (SELECT * FROM public.ia_credito_pedido_extra
               WHERE dp_colaborador_id = v_colab.dp_colaborador_id ORDER BY criado_em DESC LIMIT 20) p), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ia_creditos_painel()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_regra  public.ia_credito_regra;
  v_compet date := date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
BEGIN
  IF NOT public.ia_credito_ve_painel() THEN
    RAISE EXCEPTION 'ia_creditos_painel: exige gestor da carteira ou administrador' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;

  RETURN jsonb_build_object(
    'regra', (to_jsonb(v_regra) - 'criado_por' - 'motivo'),
    'competencia', v_compet,
    'meus_papeis', jsonb_build_object(
      'gestor_ti', public.ia_credito_tem_papel('gestor_ti'),
      'gestor_venda', public.ia_credito_tem_papel('gestor_venda'),
      'concede_papel', public.is_platform_admin(auth.uid())),
    'papeis', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'email', u.email, 'papel', p.papel, 'concedido_em', p.concedido_em, 'motivo', p.motivo,
        'revogado_em', p.revogado_em) ORDER BY p.concedido_em DESC)
        FROM public.ia_credito_papel p JOIN auth.users u ON u.id = p.user_id), '[]'::jsonb),
    'colaboradores', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'dp_colaborador_id', c.dp_colaborador_id, 'tipo', c.tipo, 'email', c.email_corporativo, 'cargo', c.cargo,
        'ativo', c.ativo, 'vinculado', c.user_id IS NOT NULL,
        'cota', public.ia_credito_cota_do_colaborador(c.dp_colaborador_id),
        'saldo', COALESCE(s.saldo_tokens, 0),
        'gasto_mes', COALESCE((SELECT sum(-l.tokens) FROM public.ia_credito_lancamento l
                                WHERE l.dp_colaborador_id = c.dp_colaborador_id
                                  AND l.tipo IN ('consumo', 'medicao') AND l.competencia = v_compet), 0)
      ) ORDER BY c.tipo, c.cargo, COALESCE(c.email_corporativo, c.dp_colaborador_id))
        FROM public.ia_credito_colaborador c
        LEFT JOIN public.ia_credito_saldo s ON s.dp_colaborador_id = c.dp_colaborador_id), '[]'::jsonb),
    'pedidos', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'dp_colaborador_id', p.dp_colaborador_id, 'email', c.email_corporativo,
        'tokens', p.tokens_solicitados, 'motivo', p.motivo, 'situacao', p.situacao,
        'criado_em', p.criado_em, 'decidido_em', p.decidido_em, 'decisao_motivo', p.decisao_motivo,
        'decidido_por', (SELECT email FROM auth.users WHERE id = p.decidido_por)) ORDER BY p.criado_em DESC)
        FROM public.ia_credito_pedido_extra p
        JOIN public.ia_credito_colaborador c ON c.dp_colaborador_id = p.dp_colaborador_id), '[]'::jsonb),
    -- Quem, quando, antes e depois: 'antes' traz só os campos que a mudança alterou.
    'historico_regras', COALESCE((SELECT jsonb_agg(
        (h.linha - 'criado_por') || jsonb_build_object(
          'por', (SELECT email FROM auth.users WHERE id = (h.linha->>'criado_por')::uuid),
          'antes', (SELECT jsonb_object_agg(a.key, a.value) FROM jsonb_each(h.anterior) a
                     WHERE a.key NOT IN ('id', 'criado_em', 'criado_por', 'motivo')
                       AND a.value IS DISTINCT FROM h.linha->a.key)) ORDER BY h.criado_em DESC)
        FROM (SELECT g.criado_em, to_jsonb(g) AS linha, lag(to_jsonb(g)) OVER (ORDER BY g.criado_em) AS anterior
                FROM public.ia_credito_regra g ORDER BY g.criado_em DESC LIMIT 20) h), '[]'::jsonb)
  );
END;
$$;

-- ── 8. Quem pode chamar ─────────────────────────────────────────────────────
-- O padrão do Supabase dá EXECUTE a anon e authenticated em função nova: tirar e conceder um a um.
REVOKE ALL ON FUNCTION
  public.ia_credito_tem_papel(text),
  public.ia_credito_ve_painel(),
  public.ia_creditos_definir_papel(text, text, boolean, text),
  public.ia_credito_cota_do_colaborador(text),
  public.ia_credito_carteira_de(uuid, text, text),
  public.ia_credito_carteira_de_rotina(text, text),
  public.ia_credito_avisar_gestor(text, text, text),
  public.ia_credito_avisar_pessoa(text, bigint, text),
  public.ia_creditos_autorizar(text, text, uuid, text, text, boolean),
  public.ia_creditos_registrar(text, text, text, bigint, uuid, text, text, boolean, text, uuid, numeric),
  public.ia_credito_portao(uuid),
  public.ia_creditos_consumir(uuid, bigint, text, text, text, uuid, text, numeric),
  public.ia_creditos_renovar_mensal(date),
  public.ia_credito_mapa_de_cotas_valido(jsonb),
  public.ia_creditos_salvar_regra(jsonb),
  public.ia_creditos_pedir_extra(bigint, text),
  public.ia_creditos_decidir_pedido(uuid, boolean, text),
  public.ia_creditos_processar_evento(jsonb),
  public.ia_creditos_processar_inbox(int),
  public.ia_creditos_meus(),
  public.ia_creditos_painel()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.ia_credito_tem_papel(text),
  public.ia_credito_ve_painel(),
  public.ia_creditos_definir_papel(text, text, boolean, text),
  public.ia_credito_portao(uuid),
  public.ia_creditos_consumir(uuid, bigint, text, text, text, uuid, text, numeric),
  public.ia_creditos_salvar_regra(jsonb),
  public.ia_creditos_pedir_extra(bigint, text),
  public.ia_creditos_decidir_pedido(uuid, boolean, text),
  public.ia_creditos_meus(),
  public.ia_creditos_painel()
TO authenticated;

GRANT EXECUTE ON FUNCTION
  public.ia_credito_cota_do_colaborador(text),
  public.ia_creditos_autorizar(text, text, uuid, text, text, boolean),
  public.ia_creditos_registrar(text, text, text, bigint, uuid, text, text, boolean, text, uuid, numeric),
  public.ia_credito_portao(uuid),
  public.ia_creditos_consumir(uuid, bigint, text, text, text, uuid, text, numeric),
  public.ia_creditos_renovar_mensal(date),
  public.ia_creditos_processar_evento(jsonb),
  public.ia_creditos_processar_inbox(int)
TO service_role;
