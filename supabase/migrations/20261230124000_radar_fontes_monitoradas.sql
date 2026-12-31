-- Radar de concorrentes: lista administrada das fontes que os agentes coletam
-- (plano de IA, etapas 495 a 497; pedido do dono em 30/12/2026).
--
-- O que esta migration cria:
--   * radar_fonte            uma linha por concorrente/fonte, com uma chave por tipo de coleta;
--   * radar_fonte_historico  quem mudou o que e quando (so acrescimo);
--   * radar_administra()     quem pode mexer: administrador da plataforma;
--   * radar_fontes_listar(), radar_fonte_salvar(), radar_fonte_mudar_estado(),
--     radar_fonte_historico_listar()  unica porta de leitura e escrita da tela.
--
-- Regras de negocio garantidas aqui (primeira versao, o dono corrige):
--   1. so administrador da plataforma le e grava;
--   2. tres estados: ativo, pausado e retirado; retirado so volta para ativo;
--   3. retirar nao apaga: DELETE e TRUNCATE sao recusados;
--   4. cada coleta tem chave propria por fonte;
--   5. ao incluir concorrente nacional entram ligadas postagens, marcados e seguidos;
--      seguidores e comentarios entram desligados;
--   6. teto de seguidores por fonte: de 100 a 5.000;
--   8. perfil, pagina e site nao se repetem;
--  10. marcados, comentarios, seguidos e seguidores so valem para concorrente nacional;
--  12. toda mudanca fica no historico.
--
-- Fica para depois (nao esta nesta migration): agendador que le a lista e gera os pedidos
-- de coleta, estimativa de custo e teto mensal, pausa automatica de perfil privado e o
-- aviso de cliente ativo no Singu.
--
-- Volta: docs/db/voltas/20261230124000_radar_fontes_monitoradas.volta.sql (derruba o que esta
-- migration criou e recusa quando ha fonte cadastrada). Na tela, retirar uma fonte nao apaga:
-- a linha continua em radar_fonte, entao a volta so roda quando a lista esta vazia.

CREATE TABLE IF NOT EXISTS public.radar_fonte (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  tipo text NOT NULL,
  instagram text,
  linkedin text,
  site text,
  singu_concorrente_id uuid,
  estado text NOT NULL DEFAULT 'ativo',
  coleta_postagens boolean NOT NULL DEFAULT false,
  coleta_marcados boolean NOT NULL DEFAULT false,
  coleta_comentarios boolean NOT NULL DEFAULT false,
  coleta_seguidos boolean NOT NULL DEFAULT false,
  coleta_seguidores boolean NOT NULL DEFAULT false,
  coleta_linkedin boolean NOT NULL DEFAULT false,
  coleta_site boolean NOT NULL DEFAULT false,
  teto_seguidores integer NOT NULL DEFAULT 5000,
  observacao text,
  criado_por uuid,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_por uuid,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT radar_fonte_nome CHECK (char_length(btrim(nome)) BETWEEN 2 AND 120),
  CONSTRAINT radar_fonte_tipo CHECK (
    tipo IN ('concorrente_nacional', 'concorrente_externo', 'fornecedor', 'feira', 'associacao')
  ),
  CONSTRAINT radar_fonte_estado CHECK (estado IN ('ativo', 'pausado', 'retirado')),
  CONSTRAINT radar_fonte_instagram CHECK (instagram IS NULL OR instagram ~ '^[a-z0-9._]{1,30}$'),
  CONSTRAINT radar_fonte_linkedin CHECK (linkedin IS NULL OR linkedin ~ '^[a-z0-9._%-]{1,100}$'),
  CONSTRAINT radar_fonte_site CHECK (
    site IS NULL OR (site ~ '^https?://[^[:space:]]{3,}$' AND char_length(site) <= 300)
  ),
  CONSTRAINT radar_fonte_tem_endereco CHECK (
    instagram IS NOT NULL OR linkedin IS NOT NULL OR site IS NOT NULL
  ),
  CONSTRAINT radar_fonte_coleta_pede_instagram CHECK (
    instagram IS NOT NULL
    OR NOT (coleta_postagens OR coleta_marcados OR coleta_comentarios OR coleta_seguidos OR coleta_seguidores)
  ),
  CONSTRAINT radar_fonte_coleta_pede_linkedin CHECK (linkedin IS NOT NULL OR NOT coleta_linkedin),
  CONSTRAINT radar_fonte_coleta_pede_site CHECK (site IS NOT NULL OR NOT coleta_site),
  CONSTRAINT radar_fonte_coleta_so_nacional CHECK (
    tipo = 'concorrente_nacional'
    OR NOT (coleta_marcados OR coleta_comentarios OR coleta_seguidos OR coleta_seguidores)
  ),
  CONSTRAINT radar_fonte_teto_seguidores CHECK (teto_seguidores BETWEEN 100 AND 5000)
);

