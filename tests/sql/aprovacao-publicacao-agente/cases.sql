-- E131: publicar agente exige aprovacao de um administrador da plataforma.
-- Prova a trava de supabase/migrations/20270101113000_aprovacao_publicacao_agente.sql no banco,
-- com o papel `authenticated`. SOMENTE em banco descartavel (copia de estrutura), nunca em producao.
-- Tudo roda numa transacao desfeita no fim; qualquer ASSERT que falhe aborta com erro.
--   psql "$URL" -v ON_ERROR_STOP=1 -f tests/sql/aprovacao-publicacao-agente/cases.sql
BEGIN;
DO $t$
DECLARE
  adm uuid := 'e1310000-0000-4000-8000-000000000001';  -- aprovador
  com uuid := 'e1310000-0000-4000-8000-000000000002';  -- dona comum, admin do proprio workspace
  ws  uuid := 'e1310000-0000-4000-8000-0000000000a0';
  a1  uuid := 'e1310000-0000-4000-8000-0000000000a1';  -- rascunho
  a2  uuid := 'e1310000-0000-4000-8000-0000000000a2';  -- rascunho
  a3  uuid := 'e1310000-0000-4000-8000-0000000000a3';  -- ja publicado
  n int;
  r jsonb;
BEGIN
  INSERT INTO auth.users(id, email) VALUES (adm, 'e131-adm@exemplo.test'), (com, 'e131-com@exemplo.test');
  INSERT INTO public.workspaces(id, name, owner_id) VALUES (ws, 'e131', com);
  INSERT INTO public.workspace_members(workspace_id, user_id, role)
    VALUES (ws, com, 'admin'), (ws, adm, 'admin') ON CONFLICT DO NOTHING;
  INSERT INTO public.platform_admins(user_id) VALUES (adm);
  INSERT INTO public.agents(id, name, user_id, workspace_id, status)
    VALUES (a1, 'e131-a1', com, ws, 'draft'), (a2, 'e131-a2', com, ws, 'draft'), (a3, 'e131-a3', com, ws, 'production');

  -- Dona comum: recusada pela funcao, por UPDATE, por INSERT e em lote.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', com, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  r := public.publicar_agente(a1);
  ASSERT r->>'motivo' = 'sem_aprovacao', 'funcao devia recusar: ' || r;
  UPDATE public.agents SET status = 'production' WHERE id = a1;
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 0, 'UPDATE direto passou';
  INSERT INTO public.agents(name, user_id, workspace_id, status) VALUES ('e131-novo', com, ws, 'active');
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 0, 'INSERT ja publicado passou';
  UPDATE public.agents SET status = 'production' WHERE id IN (a1, a2, a3);
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 1, 'lote: so o ja publicado devia ser aceito, aceitos=' || n;
  UPDATE public.agents SET mission = 'editado' WHERE id IN (a1, a3);
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 2, 'edicao comum foi barrada';
  ASSERT public.publicar_agente(NULL)->>'motivo' = 'identificador_invalido';
  ASSERT public.publicar_agente(gen_random_uuid())->>'motivo' = 'agente_inexistente';

  BEGIN
    INSERT INTO public.agent_publish_approvals(agent_id, workspace_id, approved_by, status)
      VALUES (a1, ws, com, 'production');
    ASSERT false, 'usuario comum forjou aprovacao';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.platform_admins(user_id) VALUES (com);
    ASSERT false, 'usuario comum virou aprovador';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('role', 'none', true);
  ASSERT (SELECT count(*) FROM public.agents WHERE id IN (a1, a2) AND status = 'draft') = 2, 'estado mudou';
  -- funcao (1) + UPDATE (1) + INSERT (1) + lote (2)
  SELECT count(*) INTO n FROM public.audit_log_v2
    WHERE action = 'agent_publish_refused' AND user_id = com AND metadata->>'workspace_id' = ws::text;
  ASSERT n = 5, 'tentativas gravadas: esperado 5, veio ' || n;
  ASSERT NOT EXISTS (SELECT 1 FROM public.agent_publish_approvals WHERE workspace_id = ws);

  -- Aprovador: publica pela funcao, sem duplicar na repeticao.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  ASSERT (public.publicar_agente(a1)->>'ok')::boolean, 'aprovador nao publicou';
  ASSERT (public.publicar_agente(a1)->>'ja_publicado')::boolean, 'repeticao nao reconhecida';

  PERFORM set_config('role', 'none', true);
  ASSERT (SELECT status FROM public.agents WHERE id = a1) = 'production';
  ASSERT (SELECT count(*) FROM public.agent_publish_approvals
            WHERE agent_id = a1 AND approved_by = adm AND approved_at IS NOT NULL) = 1, 'aprovacao nao gravada';
  RAISE NOTICE 'E131: todos os casos passaram';
END
$t$;
ROLLBACK;
