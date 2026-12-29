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
--   2. item cancelado ou com a quantidade alterada acerta o crédito para menos ou para mais, uma vez só.
--      Para menos, só até o saldo existente: o que já foi gasto é perdoado, sem dívida, e não volta como
--      crédito novo se a quantidade subir de novo;
--   3. quem não tem vínculo ativo com o DP, inclusive desligado, não usa quando a carteira vale;
--   4. papéis próprios: gestor_ti muda tudo; gestor_venda só a regra de venda. Quem concede o papel é
--      o administrador da plataforma, com histórico;
--   5. rotina sem pessoa tem carteira própria, com cota definida pelo gestor_ti;
--   6. quem se beneficia nunca decide: nem o próprio pedido, nem a própria cota, nem o próprio ajuste. Quem
--      recebe crédito por venda não muda os valores da venda, e quem os definiu recebe pelos anteriores. Quem
--      deu o papel de gestor a alguém não define a cota dessa pessoa. Papel que mudou há menos de 7 dias fica
--      no registro e avisa o dono;
--   7. o histórico não se altera nem se apaga; correção é lançamento novo, com autor e motivo;
--   8. portas para os outros sistemas: ia_creditos_autorizar e ia_creditos_registrar (só servidor).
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

ALTER TABLE public.ia_credito_lancamento
  ADD COLUMN IF NOT EXISTS feito_por uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS motivo text;
ALTER TABLE public.ia_credito_regra ADD COLUMN IF NOT EXISTS venda_por uuid REFERENCES auth.users(id);
COMMENT ON COLUMN public.ia_credito_regra.venda_por IS 'Quem definiu os valores de venda vigentes. Eles não valem para a venda dessa pessoa.';
COMMENT ON COLUMN public.ia_credito_lancamento.feito_por IS 'Quem fez, quando o lançamento é ajuste manual.';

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

-- Para a carteira, administrador da plataforma é quem está na lista platform_admins.
CREATE OR REPLACE FUNCTION public.ia_credito_admin_da_plataforma()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.platform_admins WHERE user_id = auth.uid());
$$;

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
      OR public.ia_credito_admin_da_plataforma();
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
  IF NOT public.ia_credito_admin_da_plataforma() THEN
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
CREATE OR REPLACE FUNCTION public.ia_credito_cota_na_regra(p_dp_colaborador_id text, p_regra public.ia_credito_regra)
RETURNS bigint
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_colab public.ia_credito_colaborador;
BEGIN
  IF p_regra.excecoes ? p_dp_colaborador_id THEN
    RETURN COALESCE((p_regra.excecoes ->> p_dp_colaborador_id)::bigint, 0);
  END IF;

  SELECT * INTO v_colab FROM public.ia_credito_colaborador WHERE dp_colaborador_id = p_dp_colaborador_id;
  IF v_colab.tipo = 'rotina' THEN RETURN 0; END IF;
  IF v_colab.cargo IS NOT NULL AND p_regra.cota_por_cargo ? v_colab.cargo THEN
    RETURN COALESCE((p_regra.cota_por_cargo ->> v_colab.cargo)::bigint, 0);
  END IF;
  RETURN COALESCE(p_regra.cota_mensal_padrao_tokens, 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.ia_credito_cota_do_colaborador(p_dp_colaborador_id text)
RETURNS bigint
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_regra public.ia_credito_regra;
BEGIN
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  RETURN public.ia_credito_cota_na_regra(p_dp_colaborador_id, v_regra);
END;
$$;

-- Quem se beneficia nunca decide. A carteira é da pessoa pelo login ou pelo e-mail, ativa ou não: o cadastro
-- anterior de quem foi recontratado também conta.
CREATE OR REPLACE FUNCTION public.ia_credito_logins_da_carteira(p_carteira text)
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT u.id
    FROM public.ia_credito_colaborador c
    JOIN auth.users u ON u.id = c.user_id OR lower(u.email) = lower(c.email_corporativo)
   WHERE c.dp_colaborador_id = p_carteira AND c.tipo = 'pessoa';
$$;

CREATE OR REPLACE FUNCTION public.ia_credito_minhas_carteiras()
RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT c.dp_colaborador_id
    FROM public.ia_credito_colaborador c JOIN auth.users u ON u.id = auth.uid()
   WHERE c.tipo = 'pessoa' AND (c.user_id = u.id OR lower(c.email_corporativo) = lower(u.email));
$$;

-- Já recebeu crédito por venda, ou tem venda formalizada em seu nome.
CREATE OR REPLACE FUNCTION public.ia_credito_eu_vendo()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.ia_credito_lancamento
                  WHERE tipo = 'venda' AND dp_colaborador_id IN (SELECT public.ia_credito_minhas_carteiras()))
      OR EXISTS (SELECT 1 FROM public.evento_inbox
                  WHERE tipo = 'pedido.formalizado'
                    AND (ids->>'dp_colaborador_id' IN (SELECT public.ia_credito_minhas_carteiras())
                      OR ids->>'dp_sdr_colaborador_id' IN (SELECT public.ia_credito_minhas_carteiras())));
$$;

-- Quem deu papel de gestor a uma pessoa não define o crédito dela.
CREATE OR REPLACE FUNCTION public.ia_credito_eu_promovi(p_carteiras text[])
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM unnest(p_carteiras) c, public.ia_credito_logins_da_carteira(c) l
                   JOIN public.ia_credito_papel p ON p.user_id = l AND p.concedido_por = auth.uid());
$$;

