\set ON_ERROR_STOP 0
\pset footer off
-- atores sinteticos: 1=aprovador, 2=dona comum (admin do proprio workspace)
\set ADM '11111111-1111-1111-1111-111111111111'
\set COM '22222222-2222-2222-2222-222222222222'
\set WS 'aaaaaaaa-0000-0000-0000-000000000001'
\set A1 'bbbbbbbb-0000-0000-0000-000000000001'
\set A2 'bbbbbbbb-0000-0000-0000-000000000002'
\set A3 'bbbbbbbb-0000-0000-0000-000000000003'
\set A4 'bbbbbbbb-0000-0000-0000-000000000004'
INSERT INTO auth.users(id,email) VALUES (:'ADM','a@exemplo.test'),(:'COM','c@exemplo.test');
INSERT INTO public.workspaces(id,name,owner_id) VALUES (:'WS','ws-teste',:'COM');
INSERT INTO public.workspace_members(workspace_id,user_id,role) VALUES (:'WS',:'COM','admin'),(:'WS',:'ADM','admin') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins(user_id) VALUES (:'ADM');
INSERT INTO public.agents(id,name,user_id,workspace_id,status) VALUES
 (:'A1','a1',:'COM',:'WS','draft'),(:'A2','a2',:'COM',:'WS','draft'),
 (:'A3','a3-ja-publicado',:'COM',:'WS','production'),(:'A4','a4-do-aprovador',:'ADM',:'WS','draft');

\echo '== comum: funcao'
SET ROLE authenticated; SELECT set_config('request.jwt.claims', json_build_object('sub',:'COM','role','authenticated')::text,false) \g /dev/null
SELECT public.publicar_agente(:'A1');
\echo '== comum: UPDATE direto'
UPDATE public.agents SET status='production' WHERE id=:'A1';
\echo '== comum: INSERT ja publicado'
INSERT INTO public.agents(name,user_id,workspace_id,status) VALUES ('a-novo',:'COM',:'WS','active');
\echo '== comum: lote (A1,A2 rascunho + A3 publicado)'
UPDATE public.agents SET status='production' WHERE id IN (:'A1',:'A2',:'A3');
\echo '== comum: edicao comum (rascunho e publicado)'
UPDATE public.agents SET mission='m' WHERE id IN (:'A1',:'A3');
\echo '== comum: forjar aprovacao / virar aprovador / apagar registro'
INSERT INTO public.agent_publish_approvals(agent_id,workspace_id,approved_by,status) VALUES (:'A1',:'WS',:'COM','production');
INSERT INTO public.platform_admins(user_id) VALUES (:'COM');
UPDATE public.audit_log_v2 SET action='x' WHERE action='agent_publish_refused';
DELETE FROM public.audit_log_v2 WHERE action='agent_publish_refused';
\echo '== comum: nulo e inexistente'
SELECT public.publicar_agente(NULL); SELECT public.publicar_agente(gen_random_uuid());
\echo '== comum: atualizacao estilo canary (versao+status+config em rascunho)'
UPDATE public.agents SET version=9, status='production', config='{"k":1}' WHERE id=:'A2';
RESET ROLE; SELECT set_config('request.jwt.claims','',false) \g /dev/null
\echo '== estado apos recusas'
SELECT name,status,mission,version FROM public.agents ORDER BY name;
SELECT metadata->>'operation' op, metadata->>'agent_name' agente, count(*) FROM public.audit_log_v2 WHERE action='agent_publish_refused' GROUP BY 1,2 ORDER BY 1,2;
SELECT count(*) aprovacoes FROM public.agent_publish_approvals;

\echo '== aprovador: funcao em agente alheio, repetida; UPDATE direto no proprio'
SET ROLE authenticated; SELECT set_config('request.jwt.claims', json_build_object('sub',:'ADM','role','authenticated')::text,false) \g /dev/null
SELECT public.publicar_agente(:'A1'); SELECT public.publicar_agente(:'A1');
UPDATE public.agents SET status='production' WHERE id=:'A4';
\echo '== aprovador: UPDATE direto em agente alheio (RLS do dono)'
UPDATE public.agents SET status='production' WHERE id=:'A2';
RESET ROLE; SELECT set_config('request.jwt.claims','',false) \g /dev/null
SELECT name,status FROM public.agents ORDER BY name;
SELECT a.name, p.approved_by=:'ADM' aprovador_ok, p.approved_at IS NOT NULL com_data, p.status FROM public.agent_publish_approvals p JOIN public.agents a ON a.id=p.agent_id ORDER BY 1;

\echo '== dona comum retoma agente pausado (orcamento) ja aprovado antes'
UPDATE public.agents SET status='paused' WHERE id=:'A1';
SET ROLE authenticated; SELECT set_config('request.jwt.claims', json_build_object('sub',:'COM','role','authenticated')::text,false) \g /dev/null
UPDATE public.agents SET status='active' WHERE id=:'A1';
RESET ROLE; SELECT set_config('request.jwt.claims','',false) \g /dev/null
SELECT status FROM public.agents WHERE id=:'A1';
