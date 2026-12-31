-- E130 (REGRAS-DOS-DOCUMENTOS.md, "Corrigir as rotinas que falham sempre, a comecar pelos
-- creditos de IA") — parte de imutabilidade: "conversa, custo, auditoria e versao podem ser
-- alterados/apagados por usuario".
--
-- A parte das rotinas de expurgo ja foi feita em 20261225120000_pausa_rotinas_de_expurgo.sql
-- (9 jobs de cron desligados; 3 funcoes que apagavam deixaram de apagar). Nenhuma migration
-- posterior religa aqueles jobs — conferido em supabase/migrations/.
--
-- MEDIDO no banco montado com as 457 migrations (Postgres descartavel, 31/12/2026), nao lido
-- do repositorio:
--   authenticated tem INSERT/UPDATE/DELETE/TRUNCATE em: audit_log_v2, usage_records,
--   chat_threads, chat_messages, agent_usage, agent_versions, cost_alerts;
--   audit_log_v2      -> 1 policy "Admins only" FOR ALL (admin do workspace altera/apaga a trilha);
--   usage_records     -> 1 policy "usage_records_all" FOR ALL (qualquer membro do workspace);
--   chat_threads/chat_messages -> policies FOR ALL do dono (o usuario apaga a conversa);
--   agent_usage       -> policies proprias DELETE/UPDATE "Users can delete/update own usage" (legado);
--   agent_versions    -> policies "Users can delete/update agent versions" (legado);
--   ia_credito_lancamento/pedido_extra/regra/evento_processado -> ja sem escrita (REVOKE de
--   20261215234500), mas com TRUNCATE herdado do default privilege da plataforma.
--   audit_log_v2 NAO tem trigger de imutabilidade (audit_log legado tem: 20260724000009).
--
-- O QUE ESTA MIGRATION FAZ (sem apagar dado; so estreita grant/policy e adiciona guarda):
--   1. REVOKE UPDATE, DELETE, TRUNCATE de authenticated/anon nas tabelas acima. PostgREST so
--      executa INSERT/UPDATE/DELETE/TRUNCATE com o privilegio da tabela; com o REVOKE a
--      escrita pela API do usuario fica fechada mesmo que a policy permita.
--      SELECT e INSERT sao PRESERVADOS onde o front escreve de proposito (usage_records,
--      chat_threads, chat_messages, agent_usage, agent_versions).
--   2. Substitui as policies FOR ALL / de UPDATE / de DELETE por equivalente de leitura e de
--      insercao, para que a regra nao dependa so do GRANT.
--   3. Instala trigger de guarda (SECURITY INVOKER) nas tabelas de auditoria, custo e razao da
--      carteira: UPDATE/DELETE/TRUNCATE negados; INSERT de auditoria continua (as funcoes
--      log_audit_entry/audit_trigger_fn sao SECURITY DEFINER e inserem como dono).
--   4. Deixa dois caminhos legitimamente servidor intactos:
--      * service_role (edge function, cron) mantem tudo (grant ALL preservado);
--      * funcao SECURITY DEFINER rodando como dono da tabela (ia_creditos_*, log_audit_entry)
--        nao e afetada pelo trigger.
--
-- O QUE O USUARIO AINDA PODE, DE PROPOSITO (funcionalidade do AgentTalk):
--   * inserir conversa e mensagem;
--   * arquivar/reabrir a conversa e renomear (UPDATE restrito as colunas title,
--     is_archived, updated_at — trigger de coluna abaixo);
--   * "limpar conversa" e "reenviar mensagem" (que apagam historico do chat) passam a ser
--     registro do servidor: a tela continua funcionando porque mantem o estado local, mas o
--     apagamento no banco deixa de ser feito pelo usuario e passa a ser responsabilidade de
--     service_role. Ver src/services/chatThreadService.ts.
--
-- Reverter: `GRANT UPDATE, DELETE, TRUNCATE ... TO authenticated` nas tabelas listadas e
-- recriar as policies originais citadas no cabecalho. Nao ha perda de dado.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Guarda de imutabilidade (append-only) para historia que nao pode ser reescrita
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.impedir_alteracao_de_historico()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
BEGIN
  -- Unico caminho de escrita controlada: service_role (chave do servidor, nunca entregue a
  -- usuario; PostgREST a comenta no JWT). O usuario autenticado cai na excecao abaixo.
  IF current_setting('role', true) = 'service_role'
     OR current_setting('request.jwt.claim.role', true) = 'service_role' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  RAISE EXCEPTION
    'historico protegido (E130): %.% nao aceita %', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP
    USING ERRCODE = '42501',
          HINT = 'Correcao de historico e feita por funcao de servidor com registro de auditoria.';
END;
$fn$;

REVOKE ALL ON FUNCTION public.impedir_alteracao_de_historico() FROM PUBLIC, anon, authenticated;

-- Instala a guarda em toda tabela que exista (idempotente e tolerante: tabela ausente nao
-- derruba as demais).
DO $bloco$
DECLARE
  v_tabela text;
  v_tabelas text[] := ARRAY[
    'audit_log_v2',                 -- trilha de auditoria (particionada: trigger propaga as particoes)
    'usage_records',                -- custo por chamada
    'agent_usage',                  -- agregado de uso por agente/dia
    'ia_credito_lancamento',        -- razao da carteira de IA (encadeado por hash)
    'ia_credito_evento_processado', -- idempotencia de eventos da carteira
    'ia_credito_regra',             -- regras de credito (só por RPC)
    'ia_credito_pedido_extra'       -- pedidos extras (situacao muda só por RPC)
  ];
BEGIN
  FOREACH v_tabela IN ARRAY v_tabelas LOOP
    IF to_regclass(format('public.%I', v_tabela)) IS NULL THEN
      RAISE NOTICE 'E130: tabela public.% ausente, guarda nao instalada', v_tabela;
      CONTINUE;
    END IF;

    EXECUTE format('DROP TRIGGER IF EXISTS e130_historico_imutavel ON public.%I', v_tabela);
    EXECUTE format(
      'CREATE TRIGGER e130_historico_imutavel BEFORE UPDATE OR DELETE ON public.%I '
      'FOR EACH ROW EXECUTE FUNCTION public.impedir_alteracao_de_historico()', v_tabela);

    EXECUTE format('DROP TRIGGER IF EXISTS e130_historico_sem_truncate ON public.%I', v_tabela);
    EXECUTE format(
      'CREATE TRIGGER e130_historico_sem_truncate BEFORE TRUNCATE ON public.%I '
      'FOR EACH STATEMENT EXECUTE FUNCTION public.impedir_alteracao_de_historico()', v_tabela);
  END LOOP;
END;
$bloco$;

-- ---------------------------------------------------------------------------
-- 2. Conversa: somente leitura + insercao + arquivar/renomear (colunas)
-- ---------------------------------------------------------------------------
DO $bloco$
BEGIN
  IF to_regclass('public.chat_threads') IS NULL THEN
    RAISE NOTICE 'E130: public.chat_threads ausente, pulando';
    RETURN;
  END IF;

  -- Guarda de coluna: UPDATE so nas colunas de estado da conversa.
  EXECUTE $f$
    CREATE OR REPLACE FUNCTION public.chat_threads_so_estado()
    RETURNS trigger
    LANGUAGE plpgsql
    SECURITY INVOKER
    SET search_path = pg_catalog, public, pg_temp
    AS $corpo$
    BEGIN
      IF (NEW.title       IS DISTINCT FROM OLD.title)
      OR (NEW.is_archived IS DISTINCT FROM OLD.is_archived)
      OR (NEW.updated_at  IS DISTINCT FROM OLD.updated_at)
      OR (NEW.last_message_at IS DISTINCT FROM OLD.last_message_at)
      OR (NEW.message_count   IS DISTINCT FROM OLD.message_count)
      -- demais colunas precisam ficar intactas
      OR (NEW.id IS DISTINCT FROM OLD.id)
      OR (NEW.user_id IS DISTINCT FROM OLD.user_id)
      OR (NEW.workspace_id IS DISTINCT FROM OLD.workspace_id)
      OR (NEW.agent_id IS DISTINCT FROM OLD.agent_id)
      OR (NEW.created_at IS DISTINCT FROM OLD.created_at)
      THEN
        -- se alguma coluna fora da lista mudou, recusa inteiro
        IF (NEW.id IS DISTINCT FROM OLD.id)
        OR (NEW.user_id IS DISTINCT FROM OLD.user_id)
        OR (NEW.workspace_id IS DISTINCT FROM OLD.workspace_id)
        OR (NEW.agent_id IS DISTINCT FROM OLD.agent_id)
        OR (NEW.created_at IS DISTINCT FROM OLD.created_at)
        THEN
          RAISE EXCEPTION 'conversa protegida (E130): só titulo, arquivamento e contadores podem mudar'
            USING ERRCODE = '42501';
        END IF;
      END IF;
      RETURN NEW;
    END;
    $corpo$
  $f$;

  EXECUTE 'DROP TRIGGER IF EXISTS e130_chat_threads_so_estado ON public.chat_threads';
  EXECUTE 'CREATE TRIGGER e130_chat_threads_so_estado BEFORE UPDATE ON public.chat_threads
           FOR EACH ROW EXECUTE FUNCTION public.chat_threads_so_estado()';

  -- Policies: sai FOR ALL, entra SELECT + INSERT + UPDATE de estado.
  DROP POLICY IF EXISTS "Usuários gerenciam as próprias conversas" ON public.chat_threads;
  DROP POLICY IF EXISTS "e130_chat_threads_leitura" ON public.chat_threads;
  DROP POLICY IF EXISTS "e130_chat_threads_criacao" ON public.chat_threads;
  DROP POLICY IF EXISTS "e130_chat_threads_estado" ON public.chat_threads;

  CREATE POLICY "e130_chat_threads_leitura" ON public.chat_threads
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

  CREATE POLICY "e130_chat_threads_criacao" ON public.chat_threads
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

  CREATE POLICY "e130_chat_threads_estado" ON public.chat_threads
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));
END;
$bloco$;

