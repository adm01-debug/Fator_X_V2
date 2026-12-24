-- Carteira de creditos de IA por colaborador (item 1 da TAREFA do coordenador,
-- 14/12 20:48; especificacao em
-- ~/projetos/_docs/ECOSSISTEMA-COORDENACAO/IA/ESPEC-CREDITOS-E-AGENTES-POR-CARGO.md
-- secoes 2 e 3, regras R1-R9 do dono).
--
-- CAUSA. Hoje o `llm-gateway` cobra orcamento por WORKSPACE (`check_budget`) e
-- grava consumo por usuario em `agent_usage`, mas nao existe cota POR COLABORADOR,
-- nao existe saldo que acumula, nao existe extrato e nenhuma tela mostra ao
-- colaborador quanto gastou nem quanto sobrou. O dono decidiu (R1-R9) que cada
-- colaborador tem saldo mensal em TOKENS, que o que sobra acumula, que venda gera
-- credito para closer e SDR e que o sistema continua funcionando sem IA quando o
-- credito acaba.
--
-- IDENTIDADE. O dono do colaborador e do cargo e o Departamento_Pessoal_V3; o
-- Fator X nao cria cadastro de pessoa. `ia_credito_colaborador` e apenas o vinculo
-- `dp_colaborador_id -> auth.users.id`, casado pelo e-mail corporativo do evento
-- `colaborador.*` do kit promo-tarefas (contrato registrado no mural). Sem vinculo
-- o colaborador nao tem cota aplicavel — nada quebra, apenas nao ha carteira.
--
-- O QUE ESTA MIGRATION NAO FAZ: nao cria agente, nao chama provedor, nao grava
-- cadastro de pessoa, nao mexe em `agent_traces`/`usage_records` e nao liga a
-- carteira sozinha: `ia_credito_regra.carteira_ativa` nasce `false` e so o
-- Coordenador de TI liga, depois de definir as cotas. Isso evita bloquear a IA de
-- todo mundo no dia em que a cota padrao ainda e zero.
--
-- HISTORICO SO DE ACRESCIMO (R9): as tabelas de historico nao tem UPDATE nem
-- DELETE concedidos a ninguem; `ia_credito_lancamento` tem cadeia de hash
-- (`hash_anterior` + `hash`) para provar que nada foi reescrito.
--
-- Reversao: `SELECT cron.unschedule('ia-creditos-renovacao-mensal')` e
-- `SELECT cron.unschedule('ia-creditos-eventos')`, depois `DROP VIEW
-- public.ia_credito_saldo` e `DROP TABLE` nas 5 tabelas na ordem inversa das
-- dependencias. Nada aqui apaga dado existente.

-- 1. Vinculo colaborador (DP) -> usuario (auth)
CREATE TABLE IF NOT EXISTS public.ia_credito_colaborador (
  dp_colaborador_id  text PRIMARY KEY,
  user_id            uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  email_corporativo  text NOT NULL,
  cargo              text,
  ativo              boolean NOT NULL DEFAULT true,
  origem_evento_id   text,
  identificado_por   text NOT NULL DEFAULT 'evento_email'
                     CHECK (identificado_por IN ('evento_email', 'manual')),
  criado_em          timestamptz NOT NULL DEFAULT now(),
  atualizado_em      timestamptz NOT NULL DEFAULT now()
);
<<<<<<< HEAD

CREATE UNIQUE INDEX IF NOT EXISTS ux_ia_credito_colaborador_user
  ON public.ia_credito_colaborador (user_id) WHERE user_id IS NOT NULL;

=======
CREATE UNIQUE INDEX IF NOT EXISTS ux_ia_credito_colaborador_user
  ON public.ia_credito_colaborador (user_id) WHERE user_id IS NOT NULL;
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE UNIQUE INDEX IF NOT EXISTS ux_ia_credito_colaborador_email_ativo
  ON public.ia_credito_colaborador (lower(email_corporativo)) WHERE ativo;

-- 2. Regra vigente (append-only: cada mudanca e uma linha nova)
CREATE TABLE IF NOT EXISTS public.ia_credito_regra (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  carteira_ativa            boolean NOT NULL DEFAULT false,
  cota_mensal_padrao_tokens bigint NOT NULL DEFAULT 0 CHECK (cota_mensal_padrao_tokens >= 0),
  cota_por_cargo            jsonb NOT NULL DEFAULT '{}'::jsonb,
  excecoes                  jsonb NOT NULL DEFAULT '{}'::jsonb,
  venda_x_reais             numeric(14,2) NOT NULL DEFAULT 0 CHECK (venda_x_reais >= 0),
  venda_closer_tokens       bigint NOT NULL DEFAULT 0 CHECK (venda_closer_tokens >= 0),
  venda_sdr_tokens          bigint NOT NULL DEFAULT 0 CHECK (venda_sdr_tokens >= 0),
  provedor                  text,
  modelo                    text,
  teto_acumulo_tokens       bigint CHECK (teto_acumulo_tokens IS NULL OR teto_acumulo_tokens >= 0),
  criado_por                uuid REFERENCES auth.users(id),
  criado_em                 timestamptz NOT NULL DEFAULT now(),
  motivo                    text NOT NULL DEFAULT 'versao inicial'
);
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE INDEX IF NOT EXISTS ix_ia_credito_regra_vigente
  ON public.ia_credito_regra (criado_em DESC);

INSERT INTO public.ia_credito_regra (motivo)
SELECT 'versao inicial da migration 20261215234500 (carteira desligada, cotas zero)'
WHERE NOT EXISTS (SELECT 1 FROM public.ia_credito_regra);

