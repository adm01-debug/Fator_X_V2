-- VOLTA de 20261229500100_rls_sem_policy_declara_negacao.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- A migration criou a policy "sem_acesso_pela_api" (ALL, anon+authenticated, USING false)
-- nas tabelas de public que tinham RLS ligado e nenhuma policy. A volta tira
-- exatamente essas policies. Nenhuma outra policy e tocada.
DO $volta$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'evento_destino', 'evento_entrega', 'evento_inbox', 'evento_outbox',
    'platform_admins', 'rate_limit_hits', 'security_config',
    'trace_events_v2', 'user_filter_preferences_old'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS sem_acesso_pela_api ON public.%I', t);
    END IF;
  END LOOP;
END
$volta$;