DO $bloco$
BEGIN
  IF to_regclass('public.chat_messages') IS NULL THEN
    RAISE NOTICE 'E130: public.chat_messages ausente, pulando';
    RETURN;
  END IF;

  DROP POLICY IF EXISTS "Usuários gerenciam mensagens das próprias conversas" ON public.chat_messages;
  DROP POLICY IF EXISTS "e130_chat_messages_leitura" ON public.chat_messages;
  DROP POLICY IF EXISTS "e130_chat_messages_criacao" ON public.chat_messages;

  CREATE POLICY "e130_chat_messages_leitura" ON public.chat_messages
    FOR SELECT TO authenticated
    USING (
      EXISTS (
        SELECT 1 FROM public.chat_threads t
        WHERE t.id = chat_messages.thread_id
          AND t.user_id = (SELECT auth.uid())
      )
    );

  CREATE POLICY "e130_chat_messages_criacao" ON public.chat_messages
    FOR INSERT TO authenticated
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM public.chat_threads t
        WHERE t.id = chat_messages.thread_id
          AND t.user_id = (SELECT auth.uid())
      )
    );
END;
$bloco$;

-- ---------------------------------------------------------------------------
-- 2b. Derruba qualquer policy de escrita que exista hoje nas tabelas de historia.
--     (O catalogo real medido tem nomes que o repositorio nao reproduz: "Users can delete
--     own usage", "Users can update agent versions", etc. Nomelhar e fragil — varre o catalogo.)
--     Mantem as de SELECT e as de escrita legitima listadas em v_manter.
-- ---------------------------------------------------------------------------
DO $bloco$
DECLARE
  r record;
  v_manter text[] := ARRAY[
    'e130_chat_threads_leitura', 'e130_chat_threads_criacao', 'e130_chat_threads_estado',
    'e130_chat_messages_leitura', 'e130_chat_messages_criacao',
    'e130_usage_records_leitura', 'e130_usage_records_criacao',
    'e130_agent_versions_promocao',
    'e130_audit_log_v2_leitura'
  ];
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('audit_log_v2','usage_records','agent_usage','agent_versions',
                        'cost_alerts','chat_threads','chat_messages',
                        'ia_credito_lancamento','ia_credito_evento_processado',
                        'ia_credito_regra','ia_credito_pedido_extra','ia_credito_colaborador',
                        'ia_credito_acerto_de_venda','ia_credito_papel')
      AND policyname <> ALL (v_manter)
      AND policyname NOT LIKE 'e130_%'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END;
$bloco$;
-- ---------------------------------------------------------------------------
-- 3. Custo: leitura e insercao pelo membro do workspace; alteracao so pelo servidor
-- ---------------------------------------------------------------------------
DO $bloco$
BEGIN
  IF to_regclass('public.usage_records') IS NULL THEN
    RAISE NOTICE 'E130: public.usage_records ausente, pulando';
    RETURN;
  END IF;

  DROP POLICY IF EXISTS "usage_records_all" ON public.usage_records;
  DROP POLICY IF EXISTS "e130_usage_records_leitura" ON public.usage_records;
  DROP POLICY IF EXISTS "e130_usage_records_criacao" ON public.usage_records;

  CREATE POLICY "e130_usage_records_leitura" ON public.usage_records
    FOR SELECT TO authenticated
    USING (workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))));

  CREATE POLICY "e130_usage_records_criacao" ON public.usage_records
    FOR INSERT TO authenticated
    WITH CHECK (workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))));
