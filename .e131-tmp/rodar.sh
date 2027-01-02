cd "$(dirname "$0")/.."
U=postgresql://postgres:postgres@127.0.0.1:33002/postgres
R=origin/copilot/feat-aprovacao-agente-010101-1130
M=supabase/migrations/20270101113000_aprovacao_publicacao_agente.sql
V=docs/db/voltas/20270101113000_aprovacao_publicacao_agente.sql
aplica(){ git show $R:$1 | psql $U -q -v ON_ERROR_STOP=1 2>&1 | grep -v NOTICE; echo "$2 rc=${PIPESTATUS[1]}"; }
foto(){ psql $U -Atc "select coalesce((select count(*) from pg_trigger where tgname like 'trg_agents_%aprovacao%'),0)||' gatilhos, '||(select count(*) from pg_proc where proname in ('publicar_agente','agents_exige_aprovacao_para_publicar','agents_registra_aprovacao_publicacao','pode_aprovar_publicacao_agente','agent_status_publicado'))||' funcoes'"; }
echo antes; foto
aplica $M aplicar; aplica $M repetir; foto
aplica $V desfazer; aplica $V desfazer-2; foto
aplica $M reaplicar; foto
psql $U -f .e131-tmp/casos.sql 2>&1
echo "== simultaneo"
psql $U -qc "update public.agents set status='draft' where id='bbbbbbbb-0000-0000-0000-000000000002'; delete from public.agent_publish_approvals where agent_id='bbbbbbbb-0000-0000-0000-000000000002'"
S="begin; set local role authenticated; set local request.jwt.claims='{\"sub\":\"11111111-1111-1111-1111-111111111111\",\"role\":\"authenticated\"}'; select public.publicar_agente('bbbbbbbb-0000-0000-0000-000000000002')"
(psql $U -Atc "$S; select pg_sleep(2); commit" | grep ok) & sleep 0.5; psql $U -Atc "$S; commit" | grep ok; wait
psql $U -Atc "select status, (select count(*) from public.agent_publish_approvals where agent_id=a.id) from public.agents a where id='bbbbbbbb-0000-0000-0000-000000000002'"
echo "== desfazer com dados preserva"
aplica $V desfazer
psql $U -Atc "select (select count(*) from public.agent_publish_approvals)||' aprovacoes, '||(select count(*) from public.audit_log_v2 where action='agent_publish_refused')||' recusas'"
aplica $M reaplicar; foto