-- Papel que mudou nos últimos 7 dias, de quem decide ou de quem recebe. Nulo quando não houve.
CREATE OR REPLACE FUNCTION public.ia_credito_papel_recente(p_carteiras text[])
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT string_agg(format('%s %s o papel %s em %s', u.email,
           CASE WHEN p.revogado_em IS NULL THEN 'recebeu' ELSE 'perdeu' END, p.papel,
           to_char(COALESCE(p.revogado_em, p.concedido_em) AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY')), '; '
           ORDER BY COALESCE(p.revogado_em, p.concedido_em))
    FROM public.ia_credito_papel p JOIN auth.users u ON u.id = p.user_id
   WHERE COALESCE(p.revogado_em, p.concedido_em) > now() - interval '7 days'
     AND (p.user_id = auth.uid()
       OR p.user_id IN (SELECT l FROM unnest(p_carteiras) c, public.ia_credito_logins_da_carteira(c) l));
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

-- Aviso ao dono: quem está em platform_admins.
CREATE OR REPLACE FUNCTION public.ia_credito_avisar_dono(p_assunto text, p_texto text, p_origem text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  INSERT INTO public.notifications
    (user_id, recipient_id, subject, body, channel, source_type, source_id, priority, status)
  SELECT d.user_id, d.user_id, p_assunto, p_texto, 'in_app', 'ia_credito', p_origem, 'high', 'pending'
    FROM public.platform_admins d
   WHERE NOT EXISTS (SELECT 1 FROM public.notifications n
                      WHERE n.user_id = d.user_id AND n.source_type = 'ia_credito' AND n.source_id = p_origem);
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

-- Assinatura encadeada do lançamento: cobre todos os campos. Conferir a corrente é comparar o hash de cada
-- linha com ia_credito_hash(linha), e hash_anterior com o hash da linha anterior da mesma pessoa.
CREATE OR REPLACE FUNCTION public.ia_credito_hash(l public.ia_credito_lancamento)
RETURNS text
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT encode(extensions.digest(jsonb_build_array(
    l.hash_anterior, l.id, l.dp_colaborador_id, l.tipo, l.tokens, l.referencia, l.sistema_origem, l.funcao,
    l.agente_id, l.modelo, l.custo_usd::text, l.competencia::text, l.feito_por, l.motivo,
    to_char(l.criado_em AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US'))::text, 'sha256'), 'hex');
$$;

CREATE OR REPLACE FUNCTION public.ia_credito_lancar_com_autor(
  p_dp_colaborador_id text, p_tipo text, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text,
  p_agente_id uuid, p_modelo text, p_custo_usd numeric, p_competencia date, p_feito_por uuid, p_motivo text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  l public.ia_credito_lancamento;
BEGIN
  IF p_tokens IS NULL OR p_tokens = 0 OR abs(p_tokens) > 999999999999999 THEN
    RAISE EXCEPTION 'ia_credito_lancar: quantidade de tokens invalida';
  END IF;

  -- Um lançamento por vez para cada pessoa.
  PERFORM pg_advisory_xact_lock(hashtext('ia_credito:' || p_dp_colaborador_id));
  IF p_referencia IS NOT NULL THEN
    SELECT * INTO l FROM public.ia_credito_lancamento
     WHERE tipo = p_tipo AND dp_colaborador_id = p_dp_colaborador_id AND referencia = p_referencia;
    IF l.id IS NOT NULL THEN RETURN l.id; END IF;
  END IF;

  l.id := gen_random_uuid();
  l.dp_colaborador_id := p_dp_colaborador_id;
  l.tipo := p_tipo;
  l.tokens := p_tokens;
  l.referencia := p_referencia;
  l.sistema_origem := p_sistema_origem;
  l.funcao := p_funcao;
  l.agente_id := p_agente_id;
  l.modelo := p_modelo;
  l.custo_usd := round(p_custo_usd, 6);
  l.competencia := COALESCE(p_competencia, date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date);
  l.feito_por := p_feito_por;
  l.motivo := p_motivo;
  l.criado_em := clock_timestamp();
  SELECT hash INTO l.hash_anterior FROM public.ia_credito_lancamento
   WHERE dp_colaborador_id = p_dp_colaborador_id ORDER BY seq DESC LIMIT 1;
  l.hash := public.ia_credito_hash(l);

  INSERT INTO public.ia_credito_lancamento (id, dp_colaborador_id, tipo, tokens, sistema_origem, funcao, agente_id,
    referencia, modelo, custo_usd, competencia, hash_anterior, hash, criado_em, feito_por, motivo)
  VALUES (l.id, l.dp_colaborador_id, l.tipo, l.tokens, l.sistema_origem, l.funcao, l.agente_id,
    l.referencia, l.modelo, l.custo_usd, l.competencia, l.hash_anterior, l.hash, l.criado_em, l.feito_por, l.motivo);
  RETURN l.id;
END;
$$;

-- Porta da 20261215234500, com o mesmo nome e os mesmos campos.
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
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.ia_credito_lancar_com_autor(p_dp_colaborador_id, p_tipo, p_tokens, p_referencia, p_sistema_origem,
    p_funcao, p_agente_id, p_modelo, p_custo_usd, p_competencia, NULL, NULL);
$$;

-- Tira do saldo até onde ele existe, nunca além. Devolve quanto saiu.
CREATE OR REPLACE FUNCTION public.ia_credito_retirar(
  p_carteira text, p_tokens bigint, p_tipo text, p_referencia text, p_funcao text, p_autor uuid, p_motivo text
) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_sai bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('ia_credito:' || p_carteira));
  SELECT LEAST(p_tokens, GREATEST(COALESCE(sum(tokens) FILTER (WHERE tipo <> 'medicao'), 0), 0))::bigint INTO v_sai
    FROM public.ia_credito_lancamento WHERE dp_colaborador_id = p_carteira;
  IF v_sai > 0 THEN
    PERFORM public.ia_credito_lancar_com_autor(p_carteira, p_tipo, -v_sai, p_referencia, 'fator_x', p_funcao,
      NULL, NULL, NULL, NULL, p_autor, p_motivo);
  END IF;
  RETURN v_sai;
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
-- Cota do mês de uma carteira, uma vez por mês e com o teto de sobra, se ligado. Com p_desde dentro do mês,
-- só a parte dos dias que faltam, contando o próprio dia.
CREATE OR REPLACE FUNCTION public.ia_credito_renovar_carteira(p_carteira text, p_competencia date, p_desde date DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_cota  bigint := public.ia_credito_cota_do_colaborador(p_carteira);
  v_fim   date := (p_competencia + interval '1 month')::date;
  v_teto  bigint;
  v_saldo bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM public.ia_credito_lancamento
              WHERE dp_colaborador_id = p_carteira AND tipo = 'renovacao_mensal' AND competencia = p_competencia) THEN
    RETURN false;
  END IF;
  IF p_desde > p_competencia AND p_desde < v_fim THEN
    v_cota := floor(v_cota::numeric * (v_fim - p_desde) / (v_fim - p_competencia))::bigint;
  END IF;
  SELECT teto_acumulo_tokens INTO v_teto FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_teto IS NOT NULL THEN
    SELECT saldo_tokens INTO v_saldo FROM public.ia_credito_saldo WHERE dp_colaborador_id = p_carteira;
    v_cota := LEAST(v_cota, v_teto - COALESCE(v_saldo, 0));
  END IF;
  IF v_cota <= 0 THEN RETURN false; END IF;
  PERFORM public.ia_credito_lancar(p_carteira, 'renovacao_mensal', v_cota, 'renovacao:' || p_competencia::text,
    'fator_x', 'ia_creditos_renovar_mensal', NULL, NULL, NULL, p_competencia);
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.ia_creditos_renovar_mensal(p_competencia date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_regra  public.ia_credito_regra;
  v_compet date;
  v_id     text;
  v_novos  int := 0;
  v_outros int := 0;
BEGIN
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL OR NOT v_regra.carteira_ativa THEN
    RETURN jsonb_build_object('aplicado', false, 'motivo', 'carteira_desligada');
  END IF;
  IF NOT v_regra.bloqueia THEN
    RETURN jsonb_build_object('aplicado', false, 'motivo', 'medindo');
  END IF;

  v_compet := date_trunc('month', COALESCE(p_competencia, (now() AT TIME ZONE 'America/Sao_Paulo')::date))::date;
  FOR v_id IN SELECT dp_colaborador_id FROM public.ia_credito_colaborador WHERE ativo ORDER BY dp_colaborador_id LOOP
    IF public.ia_credito_renovar_carteira(v_id, v_compet) THEN v_novos := v_novos + 1; ELSE v_outros := v_outros + 1; END IF;
  END LOOP;
  RETURN jsonb_build_object('aplicado', true, 'competencia', v_compet, 'renovados', v_novos, 'ignorados', v_outros);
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
  v_venda boolean := public.ia_credito_tem_papel('gestor_venda');
  v_admin boolean := public.ia_credito_admin_da_plataforma();
  v_minha text;
  v_antes bigint;
  v_mantida boolean := false;
  v_mudou   text[];
  v_recente text;
BEGIN
  IF NOT v_ti AND NOT v_venda AND NOT v_admin THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: exige gestor da carteira de IA' USING ERRCODE = '42501';
  END IF;
  IF (v_ti OR v_venda) AND public.ia_credito_carteira_de(auth.uid(), NULL, NULL) IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: seu login nao esta ligado ao seu cadastro do DP' USING ERRCODE = '42501';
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

  IF GREATEST(v_nova.cota_mensal_padrao_tokens, v_nova.venda_closer_tokens, v_nova.venda_sdr_tokens,
              v_nova.teto_acumulo_tokens) > 999999999999999 THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: quantidade de tokens alta demais';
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
                   v_nova.provedor, v_nova.modelo, v_nova.teto_acumulo_tokens)
     IS DISTINCT FROM (v_atual.carteira_ativa, v_atual.bloqueia, v_atual.cota_mensal_padrao_tokens, v_atual.cota_por_cargo,
                   v_atual.provedor, v_atual.modelo, v_atual.teto_acumulo_tokens) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: seu papel nao altera esta parte da regra' USING ERRCODE = '42501';
  END IF;
  IF NOT v_ti AND NOT v_venda AND (v_nova.venda_x_reais, v_nova.venda_closer_tokens, v_nova.venda_sdr_tokens)
     IS DISTINCT FROM (v_atual.venda_x_reais, v_atual.venda_closer_tokens, v_atual.venda_sdr_tokens) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: seu papel nao altera a regra de venda' USING ERRCODE = '42501';
  END IF;
  IF (v_nova.venda_x_reais, v_nova.venda_closer_tokens, v_nova.venda_sdr_tokens)
     IS DISTINCT FROM (v_atual.venda_x_reais, v_atual.venda_closer_tokens, v_atual.venda_sdr_tokens) THEN
    IF public.ia_credito_eu_vendo() THEN
      RAISE EXCEPTION 'ia_creditos_salvar_regra: voce recebe credito por venda; outra pessoa, que nao receba, precisa mudar estes valores' USING ERRCODE = '42501';
    END IF;
    v_nova.venda_por := auth.uid();
  END IF;
  SELECT COALESCE(array_agg(k), '{}') INTO v_mudou
    FROM jsonb_object_keys(COALESCE(v_nova.excecoes, '{}') || COALESCE(v_atual.excecoes, '{}')) k
   WHERE (v_nova.excecoes->k) IS DISTINCT FROM (v_atual.excecoes->k);
  -- Sem ser gestor_ti, o administrador da plataforma só define a cota individual de quem é gestor_ti.
  IF NOT v_ti AND v_mudou <> '{}' AND (NOT v_admin OR EXISTS (
    SELECT 1 FROM unnest(v_mudou) c
     WHERE NOT EXISTS (SELECT 1 FROM public.ia_credito_logins_da_carteira(c) l
                         JOIN public.ia_credito_papel p ON p.user_id = l AND p.papel = 'gestor_ti' AND p.revogado_em IS NULL))) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: seu papel nao define a cota desta pessoa' USING ERRCODE = '42501';
  END IF;
  IF public.ia_credito_eu_promovi(v_mudou) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: voce deu o papel de gestor a esta pessoa; outra precisa definir a cota dela' USING ERRCODE = '42501';
  END IF;
  IF v_mudou <> '{}' OR (v_nova.cota_mensal_padrao_tokens, v_nova.cota_por_cargo)
     IS DISTINCT FROM (v_atual.cota_mensal_padrao_tokens, v_atual.cota_por_cargo) THEN
    v_recente := public.ia_credito_papel_recente(v_mudou);
  END IF;

  -- Ninguém aumenta a própria cota. Pela exceção, é recusado; pela cota geral ou do cargo, a de quem grava fica
  -- como estava, até outra pessoa definir.
  FOR v_minha IN SELECT public.ia_credito_minhas_carteiras() LOOP
    v_antes := public.ia_credito_cota_na_regra(v_minha, v_atual);
    IF public.ia_credito_cota_na_regra(v_minha, v_nova) > v_antes THEN
      IF v_nova.excecoes ? v_minha THEN
        RAISE EXCEPTION 'ia_creditos_salvar_regra: outra pessoa precisa aumentar a sua cota' USING ERRCODE = '42501';
      END IF;
      v_nova.excecoes := COALESCE(v_nova.excecoes, '{}') || jsonb_build_object(v_minha, v_antes);
      v_mantida := true;
    END IF;
  END LOOP;
  INSERT INTO public.ia_credito_regra (
    carteira_ativa, bloqueia, cota_mensal_padrao_tokens, cota_por_cargo, excecoes,
    venda_x_reais, venda_closer_tokens, venda_sdr_tokens,
    provedor, modelo, teto_acumulo_tokens, venda_por, criado_por, criado_em, motivo
  ) VALUES (
    v_nova.carteira_ativa, v_nova.bloqueia, v_nova.cota_mensal_padrao_tokens, v_nova.cota_por_cargo, v_nova.excecoes,
    v_nova.venda_x_reais, v_nova.venda_closer_tokens, v_nova.venda_sdr_tokens,
    v_nova.provedor, v_nova.modelo, v_nova.teto_acumulo_tokens, v_nova.venda_por, auth.uid(), clock_timestamp(),
    btrim(p_regra->>'motivo') || COALESCE(' [' || v_recente || ']', '')
  ) RETURNING * INTO v_nova;
  IF v_recente IS NOT NULL THEN
    PERFORM public.ia_credito_avisar_dono('Cota de IA mudou logo depois de uma troca de papel',
      v_recente || '. Motivo informado: ' || left(btrim(p_regra->>'motivo'), 300), 'regra:' || v_nova.id::text);
  END IF;

  -- Ligou no meio do mês: quem tem cota recebe a do mês agora, em vez de parar até o dia 1.
  IF v_nova.carteira_ativa AND v_nova.bloqueia THEN
    PERFORM public.ia_creditos_renovar_mensal();
  END IF;
  RETURN jsonb_build_object('regra_id', v_nova.id, 'sua_cota_mantida', v_mantida);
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
  IF p_tokens IS NULL OR p_tokens <= 0 OR p_tokens > 999999999999 THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: informe uma quantidade entre 1 e 999.999.999.999 tokens';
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
  v_recente text;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.ia_credito_tem_papel('gestor_ti') OR public.ia_credito_admin_da_plataforma()) THEN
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
  IF v_dono = auth.uid()
     OR v_pedido.dp_colaborador_id IN (SELECT public.ia_credito_minhas_carteiras()) THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: outra pessoa precisa decidir o seu pedido' USING ERRCODE = '42501';
  END IF;
  IF public.ia_credito_tem_papel('gestor_ti') AND public.ia_credito_carteira_de(auth.uid(), NULL, NULL) IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: seu login nao esta ligado ao seu cadastro do DP' USING ERRCODE = '42501';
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
    v_recente := public.ia_credito_papel_recente(ARRAY[v_pedido.dp_colaborador_id]);
    IF v_recente IS NOT NULL THEN
      PERFORM public.ia_credito_avisar_dono('Crédito de IA aprovado logo depois de uma troca de papel',
        v_recente || format('. Pedido de %s tokens.', v_pedido.tokens_solicitados), 'aprovado:' || v_pedido.id::text);
    END IF;
  END IF;

  UPDATE public.ia_credito_pedido_extra
     SET situacao = CASE WHEN p_aprovar THEN 'aprovado' ELSE 'recusado' END,
         decidido_por = auth.uid(), decidido_em = now(),
         decisao_motivo = NULLIF(concat_ws(' ', p_motivo, '[' || v_recente || ']'), ''), lancamento_id = v_lanc
   WHERE id = p_pedido_id;

  RETURN jsonb_build_object('pedido_id', p_pedido_id, 'situacao',
    CASE WHEN p_aprovar THEN 'aprovado' ELSE 'recusado' END, 'lancamento_id', v_lanc);
END;
$$;

-- Desfaz um crédito dado por engano ou acerta um caso. Retirada nunca passa do saldo, e ninguém ajusta a
-- própria carteira. Fica quem, quando e por quê.
-- A tela manda uma referência por ajuste: clicar duas vezes vale uma.
CREATE OR REPLACE FUNCTION public.ia_creditos_ajustar(
  p_dp_colaborador_id text, p_tokens bigint, p_motivo text, p_referencia text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_feito bigint;
  v_ref   text := 'ajuste:' || NULLIF(btrim(p_referencia), '');
  v_ja    boolean;
  v_recente text;
  v_motivo  text;
BEGIN
  IF NOT public.ia_credito_tem_papel('gestor_ti') THEN
    RAISE EXCEPTION 'ia_creditos_ajustar: exige gestor de TI da carteira' USING ERRCODE = '42501';
  END IF;
  IF p_tokens IS NULL OR p_tokens = 0 OR abs(p_tokens) > 999999999999 OR COALESCE(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'ia_creditos_ajustar: informe a quantidade e o motivo';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ia_credito_colaborador WHERE dp_colaborador_id = p_dp_colaborador_id) THEN
    RAISE EXCEPTION 'ia_creditos_ajustar: carteira nao encontrada';
  END IF;
  IF public.ia_credito_carteira_de(auth.uid(), NULL, NULL) IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_ajustar: seu login nao esta ligado ao seu cadastro do DP' USING ERRCODE = '42501';
  END IF;
  IF p_dp_colaborador_id IN (SELECT public.ia_credito_minhas_carteiras()) THEN
    RAISE EXCEPTION 'ia_creditos_ajustar: outra pessoa precisa ajustar a sua carteira' USING ERRCODE = '42501';
  END IF;
  IF public.ia_credito_eu_promovi(ARRAY[p_dp_colaborador_id]) THEN
    RAISE EXCEPTION 'ia_creditos_ajustar: voce deu o papel de gestor a esta pessoa; outra precisa ajustar a carteira dela' USING ERRCODE = '42501';
  END IF;
  v_recente := public.ia_credito_papel_recente(ARRAY[p_dp_colaborador_id]);
  v_motivo := btrim(p_motivo) || COALESCE(' [' || v_recente || ']', '');

  PERFORM pg_advisory_xact_lock(hashtext('ia_credito:' || p_dp_colaborador_id));
  SELECT tokens INTO v_feito FROM public.ia_credito_lancamento
   WHERE tipo = 'ajuste' AND dp_colaborador_id = p_dp_colaborador_id AND referencia = v_ref;
  v_ja := FOUND;
  IF v_ja THEN
    NULL;
  ELSIF p_tokens > 0 THEN
    PERFORM public.ia_credito_lancar_com_autor(p_dp_colaborador_id, 'ajuste', p_tokens, v_ref, 'fator_x',
      'ia_creditos_ajustar', NULL, NULL, NULL, NULL, auth.uid(), v_motivo);
    v_feito := p_tokens;
  ELSE
    v_feito := -public.ia_credito_retirar(p_dp_colaborador_id, -p_tokens, 'ajuste', v_ref, 'ia_creditos_ajustar',
      auth.uid(), v_motivo);
  END IF;
  IF v_recente IS NOT NULL AND NOT v_ja THEN
    PERFORM public.ia_credito_avisar_dono('Ajuste de crédito de IA logo depois de uma troca de papel',
      v_recente || format('. Ajuste de %s tokens em %s.', v_feito, p_dp_colaborador_id),
      'ajuste:' || COALESCE(p_referencia, gen_random_uuid()::text));
  END IF;
  RETURN jsonb_build_object('ajustado', v_feito, 'ja_feito', v_ja, 'saldo_tokens',
    (SELECT saldo_tokens FROM public.ia_credito_saldo WHERE dp_colaborador_id = p_dp_colaborador_id));
END;
$$;

-- ── 6. Eventos do kit ───────────────────────────────────────────────────────
-- Acertos do crédito de um pedido depois de creditado: devido (acerto) e o que de fato entrou ou saiu.
CREATE TABLE IF NOT EXISTS public.ia_credito_acerto_de_venda (
  evento_id         text NOT NULL REFERENCES public.ia_credito_evento_processado(evento_id),
  pedido_id         text NOT NULL,
  papel             text NOT NULL CHECK (papel IN ('closer', 'sdr')),
  dp_colaborador_id text NOT NULL REFERENCES public.ia_credito_colaborador(dp_colaborador_id),
  acerto            bigint NOT NULL,
  lancado           bigint NOT NULL,
  criado_em         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (evento_id, papel)
);
CREATE INDEX IF NOT EXISTS ix_ia_credito_acerto_de_venda_pedido ON public.ia_credito_acerto_de_venda (pedido_id, papel);
ALTER TABLE public.ia_credito_acerto_de_venda ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ia_credito_acerto_de_venda FROM anon, authenticated;
GRANT SELECT ON public.ia_credito_acerto_de_venda TO authenticated;
DROP POLICY IF EXISTS ia_credito_acerto_de_venda_painel ON public.ia_credito_acerto_de_venda;
CREATE POLICY ia_credito_acerto_de_venda_painel ON public.ia_credito_acerto_de_venda
  FOR SELECT TO authenticated USING ((SELECT public.ia_credito_ve_painel()));

-- Quanto do pedido ainda vale, de 0 a mais: item cancelado vale zero, item alterado vale na proporção da última
-- quantidade. Cancelado não volta. Sem detalhe de itens, qualquer cancelamento é do pedido inteiro.
CREATE OR REPLACE FUNCTION public.ia_credito_fracao_do_pedido(p_pedido text, p_itens jsonb)
RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH aviso AS (
    SELECT efeito->>'item_id' AS item, efeito->>'situacao' AS situacao, (efeito->>'quantidade')::numeric AS quantidade,
           (efeito->>'em')::timestamptz AS em, processado_em
      FROM public.ia_credito_evento_processado
     WHERE tipo = 'pedido.cancelado' AND efeito->>'pedido_id' = p_pedido
  ), item AS (
    SELECT i.key, (i.value->>'valor')::numeric AS valor, (i.value->>'quantidade')::numeric AS quantidade
      FROM jsonb_each(COALESCE(p_itens, '{}'::jsonb)) i
  ), agora AS (
    SELECT item.valor, CASE
             WHEN EXISTS (SELECT 1 FROM aviso a WHERE a.item = item.key AND a.situacao = 'cancelado') THEN 0
             ELSE COALESCE((
               SELECT CASE WHEN a.quantidade <= 0 THEN 0
                           WHEN item.quantidade > 0 THEN a.quantidade / item.quantidade END
                 FROM aviso a
                WHERE a.item = item.key AND a.situacao = 'alterado' AND a.quantidade IS NOT NULL
                ORDER BY a.em DESC, a.processado_em DESC LIMIT 1), 1) END AS parte
      FROM item
  )
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM aviso WHERE situacao = 'cancelado' AND item IS NULL) THEN 0
    WHEN NOT EXISTS (SELECT 1 FROM item) THEN
      CASE WHEN EXISTS (SELECT 1 FROM aviso WHERE situacao = 'cancelado') THEN 0 ELSE 1 END
    WHEN (SELECT sum(valor) FROM item) > 0 THEN (SELECT sum(valor * parte) / sum(valor) FROM agora)
    ELSE (SELECT avg(parte) FROM agora) END;
$$;

-- p_evento = {evento_id, tipo, ids, dados, ocorrido_em}, como chega em evento_inbox.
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
  v_antigas text[];
  v_compet date;
  -- pedido
  v_pedido   text;
  v_item     text;
  v_ocorrido timestamptz := (p_evento->>'ocorrido_em')::timestamptz;
  v_valor    numeric;
  v_itens    jsonb;
  v_fracao   numeric;
  v_cheio    bigint;
  v_tokens   bigint;
  v_feito    bigint;
  v_lancado  bigint;
  v_creditos jsonb := '{}'::jsonb;
  v_acertos  jsonb := '{}'::jsonb;
  v_venda    jsonb;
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
        SELECT array_agg(dp_colaborador_id) INTO v_antigas FROM public.ia_credito_colaborador
         WHERE dp_colaborador_id <> v_dp_id AND (user_id = v_user OR lower(email_corporativo) = v_email);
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
      -- O saldo é da pessoa: o que ficou no cadastro antigo dela vai para o novo.
      FOR r IN SELECT s.dp_colaborador_id AS antiga, s.saldo_tokens AS saldo FROM public.ia_credito_saldo s
                WHERE s.dp_colaborador_id = ANY (v_antigas) AND s.saldo_tokens <> 0
      LOOP
        PERFORM public.ia_credito_lancar_com_autor(r.antiga, 'ajuste', -r.saldo, 'transferencia:' || v_evento_id,
          'fator_x', 'ia_creditos_processar_evento', NULL, NULL, NULL, NULL, NULL, 'saldo levado para o cadastro ' || v_dp_id);
        PERFORM public.ia_credito_lancar_com_autor(v_dp_id, 'ajuste', r.saldo, 'transferencia:' || v_evento_id || ':' || r.antiga,
          'fator_x', 'ia_creditos_processar_evento', NULL, NULL, NULL, NULL, NULL, 'saldo trazido do cadastro ' || r.antiga);
      END LOOP;
      -- Quem chega com a carteira valendo recebe a cota deste mês agora; admitido neste mês, só a parte dos dias
      -- que faltam. Se o cadastro antigo já recebeu a deste mês, espera a próxima.
      SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
      v_compet := date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
      IF v_ativo AND v_regra.carteira_ativa AND v_regra.bloqueia AND NOT EXISTS (
           SELECT 1 FROM public.ia_credito_lancamento
            WHERE dp_colaborador_id = ANY (v_antigas) AND tipo = 'renovacao_mensal' AND competencia = v_compet) THEN
        PERFORM public.ia_credito_renovar_carteira(v_dp_id, v_compet, (v_dados->>'data_admissao')::date);
      END IF;
      v_efeito := jsonb_build_object('colaborador_id', v_dp_id, 'com_login', v_user IS NOT NULL, 'ativo', v_ativo);
    END IF;

  ELSIF v_tipo = 'pedido.formalizado' THEN
    v_pedido := v_ids->>'champions_pedido_id';
    PERFORM pg_advisory_xact_lock(hashtext('ia_credito_venda:' || COALESCE(v_pedido, '')));
    SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
    IF v_pedido IS NULL THEN
      v_efeito := jsonb_build_object('credito', 'pedido_sem_id');
    ELSIF EXISTS (SELECT 1 FROM public.ia_credito_evento_processado p
                   WHERE p.tipo = 'pedido.formalizado' AND p.efeito->>'pedido_id' = v_pedido
                     AND p.efeito->'creditos' <> '{}'::jsonb) THEN
      -- Um pedido credita uma vez, mesmo que o segundo aviso traga outro vendedor.
      v_efeito := jsonb_build_object('credito', 'pedido_ja_creditado', 'pedido_id', v_pedido);
    ELSIF NOT (COALESCE(v_regra.carteira_ativa, false) AND v_regra.bloqueia) THEN
      v_efeito := jsonb_build_object('credito', 'carteira_nao_vale', 'pedido_id', v_pedido);
    ELSE
      -- Mesma base da comissão (DD-21): a venda sem o frete. valor_total do contrato já traz o frete cobrado.
      v_valor := GREATEST(COALESCE((v_dados->>'valor_total')::numeric, 0)
                        - GREATEST(COALESCE((v_dados->>'valor_frete')::numeric, 0), 0), 0);
      SELECT COALESCE(jsonb_object_agg(i->>'champions_item_id', jsonb_build_object(
               'quantidade', COALESCE((i->>'quantidade')::numeric, 0),
               'valor', COALESCE((i->>'valor_total')::numeric, (i->>'quantidade')::numeric * (i->>'valor_unitario')::numeric, 0))), '{}'::jsonb)
        INTO v_itens
        FROM jsonb_array_elements(COALESCE(v_dados->'itens', '[]'::jsonb)) i
       WHERE i->>'champions_item_id' IS NOT NULL;
      -- Cancelamento ou alteração que chegou antes da formalização já entra na conta.
      v_fracao := public.ia_credito_fracao_do_pedido(v_pedido, v_itens);

      FOR r IN SELECT * FROM (VALUES
          ('closer', v_ids->>'dp_colaborador_id'), ('sdr', v_ids->>'dp_sdr_colaborador_id')) AS t(papel, pessoa)
      LOOP
        CONTINUE WHEN COALESCE(r.pessoa, '') = '' OR r.pessoa LIKE 'rotina:%';
        -- Vale o menor entre os valores em vigor e os últimos definidos por outra pessoa. Sem estes, não há crédito.
        SELECT CASE WHEN count(*) = 2 THEN min(CASE WHEN g.venda_x_reais > 0 THEN floor(v_valor / g.venda_x_reais
                 * CASE r.papel WHEN 'closer' THEN g.venda_closer_tokens ELSE g.venda_sdr_tokens END) ELSE 0 END) END::bigint
          INTO v_cheio
          FROM ((SELECT * FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1)
                UNION ALL
                (SELECT * FROM public.ia_credito_regra o
                  WHERE o.venda_por IS NULL OR o.venda_por NOT IN (SELECT public.ia_credito_logins_da_carteira(r.pessoa))
                  ORDER BY o.criado_em DESC LIMIT 1)) g;
        CONTINUE WHEN COALESCE(v_cheio, 0) <= 0;
        v_tokens := floor(v_cheio * v_fracao)::bigint;
        -- O crédito é da pessoa mesmo que o evento dela ainda não tenha chegado do DP.
        INSERT INTO public.ia_credito_colaborador (dp_colaborador_id, identificado_por, origem_evento_id)
        VALUES (r.pessoa, 'evento_venda', v_evento_id) ON CONFLICT (dp_colaborador_id) DO NOTHING;
        IF v_tokens > 0 THEN
          PERFORM public.ia_credito_lancar(r.pessoa, 'venda', v_tokens, 'venda:' || v_pedido || ':' || r.papel,
            'fator_x', 'ia_creditos_processar_evento');
        END IF;
        v_creditos := v_creditos || jsonb_build_object(r.papel,
          jsonb_build_object('pessoa', r.pessoa, 'cheio', v_cheio, 'lancado', v_tokens));
      END LOOP;
      v_efeito := jsonb_build_object('pedido_id', v_pedido, 'valor', v_valor, 'itens', v_itens,
        'frete_informado', (v_dados->>'valor_frete') IS NOT NULL, 'creditos', v_creditos);
    END IF;

  ELSIF v_tipo = 'pedido.cancelado' THEN
    -- O contrato usa o mesmo aviso para item cancelado e para item que mudou de quantidade (alterado_para).
    v_pedido := v_ids->>'champions_pedido_id';
    v_item   := v_ids->>'champions_item_id';
    PERFORM pg_advisory_xact_lock(hashtext('ia_credito_venda:' || COALESCE(v_pedido, '')));
    v_efeito := jsonb_build_object('pedido_id', v_pedido, 'item_id', v_item, 'em', COALESCE(v_ocorrido, now()))
      || CASE WHEN jsonb_typeof(v_dados->'alterado_para') = 'object'
           THEN jsonb_build_object('situacao', 'alterado', 'quantidade', (v_dados->'alterado_para'->>'quantidade')::numeric)
           ELSE jsonb_build_object('situacao', 'cancelado') END;
    -- Entra no histórico antes da conta, para ela já enxergar este aviso.
    INSERT INTO public.ia_credito_evento_processado (evento_id, tipo, efeito) VALUES (v_evento_id, v_tipo, v_efeito);

    SELECT efeito INTO v_venda FROM public.ia_credito_evento_processado
     WHERE tipo = 'pedido.formalizado' AND efeito->>'pedido_id' = v_pedido AND efeito->'creditos' <> '{}'::jsonb
     ORDER BY processado_em LIMIT 1;
    v_fracao := public.ia_credito_fracao_do_pedido(v_pedido, v_venda->'itens');
    FOR r IN
      SELECT key AS papel, value->>'pessoa' AS pessoa, (value->>'cheio')::bigint AS cheio, (value->>'lancado')::bigint AS lancado
        FROM jsonb_each(COALESCE(v_venda->'creditos', '{}'::jsonb))
    LOOP
      -- Devido agora menos o que já foi acertado neste pedido. Aviso repetido dá zero.
      SELECT floor(r.cheio * v_fracao)::bigint - r.lancado - COALESCE(sum(m.acerto), 0),
             floor(r.cheio * v_fracao)::bigint - r.lancado - COALESCE(sum(m.lancado), 0)
        INTO v_tokens, v_lancado
        FROM public.ia_credito_acerto_de_venda m WHERE m.pedido_id = v_pedido AND m.papel = r.papel;
      CONTINUE WHEN v_tokens = 0;
      IF v_tokens > 0 THEN
        -- O que foi perdoado já tinha sido gasto: na volta, só entra o que falta para o devido.
        v_feito := GREATEST(LEAST(v_tokens, v_lancado), 0);
        IF v_feito > 0 THEN
          PERFORM public.ia_credito_lancar(r.pessoa, 'venda', v_feito, 'venda:' || v_pedido || ':' || r.papel || ':' || v_evento_id,
            'fator_x', 'ia_creditos_processar_evento');
        END IF;
      ELSE
        -- Só sai do saldo que existe. O que já foi gasto é perdoado: não vira dívida.
        v_feito := -public.ia_credito_retirar(r.pessoa, -v_tokens, 'estorno_venda',
          'estorno:' || v_pedido || ':' || r.papel || ':' || v_evento_id, 'ia_creditos_processar_evento', NULL, NULL);
      END IF;
      INSERT INTO public.ia_credito_acerto_de_venda (evento_id, pedido_id, papel, dp_colaborador_id, acerto, lancado)
      VALUES (v_evento_id, v_pedido, r.papel, r.pessoa, v_tokens, v_feito);
      v_acertos := v_acertos || jsonb_build_object(r.papel,
        jsonb_build_object('acerto', v_tokens, 'lancado', v_feito, 'perdoado', v_feito - v_tokens));
    END LOOP;
    RETURN jsonb_build_object('processado', true, 'efeito', v_efeito || jsonb_build_object('acertos', v_acertos));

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
    SELECT evento_id, tipo, ids, dados, ocorrido_em FROM public.evento_inbox
     WHERE processado_em IS NULL
       AND (tipo LIKE 'colaborador.%' OR tipo IN ('pedido.formalizado', 'pedido.cancelado'))
     ORDER BY COALESCE(ocorrido_em, recebido_em), recebido_em
     LIMIT COALESCE(p_limite, 100)
     FOR UPDATE SKIP LOCKED
  LOOP
    BEGIN
      PERFORM public.ia_creditos_processar_evento(
        jsonb_build_object('evento_id', r.evento_id, 'tipo', r.tipo, 'ids', r.ids, 'dados', r.dados, 'ocorrido_em', r.ocorrido_em));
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
        'funcao', funcao, 'modelo', modelo, 'referencia', referencia, 'motivo', motivo) ORDER BY seq DESC)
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
    'regra', (to_jsonb(v_regra) - 'criado_por' - 'motivo' - 'venda_por'),
    'competencia', v_compet,
    'meus_papeis', jsonb_build_object(
      'gestor_ti', public.ia_credito_tem_papel('gestor_ti'),
      'gestor_venda', public.ia_credito_tem_papel('gestor_venda'),
      'concede_papel', public.ia_credito_admin_da_plataforma()),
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
        (h.linha - 'criado_por' - 'venda_por') || jsonb_build_object(
          'por', (SELECT email FROM auth.users WHERE id = (h.linha->>'criado_por')::uuid),
          'antes', (SELECT jsonb_object_agg(a.key, a.value) FROM jsonb_each(h.anterior) a
                     WHERE a.key NOT IN ('id', 'criado_em', 'criado_por', 'motivo', 'venda_por')
                       AND a.value IS DISTINCT FROM h.linha->a.key)) ORDER BY h.criado_em DESC)
        FROM (SELECT g.criado_em, to_jsonb(g) AS linha, lag(to_jsonb(g)) OVER (ORDER BY g.criado_em) AS anterior
                FROM public.ia_credito_regra g ORDER BY g.criado_em DESC LIMIT 20) h), '[]'::jsonb)
  );