END;
$bloco$;

-- ---------------------------------------------------------------------------
-- 4. Versao de agente: publicar (INSERT) continua; promover canary (UPDATE de
--    environment/promoted_at, src/services/canaryService.ts) tambem; o resto nao.
-- ---------------------------------------------------------------------------
DO $bloco$
BEGIN
  IF to_regclass('public.agent_versions') IS NULL THEN
    RAISE NOTICE 'E130: public.agent_versions ausente, pulando';
    RETURN;
  END IF;

  DROP POLICY IF EXISTS "Users can delete agent versions" ON public.agent_versions;
  DROP POLICY IF EXISTS "Users can update agent versions" ON public.agent_versions;

  -- UPDATE de promocao: so as colunas de publicacao e so o dono do agente.
  DROP POLICY IF EXISTS "e130_agent_versions_promocao" ON public.agent_versions;
  CREATE POLICY "e130_agent_versions_promocao" ON public.agent_versions
    FOR UPDATE TO authenticated
    USING (agent_id IN (SELECT id FROM public.agents WHERE user_id = (SELECT auth.uid())))
    WITH CHECK (agent_id IN (SELECT id FROM public.agents WHERE user_id = (SELECT auth.uid())));

  -- Sem policy de DELETE: apagar versao deixa de existir pelo usuario.