COMMENT ON TABLE public.radar_fonte IS
  'Radar de concorrentes: fontes que os agentes acompanham. Leitura e escrita so pelas funcoes radar_fonte*.';

CREATE UNIQUE INDEX IF NOT EXISTS radar_fonte_instagram_unico
  ON public.radar_fonte (instagram) WHERE instagram IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS radar_fonte_linkedin_unico
  ON public.radar_fonte (linkedin) WHERE linkedin IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS radar_fonte_site_unico
  ON public.radar_fonte (lower(site)) WHERE site IS NOT NULL;
CREATE INDEX IF NOT EXISTS radar_fonte_estado_idx ON public.radar_fonte (estado);

CREATE TABLE IF NOT EXISTS public.radar_fonte_historico (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fonte_id uuid NOT NULL REFERENCES public.radar_fonte (id),
  acao text NOT NULL,
  antes jsonb,
  depois jsonb NOT NULL,
  feito_por uuid,
  feito_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT radar_fonte_historico_acao CHECK (
    acao IN ('incluiu', 'editou', 'pausou', 'retomou', 'retirou', 'reativou')
  )
);

COMMENT ON TABLE public.radar_fonte_historico IS
  'Radar de concorrentes: quem mudou o que e quando. So acrescimo.';

CREATE INDEX IF NOT EXISTS radar_fonte_historico_fonte_idx
  ON public.radar_fonte_historico (fonte_id, feito_em DESC);

-- Quem administra a lista: administrador da plataforma (o proprietario e o coordenador de TI).
CREATE OR REPLACE FUNCTION public.radar_administra()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT COALESCE(public.is_platform_admin((SELECT auth.uid())), false);
$$;

ALTER TABLE public.radar_fonte ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.radar_fonte_historico ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.radar_fonte, public.radar_fonte_historico FROM anon, authenticated;
GRANT SELECT ON public.radar_fonte, public.radar_fonte_historico TO authenticated;
GRANT SELECT ON public.radar_fonte, public.radar_fonte_historico TO service_role;

DROP POLICY IF EXISTS radar_fonte_leitura ON public.radar_fonte;
CREATE POLICY radar_fonte_leitura ON public.radar_fonte
  FOR SELECT TO authenticated USING ((SELECT public.radar_administra()));

DROP POLICY IF EXISTS radar_fonte_historico_leitura ON public.radar_fonte_historico;
CREATE POLICY radar_fonte_historico_leitura ON public.radar_fonte_historico
  FOR SELECT TO authenticated USING ((SELECT public.radar_administra()));

-- Retirar nao apaga; historico e so acrescimo.
CREATE OR REPLACE FUNCTION public.radar_fonte_trava()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Radar de concorrentes: % nao e permitido em %', TG_OP, TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS radar_fonte_sem_delete ON public.radar_fonte;
CREATE TRIGGER radar_fonte_sem_delete
  BEFORE DELETE ON public.radar_fonte
  FOR EACH ROW EXECUTE FUNCTION public.radar_fonte_trava();

DROP TRIGGER IF EXISTS radar_fonte_sem_truncate ON public.radar_fonte;
CREATE TRIGGER radar_fonte_sem_truncate
  BEFORE TRUNCATE ON public.radar_fonte
  FOR EACH STATEMENT EXECUTE FUNCTION public.radar_fonte_trava();

DROP TRIGGER IF EXISTS radar_fonte_historico_so_acrescimo ON public.radar_fonte_historico;
CREATE TRIGGER radar_fonte_historico_so_acrescimo
  BEFORE UPDATE OR DELETE ON public.radar_fonte_historico
  FOR EACH ROW EXECUTE FUNCTION public.radar_fonte_trava();

DROP TRIGGER IF EXISTS radar_fonte_historico_sem_truncate ON public.radar_fonte_historico;
CREATE TRIGGER radar_fonte_historico_sem_truncate
  BEFORE TRUNCATE ON public.radar_fonte_historico
  FOR EACH STATEMENT EXECUTE FUNCTION public.radar_fonte_trava();

-- Lista inteira, com os retirados no fim.
CREATE OR REPLACE FUNCTION public.radar_fontes_listar()
RETURNS SETOF public.radar_fonte
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.radar_administra() THEN
    RAISE EXCEPTION 'radar_sem_permissao' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT f.* FROM public.radar_fonte AS f
    ORDER BY (f.estado = 'retirado'), lower(f.nome);