-- 3. Razao (extrato) — so acrescimo
CREATE TABLE IF NOT EXISTS public.ia_credito_lancamento (
  -- ordem de insercao deterministica: `criado_em` pode empatar dentro de uma
  -- mesma transacao e a cadeia de hash precisa de ordem estavel.
  seq               bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dp_colaborador_id text NOT NULL
                    REFERENCES public.ia_credito_colaborador(dp_colaborador_id) ON DELETE RESTRICT,
  tipo              text NOT NULL CHECK (tipo IN
                    ('renovacao_mensal','venda','estorno_venda','consumo','credito_extra','ajuste')),
  tokens            bigint NOT NULL,
  sistema_origem    text,
  funcao            text,
  agente_id         uuid,
  referencia        text,
  modelo            text,
  custo_usd         numeric(14,6),
  competencia       date,
  hash_anterior     text,
  hash              text,
  criado_em         timestamptz NOT NULL DEFAULT now()
);
<<<<<<< HEAD

CREATE UNIQUE INDEX IF NOT EXISTS ux_ia_credito_lancamento_idempotencia
  ON public.ia_credito_lancamento (tipo, dp_colaborador_id, referencia)
  WHERE referencia IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_ia_credito_lancamento_extrato
  ON public.ia_credito_lancamento (dp_colaborador_id, criado_em DESC);

=======
CREATE UNIQUE INDEX IF NOT EXISTS ux_ia_credito_lancamento_idempotencia
  ON public.ia_credito_lancamento (tipo, dp_colaborador_id, referencia)
  WHERE referencia IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_ia_credito_lancamento_extrato
  ON public.ia_credito_lancamento (dp_colaborador_id, criado_em DESC);
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE INDEX IF NOT EXISTS ix_ia_credito_lancamento_sistema
  ON public.ia_credito_lancamento (sistema_origem, funcao, criado_em DESC);

-- 4. Saldo derivado do razao (nunca editado a mao)
CREATE OR REPLACE VIEW public.ia_credito_saldo AS
SELECT dp_colaborador_id,
       sum(tokens)::bigint AS saldo_tokens,
       max(criado_em)      AS ultimo_lancamento_em
FROM public.ia_credito_lancamento
GROUP BY dp_colaborador_id;

-- 5. Pedido de mais credito
CREATE TABLE IF NOT EXISTS public.ia_credito_pedido_extra (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dp_colaborador_id  text NOT NULL
                     REFERENCES public.ia_credito_colaborador(dp_colaborador_id) ON DELETE RESTRICT,
  tokens_solicitados bigint NOT NULL CHECK (tokens_solicitados > 0),
  motivo             text NOT NULL,
  situacao           text NOT NULL DEFAULT 'pendente'
                     CHECK (situacao IN ('pendente','aprovado','recusado')),
  decidido_por       uuid REFERENCES auth.users(id),
  decidido_em        timestamptz,
  decisao_motivo     text,
  lancamento_id      uuid REFERENCES public.ia_credito_lancamento(id),
  criado_em          timestamptz NOT NULL DEFAULT now()
);
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE INDEX IF NOT EXISTS ix_ia_credito_pedido_extra_pendente
  ON public.ia_credito_pedido_extra (situacao, criado_em DESC);

-- 6. Controle de evento ja processado (idempotencia do consumidor)
CREATE TABLE IF NOT EXISTS public.ia_credito_evento_processado (
  evento_id     text PRIMARY KEY,
  tipo          text NOT NULL,
  efeito        jsonb NOT NULL DEFAULT '{}'::jsonb,
  processado_em timestamptz NOT NULL DEFAULT now()
);
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
-- 7. Funcoes