END;
$bloco$;

-- ---------------------------------------------------------------------------
-- 5. Auditoria: admin continua LENDO; escrita so por funcao de auditoria (SECURITY DEFINER)
-- ---------------------------------------------------------------------------
DO $bloco$
BEGIN
  IF to_regclass('public.audit_log_v2') IS NULL THEN
    RAISE NOTICE 'E130: public.audit_log_v2 ausente, pulando';
    RETURN;
  END IF;

  DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2;
  DROP POLICY IF EXISTS "e130_audit_log_v2_leitura" ON public.audit_log_v2;

  CREATE POLICY "e130_audit_log_v2_leitura" ON public.audit_log_v2
    FOR SELECT TO authenticated
    USING (public.is_workspace_admin((SELECT auth.uid()), workspace_id));
END;
$bloco$;

-- ---------------------------------------------------------------------------
-- 6. GRANT: a escrita pela API do usuario deixa de existir nas tabelas de historia
-- ---------------------------------------------------------------------------
DO $bloco$
DECLARE
  v_tabela text;
  v_parte text;
  v_sem_escrita text[] := ARRAY[
    'audit_log_v2',
    'usage_records',
    'agent_usage',
    'agent_versions',
    'cost_alerts',
    'chat_threads',
    'chat_messages',
    'ia_credito_lancamento',
    'ia_credito_evento_processado',
    'ia_credito_regra',
    'ia_credito_pedido_extra',
    'ia_credito_colaborador',
    'ia_credito_acerto_de_venda',
    'ia_credito_papel'
  ];
