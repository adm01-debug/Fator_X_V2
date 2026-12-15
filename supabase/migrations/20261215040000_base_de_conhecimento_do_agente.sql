-- BASE DE CONHECIMENTO LIGADA AO AGENTE (TAREFA do coordenador, material de 20:38)
--
-- O que faltava, medido no catalogo do repositorio (nao em suposicao):
--
--   * `agents` (20260401000003_fix_stub_schemas.sql:18-32, mais
--     20261126234500_objetos_raiz_tipos_e_colunas.sql:589-594) nao tem nenhuma
--     coluna que ligue um agente a uma base de conhecimento. `agent_memories`,
--     `agent_memory_config` e `agent_events` sao memoria de execucao, nao base.
--     Consequencia: a unica forma de ensinar um agente era `config.system_prompt`
--     (20261215120000_agente_por_cargo.sql) â€” um texto so, que nao versiona
--     trecho, nao e buscavel e nao se reindexa.
--
--   * `knowledge_bases.workspace_id` e anulavel
--     (20261126234500_objetos_raiz_tipos_e_colunas.sql:1823). Base sem workspace
--     nao aparece em policy nenhuma (todas filtram por workspace_members) e some
--     do radar: ninguem le, ninguem administra. Para o material institucional
--     isso e proibido â€” a base e da Promo e tem de ter dono num workspace.
--
-- Correcao:
--   1. `agents.knowledge_base_ids uuid[]` â€” quais bases entram no contexto;
--   2. `agents.regras_fixas text[]`      â€” regras que valem ACIMA do material
--      recuperado (a secao 0.2 do material do coordenador entra aqui, nao como
--      chunk: regra nao se edita por busca);
--   3. `agent_knowledge_context(agente, consulta, limite)` â€” resolve nome ou
--      uuid do agente, filtra as bases pelo workspace DO AGENTE e devolve o
--      contexto montado, com contagem de bases e trechos para o trace.
--      SECURITY DEFINER porque a edge chama com service_role (sem RLS por
--      cima); o escopo vem do banco, nunca do cliente.
--
-- Nao entra aqui (acao de dado em producao, exige o dono): a carga do material
-- de vendas. Caminho: `scripts/importar-material-de-vendas.mjs`, `--dry-run`
-- por padrao. O conteudo NUNCA e commitado (repo publico: traz alcada de
-- desconto e margem comercial).

BEGIN;

ALTER TABLE public.agents
  ADD COLUMN IF NOT EXISTS knowledge_base_ids UUID[] NOT NULL DEFAULT '{}'::UUID[],
  ADD COLUMN IF NOT EXISTS regras_fixas TEXT[] NOT NULL DEFAULT '{}'::TEXT[];

COMMENT ON COLUMN public.agents.knowledge_base_ids IS
  'Bases de conhecimento (knowledge_bases.id) que entram no contexto deste agente. Vazio = sem base.';
COMMENT ON COLUMN public.agents.regras_fixas IS
  'Regras que valem acima do material recuperado (ex.: o que o agente nunca faz). Entram no system prompt.';

CREATE OR REPLACE FUNCTION public.agent_knowledge_context(
  p_agente   TEXT,
  p_consulta TEXT,
  p_limite   INTEGER DEFAULT 6
)
RETURNS TABLE (
  agente_id    UUID,
  workspace_id UUID,
  bases_usadas INTEGER,
  trechos      INTEGER,
  contexto     TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $fn$
DECLARE
  v_uuid    UUID;
  v_agente  RECORD;
  v_bases   INTEGER := 0;
  v_trechos INTEGER := 0;
  v_ctx     TEXT := '';
  v_limite  INTEGER;
BEGIN
  IF p_agente IS NULL OR length(btrim(p_agente)) = 0 THEN
    RAISE EXCEPTION 'agente obrigatorio' USING ERRCODE = '22023';
  END IF;

  v_uuid := CASE
    WHEN p_agente ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN p_agente::UUID
    ELSE NULL
  END;

  SELECT a.id, a.workspace_id, a.knowledge_base_ids
    INTO v_agente
  FROM public.agents AS a
  WHERE (v_uuid IS NOT NULL AND a.id = v_uuid)
     OR (v_uuid IS NULL AND a.name = p_agente)
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'agente inexistente' USING ERRCODE = '22023';
  END IF;

  IF v_agente.workspace_id IS NULL THEN
    RAISE EXCEPTION 'agente sem workspace nao pode ter base de conhecimento'
      USING ERRCODE = '42501';
  END IF;

  -- Quem pergunta tem de ser do workspace dono do agente. service_role
  -- (cron/edge) nao tem auth.uid(): ai o escopo vem do agente resolvido.
  IF NOT EXISTS (
       SELECT 1
       FROM public.workspace_members AS wm
       WHERE wm.workspace_id = v_agente.workspace_id
         AND wm.user_id = auth.uid()
     )
     AND coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
  THEN
    RAISE EXCEPTION 'agente fora do workspace do usuario' USING ERRCODE = '42501';
  END IF;

  v_limite := GREATEST(1, LEAST(COALESCE(p_limite, 6), 30));

  WITH bases AS (
    SELECT kb.id
    FROM public.knowledge_bases AS kb
    WHERE kb.id = ANY (v_agente.knowledge_base_ids)
      AND kb.workspace_id = v_agente.workspace_id
  ),
  trechos AS (
    SELECT
      c.id,
      c.content,
      c.chunk_index,
      CASE
        WHEN p_consulta IS NULL OR length(btrim(p_consulta)) = 0 THEN 0::REAL
        ELSE word_similarity(btrim(p_consulta), coalesce(c.content, ''))
      END AS relevancia
    FROM public.chunks AS c
    JOIN public.documents AS d ON d.id = c.document_id
    JOIN public.collections AS col ON col.id = d.collection_id
    JOIN bases AS b ON b.id = col.knowledge_base_id
    WHERE coalesce(c.is_active, TRUE)
    ORDER BY relevancia DESC, c.chunk_index ASC
    LIMIT v_limite
  )
  SELECT
    COALESCE(string_agg(t.content, E'\n\n---\n\n' ORDER BY t.relevancia DESC, t.chunk_index ASC), ''),
    COUNT(*)::INTEGER
    INTO v_ctx, v_trechos
  FROM trechos AS t;

  SELECT COUNT(*)::INTEGER
    INTO v_bases
  FROM public.knowledge_bases AS kb
  WHERE kb.id = ANY (v_agente.knowledge_base_ids)
    AND kb.workspace_id = v_agente.workspace_id;

  RETURN QUERY
  SELECT v_agente.id, v_agente.workspace_id, v_bases, v_trechos, v_ctx;
END;
$fn$;

COMMENT ON FUNCTION public.agent_knowledge_context(TEXT, TEXT, INTEGER) IS
  'Contexto de conhecimento do agente: bases declaradas em agents.knowledge_base_ids, conferidas contra o workspace do agente.';

REVOKE ALL ON FUNCTION public.agent_knowledge_context(TEXT, TEXT, INTEGER) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.agent_knowledge_context(TEXT, TEXT, INTEGER) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION public.agent_knowledge_context(TEXT, TEXT, INTEGER) TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.agent_knowledge_context(TEXT, TEXT, INTEGER) TO service_role;
  END IF;
END
$$;

COMMIT;

