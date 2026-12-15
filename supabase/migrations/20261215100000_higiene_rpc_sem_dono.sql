-- HIGIENE (item 0 da TAREFA do coordenador): RPCs SECURITY DEFINER sem dono.
--
-- O que estava errado, medido no catalogo das migrations (nao em suposicao):
--
--   * 20260724000001_search_path_security_definer.sql:70 rodou
--     `REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon` e deixou
--     `authenticated` de fora de proposito (:73-75, comentario "alguns fluxes
--     legitimos usam authenticated"). Como funcao nasce com EXECUTE para PUBLIC,
--     TODA funcao do schema public virou chamavel por qualquer sessao logada.
--
--   * As seis funcoes abaixo sao SECURITY DEFINER -- rodam como dono, ignorando
--     RLS -- e aceitavam do cliente o dado que decide o escopo:
--
--       vault_read_credential      decifra qualquer vault:<uuid> que o chamador
--                                  conheca, sem conferir dono nem workspace
--       vault_update_credential    sobrescreve segredo de terceiro
--       vault_create_credential    grava segredo sem sessao
--       search_context_l0          devolve chunks de qualquer workspace
--       learn_agent_skill          grava workspace_id/user_id informados pelo
--                                  cliente (skill injetada no prompt do agente)
--       create_api_key_bcrypt      emite chave crua no workspace que o cliente
--                                  pedir, assinando com created_by alheio
--
-- Correcao: as seis passam a exigir sessao e a derivar o escopo do banco.
-- `service_role` (cron, edge function, workflow) mantem passagem livre em todas,
-- porque nessas chamadas nao existe auth.uid().
--
-- Reverter: reaplicar os corpos de
--   20261129170000_credential_vault_servidor.sql:25-71
--   20261130150000_context_l0_usa_colunas_reais.sql:5-33
--   20261204150000_skillbook_ciclo_aprendizado.sql:62-93
--   20261126230000_recuperar_funcoes_e_triggers.sql:3384-3415
-- e 20260724000001_search_path_security_definer.sql:71 para o REVOKE se aplicado.
--
-- NAO entra nesta migration (acao destrutiva de dado, exige o dono decidir):
--   as cinco rotinas de retencao que apagam historico -- drop-old-partitions,
--   prune-traces-retention-daily, purge-telemetry-daily, lgpd-retention-daily e
--   purge-db-health-samples-daily -- e o `widget-proxy` publico
--   (verify_jwt = false). Ficam registradas no corpo da PR.

BEGIN;

-- ── 1. vault_create_credential: exige sessao ────────────────────────────────
-- Mantem o contrato: devolve `vault:<uuid>`. A linha de credential_vault e
-- criada depois pelo front (credentialVaultService.ts:101-119) ja com
-- `created_by = userId`; a autorizacao de posse e conferida no read/update.
CREATE OR REPLACE FUNCTION public.vault_create_credential(_name text, _plaintext text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public', 'vault'
AS $fn$
DECLARE
  _id uuid;
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND auth.uid() IS NULL THEN
    RAISE EXCEPTION 'vault_create_credential exige sessao autenticada'
      USING ERRCODE = '42501';
  END IF;

  IF _plaintext IS NULL OR length(_plaintext) = 0 THEN
    RAISE EXCEPTION 'credencial vazia';
  END IF;
  _id := vault.create_secret(_plaintext, _name, 'credential_vault');
  RETURN 'vault:' || _id::text;
END;
$fn$;

-- ── 2. vault_read_credential: dono ou admin do workspace ────────────────────
-- Sem linha autorizada devolve NULL: nao vaza sequer a existencia do segredo.
CREATE OR REPLACE FUNCTION public.vault_read_credential(_ref text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public', 'vault'
AS $fn$
DECLARE
  _id uuid;
  _out text;
BEGIN
  IF _ref IS NULL OR _ref NOT LIKE 'vault:%' THEN
    RETURN NULL;
  END IF;

  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
    IF auth.uid() IS NULL THEN
      RETURN NULL;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.credential_vault AS cv
      WHERE cv.encrypted_data = _ref
        AND (
          cv.created_by = auth.uid()
          OR public.is_workspace_admin(auth.uid(), cv.workspace_id)
        )
    ) THEN
      RETURN NULL;
    END IF;
  END IF;

  _id := substring(_ref FROM 7)::uuid;
  SELECT ds.decrypted_secret INTO _out FROM vault.decrypted_secrets ds WHERE ds.id = _id;
  RETURN _out;
END;
$fn$;

-- ── 3. vault_update_credential: dono ou admin do workspace ──────────────────
CREATE OR REPLACE FUNCTION public.vault_update_credential(_ref text, _plaintext text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public', 'vault'
AS $fn$
DECLARE
  _id uuid;
BEGIN
  IF _ref IS NULL OR _ref NOT LIKE 'vault:%' THEN
    RAISE EXCEPTION 'referencia de credencial invalida';
  END IF;

  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
    IF auth.uid() IS NULL OR NOT EXISTS (
      SELECT 1
      FROM public.credential_vault AS cv
      WHERE cv.encrypted_data = _ref
        AND (
          cv.created_by = auth.uid()
          OR public.is_workspace_admin(auth.uid(), cv.workspace_id)
        )
    ) THEN
      RAISE EXCEPTION 'sem permissao para alterar esta credencial'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  _id := substring(_ref FROM 7)::uuid;
  PERFORM vault.update_secret(_id, _plaintext, NULL, 'credential_vault');
  RETURN 'vault:' || _id::text;
END;
$fn$;

-- ── 4. search_context_l0: so chunks de workspace do chamador ────────────────
-- O contrato (colunas e ordem) fica identico; muda apenas o filtro de escopo,
-- feito por knowledge_bases.workspace_id -> workspace_members, que e o caminho
-- que vale mesmo quando chunks.workspace_id esta nulo em linha antiga.
CREATE OR REPLACE FUNCTION public.search_context_l0(
    p_query TEXT,
    p_collection_id UUID DEFAULT NULL,
    p_limit INTEGER DEFAULT 20
)
RETURNS TABLE (
    chunk_id UUID,
    document_id UUID,
    collection_id UUID,
    l0_abstract TEXT,
    l1_overview TEXT,
    l2_content TEXT,
    token_count INTEGER,
    relevance_score FLOAT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT
        c.id AS chunk_id,
        c.document_id,
        c.knowledge_base_id AS collection_id,
        COALESCE(NULLIF(c.l0_abstract, ''), LEFT(c.content, 200)) AS l0_abstract,
        COALESCE(NULLIF(c.l1_overview, ''), LEFT(c.content, 2000)) AS l1_overview,
        c.content AS l2_content,
        COALESCE(c.token_count, 0) AS token_count,
        ts_rank(c.bm25_tsvector, plainto_tsquery('portuguese', p_query))::FLOAT AS relevance_score
    FROM public.chunks c
    WHERE c.is_active IS NOT FALSE
      AND (p_collection_id IS NULL OR c.knowledge_base_id = p_collection_id)
      AND c.bm25_tsvector @@ plainto_tsquery('portuguese', p_query)
      AND (
        current_setting('request.jwt.claim.role', true) = 'service_role'
        OR EXISTS (
          SELECT 1
          FROM public.knowledge_bases AS kb
          JOIN public.workspace_members AS wm ON wm.workspace_id = kb.workspace_id
          WHERE kb.id = c.knowledge_base_id
            AND wm.user_id = auth.uid()
        )
      )
    ORDER BY relevance_score DESC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 200));
END;
$$;

-- ── 5. learn_agent_skill: workspace/user derivados do agente ────────────────
-- agentEvolutionService.ts:69 nao envia workspace nem user hoje, entao a
-- derivacao no servidor e compativel com o chamador atual. `service_role`
-- continua podendo informar os dois (cron/edge nao tem auth.uid()).
CREATE OR REPLACE FUNCTION public.learn_agent_skill(
  p_agent_id uuid,
  p_skill_name text,
  p_description text,
  p_pattern text,
  p_workspace_id uuid DEFAULT NULL,
  p_user_id uuid DEFAULT NULL,
  p_trace_id uuid DEFAULT NULL
)
RETURNS public.agent_skills
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := btrim(coalesce(p_skill_name, ''));
  v_row public.agent_skills;
  v_workspace uuid;
  v_user uuid;
  v_agent_workspace uuid;
  v_agent_owner uuid;
BEGIN
  IF p_agent_id IS NULL OR v_name = '' THEN
    RAISE EXCEPTION 'agent_id e skill_name sÃ£o obrigatÃ³rios'
      USING ERRCODE = '22023';
  END IF;

  IF current_setting('request.jwt.claim.role', true) = 'service_role' THEN
    v_workspace := p_workspace_id;
    v_user := p_user_id;
  ELSE
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'learn_agent_skill exige sessao autenticada'
        USING ERRCODE = '42501';
    END IF;

    SELECT a.workspace_id, a.user_id
      INTO v_agent_workspace, v_agent_owner
    FROM public.agents AS a
    WHERE a.id = p_agent_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'agente inexistente' USING ERRCODE = '22023';
    END IF;

    IF v_agent_workspace IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.workspace_members AS wm
        WHERE wm.workspace_id = v_agent_workspace
          AND wm.user_id = auth.uid()
      ) THEN
        RAISE EXCEPTION 'agente fora do workspace do usuario'
          USING ERRCODE = '42501';
      END IF;
    ELSIF v_agent_owner IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'agente sem workspace e de outro usuario'
        USING ERRCODE = '42501';
    END IF;

    v_workspace := v_agent_workspace;
    v_user := auth.uid();
  END IF;

  INSERT INTO public.agent_skills AS s (
    agent_id, workspace_id, user_id, skill_name, description, pattern,
    success_count, failure_count, confidence, source_trace_id
  ) VALUES (
    p_agent_id, v_workspace, v_user, left(v_name, 200),
    left(coalesce(p_description, ''), 2000), left(coalesce(p_pattern, ''), 4000),
    1, 0, 0.6, p_trace_id
  )
  ON CONFLICT (agent_id, skill_name) DO UPDATE
  SET success_count = coalesce(s.success_count, 0) + 1,
      confidence = (coalesce(s.success_count, 0) + 1)::numeric
                   / (coalesce(s.success_count, 0) + 1 + coalesce(s.failure_count, 0)),
      description = coalesce(nullif(s.description, ''), excluded.description),
      pattern = coalesce(nullif(s.pattern, ''), excluded.pattern),
      updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- ── 6. create_api_key_bcrypt: so admin do workspace, assinada pelo chamador ──
CREATE OR REPLACE FUNCTION public.create_api_key_bcrypt(
    p_workspace_id UUID,
    p_name TEXT,
    p_scopes TEXT[] DEFAULT ARRAY['read','execute']::TEXT[],
    p_agent_id UUID DEFAULT NULL,
    p_created_by UUID DEFAULT NULL
)
RETURNS TABLE(key_id UUID, raw_key TEXT, key_hash TEXT, key_prefix TEXT) LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_raw_key TEXT := 'nxs_' || encode(gen_random_bytes(32), 'hex');
    v_hash TEXT;
    v_prefix TEXT;
    v_key_id UUID;
BEGIN
    IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
        IF auth.uid() IS NULL OR NOT public.is_workspace_admin(auth.uid(), p_workspace_id) THEN
            RAISE EXCEPTION 'apenas admin do workspace pode emitir chave de API'
                USING ERRCODE = '42501';
        END IF;
        p_created_by := auth.uid();
    END IF;

    v_prefix := substr(replace(v_raw_key, '-', ''), 1, 8);
    v_hash := public.hash_api_key_bcrypt(v_raw_key);

    INSERT INTO public.api_keys (
        workspace_id, name, key_hash, key_prefix, scopes,
        agent_id, is_active, created_by, key_method
    ) VALUES (
        p_workspace_id, p_name, v_hash, v_prefix, p_scopes,
        p_agent_id, true, p_created_by, 'bcrypt'
    ) RETURNING id INTO v_key_id;

    RETURN QUERY SELECT v_key_id, v_raw_key, v_hash, v_prefix;
END;
$$;

COMMIT;