END;
$$;

-- ── 8. Quem pode chamar ─────────────────────────────────────────────────────
-- O padrão do Supabase dá EXECUTE a anon e authenticated em função nova: tirar e conceder um a um.
REVOKE ALL ON FUNCTION
  public.ia_credito_admin_da_plataforma(),
  public.ia_credito_hash(public.ia_credito_lancamento),
  public.ia_credito_lancar(text, text, bigint, text, text, text, uuid, text, numeric, date),
  public.ia_credito_lancar_com_autor(text, text, bigint, text, text, text, uuid, text, numeric, date, uuid, text),
  public.ia_credito_retirar(text, bigint, text, text, text, uuid, text),
  public.ia_credito_renovar_carteira(text, date, date),
  public.ia_credito_fracao_do_pedido(text, jsonb),
  public.ia_creditos_ajustar(text, bigint, text, text),
  public.ia_credito_tem_papel(text),
  public.ia_credito_ve_painel(),
  public.ia_creditos_definir_papel(text, text, boolean, text),
  public.ia_credito_cota_do_colaborador(text),
  public.ia_credito_cota_na_regra(text, public.ia_credito_regra),
  public.ia_credito_minhas_carteiras(),
  public.ia_credito_logins_da_carteira(text),
  public.ia_credito_eu_vendo(),
  public.ia_credito_eu_promovi(text[]),
  public.ia_credito_papel_recente(text[]),
  public.ia_credito_avisar_dono(text, text, text),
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
  public.ia_creditos_ajustar(text, bigint, text, text),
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
  public.ia_credito_lancar(text, text, bigint, text, text, text, uuid, text, numeric, date),
  public.ia_credito_cota_do_colaborador(text),
  public.ia_credito_cota_na_regra(text, public.ia_credito_regra),
  public.ia_credito_minhas_carteiras(),
  public.ia_credito_logins_da_carteira(text),
  public.ia_credito_eu_vendo(),
  public.ia_credito_eu_promovi(text[]),
  public.ia_credito_papel_recente(text[]),
  public.ia_credito_avisar_dono(text, text, text),
  public.ia_creditos_autorizar(text, text, uuid, text, text, boolean),
  public.ia_creditos_registrar(text, text, text, bigint, uuid, text, text, boolean, text, uuid, numeric),
  public.ia_credito_portao(uuid),
  public.ia_creditos_consumir(uuid, bigint, text, text, text, uuid, text, numeric),
  public.ia_creditos_renovar_mensal(date),
  public.ia_creditos_processar_evento(jsonb),
  public.ia_creditos_processar_inbox(int)
