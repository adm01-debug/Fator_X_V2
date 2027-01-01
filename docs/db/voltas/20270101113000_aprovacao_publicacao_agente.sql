-- Volta de 20270101113000: tira a exigencia de aprovacao para publicar agente.
-- Nao apaga dado: as tentativas recusadas continuam em public.audit_log_v2
-- (action = 'agent_publish_refused'), as aprovacoes ficam em
-- public.agent_publish_approvals e a tabela platform_admins, que ja existia, fica.
-- Idempotente: pode rodar duas vezes.
-- Para aplicar a trava de novo, crie uma migration nova (a versao continua registrada).

BEGIN;

DROP TRIGGER IF EXISTS trg_agents_registra_aprovacao_publicacao ON public.agents;
DROP FUNCTION IF EXISTS public.agents_registra_aprovacao_publicacao();
DROP TRIGGER IF EXISTS trg_agents_exige_aprovacao_para_publicar ON public.agents;
DROP FUNCTION IF EXISTS public.agents_exige_aprovacao_para_publicar();
DROP FUNCTION IF EXISTS public.publicar_agente(uuid, text);
DROP FUNCTION IF EXISTS public.pode_aprovar_publicacao_agente();
DROP FUNCTION IF EXISTS public.agent_status_publicado(text);

COMMIT;