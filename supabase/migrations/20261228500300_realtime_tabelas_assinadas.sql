-- L11-020: a tela assina estas tabelas em tempo real, mas em producao elas estao
-- fora da publicacao supabase_realtime: o canal conecta e nunca recebe evento.
-- Todas tem chave primaria, RLS e policy de SELECT (medido em producao).

DO $$
DECLARE
  t text;
  pol record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RETURN;
  END IF;

  FOREACH t IN ARRAY ARRAY[
    'agent_traces', 'agents', 'alerts', 'budget_events', 'cost_alerts', 'dr_drills',
    'dr_restore_logs', 'evaluation_runs', 'incident_runs', 'openclaw_whatsapp_messages',
    'security_alerts', 'synthetic_results', 'template_skill_links', 'usage_records'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL
       -- pg_publication_rel, e nao pg_publication_tables: esta lista as particoes no
       -- lugar da tabela-mae (agent_traces em banco novo) e o ADD repetiria.
       AND NOT EXISTS (
         SELECT 1 FROM pg_publication_rel AS pr
         JOIN pg_publication AS p ON p.oid = pr.prpubid
         WHERE p.pubname = 'supabase_realtime' AND pr.prrelid = to_regclass('public.' || t)
       )
    THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;

  -- Policy `TO public` que chama funcao sem EXECUTE para anon (em producao, a de
  -- budget_events): com a tabela publicada, uma assinatura anonima faz o
  -- realtime.apply_rls estourar "permission denied" e a entrega parar. Anon ja nao
  -- lia nada ali, entao restringir a `authenticated` nao tira acesso.
  FOR pol IN
    SELECT p.tablename, p.policyname
    FROM pg_policies AS p
    JOIN pg_publication_tables AS pt
      ON pt.schemaname = p.schemaname AND pt.tablename = p.tablename
    WHERE pt.pubname = 'supabase_realtime'
      AND p.schemaname = 'public'
      AND p.roles = '{public}'
      AND p.cmd IN ('SELECT', 'ALL')
      AND p.qual ~ '(get_user_workspace_ids|is_workspace_admin)\('
  LOOP
    EXECUTE format('ALTER POLICY %I ON public.%I TO authenticated', pol.policyname, pol.tablename);
  END LOOP;
END $$;
