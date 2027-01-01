-- E131: publicar agente exige aprovacao de um administrador da plataforma (o Abner).
--
-- "Publicado" e o status que tira o agente do rascunho: production, active, monitoring.
-- A aprovacao fica em platform_admins (quem pode aprovar) e em agents.status (o que foi
-- aprovado): quem publica e quem aprova sao administradores da plataforma.
--
-- - Aprovacao: platform_admins (ja existe; o papel do Abner, sem nome/e-mail no codigo).
-- - Registro da tentativa: audit_log_v2 via log_audit_entry (ja existe; com cadeia de hash).
-- - Registro da aprovacao: agent_publish_approvals (agente, aprovador, data/hora, status).
--   Nao existia tabela de aprovacao de agente; change_approvals pertence a change_requests
--   (pedidos de mudanca), que nao tem relacao com agents.
-- - Trava: gatilho BEFORE INSERT OR UPDATE em public.agents. Recusa com RETURN NULL:
--   a linha nao e gravada e a tentativa permanece registrada (RAISE desfaria o registro).
-- - Quem tenta em nome de outro usuario (service_role, job, migration) nao e afetado:
--   nao ha auth.uid(). O dono conectado (authenticated) e sempre conferido.
--
-- Lacunas que o material nao define (mantidas como nao definidas):
--   a aprovacao vale para o agente como um todo (nao por versao); editar o agente ja
--   publicado nao pede nova aprovacao; a revogacao e tirar o usuario de platform_admins;
--   nao ha prazo de validade; os agentes ja publicados continuam publicados.
--
-- Volta: docs/db/voltas/20270101113000_aprovacao_publicacao_agente.sql
BEGIN;

-- Tabela de registro da aprovacao. O papel que aprova continua em platform_admins
-- (is_platform_admin). Aqui fica o historico: quem aprovou (approved_by), quando
-- (approved_at), o agente (agent_id), o workspace e o status aprovado.
CREATE TABLE IF NOT EXISTS public.agent_publish_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL,
  approved_by uuid NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL,
  revoked_by uuid,
  revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_agent_publish_approvals_agent_id ON public.agent_publish_approvals(agent_id);
CREATE INDEX IF NOT EXISTS idx_agent_publish_approvals_approved_by ON public.agent_publish_approvals(approved_by);
CREATE INDEX IF NOT EXISTS idx_agent_publish_approvals_agent_data ON public.agent_publish_approvals(agent_id, approved_at DESC);

ALTER TABLE public.agent_publish_approvals ENABLE ROW LEVEL SECURITY;

-- Usuario comum nao cria, altera nem apaga aprovacao: so le o que a policy deixa
-- (platform admin le tudo). Escrita so pelo gatilho SECURITY DEFINER.
REVOKE ALL ON public.agent_publish_approvals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.agent_publish_approvals TO authenticated;
GRANT ALL ON public.agent_publish_approvals TO service_role;

DROP POLICY IF EXISTS "Admins can view agent publish approvals" ON public.agent_publish_approvals;
CREATE POLICY "Admins can view agent publish approvals"
  ON public.agent_publish_approvals FOR SELECT
  USING (public.is_platform_admin(auth.uid()));