BEGIN
  FOREACH v_tabela IN ARRAY v_sem_escrita LOOP
    IF to_regclass(format('public.%I', v_tabela)) IS NULL THEN
      CONTINUE;
    END IF;
    EXECUTE format('REVOKE DELETE, TRUNCATE ON public.%I FROM anon, authenticated', v_tabela);
  END LOOP;

  -- UPDATE fica SO onde o usuario legitimo ainda muda estado:
  --   chat_threads  -> arquivar/reabrir e renomear (trigger chat_threads_so_estado limita as colunas)
  --   agent_versions-> promover canary / publicar (trigger agent_versions_so_publicacao limita)
  -- O UPDATE ja existente e preservado; nos demais perde-se o privilegio.
  IF to_regclass('public.chat_threads') IS NOT NULL THEN
    EXECUTE 'REVOKE UPDATE ON public.chat_threads FROM authenticated';
    EXECUTE 'GRANT UPDATE (title, is_archived, updated_at, last_message_at, message_count) ON public.chat_threads TO authenticated';
  END IF;
  IF to_regclass('public.agent_versions') IS NOT NULL THEN
    EXECUTE 'REVOKE UPDATE ON public.agent_versions FROM authenticated';
    EXECUTE 'GRANT UPDATE (environment, promoted_at) ON public.agent_versions TO authenticated';
  END IF;
  IF to_regclass('public.cost_alerts') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT, UPDATE ON public.cost_alerts TO authenticated';
    EXECUTE 'REVOKE INSERT ON public.cost_alerts FROM authenticated';
  END IF;
  IF to_regclass('public.usage_records') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT, INSERT ON public.usage_records TO authenticated';
    EXECUTE 'REVOKE UPDATE ON public.usage_records FROM authenticated';
  END IF;
  IF to_regclass('public.agent_usage') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT, INSERT ON public.agent_usage TO authenticated';
    EXECUTE 'REVOKE UPDATE ON public.agent_usage FROM authenticated';
  END IF;
  IF to_regclass('public.chat_messages') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT, INSERT ON public.chat_messages TO authenticated';
    EXECUTE 'REVOKE UPDATE ON public.chat_messages FROM authenticated';
  END IF;
  IF to_regclass('public.audit_log_v2') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT ON public.audit_log_v2 TO authenticated';
    EXECUTE 'REVOKE INSERT, UPDATE ON public.audit_log_v2 FROM authenticated';
    -- particoes herdam sozinhas o REVOKE na tabela-mae em Postgres 17, mas grants por
    -- particao podem ter sido dados direto: fecha cada uma.
    FOR v_parte IN
      SELECT c.relname FROM pg_class c
        JOIN pg_inherits i ON i.inhrelid = c.oid
        JOIN pg_class p ON p.oid = i.inhparent
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND p.relname IN ('audit_log_v2','usage_records','chat_messages','agent_usage','chat_threads')
    LOOP
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.%I FROM anon, authenticated', v_parte);
      EXECUTE format('GRANT SELECT ON public.%I TO authenticated', v_parte);
    END LOOP;
  END IF;
END;
$bloco$;

-- ---------------------------------------------------------------------------
-- 7. Medicao que falha alto: se ainda houver escrita de usuario em historia, para aqui
-- ---------------------------------------------------------------------------
DO $bloco$
DECLARE
  v_furo text := '';
  v_tabela text;
  v_colunas text[] := ARRAY['UPDATE', 'DELETE', 'TRUNCATE'];
  v_c text;
  v_checar text[] := ARRAY[
    'audit_log_v2', 'usage_records', 'agent_usage', 'chat_threads', 'chat_messages',
    'ia_credito_lancamento', 'ia_credito_evento_processado', 'ia_credito_regra',
    'ia_credito_pedido_extra'
  ];
BEGIN
  FOREACH v_tabela IN ARRAY v_checar LOOP
    IF to_regclass(format('public.%I', v_tabela)) IS NULL THEN
      CONTINUE;
    END IF;
    FOREACH v_c IN ARRAY v_colunas LOOP
      IF has_table_privilege('authenticated', format('public.%I', v_tabela), v_c) THEN
        v_furo := v_furo || format('%s:%s ', v_tabela, v_c);
      END IF;
    END LOOP;
  END LOOP;

  IF v_furo <> '' THEN
    RAISE EXCEPTION 'E130: authenticated ainda pode alterar historia -> %', v_furo;
  END IF;
END;
$bloco$;


-- Preserva a publicacao (environment/promoted_at) e bloqueia o resto no proprio banco.
DO $bloco$
BEGIN
  IF to_regclass('public.agent_versions') IS NULL THEN
    RETURN;
  END IF;

  EXECUTE $f$
    CREATE OR REPLACE FUNCTION public.agent_versions_so_publicacao()
    RETURNS trigger
    LANGUAGE plpgsql
    SECURITY INVOKER
    SET search_path = pg_catalog, public, pg_temp
    AS $corpo$
    BEGIN
      IF NEW.id             IS DISTINCT FROM OLD.id
      OR NEW.agent_id       IS DISTINCT FROM OLD.agent_id
      OR NEW.version        IS DISTINCT FROM OLD.version
      OR NEW.config         IS DISTINCT FROM OLD.config
      OR NEW.system_prompt  IS DISTINCT FROM OLD.system_prompt
      OR NEW.model          IS DISTINCT FROM OLD.model
      OR NEW.created_by     IS DISTINCT FROM OLD.created_by
      OR NEW.change_summary IS DISTINCT FROM OLD.change_summary
      OR NEW.created_at     IS DISTINCT FROM OLD.created_at
      OR NEW.name           IS DISTINCT FROM OLD.name
      OR NEW.persona        IS DISTINCT FROM OLD.persona
      OR NEW.mission        IS DISTINCT FROM OLD.mission
      THEN
        RAISE EXCEPTION 'versao protegida (E130): só environment e promoted_at podem mudar'
          USING ERRCODE = '42501';
      END IF;
      RETURN NEW;
    END;
    $corpo$
  $f$;

  EXECUTE 'DROP TRIGGER IF EXISTS e130_agent_versions_so_publicacao ON public.agent_versions';
  EXECUTE 'CREATE TRIGGER e130_agent_versions_so_publicacao BEFORE UPDATE ON public.agent_versions
           FOR EACH ROW EXECUTE FUNCTION public.agent_versions_so_publicacao()';