TO service_role;

-- ── 9. Histórico só de acréscimo ────────────────────────────────────────────
-- Toda gravação passa pelas funções acima. As tabelas de histórico não aceitam alterar, apagar nem esvaziar,
-- venha de onde vier. No papel, a única alteração aceita é revogar.
CREATE OR REPLACE FUNCTION public.ia_credito_so_acrescimo()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'ia_credito_papel' AND TG_OP = 'UPDATE' THEN
    IF OLD.revogado_em IS NULL AND NEW.revogado_em IS NOT NULL
       AND (to_jsonb(NEW) - 'revogado_por' - 'revogado_em' - 'revogado_motivo')
         = (to_jsonb(OLD) - 'revogado_por' - 'revogado_em' - 'revogado_motivo') THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'Histórico da carteira de IA: só acréscimo (% em %)', TG_OP, TG_TABLE_NAME USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION public.ia_credito_so_acrescimo() FROM PUBLIC, anon, authenticated;

DO $historico$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ia_credito_lancamento', 'ia_credito_regra', 'ia_credito_evento_processado',
                           'ia_credito_acerto_de_venda', 'ia_credito_papel']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_so_acrescimo ON public.%I', t);
    EXECUTE format('CREATE TRIGGER trg_so_acrescimo BEFORE UPDATE OR DELETE ON public.%I '
      'FOR EACH ROW EXECUTE FUNCTION public.ia_credito_so_acrescimo()', t);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_nao_esvazia ON public.%I', t);
    EXECUTE format('CREATE TRIGGER trg_nao_esvazia BEFORE TRUNCATE ON public.%I '
      'FOR EACH STATEMENT EXECUTE FUNCTION public.ia_credito_so_acrescimo()', t);
  END LOOP;
END;
$historico$;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON
  public.ia_credito_lancamento, public.ia_credito_regra, public.ia_credito_evento_processado, public.ia_credito_acerto_de_venda,
  public.ia_credito_papel, public.ia_credito_colaborador, public.ia_credito_pedido_extra
FROM anon, authenticated, service_role;
