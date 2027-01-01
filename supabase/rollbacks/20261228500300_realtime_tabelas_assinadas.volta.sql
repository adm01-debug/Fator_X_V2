-- Volta de 20261228500300_realtime_tabelas_assinadas.sql.
-- Tira da publicacao as 14 tabelas que ela acrescentou (nenhuma estava publicada em producao
-- em 31/12/2026) e devolve a policy de budget_events ao papel anterior.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'agent_traces', 'agents', 'alerts', 'budget_events', 'cost_alerts', 'dr_drills',
    'dr_restore_logs', 'evaluation_runs', 'incident_runs', 'openclaw_whatsapp_messages',
    'security_alerts', 'synthetic_results', 'template_skill_links', 'usage_records'
  ] LOOP
    IF EXISTS (
      SELECT 1 FROM pg_publication_rel AS pr
      JOIN pg_publication AS p ON p.oid = pr.prpubid
      WHERE p.pubname = 'supabase_realtime' AND pr.prrelid = to_regclass('public.' || t)
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;

-- Em producao a policy ficou em `authenticated` antes desta migration; a migration
-- so trocaria {public} por {authenticated}. Volta para o que producao tem.
DO $$
BEGIN
  IF to_regclass('public.budget_events') IS NOT NULL AND EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'budget_events'
      AND policyname = 'Members can view budget events'
  ) THEN
    ALTER POLICY "Members can view budget events" ON public.budget_events TO authenticated;
  END IF;
END $$;