CREATE OR REPLACE FUNCTION public.agent_status_publicado(p_status text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT p_status IN ('production', 'active', 'monitoring');
$$;

CREATE OR REPLACE FUNCTION public.pode_aprovar_publicacao_agente()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public'
AS $$
  SELECT public.is_platform_admin(auth.uid());
$$;

REVOKE ALL ON FUNCTION public.agent_status_publicado(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agent_status_publicado(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.pode_aprovar_publicacao_agente() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_aprovar_publicacao_agente() TO authenticated, service_role;

-- Publicacao pelo dono do agente exige aprovacao. Nao confie na mensagem de erro para o
-- chamador saber que foi recusado: o UPDATE termina com zero linhas (PostgREST devolve
-- 204); a tela confere o status gravado e mostra o aviso de aprovacao.
CREATE OR REPLACE FUNCTION public.agents_exige_aprovacao_para_publicar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public'
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND public.agent_status_publicado(OLD.status)
     AND public.agent_status_publicado(NEW.status) THEN
    RETURN NEW;
  END IF;

  IF NOT public.agent_status_publicado(NEW.status) THEN
    RETURN NEW;
  END IF;

  IF public.is_platform_admin(v_actor) THEN
    RETURN NEW;
  END IF;

  PERFORM public.log_audit_entry(
    'agent_publish_refused',
    'agents',
    NEW.id,
    jsonb_build_object(
      'agent_id', NEW.id,
      'agent_name', NEW.name,
      'workspace_id', NEW.workspace_id,
      'old_status', CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END,
      'new_status', NEW.status,
      'operation', TG_OP,
      'reason', 'sem_aprovacao'
    )
  );
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.agents_exige_aprovacao_para_publicar() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_agents_exige_aprovacao_para_publicar ON public.agents;
CREATE TRIGGER trg_agents_exige_aprovacao_para_publicar
  BEFORE INSERT OR UPDATE OF status ON public.agents
  FOR EACH ROW EXECUTE FUNCTION public.agents_exige_aprovacao_para_publicar();

-- Registro da aprovacao: gatilho AFTER (o agente ja existe, a FK agent_id fica valida).
-- Uma linha por aprovacao: republicar acrescenta ao historico, nao sobrescreve quem
-- aprovou antes nem quando. So platform admin, so status publicado e, em UPDATE,
-- somente quando o status anterior nao era publicado.
CREATE OR REPLACE FUNCTION public.agents_registra_aprovacao_publicacao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public'
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RETURN NULL;
  END IF;
  IF NOT public.is_platform_admin(v_actor) THEN
    RETURN NULL;
  END IF;
  IF NOT public.agent_status_publicado(NEW.status) THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND public.agent_status_publicado(OLD.status) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.agent_publish_approvals(agent_id, workspace_id, approved_by, status)
  VALUES (NEW.id, NEW.workspace_id, v_actor, NEW.status);

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.agents_registra_aprovacao_publicacao() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_agents_registra_aprovacao_publicacao ON public.agents;
CREATE TRIGGER trg_agents_registra_aprovacao_publicacao
  AFTER INSERT OR UPDATE OF status ON public.agents
  FOR EACH ROW EXECUTE FUNCTION public.agents_registra_aprovacao_publicacao();

-- Publicar a partir da tela: devolve o motivo da recusa em vez de zero linhas (sem corpo,
-- o chamador nao tem como distinguir "gravou" de "recusou"). A linha continua sendo
-- decidida pelo gatilho; a funcao so confere antes para responder.
CREATE OR REPLACE FUNCTION public.publicar_agente(p_agent_id uuid, p_status text DEFAULT 'production')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public'
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_agente public.agents%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'nao_autenticado');
  END IF;
  IF p_agent_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'identificador_invalido');
  END IF;
  IF NOT public.agent_status_publicado(p_status) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'status_invalido');
  END IF;

  SELECT * INTO v_agente FROM public.agents WHERE id = p_agent_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'agente_inexistente');
  END IF;

  IF public.agent_status_publicado(v_agente.status) THEN
    RETURN jsonb_build_object('ok', true, 'id', v_agente.id, 'status', v_agente.status, 'ja_publicado', true);
  END IF;

  IF NOT public.is_platform_admin(v_actor) THEN
    PERFORM public.log_audit_entry(
      'agent_publish_refused',
      'agents',
      v_agente.id,
      jsonb_build_object(
        'agent_id', v_agente.id,
        'agent_name', v_agente.name,
        'workspace_id', v_agente.workspace_id,
        'old_status', v_agente.status,
        'new_status', p_status,
        'operation', 'rpc',
        'reason', 'sem_aprovacao'
      )
    );
    RETURN jsonb_build_object('ok', false, 'motivo', 'sem_aprovacao', 'id', v_agente.id);
  END IF;

  -- A aprovacao e gravada pelo gatilho AFTER do UPDATE abaixo, na mesma transacao: uma linha por publicacao.
  -- Travamento da linha antes de decidir: quem publica ao mesmo tempo com o mesmo status espera aqui e cai no ja_publicado.
  SELECT * INTO v_agente FROM public.agents WHERE id = p_agent_id FOR UPDATE;
  IF public.agent_status_publicado(v_agente.status) THEN
    RETURN jsonb_build_object('ok', true, 'id', v_agente.id, 'status', v_agente.status, 'ja_publicado', true);
  END IF;

  UPDATE public.agents SET status = p_status WHERE id = p_agent_id AND status IS DISTINCT FROM p_status;
  IF NOT FOUND THEN
    SELECT * INTO v_agente FROM public.agents WHERE id = p_agent_id;
    RETURN jsonb_build_object('ok', true, 'id', p_agent_id, 'status', v_agente.status, 'ja_publicado', true);
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', p_agent_id, 'status', p_status);
END;
$$;

REVOKE ALL ON FUNCTION public.publicar_agente(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publicar_agente(uuid, text) TO authenticated, service_role;

COMMIT;