END;
$$;

CREATE OR REPLACE FUNCTION public.radar_fonte_historico_listar(p_id uuid)
RETURNS SETOF public.radar_fonte_historico
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.radar_administra() THEN
    RAISE EXCEPTION 'radar_sem_permissao' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT h.* FROM public.radar_fonte_historico AS h
    WHERE h.fonte_id = p_id
    ORDER BY h.feito_em DESC, h.id DESC
    LIMIT 100;
END;
$$;

-- Inclui (p_id nulo) ou edita uma fonte. Campo ausente em p_dados fica como estava.
CREATE OR REPLACE FUNCTION public.radar_fonte_salvar(p_id uuid, p_dados jsonb)
RETURNS public.radar_fonte
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_antes public.radar_fonte;
  v_novo public.radar_fonte;
  v_nome text;
  v_tipo text;
  v_ig text;
  v_li text;
  v_site text;
  v_teto integer;
  v_nacional boolean;
  v_post boolean;
  v_marc boolean;
  v_come boolean;
  v_sgdo boolean;
  v_sgdr boolean;
  v_cli boolean;
  v_csite boolean;
BEGIN
  IF NOT public.radar_administra() THEN
    RAISE EXCEPTION 'radar_sem_permissao' USING ERRCODE = '42501';
  END IF;
  IF p_dados IS NULL OR jsonb_typeof(p_dados) <> 'object' THEN
    RAISE EXCEPTION 'radar_dados_invalidos' USING ERRCODE = '22023';
  END IF;

  IF p_id IS NOT NULL THEN
    SELECT f.* INTO v_antes FROM public.radar_fonte AS f WHERE f.id = p_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'radar_fonte_inexistente' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  v_nome := btrim(COALESCE(p_dados ->> 'nome', v_antes.nome, ''));
  IF char_length(v_nome) < 2 OR char_length(v_nome) > 120 THEN
    RAISE EXCEPTION 'radar_nome_invalido' USING ERRCODE = '22023';
  END IF;

  v_tipo := COALESCE(p_dados ->> 'tipo', v_antes.tipo);
  IF v_tipo IS NULL OR v_tipo NOT IN
     ('concorrente_nacional', 'concorrente_externo', 'fornecedor', 'feira', 'associacao') THEN
    RAISE EXCEPTION 'radar_tipo_invalido' USING ERRCODE = '22023';
  END IF;
  v_nacional := (v_tipo = 'concorrente_nacional');

  IF p_dados ? 'instagram' THEN
    v_ig := lower(btrim(COALESCE(p_dados ->> 'instagram', '')));
    v_ig := regexp_replace(v_ig, '^(https?://)?(www\.)?instagram\.com/', '');
    v_ig := regexp_replace(v_ig, '[/?#].*$', '');
    v_ig := NULLIF(regexp_replace(v_ig, '^@', ''), '');
  ELSE
    v_ig := v_antes.instagram;
  END IF;
  IF v_ig IS NOT NULL AND (v_ig !~ '^[a-z0-9._]{1,30}$' OR v_ig ~ '(^|\.)instagram\.com$') THEN
    RAISE EXCEPTION 'radar_instagram_invalido' USING ERRCODE = '22023';
  END IF;

  IF p_dados ? 'linkedin' THEN
    v_li := lower(btrim(COALESCE(p_dados ->> 'linkedin', '')));
    v_li := regexp_replace(v_li, '^(https?://)?([a-z]{2,3}\.)?linkedin\.com/(company|school|showcase)/', '');
    v_li := NULLIF(regexp_replace(v_li, '[/?#].*$', ''), '');
  ELSE
    v_li := v_antes.linkedin;
  END IF;
  IF v_li IS NOT NULL AND (v_li !~ '^[a-z0-9._%-]{1,100}$' OR v_li ~ '(^|\.)linkedin\.com$') THEN
    RAISE EXCEPTION 'radar_linkedin_invalido' USING ERRCODE = '22023';
  END IF;

  IF p_dados ? 'site' THEN
    v_site := NULLIF(btrim(COALESCE(p_dados ->> 'site', '')), '');
    IF v_site IS NOT NULL AND v_site !~* '^https?://' THEN
      v_site := 'https://' || v_site;
    END IF;
    v_site := regexp_replace(v_site, '/+$', '');
    -- Protocolo e dominio em minusculas; o caminho fica como veio.
    v_site := lower(substring(v_site FROM '^[a-zA-Z]+://[^/]+')) || substring(v_site FROM '^[a-zA-Z]+://[^/]+(.*)$');
  ELSE
    v_site := v_antes.site;
  END IF;
  IF v_site IS NOT NULL AND (v_site !~ '^https?://[^[:space:]]{3,}$' OR char_length(v_site) > 300) THEN
    RAISE EXCEPTION 'radar_site_invalido' USING ERRCODE = '22023';
  END IF;

  IF v_ig IS NULL AND v_li IS NULL AND v_site IS NULL THEN
    RAISE EXCEPTION 'radar_sem_endereco' USING ERRCODE = '22023';
  END IF;

  v_teto := COALESCE((p_dados ->> 'teto_seguidores')::integer, v_antes.teto_seguidores, 5000);
  IF v_teto < 100 OR v_teto > 5000 THEN
    RAISE EXCEPTION 'radar_teto_seguidores_invalido' USING ERRCODE = '22023';
  END IF;

  -- Chave ausente: na inclusao vale o padrao do tipo; na edicao fica como estava.
  v_post := COALESCE((p_dados ->> 'coleta_postagens')::boolean, v_antes.coleta_postagens, v_ig IS NOT NULL);
  v_marc := COALESCE((p_dados ->> 'coleta_marcados')::boolean, v_antes.coleta_marcados, v_nacional AND v_ig IS NOT NULL);
  v_sgdo := COALESCE((p_dados ->> 'coleta_seguidos')::boolean, v_antes.coleta_seguidos, v_nacional AND v_ig IS NOT NULL);
  v_sgdr := COALESCE((p_dados ->> 'coleta_seguidores')::boolean, v_antes.coleta_seguidores, false);
  v_come := COALESCE((p_dados ->> 'coleta_comentarios')::boolean, v_antes.coleta_comentarios, false);
  v_cli := COALESCE((p_dados ->> 'coleta_linkedin')::boolean, v_antes.coleta_linkedin, v_li IS NOT NULL);
  v_csite := COALESCE((p_dados ->> 'coleta_site')::boolean, v_antes.coleta_site, v_site IS NOT NULL);

  -- Endereco que saiu na edicao leva junto as coletas que dependiam dele.
  IF v_ig IS NULL AND NOT (p_dados ?| ARRAY['coleta_postagens', 'coleta_marcados', 'coleta_comentarios', 'coleta_seguidos', 'coleta_seguidores']) THEN
    v_post := false; v_marc := false; v_come := false; v_sgdo := false; v_sgdr := false;
  END IF;
  IF v_li IS NULL AND NOT (p_dados ? 'coleta_linkedin') THEN
    v_cli := false;
  END IF;
  IF v_site IS NULL AND NOT (p_dados ? 'coleta_site') THEN
    v_csite := false;
  END IF;
  -- Tipo que deixou de ser concorrente nacional perde as coletas que so valem para ele.
  IF NOT v_nacional AND NOT (p_dados ?| ARRAY['coleta_marcados', 'coleta_comentarios', 'coleta_seguidos', 'coleta_seguidores']) THEN
    v_marc := false; v_come := false; v_sgdo := false; v_sgdr := false;
  END IF;

  IF v_ig IS NULL AND (v_post OR v_marc OR v_come OR v_sgdo OR v_sgdr) THEN
    RAISE EXCEPTION 'radar_coleta_sem_instagram' USING ERRCODE = '22023';
  END IF;
  IF v_li IS NULL AND v_cli THEN
    RAISE EXCEPTION 'radar_coleta_sem_linkedin' USING ERRCODE = '22023';
  END IF;
  IF v_site IS NULL AND v_csite THEN
    RAISE EXCEPTION 'radar_coleta_sem_site' USING ERRCODE = '22023';
  END IF;
  IF NOT v_nacional AND (v_marc OR v_come OR v_sgdo OR v_sgdr) THEN
    RAISE EXCEPTION 'radar_coleta_so_concorrente_nacional' USING ERRCODE = '22023';
  END IF;

  BEGIN
    IF p_id IS NULL THEN
      INSERT INTO public.radar_fonte (
        nome, tipo, instagram, linkedin, site, singu_concorrente_id, estado,
        coleta_postagens, coleta_marcados, coleta_comentarios, coleta_seguidos,
        coleta_seguidores, coleta_linkedin, coleta_site, teto_seguidores, observacao,
        criado_por, atualizado_por
      ) VALUES (
        v_nome, v_tipo, v_ig, v_li, v_site, (p_dados ->> 'singu_concorrente_id')::uuid, 'ativo',
        v_post, v_marc, v_come, v_sgdo, v_sgdr, v_cli, v_csite, v_teto,
        NULLIF(btrim(COALESCE(p_dados ->> 'observacao', '')), ''),
        v_uid, v_uid
      )
      RETURNING * INTO v_novo;
    ELSE
      UPDATE public.radar_fonte AS f SET
        nome = v_nome,
        tipo = v_tipo,
        instagram = v_ig,
        linkedin = v_li,
        site = v_site,
        singu_concorrente_id = CASE WHEN p_dados ? 'singu_concorrente_id'
          THEN (p_dados ->> 'singu_concorrente_id')::uuid ELSE f.singu_concorrente_id END,
        coleta_postagens = v_post,
        coleta_marcados = v_marc,
        coleta_comentarios = v_come,
        coleta_seguidos = v_sgdo,
        coleta_seguidores = v_sgdr,
        coleta_linkedin = v_cli,
        coleta_site = v_csite,
        teto_seguidores = v_teto,
        observacao = CASE WHEN p_dados ? 'observacao'
          THEN NULLIF(btrim(COALESCE(p_dados ->> 'observacao', '')), '') ELSE f.observacao END,
        atualizado_por = v_uid,
        atualizado_em = now()
      WHERE f.id = p_id
      RETURNING * INTO v_novo;
    END IF;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'radar_endereco_repetido' USING ERRCODE = '23505';
  END;

  IF p_id IS NULL THEN
    INSERT INTO public.radar_fonte_historico (fonte_id, acao, antes, depois, feito_por)
    VALUES (v_novo.id, 'incluiu', NULL, to_jsonb(v_novo), v_uid);
  ELSIF (to_jsonb(v_novo) - 'atualizado_por' - 'atualizado_em')
     IS DISTINCT FROM (to_jsonb(v_antes) - 'atualizado_por' - 'atualizado_em') THEN
    INSERT INTO public.radar_fonte_historico (fonte_id, acao, antes, depois, feito_por)
    VALUES (v_novo.id, 'editou', to_jsonb(v_antes), to_jsonb(v_novo), v_uid);
  END IF;

  RETURN v_novo;