-- Quem pode ver/consumir a carteira de p_user_id: o proprio colaborador
-- (auth.uid()) ou o service_role (llm-gateway e demais edges). O gateway roda
-- com o token do usuario, entao o grant e para `authenticated` e a checagem
-- aqui e que impede um usuario de mexer na carteira de outro.
CREATE OR REPLACE FUNCTION public.ia_credito_autorizado(p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE
AS $$
  SELECT p_user_id IS NOT NULL
     AND (p_user_id = auth.uid() OR COALESCE(auth.role(), '') = 'service_role');
$$;

-- Cota do colaborador: excecao por pessoa > cota do cargo > cota padrao.
CREATE OR REPLACE FUNCTION public.ia_credito_cota_do_colaborador(p_dp_colaborador_id text)
RETURNS bigint
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_regra public.ia_credito_regra;
  v_cargo text;
  v_cota  bigint;
BEGIN
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL THEN RETURN 0; END IF;

  IF v_regra.excecoes ? p_dp_colaborador_id THEN
    RETURN COALESCE((v_regra.excecoes ->> p_dp_colaborador_id)::bigint, 0);
  END IF;

  SELECT cargo INTO v_cargo FROM public.ia_credito_colaborador WHERE dp_colaborador_id = p_dp_colaborador_id;
  IF v_cargo IS NOT NULL AND v_regra.cota_por_cargo ? v_cargo THEN
    v_cota := COALESCE((v_regra.cota_por_cargo ->> v_cargo)::bigint, 0);
    IF v_cota > 0 THEN RETURN v_cota; END IF;
  END IF;

  RETURN COALESCE(v_regra.cota_mensal_padrao_tokens, 0);
END;
$$;

-- Lancamento idempotente com cadeia de hash por colaborador.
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
  IF p_tipo NOT IN ('renovacao_mensal','venda','estorno_venda','consumo','credito_extra','ajuste') THEN
    RAISE EXCEPTION 'ia_credito_lancar: tipo invalido %', p_tipo;
  END IF;
  IF p_tokens = 0 THEN
    RAISE EXCEPTION 'ia_credito_lancar: tokens zero nao entra no extrato';
  END IF;
  -- Consumo sem competencia cai no mes corrente (o extrato e o gasto do mes
  -- dependem disso). Renovacao e venda sempre dizem a competencia.
  IF p_competencia IS NULL AND p_tipo = 'consumo' THEN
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

-- Consumo chamado pelo llm-gateway depois da resposta, quando ja se sabe o
-- numero real de tokens. Recebe auth.users.id (o gateway so tem o usuario),
-- resolve o colaborador e delega para `ia_credito_lancar` (idempotente por
-- `p_referencia`, que o gateway preenche com o trace_id da requisicao).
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
DECLARE
  v_colab public.ia_credito_colaborador;
  v_regra public.ia_credito_regra;
  v_id    uuid;
  v_saldo bigint;
BEGIN
  IF NOT public.ia_credito_autorizado(p_user_id) THEN
    RAISE EXCEPTION 'ia_creditos_consumir: sem permissao para a carteira de outro colaborador'
      USING ERRCODE = '42501';
  END IF;

  IF p_tokens IS NULL OR p_tokens <= 0 THEN
    RAISE EXCEPTION 'ia_creditos_consumir: informe tokens positivos';
  END IF;

  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL OR NOT v_regra.carteira_ativa THEN
    RETURN jsonb_build_object('aplicavel', false, 'motivo', 'carteira_desligada');
  END IF;

  SELECT * INTO v_colab FROM public.ia_credito_colaborador WHERE user_id = p_user_id AND ativo LIMIT 1;
  IF v_colab.dp_colaborador_id IS NULL THEN
    RETURN jsonb_build_object('aplicavel', false, 'motivo', 'sem_vinculo_dp');
  END IF;

  v_id := public.ia_credito_lancar(
    v_colab.dp_colaborador_id, 'consumo', -p_tokens, p_referencia,
    p_sistema_origem, p_funcao, p_agente_id, p_modelo, p_custo_usd, NULL
  );

  SELECT saldo_tokens INTO v_saldo FROM public.ia_credito_saldo
   WHERE dp_colaborador_id = v_colab.dp_colaborador_id;

  RETURN jsonb_build_object(
    'aplicavel', true, 'lancamento_id', v_id,
    'dp_colaborador_id', v_colab.dp_colaborador_id,
    'saldo_tokens', COALESCE(v_saldo, 0)
  );
END;
$$;

-- Portao unico: chamado pelo llm-gateway por auth.users.id.
-- Erro na conferencia NAO libera: quem chama trata excecao como bloqueio.
CREATE OR REPLACE FUNCTION public.ia_credito_portao(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_regra  public.ia_credito_regra;
  v_colab  public.ia_credito_colaborador;
  v_saldo  bigint;
  v_renova date;
BEGIN
  IF NOT public.ia_credito_autorizado(p_user_id) THEN
    RAISE EXCEPTION 'ia_credito_portao: sem permissao para a carteira de outro colaborador'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL OR NOT v_regra.carteira_ativa THEN
    RETURN jsonb_build_object('aplicavel', false, 'autorizado', true, 'motivo', 'carteira_desligada');
  END IF;

  SELECT * INTO v_colab FROM public.ia_credito_colaborador
   WHERE user_id = p_user_id AND ativo LIMIT 1;
  IF v_colab.dp_colaborador_id IS NULL THEN
    -- Sem vinculo com o DP nao ha cota a aplicar: a IA segue funcionando.
    RETURN jsonb_build_object('aplicavel', false, 'autorizado', true, 'motivo', 'sem_vinculo_dp');
  END IF;

  SELECT saldo_tokens INTO v_saldo FROM public.ia_credito_saldo
   WHERE dp_colaborador_id = v_colab.dp_colaborador_id;
  v_saldo := COALESCE(v_saldo, 0);

  v_renova := (date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date) + interval '1 month')::date;

  RETURN jsonb_build_object(
    'aplicavel', true,
    'autorizado', v_saldo > 0,
    'motivo', CASE WHEN v_saldo > 0 THEN 'com_saldo' ELSE 'sem_credito' END,
    'dp_colaborador_id', v_colab.dp_colaborador_id,
    'saldo_tokens', v_saldo,
    'renovacao_em', v_renova
  );
END;
$$;
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
-- Porta do colaborador (R8: so o proprio saldo e extrato).
CREATE OR REPLACE FUNCTION public.ia_creditos_meus()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_colab  public.ia_credito_colaborador;
  v_regra  public.ia_credito_regra;
  v_saldo  bigint;
  v_compet date;
  v_gasto  bigint;
  v_renova date;
  v_extrato jsonb;
  v_por_sistema jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_meus: sem sessao' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_colab FROM public.ia_credito_colaborador WHERE user_id = auth.uid() AND ativo LIMIT 1;
  IF v_colab.dp_colaborador_id IS NULL THEN
    RETURN jsonb_build_object('vinculado', false, 'motivo', 'sem_vinculo_dp');
  END IF;

  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  SELECT saldo_tokens INTO v_saldo FROM public.ia_credito_saldo WHERE dp_colaborador_id = v_colab.dp_colaborador_id;

  v_compet := date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
  SELECT COALESCE(sum(-tokens), 0) INTO v_gasto FROM public.ia_credito_lancamento
   WHERE dp_colaborador_id = v_colab.dp_colaborador_id AND tipo = 'consumo' AND competencia = v_compet;

  v_renova := (v_compet + interval '1 month')::date;

  SELECT COALESCE(jsonb_agg(x ORDER BY x->>'quando' DESC), '[]'::jsonb) INTO v_extrato FROM (
    SELECT jsonb_build_object(
      'tipo', tipo, 'tokens', tokens, 'quando', criado_em,
      'sistema', sistema_origem, 'funcao', funcao, 'modelo', modelo, 'referencia', referencia
    ) AS x
    FROM public.ia_credito_lancamento
    WHERE dp_colaborador_id = v_colab.dp_colaborador_id
    ORDER BY seq DESC LIMIT 50
  ) t;

  SELECT COALESCE(jsonb_object_agg(COALESCE(sistema_origem,'(sem sistema)'), total), '{}'::jsonb) INTO v_por_sistema FROM (
    SELECT sistema_origem, sum(-tokens)::bigint AS total
    FROM public.ia_credito_lancamento
    WHERE dp_colaborador_id = v_colab.dp_colaborador_id AND tipo = 'consumo' AND competencia = v_compet
    GROUP BY sistema_origem
  ) g;

  RETURN jsonb_build_object(
    'vinculado', true,
    'carteira_ativa', COALESCE(v_regra.carteira_ativa, false),
    'dp_colaborador_id', v_colab.dp_colaborador_id,
    'cargo', v_colab.cargo,
    'email_corporativo', v_colab.email_corporativo,
    'saldo_tokens', COALESCE(v_saldo, 0),
    'cota_mensal', public.ia_credito_cota_do_colaborador(v_colab.dp_colaborador_id),
    'gasto_mes', v_gasto,
    'competencia', v_compet,
    'renovacao_em', v_renova,
    'provedor', v_regra.provedor,
    'modelo', v_regra.modelo,
    'por_sistema', v_por_sistema,
    'extrato', v_extrato
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ia_creditos_pedir_extra(p_tokens bigint, p_motivo text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_colab public.ia_credito_colaborador;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: sem sessao' USING ERRCODE = '42501';
  END IF;
  IF p_tokens IS NULL OR p_tokens <= 0 THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: informe tokens positivos';
  END IF;
  IF p_motivo IS NULL OR btrim(p_motivo) = '' THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: informe o motivo';
  END IF;

  SELECT * INTO v_colab FROM public.ia_credito_colaborador WHERE user_id = auth.uid() AND ativo LIMIT 1;
  IF v_colab.dp_colaborador_id IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: colaborador sem vinculo com o DP' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.ia_credito_pedido_extra (dp_colaborador_id, tokens_solicitados, motivo)
  VALUES (v_colab.dp_colaborador_id, p_tokens, btrim(p_motivo))
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.ia_creditos_decidir_pedido(p_pedido_id uuid, p_aprovar boolean, p_motivo text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_pedido public.ia_credito_pedido_extra;
  v_lanc   uuid;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid()) THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: exige administrador' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_pedido FROM public.ia_credito_pedido_extra WHERE id = p_pedido_id FOR UPDATE;
  IF v_pedido.id IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: pedido % nao encontrado', p_pedido_id;
  END IF;
  IF v_pedido.situacao <> 'pendente' THEN
    RETURN jsonb_build_object('pedido_id', v_pedido.id, 'situacao', v_pedido.situacao, 'ja_decidido', true);
  END IF;

  IF p_aprovar THEN
    v_lanc := public.ia_credito_lancar(
      v_pedido.dp_colaborador_id, 'credito_extra', v_pedido.tokens_solicitados,
      'pedido:' || v_pedido.id::text, 'fator_x', 'ia_creditos_decidir_pedido'
    );
  END IF;

  UPDATE public.ia_credito_pedido_extra
     SET situacao = CASE WHEN p_aprovar THEN 'aprovado' ELSE 'recusado' END,
         decidido_por = auth.uid(),
         decidido_em = now(),
         decisao_motivo = p_motivo,
         lancamento_id = v_lanc
   WHERE id = p_pedido_id;

  RETURN jsonb_build_object('pedido_id', p_pedido_id, 'situacao',
    CASE WHEN p_aprovar THEN 'aprovado' ELSE 'recusado' END, 'lancamento_id', v_lanc);
END;
<<<<<<< HEAD
$$;

-- Renovacao mensal (idempotente por competencia). Teto de acumulo opcional.
=======
$$;-- Renovacao mensal (idempotente por competencia). Teto de acumulo opcional.
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE OR REPLACE FUNCTION public.ia_creditos_renovar_mensal(p_competencia date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_regra public.ia_credito_regra;
  v_compet date;
  v_colab record;
  v_cota bigint;
  v_saldo bigint;
  v_credito bigint;
  v_count int := 0;
  v_ignorados int := 0;
BEGIN
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL OR NOT v_regra.carteira_ativa THEN
    RETURN jsonb_build_object('aplicado', false, 'motivo', 'carteira_desligada');
  END IF;

  v_compet := COALESCE(p_competencia, date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date);

  FOR v_colab IN
    SELECT dp_colaborador_id FROM public.ia_credito_colaborador WHERE ativo ORDER BY dp_colaborador_id
  LOOP
    IF EXISTS (
      SELECT 1 FROM public.ia_credito_lancamento
       WHERE dp_colaborador_id = v_colab.dp_colaborador_id
         AND tipo = 'renovacao_mensal' AND competencia = v_compet
    ) THEN
      v_ignorados := v_ignorados + 1;
      CONTINUE;
    END IF;

    v_cota := public.ia_credito_cota_do_colaborador(v_colab.dp_colaborador_id);
    IF v_cota <= 0 THEN
      v_ignorados := v_ignorados + 1;
      CONTINUE;
    END IF;

    SELECT COALESCE(saldo_tokens, 0) INTO v_saldo FROM public.ia_credito_saldo
     WHERE dp_colaborador_id = v_colab.dp_colaborador_id;
    v_saldo := COALESCE(v_saldo, 0);

    v_credito := v_cota;
    IF v_regra.teto_acumulo_tokens IS NOT NULL AND (v_saldo + v_cota) > v_regra.teto_acumulo_tokens THEN
      v_credito := GREATEST(v_regra.teto_acumulo_tokens - v_saldo, 0);
    END IF;
    IF v_credito <= 0 THEN
      v_ignorados := v_ignorados + 1;
      CONTINUE;
    END IF;

    PERFORM public.ia_credito_lancar(
      v_colab.dp_colaborador_id, 'renovacao_mensal', v_credito,
      'renovacao:' || v_compet::text, 'fator_x', 'ia_creditos_renovar_mensal', NULL, NULL, NULL, v_compet
    );
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('aplicado', true, 'competencia', v_compet,
    'renovados', v_count, 'ignorados', v_ignorados);
END;
$$;

-- Consumidor de evento (colaborador.* e pedido.*). Idempotente por evento_id.
CREATE OR REPLACE FUNCTION public.ia_creditos_processar_evento(p_evento jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_evento_id text;
  v_tipo      text;
  v_ref       text;
  v_payload   jsonb;
  v_regra     public.ia_credito_regra;
  v_colab     public.ia_credito_colaborador;
  v_user      uuid;
  v_tokens    bigint;
  v_valor     numeric;
  v_efeito    jsonb := '{}'::jsonb;
  v_refs      text[];
  r           record;
BEGIN
  v_evento_id := COALESCE(p_evento->>'evento_id', p_evento->>'id');
  v_tipo      := COALESCE(p_evento->>'tipo', p_evento->>'event');
  v_payload   := COALESCE(p_evento->'payload', p_evento->'dados', '{}'::jsonb);
  v_ref       := COALESCE(p_evento->>'referencia', p_evento->>'id');

  IF v_evento_id IS NULL OR v_tipo IS NULL THEN
    RETURN jsonb_build_object('processado', false, 'motivo', 'evento sem id ou tipo');
  END IF;

  IF EXISTS (SELECT 1 FROM public.ia_credito_evento_processado WHERE evento_id = v_evento_id) THEN
    RETURN jsonb_build_object('processado', false, 'motivo', 'evento_ja_processado');
  END IF;

  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;

  IF v_tipo LIKE 'colaborador.%' THEN
    DECLARE
      v_dp_id text := COALESCE(v_payload->>'colaborador_id', v_payload->>'id');
      v_email text := lower(btrim(COALESCE(v_payload->>'email_corporativo', v_payload->>'email', '')));
      v_cargo text := COALESCE(v_payload->>'cargo', v_payload->>'funcao');
      v_ativo boolean := COALESCE((v_payload->>'ativo')::boolean, true);
    BEGIN
      IF v_dp_id IS NULL THEN
        RETURN jsonb_build_object('processado', false, 'motivo', 'colaborador sem id');
      END IF;

      SELECT id INTO v_user FROM auth.users WHERE lower(email) = v_email LIMIT 1;

      INSERT INTO public.ia_credito_colaborador AS c (
        dp_colaborador_id, user_id, email_corporativo, cargo, ativo, origem_evento_id, identificado_por
      ) VALUES (
        v_dp_id, v_user, COALESCE(NULLIF(v_email,''), v_dp_id), v_cargo, v_ativo, v_evento_id,
        CASE WHEN v_user IS NULL THEN 'manual' ELSE 'evento_email' END
      )
      ON CONFLICT (dp_colaborador_id) DO UPDATE SET
        user_id = COALESCE(EXCLUDED.user_id, c.user_id),
        email_corporativo = CASE WHEN c.identificado_por = 'manual' AND EXCLUDED.user_id IS NULL
                                 THEN c.email_corporativo ELSE COALESCE(NULLIF(EXCLUDED.email_corporativo,''), c.email_corporativo) END,
        cargo = COALESCE(EXCLUDED.cargo, c.cargo),
        ativo = EXCLUDED.ativo,
        origem_evento_id = EXCLUDED.origem_evento_id,
        identificado_por = CASE WHEN c.user_id IS NOT NULL THEN c.identificado_por ELSE EXCLUDED.identificado_por END,
        atualizado_em = now();

      v_efeito := jsonb_build_object('colaborador_id', v_dp_id, 'user_id', v_user, 'ativo', v_ativo);
    END;

  ELSIF v_tipo IN ('pedido.criado', 'pedido.formalizado') THEN
    IF NOT COALESCE(v_regra.carteira_ativa, false) THEN
      v_efeito := jsonb_build_object('credito', 'carteira_desligada');
    ELSE
      v_valor := COALESCE((v_payload->>'valor_total')::numeric, (v_payload->>'valor')::numeric, 0);
      v_refs := ARRAY[
        COALESCE(v_payload->>'pedido_id', v_ref),
        COALESCE(v_payload->>'id', v_ref)
      ];
      FOR r IN
        SELECT * FROM (VALUES
          ('closer', COALESCE(v_payload->>'closer_dp_colaborador_id', v_payload->>'closer_id'), v_regra.venda_closer_tokens),
          ('sdr',    COALESCE(v_payload->>'sdr_dp_colaborador_id',    v_payload->>'sdr_id'),    v_regra.venda_sdr_tokens)
        ) AS t(papel, dp_colaborador_id, tokens_por_venda)
      LOOP
        IF r.dp_colaborador_id IS NULL OR r.tokens_por_venda <= 0 THEN CONTINUE; END IF;
        CONTINUE WHEN v_regra.venda_x_reais <= 0;
        v_tokens := floor(v_valor / v_regra.venda_x_reais * r.tokens_por_venda)::bigint;
        IF v_tokens <= 0 THEN CONTINUE; END IF;
        IF NOT EXISTS (SELECT 1 FROM public.ia_credito_colaborador WHERE dp_colaborador_id = r.dp_colaborador_id) THEN
          CONTINUE;
        END IF;
        PERFORM public.ia_credito_lancar(
          r.dp_colaborador_id, 'venda', v_tokens, 'venda:' || COALESCE(v_refs[1], v_evento_id),
          'fator_x', 'ia_creditos_processar_evento', NULL, NULL, NULL,
          date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date
        );
        v_efeito := v_efeito || jsonb_build_object(r.papel, v_tokens);
      END LOOP;
    END IF;

  ELSIF v_tipo IN ('pedido.cancelado', 'pedido.cancelamento') THEN
    v_refs := ARRAY[
      COALESCE(v_payload->>'pedido_id', v_ref),
      COALESCE(v_payload->>'id', v_ref)
    ];
    FOR r IN
      SELECT dp_colaborador_id, id FROM public.ia_credito_lancamento
       WHERE tipo = 'venda' AND referencia = ANY (
         SELECT 'venda:' || x FROM unnest(v_refs) AS x WHERE x IS NOT NULL
       )
    LOOP
      PERFORM public.ia_credito_lancar(
        r.dp_colaborador_id, 'estorno_venda', -(
          SELECT tokens FROM public.ia_credito_lancamento WHERE id = r.id
        ), 'estorno:' || COALESCE(v_refs[1], v_evento_id),
        'fator_x', 'ia_creditos_processar_evento'
      );
      v_efeito := v_efeito || jsonb_build_object('estornado_' || r.dp_colaborador_id, true);
    END LOOP;

  ELSE
    INSERT INTO public.ia_credito_evento_processado (evento_id, tipo, efeito)
    VALUES (v_evento_id, v_tipo, jsonb_build_object('ignorado', true));
    RETURN jsonb_build_object('processado', false, 'motivo', 'tipo_sem_efeito');
  END IF;

  INSERT INTO public.ia_credito_evento_processado (evento_id, tipo, efeito)
  VALUES (v_evento_id, v_tipo, v_efeito)
  ON CONFLICT (evento_id) DO NOTHING;

  RETURN jsonb_build_object('processado', true, 'efeito', v_efeito);
END;
<<<<<<< HEAD
$$;

-- Dreno da caixa de eventos (tolera a tabela ainda ausente).
=======
$$;-- Dreno da caixa de eventos (tolera a tabela ainda ausente).
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE OR REPLACE FUNCTION public.ia_creditos_processar_inbox(p_limite int DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_total int := 0;
  r record;
BEGIN
  IF to_regclass('public.evento_inbox') IS NULL THEN
    RETURN jsonb_build_object('processados', 0, 'motivo', 'evento_inbox_ausente');
  END IF;

  FOR r IN EXECUTE
    'SELECT id, evento_id, tipo, payload FROM public.evento_inbox '
    'WHERE processado_em IS NULL ORDER BY recebido_em ASC LIMIT $1'
  USING COALESCE(p_limite, 100)
  LOOP
    PERFORM public.ia_creditos_processar_evento(
      jsonb_build_object('evento_id', r.evento_id, 'tipo', r.tipo, 'payload', r.payload)
    );
    EXECUTE 'UPDATE public.evento_inbox SET processado_em = now() WHERE id = $1' USING r.id;
    v_total := v_total + 1;
  END LOOP;

  RETURN jsonb_build_object('processados', v_total);
END;
$$;

CREATE OR REPLACE FUNCTION public.ia_creditos_painel()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_regra public.ia_credito_regra;
  v_colabs jsonb;
  v_pedidos jsonb;
  v_hist jsonb;
  v_compet date;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid()) THEN
    RAISE EXCEPTION 'ia_creditos_painel: exige administrador' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  v_compet := date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;

  SELECT COALESCE(jsonb_agg(x ORDER BY x->>'cargo', x->>'email'), '[]'::jsonb) INTO v_colabs FROM (
    SELECT jsonb_build_object(
      'dp_colaborador_id', c.dp_colaborador_id,
      'email', c.email_corporativo,
      'cargo', c.cargo,
      'ativo', c.ativo,
      'vinculado', c.user_id IS NOT NULL,
      'cota', public.ia_credito_cota_do_colaborador(c.dp_colaborador_id),
      'saldo', COALESCE(s.saldo_tokens, 0),
      'gasto_mes', COALESCE((
        SELECT sum(-l.tokens) FROM public.ia_credito_lancamento l
         WHERE l.dp_colaborador_id = c.dp_colaborador_id AND l.tipo = 'consumo' AND l.competencia = v_compet
      ), 0)
    ) AS x
    FROM public.ia_credito_colaborador c
    LEFT JOIN public.ia_credito_saldo s ON s.dp_colaborador_id = c.dp_colaborador_id
  ) t;

  SELECT COALESCE(jsonb_agg(x ORDER BY x->>'criado_em' DESC), '[]'::jsonb) INTO v_pedidos FROM (
    SELECT jsonb_build_object(
      'id', p.id, 'dp_colaborador_id', p.dp_colaborador_id, 'email', c.email_corporativo,
      'tokens', p.tokens_solicitados, 'motivo', p.motivo, 'situacao', p.situacao,
      'criado_em', p.criado_em, 'decidido_em', p.decidido_em, 'decisao_motivo', p.decisao_motivo
    ) AS x
    FROM public.ia_credito_pedido_extra p
    JOIN public.ia_credito_colaborador c ON c.dp_colaborador_id = p.dp_colaborador_id
    UNION ALL
    SELECT jsonb_build_object('id', NULL, 'situacao', 'nenhum', 'criado_em', now()) WHERE NOT EXISTS (
      SELECT 1 FROM public.ia_credito_pedido_extra
    )
  ) t;

  SELECT COALESCE(jsonb_agg(x ORDER BY x->>'criado_em' DESC), '[]'::jsonb) INTO v_hist FROM (
    SELECT jsonb_build_object(
      'id', id, 'criado_em', criado_em, 'motivo', motivo, 'carteira_ativa', carteira_ativa,
      'cota_mensal_padrao_tokens', cota_mensal_padrao_tokens, 'cota_por_cargo', cota_por_cargo,
      'excecoes', excecoes, 'venda_x_reais', venda_x_reais,
      'venda_closer_tokens', venda_closer_tokens, 'venda_sdr_tokens', venda_sdr_tokens,
      'provedor', provedor, 'modelo', modelo, 'teto_acumulo_tokens', teto_acumulo_tokens
    ) AS x
    FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 20
  ) t;

  RETURN jsonb_build_object(
    'regra', jsonb_build_object(
      'id', v_regra.id, 'carteira_ativa', COALESCE(v_regra.carteira_ativa, false),
      'cota_mensal_padrao_tokens', COALESCE(v_regra.cota_mensal_padrao_tokens, 0),
      'cota_por_cargo', COALESCE(v_regra.cota_por_cargo, '{}'::jsonb),
      'excecoes', COALESCE(v_regra.excecoes, '{}'::jsonb),
      'venda_x_reais', COALESCE(v_regra.venda_x_reais, 0),
      'venda_closer_tokens', COALESCE(v_regra.venda_closer_tokens, 0),
      'venda_sdr_tokens', COALESCE(v_regra.venda_sdr_tokens, 0),
      'provedor', v_regra.provedor, 'modelo', v_regra.modelo,
      'teto_acumulo_tokens', v_regra.teto_acumulo_tokens, 'criado_em', v_regra.criado_em
    ),
    'competencia', v_compet,
    'colaboradores', v_colabs,
    'pedidos', v_pedidos,
    'historico_regras', v_hist
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ia_creditos_salvar_regra(p_regra jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid()) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: exige administrador' USING ERRCODE = '42501';
  END IF;

  IF p_regra->>'motivo' IS NULL OR btrim(p_regra->>'motivo') = '' THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: informe o motivo da mudanca (historico append-only)';
  END IF;

  INSERT INTO public.ia_credito_regra (
    carteira_ativa, cota_mensal_padrao_tokens, cota_por_cargo, excecoes,
    venda_x_reais, venda_closer_tokens, venda_sdr_tokens,
    provedor, modelo, teto_acumulo_tokens, criado_por, motivo
  ) VALUES (
    COALESCE((p_regra->>'carteira_ativa')::boolean, false),
    COALESCE((p_regra->>'cota_mensal_padrao_tokens')::bigint, 0),
    COALESCE(p_regra->'cota_por_cargo', '{}'::jsonb),
    COALESCE(p_regra->'excecoes', '{}'::jsonb),
    COALESCE((p_regra->>'venda_x_reais')::numeric, 0),
    COALESCE((p_regra->>'venda_closer_tokens')::bigint, 0),
    COALESCE((p_regra->>'venda_sdr_tokens')::bigint, 0),
    p_regra->>'provedor', p_regra->>'modelo',
    NULLIF(p_regra->>'teto_acumulo_tokens','')::bigint,
    auth.uid(), btrim(p_regra->>'motivo')
  ) RETURNING id INTO v_id;

  RETURN jsonb_build_object('regra_id', v_id);
END;
$$;

-- 8. RLS e privilegios
ALTER TABLE public.ia_credito_colaborador        ENABLE ROW LEVEL SECURITY;
<<<<<<< HEAD

ALTER TABLE public.ia_credito_regra              ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ia_credito_lancamento         ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ia_credito_pedido_extra       ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ia_credito_evento_processado  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ia_credito_saldo FROM anon;

REVOKE ALL ON public.ia_credito_colaborador, public.ia_credito_regra,
  public.ia_credito_lancamento, public.ia_credito_pedido_extra,
  public.ia_credito_evento_processado FROM anon;

GRANT SELECT ON public.ia_credito_colaborador, public.ia_credito_regra,
  public.ia_credito_lancamento, public.ia_credito_pedido_extra TO authenticated;

=======
ALTER TABLE public.ia_credito_regra              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ia_credito_lancamento         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ia_credito_pedido_extra       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ia_credito_evento_processado  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ia_credito_saldo FROM anon;
REVOKE ALL ON public.ia_credito_colaborador, public.ia_credito_regra,
  public.ia_credito_lancamento, public.ia_credito_pedido_extra,
  public.ia_credito_evento_processado FROM anon;
GRANT SELECT ON public.ia_credito_colaborador, public.ia_credito_regra,
  public.ia_credito_lancamento, public.ia_credito_pedido_extra TO authenticated;
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
REVOKE INSERT, UPDATE, DELETE ON public.ia_credito_colaborador, public.ia_credito_regra,
  public.ia_credito_lancamento, public.ia_credito_pedido_extra,
  public.ia_credito_evento_processado FROM authenticated, anon;

DROP POLICY IF EXISTS ia_credito_colaborador_self ON public.ia_credito_colaborador;
<<<<<<< HEAD

CREATE POLICY ia_credito_colaborador_self ON public.ia_credito_colaborador
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS ia_credito_colaborador_admin ON public.ia_credito_colaborador;

=======
CREATE POLICY ia_credito_colaborador_self ON public.ia_credito_colaborador
  FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS ia_credito_colaborador_admin ON public.ia_credito_colaborador;
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE POLICY ia_credito_colaborador_admin ON public.ia_credito_colaborador
  FOR SELECT TO authenticated
  USING (public.is_workspace_admin(auth.uid()));

DROP POLICY IF EXISTS ia_credito_regra_admin ON public.ia_credito_regra;
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE POLICY ia_credito_regra_admin ON public.ia_credito_regra
  FOR SELECT TO authenticated
  USING (public.is_workspace_admin(auth.uid()));

DROP POLICY IF EXISTS ia_credito_lancamento_self ON public.ia_credito_lancamento;
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE POLICY ia_credito_lancamento_self ON public.ia_credito_lancamento
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.ia_credito_colaborador c
     WHERE c.dp_colaborador_id = ia_credito_lancamento.dp_colaborador_id AND c.user_id = auth.uid()
  ));
<<<<<<< HEAD

DROP POLICY IF EXISTS ia_credito_lancamento_admin ON public.ia_credito_lancamento;

=======
DROP POLICY IF EXISTS ia_credito_lancamento_admin ON public.ia_credito_lancamento;
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE POLICY ia_credito_lancamento_admin ON public.ia_credito_lancamento
  FOR SELECT TO authenticated
  USING (public.is_workspace_admin(auth.uid()));

DROP POLICY IF EXISTS ia_credito_pedido_extra_self ON public.ia_credito_pedido_extra;
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE POLICY ia_credito_pedido_extra_self ON public.ia_credito_pedido_extra
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.ia_credito_colaborador c
     WHERE c.dp_colaborador_id = ia_credito_pedido_extra.dp_colaborador_id AND c.user_id = auth.uid()
  ));
<<<<<<< HEAD

DROP POLICY IF EXISTS ia_credito_pedido_extra_admin ON public.ia_credito_pedido_extra;

=======
DROP POLICY IF EXISTS ia_credito_pedido_extra_admin ON public.ia_credito_pedido_extra;
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE POLICY ia_credito_pedido_extra_admin ON public.ia_credito_pedido_extra
  FOR SELECT TO authenticated
  USING (public.is_workspace_admin(auth.uid()));

DROP POLICY IF EXISTS ia_credito_evento_processado_nada ON public.ia_credito_evento_processado;
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE POLICY ia_credito_evento_processado_nada ON public.ia_credito_evento_processado
  FOR SELECT TO authenticated USING (false);

REVOKE ALL ON FUNCTION public.ia_credito_cota_do_colaborador(text) FROM PUBLIC, anon, authenticated;
<<<<<<< HEAD

REVOKE ALL ON FUNCTION public.ia_credito_lancar(text,text,bigint,text,text,text,uuid,text,numeric,date) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.ia_creditos_renovar_mensal(date) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.ia_creditos_processar_evento(jsonb) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.ia_creditos_processar_inbox(int) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.ia_creditos_consumir(uuid,bigint,text,text,text,uuid,text,numeric) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.ia_credito_autorizado(uuid) FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.ia_creditos_painel() FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.ia_creditos_salvar_regra(jsonb) FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.ia_creditos_decidir_pedido(uuid,boolean,text) FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.ia_credito_portao(uuid) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.ia_creditos_meus() FROM PUBLIC, anon;

=======
REVOKE ALL ON FUNCTION public.ia_credito_lancar(text,text,bigint,text,text,text,uuid,text,numeric,date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ia_creditos_renovar_mensal(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ia_creditos_processar_evento(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ia_creditos_processar_inbox(int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ia_creditos_consumir(uuid,bigint,text,text,text,uuid,text,numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ia_credito_autorizado(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ia_creditos_painel() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ia_creditos_salvar_regra(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ia_creditos_decidir_pedido(uuid,boolean,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ia_credito_portao(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ia_creditos_meus() FROM PUBLIC, anon;
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
REVOKE ALL ON FUNCTION public.ia_creditos_pedir_extra(bigint,text) FROM PUBLIC, anon;

-- Explicitos (as politicas ja cobrem, mas o grant nao pode faltar nem sobrar).
GRANT EXECUTE ON FUNCTION public.ia_creditos_meus() TO authenticated;
<<<<<<< HEAD

GRANT EXECUTE ON FUNCTION public.ia_creditos_pedir_extra(bigint,text) TO authenticated;

GRANT EXECUTE ON FUNCTION public.ia_creditos_painel() TO authenticated;

GRANT EXECUTE ON FUNCTION public.ia_creditos_salvar_regra(jsonb) TO authenticated;

GRANT EXECUTE ON FUNCTION public.ia_creditos_decidir_pedido(uuid,boolean,text) TO authenticated;

GRANT EXECUTE ON FUNCTION public.ia_credito_portao(uuid) TO service_role, authenticated;

GRANT EXECUTE ON FUNCTION public.ia_creditos_consumir(uuid,bigint,text,text,text,uuid,text,numeric) TO service_role, authenticated;

GRANT EXECUTE ON FUNCTION public.ia_credito_autorizado(uuid) TO service_role, authenticated;

GRANT EXECUTE ON FUNCTION public.ia_credito_lancar(text,text,bigint,text,text,text,uuid,text,numeric,date) TO service_role;

GRANT EXECUTE ON FUNCTION public.ia_credito_cota_do_colaborador(text) TO service_role;

GRANT EXECUTE ON FUNCTION public.ia_creditos_renovar_mensal(date) TO service_role;

GRANT EXECUTE ON FUNCTION public.ia_creditos_processar_evento(jsonb) TO service_role;

GRANT EXECUTE ON FUNCTION public.ia_creditos_processar_inbox(int) TO service_role;

GRANT EXECUTE ON FUNCTION public.ia_creditos_consumir(uuid,bigint,text,text,text,uuid,text,numeric) TO service_role;

=======
GRANT EXECUTE ON FUNCTION public.ia_creditos_pedir_extra(bigint,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ia_creditos_painel() TO authenticated;
GRANT EXECUTE ON FUNCTION public.ia_creditos_salvar_regra(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ia_creditos_decidir_pedido(uuid,boolean,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ia_credito_portao(uuid) TO service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.ia_creditos_consumir(uuid,bigint,text,text,text,uuid,text,numeric) TO service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.ia_credito_autorizado(uuid) TO service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.ia_credito_lancar(text,text,bigint,text,text,text,uuid,text,numeric,date) TO service_role;
GRANT EXECUTE ON FUNCTION public.ia_credito_cota_do_colaborador(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.ia_creditos_renovar_mensal(date) TO service_role;
GRANT EXECUTE ON FUNCTION public.ia_creditos_processar_evento(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.ia_creditos_processar_inbox(int) TO service_role;
GRANT EXECUTE ON FUNCTION public.ia_creditos_consumir(uuid,bigint,text,text,text,uuid,text,numeric) TO service_role;
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
GRANT SELECT ON public.ia_credito_saldo TO service_role;

-- 9. Cron (guardado: sem pg_cron nada acontece e nada quebra)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      PERFORM cron.unschedule('ia-creditos-renovacao-mensal');
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    BEGIN
      PERFORM cron.unschedule('ia-creditos-eventos');
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    PERFORM cron.schedule('ia-creditos-renovacao-mensal', '0 4 1 * *',
      $cron$SELECT public.ia_creditos_renovar_mensal()$cron$);
    PERFORM cron.schedule('ia-creditos-eventos', '*/5 * * * *',
      $cron$SELECT public.ia_creditos_processar_inbox(200)$cron$);
  END IF;
END;
$$;

COMMENT ON TABLE public.ia_credito_colaborador IS
  'Vinculo colaborador (dono: Departamento Pessoal) -> usuario. Casado pelo e-mail corporativo do evento colaborador.*.';
<<<<<<< HEAD

COMMENT ON TABLE public.ia_credito_regra IS
  'Versao vigente da carteira (append-only). carteira_ativa nasce false: ligar so depois de definir cotas.';

COMMENT ON TABLE public.ia_credito_lancamento IS
  'Extrato da carteira em tokens, com cadeia de hash. So acrescimo: sem UPDATE/DELETE.';

COMMENT ON FUNCTION public.ia_credito_portao(uuid) IS
  'Portao unico consultado pelo llm-gateway. carteira_desligada e sem_vinculo_dp liberam a IA.';
=======
COMMENT ON TABLE public.ia_credito_regra IS
  'Versao vigente da carteira (append-only). carteira_ativa nasce false: ligar so depois de definir cotas.';
COMMENT ON TABLE public.ia_credito_lancamento IS
  'Extrato da carteira em tokens, com cadeia de hash. So acrescimo: sem UPDATE/DELETE.';
COMMENT ON FUNCTION public.ia_credito_portao(uuid) IS
  'Portao unico consultado pelo llm-gateway. carteira_desligada e sem_vinculo_dp liberam a IA.';
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