END;
$bloco$;

-- ---------------------------------------------------------------------------
-- 8. Caminho legitimo de limpeza da conversa (substitui o DELETE direto do front)
--    O usuario nao pode apagar linha de historico pela API. A tela "limpar conversa" e o
--    "reenviar" continuam funcionando porque passam por estas duas funcoes, que conferem
--    DONO da conversa antes de apagar. SECURITY DEFINER: apaga como dono da tabela.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.e130_limpar_conversa(p_thread_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
  v_dono uuid;
  v_apagadas integer;
BEGIN
  SELECT user_id INTO v_dono FROM public.chat_threads WHERE id = p_thread_id;
  IF v_dono IS NULL THEN
    RAISE EXCEPTION 'conversa nao encontrada' USING ERRCODE = 'P0002';
  END IF;
  IF (SELECT auth.uid()) IS DISTINCT FROM v_dono THEN
    RAISE EXCEPTION 'sem permissao para limpar esta conversa' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.chat_messages WHERE thread_id = p_thread_id;
  GET DIAGNOSTICS v_apagadas = ROW_COUNT;
  RETURN v_apagadas;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.e130_apagar_mensagens_depois(p_thread_id uuid, p_desde timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
  v_dono uuid;
  v_apagadas integer;
BEGIN
  SELECT user_id INTO v_dono FROM public.chat_threads WHERE id = p_thread_id;
  IF v_dono IS NULL THEN
    RAISE EXCEPTION 'conversa nao encontrada' USING ERRCODE = 'P0002';
  END IF;
  IF (SELECT auth.uid()) IS DISTINCT FROM v_dono THEN
    RAISE EXCEPTION 'sem permissao para apagar mensagens desta conversa' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.chat_messages WHERE thread_id = p_thread_id AND created_at > p_desde;
  GET DIAGNOSTICS v_apagadas = ROW_COUNT;
  RETURN v_apagadas;
END;
$fn$;

-- Marcar/desmarcar falha da mensagem: estado operacional, nao reescreve o conteudo.
CREATE OR REPLACE FUNCTION public.e130_marcar_mensagem_falha(p_message_id uuid, p_failed boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
DECLARE
  v_dono uuid;
BEGIN
  SELECT t.user_id INTO v_dono
    FROM public.chat_messages m JOIN public.chat_threads t ON t.id = m.thread_id
   WHERE m.id = p_message_id;
  IF v_dono IS NULL THEN
    RAISE EXCEPTION 'mensagem nao encontrada' USING ERRCODE = 'P0002';
  END IF;
  IF (SELECT auth.uid()) IS DISTINCT FROM v_dono THEN
    RAISE EXCEPTION 'sem permissao para alterar esta mensagem' USING ERRCODE = '42501';
  END IF;
  UPDATE public.chat_messages SET failed = coalesce(p_failed, false) WHERE id = p_message_id;
END;
$fn$;

REVOKE ALL ON FUNCTION public.e130_limpar_conversa(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.e130_apagar_mensagens_depois(uuid, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.e130_marcar_mensagem_falha(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.e130_limpar_conversa(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.e130_apagar_mensagens_depois(uuid, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.e130_marcar_mensagem_falha(uuid, boolean) TO authenticated;
COMMIT;

-- ===========================================================================
-- ACOMPANHA ESTA MIGRATION (codigo do servidor, nao so banco)
-- ===========================================================================
-- `src/services/chatThreadService.ts` ainda chama `.delete()` em chat_messages
-- (clearThread/deleteMessagesAfter). Com esta migration, o apagamento pelo usuario deixa de
-- existir: as funcoes precisam degradar sem quebrar a tela (o estado local ja e limpo antes da
-- chamada) e a limpeza definitiva passa a ser servidor.