END;
$$;

-- Pausa, retoma, retira ou reativa. Retirado so volta para ativo.
CREATE OR REPLACE FUNCTION public.radar_fonte_mudar_estado(p_id uuid, p_estado text)
RETURNS public.radar_fonte
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_antes public.radar_fonte;
  v_novo public.radar_fonte;
  v_acao text;
BEGIN
  IF NOT public.radar_administra() THEN
    RAISE EXCEPTION 'radar_sem_permissao' USING ERRCODE = '42501';
  END IF;
  IF p_estado IS NULL OR p_estado NOT IN ('ativo', 'pausado', 'retirado') THEN
    RAISE EXCEPTION 'radar_estado_invalido' USING ERRCODE = '22023';
  END IF;

  SELECT f.* INTO v_antes FROM public.radar_fonte AS f WHERE f.id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'radar_fonte_inexistente' USING ERRCODE = 'P0002';
  END IF;
  IF v_antes.estado = p_estado THEN
    RETURN v_antes;
  END IF;
  IF v_antes.estado = 'retirado' AND p_estado <> 'ativo' THEN
    RAISE EXCEPTION 'radar_transicao_invalida' USING ERRCODE = '22023';
  END IF;

  v_acao := CASE
    WHEN p_estado = 'pausado' THEN 'pausou'
    WHEN p_estado = 'retirado' THEN 'retirou'
    WHEN v_antes.estado = 'retirado' THEN 'reativou'
    ELSE 'retomou'
  END;

  UPDATE public.radar_fonte AS f
     SET estado = p_estado, atualizado_por = v_uid, atualizado_em = now()
   WHERE f.id = p_id
  RETURNING * INTO v_novo;

  INSERT INTO public.radar_fonte_historico (fonte_id, acao, antes, depois, feito_por)
  VALUES (v_novo.id, v_acao, to_jsonb(v_antes), to_jsonb(v_novo), v_uid);

  RETURN v_novo;
END;
$$;

REVOKE ALL ON FUNCTION
  public.radar_administra(),
  public.radar_fontes_listar(),
  public.radar_fonte_historico_listar(uuid),
  public.radar_fonte_salvar(uuid, jsonb),
  public.radar_fonte_mudar_estado(uuid, text)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.radar_administra(),
  public.radar_fontes_listar(),
  public.radar_fonte_historico_listar(uuid),
  public.radar_fonte_salvar(uuid, jsonb),
  public.radar_fonte_mudar_estado(uuid, text)
TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.radar_fonte_trava() FROM PUBLIC, anon, authenticated;
